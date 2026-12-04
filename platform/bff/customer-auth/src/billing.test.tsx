// @vitest-environment jsdom

import type { BillingOrderStatus } from '@bff/contracts';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BillingApp } from './billing';
import type { OpenSandboxCheckout } from './paddleSandbox';

const bffSiteUrl = 'https://bff-dev.example.invalid';
const handoff = {
  environmentKey: 'tablecards-development',
  orderId: 'billing_order_reference_1',
  proof: 'a'.repeat(43),
};
const clientToken = 'test_checkout_fixture_token_0001';
const transactionId = `txn_${'a'.repeat(26)}`;
const quote: BillingOrderStatus = {
  orderId: handoff.orderId,
  revision: 1,
  offerName: 'Event Pass',
  cadence: 'one_time',
  items: [{ label: 'Event Pass', quantity: 1 }],
  money: {
    currency: 'USD',
    subtotalMinor: 500,
    discountMinor: 0,
    taxMinor: 0,
    totalMinor: 500,
    taxBasis: 'exclusive',
  },
  termsVersion: 'sandbox-1',
  termsDigest: 'a'.repeat(64),
  termsUrl: 'https://tablecards-dev.tofler.app/terms',
  expiresAt: Date.now() + 60_000,
  status: 'quoted',
  returnUrl: 'https://tablecards-dev.tofler.app/account',
};

afterEach(cleanup);

describe('shared Sandbox checkout', () => {
  it('shows native first-bill savings and the regular renewal separately', async () => {
    const fetchImplementation = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({
        ...quote,
        offerName: 'Planner Pro',
        cadence: 'monthly',
        promotion: {
          label: '50% off your first bill',
          appliesTo: 'first_bill',
        },
        money: { ...quote.money, totalMinor: 250, discountMinor: 250 },
      }),
    );
    render(
      <BillingApp
        {...{ bffSiteUrl, handoff, clientToken, fetchImplementation }}
      />,
    );
    expect(await screen.findByText('$2.50 first bill')).toBeTruthy();
    expect(screen.getByText('50% off your first bill')).toBeTruthy();
    expect(
      screen.getAllByText(
        'Test mode. Use a Paddle test card. No real money is charged.',
      ),
    ).toHaveLength(1);
    expect(
      screen.getByText('Regular pricing resumes at your next monthly renewal.'),
    ).toBeTruthy();
  });
  it('accepts exact terms, opens only the bound transaction and waits for verified funding', async () => {
    let finishReadback: ((response: Response) => void) | undefined;
    let providerEvent: Parameters<OpenSandboxCheckout>[2] | undefined;
    let reads = 0;
    const fetchImplementation = vi.fn<typeof globalThis.fetch>(
      async (_url, init) => {
        if (init?.method === 'POST') {
          return Response.json({
            ...quote,
            status: 'checkout_pending',
            checkout: { provider: 'paddle', mode: 'sandbox', transactionId },
          });
        }
        if (reads++ === 0) return Response.json(quote);
        return new Promise((resolve) => {
          finishReadback = resolve;
        });
      },
    );
    const openCheckout = vi.fn<OpenSandboxCheckout>(
      async (_token, _id, callback) => {
        providerEvent = callback;
      },
    );

    render(
      <BillingApp
        {...{
          bffSiteUrl,
          handoff,
          clientToken,
          fetchImplementation,
          openCheckout,
        }}
      />,
    );

    const accept = await screen.findByRole('button', {
      name: 'Accept terms and open Paddle checkout',
    });
    expect(screen.getByText('Event Pass × 1')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Read the terms' }).getAttribute('href'),
    ).toBe(quote.termsUrl);
    expect(openCheckout).not.toHaveBeenCalled();
    fireEvent.click(accept);
    await waitFor(() =>
      expect(openCheckout).toHaveBeenCalledExactlyOnceWith(
        clientToken,
        transactionId,
        expect.any(Function),
      ),
    );

    const acceptanceCall = fetchImplementation.mock.calls.find(
      ([, init]) => init?.method === 'POST',
    );
    expect(String(acceptanceCall?.[0])).toBe(
      `${bffSiteUrl}/v1/billing/orders/accept`,
    );
    expect(acceptanceCall?.[1]).toMatchObject({
      credentials: 'omit',
      redirect: 'error',
      headers: {
        authorization: `Bearer ${handoff.proof}`,
        'x-tofler-environment': handoff.environmentKey,
      },
    });
    expect(JSON.parse(String(acceptanceCall?.[1]?.body))).toEqual({
      orderId: handoff.orderId,
      revision: quote.revision,
      termsVersion: quote.termsVersion,
      termsDigest: quote.termsDigest,
      acceptanceKey: expect.any(String),
    });

    act(() => providerEvent?.('completed'));
    expect(
      screen.queryByText('Payment verified. Your access is ready.'),
    ).toBeNull();
    await waitFor(() => expect(finishReadback).toBeTypeOf('function'));
    await act(async () =>
      finishReadback?.(Response.json({ ...quote, status: 'fulfilled' })),
    );
    expect(
      await screen.findByText('Payment verified. Your access is ready.'),
    ).toBeTruthy();
  });

  it('does not request a scoped quote when the supplied token is not a Sandbox token', async () => {
    const fetchImplementation = vi.fn<typeof globalThis.fetch>();
    const openCheckout = vi.fn<OpenSandboxCheckout>();
    render(
      <BillingApp
        {...{ bffSiteUrl, handoff, fetchImplementation, openCheckout }}
        clientToken="live_fixture_000000000000"
      />,
    );
    expect(
      await screen.findByText(
        'Open a current checkout link from your account.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/^Test mode\./u)).toBeNull();
    expect(fetchImplementation).not.toHaveBeenCalled();
    expect(openCheckout).not.toHaveBeenCalled();
  });

  it('keeps waiting for a later successful collection after a declined attempt', async () => {
    let providerEvent: Parameters<OpenSandboxCheckout>[2] | undefined;
    const declined: BillingOrderStatus = {
      ...quote,
      status: 'checkout_pending',
      fundingState: 'declined',
      checkout: { provider: 'paddle', mode: 'sandbox', transactionId },
    };
    let status: BillingOrderStatus = declined;
    const fetchImplementation = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json(status),
    );
    const openCheckout = vi.fn<OpenSandboxCheckout>(
      async (_token, _id, callback) => {
        providerEvent = callback;
      },
    );
    render(
      <BillingApp
        {...{
          bffSiteUrl,
          handoff,
          clientToken,
          fetchImplementation,
          openCheckout,
        }}
      />,
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open Paddle checkout' }),
    );
    await waitFor(() => expect(providerEvent).toBeTypeOf('function'));
    vi.useFakeTimers();
    try {
      await act(async () => providerEvent?.('completed'));
      expect(
        screen.queryByText('Payment verified. Your access is ready.'),
      ).toBeNull();
      status = { ...quote, status: 'fulfilled', fundingState: 'collected' };
      await act(async () => vi.advanceTimersByTimeAsync(2500));
      expect(
        screen.getByText('Payment verified. Your access is ready.'),
      ).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});
