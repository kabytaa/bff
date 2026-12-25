// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://tablecards.tofler.app/"}
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PublicLayout } from '../layouts/public-layout';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OFFER_CATALOG } from '@tablecards/core/catalog';
import { track } from '../analytics';
import { SearchMetadata } from '../search-metadata';
import { Component } from './landing-page';
import { Component as ExcelGuide } from './excel-guide';

vi.mock('../analytics', () => ({
  track: vi.fn(),
  analyticsChoice: () => 'unavailable',
  setAnalyticsChoice: vi.fn(),
  subscribeAnalytics: () => () => undefined,
}));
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
      <SearchMetadata />
      <Routes>
        <Route path="/" element={<Component />} />
        <Route path="/create" element={<p>Creator</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('TableCards public search entry', () => {
  it('gives only the production homepage a site name and only public pages canonicals', () => {
    const metadata = (path: string, production = true) =>
      renderToStaticMarkup(
        <MemoryRouter initialEntries={[path]}>
          <SearchMetadata production={production} />
        </MemoryRouter>,
      );
    const homepage = metadata('/?utm_source=organic');
    const data = new DOMParser()
      .parseFromString(homepage, 'text/html')
      .querySelector('script[type="application/ld+json"]');
    expect(JSON.parse(data!.textContent!)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'TableCards',
      url: 'https://tablecards.tofler.app/',
    });
    const path = '/print-place-cards-from-excel';
    expect(metadata(path)).toContain(
      'href="https://tablecards.tofler.app/print-place-cards-from-excel"',
    );
    expect(metadata(path)).not.toContain('application/ld+json');
    for (const head of [
      metadata('/create'),
      metadata('/', false),
      metadata(path, false),
    ])
      expect(head).not.toMatch(/canonical|application\/ld\+json/u);
  });

  it('renders the spreadsheet and instructions in the guide without JavaScript', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExcelGuide prerender />
      </MemoryRouter>,
    );
    for (const value of [
      'Sofía Elena Martínez',
      'Zoë Li',
      'Use these columns',
      'Print at Actual Size',
      'up to 25 cards',
      '40-card project',
      'href="/sample-guest-list.csv"',
      'href="/sample-place-cards.pdf"',
      'href="/create"',
    ])
      expect(html).toContain(value);
  });

  it('renders the public content without a session or personalized links', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PublicLayout>
          <Component prerender />
        </PublicLayout>
      </MemoryRouter>,
    );
    expect(html).toContain('Printable place cards <em>for any event</em>');
    for (const occasion of [
      'Garden wedding',
      'Company dinner',
      'Birthday party',
    ]) {
      expect(html).toContain(occasion);
    }
    for (const href of [
      '/create',
      '/sample-place-cards.pdf',
      '/sample-guest-list.csv',
      '/print-place-cards-from-excel',
      '/privacy',
      '/#pricing',
    ]) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).toContain('Print at Actual Size');
    expect(html).not.toMatch(
      /<video|<track|Checking session|href="\/settings|href="\/projects/u,
    );
  });

  it('loads media only on activation and hands focus to captioned native controls', () => {
    const load = vi
      .spyOn(HTMLMediaElement.prototype, 'load')
      .mockImplementation(() => {});
    const play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue();
    renderLanding();
    const original = document.querySelector('video');
    expect(original).toBeTruthy();
    expect(original?.preload).toBe('none');
    expect(document.querySelector('video[src], track, source')).toBeNull();
    expect(play).not.toHaveBeenCalled();
    expect(
      screen
        .getByRole('link', { name: 'Open sample PDF' })
        .getAttribute('href'),
    ).toBe('/sample-place-cards.pdf');
    fireEvent.click(screen.getByRole('button', { name: /Watch how it works/ }));
    const video = document.querySelector('video');
    expect(video).toBe(original);
    expect(video).toBe(document.activeElement);
    expect(video?.controls).toBe(true);
    expect(video?.autoplay).toBe(false);
    expect(video?.getAttribute('src')).toBe('/media/olivia.mp4?v=5');
    expect(
      video
        ?.querySelector('track[default][kind="captions"][srclang="en"]')
        ?.getAttribute('src'),
    ).toBe('/olivia.en.vtt?v=5');
    expect(load).toHaveBeenCalledOnce();
    expect(play).toHaveBeenCalledOnce();
  });

  it('recovers when the browser blocks the first tap without a media error', async () => {
    const load = vi
      .spyOn(HTMLMediaElement.prototype, 'load')
      .mockImplementation(() => {});
    const play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockRejectedValueOnce(
        new DOMException('Gesture blocked', 'NotAllowedError'),
      )
      .mockResolvedValueOnce();
    renderLanding();
    fireEvent.click(screen.getByRole('button', { name: /Watch how it works/ }));
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(document.querySelector('video')?.error).toBeFalsy();
    expect(
      screen.queryByRole('link', { name: /Open video directly/ }),
    ).toBeNull();
    expect(load).toHaveBeenCalledOnce();
    fireEvent.click(retry);
    expect(play).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Playback didn’t start.')).toBeNull();
  });

  it('tries native streaming first and recovers on the same player if it fails', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue(
      'probably',
    );
    const play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockRejectedValueOnce(
        new DOMException('Stream unavailable', 'NotSupportedError'),
      )
      .mockResolvedValueOnce();
    renderLanding();
    const video = document.querySelector('video');
    fireEvent.click(screen.getByRole('button', { name: /Watch how it works/ }));
    expect(video?.getAttribute('src')).toBe('/media/olivia-v5/index.m3u8');
    await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(2));
    expect(document.querySelector('video')).toBe(video);
    expect(video?.getAttribute('src')).toBe('/media/olivia.mp4?v=5');
    expect(
      screen.queryByRole('link', { name: /Open video directly/ }),
    ).toBeNull();
  });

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
    expect(screen.queryByText(/Only Free is available/u)).toBeNull();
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
