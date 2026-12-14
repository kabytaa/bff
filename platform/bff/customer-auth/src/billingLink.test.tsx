// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BILLING_LINK_PATH } from '@bff/contracts';
import {
  beginPaymentLink,
  BillingLink,
  paymentLinkTransaction,
} from './billingLink';

const bffSiteUrl = 'https://service.example.com';
const accountOrigin = 'https://product.example.com';
const transactionId = 'txn_' + 't'.repeat(26);
const reference = 'n'.repeat(32) + '.1796259660000.' + 'm'.repeat(43);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Paddle default payment link', () => {
  it('accepts one exact transaction ID without competing signed handoff', () => {
    const query = '?_ptxn=' + transactionId;
    expect(paymentLinkTransaction(query, '')).toBe(transactionId);
    expect(paymentLinkTransaction(query, '#proof=other')).toBeNull();
    expect(
      paymentLinkTransaction(query + '&_ptxn=' + transactionId, ''),
    ).toBeNull();
    expect(paymentLinkTransaction('?_ptxn=txn_invalid', '')).toBeNull();
  });
  it('posts the raw reference only to the configured auth service and continues with only an opaque fragment', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(Response.json({ accountOrigin, reference }));
    vi.stubGlobal('fetch', fetcher);
    expect(await beginPaymentLink(bffSiteUrl, transactionId)).toBe(
      accountOrigin + '/settings#billing=' + reference,
    );
    expect(fetcher).toHaveBeenCalledWith(
      new URL(BILLING_LINK_PATH, bffSiteUrl),
      expect.objectContaining({
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ transactionId }),
      }),
    );
  });
  it('requires an explicit action, rejects unsafe redirects and never loads Paddle or exposes the ID', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      Response.json({
        accountOrigin: accountOrigin + '/redirect?user=x',
        reference,
      }),
    );
    vi.stubGlobal('fetch', fetcher);
    render(
      <BillingLink bffSiteUrl={bffSiteUrl} transactionId={transactionId} />,
    );
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Continue to your account' }),
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(document.body.textContent).not.toContain(transactionId);
    expect(document.querySelector('script[src*="paddle"]')).toBeNull();
  });
});
