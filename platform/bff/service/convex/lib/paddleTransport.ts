import { z } from 'zod';
import { boundedBytes } from './operationsTransport';

const maximumResponseBytes = 256 * 1024;
const timeoutMilliseconds = 15_000;
const responseEnvelope = z.object({
  data: z.unknown(),
  meta: z.unknown().optional(),
});

export const PADDLE_SANDBOX_API_KEY = 'BFF_PADDLE_SANDBOX_API_KEY';
export const PADDLE_LIVE_API_KEY = 'BFF_PADDLE_LIVE_API_KEY';
export const PADDLE_SANDBOX_API_ORIGIN = 'BFF_PADDLE_SANDBOX_API_ORIGIN';
export const PADDLE_LIVE_API_ORIGIN = 'BFF_PADDLE_LIVE_API_ORIGIN';

export type PaddleMode = 'sandbox' | 'live';

const endpoint = {
  sandbox: {
    apiKeyVariable: PADDLE_SANDBOX_API_KEY,
    originVariable: PADDLE_SANDBOX_API_ORIGIN,
    origin: 'https://sandbox-api.paddle.com',
    keyPrefix: 'pdl_sdbx_apikey_',
  },
  live: {
    apiKeyVariable: PADDLE_LIVE_API_KEY,
    originVariable: PADDLE_LIVE_API_ORIGIN,
    origin: 'https://api.paddle.com',
    keyPrefix: 'pdl_live_apikey_',
  },
} as const;
const keySuffix = /^[a-z\d]{26}_[a-zA-Z\d]{22}_[a-zA-Z\d]{3}$/u;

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

export class PaddleConfigurationError extends Error {
  constructor(mode: PaddleMode = 'sandbox', setting: 'key' | 'origin' = 'key') {
    super(
      `A valid Paddle ${mode === 'sandbox' ? 'Sandbox' : 'Live'} API ${setting} is required.`,
    );
    this.name = 'PaddleConfigurationError';
  }
}

export { PaddleConfigurationError as PaddleSandboxConfigurationError };

export function paddleApiSettings(
  mode: PaddleMode,
  environment: Readonly<Record<string, string | undefined>>,
) {
  const { apiKeyVariable, originVariable } = endpoint[mode];
  return {
    mode,
    apiKey: environment[apiKeyVariable],
    apiOrigin: environment[originVariable],
  };
}

/** Callers supply fixed API paths with validated IDs. This transport never follows redirects. */
export function createPaddleRequest({
  mode,
  apiKey,
  apiOrigin,
  fetcher = fetch,
}: {
  mode: PaddleMode;
  apiKey: string | undefined;
  apiOrigin?: string;
  fetcher?: typeof fetch;
}) {
  const { keyPrefix, origin } = endpoint[mode];
  if (
    !apiKey?.startsWith(keyPrefix) ||
    !keySuffix.test(apiKey.slice(keyPrefix.length))
  )
    throw new PaddleConfigurationError(mode);
  if (apiOrigin && apiOrigin !== origin && apiOrigin !== `${origin}/`)
    throw new PaddleConfigurationError(mode, 'origin');
  const authorization = `Bearer ${apiKey}`;

  return async function request<S extends z.ZodType, T>(
    path: string,
    schema: S,
    normalize: (value: z.output<S>, meta: unknown) => T | null,
    options: {
      body?: object;
      method?: 'GET' | 'POST' | 'PATCH';
      createsTransaction?: boolean;
      conflictRejects?: boolean;
    } = {},
  ): Promise<PaddleResult<T>> {
    const invalid = options.createsTransaction
      ? 'dispatch_unknown'
      : 'provider_response_invalid';
    let response: Response;
    try {
      response = await fetcher(`${origin}${path}`, {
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
      const rejected =
        [400, 401, 403, 404, 405, 415, 422].includes(response.status) ||
        (options.conflictRejects && response.status === 409);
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
