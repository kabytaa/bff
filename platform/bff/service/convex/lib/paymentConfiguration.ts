import type { Doc } from '../_generated/dataModel';
import { fail } from './errors';

const paymentEnvironments = {
  sandbox: {
    key: 'tablecards-development',
    issuer: 'https://auth-dev.tofler.app',
  },
  live: {
    key: 'tablecards-production',
    issuer: 'https://auth.tofler.app',
  },
} as const;

export type PaymentMode = keyof typeof paymentEnvironments;
export type PaymentProvider = {
  kind: 'paddle';
  mode: PaymentMode;
  connectionKey: string;
};

export const sandboxEnvironmentKey = paymentEnvironments.sandbox.key;

export function paymentEnvironmentKey(mode: PaymentMode) {
  return paymentEnvironments[mode].key;
}

export function configuredPaymentMode(): PaymentMode | undefined {
  const issuer = process.env.BFF_CUSTOMER_AUTH_ISSUER;
  if (issuer === paymentEnvironments.sandbox.issuer) return 'sandbox';
  if (issuer === paymentEnvironments.live.issuer) return 'live';
  return undefined;
}

export function paddleSetting(
  mode: PaymentMode,
  name: 'CONNECTION' | 'HANDOFF_SECRET' | 'WEBHOOK_SECRET',
) {
  return process.env[`BFF_PADDLE_${mode.toUpperCase()}_${name}`];
}

export function paymentConnection(environmentKey: string): PaymentProvider {
  const mode = configuredPaymentMode();
  const connectionKey = mode && paddleSetting(mode, 'CONNECTION');
  if (
    !mode ||
    environmentKey !== paymentEnvironmentKey(mode) ||
    !connectionKey ||
    !/^[a-z0-9][a-z0-9_-]{2,79}$/u.test(connectionKey)
  ) {
    return fail('FORBIDDEN', 'Payment provider billing is unavailable');
  }
  return { kind: 'paddle', mode, connectionKey };
}

export function activePaymentConnection() {
  const mode = configuredPaymentMode();
  if (!mode)
    return fail('FORBIDDEN', 'Payment provider billing is unavailable');
  return paymentConnection(paymentEnvironmentKey(mode));
}

export function sandboxConnection(environmentKey: string) {
  if (environmentKey !== sandboxEnvironmentKey)
    return fail('FORBIDDEN', 'Sandbox billing is unavailable');
  const provider = paymentConnection(environmentKey);
  return { ...provider, mode: 'sandbox' as const };
}

export function accountBilling(
  account: Pick<Doc<'accounts'>, 'liveBilling' | 'sandboxBilling'>,
) {
  if (account.liveBilling?.contextKey === 'live') return account.liveBilling;
  if (account.sandboxBilling?.contextKey === 'sandbox')
    return account.sandboxBilling;
  return undefined;
}

export function samePaymentProvider(
  left: PaymentProvider,
  right: PaymentProvider,
) {
  return (
    left.kind === right.kind &&
    left.mode === right.mode &&
    left.connectionKey === right.connectionKey
  );
}
