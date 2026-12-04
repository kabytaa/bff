import {
  billingPromotionInputSchema,
  type BillingAvailability,
} from '@bff/contracts';
import { OFFER_CATALOG, type OfferId } from '@tablecards/core';
import { useBffAuth } from '@tofler/bff-auth/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useTableCardsApplication } from '../application-context';
import type { CurrentProductAccess, ProjectSummary } from '../backend';
import { useTableCardsBackend } from '../use-tablecards-backend';
import { safeProductMessage } from '../product-error';
import { SandboxCheckoutSection } from './sandbox-checkout-section';
import { SubscriptionChangesPanel } from './subscription-changes-panel';
import {
  forgetHeldPrivatePromotion,
  privatePromotionFromHash,
  readHeldPrivatePromotion,
} from '../promotion-link';

export function Component() {
  const { client, state, snapshot } = useBffAuth();
  const backend = useTableCardsBackend();
  const { developmentControlsEnabled } = useTableCardsApplication();
  const [searchParams, setSearchParams] = useSearchParams();
  const [access, setAccess] = useState<CurrentProductAccess | null>(null);
  const [projectList, setProjectList] = useState<{
    accountId: string;
    projects: readonly ProjectSummary[];
    sandboxCheckout: BillingAvailability;
  } | null>(null);
  const [error, setError] = useState<{
    readonly message: string;
    readonly operation: 'usage' | 'checkout' | 'payment-method' | 'rename';
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [linkedPromotion] = useState(() => {
    const linked =
      privatePromotionFromHash(window.location.hash) ??
      readHeldPrivatePromotion();
    if (linked) return linked;
    const code = billingPromotionInputSchema.safeParse({
      kind: 'code',
      value: searchParams.get('promo'),
    });
    return code.success ? code.data : undefined;
  });
  const [busy, setBusy] = useState(false);
  const [workspaceName, setWorkspaceName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const loadSequence = useRef(0);
  const checkoutStarted = useRef(false);
  const [checkoutRetry, setCheckoutRetry] = useState(0);
  const requestedOffer = searchParams.get('offer');
  const checkoutResult = searchParams.get('checkout');
  const requestedOfferId = (
    requestedOffer && requestedOffer in OFFER_CATALOG ? requestedOffer : null
  ) as OfferId | null;
  const requestedPaidOfferId =
    checkoutResult || requestedOfferId === 'free' ? null : requestedOfferId;
  const account =
    state.status === 'authenticated'
      ? state.customer.accounts.find(
          (candidate) => candidate.id === state.accountId,
        )
      : undefined;
  const accountId = account?.id;
  const workspace = projectList?.accountId === accountId ? projectList : null;
  const canCheckSandbox =
    developmentControlsEnabled && account?.membership.role === 'owner';
  const sandboxAvailable =
    canCheckSandbox && workspace?.sandboxCheckout.available;
  let planNotice: string | null = null;
  if (requestedPaidOfferId && account) {
    if (account.membership.role !== 'owner') {
      planNotice = 'Only the workspace Owner can change its plan.';
    } else if (
      workspace &&
      access &&
      !sandboxAvailable &&
      !access.mockCheckoutAvailable
    ) {
      planNotice = 'Checkout is currently unavailable for this workspace.';
    }
  }
  const visibleError =
    error?.operation === 'checkout' && !requestedPaidOfferId ? null : error;
  const canReplacePaymentMethod =
    developmentControlsEnabled &&
    workspace !== null &&
    (account?.membership.role === 'owner' ||
      account?.membership.role === 'admin') &&
    access?.source === 'provider' &&
    (access.offerKey === 'studio' || access.offerKey === 'planner_pro');
  useEffect(() => {
    forgetHeldPrivatePromotion();
    const { hash, pathname, search } = window.location;
    if (new URLSearchParams(hash.slice(1)).has('promotion')) {
      window.history.replaceState(
        window.history.state,
        '',
        `${pathname}${search}`,
      );
    }
  }, []);
  useEffect(() => {
    setWorkspaceName(
      account?.displayName ??
        (account?.membership.role === 'owner'
          ? 'My workspace'
          : 'Shared workspace'),
    );
  }, [account?.displayName, account?.id, account?.membership.role]);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const [nextAccess, projects, sandboxCheckout] = await Promise.all([
      backend.getCurrentAccess(),
      backend.listProjects('active'),
      canCheckSandbox
        ? backend
            .getSandboxCheckoutAvailability()
            .catch(() => ({ available: false }))
        : { available: false },
    ]);
    if (sequence !== loadSequence.current) return;
    setAccess(nextAccess);
    setProjectList(accountId ? { accountId, projects, sandboxCheckout } : null);
    setError((current) => (current?.operation === 'usage' ? null : current));
  }, [accountId, backend, canCheckSandbox]);

  useEffect(() => {
    void load().catch((caught: unknown) =>
      setError({
        operation: 'usage',
        message: safeProductMessage(
          caught,
          'Account usage could not be loaded.',
        ),
      }),
    );
  }, [load, snapshot.generation]);

  useEffect(() => {
    if (checkoutResult === 'success') {
      if (requestedOfferId && state.status === 'authenticated') {
        window.sessionStorage.removeItem(
          `tablecards-checkout:${state.accountId}:${requestedOfferId}`,
        );
      }
      setNotice('Your access was updated successfully.');
      setSearchParams({}, { replace: true });
    } else if (checkoutResult === 'cancelled') {
      if (requestedOfferId && state.status === 'authenticated') {
        window.sessionStorage.removeItem(
          `tablecards-checkout:${state.accountId}:${requestedOfferId}`,
        );
      }
      setNotice('Checkout was cancelled. Your access was not changed.');
      setSearchParams({}, { replace: true });
    }
  }, [checkoutResult, requestedOfferId, setSearchParams, state]);

  useEffect(() => {
    if (
      !requestedPaidOfferId ||
      !workspace ||
      account?.membership.role !== 'owner' ||
      sandboxAvailable ||
      !access?.mockCheckoutAvailable ||
      checkoutStarted.current
    ) {
      return;
    }
    checkoutStarted.current = true;
    setBusy(true);
    setError(null);
    const storageKey = `tablecards-checkout:${workspace.accountId}:${requestedPaidOfferId}`;
    const existing = window.sessionStorage.getItem(storageKey);
    const idempotencyKey = existing ?? crypto.randomUUID();
    window.sessionStorage.setItem(storageKey, idempotencyKey);
    void backend
      .startCheckout(requestedPaidOfferId, idempotencyKey)
      .then(({ checkoutUrl }) => window.location.assign(checkoutUrl))
      .catch((caught: unknown) => {
        checkoutStarted.current = false;
        setBusy(false);
        setError({
          operation: 'checkout',
          message: safeProductMessage(caught, 'Checkout could not be started.'),
        });
      });
  }, [
    access,
    account,
    backend,
    checkoutRetry,
    requestedPaidOfferId,
    sandboxAvailable,
    workspace,
  ]);

  return (
    <section className="app-page" aria-labelledby="account-title">
      <header className="page-header">
        <div>
          <p className="eyebrow">Workspace settings</p>
          <h1 id="account-title">Account and usage</h1>
          <p>
            Clear product limits without exposing billing-provider internals.
          </p>
        </div>
      </header>
      {visibleError ? (
        <p className="notice error" role="alert">
          {visibleError.message}
          {!busy && visibleError.operation === 'checkout' ? (
            <button
              className="secondary-button"
              type="button"
              onClick={() => setCheckoutRetry((attempt) => attempt + 1)}
            >
              Retry checkout
            </button>
          ) : null}
          {!busy && visibleError.operation === 'usage' ? (
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setError(null);
                void load().catch((caught: unknown) =>
                  setError({
                    operation: 'usage',
                    message: safeProductMessage(
                      caught,
                      'Account usage could not be loaded.',
                    ),
                  }),
                );
              }}
            >
              Retry usage
            </button>
          ) : null}
        </p>
      ) : null}
      {planNotice ? (
        <p className="notice" role="status">
          {planNotice}
        </p>
      ) : null}
      {requestedPaidOfferId && sandboxAvailable ? (
        <p className="notice">
          <a href="#sandbox-checkout-title">Review offers in Paddle Sandbox</a>
        </p>
      ) : null}
      {notice ? (
        <p className="notice success" role="status">
          {notice}
        </p>
      ) : null}
      <div className="usage-summary-grid">
        <article>
          <span>Current offer</span>
          <strong>{access?.offerName ?? 'Loading…'}</strong>
          <small>
            {access?.source === 'test_mock'
              ? 'Test-user simulation · no payment charged'
              : access?.source === 'development_mock'
                ? 'No-charge simulation'
                : access?.source === 'provider'
                  ? 'Verified provider'
                  : 'Default access'}
          </small>
        </article>
        <article>
          <span>Active projects</span>
          <strong>
            {workspace?.projects.length ?? 0} /{' '}
            {access?.maxActiveProjects ?? '—'}
          </strong>
          <small>Maximum {access?.maxCardsPerProject ?? '—'} cards each</small>
        </article>
        <article>
          <span>AI background batches</span>
          <strong>
            {access?.aiBackgroundBatchesRemaining ?? '—'} remaining
          </strong>
          <small>
            {access?.aiAllocationLabel === 'current_billing_cycle'
              ? 'Current billing cycle'
              : (access?.aiAllocationLabel ?? '—')}
          </small>
        </article>
        <article>
          <span>Members</span>
          <strong>
            {account?.activeMemberCount ?? '—'} /{' '}
            {access?.collaborationSeats ?? 1}
          </strong>
          <small>Your role: {account?.membership.role ?? 'member'}</small>
        </article>
      </div>

      <section className="page-section account-actions">
        {access?.mockCheckoutAvailable && !sandboxAvailable ? (
          <p className="notice" role="status">
            Test checkout enabled for this workspace. No money will be charged.
          </p>
        ) : null}
        <button
          type="button"
          className="secondary-button"
          disabled={busy}
          onClick={() => {
            void load().catch(() =>
              setError({
                operation: 'usage',
                message: 'Account usage could not be loaded.',
              }),
            );
          }}
        >
          Refresh availability
        </button>
        <h2>Workspace</h2>
        <p>
          {account?.displayName ??
            (account?.membership.role === 'owner'
              ? 'My workspace'
              : 'Shared workspace')}
        </p>
        {account?.membership.role === 'owner' ? (
          <form
            className="workspace-name-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!workspaceName.trim()) return;
              setRenaming(true);
              setError(null);
              void client
                .renameAccount({
                  accountId: account.id,
                  displayName: workspaceName.trim(),
                })
                .then(() => setNotice('Workspace name saved.'))
                .catch((caught: unknown) =>
                  setError({
                    operation: 'rename',
                    message: safeProductMessage(
                      caught,
                      'The workspace could not be renamed.',
                    ),
                  }),
                )
                .finally(() => setRenaming(false));
            }}
          >
            <label htmlFor="workspace-name">Workspace name</label>
            <input
              id="workspace-name"
              value={workspaceName}
              required
              maxLength={120}
              onChange={(event) => setWorkspaceName(event.target.value)}
            />
            <button
              className="secondary-button"
              type="submit"
              disabled={renaming || !workspaceName.trim()}
            >
              {renaming ? 'Saving name…' : 'Save workspace name'}
            </button>
          </form>
        ) : null}
        {access?.teamAccessEnabled ? (
          <Link className="secondary-button" to="/settings/team">
            Manage team
          </Link>
        ) : (
          <p className="muted">Team collaboration is included with Studio.</p>
        )}
        <Link className="text-link" to="/#pricing">
          View plans
        </Link>
        {account?.membership.role !== 'owner' ? (
          <p className="muted">
            Only the Owner can change this workspace's plan.
          </p>
        ) : null}
      </section>

      {canCheckSandbox && backend.subscriptionChanges ? (
        <SubscriptionChangesPanel
          key={accountId}
          service={backend.subscriptionChanges}
          onApplied={() => void load().catch(() => undefined)}
        />
      ) : null}
      {canReplacePaymentMethod && backend.startPaymentMethodReplacement ? (
        <section
          className="page-section"
          aria-labelledby="sandbox-payment-method-heading"
        >
          <h2 id="sandbox-payment-method-heading">Sandbox payment method</h2>
          <p>
            Replace the card used for future subscription payments. No charge
            today.
          </p>
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError(null);
              void backend
                .startPaymentMethodReplacement?.()
                .then(({ checkoutUrl }) => {
                  window.location.assign(checkoutUrl);
                })
                .catch((caught: unknown) =>
                  setError({
                    operation: 'payment-method',
                    message: safeProductMessage(
                      caught,
                      'Payment-method replacement is unavailable for this workspace.',
                    ),
                  }),
                )
                .finally(() => setBusy(false));
            }}
          >
            Replace payment method
          </button>
        </section>
      ) : null}
      {canCheckSandbox && workspace?.sandboxCheckout.available ? (
        <SandboxCheckoutSection
          key={workspace.accountId}
          backend={backend}
          activeProjects={workspace.projects}
          offers={workspace.sandboxCheckout.offers}
          personalOffer={workspace.sandboxCheckout.personalOffer}
          linkedPromotion={linkedPromotion}
        />
      ) : null}

      {busy && requestedOfferId ? (
        <section className="page-section" aria-live="polite">
          <p>
            Opening secure checkout for{' '}
            <strong>{OFFER_CATALOG[requestedOfferId].name}</strong>…
          </p>
        </section>
      ) : null}
    </section>
  );
}
