// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://tablecards.tofler.app/"}
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OFFER_CATALOG } from '@tablecards/core/catalog';
import { track } from '../analytics';
import { Component } from './landing-page';

vi.mock('../analytics', () => ({ track: vi.fn() }));
vi.mock('@tofler/bff-auth/react', () => ({
  useBffAuth: () => ({ state: { status: 'authenticated', customer: {} } }),
}));
// A staged launch can open one paid offer without enabling every paid tier.
vi.mock('@tablecards/core/catalog', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  PUBLIC_OFFER_AVAILABILITY: {
    free: true,
    event_pass: true,
    planner_pro: false,
    studio: false,
  },
}));

function renderLanding() {
  render(
    <MemoryRouter initialEntries={['/?utm_source=organic']}>
      <Routes>
        <Route path="/" element={<Component />} />
        <Route path="/create" element={<p>Creator</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('TableCards public search entry', () => {
  it.each([
    ['hero', 'Create free — up to 25 cards'],
    ['pricing', 'Create free PDF'],
  ])(
    'links directly from %s to the creator and removes the canonical',
    (entry, name) => {
      renderLanding();
      const canonical = () =>
        document.head.querySelector('link[rel="canonical"]');
      expect(canonical()?.getAttribute('href')).toBe(
        'https://tablecards.tofler.app/',
      );
      const example = screen.getByRole('table', {
        name: 'Example spreadsheet row',
      });
      expect(
        within(example).getByRole('cell', { name: 'Ada Lovelace' }),
      ).toBeTruthy();
      fireEvent.click(screen.getByRole('link', { name }));
      expect(track).toHaveBeenCalledWith('create_clicked', { entry });
      expect(screen.getByText('Creator')).toBeTruthy();
      expect(canonical()).toBeNull();
    },
  );

  it('publishes the enabled paid offer independently and keeps other access links', () => {
    renderLanding();
    for (const offer of Object.values(OFFER_CATALOG)) {
      const card = screen
        .getByRole('heading', { name: offer.name })
        .closest('article');
      if (!card) throw new Error('Missing pricing card');
      const view = within(card);
      expect(view.queryByText('Currently unavailable') === null).toBe(
        offer.id === 'free' || offer.id === 'event_pass',
      );
      if (offer.id !== 'free') {
        expect(view.getByRole('link').getAttribute('href')).toBe(
          '/settings?offer=' + offer.id,
        );
      }
    }
    expect(screen.getByRole('link', { name: 'Finish one event' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Check Planner Pro access' }),
    ).toBeTruthy();
  });
});
