import { z } from 'zod';
import { boundedBytes } from './operationsTransport';

const sandboxOrigin = 'https://sandbox-api.paddle.com';
const sandboxKey = /^pdl_sdbx_apikey_[a-z\d]{26}_[a-zA-Z\d]{22}_[a-zA-Z\d]{3}$/;
const maximumResponseBytes = 256 * 1024;
const timeoutMilliseconds = 15_000;
const responseEnvelope = z.object({
  data: z.unknown(),
  meta: z.unknown().optional(),
});

export const PADDLE_SANDBOX_API_KEY = 'BFF_PADDLE_SANDBOX_API_KEY';

export type PaddleResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code:
        | 'invalid_input'
        | 'provider_rejected'
        | 'provider_unavailable'
        | 'provider_response_invalid'
        | 'dispatch_unknown';
      status?: number;
    };

export class PaddleSandboxConfigurationError extends Error {
  constructor() {
    super('A valid Paddle Sandbox API key is required.');
    this.name = 'PaddleSandboxConfigurationError';
  }
}

/** Callers supply fixed API paths with validated IDs. This transport never follows redirects. */
export function createPaddleSandboxRequest(
  apiKey: string | undefined,
  fetcher: typeof fetch = fetch,
) {
  if (!apiKey || !sandboxKey.test(apiKey))
    throw new PaddleSandboxConfigurationError();
  const authorization = `Bearer ${apiKey}`;

  return async function request<S extends z.ZodType, T>(
    path: string,
    schema: S,
    normalize: (value: z.output<S>, meta: unknown) => T | null,
    options: {
      body?: object;
      method?: 'GET' | 'POST' | 'PATCH';
      createsTransaction?: boolean;
    } = {},
  ): Promise<PaddleResult<T>> {
    const invalid = options.createsTransaction
      ? 'dispatch_unknown'
      : 'provider_response_invalid';
    let response: Response;
    try {
      response = await fetcher(`${sandboxOrigin}${path}`, {
        method: options.method ?? (options.body ? 'POST' : 'GET'),
        headers: {
          Authorization: authorization,
          'Paddle-Version': '1',
          Accept: 'application/json',
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMilliseconds),
      });
    } catch {
      return {
        ok: false,
        code: options.createsTransaction
          ? 'dispatch_unknown'
          : 'provider_unavailable',
      };
    }
    if (!response.ok) {
      const rejected = [400, 401, 403, 404, 405, 415, 422].includes(
        response.status,
      );
      return {
        ok: false,
        code: rejected
          ? 'provider_rejected'
          : options.createsTransaction
            ? 'dispatch_unknown'
            : 'provider_unavailable',
        status: response.status,
      };
    }
    try {
      const bytes = await boundedBytes(response.body, maximumResponseBytes);
      const raw: unknown = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      );
      const envelope = responseEnvelope.safeParse(raw);
      if (!envelope.success) return { ok: false, code: invalid };
      const parsed = schema.safeParse(envelope.data.data);
      const data = parsed.success
        ? normalize(parsed.data, envelope.data.meta)
        : null;
      return data === null ? { ok: false, code: invalid } : { ok: true, data };
    } catch {
      return { ok: false, code: invalid };
    }
  };
}
