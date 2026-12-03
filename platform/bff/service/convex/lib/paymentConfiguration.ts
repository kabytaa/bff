import { fail } from './errors';

export const sandboxEnvironmentKey = 'tablecards-development';

export function sandboxConnection(environmentKey: string) {
  const connectionKey = process.env.BFF_PADDLE_SANDBOX_CONNECTION;
  if (
    environmentKey !== sandboxEnvironmentKey ||
    process.env.BFF_CUSTOMER_AUTH_ISSUER !== 'https://auth-dev.tofler.app' ||
    !connectionKey ||
    !/^[a-z0-9][a-z0-9_-]{2,79}$/u.test(connectionKey)
  ) {
    return fail('FORBIDDEN', 'Sandbox billing is unavailable');
  }
  return { kind: 'paddle', mode: 'sandbox', connectionKey } as const;
}

export function samePaymentProvider(
  left: ReturnType<typeof sandboxConnection>,
  right: ReturnType<typeof sandboxConnection>,
) {
  return (
    left.kind === right.kind &&
    left.mode === right.mode &&
    left.connectionKey === right.connectionKey
  );
}
