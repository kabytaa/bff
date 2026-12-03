// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TableCardsApplicationProvider } from '../application-context';
import { Component } from './account-page';

const mocks = vi.hoisted(() => ({
  auth: {
    state: {
      status: 'authenticated',
      accountId: 'account-one',
      customer: {
        accounts: [
          {
            id: 'account-one',
            displayName: 'Review workspace',
            membership: { role: 'owner' },
          },
        ],
      },
    },
    snapshot: { generation: 1 },
    client: { renameAccount: vi.fn() },
  },
  backend: {
    getCurrentAccess: vi.fn(),
    listProjects: vi.fn(),
    startCheckout: vi.fn(),
    getSandboxCheckoutAvailability: vi.fn(),
    previewSandboxCheckout: vi.fn(),
  },
}));
vi.mock('@tofler/bff-auth/react', () => ({ useBffAuth: () => mocks.auth }));
vi.mock('../use-tablecards-backend', () => ({
  useTableCardsBackend: () => mocks.backend,
}));

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  mocks.auth.snapshot.generation = 1;
  mocks.backend.getCurrentAccess.mockResolvedValue({
    offerKey: 'free',
    offerName: 'Free',
    maxActiveProjects: 1,
    mockCheckoutAvailable: true,
  });
  mocks.backend.listProjects.mockResolvedValue([]);
  mocks.backend.getSandboxCheckoutAvailability.mockResolvedValue(false);
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});
function mount(entry = '/settings', developmentControlsEnabled = false) {
  const router = createMemoryRouter([{ path: '*', element: <Component /> }], {
    initialEntries: [entry],
  });
  return render(
    <TableCardsApplicationProvider
      developmentControlsEnabled={developmentControlsEnabled}
    >
      <RouterProvider router={router} />
    </TableCardsApplicationProvider>,
  );
}

describe('Paddle Sandbox purchase entry', () => {
  it('keeps the production-like settings surface independent of Sandbox eligibility', async () => {
    mocks.backend.getSandboxCheckoutAvailability.mockResolvedValue(true);
    mount();
    await screen.findByText(
      'Test checkout enabled for this workspace. No money will be charged.',
    );
    expect(mocks.backend.getSandboxCheckoutAvailability).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('heading', { name: 'Paddle Sandbox checkout' }),
    ).toBeNull();
  });

  it('opens the separate real Sandbox test flow for the explicitly selected active project', async () => {
    mocks.backend.getSandboxCheckoutAvailability.mockResolvedValue(true);
    mocks.backend.previewSandboxCheckout.mockResolvedValue({
      checkoutUrl: '#sandbox-checkout',
    });
    mocks.backend.listProjects.mockResolvedValue([
      { id: 'project_garden_wedding', title: 'Garden wedding' },
      { id: 'project_studio_party', title: 'Studio party' },
    ]);
    mount('/settings', true);
    const button = await screen.findByRole('button', {
      name: 'Review Event Pass',
    });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Event Pass project'), {
      target: { value: 'project_studio_party' },
    });
    fireEvent.click(button);
    await waitFor(() =>
      expect(mocks.backend.previewSandboxCheckout).toHaveBeenCalledWith(
        'event_pass',
        'project_studio_party',
      ),
    );
    await waitFor(() => expect(window.location.hash).toBe('#sandbox-checkout'));
    expect(mocks.backend.startCheckout).not.toHaveBeenCalled();
  });
});

describe('operation-specific Account recovery', () => {
  it('does not start mock checkout for an ineligible user', async () => {
    mocks.backend.getCurrentAccess.mockResolvedValue({
      offerKey: 'free',
      offerName: 'Free',
      mockCheckoutAvailable: false,
    });
    mount('/settings?offer=planner_pro');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'operator-designated test users',
    );
    expect(mocks.backend.startCheckout).not.toHaveBeenCalled();
  });
  it('retries failed checkout with the original idempotency key instead of refreshing usage', async () => {
    mocks.backend.startCheckout
      .mockRejectedValueOnce(
        new Error(
          '[CONVEX A(checkout:start)] Request ID: private Server Error',
        ),
      )
      .mockResolvedValueOnce({ checkoutUrl: '#checkout-ready' });
    mount('/settings?offer=planner_pro');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Checkout could not be started.');
    expect(alert.textContent).not.toMatch(/CONVEX|Request ID/);
    expect(screen.queryByRole('button', { name: 'Retry usage' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry checkout' }));
    await waitFor(() =>
      expect(mocks.backend.startCheckout).toHaveBeenCalledTimes(2),
    );
    expect(mocks.backend.startCheckout.mock.calls[1]).toEqual(
      mocks.backend.startCheckout.mock.calls[0],
    );
    expect(mocks.backend.getCurrentAccess).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(window.location.hash).toBe('#checkout-ready'));
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('clears an old usage alert after a successful automatic usage refresh', async () => {
    mocks.backend.getCurrentAccess.mockRejectedValueOnce(
      new Error('Usage temporarily unavailable'),
    );
    mount();
    await screen.findByRole('alert');
    mocks.auth.snapshot.generation = 2;
    fireEvent.change(screen.getByLabelText('Workspace name'), {
      target: { value: 'Edited workspace' },
    });
    await screen.findByText('Free');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.backend.startCheckout).not.toHaveBeenCalled();
  });
  it('retries only usage when that read fails', async () => {
    mocks.backend.getCurrentAccess.mockRejectedValueOnce(
      new Error('Usage temporarily unavailable'),
    );
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry usage' }));
    await screen.findByText('Free');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.backend.startCheckout).not.toHaveBeenCalled();
  });
});
