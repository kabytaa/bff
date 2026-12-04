// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PublicShell } from './public-shell';

vi.mock('../help', () => ({
  HelpActions: () => <button type="button">Feedback</button>,
}));
vi.mock('../public-session-action', () => ({
  PublicSessionAction: () => <a href="/test-login">Log in</a>,
}));

afterEach(cleanup);

function renderShell(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <PublicShell />
    </MemoryRouter>,
  );
}

describe('public header on an invitation', () => {
  it('keeps home and support visible while the invitation supplies its sign-in action', () => {
    renderShell('/invite/example-invitation');

    expect(screen.getByRole('link', { name: 'TableCards home' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Feedback' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Contact' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Log in' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Create cards' })).toBeNull();
    expect(
      screen.queryByRole('navigation', { name: 'Public navigation' }),
    ).toBeNull();
  });

  it('keeps the existing discovery and creation actions on the landing page', () => {
    renderShell('/');

    expect(screen.getByRole('link', { name: 'Log in' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Create cards' })).toBeTruthy();
    expect(
      screen.getByRole('navigation', { name: 'Public navigation' }),
    ).toBeTruthy();
  });
});
