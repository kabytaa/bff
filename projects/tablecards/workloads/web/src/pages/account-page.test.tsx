// @vitest-environment jsdom
import {
  act,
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
    startPaymentMethodReplacement: vi.fn(),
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
  mocks.auth.state.customer.accounts[0]!.membership.role = 'owner';
  mocks.backend.getCurrentAccess.mockResolvedValue({
    offerKey: 'free',
    offerName: 'Free',
    maxActiveProjects: 1,
    mockCheckoutAvailable: true,
  });
  mocks.backend.listProjects.mockResolvedValue([]);
  mocks.backend.getSandboxCheckoutAvailability.mockResolvedValue({
    available: false,
  });
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});
function mount(entry = '/settings', developmentControlsEnabled = false) {
  const router = createMemoryRouter([{ path: '*', element: <Component /> }], {
    initialEntries: [entry],
  });
  render(
    <TableCardsApplicationProvider
      developmentControlsEnabled={developmentControlsEnabled}
    >
      <RouterProvider router={router} />
    </TableCardsApplicationProvider>,
  );
  return router;
}

describe('Paddle Sandbox purchase entry', () => {
  it('routes a paid-plan request to available Paddle Sandbox offers', async () => {
    mocks.backend.getSandboxCheckoutAvailability.mockResolvedValue({
      available: true,
      offers: ['planner_pro'],
    });
    mount('/settings?offer=planner_pro', true);
    const offers = await screen.findByRole('link', {
      name: 'Review offers in Paddle Sandbox',
    });
    expect(offers.getAttribute('href')).toBe('#sandbox-checkout-title');
    expect(
      screen.getByRole('button', { name: 'Review Planner Pro' }),
    ).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.backend.startCheckout).not.toHaveBeenCalled();
  });

  it('lets the account owner turn off the returning offer reminder without discarding the offer', async () => {
    const personalOffer = {
      key: 'first_order',
      label: 'Save 50% on your first bill',
      validBefore: Date.now() + 86_400_000,
      offers: ['planner_pro'],
    };
    mocks.backend.getSandboxCheckoutAvailability
      .mockResolvedValueOnce({
        available: true,
        offers: ['planner_pro'],
        personalOffer: { ...personalOffer, reminder: 'scheduled' },
      })
      .mockResolvedValueOnce({
        available: true,
        offers: ['planner_pro'],
        personalOffer: { ...personalOffer, reminder: 'opted_out' },
      });
    mount('/settings', true);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Turn off offer reminder' }),
    );
    expect(await screen.findByText('Offer reminder turned off.')).toBeTruthy();
    expect(
      mocks.backend.getSandboxCheckoutAvailability,
    ).toHaveBeenLastCalledWith('first_order');
    expect(
      screen.getByRole('button', { name: 'Use personal offer' }),
    ).toBeTruthy();
  });

  it('carries a marketing promo link to the configured credit pack quote', async () => {
    mocks.backend.getSandboxCheckoutAvailability.mockResolvedValue({
      available: true,
      offers: ['ai_credit_pack'],
    });
    mocks.backend.previewSandboxCheckout.mockResolvedValue({
      checkoutUrl: '#pack-quote',
    });
    mount('/settings?promo=EXTRA50', true);
    await expect
      .poll(
        () =>
          (screen.getByLabelText('Promo code (optional)') as HTMLInputElement)
            .value,
      )
      .toBe('EXTRA50');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Review AI credit pack' }),
    );
    await waitFor(() =>
      expect(mocks.backend.previewSandboxCheckout).toHaveBeenCalledWith(
        'ai_credit_pack',
        undefined,
        { kind: 'code', value: 'EXTRA50' },
      ),
    );
    expect(
      screen.queryByRole('button', { name: 'Review Planner Pro' }),
    ).toBeNull();
  });

  it('keeps a personal offer out of URLs and carries it only to the backend', async () => {
    const token = 'a'.repeat(43);
    window.history.replaceState(null, '', `/settings#promotion=${token}`);
    mocks.backend.getSandboxCheckoutAvailability.mockResolvedValue({
      available: true,
      offers: ['planner_pro'],
    });
    mocks.backend.previewSandboxCheckout.mockResolvedValue({
      checkoutUrl: '#personal-quote',
    });
    mount('/settings', true);
    expect(
      await screen.findByText(/Personal offer link loaded/u),
    ).not.toBeNull();
    expect(window.location.hash).toBe('');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Review Planner Pro' }),
    );
    await waitFor(() =>
      expect(mocks.backend.previewSandboxCheckout).toHaveBeenCalledWith(
        'planner_pro',
        undefined,
        { kind: 'link', value: token },
      ),
    );
  });

  it('lets a returning workspace owner choose an issued offer without opening an email', async () => {
    mocks.backend.getSandboxCheckoutAvailability.mockResolvedValue({
      available: true,
      offers: ['event_pass', 'planner_pro'],
      personalOffer: {
        key: 'first_order',
        label: '50% off your first bill',
        validBefore: Date.now() + 86_400_000,
        offers: ['planner_pro'],
      },
    });
    mocks.backend.previewSandboxCheckout.mockResolvedValue({
      checkoutUrl: '#personal-quote',
    });
    mount('/settings', true);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Use personal offer' }),
    );
    expect(screen.queryByText('Event Pass project')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Review Planner Pro' }));
    await waitFor(() =>
      expect(mocks.backend.previewSandboxCheckout).toHaveBeenCalledWith(
        'planner_pro',
        undefined,
        { kind: 'personal', value: 'first_order' },
      ),
    );
  });

  it('keeps the production-like settings surface independent of Sandbox eligibility', async () => {
    mocks.backend.getSandboxCheckoutAvailability.mockResolvedValue({
      available: true,
    });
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
    mocks.backend.getSandboxCheckoutAvailability.mockResolvedValue({
      available: true,
    });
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
  it.each([
    ['owner', true, true],
    ['admin', true, true],
    ['member', true, false],
    ['admin', false, false],
  ])(
    'offers scoped payment-method replacement to %s in development=%s',
    async (role, development, available) => {
      mocks.auth.state.customer.accounts[0]!.membership.role = role;
      mocks.backend.getCurrentAccess.mockResolvedValue({
        offerKey: 'studio',
        offerName: 'Studio',
        source: 'provider',
        maxActiveProjects: 25,
      });
      mocks.backend.startPaymentMethodReplacement.mockResolvedValue({
        checkoutUrl: '#replace-method',
      });
      mount('/settings', development);
      await screen.findByText('Studio');
      const button = screen.queryByRole('button', {
        name: 'Replace payment method',
      });
      expect(
        mocks.backend.startPaymentMethodReplacement,
      ).not.toHaveBeenCalled();
      if (!available) {
        expect(button).toBeNull();
        return;
      }
      if (!button) throw new Error('Replacement button is unavailable');
      fireEvent.click(button);
      await waitFor(() => expect(window.location.hash).toBe('#replace-method'));
      expect(mocks.backend.startPaymentMethodReplacement).toHaveBeenCalledTimes(
        1,
      );
      expect(mocks.backend.startCheckout).not.toHaveBeenCalled();
    },
  );
  it('shows checkout availability only while the paid-plan request is on screen', async () => {
    mocks.backend.getCurrentAccess.mockResolvedValue({
      offerKey: 'free',
      offerName: 'Free',
      mockCheckoutAvailable: false,
    });
    const router = mount('/settings?offer=planner_pro', true);
    const message = 'Checkout is currently unavailable for this workspace.';
    expect((await screen.findByText(message)).getAttribute('role')).toBe(
      'status',
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.backend.startCheckout).not.toHaveBeenCalled();
    await act(() => router.navigate('/settings'));
    expect(screen.queryByText(message)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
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
