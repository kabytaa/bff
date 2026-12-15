import rateLimiterTest from '@convex-dev/rate-limiter/test';
import { convexTest } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BILLING_LINK_PATH,
  BILLING_LINK_RESUME_PATH,
  BILLING_LINK_WINDOW_MS,
  BILLING_ORDER_STATUS_PATH,
  SUBSCRIPTION_RENEWAL_HANDOFF_PATH,
  billingLinkResponseSchema,
  billingLinkResumeResponseSchema,
  BILLING_ORDER_PREVIEW_PATH,
  CUSTOMER_AUTH_CONFIGURATION_VERSION,
  DEFAULT_ACCOUNT_POLICY,
  DEFAULT_BUSINESS_ACCOUNT_POLICY,
  DEFAULT_SESSION_POLICY,
  SUBSCRIPTION_METHOD_HANDOFF_PATH,
  SUBSCRIPTION_METHOD_REPLACEMENT_PATH,
  parseBillingHandoffFragment,
  permissionsForRole,
} from '@bff/contracts';
import { BACKOFFICE_OPERATOR_EMAILS } from '@bff/static-config';
import { api, internal } from './_generated/api';
import crons from './crons';
import {
  readCustomerSigningConfiguration,
  signCustomerContextToken,
} from './lib/customerCrypto';
import {
  billingHandoffExpiration,
  makeBillingHandoff,
  verifyBillingHandoff,
} from './lib/paymentHandoff';
import {
  resolveOrderPromotion,
  visibleAccountPromotion,
} from './lib/paymentPromotions';
import { exactNativeDiscount } from './lib/paymentHttp';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const environmentKey = 'tablecards-development';
const sessionPublicId = 'session_checkout_owner_0001';
const orderPublicId = 'order_checkout_fixture_0001';
const projectPublicId = 'project_checkout_fixture_0001';
const orderArgs = { environmentKey, sessionPublicId, orderPublicId };
const now = Date.UTC(2026, 11, 3, 10);
const day = 86_400_000;
const provider = {
  kind: 'paddle',
  mode: 'sandbox',
  connectionKey: 'fixture-paddle',
} as const;
const binding = {
  provider,
  customerId: `ctm_${'c'.repeat(26)}`,
  addressId: `add_${'a'.repeat(26)}`,
};
const transactionId = `txn_${'t'.repeat(26)}`;
const fixturePriceId = `pri_${'p'.repeat(26)}`;
const fixtureDiscountId = `dsc_${'d'.repeat(26)}`;
const termsVersion = 'fixture-2026-12-03';
const termsDigest = 'a'.repeat(64);
const money = {
  currency: 'USD',
  subtotalMinor: 500,
  discountMinor: 0,
  taxMinor: 0,
  totalMinor: 500,
  taxBasis: 'exclusive',
} as const;

async function fixture(
  cadence: 'one_time' | 'monthly' = 'one_time',
  mode: 'sandbox' | 'live' = 'sandbox',
) {
  const environmentKey =
    mode === 'sandbox' ? 'tablecards-development' : 'tablecards-production';
  const webOrigin =
    mode === 'sandbox'
      ? 'https://tablecards-dev.tofler.app'
      : 'https://tablecards.tofler.app';
  const billingProvider = { ...provider, mode };
  vi.stubEnv(
    `BFF_PADDLE_${mode.toUpperCase()}_CONNECTION`,
    provider.connectionKey,
  );
  vi.stubEnv(
    'BFF_CUSTOMER_AUTH_ISSUER',
    mode === 'sandbox'
      ? 'https://auth-dev.tofler.app'
      : 'https://auth.tofler.app',
  );
  const t = convexTest({ schema, modules, transactionLimits: true });
  const operator = t.withIdentity({
    issuer: 'https://accounts.google.com',
    subject: 'fixture-operator',
    email: BACKOFFICE_OPERATOR_EMAILS[0],
    emailVerified: true,
  });
  await t.mutation(internal.businessEnvironments.create, {
    key: environmentKey,
    businessName: 'TableCards',
    environmentName: mode === 'sandbox' ? 'Development' : 'Production',
  });
  await t.mutation(internal.businessEnvironments.configureCustomerAuth, {
    key: environmentKey,
    expectedRevision: 0,
    configuration: {
      version: CUSTOMER_AUTH_CONFIGURATION_VERSION,
      definitionRevision: 1,
      definitionFingerprint: 'fnv1a64:0000000000000000',
      presentation: {
        productName: 'TableCards',
        theme: 'system',
        accentColor: '#D3573C',
      },
      enabledProviders: ['google'],
      developmentAutomationEnabled: mode === 'sandbox',
      transport: {
        webOrigins: [webOrigin],
        sessionAdapterBaseUrl: 'https://tablecards-api.invalid',
        defaultPostLoginPath: '/',
      },
      sessionPolicy: DEFAULT_SESSION_POLICY,
      accountPolicy: DEFAULT_BUSINESS_ACCOUNT_POLICY,
      accountDefaults: DEFAULT_ACCOUNT_POLICY,
    },
  });
  const owner = await t.mutation(internal.customerAuth.bootstrapCustomer, {
    environmentKey,
    provider: 'google',
    issuer: 'https://accounts.google.com',
    subject: 'sandbox-checkout-owner',
    profile: {
      verifiedEmail: 'fixture@example.invalid',
      displayName: 'Fixture Owner',
    },
    candidates: {
      userPublicId: 'user_checkout_owner_0001',
      accountPublicId: 'account_checkout_000001',
      membershipPublicId: 'membership_checkout_0001',
    },
    now,
  });
  if (owner.kind !== 'ok' || !owner.customer.accounts[0])
    throw new Error('Missing fixture owner');
  const account = owner.customer.accounts[0];
  const auth = {
    environmentKey,
    userPublicId: owner.customer.user.id,
    accountPublicId: account.id,
    membershipPublicId: account.membership.id,
  };
  if (mode === 'sandbox')
    await operator.mutation(api.customerBackoffice.setTestUser, {
      environmentKey,
      userPublicId: auth.userPublicId,
      isTestUser: true,
      expectedIsTestUser: false,
    });
  await t.mutation(internal.productAccess.ensureDefaultForAccount, {
    ...auth,
    offerKey: 'free',
    offerRevision: 1,
    featureFlags: [{ key: 'ai_backgrounds', enabled: true }],
    numericLimits: [{ key: 'maximum_cards_per_project', value: 25 }],
    unitGrants: [
      {
        unitType: 'ai_background_batch',
        allowance: 1,
        periodKey: 'welcome-lifetime-v1',
      },
    ],
    now,
  });
  const { sessionId } = await t.run(async (ctx) => {
    const user = await ctx.db.query('businessUsers').first();
    if (!user) throw new Error('Missing fixture user');
    const sessionId = await ctx.db.insert('businessSessions', {
      environmentId: user.environmentId,
      userId: user._id,
      publicId: sessionPublicId,
      handleHash: 'synthetic-handle',
      provider: mode === 'sandbox' ? 'development' : 'google',
      providerAuthenticatedAt: now,
      createdAt: now,
      lastSeenAt: now,
      idleExpiresAt: now + day,
      absoluteExpiresAt: now + day,
      cleanupAt: now + day,
    });
    return { sessionId };
  });
  const offerKey = cadence === 'one_time' ? 'event_pass' : 'planner_pro';
  const offer = {
    offerKey,
    revision: 1,
    label: cadence === 'one_time' ? 'Event Pass' : 'Planner Pro',
    cadence,
    currency: 'USD',
    termsVersion,
    termsDigest,
    items: [
      {
        key: 'plan',
        label: 'Plan',
        minQuantity: 1,
        maxQuantity: 1,
        providerPriceId: fixturePriceId,
        unitAmountMinor: 500,
        benefits: [
          {
            capability: {
              key: 'ai_background_batch',
              behavior: 'consumable' as const,
            },
            quantity: 2,
            scope:
              cadence === 'one_time'
                ? ('selected_resource' as const)
                : ('account' as const),
            interval:
              cadence === 'one_time'
                ? { kind: 'fixed_days' as const, days: 90 }
                : { kind: 'funded_period' as const },
          },
        ],
      },
    ],
  };
  const unpublished = await operator.mutation(api.paymentSetup.publishOffer, {
    ...offer,
    expectedActiveRevision: null,
  });
  if (mode === 'sandbox')
    await operator.mutation(api.paymentSetup.optInSandboxAccount, {
      accountPublicId: auth.accountPublicId,
      binding,
    });
  const quote = {
    ...auth,
    money,
    orderPublicId,
    sessionPublicId,
    now,
    offerKey,
    offerConfigId: unpublished,
    ...(cadence === 'one_time' ? { projectPublicId } : {}),
    bindingCustomerId: binding.customerId,
    bindingAddressId: binding.addressId,
    returnUrl: `${webOrigin}/settings`,
  };
  const acceptance = {
    ...orderArgs,
    environmentKey,
    revision: 1,
    termsVersion,
    termsDigest,
    acceptanceKey: 'accept_checkout_00000000001',
    dispatchKey: 'synthetic_command_identity_0000001',
    now,
  };
  async function bind() {
    await t.mutation(internal.paymentOrders.saveQuote, quote);
    const claim = await t.mutation(
      internal.paymentOrders.claimAcceptance,
      acceptance,
    );
    if (!claim) throw new Error('Order dispatch fixture was not claimed');
    await t.mutation(internal.paymentOrders.resolveDispatch, {
      orderId: claim.orderId,
      result: { kind: 'bound', transactionId },
      now,
    });
    return claim.orderId;
  }
  async function event(
    suffix: string,
    kind:
      | 'transaction.completed'
      | 'transaction.payment_failed'
      | 'transaction.canceled'
      | 'subscription.created'
      | 'subscription.updated'
      | 'subscription.canceled' = 'transaction.completed',
    objectId = transactionId,
    receivedAt = now + 30_000,
  ) {
    return await t.mutation(internal.paymentEvents.receive, {
      provider: billingProvider,
      providerEventId: `evt_${suffix}`,
      kind,
      providerObjectId: objectId,
      providerOccurredAt: now + 30_000,
      payloadDigest: 'b'.repeat(64),
      now: receivedAt,
    });
  }
  function settlement(eventId: Awaited<ReturnType<typeof event>>) {
    return {
      eventId,
      paymentPublicId: 'payment_checkout_fixture_1',
      subscriptionPublicId: 'subscription_checkout_fixture_1',
      customerId: binding.customerId,
      money,
      capturedAt: now + 30_000,
      exactItemsAndBilling: true,
      capturedMinor: 500,
      now: now + 31_000,
      ...(cadence === 'monthly'
        ? {
            subscription: {
              providerSubscriptionId: `sub_${'s'.repeat(26)}`,
              periodStartAt: now + 29_000,
              paidThroughAt: now + 30 * day,
              nextBillingAt: now + 30 * day,
            },
          }
        : {}),
    };
  }
  return {
    t,
    operator,
    auth,
    quote,
    acceptance,
    offer,
    sessionId,
    bind,
    event,
    settlement,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const sandboxWebhook = '/v1/billing/webhooks/paddle-sandbox';

async function deliverPaddleFixture(
  t: Awaited<ReturnType<typeof fixture>>['t'],
  payload: object,
  secret: string,
  path = sandboxWebhook,
) {
  const body = JSON.stringify(payload);
  const encoder = new TextEncoder();
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign(
      'HMAC',
      key,
      encoder.encode(`${timestamp}:${body}`),
    ),
  );
  const hash = Array.from(mac, (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return t.fetch(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'paddle-signature': `ts=${timestamp};h1=${hash}`,
    },
    body,
  });
}

async function configureFixtureSigning() {
  const keys = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const keyFields = { kid: 'fixture-signing-key', use: 'sig', alg: 'ES256' };
  vi.stubEnv(
    'BFF_CUSTOMER_SIGNING_PRIVATE_JWK',
    JSON.stringify({
      ...(await crypto.subtle.exportKey('jwk', keys.privateKey)),
      ...keyFields,
    }),
  );
  vi.stubEnv(
    'BFF_CUSTOMER_SIGNING_PUBLIC_JWKS',
    JSON.stringify({
      keys: [
        {
          ...(await crypto.subtle.exportKey('jwk', keys.publicKey)),
          ...keyFields,
        },
      ],
    }),
  );
}

async function emailLinkFixture(
  cadence: 'one_time' | 'monthly' = 'one_time',
  mode: 'sandbox' | 'live' = 'sandbox',
) {
  vi.useFakeTimers();
  vi.setSystemTime(now + 31_000);
  const base = await fixture(cadence, mode);
  const { t, auth, bind, acceptance, sessionId } = base;
  rateLimiterTest.register(t);
  await configureFixtureSigning();
  const environmentKey = auth.environmentKey;
  const issuer = readCustomerSigningConfiguration().issuer;
  const apiKey = [
    'pdl',
    mode === 'sandbox' ? 'sdbx' : 'live',
    'apikey',
    'a'.repeat(26),
    'b'.repeat(22),
    'ccc',
  ].join('_');
  vi.stubEnv(`BFF_PADDLE_${mode.toUpperCase()}_HANDOFF_SECRET`, 'a'.repeat(43));
  vi.stubEnv(`BFF_PADDLE_${mode.toUpperCase()}_API_KEY`, apiKey);
  const serviceSecret = 'synthetic-business-service-for-billing-email';
  vi.stubEnv(
    'BFF_CHECKOUT_SERVICE_SECRETS_JSON',
    JSON.stringify({ [environmentKey]: serviceSecret }),
  );
  if (mode === 'live')
    await t.mutation(internal.paymentSetup.attachLiveBilling, {
      ...auth,
      sessionPublicId,
      now,
      addressKey: 'fixture-live-address',
      binding: { ...binding, provider: { ...provider, mode } },
    });
  await bind();
  const ts = new Date(now).toISOString();
  const transaction = {
    id: transactionId,
    customer_id: binding.customerId,
    address_id: binding.addressId,
    discount_id: null,
    subscription_id: null,
    billing_period: null,
    collection_mode: 'automatic',
    status: 'ready',
    origin: 'api',
    updated_at: ts,
    created_at: ts,
    currency_code: 'USD',
    items: [
      {
        quantity: 1,
        price: {
          id: fixturePriceId,
          unit_price: { amount: '500', currency_code: 'USD' },
          tax_mode: 'external',
          billing_cycle: null,
          trial_period: null,
        },
      },
    ],
    custom_data: { bff_order_ref: acceptance.dispatchKey },
    details: {
      totals: {
        subtotal: '500',
        discount: '0',
        tax: '0',
        total: '500',
        credit: '0',
        grand_total: '500',
        balance: '500',
        currency_code: 'USD',
      },
      line_items: [{ price_id: fixturePriceId, quantity: 1 }],
    },
    payments: [],
  };
  const host = mode === 'sandbox' ? 'sandbox-api.paddle.com' : 'api.paddle.com';
  const remote = vi.fn<typeof fetch>(async (url, init) => {
    if (
      init?.method !== 'GET' ||
      String(url) !== `https://${host}/transactions/${transactionId}`
    )
      throw new Error('Unexpected mocked provider call');
    return Response.json({ data: transaction });
  });
  vi.stubGlobal('fetch', remote);
  const begin = (id = transactionId, origin = issuer) =>
    t.fetch(BILLING_LINK_PATH, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ transactionId: id }),
    });
  const start = async (id = transactionId) => {
    const response = await begin(id);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const data = billingLinkResponseSchema.parse(await response.json());
    expect(data.accountOrigin).toBe(
      mode === 'sandbox'
        ? 'https://tablecards-dev.tofler.app'
        : 'https://tablecards.tofler.app',
    );
    expect(JSON.stringify(data)).not.toContain(id);
    return data.reference;
  };
  const resume = async (
    reference: string,
    expectedAccountId = auth.accountPublicId,
    trusted = true,
  ) => {
    const at = Math.floor(Date.now() / 1000);
    const token = await signCustomerContextToken(
      readCustomerSigningConfiguration(),
      {
        ...auth,
        sessionPublicId,
        contextType: 'account',
        tokenPublicId: 'token_email_checkout_fixture',
        role: 'owner',
        permissions: permissionsForRole('owner'),
        authorizedAt: at,
        expiresAt: at + 60,
      },
    );
    return t.fetch(BILLING_LINK_RESUME_PATH, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        'x-tofler-environment': environmentKey,
        ...(trusted
          ? { 'x-tofler-service-authorization': `Bearer ${serviceSecret}` }
          : {}),
      },
      body: JSON.stringify({ reference, expectedAccountId }),
    });
  };
  const read = async (response: Response) => {
    expect(response.status).toBe(200);
    const { checkoutUrl } = billingLinkResumeResponseSchema.parse(
      await response.json(),
    );
    expect(checkoutUrl).not.toContain(transactionId);
    const url = new URL(checkoutUrl);
    expect(url.origin).toBe(issuer);
    const handoff = parseBillingHandoffFragment(url.hash);
    if (!handoff) throw new Error('Missing billing handoff');
    const path =
      url.pathname === '/billing'
        ? `${BILLING_ORDER_STATUS_PATH}?order=${handoff.orderId}`
        : `${SUBSCRIPTION_RENEWAL_HANDOFF_PATH}?account=${handoff.orderId}`;
    return (proof = handoff.proof) =>
      t.fetch(path, {
        headers: {
          origin: issuer,
          authorization: `Bearer ${proof}`,
          'x-tofler-environment': environmentKey,
        },
      });
  };
  return {
    ...base,
    sessionId,
    begin,
    start,
    resume,
    read,
    remote,
    transaction,
  };
}

describe('Paddle email links', () => {
  it.each(['sandbox', 'live'] as const)(
    'resolves an authorized %s checkout once through the signed-in order path',
    async (mode) => {
      const { t, start, resume, read, remote } = await emailLinkFixture(
        'one_time',
        mode,
      );
      const reference = await start();
      expect(remote).not.toHaveBeenCalled();
      const [first, second] = await Promise.all([
        resume(reference),
        resume(reference),
      ]);
      expect([first.status, second.status].sort()).toEqual([200, 403]);
      expect(remote).toHaveBeenCalledTimes(1);
      const check = await read(first.ok ? first : second);
      const status = await check();
      expect(status.status).toBe(200);
      expect(await status.json()).toMatchObject({
        orderId: orderPublicId,
        status: 'checkout_pending',
        checkout: { mode, transactionId },
      });
      expect(
        await t.run(async (ctx) => ctx.db.query('accountPayments').first()),
      ).toBeNull();
    },
  );
  it('allows an owner to retry a declined pending order after a fresh provider check', async () => {
    const { t, resume, start, remote } = await emailLinkFixture();
    await t.run(async (ctx) => {
      const order = await ctx.db.query('accountOrders').unique();
      await ctx.db.patch(order!._id, {
        funding: { state: 'declined', reasonCode: 'provider_payment_failed' },
      });
    });
    expect((await resume(await start())).status).toBe(200);
    expect(remote).toHaveBeenCalledOnce();
  });
  it('refuses invalid origins, malformed IDs, wrong workspace or service, tampering, expiry and revoked sessions before any provider read', async () => {
    const { t, start, begin, resume, remote, auth, sessionId } =
      await emailLinkFixture();
    expect((await begin('invalid')).status).toBe(400);
    expect((await begin(transactionId, 'https://other.invalid')).ok).toBe(
      false,
    );
    const reference = await start();
    expect((await resume(reference, 'account_another_0001')).status).toBe(403);
    expect((await resume(reference, auth.accountPublicId, false)).status).toBe(
      401,
    );
    expect((await resume(await start('txn_' + 'x'.repeat(26)))).ok).toBe(false);
    expect(
      (
        await resume(
          (reference.startsWith('a') ? 'b' : 'a') + reference.slice(1),
        )
      ).ok,
    ).toBe(false);
    vi.setSystemTime(Date.now() + BILLING_LINK_WINDOW_MS);
    expect((await resume(reference)).ok).toBe(false);
    await t.run((ctx) => ctx.db.patch(sessionId, { revokedAt: Date.now() }));
    expect((await resume(await start())).ok).toBe(false);
    expect(remote).not.toHaveBeenCalled();
  });
  it('refuses already-paid links, mismatched provider facts and completed orders', async () => {
    const { t, start, resume, transaction, settlement, event, remote } =
      await emailLinkFixture();
    transaction.status = 'completed';
    expect((await resume(await start())).ok).toBe(false);
    transaction.status = 'ready';
    transaction.custom_data.bff_order_ref = 'wrong-dispatch-key';
    expect((await resume(await start())).ok).toBe(false);
    await t.mutation(
      internal.paymentEvents.settle,
      settlement(await event('email-settled')),
    );
    expect((await resume(await start())).ok).toBe(false);
    expect(remote).toHaveBeenCalledTimes(2);
  });
});

describe('Sandbox payment-method replacement', () => {
  const replacementId = `txn_${'r'.repeat(26)}`;
  const iso = (value: number) => new Date(value).toISOString();
  const issuedAt = now + 31_000;
  const expiresAt = billingHandoffExpiration(issuedAt);

  async function activeReplacement(role: 'admin' | 'member', migrate = true) {
    vi.useFakeTimers();
    vi.setSystemTime(issuedAt);
    const { t, auth, bind, event, settlement } = await fixture('monthly');
    await bind();
    await t.mutation(
      internal.paymentEvents.settle,
      settlement(await event('initial')),
    );
    await configureFixtureSigning();
    vi.stubEnv('BFF_PADDLE_SANDBOX_HANDOFF_SECRET', 'a'.repeat(43));
    vi.stubEnv(
      'BFF_PADDLE_SANDBOX_API_KEY',
      ['pdl', 'sdbx', 'apikey', 'a'.repeat(26), 'b'.repeat(22), 'ccc'].join(
        '_',
      ),
    );

    const actorSession = `session_checkout_${role}_0001`;
    const actorHandle = (role === 'admin' ? 'm' : 'n').repeat(43);
    const actorMembership = `membership_checkout_${role}_0001`;
    const actorCandidate = await t.mutation(
      internal.customerAuth.bootstrapCustomer,
      {
        environmentKey,
        provider: 'google',
        issuer: 'https://accounts.google.com',
        subject: `sandbox-checkout-${role}`,
        profile: {
          verifiedEmail: `fixture-${role}@example.invalid`,
          displayName: role,
        },
        candidates: {
          userPublicId: `user_checkout_${role}_0001`,
          accountPublicId: `other_account_checkout_${role}_0001`,
          membershipPublicId: `other_membership_checkout_${role}_0001`,
        },
        now,
      },
    );
    if (actorCandidate.kind !== 'ok')
      throw new Error('Missing replacement test actor');
    const userPublicId = actorCandidate.customer.user.id;
    const subscription = await t.run(async (ctx) => {
      const users = await ctx.db.query('businessUsers').collect();
      const user = users.find(
        (candidate) => candidate.publicId === userPublicId,
      );
      const accounts = await ctx.db.query('accounts').collect();
      const account = accounts.find(
        (candidate) => candidate.publicId === auth.accountPublicId,
      );
      const existing = await ctx.db.query('accountSubscriptions').first();
      if (!user || !account || !existing)
        throw new Error('Missing fixture subscription');
      await ctx.db.patch(user._id, {
        isTestUser: true,
        activeMembershipCount: user.activeMembershipCount + 1,
      });
      await ctx.db.patch(account._id, {
        activeMembershipCount: account.activeMembershipCount + 1,
      });
      await ctx.db.insert('memberships', {
        environmentId: account.environmentId,
        userId: user._id,
        accountId: account._id,
        publicId: actorMembership,
        role,
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert('businessSessions', {
        environmentId: account.environmentId,
        userId: user._id,
        publicId: actorSession,
        handleHash: actorHandle,
        provider: 'development',
        providerAuthenticatedAt: now,
        createdAt: now,
        lastSeenAt: now,
        idleExpiresAt: now + day,
        absoluteExpiresAt: now + day,
        cleanupAt: now + day,
      });
      return existing;
    });
    if (migrate) {
      vi.stubEnv('BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED', 'enabled');
      const staged = await t.mutation(internal.membershipMigration.stage, {
        environmentKey,
      });
      await t.mutation(internal.membershipMigration.activate, {
        environmentKey,
        expectedFingerprint: staged.fingerprint,
      });
    }
    const purpose = `payment-method:${auth.accountPublicId}:${actorMembership}:${subscription.publicId}:${subscription.revision}`;
    const consent = (timestamp: number, session = actorSession) =>
      makeBillingHandoff(environmentKey, purpose, session, timestamp);
    const read = async (
      method: 'GET' | 'POST',
      proof: string,
      accountId = auth.accountPublicId,
    ) =>
      t.fetch(`${SUBSCRIPTION_METHOD_HANDOFF_PATH}?account=${accountId}`, {
        method,
        headers: {
          origin: 'https://auth-dev.tofler.app',
          authorization: `Bearer ${proof}`,
          'x-tofler-environment': environmentKey,
        },
      });
    const context = {
      ...auth,
      userPublicId,
      membershipPublicId: actorMembership,
      sessionPublicId: actorSession,
      now: issuedAt,
    };
    const serviceSecret = 'synthetic-business-service-for-method-replacement';
    vi.stubEnv(
      'BFF_CHECKOUT_SERVICE_SECRETS_JSON',
      JSON.stringify({ [environmentKey]: serviceSecret }),
    );
    const timestamp = Math.floor(issuedAt / 1000);
    const token = await signCustomerContextToken(
      readCustomerSigningConfiguration(),
      {
        contextType: 'account',
        environmentKey,
        accountPublicId: auth.accountPublicId,
        membershipPublicId: actorMembership,
        userPublicId,
        sessionPublicId: actorSession,
        tokenPublicId: 'token_method_replacement_fixture',
        role,
        permissions: permissionsForRole(role),
        authorizedAt: timestamp,
        expiresAt: timestamp + 60,
      },
    );
    const launch = async (
      trusted: boolean,
      expectedAccountId = auth.accountPublicId,
    ) =>
      t.fetch(
        `${SUBSCRIPTION_METHOD_REPLACEMENT_PATH}?expectedAccountId=${expectedAccountId}`,
        {
          headers: {
            authorization: `Bearer ${token}`,
            'x-tofler-environment': environmentKey,
            ...(trusted
              ? { 'x-tofler-service-authorization': `Bearer ${serviceSecret}` }
              : {}),
          },
        },
      );
    return {
      t,
      event,
      context,
      subscription,
      consent,
      read,
      launch,
      actorMembership,
      actorHandle,
      auth,
    };
  }

  it('issues active and restricted Sandbox Admin sessions from the effective Studio benefits', async () => {
    const { t, subscription, actorHandle, auth } =
      await activeReplacement('admin');
    await t.run(async (ctx) => {
      const environment = await ctx.db.get(subscription.environmentId);
      if (!environment?.customerAuth) throw new Error('Missing fixture auth');
      await ctx.db.patch(environment._id, {
        customerAuth: {
          ...environment.customerAuth,
          accountPolicy: {
            ...environment.customerAuth.accountPolicy,
            maxAccountMembershipsPerUser: 2,
          },
        },
      });
      for (const [key, behavior, quantity] of [
        ['team_access', 'permission', 1],
        ['collaboration_seats', 'capacity', 5],
      ] as const) {
        await ctx.db.insert('accountBenefits', {
          environmentId: subscription.environmentId,
          accountId: subscription.accountId,
          contextKey: 'sandbox',
          effectKey: `studio-fixture:${key}`,
          scope: { kind: 'account' },
          scopeKey: 'account',
          source: {
            kind: 'order',
            orderId: subscription.initialOrderId,
            itemKey: 'studio',
            occurrenceKey: 'fixture-studio',
          },
          capability: { key, behavior },
          quantity,
          priority: 0,
          effectiveAt: subscription.periodStartAt,
          expiresAt: subscription.paidThroughAt,
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    const extendSession = () =>
      t.run(async (ctx) => {
        const session = await ctx.db
          .query('businessSessions')
          .withIndex('by_handle_hash', (q) => q.eq('handleHash', actorHandle))
          .unique();
        if (!session) throw new Error('Missing fixture session');
        await ctx.db.patch(session._id, {
          absoluteExpiresAt: subscription.paidThroughAt + day,
          idleExpiresAt: subscription.paidThroughAt + day,
          cleanupAt: subscription.paidThroughAt + day,
        });
      });
    const issue = (at: number) =>
      t.mutation(internal.sessions.issueContext, {
        environmentKey,
        handleHash: actorHandle,
        accountPublicId: auth.accountPublicId,
        tokenPublicId: 'token_sandbox_admin_check',
        now: at,
      });
    await extendSession();
    await expect(issue(issuedAt)).resolves.toMatchObject({
      kind: 'authorized',
      issuance: { role: 'admin', accountPublicId: auth.accountPublicId },
    });
    await extendSession();
    await expect(issue(subscription.paidThroughAt)).resolves.toMatchObject({
      kind: 'authorized',
      issuance: { role: 'admin', accountPublicId: auth.accountPublicId },
    });
  });

  it('refuses a legacy Admin proof after demotion in native membership storage', async () => {
    const { t, subscription, consent, read, actorMembership } =
      await activeReplacement('admin', false);
    const proof = await consent(issuedAt);
    vi.stubEnv('BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED', 'enabled');
    const staged = await t.mutation(internal.membershipMigration.stage, {
      environmentKey,
    });
    await t.mutation(internal.membershipMigration.activate, {
      environmentKey,
      expectedFingerprint: staged.fingerprint,
    });
    await t.run(async (ctx) => {
      const current = await ctx.db
        .query('accountMemberships')
        .filter((q) => q.eq(q.field('publicId'), actorMembership))
        .unique();
      const retired = await ctx.db
        .query('memberships')
        .filter((q) => q.eq(q.field('publicId'), actorMembership))
        .unique();
      if (!current || retired?.role !== 'admin')
        throw new Error('Legacy Admin evidence is missing');
      await ctx.db.patch(current._id, { role: 'member' });
    });
    const provider = remote(subscription);
    expect((await read('POST', proof)).status).toBe(403);
    expect(provider.fetcher).not.toHaveBeenCalled();
  });

  function remote(
    subscription: Awaited<ReturnType<typeof activeReplacement>>['subscription'],
  ) {
    const starts = iso(subscription.periodStartAt);
    const ends = iso(subscription.paidThroughAt);
    const providerSubscription = {
      id: subscription.providerSubscriptionId,
      customer_id: binding.customerId,
      address_id: binding.addressId,
      status: 'active',
      collection_mode: 'automatic',
      currency_code: 'USD',
      billing_cycle: { interval: 'month', frequency: 1 },
      current_billing_period: { starts_at: starts, ends_at: ends },
      scheduled_change: null,
      next_billed_at: ends,
      updated_at: starts,
      items: [
        {
          quantity: 1,
          recurring: true,
          status: 'active',
          price: {
            id: fixturePriceId,
            unit_price: { amount: '500', currency_code: 'USD' },
            tax_mode: 'external',
            billing_cycle: { interval: 'month', frequency: 1 },
            trial_period: null,
          },
        },
      ],
    };
    const transaction = {
      id: replacementId,
      subscription_id: subscription.providerSubscriptionId,
      customer_id: binding.customerId,
      address_id: binding.addressId,
      origin: 'subscription_payment_method_change',
      collection_mode: 'automatic',
      status: 'ready',
      currency_code: 'USD',
      created_at: iso(issuedAt),
      payments: [],
      details: {
        totals: {
          currency_code: 'USD',
          subtotal: '0',
          tax: '0',
          total: '0',
          grand_total: '0',
          balance: '0',
          credit: '0',
          credit_to_balance: '0',
        },
      },
    };
    let allocations = 0;
    const during: { subscription?: () => void; transaction?: () => void } = {};
    const fetcher = vi.fn(async (url: string) => {
      const path = new URL(url).pathname;
      if (path === `/subscriptions/${subscription.providerSubscriptionId}`) {
        during.subscription?.();
        return Response.json({ data: providerSubscription });
      }
      if (path.endsWith('/update-payment-method-transaction')) {
        allocations += 1;
        return Response.json({ data: transaction });
      }
      if (path === `/transactions/${replacementId}`) {
        during.transaction?.();
        return Response.json({ data: transaction });
      }
      throw new Error('Unexpected mocked provider call');
    });
    vi.stubGlobal('fetch', fetcher);
    return {
      providerSubscription,
      transaction,
      during,
      fetcher,
      allocations: () => allocations,
    };
  }

  it('lets an Admin confirm once while keeping orders, payments and benefits unchanged', async () => {
    const { t, context, subscription, read, event, launch } =
      await activeReplacement('admin');
    const paddle = remote(subscription);
    expect((await launch(false)).status).toBe(401);
    expect((await launch(true, 'account_other_workspace_1')).status).toBe(403);
    const reply = await launch(true);
    expect(reply.status).toBe(200);
    expect(reply.headers.get('cache-control')).toBe('no-store');
    const { checkoutUrl } = (await reply.json()) as { checkoutUrl: string };
    const url = new URL(checkoutUrl);
    expect(url.origin).toBe('https://auth-dev.tofler.app');
    expect(url.pathname).toBe('/billing/payment-method');
    expect(url.search).toBe('');
    const handoff = parseBillingHandoffFragment(url.hash);
    if (!handoff) throw new Error('Missing fixture handoff');
    const proof = handoff.proof;
    const countBusinessRecords = () =>
      t.run(async (ctx) => [
        (await ctx.db.query('accountOrders').collect()).length,
        (await ctx.db.query('accountPayments').collect()).length,
        (await ctx.db.query('accountBenefits').collect()).length,
      ]);
    const before = await countBusinessRecords();
    await expect(
      t.query(internal.paymentMethodReplacement.authorizeLaunch, context),
    ).resolves.toMatchObject({ _id: subscription._id });
    expect(await (await read('GET', proof)).json()).toEqual({
      state: 'available',
    });
    expect(paddle.fetcher).not.toHaveBeenCalled();
    const responses = await Promise.all([
      read('POST', proof),
      read('POST', proof),
    ]);
    const views = await Promise.all(
      responses.map((response) => response.json()),
    );
    expect(views).toContainEqual({
      state: 'ready',
      dueMinor: 0,
      mode: 'sandbox',
      providerTransactionId: replacementId,
    });
    expect(paddle.allocations()).toBe(1);
    paddle.transaction.status = 'completed';
    const receiptId = await event(
      'method_complete',
      'transaction.completed',
      replacementId,
      issuedAt,
    );
    await t.action(internal.paymentReconciliation.run, { eventId: receiptId });
    expect(await t.run((ctx) => ctx.db.get(receiptId))).toMatchObject({
      state: 'processed',
    });
    expect(await (await read('POST', proof)).json()).toEqual({
      state: 'completed',
    });
    expect(paddle.allocations()).toBe(1);
    expect(await countBusinessRecords()).toEqual(before);
  });

  it('refuses a Member before provider allocation even with a correctly signed synthetic handoff', async () => {
    const { t, context, consent, read, subscription, launch } =
      await activeReplacement('member');
    const paddle = remote(subscription);
    expect((await launch(true)).status).toBe(403);
    await expect(
      t.query(internal.paymentMethodReplacement.authorizeLaunch, context),
    ).rejects.toThrow('Only an eligible workspace owner or administrator');
    const response = await read('POST', await consent(issuedAt));
    expect(response.status).toBe(403);
    expect(paddle.fetcher).not.toHaveBeenCalled();
  });

  it('leaves past-due collection to Owner recovery and never allocates a replacement for it', async () => {
    const { consent, read, subscription } = await activeReplacement('admin');
    const paddle = remote(subscription);
    paddle.providerSubscription.status = 'past_due';
    expect(await (await read('POST', await consent(issuedAt))).json()).toEqual({
      state: 'review',
    });
    expect(paddle.allocations()).toBe(0);
  });

  it('refuses to dispatch when the proof expires during the active subscription read', async () => {
    const { t, consent, read, subscription } = await activeReplacement('admin');
    const paddle = remote(subscription);
    paddle.during.subscription = () => vi.setSystemTime(expiresAt);
    const response = await read('POST', await consent(issuedAt));
    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain(replacementId);
    expect(paddle.allocations()).toBe(0);
    expect(
      (await t.run((ctx) => ctx.db.get(subscription._id)))
        ?.paymentMethodReplacement,
    ).toBeUndefined();
  });

  it('fences expired consent and requires a new same-session confirmation for the already-bound zero transaction', async () => {
    const { t, context, consent, read, subscription } =
      await activeReplacement('admin');
    const paddle = remote(subscription);
    const old = await consent(issuedAt);
    paddle.during.transaction = () => vi.setSystemTime(expiresAt);
    const expired = await read('POST', old);
    expect(expired.status).toBe(401);
    expect(await expired.text()).not.toContain(replacementId);
    const before = (await t.run((ctx) => ctx.db.get(subscription._id)))
      ?.paymentMethodReplacement;
    expect(before).toMatchObject({
      state: 'bound',
      transactionId: replacementId,
      consentIssuedAt: issuedAt,
    });
    paddle.during.transaction = () => undefined;
    const newSession = 'session_checkout_admin_other';
    await t.run(async (ctx) => {
      const session = await ctx.db
        .query('businessSessions')
        .withIndex('by_environment_public_id', (q) =>
          q
            .eq('environmentId', subscription.environmentId)
            .eq('publicId', context.sessionPublicId),
        )
        .unique();
      if (!session) throw new Error('Missing fixture session');
      await ctx.db.insert('businessSessions', {
        environmentId: session.environmentId,
        userId: session.userId,
        publicId: newSession,
        handleHash: 'synthetic-new-session',
        provider: 'development',
        providerAuthenticatedAt: expiresAt,
        createdAt: expiresAt,
        lastSeenAt: expiresAt,
        idleExpiresAt: expiresAt + day,
        absoluteExpiresAt: expiresAt + day,
        cleanupAt: expiresAt + day,
      });
    });
    const fresh = await consent(expiresAt);
    paddle.fetcher.mockClear();
    expect((await read('GET', old)).status).toBe(401);
    expect(await (await read('GET', fresh)).json()).toEqual({
      state: 'available',
    });
    expect(
      await (await read('POST', await consent(expiresAt, newSession))).json(),
    ).toEqual({ state: 'review' });
    expect(paddle.fetcher).not.toHaveBeenCalled();

    paddle.transaction.details.totals.grand_total = '100';
    expect(await (await read('POST', fresh)).json()).toEqual({
      state: 'review',
    });
    expect(
      (await t.run((ctx) => ctx.db.get(subscription._id)))
        ?.paymentMethodReplacement?.claimKey,
    ).toBe(before?.claimKey);
    paddle.transaction.details.totals.grand_total = '0';
    vi.setSystemTime(expiresAt + 1);
    const concurrent = await consent(expiresAt + 1);
    const responses = await Promise.all([
      read('POST', fresh),
      read('POST', concurrent),
    ]);
    const views = await Promise.all(
      responses.map((response) => response.json()),
    );
    expect(views.filter((view) => view.state === 'ready')).toEqual([
      {
        state: 'ready',
        dueMinor: 0,
        mode: 'sandbox',
        providerTransactionId: replacementId,
      },
    ]);
    expect(views).toContainEqual({ state: 'review' });
    expect((await read('POST', old)).status).toBe(401);
    expect(paddle.allocations()).toBe(1);
    const after = (await t.run((ctx) => ctx.db.get(subscription._id)))
      ?.paymentMethodReplacement;
    expect(after).toMatchObject({
      state: 'bound',
      transactionId: replacementId,
      claimedAt: before?.claimedAt,
    });
    expect(after?.claimKey).not.toBe(before?.claimKey);
  });

  it.each(['due', 'wrong address'])(
    'holds an ambiguous allocation when provider returns %s',
    async (scenario) => {
      const { t, consent, read, subscription } =
        await activeReplacement('admin');
      const paddle = remote(subscription);
      if (scenario === 'due')
        paddle.transaction.details.totals.grand_total = '100';
      else paddle.transaction.address_id = `add_${'z'.repeat(26)}`;
      const proof = await consent(issuedAt);
      expect(await (await read('POST', proof)).json()).toEqual({
        state: 'review',
      });
      expect(await (await read('POST', proof)).json()).toEqual({
        state: 'review',
      });
      vi.setSystemTime(expiresAt);
      expect((await read('POST', proof)).status).toBe(401);
      expect(
        await (await read('POST', await consent(expiresAt))).json(),
      ).toEqual({ state: 'review' });
      expect(paddle.allocations()).toBe(1);
      expect(await t.run((ctx) => ctx.db.get(subscription._id))).toMatchObject({
        paymentMethodReplacement: { state: 'unknown' },
      });
    },
  );
});

const halfOffMoney = { ...money, discountMinor: 250, totalMinor: 250 };

function discountConfig(
  offerKey: string,
  availability: { kind: 'public'; code: string } | { kind: 'private' },
) {
  return {
    discountKey: 'fixture_promotion',
    revision: 1,
    label: 'Save 50%',
    providerDiscountId: fixtureDiscountId,
    appliesTo:
      offerKey === 'event_pass'
        ? ('this_order' as const)
        : ('first_bill' as const),
    amount: { kind: 'percent' as const, basisPoints: 5_000 },
    availability,
    offerKeys: [offerKey],
    neverPaidOnly: false,
    maximumPerAccount: 1,
    maximumRedemptions: 1,
    validFrom: now - day,
    validBefore: now + day,
    expectedActiveRevision: null,
  };
}

describe('Sandbox promotions and independent packs', () => {
  it.each([
    { lead: undefined, outcome: 'captured' },
    { lead: 36, outcome: 'opted_out' },
    { lead: 48, outcome: 'redeemed' },
  ] as const)(
    'issues once on the verified return and honors the $outcome reminder outcome',
    async ({ lead, outcome }) => {
      vi.useFakeTimers();
      vi.setSystemTime(now);
      const {
        t,
        operator,
        auth,
        quote,
        acceptance,
        sessionId,
        event,
        settlement,
      } = await fixture('monthly');
      await t.run((ctx) =>
        ctx.db.patch(sessionId, {
          idleExpiresAt: now + 31 * day,
          absoluteExpiresAt: now + 31 * day,
          cleanupAt: now + 31 * day,
        }),
      );
      if (outcome === 'captured') {
        vi.stubEnv('BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED', 'enabled');
        const staged = await t.mutation(internal.membershipMigration.stage, {
          environmentKey,
        });
        await t.mutation(internal.membershipMigration.activate, {
          environmentKey,
          expectedFingerprint: staged.fingerprint,
        });
        await t.run(async (ctx) => {
          const frozen = await ctx.db.query('memberships').unique();
          if (!frozen) throw new Error('Legacy membership evidence is missing');
          await ctx.db.patch(frozen._id, { role: 'member' });
        });
      }
      const returning = {
        ...discountConfig('planner_pro', { kind: 'private' }),
        neverPaidOnly: true,
        validBefore: now + 30 * day,
        returningAccountRule: {
          waitDays: 2,
          claimDays: 7,
          ...(lead ? { reminderLeadHours: lead } : {}),
        },
      };
      const discountConfigId = await operator.mutation(
        api.paymentSetup.publishDiscount,
        returning,
      );
      await expect(
        operator.mutation(api.paymentSetup.publishDiscount, {
          ...returning,
          discountKey: 'second_returning_rule',
        }),
      ).rejects.toThrow('already active');
      const arrival = { ...auth, sessionPublicId, now: now + 2 * day };
      await expect(
        t.mutation(internal.paymentOrders.recordAuthenticatedReturn, {
          ...arrival,
          now: arrival.now - 1,
        }),
      ).resolves.toEqual({ offers: ['planner_pro'] });
      vi.setSystemTime(arrival.now);
      await expect(
        t.query(internal.paymentOrders.available, {
          ...arrival,
          includePersonalOffer: true,
        }),
      ).resolves.toEqual({ offers: ['planner_pro'] });
      const showing = await Promise.all([
        t.mutation(internal.paymentOrders.recordAuthenticatedReturn, arrival),
        t.mutation(internal.paymentOrders.recordAuthenticatedReturn, arrival),
      ]);
      const due = showing[0]?.personalOffer;
      expect(due).toMatchObject({
        label: 'Save 50%',
        validBefore: arrival.now + 7 * day,
        reminder: 'scheduled',
      });
      expect(showing[1]?.personalOffer).toEqual(due);
      const [issued] = await t.run((ctx) =>
        ctx.db.query('accountCommercialAuthorizations').take(2),
      );
      expect(issued).toMatchObject({
        recipientUserId: expect.any(String),
        issuedAt: arrival.now,
        reminderDueAt: arrival.now + 7 * day - (lead ?? 24) * (day / 24),
      });
      expect(issued?.tokenDigest).toBeUndefined();
      if (!issued?.reminderDueAt || !due)
        throw new Error('Missing returning offer');
      expect(
        await t.run((ctx) =>
          ctx.db.query('accountCommercialAuthorizations').take(2),
        ),
      ).toHaveLength(1);

      if (outcome === 'opted_out') {
        await expect(
          t.mutation(internal.paymentOrders.recordAuthenticatedReturn, {
            ...arrival,
            now: arrival.now + day,
            optOutPromotionKey: due.key,
          }),
        ).resolves.toMatchObject({
          personalOffer: {
            validBefore: due.validBefore,
            reminder: 'opted_out',
          },
        });
      } else if (outcome === 'redeemed') {
        await t.mutation(internal.paymentOrders.saveQuote, {
          ...quote,
          now: arrival.now,
          discountConfigId,
          promotionSelection: { kind: 'personal', value: due.key },
          money: halfOffMoney,
        });
        const claim = await t.mutation(internal.paymentOrders.claimAcceptance, {
          ...acceptance,
          now: arrival.now,
        });
        if (!claim) throw new Error('Missing returning offer acceptance');
        await t.mutation(internal.paymentOrders.resolveDispatch, {
          orderId: claim.orderId,
          result: { kind: 'bound', transactionId },
          now: arrival.now,
        });
        const verified = settlement(await event('returning_offer_used'));
        await t.mutation(internal.paymentEvents.settle, {
          ...verified,
          money: halfOffMoney,
          capturedAt: arrival.now + 30_000,
          now: arrival.now + 31_000,
          capturedMinor: 250,
          subscription: {
            ...verified.subscription!,
            periodStartAt: arrival.now + 29_000,
            paidThroughAt: arrival.now + 30 * day,
            nextBillingAt: arrival.now + 30 * day,
          },
        });
        await expect(
          t.mutation(internal.paymentOrders.recordAuthenticatedReturn, {
            ...arrival,
            now: arrival.now + day,
          }),
        ).resolves.toEqual({ offers: ['planner_pro'] });
      }

      await vi.advanceTimersByTimeAsync(issued.reminderDueAt - arrival.now);
      await t.finishInProgressScheduledFunctions();
      const captured = await t.run((ctx) => ctx.db.get(issued._id));
      expect(captured?.reminderCapturedAt ?? null).toBe(
        outcome === 'captured' ? issued.reminderDueAt : null,
      );
      await expect(
        t.mutation(internal.paymentSetup.captureScheduledPromotionReminder, {
          authorizationId: issued._id,
        }),
      ).resolves.toBe(false);
      await expect(
        t.mutation(internal.paymentOrders.recordAuthenticatedReturn, {
          ...arrival,
          now: due.validBefore,
        }),
      ).resolves.toEqual({ offers: ['planner_pro'] });
      expect(
        await t.run((ctx) =>
          ctx.db.query('accountCommercialAuthorizations').take(2),
        ),
      ).toHaveLength(1);
    },
  );

  it('starts Studio with its base plan before any optional seat purchase', async () => {
    const { t, operator, auth, quote, offer } = await fixture('monthly');
    const studioOffer = {
      ...offer,
      offerKey: 'studio',
      label: 'Studio',
      items: [
        { ...offer.items[0]!, key: 'studio' },
        {
          ...offer.items[0]!,
          key: 'extra_seats',
          label: 'Extra seats',
          minQuantity: 0,
          maxQuantity: 20,
          providerPriceId: `pri_${'s'.repeat(26)}`,
        },
      ],
      expectedActiveRevision: null,
    };
    await operator.mutation(api.paymentSetup.publishOffer, studioOffer);
    const prepared = await t.query(internal.paymentOrders.prepareQuote, {
      ...auth,
      offerKey: 'studio',
      sessionPublicId: quote.sessionPublicId,
      now,
      returnUrl: quote.returnUrl,
    });
    expect(prepared).toMatchObject({
      kind: 'preview',
      items: [{ itemKey: 'studio', quantity: 1 }],
    });
    await expect(
      operator.mutation(api.paymentSetup.publishOffer, {
        ...studioOffer,
        offerKey: 'empty_studio',
        items: studioOffer.items.slice(1),
      }),
    ).rejects.toThrow('offer is invalid');
  });

  it('only presents a due never-paid fixture once and captures at most one reminder', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const { t, operator, auth, offer } = await fixture('monthly');
    const discountConfigId = await operator.mutation(
      api.paymentSetup.publishDiscount,
      {
        ...discountConfig('planner_pro', { kind: 'private' }),
        neverPaidOnly: true,
        validBefore: now + 30 * day,
      },
    );
    const issueArgs = {
      accountPublicId: auth.accountPublicId,
      discountConfigId,
      tokenDigest: 'A'.repeat(43),
      claimDays: 7,
      delivery: 'fixture_capture' as const,
      activationDelayDays: 2,
    };
    await expect(
      operator.mutation(api.paymentSetup.issuePrivateOffer, issueArgs),
    ).rejects.toThrow('activation delay');
    vi.setSystemTime(now + 3 * day);
    const { id, validBefore } = await operator.mutation(
      api.paymentSetup.issuePrivateOffer,
      issueArgs,
    );
    expect(validBefore).toBe(now + 10 * day);
    await expect(
      operator.mutation(api.paymentSetup.capturePrivateOfferReminder, {
        authorizationId: id,
      }),
    ).resolves.toBe(false);
    const present = async (time: number) =>
      await t.run(async (ctx) => {
        const account = (await ctx.db.query('accounts').first())!;
        return await visibleAccountPromotion(
          ctx,
          account,
          account.ownerUserId,
          [offer],
          time,
        );
      });
    expect(await present(now + 3 * day)).toEqual({
      key: 'fixture_promotion',
      label: 'Save 50%',
      validBefore,
      offers: ['planner_pro'],
      reminder: 'scheduled',
    });
    vi.setSystemTime(validBefore - day);
    await expect(
      operator.mutation(api.paymentSetup.capturePrivateOfferReminder, {
        authorizationId: id,
      }),
    ).resolves.toBe(true);
    await expect(
      operator.mutation(api.paymentSetup.capturePrivateOfferReminder, {
        authorizationId: id,
      }),
    ).resolves.toBe(false);
    expect(await present(validBefore)).toBeNull();
  });

  it('rejects native discount exposure, recurrence, amount, and price mismatches', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const { t, operator, quote, auth } = await fixture();
    const discountConfigId = await operator.mutation(
      api.paymentSetup.publishDiscount,
      {
        ...discountConfig('event_pass', { kind: 'public', code: 'FIXED200' }),
        amount: { kind: 'fixed', amountMinor: 200, currency: 'USD' },
      },
    );
    const prepared = await t.query(internal.paymentOrders.prepareQuote, {
      ...auth,
      sessionPublicId,
      now,
      offerKey: 'event_pass',
      returnUrl: quote.returnUrl,
      projectPublicId,
      promotionSelection: { kind: 'code', value: 'FIXED200' },
    });
    if (prepared.kind !== 'preview' || !prepared.promotion)
      throw new Error('Missing prepared promotion');
    expect(prepared.promotion.discountConfigId).toBe(discountConfigId);
    const native = {
      id: fixtureDiscountId,
      status: 'active',
      type: 'flat',
      amount: '200',
      currency_code: 'USD',
      recur: false,
      maximum_recurring_intervals: null,
      enabled_for_checkout: false,
      restrict_to: [fixturePriceId],
      expires_at: null,
    } as const;
    const nativeDiscount = { ...native, restrict_to: [...native.restrict_to] };
    expect(
      exactNativeDiscount(
        prepared.promotion,
        prepared.items,
        nativeDiscount,
        now,
      ),
    ).toBe(true);
    for (const change of [
      { enabled_for_checkout: true },
      { recur: true },
      { amount: '250' },
      { restrict_to: [] },
    ]) {
      expect(
        exactNativeDiscount(
          prepared.promotion,
          prepared.items,
          { ...nativeDiscount, ...change },
          now,
        ),
      ).toBe(false);
    }
  });

  it.each(['fixed_days', 'persistent'] as const)(
    'grants an independent %s pack without replacing a monthly plan',
    async (lifetime) => {
      const {
        t,
        operator,
        auth,
        quote,
        acceptance,
        offer,
        bind,
        event,
        settlement,
      } = await fixture('monthly');
      await bind();
      await t.mutation(
        internal.paymentEvents.settle,
        settlement(await event('monthly_before_pack')),
      );
      const offerConfigId = await operator.mutation(
        api.paymentSetup.publishOffer,
        {
          ...offer,
          offerKey: 'ai_credit_pack',
          cadence: 'one_time',
          label: 'AI credit pack',
          items: [
            {
              ...offer.items[0]!,
              benefits: [
                {
                  capability: {
                    key: 'ai_background_batch',
                    behavior: 'consumable',
                  },
                  quantity: 5,
                  scope: 'account',
                  interval:
                    lifetime === 'fixed_days'
                      ? { kind: 'fixed_days', days: 7 }
                      : { kind: 'persistent' },
                },
              ],
            },
          ],
          expectedActiveRevision: null,
        },
      );
      const pack = {
        ...quote,
        offerConfigId,
        offerKey: 'ai_credit_pack',
        orderPublicId: 'order_credit_pack_000001',
      };
      await t.mutation(internal.paymentOrders.saveQuote, pack);
      const claim = await t.mutation(internal.paymentOrders.claimAcceptance, {
        ...acceptance,
        orderPublicId: pack.orderPublicId,
        acceptanceKey: 'accept_credit_pack_order_001',
      });
      if (!claim) throw new Error('Missing credit pack acceptance');
      const packTransactionId = `txn_${'p'.repeat(26)}`;
      await t.mutation(internal.paymentOrders.resolveDispatch, {
        orderId: claim.orderId,
        result: { kind: 'bound', transactionId: packTransactionId },
        now,
      });
      const settled = settlement(
        await event('pack_funded', 'transaction.completed', packTransactionId),
      );
      await t.mutation(internal.paymentEvents.settle, {
        ...settled,
        subscription: undefined,
        paymentPublicId: 'payment_credit_pack_001',
      });
      const active = await t.query(internal.productAccess.currentForAccount, {
        ...auth,
        now: now + 31_000,
      });
      const expired = await t.query(internal.productAccess.currentForAccount, {
        ...auth,
        now: now + 8 * day,
      });
      expect(active).toMatchObject({
        offerKey: 'planner_pro',
        unitGrants: [{ unitType: 'ai_background_batch', allowance: 7 }],
      });
      expect(expired).toMatchObject({
        offerKey: 'planner_pro',
        unitGrants: [
          {
            unitType: 'ai_background_batch',
            allowance: lifetime === 'fixed_days' ? 2 : 7,
          },
        ],
      });
      const packSources = await t.run(async (ctx) =>
        (await ctx.db.query('accountBenefits').collect()).filter(
          (source) =>
            source.source.kind === 'order' &&
            source.source.orderId === claim.orderId,
        ),
      );
      expect(packSources).toHaveLength(1);
      expect(packSources[0]?.quantity).toBe(5);
      expect(packSources[0]?.expiresAt).toBe(
        lifetime === 'fixed_days' ? now + 30_000 + 7 * day : undefined,
      );
    },
  );

  it('reserves an account claim once under parallel acceptance and reopens it after verified cancellation', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const { t, operator, quote, acceptance } = await fixture();
    const discountConfigId = await operator.mutation(
      api.paymentSetup.publishDiscount,
      discountConfig('event_pass', { kind: 'public', code: 'EVENT50' }),
    );
    const promotionQuote = {
      ...quote,
      discountConfigId,
      promotionSelection: { kind: 'code' as const, value: 'event50' },
      money: halfOffMoney,
    };
    const otherOrderPublicId = 'order_second_promotion_001';
    await t.mutation(internal.paymentOrders.saveQuote, promotionQuote);
    await t.mutation(internal.paymentOrders.saveQuote, {
      ...promotionQuote,
      orderPublicId: otherOrderPublicId,
    });
    const parallel = await Promise.allSettled([
      t.mutation(internal.paymentOrders.claimAcceptance, acceptance),
      t.mutation(internal.paymentOrders.claimAcceptance, {
        ...acceptance,
        orderPublicId: otherOrderPublicId,
        acceptanceKey: 'second_promotion_acceptance',
      }),
    ]);
    const dispatched = parallel.find((entry) => entry.status === 'fulfilled');
    if (dispatched?.status !== 'fulfilled' || !dispatched.value)
      throw new Error('Exactly one promotion should be reserved');
    expect(
      parallel.filter((entry) => entry.status === 'fulfilled'),
    ).toHaveLength(1);
    const claimedOrder = await t.run((ctx) =>
      ctx.db.get(dispatched.value!.orderId),
    );
    expect(claimedOrder?.discountRedemptionId).toBeDefined();
    await t.mutation(internal.paymentOrders.resolveDispatch, {
      orderId: dispatched.value.orderId,
      result: { kind: 'cancelled', code: 'provider_rejected' },
      now,
    });
    const orderPublicId =
      claimedOrder?.publicId === quote.orderPublicId
        ? otherOrderPublicId
        : quote.orderPublicId;
    await expect(
      t.mutation(internal.paymentOrders.claimAcceptance, {
        ...acceptance,
        orderPublicId,
        acceptanceKey: 'third_promotion_acceptance',
      }),
    ).resolves.toMatchObject({
      promotion: { providerDiscountId: fixtureDiscountId },
    });
    const claims = await t.run((ctx) =>
      ctx.db.query('accountDiscountRedemptions').collect(),
    );
    expect(claims.map((claim) => claim.state).sort()).toEqual([
      'released',
      'reserved',
    ]);
  });

  it('releases the claim when cancellation is first verified by lookup and ignores the later duplicate notification', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const { t, operator, quote, acceptance, event } = await fixture();
    const discountConfigId = await operator.mutation(
      api.paymentSetup.publishDiscount,
      discountConfig('event_pass', { kind: 'public', code: 'EVENT50' }),
    );
    const promotionQuote = {
      ...quote,
      discountConfigId,
      promotionSelection: { kind: 'code' as const, value: 'EVENT50' },
      money: halfOffMoney,
    };
    await t.mutation(internal.paymentOrders.saveQuote, promotionQuote);
    const claim = await t.mutation(
      internal.paymentOrders.claimAcceptance,
      acceptance,
    );
    if (!claim) throw new Error('Missing promotion acceptance');
    await t.mutation(internal.paymentOrders.resolveDispatch, {
      orderId: claim.orderId,
      result: { kind: 'bound', transactionId },
      now,
    });

    const lookupAt = now + 10_000;
    await t.mutation(internal.paymentOrders.noteCancelledOrderLookup, {
      orderId: claim.orderId,
      transactionId,
      now: lookupAt,
    });
    const original = await t.run(async (ctx) => ({
      order: await ctx.db.get(claim.orderId),
      redemption: await ctx.db
        .query('accountDiscountRedemptions')
        .withIndex('by_order', (q) => q.eq('orderId', claim.orderId))
        .unique(),
    }));
    expect(original.order).toMatchObject({ state: 'cancelled' });
    expect(original.redemption).toMatchObject({
      state: 'released',
      releasedAt: lookupAt,
    });

    const orderPublicId = 'order_after_cancel_lookup_00001';
    await t.mutation(internal.paymentOrders.saveQuote, {
      ...promotionQuote,
      orderPublicId,
      now: lookupAt,
    });
    const next = await t.mutation(internal.paymentOrders.claimAcceptance, {
      ...acceptance,
      orderPublicId,
      acceptanceKey: 'accept_after_cancel_lookup_0001',
      now: lookupAt,
    });
    if (!next) throw new Error('Released promotion could not be reclaimed');
    const eventId = await event(
      'late_cancel_lookup_order',
      'transaction.canceled',
    );
    await t.mutation(internal.paymentEvents.noteStatus, {
      eventId,
      result: 'cancelled',
      now: now + 31_000,
    });

    const final = await t.run(async (ctx) => ({
      receipt: await ctx.db.get(eventId),
      oldRedemption: await ctx.db
        .query('accountDiscountRedemptions')
        .withIndex('by_order', (q) => q.eq('orderId', claim.orderId))
        .unique(),
      newRedemption: await ctx.db
        .query('accountDiscountRedemptions')
        .withIndex('by_order', (q) => q.eq('orderId', next.orderId))
        .unique(),
    }));
    expect(final.receipt).toMatchObject({
      state: 'processed',
      orderId: claim.orderId,
    });
    expect(final.oldRedemption).toEqual(original.redemption);
    expect(final.newRedemption).toMatchObject({ state: 'reserved' });
  });

  it('binds a private offer to one recipient and keeps its original expiry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const { t, operator, quote, offer } = await fixture('monthly');
    const discountConfigId = await operator.mutation(
      api.paymentSetup.publishDiscount,
      {
        ...discountConfig('planner_pro', { kind: 'private' }),
        neverPaidOnly: true,
        validBefore: now + 30 * day,
      },
    );
    const digest = 'A'.repeat(43);
    const authorization = await operator.mutation(
      api.paymentSetup.issuePrivateOffer,
      {
        accountPublicId: quote.accountPublicId,
        discountConfigId,
        tokenDigest: digest,
        claimDays: 7,
        delivery: 'operator',
      },
    );
    expect(authorization.validBefore).toBe(now + 7 * day);
    await expect(
      operator.mutation(api.paymentSetup.issuePrivateOffer, {
        accountPublicId: quote.accountPublicId,
        discountConfigId,
        tokenDigest: 'B'.repeat(43),
        claimDays: 7,
        delivery: 'operator',
      }),
    ).rejects.toThrow('already issued');
    await expect(
      t.query(internal.paymentOrders.prepareQuote, {
        environmentKey,
        userPublicId: quote.userPublicId,
        accountPublicId: quote.accountPublicId,
        membershipPublicId: quote.membershipPublicId,
        sessionPublicId,
        now,
        offerKey: quote.offerKey,
        returnUrl: quote.returnUrl,
        promotionSelection: { kind: 'link', value: digest },
      }),
    ).resolves.toMatchObject({
      promotion: { authorizationId: authorization.id, appliesTo: 'first_bill' },
    });
    const { account, user } = await t.run(async (ctx) => ({
      account: (await ctx.db.query('accounts').first())!,
      user: (await ctx.db.query('businessUsers').first())!,
    }));
    await expect(
      t.run((ctx) =>
        resolveOrderPromotion(ctx, {
          selection: { kind: 'link', value: digest },
          account,
          userId: user._id,
          offer,
          now: authorization.validBefore,
        }),
      ),
    ).rejects.toThrow('unavailable');
    const forward = await t.mutation(internal.customerAuth.bootstrapCustomer, {
      environmentKey,
      provider: 'google',
      issuer: 'https://accounts.google.com',
      subject: 'unrelated-promotion-recipient',
      profile: {
        verifiedEmail: 'unrelated@example.invalid',
        displayName: 'Another owner',
      },
      candidates: {
        userPublicId: 'user_promo_forwarded_0001',
        accountPublicId: 'account_promo_forwarded_001',
        membershipPublicId: 'membership_promo_forward_001',
      },
      now,
    });
    if (forward.kind !== 'ok')
      throw new Error('Missing forwarded offer test identity');
    const other = await t.run((ctx) =>
      ctx.db
        .query('accounts')
        .withIndex('by_environment_public_id', (q) =>
          q
            .eq('environmentId', account.environmentId)
            .eq('publicId', forward.customer.accounts[0]?.id ?? ''),
        )
        .first(),
    );
    if (!other) throw new Error('Missing forwarded offer target account');
    await expect(
      t.run((ctx) =>
        resolveOrderPromotion(ctx, {
          selection: { kind: 'link', value: digest },
          account: other,
          userId: other.ownerUserId,
          offer,
          now,
        }),
      ),
    ).rejects.toThrow('unavailable');
  });
});

describe('configured live checkout', () => {
  it('previews a first live purchase from a trusted request and keeps a failed quote unactivated', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now + 31_000);
    const { t, auth, quote } = await fixture('one_time', 'live');
    await configureFixtureSigning();
    vi.stubEnv('BFF_PADDLE_LIVE_HANDOFF_SECRET', 'a'.repeat(43));
    vi.stubEnv(
      'BFF_PADDLE_LIVE_API_KEY',
      ['pdl', 'live', 'apikey', 'a'.repeat(26), 'b'.repeat(22), 'ccc'].join(
        '_',
      ),
    );
    const serviceSecret = 'synthetic-business-service-for-initial-live-quote';
    vi.stubEnv(
      'BFF_CHECKOUT_SERVICE_SECRETS_JSON',
      JSON.stringify({ [auth.environmentKey]: serviceSecret }),
    );
    const timestamp = Math.floor(Date.now() / 1000);
    const token = await signCustomerContextToken(
      readCustomerSigningConfiguration(),
      {
        contextType: 'account',
        ...auth,
        sessionPublicId,
        tokenPublicId: 'live_checkout_quote_fixture_token',
        role: 'owner',
        permissions: permissionsForRole('owner'),
        authorizedAt: timestamp,
        expiresAt: timestamp + 60,
      },
    );
    let matchingAddress: Record<string, unknown> | undefined;
    let validQuote = false;
    const providerFetch = vi.fn<typeof fetch>(async (url, init) => {
      const parsed = new URL(String(url));
      expect(parsed.origin).toBe('https://api.paddle.com');
      if (parsed.pathname === '/customers') {
        return Response.json({
          data: [
            {
              id: binding.customerId,
              email: 'fixture@example.invalid',
              status: 'active',
            },
          ],
          meta: { pagination: { has_more: false } },
        });
      }
      if (parsed.pathname === `/customers/${binding.customerId}/addresses`) {
        if (init?.method === 'POST') {
          const supplied = JSON.parse(String(init.body)) as Record<
            string,
            unknown
          >;
          matchingAddress = {
            id: binding.addressId,
            status: 'active',
            customer_id: binding.customerId,
            ...supplied,
          };
          return Response.json({ data: matchingAddress });
        }
        return Response.json({
          data: matchingAddress ? [matchingAddress] : [],
          meta: { pagination: { has_more: false } },
        });
      }
      if (parsed.pathname === '/transactions/preview') {
        if (!validQuote) return Response.json({ error: {} }, { status: 422 });
        return Response.json({
          data: {
            customer_id: binding.customerId,
            address_id: binding.addressId,
            discount_id: null,
            currency_code: 'USD',
            items: [
              {
                quantity: 1,
                price: {
                  id: fixturePriceId,
                  unit_price: { amount: '500', currency_code: 'USD' },
                  tax_mode: 'external',
                  billing_cycle: null,
                  trial_period: null,
                },
              },
            ],
            details: {
              totals: {
                currency_code: 'USD',
                subtotal: '500',
                discount: '0',
                tax: '0',
                total: '500',
                credit: '0',
                grand_total: '500',
                balance: '500',
              },
              line_items: [{ price_id: fixturePriceId, quantity: 1 }],
            },
          },
        });
      }
      throw new Error('Unexpected mocked provider request');
    });
    vi.stubGlobal('fetch', providerFetch);
    const preview = (offerKey: string) =>
      t.fetch(BILLING_ORDER_PREVIEW_PATH, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          'x-tofler-environment': auth.environmentKey,
          'x-tofler-service-authorization': `Bearer ${serviceSecret}`,
        },
        body: JSON.stringify({
          offerKey,
          expectedAccountId: auth.accountPublicId,
          returnUrl: quote.returnUrl,
          resource: { kind: 'project', publicId: projectPublicId },
          billingLocation: { country: 'AU', postalCode: '2000' },
        }),
      });
    expect((await preview('unavailable')).ok).toBe(false);
    expect(providerFetch).not.toHaveBeenCalled();
    expect((await preview('event_pass')).ok).toBe(false);
    const account = await t.run((ctx) => ctx.db.query('accounts').unique());
    expect(account?.liveBilling).toBeUndefined();
    validQuote = true;
    const response = await preview('event_pass');
    expect(response.status).toBe(201);
    const { checkoutUrl } = (await response.json()) as { checkoutUrl: string };
    expect(new URL(checkoutUrl).origin).toBe('https://auth.tofler.app');
    const order = await t.run((ctx) => ctx.db.query('accountOrders').unique());
    expect(order).toMatchObject({ contextKey: 'live', state: 'quoted', money });
    expect(
      providerFetch.mock.calls.filter(
        ([url, init]) =>
          String(url).includes('/addresses') && init?.method === 'POST',
      ),
    ).toHaveLength(1);
  });

  it('lets a regular owner set up billing once and funds one live order across replays', async () => {
    const { t, auth, quote, bind, event, settlement } = await fixture(
      'one_time',
      'live',
    );
    const scope = { ...auth, sessionPublicId, now };
    await expect(
      t.query(internal.paymentOrders.available, scope),
    ).resolves.toMatchObject({
      offers: ['event_pass'],
      billingLocationRequired: true,
    });
    await expect(
      t.query(internal.paymentSetup.liveBillingSetup, scope),
    ).resolves.toMatchObject({
      email: 'fixture@example.invalid',
    });
    const addressKey = 'synthetic-billing-address-claim';
    const claim = { ...scope, addressKey };
    expect(
      (
        await Promise.all([
          t.mutation(internal.paymentSetup.claimLiveBillingAddress, claim),
          t.mutation(internal.paymentSetup.claimLiveBillingAddress, claim),
        ])
      ).sort(),
    ).toEqual([false, true]);
    await t.mutation(internal.paymentSetup.attachLiveBilling, {
      ...claim,
      binding: { ...binding, provider: { ...provider, mode: 'live' } },
    });
    await expect(
      t.query(internal.paymentOrders.available, scope),
    ).resolves.toEqual({
      offers: ['event_pass'],
    });
    const orderId = await bind();
    await expect(
      t.query(internal.paymentOrders.readOrder, {
        ...orderArgs,
        environmentKey: quote.environmentKey,
        now,
      }),
    ).resolves.toMatchObject({
      checkout: { provider: 'paddle', mode: 'live', transactionId },
    });
    const receipt = await event('live');
    const replay = await event('live');
    expect(replay).toBe(receipt);
    await t.mutation(internal.paymentEvents.settle, settlement(receipt));
    await t.mutation(internal.paymentEvents.settle, settlement(replay));
    const state = await t.run(async (ctx) => ({
      order: await ctx.db.get(orderId),
      payments: await ctx.db.query('accountPayments').collect(),
      benefits: await ctx.db.query('accountBenefits').collect(),
    }));
    expect(state.order).toMatchObject({
      contextKey: 'live',
      state: 'fulfilled',
    });
    await expect(
      t.query(internal.productAccess.currentForAccount, {
        ...auth,
        now: now + 31_001,
        resource: { resourceKind: 'project', resourceKey: projectPublicId },
      }),
    ).resolves.toMatchObject({
      source: 'provider',
      billing: { contextKey: 'live' },
    });
    expect(state.payments).toHaveLength(1);
    expect(
      state.benefits.filter((benefit) => benefit.source.kind === 'order'),
    ).toMatchObject([{ contextKey: 'live', quantity: 2 }]);
  });

  it('rejects a Sandbox event on production even when the connection labels match', async () => {
    const { t } = await fixture('monthly', 'live');
    await expect(
      t.mutation(internal.paymentEvents.receive, {
        provider,
        providerEventId: 'evt_bad_environment',
        kind: 'transaction.completed',
        providerObjectId: transactionId,
        providerOccurredAt: now,
        payloadDigest: 'a'.repeat(64),
        now,
      }),
    ).rejects.toThrow('Unknown payment connection');
  });
});

describe('Sandbox checkout and verified funding', () => {
  it('migrates only the default opening balance and closes the legacy mock writer', async () => {
    const { t, auth } = await fixture();
    expect(await t.query(internal.checkouts.availability, auth)).toEqual({
      available: false,
    });
    const state = await t.run(async (ctx) => ({
      legacy: await ctx.db.query('accountAccessGrants').first(),
      benefits: await ctx.db.query('accountBenefits').collect(),
      orders: await ctx.db.query('accountOrders').collect(),
    }));
    expect(state.legacy?.source).toBe('default');
    expect(state.orders).toHaveLength(0);
    expect(state.benefits).toHaveLength(3);
    expect(
      state.benefits.every(
        (benefit) => benefit.source.kind === 'legacy_default',
      ),
    ).toBe(true);
  });

  it('only claims an exact, current quote once and invalidates a revoked session', async () => {
    const { t, quote, acceptance, sessionId } = await fixture();
    await t.mutation(internal.paymentOrders.saveQuote, quote);
    await expect(
      t.mutation(internal.paymentOrders.claimAcceptance, {
        ...acceptance,
        termsDigest: 'c'.repeat(64),
      }),
    ).rejects.toThrow('quote changed');
    const claims = await Promise.all([
      t.mutation(internal.paymentOrders.claimAcceptance, acceptance),
      t.mutation(internal.paymentOrders.claimAcceptance, acceptance),
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    await t.run(async (ctx) => ctx.db.patch(sessionId, { revokedAt: now }));
    await expect(
      t.query(internal.paymentOrders.readOrder, { ...orderArgs, now }),
    ).rejects.toThrow('current session');
  });

  it('requires a new quote after a new offer revision and rejects an unregistered return origin', async () => {
    const { t, quote, operator, acceptance, offer } = await fixture();
    await expect(
      t.mutation(internal.paymentOrders.saveQuote, {
        ...quote,
        returnUrl: 'https://outside.example.invalid/settings',
      }),
    ).rejects.toThrow('origin is unregistered');
    await t.mutation(internal.paymentOrders.saveQuote, quote);
    await operator.mutation(api.paymentSetup.publishOffer, {
      ...offer,
      revision: 2,
      expectedActiveRevision: 1,
    });
    await expect(
      t.mutation(internal.paymentOrders.claimAcceptance, acceptance),
    ).rejects.toThrow('no longer available');
  });

  it('resumes an interrupted order without dispatching a second transaction', async () => {
    const { t, quote, acceptance } = await fixture();
    await t.mutation(internal.paymentOrders.saveQuote, quote);
    const claim = await t.mutation(
      internal.paymentOrders.claimAcceptance,
      acceptance,
    );
    if (!claim) throw new Error('Missing fixture claim');
    await t.mutation(internal.paymentOrders.resolveDispatch, {
      orderId: claim.orderId,
      result: { kind: 'review', code: 'dispatch_unknown' },
      now,
    });
    await expect(
      t.mutation(internal.paymentOrders.claimAcceptance, acceptance),
    ).resolves.toBeNull();
    await expect(
      t.query(internal.paymentOrders.loadInterruptedDispatch, {
        orderPublicId,
        now,
      }),
    ).resolves.toMatchObject({ order: { state: 'reconciling' } });
    await expect(
      t.mutation(internal.paymentOrders.bindRecoveredDispatch, {
        orderId: claim.orderId,
        dispatchKey: 'wrong-command',
        transactionId,
        now,
      }),
    ).rejects.toThrow('changed during recovery');
    await t.mutation(internal.paymentOrders.bindRecoveredDispatch, {
      orderId: claim.orderId,
      dispatchKey: claim.correlationKey,
      transactionId,
      now,
    });
    const status = await t.query(internal.paymentOrders.readOrder, {
      ...orderArgs,
      now,
    });
    expect(status).toMatchObject({
      status: 'checkout_pending',
      checkout: { transactionId },
    });
    expect(
      await t.run(async (ctx) => ctx.db.query('accountPayments').first()),
    ).toBeNull();
  });

  it('signed receipt deduplication and separate redelivery only fund the exact event once', async () => {
    const { t, bind, event, settlement } = await fixture();
    await bind();
    const receipt = await event('first');
    expect(await event('first')).toBe(receipt);
    const second = await event('redelivery');
    await Promise.all([
      t.mutation(internal.paymentEvents.settle, settlement(receipt)),
      t.mutation(internal.paymentEvents.settle, settlement(second)),
    ]);
    const state = await t.run(async (ctx) => ({
      orders: await ctx.db.query('accountOrders').collect(),
      payments: await ctx.db.query('accountPayments').collect(),
      benefits: await ctx.db.query('accountBenefits').collect(),
    }));
    expect(state.orders[0]?.state).toBe('fulfilled');
    expect(state.payments).toHaveLength(1);
    expect(
      state.benefits.filter((benefit) => benefit.source.kind === 'order'),
    ).toMatchObject([
      {
        quantity: 2,
        effectiveAt: now + 30_000,
        expiresAt: now + 30_000 + 90 * day,
        scope: {
          kind: 'resource',
          resourceKind: 'project',
          resourceKey: projectPublicId,
        },
      },
    ]);
  });

  it('retains a mismatched collection with no order allocation or paid benefits', async () => {
    const { t, bind, event, settlement } = await fixture();
    await bind();
    await t.mutation(internal.paymentEvents.settle, {
      ...settlement(await event('wrong-total')),
      capturedMinor: 501,
      money: { ...money, totalMinor: 501 },
    });
    const state = await t.run(async (ctx) => ({
      order: await ctx.db.query('accountOrders').first(),
      payment: await ctx.db.query('accountPayments').first(),
      benefits: await ctx.db.query('accountBenefits').collect(),
    }));
    expect(state.order).toMatchObject({
      state: 'reconciling',
      funding: { state: 'mismatch' },
    });
    expect(state.payment).toMatchObject({ state: 'mismatch', allocations: [] });
    expect(
      state.benefits.filter((benefit) => benefit.source.kind === 'order'),
    ).toHaveLength(0);
  });

  it('ignores a stale failed event after initial funding and keeps the paid monthly coverage', async () => {
    const { t, bind, event, settlement } = await fixture('monthly');
    const orderId = await bind();
    await t.mutation(
      internal.paymentEvents.settle,
      settlement(await event('monthly')),
    );
    await t.mutation(internal.paymentEvents.noteStatus, {
      eventId: await event('old-failure', 'transaction.payment_failed'),
      result: 'payment_failed',
      now: now + 90_000,
    });
    const state = await t.run(async (ctx) => ({
      order: await ctx.db.get(orderId),
      subscription: await ctx.db.query('accountSubscriptions').first(),
      benefits: await ctx.db.query('accountBenefits').collect(),
    }));
    expect(state.order?.funding.state).toBe('collected');
    expect(state.subscription).toMatchObject({
      state: 'active',
      paidThroughAt: now + 30 * day,
    });
    expect(
      state.benefits.filter((benefit) => benefit.source.kind === 'order')[0],
    ).toMatchObject({ effectiveAt: now + 29_000, expiresAt: now + 30 * day });
  });

  it('binds the private handoff to one order, one Business and a finite expiry', async () => {
    vi.stubEnv('BFF_PADDLE_SANDBOX_HANDOFF_SECRET', 'a'.repeat(43));
    vi.stubEnv('BFF_PADDLE_SANDBOX_CONNECTION', provider.connectionKey);
    vi.stubEnv('BFF_CUSTOMER_AUTH_ISSUER', 'https://auth-dev.tofler.app');
    const proof = await makeBillingHandoff(
      environmentKey,
      orderPublicId,
      sessionPublicId,
      now,
    );
    await expect(
      verifyBillingHandoff(environmentKey, orderPublicId, proof, now),
    ).resolves.toBe(sessionPublicId);
    await expect(
      verifyBillingHandoff(environmentKey, 'different-order', proof, now),
    ).rejects.toThrow('invalid or expired');
    await expect(
      verifyBillingHandoff('different-environment', orderPublicId, proof, now),
    ).rejects.toThrow('invalid or expired');
    await expect(
      verifyBillingHandoff(
        environmentKey,
        orderPublicId,
        proof,
        now + 3_600_000,
      ),
    ).rejects.toThrow('invalid or expired');
  });

  it('creates one renewal order and one new allowance for a contiguous funded period', async () => {
    const { t, bind, event, settlement } = await fixture('monthly');
    await bind();
    await t.mutation(
      internal.paymentEvents.settle,
      settlement(await event('initial-period')),
    );
    const renewalTransaction = `txn_${'r'.repeat(26)}`;
    const renewal = await event(
      'renewal',
      'transaction.completed',
      renewalTransaction,
    );
    const renewalReplay = await event(
      'renewal-replay',
      'transaction.completed',
      renewalTransaction,
    );
    const startsAt = now + 30 * day;
    const endsAt = startsAt + 31 * day;
    const input = {
      subscriptionId: `sub_${'s'.repeat(26)}`,
      customerId: binding.customerId,
      addressId: binding.addressId,
      observedRevision: 1,
      startsAt,
      endsAt,
      providerUpdatedAt: startsAt + 3_000,
      capturedAt: startsAt + 1_000,
      capturedMinor: 500,
      exactItemsAndBilling: true,
      money,
      orderPublicId: 'order_renewal_fixture_0001',
      paymentPublicId: 'payment_renewal_fixture_0001',
      now: startsAt + 5_000,
    };
    await Promise.all([
      t.mutation(internal.paymentSubscriptions.applyRenewal, {
        ...input,
        eventId: renewal,
      }),
      t.mutation(internal.paymentSubscriptions.applyRenewal, {
        ...input,
        eventId: renewalReplay,
      }),
    ]);
    const state = await t.run(async (ctx) => ({
      subscription: await ctx.db.query('accountSubscriptions').first(),
      orders: await ctx.db.query('accountOrders').collect(),
      benefits: await ctx.db.query('accountBenefits').collect(),
      payments: await ctx.db.query('accountPayments').collect(),
    }));
    expect(state.orders.map((order) => order.kind)).toEqual([
      'initial',
      'renewal',
    ]);
    expect(state.payments).toHaveLength(2);
    expect(state.subscription).toMatchObject({
      periodStartAt: startsAt,
      paidThroughAt: endsAt,
      revision: 2,
    });
    expect(
      state.benefits.filter((grant) => grant.source.kind === 'order'),
    ).toMatchObject([
      {
        expiresAt: startsAt,
        quantity: 2,
        counters: { consumed: 0, reserved: 0 },
      },
      { effectiveAt: startsAt, expiresAt: endsAt, quantity: 2 },
    ]);
  });

  it('records a scheduled cancellation without removing or growing paid coverage', async () => {
    const { t, bind, event, settlement } = await fixture('monthly');
    await bind();
    await t.mutation(
      internal.paymentEvents.settle,
      settlement(await event('initial-period')),
    );
    const subscriptionId = `sub_${'s'.repeat(26)}`;
    const updated = await event(
      'scheduled-cancel',
      'subscription.updated',
      subscriptionId,
    );
    const paidThroughAt = now + 30 * day;
    await t.mutation(internal.paymentSubscriptions.reconcileLifecycle, {
      eventId: updated,
      subscriptionId,
      customerId: binding.customerId,
      addressId: binding.addressId,
      providerStatus: 'active',
      cancellationAt: paidThroughAt,
      providerUpdatedAt: now + day,
      now: now + day,
    });
    const state = await t.run(async (ctx) => ({
      subscription: await ctx.db.query('accountSubscriptions').first(),
      benefits: await ctx.db.query('accountBenefits').collect(),
    }));
    expect(state.subscription).toMatchObject({
      state: 'active',
      cancellationAt: paidThroughAt,
      paidThroughAt,
    });
    expect(state.subscription?.nextBillingAt).toBeUndefined();
    expect(
      state.benefits.filter((grant) => grant.source.kind === 'order'),
    ).toMatchObject([{ expiresAt: paidThroughAt, quantity: 2 }]);
  });

  it('applies two contiguous renewals when the later notification arrives first', async () => {
    vi.useFakeTimers();
    const { t, bind, event, settlement } = await fixture('monthly');
    await bind();
    await t.mutation(
      internal.paymentEvents.settle,
      settlement(await event('initial-period')),
    );
    const firstStart = now + 30 * day;
    const secondStart = firstStart + 31 * day;
    const secondEnd = secondStart + 30 * day;
    const received = secondStart + 120_000;
    vi.setSystemTime(received);
    const first = await event(
      'older-cycle',
      'transaction.completed',
      `txn_${'r'.repeat(26)}`,
      received,
    );
    const second = await event(
      'newer-cycle',
      'transaction.completed',
      `txn_${'s'.repeat(26)}`,
      received,
    );
    const common = {
      subscriptionId: `sub_${'s'.repeat(26)}`,
      customerId: binding.customerId,
      addressId: binding.addressId,
      observedRevision: 1,
      providerUpdatedAt: secondStart + 3_000,
      now: received,
      capturedMinor: 500,
      exactItemsAndBilling: true,
      money,
    };
    const later = {
      ...common,
      eventId: second,
      startsAt: secondStart,
      endsAt: secondEnd,
      capturedAt: secondStart + 1_000,
      orderPublicId: 'order_renewal_fixture_second',
      paymentPublicId: 'payment_renewal_fixture_second',
    };
    await t.mutation(internal.paymentSubscriptions.applyRenewal, later);
    await t.mutation(internal.paymentSubscriptions.applyRenewal, later);
    const waiting = await t.run(async (ctx) => ctx.db.get(second));
    expect(waiting).toMatchObject({
      state: 'unmatched',
      errorCode: 'renewal_predecessor_unresolved',
      nextAttemptAt: received + 60_000,
    });
    const jobs = await t.run((ctx) =>
      ctx.db.system.query('_scheduled_functions').collect(),
    );
    expect(
      jobs.filter((job) => job.name === 'paymentReconciliation:run'),
    ).toMatchObject([
      { args: [{ eventId: second }], scheduledTime: received + 60_000 },
    ]);
    await t.mutation(internal.paymentSubscriptions.applyRenewal, {
      ...common,
      eventId: first,
      startsAt: firstStart,
      endsAt: secondStart,
      capturedAt: firstStart + 1_000,
      orderPublicId: 'order_renewal_fixture_first',
      paymentPublicId: 'payment_renewal_fixture_first',
    });
    await t.mutation(internal.paymentSubscriptions.applyRenewal, {
      ...later,
      now: received + 60_000,
      observedRevision: 2,
    });
    await vi.advanceTimersByTimeAsync(60_000);
    await t.finishInProgressScheduledFunctions();
    const state = await t.run(async (ctx) => ({
      subscription: await ctx.db.query('accountSubscriptions').first(),
      payments: await ctx.db.query('accountPayments').collect(),
      benefits: await ctx.db.query('accountBenefits').collect(),
    }));
    expect(state.subscription).toMatchObject({
      paidThroughAt: secondEnd,
      revision: 3,
    });
    expect(state.payments.map((payment) => payment.state)).toEqual([
      'collected',
      'collected',
      'collected',
    ]);
    expect(
      state.benefits.filter((grant) => grant.source.kind === 'order'),
    ).toHaveLength(3);
  });

  it.each(['sandbox', 'live'] as const)(
    'uses the advanced billing clock to reconcile %s failed renewal, recovery and redelivery',
    async (mode) => {
      const { t, event, settlement, start, resume, read, sessionId } =
        await emailLinkFixture('monthly', mode);
      await t.mutation(
        internal.paymentEvents.settle,
        settlement(await event('initial-period')),
      );

      const secret = 'fixture-platform-renewal-signing-secret';
      const host =
        mode === 'sandbox' ? 'sandbox-api.paddle.com' : 'api.paddle.com';
      const setting = `BFF_PADDLE_${mode.toUpperCase()}`;
      const webhook = `/v1/billing/webhooks/paddle-${mode}`;
      vi.stubEnv(`${setting}_WEBHOOK_SECRET`, secret);
      vi.stubEnv(`${setting}_RENEWAL_NOTICE_MODE`, 'off');
      const startsAt = now + 30 * day;
      const endsAt = startsAt + 31 * day;
      const capturedAt = startsAt + 3_000;
      const iso = (value: number) => new Date(value).toISOString();
      const period = { starts_at: iso(startsAt), ends_at: iso(endsAt) };
      const tariff = { subtotal: '500', tax: '0', discount: '0', total: '500' };
      const subscriptionId = `sub_${'s'.repeat(26)}`;
      const renewalTransaction = `txn_${'r'.repeat(26)}`;
      const billingCycle = { frequency: 1, interval: 'month' };
      let recovered = false;
      const remote = vi.fn<typeof fetch>(async (url, init) => {
        expect(init?.method).toBe('GET');
        if (
          String(url) === `https://${host}/transactions/${renewalTransaction}`
        )
          return Response.json({
            data: {
              id: renewalTransaction,
              subscription_id: subscriptionId,
              origin: 'subscription_recurring',
              status: recovered ? 'completed' : 'past_due',
              customer_id: binding.customerId,
              address_id: binding.addressId,
              currency_code: 'USD',
              collection_mode: 'automatic',
              discount_id: null,
              custom_data: null,
              created_at: iso(startsAt),
              updated_at: iso(recovered ? capturedAt : startsAt),
              billing_period: period,
              details: {
                totals: {
                  ...tariff,
                  currency_code: 'USD',
                  grand_total: '500',
                  credit: '0',
                  credit_to_balance: '0',
                  balance: recovered ? '0' : '500',
                },
                line_items: [
                  {
                    price_id: fixturePriceId,
                    quantity: 1,
                    totals: tariff,
                    proration: null,
                  },
                ],
              },
              payments: recovered
                ? [
                    {
                      payment_attempt_id:
                        '00000000-0000-4000-8000-000000000001',
                      status: 'captured',
                      amount: '500',
                      captured_at: iso(capturedAt),
                    },
                  ]
                : [],
            },
          });
        if (String(url) === `https://${host}/subscriptions/${subscriptionId}`)
          return Response.json({
            data: {
              id: subscriptionId,
              status: recovered ? 'active' : 'past_due',
              customer_id: binding.customerId,
              address_id: binding.addressId,
              currency_code: 'USD',
              collection_mode: 'automatic',
              billing_cycle: billingCycle,
              current_billing_period: recovered
                ? period
                : { starts_at: iso(now), ends_at: iso(startsAt) },
              next_billed_at: recovered ? iso(endsAt) : null,
              updated_at: iso(capturedAt),
              items: [
                {
                  status: 'active',
                  recurring: true,
                  quantity: 1,
                  price: {
                    id: fixturePriceId,
                    unit_price: { amount: '500', currency_code: 'USD' },
                    tax_mode: 'external',
                    billing_cycle: billingCycle,
                    trial_period: null,
                  },
                },
              ],
            },
          });
        throw new Error('Unexpected mocked provider request');
      });
      vi.stubGlobal('fetch', remote);
      const state = () =>
        t.run(async (ctx) => ({
          subscription: await ctx.db.query('accountSubscriptions').unique(),
          orders: await ctx.db.query('accountOrders').collect(),
          payments: await ctx.db.query('accountPayments').collect(),
          benefits: (await ctx.db.query('accountBenefits').collect()).filter(
            (grant) => grant.source.kind === 'order',
          ),
        }));
      const notification = {
        event_id: `evt_${'f'.repeat(26)}`,
        event_type: 'transaction.payment_failed',
        notification_id: `ntf_${'f'.repeat(26)}`,
        occurred_at: iso(startsAt),
        data: { id: renewalTransaction },
      };

      vi.setSystemTime(startsAt + 1_000);
      if (mode === 'live') {
        expect(
          (await deliverPaddleFixture(t, notification, secret, sandboxWebhook))
            .status,
        ).toBe(403);
        expect(
          (
            await deliverPaddleFixture(
              t,
              notification,
              'wrong-mode-secret',
              webhook,
            )
          ).status,
        ).toBe(403);
        expect(remote).not.toHaveBeenCalled();
      }
      expect(
        (await deliverPaddleFixture(t, notification, secret, webhook)).status,
      ).toBe(204);
      await t.finishAllScheduledFunctions(() => vi.runAllTimers());
      const failed = await state();
      expect(failed.subscription).toMatchObject({
        paidThroughAt: startsAt,
        renewalFailure: {
          transactionId: renewalTransaction,
          graceEndsAt: startsAt + 3 * day,
        },
      });
      expect(failed.payments).toHaveLength(1);
      expect(failed.benefits).toMatchObject([
        { expiresAt: startsAt, quantity: 2 },
      ]);

      // A returning owner signs in again and may review only the unpaid bill.
      await t.run((ctx) =>
        ctx.db.patch(sessionId, {
          idleExpiresAt: endsAt,
          absoluteExpiresAt: endsAt,
          cleanupAt: endsAt,
        }),
      );
      // Existing subscriptions remain serviceable after new orders close.
      await t.run(async (ctx) => {
        const account = await ctx.db.query('accounts').unique();
        if (account?.sandboxBilling)
          await ctx.db.patch(account._id, {
            sandboxBilling: {
              ...account.sandboxBilling,
              lane: 'intake_closed',
            },
          });
        else if (account?.liveBilling)
          await ctx.db.patch(account._id, {
            liveBilling: { ...account.liveBilling, lane: 'intake_closed' },
          });
        else throw Error('Missing fixture billing');
      });
      const reference = await start(renewalTransaction);
      const review = await read(await resume(reference));
      expect((await review('email.' + 'x'.repeat(60))).status).toBe(401);
      expect(await (await review()).json()).toMatchObject({
        mode,
        providerTransactionId: renewalTransaction,
        dueMinor: 500,
      });
      expect((await resume(reference)).ok).toBe(false);
      expect(await state()).toEqual(failed);
      recovered = true;
      vi.setSystemTime(capturedAt + 1_000);
      const completed = {
        ...notification,
        event_id: `evt_${'c'.repeat(26)}`,
        event_type: 'transaction.completed',
        notification_id: `ntf_${'c'.repeat(26)}`,
        occurred_at: iso(capturedAt),
      };
      expect(
        (await deliverPaddleFixture(t, completed, secret, webhook)).status,
      ).toBe(204);
      await t.finishAllScheduledFunctions(() => vi.runAllTimers());
      const settled = await state();
      expect(settled.subscription).toMatchObject({
        periodStartAt: startsAt,
        paidThroughAt: endsAt,
        revision: 2,
      });
      expect(settled.subscription?.renewalFailure).toBeUndefined();
      expect(settled.orders.map((order) => order.kind)).toEqual([
        'initial',
        'renewal',
      ]);
      expect(settled.payments).toHaveLength(2);
      expect(settled.payments[1]).toMatchObject({
        state: 'collected',
        providerTransactionId: renewalTransaction,
        allocations: [{ allocatedMinor: 500 }],
      });
      expect(settled.benefits).toMatchObject([
        { expiresAt: startsAt, quantity: 2 },
        { effectiveAt: startsAt, expiresAt: endsAt, quantity: 2 },
      ]);

      const replay = { ...completed, notification_id: `ntf_${'r'.repeat(26)}` };
      expect(
        (await deliverPaddleFixture(t, replay, secret, webhook)).status,
      ).toBe(204);
      await t.finishAllScheduledFunctions(() => vi.runAllTimers());
      expect((await review()).ok).toBe(false);
      expect((await resume(await start(renewalTransaction))).ok).toBe(false);
      expect(remote).toHaveBeenCalledTimes(7);
      expect(await state()).toEqual(settled);
    },
  );

  it('runs only one hourly payment sweep when there is no work', async () => {
    const sweeps = Object.values(crons.crons).filter(
      (job) => job.name === 'paymentReconciliation:retry',
    );
    expect(sweeps.map((job) => job.schedule)).toEqual([
      { type: 'interval', hours: 1 },
    ]);
    const { t, remote } = await emailLinkFixture();
    await t.action(internal.paymentReconciliation.retry, {});
    await t.finishAllScheduledFunctions(() => vi.runAllTimers());
    expect(remote).not.toHaveBeenCalled();
  });

  it('recovers missed receipts and stops retrying unmatched events after 30 minutes', async () => {
    const { t, event, remote } = await emailLinkFixture();
    const received = Date.now() - 29 * 60_000;
    const unmatched = await event(
      'unknown',
      'subscription.updated',
      'sub_unknown',
      received,
    );
    const other = await event('created', 'subscription.created', 'sub_other');
    await t.action(internal.paymentReconciliation.retry, {});
    await vi.advanceTimersByTimeAsync(0);
    await t.finishInProgressScheduledFunctions();
    expect(await t.run((ctx) => ctx.db.get(other))).toMatchObject({
      state: 'processed',
    });
    expect(await t.run((ctx) => ctx.db.get(unmatched))).toMatchObject({
      state: 'unmatched',
      nextAttemptAt: Date.now() + 60_000,
    });
    await vi.advanceTimersByTimeAsync(60_000);
    await t.finishInProgressScheduledFunctions();
    const final = await t.run((ctx) => ctx.db.get(unmatched));
    expect(final?.state).toBe('review');
    expect(final?.nextAttemptAt).toBeUndefined();
    expect(
      await t.query(internal.paymentEvents.ready, { now: Date.now() + day }),
    ).toEqual([]);
    expect(remote).not.toHaveBeenCalled();
  });

  it.each([
    [false, false],
    [true, false],
    [false, true],
  ])(
    'settles only after signed webhook and exact provider readback (promotion=%s, outage=%s)',
    async (appliedPromotion, outage) => {
      vi.useFakeTimers();
      vi.setSystemTime(now + 31_000);
      const { t, bind, operator, quote, acceptance } = await fixture();
      const fundedAmount = appliedPromotion ? 250 : 500;
      if (appliedPromotion) {
        const discountConfigId = await operator.mutation(
          api.paymentSetup.publishDiscount,
          discountConfig('event_pass', { kind: 'public', code: 'SIGNED50' }),
        );
        await t.mutation(internal.paymentOrders.saveQuote, {
          ...quote,
          money: halfOffMoney,
          discountConfigId,
          promotionSelection: { kind: 'code', value: 'SIGNED50' },
        });
        const claim = await t.mutation(
          internal.paymentOrders.claimAcceptance,
          acceptance,
        );
        if (!claim) throw new Error('Missing promotion acceptance');
        await t.mutation(internal.paymentOrders.resolveDispatch, {
          orderId: claim.orderId,
          result: { kind: 'bound', transactionId },
          now,
        });
      } else await bind();
      const secret = 'fixture-platform-destination-signing-secret';
      const apiKey = [
        'pdl',
        'sdbx',
        'apikey',
        'a'.repeat(26),
        'b'.repeat(22),
        'ccc',
      ].join('_');
      vi.stubEnv('BFF_PADDLE_SANDBOX_WEBHOOK_SECRET', secret);
      vi.stubEnv('BFF_PADDLE_SANDBOX_API_KEY', apiKey);
      const capturedAt = new Date(now + 30_000).toISOString();
      const fetcher = vi.fn(async () =>
        Response.json({
          data: {
            id: transactionId,
            customer_id: binding.customerId,
            address_id: binding.addressId,
            discount_id: appliedPromotion ? fixtureDiscountId : null,
            subscription_id: null,
            billing_period: null,
            collection_mode: 'automatic',
            status: 'completed',
            origin: 'api',
            updated_at: capturedAt,
            currency_code: 'USD',
            items: [
              {
                quantity: 1,
                price: {
                  id: fixturePriceId,
                  unit_price: { amount: '500', currency_code: 'USD' },
                  tax_mode: 'external',
                  billing_cycle: null,
                  trial_period: null,
                },
              },
            ],
            details: {
              totals: {
                subtotal: '500',
                discount: appliedPromotion ? '250' : '0',
                tax: '0',
                total: String(fundedAmount),
                credit: '0',
                grand_total: String(fundedAmount),
                balance: '0',
                currency_code: 'USD',
              },
              line_items: [{ price_id: fixturePriceId, quantity: 1 }],
            },
            payments: [
              {
                payment_attempt_id: '00000000-0000-4000-8000-000000000001',
                status: 'captured',
                amount: String(fundedAmount),
                captured_at: capturedAt,
              },
            ],
          },
        }),
      );
      vi.stubGlobal('fetch', fetcher);
      const eventPayload = {
        event_id: `evt_${'a'.repeat(26)}`,
        event_type: 'transaction.completed',
        notification_id: `ntf_${'n'.repeat(26)}`,
        occurred_at: capturedAt,
        data: { id: transactionId },
      };
      const body = JSON.stringify(eventPayload);
      const unsigned = await t.fetch(sandboxWebhook, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });
      expect(unsigned.status).toBe(403);
      expect(fetcher).not.toHaveBeenCalled();
      const deliver = (payload: typeof eventPayload) =>
        deliverPaddleFixture(t, payload, secret);
      const replay = {
        ...eventPayload,
        notification_id: `ntf_${'r'.repeat(26)}`,
      };
      if (outage)
        fetcher.mockResolvedValueOnce(new Response(null, { status: 503 }));
      expect((await deliver(eventPayload)).status).toBe(204);
      await vi.advanceTimersByTimeAsync(0);
      await t.finishInProgressScheduledFunctions();
      if (outage) {
        expect(fetcher).toHaveBeenCalledTimes(1);
        const receipt = await t.run((ctx) =>
          ctx.db.query('paymentProviderEvents').unique(),
        );
        expect(receipt).toMatchObject({
          errorCode: 'provider_unavailable',
          nextAttemptAt: Date.now() + 60_000,
        });
        expect((await deliver(replay)).status).toBe(204);
        await vi.advanceTimersByTimeAsync(59_999);
        await t.finishInProgressScheduledFunctions();
        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(
          await t.run((ctx) => ctx.db.query('accountPayments').first()),
        ).toBeNull();
        await vi.advanceTimersByTimeAsync(1);
        await t.finishInProgressScheduledFunctions();
      }
      expect(fetcher).toHaveBeenCalledTimes(outage ? 2 : 1);
      expect((await deliver(replay)).status).toBe(204);
      for (const changed of [
        { ...replay, event_type: 'transaction.canceled' },
        { ...replay, data: { id: `txn_${'x'.repeat(26)}` } },
        { ...replay, occurred_at: new Date(now + 29_000).toISOString() },
      ])
        expect((await deliver(changed)).status).toBe(409);
      await t.finishAllScheduledFunctions(() => vi.runAllTimers());
      const state = await t.run(async (ctx) => ({
        payment: await ctx.db.query('accountPayments').unique(),
        order: await ctx.db.query('accountOrders').first(),
        receipt: await ctx.db.query('paymentProviderEvents').unique(),
        redemption: await ctx.db.query('accountDiscountRedemptions').first(),
      }));
      expect(fetcher).toHaveBeenCalledTimes(outage ? 2 : 1);
      expect(fetcher).toHaveBeenLastCalledWith(
        `https://sandbox-api.paddle.com/transactions/${transactionId}`,
        expect.objectContaining({ method: 'GET', redirect: 'error' }),
      );
      expect(state.payment).toMatchObject({
        state: 'collected',
        verification: 'platform_webhook_and_lookup',
      });
      expect(state.receipt).toMatchObject({
        state: 'processed',
        traffic: 'platform',
      });
      expect(state.order).toMatchObject({ state: 'fulfilled' });
      if (appliedPromotion)
        expect(state.redemption).toMatchObject({
          state: 'settled',
          discountMinor: 250,
          providerDiscountId: fixtureDiscountId,
        });
      else expect(state.redemption).toBeNull();
    },
  );
});
