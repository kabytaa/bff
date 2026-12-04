import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';

import { httpAction, internalQuery } from './_generated/server';
import {
  tablecardsCheckoutServiceToken,
  tablecardsCustomerAuth,
} from './environment';

export const activeProjectUsage = internalQuery({
  args: { accountId: v.string() },
  returns: v.number(),
  handler: async (ctx, { accountId }) =>
    (
      await ctx.db
        .query('projects')
        .withIndex('by_account_state_updated_at', (q) =>
          q.eq('accountId', accountId).eq('state', 'active'),
        )
        .take(101)
    ).length,
});

export const activeProjectUsageReference = makeFunctionReference<
  'query',
  { accountId: string },
  number
>('paymentUsage:activeProjectUsage');

async function trustedService(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ') || authorization.length > 263)
    return false;
  const encoder = new TextEncoder();
  const hash = async (value: string) =>
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', encoder.encode(value)),
    );
  const [supplied, expected] = await Promise.all([
    hash(authorization.slice(7)),
    hash(tablecardsCheckoutServiceToken),
  ]);
  let different = 0;
  for (let index = 0; index < expected.length; index += 1)
    different |= supplied[index]! ^ expected[index]!;
  return different === 0;
}

export const readProjectUsage = httpAction(async (ctx, request) => {
  if (
    (tablecardsCustomerAuth.environmentKey !== 'tablecards-development' &&
      tablecardsCustomerAuth.environmentKey !== 'tablecards-production') ||
    !(await trustedService(request))
  )
    return new Response(null, { status: 403 });
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 512) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      text += decoder.decode(value, { stream: true });
    }
    const body: unknown = JSON.parse(text + decoder.decode());
    if (
      !body ||
      typeof body !== 'object' ||
      Object.keys(body).length !== 1 ||
      !('accountId' in body) ||
      typeof body.accountId !== 'string' ||
      !/^account_[a-z\d_]{12,96}$/u.test(body.accountId)
    )
      return new Response(null, { status: 400 });
    const activeProjects = await ctx.runQuery(activeProjectUsageReference, {
      accountId: body.accountId,
    });
    return Response.json(
      { accountId: body.accountId, activeProjects },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return new Response(null, { status: 400 });
  } finally {
    reader.releaseLock();
  }
});
