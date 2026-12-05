// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import { PolicyPage } from './policy-page';

afterEach(cleanup);

describe('TableCards legal policies', () => {
  it('discloses support processing and provides a contact link for data requests', () => {
    render(
      <MemoryRouter>
        <PolicyPage kind="privacy" />
      </MemoryRouter>,
    );
    expect(
      screen.getByText(/Support email is sent and received through Resend/u),
    ).toBeTruthy();
    expect(
      screen.getByText(/We do not offer original attachments as downloads/u),
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Contact' }).getAttribute('href'),
    ).toBe('/contact');
    expect(
      screen.queryByText(/no-charge preview|test checkout|test-fixture/iu),
    ).toBeNull();
  });

  it('explains printing and links to the shared refund policy', () => {
    render(
      <MemoryRouter>
        <PolicyPage kind="terms" />
      </MemoryRouter>,
    );
    expect(
      screen
        .getByRole('link', { name: 'Tofler Studio Refund Policy' })
        .getAttribute('href'),
    ).toBe('https://tofler.app/refunds#tablecards');
    expect(
      screen.getByText(/TableCards creates downloadable place-card PDFs/u),
    ).toBeTruthy();
    expect(
      screen.queryByText(/no-charge preview|test checkout|commercial launch/iu),
    ).toBeNull();
  });
});
