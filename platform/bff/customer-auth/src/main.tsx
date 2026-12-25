import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { parseBillingHandoffFragment } from '@bff/contracts';

import { CustomerAuthApp } from './app';
import { BillingApp } from './billing';
import { BillingLink, paymentLinkTransaction } from './billingLink';
import { isPaddleClientToken } from './paddleCheckout';
import { BillingMethodReplacement } from './billingMethodReplacement';
import { BillingRecovery } from './billingRecovery';
import { CheckoutApp } from './checkout';
import { startPublicTelemetry } from '@tofler/bff-auth/analytics/public-surface';
import './styles.css';
import './checkout.css';

const root = document.querySelector('#root');
if (!root) throw new Error('Customer auth root is missing');

const bffSiteUrl = import.meta.env.VITE_BFF_SITE_URL ?? '';

function renderApplication() {
  const { pathname, hash } = window.location;
  if (__BFF_PADDLE_MODE__ && pathname === '/billing/payment-method') {
    const handoff = parseBillingHandoffFragment(hash);
    window.history.replaceState(null, '', pathname);
    return (
      <BillingMethodReplacement
        bffSiteUrl={bffSiteUrl}
        handoff={handoff}
        clientToken={import.meta.env.VITE_PADDLE_CLIENT_TOKEN ?? ''}
        paddleMode={__BFF_PADDLE_MODE__}
      />
    );
  }
  if (__BFF_PADDLE_MODE__ && pathname === '/billing/recovery') {
    const handoff = parseBillingHandoffFragment(hash);
    window.history.replaceState(null, '', pathname);
    return (
      <BillingRecovery
        bffSiteUrl={bffSiteUrl}
        handoff={handoff}
        clientToken={import.meta.env.VITE_PADDLE_CLIENT_TOKEN ?? ''}
        paddleMode={__BFF_PADDLE_MODE__}
      />
    );
  }
  if (pathname === '/billing' && !__BFF_PADDLE_MODE__) {
    window.history.replaceState(null, '', pathname);
  }
  if (__BFF_PADDLE_MODE__ && pathname === '/billing') {
    const handoff = parseBillingHandoffFragment(hash);
    const transactionId = paymentLinkTransaction(window.location.search, hash);
    const clientToken = import.meta.env.VITE_PADDLE_CLIENT_TOKEN ?? '';
    // Drop the capability and any untrusted _ptxn query before a provider script
    // can load. A refresh starts from the signed-in Business account again.
    window.history.replaceState(null, '', pathname);
    if (transactionId && isPaddleClientToken(__BFF_PADDLE_MODE__, clientToken))
      return (
        <BillingLink bffSiteUrl={bffSiteUrl} transactionId={transactionId} />
      );
    return (
      <BillingApp
        bffSiteUrl={bffSiteUrl}
        handoff={handoff}
        clientToken={clientToken}
        paddleMode={__BFF_PADDLE_MODE__}
      />
    );
  }
  if (pathname === '/checkout') return <CheckoutApp bffSiteUrl={bffSiteUrl} />;
  return <CustomerAuthApp bffSiteUrl={bffSiteUrl} />;
}

// Only known campaign keys may accompany a public visit. Even one other
// key or a fragment leaves validation to the existing handoff handler.
const { pathname, search, hash } = window.location;
const publicEntry =
  pathname === '/' &&
  !hash &&
  [...new URLSearchParams(search).keys()].every((key) =>
    /^(?:utm_[a-z0-9_]+|gclid|fbclid|msclkid|dclid|gbraid|wbraid)$/iu.test(key),
  );
if (typeof __BFF_PUBLIC_TELEMETRY__ !== 'undefined')
  startPublicTelemetry('tofler_auth', ['/'], __BFF_PUBLIC_TELEMETRY__, [
    '/',
    '/checkout',
    '/billing',
    '/billing/payment-method',
    '/billing/recovery',
  ]);
if (!publicEntry) {
  document.title = 'Continue with Tofler';
  createRoot(root).render(<StrictMode>{renderApplication()}</StrictMode>);
}
