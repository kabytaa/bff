import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { parseBillingHandoffFragment } from '@bff/contracts';

import { CustomerAuthApp } from './app';
import { BillingApp } from './billing';
import { BillingMethodReplacement } from './billingMethodReplacement';
import { BillingRecovery } from './billingRecovery';
import { CheckoutApp } from './checkout';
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
  if (__BFF_PADDLE_MODE__ && pathname === '/billing') {
    const handoff = parseBillingHandoffFragment(hash);
    // Drop the capability and any untrusted _ptxn query before a provider script
    // can load. A refresh starts from the signed-in Business account again.
    window.history.replaceState(null, '', pathname);
    return (
      <BillingApp
        bffSiteUrl={bffSiteUrl}
        handoff={handoff}
        clientToken={import.meta.env.VITE_PADDLE_CLIENT_TOKEN ?? ''}
        paddleMode={__BFF_PADDLE_MODE__}
      />
    );
  }
  if (pathname === '/checkout') return <CheckoutApp bffSiteUrl={bffSiteUrl} />;
  return <CustomerAuthApp bffSiteUrl={bffSiteUrl} />;
}

createRoot(root).render(<StrictMode>{renderApplication()}</StrictMode>);
