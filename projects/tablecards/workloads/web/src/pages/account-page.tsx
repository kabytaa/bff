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
import {
  forgetPaymentLink,
  heldPaymentLink,
  paymentLinkFromHash,
} from '../billing-link';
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
    eventPass?: { project: ProjectSummary; maxCardsPerProject?: number };
  } | null>(null);
  const [error, setError] = useState<{
    readonly message: string;
    readonly operation: 'usage' | 'payment-method' | 'rename';
  } | null>(null);
  const [showCheckoutReturn, setShowCheckoutReturn] = useState(false);
  const [paymentLink, setPaymentLink] = useState(
    () => paymentLinkFromHash(window.location.hash) ?? heldPaymentLink(),
  );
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
  const [renameSaved, setRenameSaved] = useState(false);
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
  const eventPass = workspace?.eventPass;
  const role = account?.membership.role;
  const isOwner = role === 'owner';
  const workspaceLabel =
    account?.displayName ?? (isOwner ? 'My workspace' : 'Shared workspace');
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
    forgetPaymentLink();
    forgetHeldPrivatePromotion();
    const { hash, pathname, search } = window.location;
    if (
      hash.startsWith('#billing=') ||
      new URLSearchParams(hash.slice(1)).has('promotion')
    ) {
      window.history.replaceState(
        window.history.state,
        '',
        `${pathname}${search}`,
      );
    }
  }, []);
  useEffect(() => {
    setWorkspaceName(workspaceLabel);
  }, [accountId, workspaceLabel]);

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

    // A Free workspace has one active project. Its one-time pass is scoped to
    // that project and does not change the workspace's offer.
    const [project, otherProject] = projects;
    if (
      !accountId ||
      nextAccess.offerKey !== 'free' ||
      !project ||
      otherProject
    )
      return;
    const projectAccess = await backend
      .getCurrentAccess(project.id)
      .catch(() => null);
    if (
      sequence === loadSequence.current &&
      projectAccess?.offerKey === 'event_pass'
    )
      setProjectList({
        accountId,
        projects,
        purchaseOptions,
        eventPass: {
          project,
          maxCardsPerProject: projectAccess.maxCardsPerProject,
        },
      });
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
    if (checkoutResult === 'success' || checkoutResult === 'cancelled') {
      setShowCheckoutReturn(true);
      setSearchParams({}, { replace: true });
    }
  }, [checkoutResult, setSearchParams]);

  return (
    <section className="app-page account-page" aria-labelledby="account-title">
      <header className="page-header">
        <div>
          <h1 id="account-title">Account and usage</h1>
          {account ? (
            <p className="account-workspace">
              <strong>{workspaceLabel}</strong>
              <span className="role-badge">Your role: {role}</span>
            </p>
          ) : null}
        </div>
      </header>
      {error && error.operation !== 'rename' ? (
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
      {paymentLink ? (
        <div className="notice">
          {isOwner && backend.resumePaymentLink ? (
            <>
              Review the payment from your email for this workspace.{' '}
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  setError(null);
                  void backend
                    .resumePaymentLink?.(paymentLink)
                    .then(({ checkoutUrl }) =>
                      window.location.assign(checkoutUrl),
                    )
                    .catch(() => {
                      setPaymentLink(undefined);
                      setError({
                        operation: 'payment-method',
                        message:
                          'We couldn’t verify this payment. Check that you’re in the right workspace and reopen the email if payment is still due.',
                      });
                    })
                    .finally(() => setBusy(false));
                }}
              >
                {busy ? 'Checking payment…' : 'Review payment'}
              </button>
            </>
          ) : (
            'Only the workspace owner can review this payment. Check that you’re in the right workspace.'
          )}
        </div>
      ) : null}
      {planNotice ? (
        <p className="notice" role="status">
          {planNotice}
        </p>
      ) : null}
      {eventPass ? (
        <p className="notice success" role="status">
          <strong>Event Pass active</strong> for {eventPass.project.title}.{' '}
          <Link to={`/projects/${eventPass.project.id}`}>Open project</Link>
        </p>
      ) : showCheckoutReturn ? (
        <p className="notice" role="status">
          Your current offer and usage are shown below.
        </p>
      ) : null}
      {requestedPaidOfferId ? checkoutSection : null}
      <div className="usage-summary-grid">
        <article>
          <span>Current offer</span>
          <strong>{access?.offerName ?? 'Loading…'}</strong>
          <Link className="text-button account-usage-link" to="/#pricing">
            View plans
          </Link>
        </article>
        <article>
          <span>Active projects</span>
          <strong>
            {workspace?.projects.length ?? '—'} /{' '}
            {access?.maxActiveProjects ?? '—'}
          </strong>
          {eventPass ? (
            <small>
              {eventPass.maxCardsPerProject === undefined
                ? 'Event Pass project'
                : `Up to ${eventPass.maxCardsPerProject} cards with Event Pass`}
            </small>
          ) : (
            <small>
              Maximum {access?.maxCardsPerProject ?? '—'} cards each
            </small>
          )}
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
            {access?.collaborationSeats ?? '—'}
          </strong>
          {access?.teamAccessEnabled ? (
            <Link
              className="text-button account-usage-link"
              to="/settings/team"
            >
              {isOwner || role === 'admin' ? 'Manage team' : 'View team'}
            </Link>
          ) : access ? (
            <small>Team collaboration is included with Studio.</small>
          ) : null}
        </article>
      </div>
      {account && !isOwner && !planNotice ? (
        <p className="muted account-permission-note">
          Only the Owner can change this workspace's plan.
        </p>
      ) : null}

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
      {account && isOwner ? (
        <section className="page-section account-actions">
          <h2>Workspace</h2>
          <form
            className="workspace-name-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!workspaceName.trim()) return;
              setRenaming(true);
              setRenameSaved(false);
              setError(null);
              void client
                .renameAccount({
                  accountId: account.id,
                  displayName: workspaceName.trim(),
                })
                .then(() => setRenameSaved(true))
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
              onChange={(event) => {
                setWorkspaceName(event.target.value);
                setRenameSaved(false);
              }}
            />
            <button
              className="secondary-button"
              type="submit"
              disabled={renaming || !workspaceName.trim()}
            >
              {renaming ? 'Saving name…' : 'Save workspace name'}
            </button>
            {renameSaved ? (
              <p className="notice success" role="status">
                Workspace name saved.
              </p>
            ) : null}
            {error?.operation === 'rename' ? (
              <p className="notice error" role="alert">
                {error.message}
              </p>
            ) : null}
          </form>
        </section>
      ) : null}
    </section>
  );
}
