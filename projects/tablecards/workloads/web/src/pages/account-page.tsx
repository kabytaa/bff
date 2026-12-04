import { billingPromotionInputSchema } from '@bff/contracts';
import { useBffAuth } from '@tofler/bff-auth/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import type {
  CurrentProductAccess,
  ProjectSummary,
  PurchaseOptions,
} from '../backend';
import { useTableCardsBackend } from '../use-tablecards-backend';
import { safeProductMessage } from '../product-error';
import { CheckoutSection, isPurchasableOffer } from './checkout-section';
import { SubscriptionChangesPanel } from './subscription-changes-panel';
import {
  forgetHeldPrivatePromotion,
  privatePromotionFromHash,
  readHeldPrivatePromotion,
} from '../promotion-link';

export function Component() {
  const { client, state, snapshot } = useBffAuth();
  const backend = useTableCardsBackend();
  const [searchParams, setSearchParams] = useSearchParams();
  const [access, setAccess] = useState<CurrentProductAccess | null>(null);
  const [projectList, setProjectList] = useState<{
    accountId: string;
    projects: readonly ProjectSummary[];
    purchaseOptions: PurchaseOptions;
  } | null>(null);
  const [error, setError] = useState<{
    readonly message: string;
    readonly operation: 'usage' | 'payment-method' | 'rename';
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
  const requestedOffer = searchParams.get('offer');
  const checkoutResult = searchParams.get('checkout');
  const requestedPaidOfferId =
    !checkoutResult && isPurchasableOffer(requestedOffer)
      ? requestedOffer
      : null;
  const account =
    state.status === 'authenticated'
      ? state.customer.accounts.find(
          (candidate) => candidate.id === state.accountId,
        )
      : undefined;
  const accountId = account?.id;
  const workspace = projectList?.accountId === accountId ? projectList : null;
  const isOwner = account?.membership.role === 'owner';
  const canReplacePaymentMethod =
    workspace !== null && access?.paymentMethodReplacementAvailable;
  const planNotice =
    requestedPaidOfferId && account
      ? !isOwner
        ? 'Only the workspace Owner can change its plan.'
        : workspace &&
            (!workspace.purchaseOptions.available ||
              !workspace.purchaseOptions.offers?.includes(requestedPaidOfferId))
          ? 'Checkout is currently unavailable for this workspace.'
          : null
      : null;
  const checkoutSection =
    isOwner && workspace?.purchaseOptions.available && !planNotice ? (
      <CheckoutSection
        key={`${workspace.accountId}:${requestedPaidOfferId ?? ''}`}
        backend={backend}
        activeProjects={workspace.projects}
        options={workspace.purchaseOptions}
        requestedOffer={requestedPaidOfferId}
        linkedPromotion={linkedPromotion}
      />
    ) : null;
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
    const [nextAccess, projects, purchaseOptions] = await Promise.all([
      backend.getCurrentAccess(),
      backend.listProjects('active'),
      isOwner
        ? backend.getPurchaseOptions().catch(() => ({ available: false }))
        : { available: false },
    ]);
    if (sequence !== loadSequence.current) return;
    setAccess(nextAccess);
    setProjectList(accountId ? { accountId, projects, purchaseOptions } : null);
    setError((current) => (current?.operation === 'usage' ? null : current));
  }, [accountId, backend, isOwner]);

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
      setNotice('Your access was updated successfully.');
      setSearchParams({}, { replace: true });
    } else if (checkoutResult === 'cancelled') {
      setNotice('Checkout was cancelled. Your access was not changed.');
      setSearchParams({}, { replace: true });
    }
  }, [checkoutResult, setSearchParams]);

  return (
    <section className="app-page" aria-labelledby="account-title">
      <header className="page-header">
        <div>
          <p className="eyebrow">Workspace settings</p>
          <h1 id="account-title">Account and usage</h1>
          <p>Manage your plan, usage, and workspace.</p>
        </div>
      </header>
      {error ? (
        <p className="notice error" role="alert">
          {error.message}
          {!busy && error.operation === 'usage' ? (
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
      {notice ? (
        <p className="notice success" role="status">
          {notice}
        </p>
      ) : null}
      {requestedPaidOfferId ? checkoutSection : null}
      <div className="usage-summary-grid">
        <article>
          <span>Current offer</span>
          <strong>{access?.offerName ?? 'Loading…'}</strong>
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

      {isOwner && backend.subscriptionChanges ? (
        <SubscriptionChangesPanel
          key={accountId}
          service={backend.subscriptionChanges}
          onApplied={() => void load().catch(() => undefined)}
        />
      ) : null}
      {canReplacePaymentMethod && backend.startPaymentMethodReplacement ? (
        <section
          className="page-section"
          aria-labelledby="payment-method-heading"
        >
          <h2 id="payment-method-heading">Payment method</h2>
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
      {requestedPaidOfferId ? null : checkoutSection}
    </section>
  );
}
