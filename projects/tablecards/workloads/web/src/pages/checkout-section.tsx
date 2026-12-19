import { useEffect, useRef, useState } from 'react';

import {
  billingPromotionInputSchema,
  billingLocationSchema,
  billingCountryCodes,
  billingPostalCodeRequired,
  type BillingPromotionInput,
} from '@bff/contracts';

import { OFFER_CATALOG } from '@tablecards/core';

import type {
  ProjectSummary,
  PurchasableOffer,
  PurchaseOptions,
  TableCardsBackend,
} from '../backend';
import { track } from '../analytics';
import { safeProductMessage } from '../product-error';

const purchaseOffers = [
  ['event_pass', OFFER_CATALOG.event_pass.name],
  ['planner_pro', OFFER_CATALOG.planner_pro.name],
  ['studio', OFFER_CATALOG.studio.name],
  ['ai_credit_pack', 'AI credit pack'],
] as const satisfies readonly (readonly [PurchasableOffer, string])[];

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countryOptions = billingCountryCodes
  .map((code) => ({ code, name: regionNames.of(code) ?? code }))
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));

export function isPurchasableOffer(
  value: string | null,
): value is PurchasableOffer {
  return purchaseOffers.some(([offer]) => offer === value);
}

export function CheckoutSection({
  backend,
  activeProjects,
  options,
  requestedOffer,
  linkedPromotion,
}: {
  readonly backend: TableCardsBackend;
  readonly activeProjects: readonly ProjectSummary[];
  readonly options: PurchaseOptions;
  readonly requestedOffer: PurchasableOffer | null;
  readonly linkedPromotion?: BillingPromotionInput;
}) {
  const [projectId, setProjectId] = useState('');
  const [billingCountry, setBillingCountry] = useState('');
  const [billingPostalCode, setBillingPostalCode] = useState('');
  const [selectedOffer, setSelectedOffer] = useState(requestedOffer);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [disablingReminder, setDisablingReminder] = useState(false);
  const [disabledReminderFor, setDisabledReminderFor] = useState<string>();
  const [promotionCode, setPromotionCode] = useState(
    linkedPromotion?.kind === 'code' ? linkedPromotion.value : '',
  );
  const [privatePromotion, setPrivatePromotion] = useState<
    Exclude<BillingPromotionInput, { kind: 'code' }> | undefined
  >(linkedPromotion?.kind === 'link' ? linkedPromotion : undefined);
  const lifetime = useRef<AbortController | null>(null);
  const checkoutStarted = useRef(false);
  const attempt = useRef<{ details: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  const selectedProject = activeProjects.find(
    (project) => project.id === projectId,
  );
  const {
    personalOffer,
    promotionsAvailable,
    projectScopedOffers,
    billingLocationRequired,
  } = options;
  const eligible = purchaseOffers.filter(
    ([offer]) =>
      options.offers?.includes(offer) &&
      (privatePromotion?.kind !== 'personal' ||
        personalOffer?.offers.includes(offer)),
  );
  const chosen =
    eligible.find(([offer]) => offer === selectedOffer) ?? eligible[0];
  const projectRequired = chosen
    ? projectScopedOffers?.includes(chosen[0])
    : false;

  async function disableOfferReminder(key: string) {
    setDisablingReminder(true);
    setError(null);
    const signal = lifetime.current?.signal;
    try {
      const state = await backend.getPurchaseOptions(key);
      if (signal?.aborted) return;
      if (!state.available || state.personalOffer?.reminder === 'scheduled') {
        setError('The offer reminder could not be turned off. Try again.');
        return;
      }
      setDisabledReminderFor(key);
    } catch (caught) {
      if (!signal?.aborted)
        setError(
          safeProductMessage(
            caught,
            'The offer reminder could not be turned off. Try again.',
          ),
        );
    } finally {
      if (!signal?.aborted) setDisablingReminder(false);
    }
  }
  async function open() {
    const signal = lifetime.current?.signal;
    if (
      !signal ||
      signal.aborted ||
      checkoutStarted.current ||
      !chosen ||
      (projectRequired && !selectedProject)
    )
      return;

    const candidate = promotionsAvailable
      ? (privatePromotion ??
        (promotionCode.trim()
          ? { kind: 'code', value: promotionCode }
          : undefined))
      : undefined;
    const parsed = billingPromotionInputSchema.optional().safeParse(candidate);
    if (!parsed.success) {
      track('checkout_failed', { offer: chosen[0], reason: 'validation' });
      setError('Enter a valid promo code to review the offer.');
      return;
    }
    const location = billingLocationSchema.optional().safeParse(
      billingLocationRequired
        ? {
            country: billingCountry,
            ...(billingPostalCode.trim()
              ? { postalCode: billingPostalCode }
              : {}),
          }
        : undefined,
    );
    if (!location.success) {
      track('checkout_failed', { offer: chosen[0], reason: 'validation' });
      setError('Check your billing country and postal code.');
      return;
    }
    checkoutStarted.current = true;
    setError(null);
    setOpening(true);
    try {
      const offerKey = chosen[0];
      const projectId = projectRequired ? selectedProject?.id : undefined;
      const details = JSON.stringify([
        offerKey,
        projectId,
        parsed.data,
        location.data,
      ]);
      if (attempt.current?.details !== details) {
        attempt.current = { details, key: crypto.randomUUID() };
        track('checkout_started', { offer: offerKey });
      }
      const { checkoutUrl } = await backend.beginPurchase({
        offerKey,
        idempotencyKey: attempt.current.key,
        ...(projectId ? { projectId } : {}),
        ...(parsed.data ? { promotion: parsed.data } : {}),
        ...(location.data ? { billingLocation: location.data } : {}),
      });
      if (!signal.aborted) {
        track('checkout_handed_off', { offer: offerKey });
        window.location.assign(checkoutUrl);
      }
    } catch (caught) {
      if (signal.aborted) return;
      track('checkout_failed', { offer: chosen[0], reason: 'handoff' });
      setError(safeProductMessage(caught, 'Checkout could not be started.'));
      checkoutStarted.current = false;
      setOpening(false);
    }
  }

  return (
    <section
      className="page-section account-actions"
      aria-labelledby="checkout-title"
    >
      <h2 id="checkout-title">Checkout</h2>
      {error ? (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      ) : null}
      {personalOffer && !privatePromotion ? (
        <div className="notice">
          <strong>{personalOffer.label}</strong>
          <p>
            Claim by{' '}
            {new Date(personalOffer.validBefore).toLocaleString(undefined, {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
            .
          </p>
          <button
            type="button"
            className="secondary-button"
            disabled={opening}
            onClick={() =>
              setPrivatePromotion({
                kind: 'personal',
                value: personalOffer.key,
              })
            }
          >
            Use personal offer
          </button>
          {personalOffer.reminder === 'opted_out' ||
          disabledReminderFor === personalOffer.key ? (
            <p role="status">Offer reminder turned off.</p>
          ) : personalOffer.reminder === 'scheduled' ? (
            <button
              type="button"
              className="text-link"
              disabled={disablingReminder || opening}
              onClick={() => void disableOfferReminder(personalOffer.key)}
            >
              {disablingReminder
                ? 'Turning off reminder…'
                : 'Turn off offer reminder'}
            </button>
          ) : null}
        </div>
      ) : null}
      <form
        className="workspace-name-form"
        onSubmit={(event) => {
          event.preventDefault();
          void open();
        }}
      >
        {eligible.length > 1 ? (
          <>
            <label htmlFor="checkout-offer">Offer</label>
            <select
              id="checkout-offer"
              value={chosen?.[0] ?? ''}
              disabled={opening}
              onChange={(event) => {
                if (isPurchasableOffer(event.target.value))
                  setSelectedOffer(event.target.value);
              }}
            >
              {eligible.map(([offer, label]) => (
                <option key={offer} value={offer}>
                  {label}
                </option>
              ))}
            </select>
          </>
        ) : null}
        {projectRequired ? (
          <>
            <label htmlFor="checkout-project">Event Pass project</label>
            <select
              id="checkout-project"
              value={selectedProject?.id ?? ''}
              disabled={opening || activeProjects.length === 0}
              onChange={(event) => setProjectId(event.target.value)}
            >
              <option value="">Select an active project</option>
              {activeProjects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                </option>
              ))}
            </select>
            {activeProjects.length === 0 ? (
              <p>Save a project to use Event Pass.</p>
            ) : null}
          </>
        ) : null}
        {billingLocationRequired ? (
          <>
            <label htmlFor="checkout-billing-country">Billing country</label>
            <select
              id="checkout-billing-country"
              value={billingCountry}
              autoComplete="billing country"
              required
              disabled={opening}
              onChange={(event) => setBillingCountry(event.target.value)}
            >
              <option value="">Select a country</option>
              {countryOptions.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
            <label htmlFor="checkout-billing-postal">Billing postal code</label>
            <input
              id="checkout-billing-postal"
              value={billingPostalCode}
              autoComplete="billing postal-code"
              maxLength={20}
              required={billingPostalCodeRequired(billingCountry)}
              disabled={opening}
              onChange={(event) => setBillingPostalCode(event.target.value)}
            />
          </>
        ) : null}
        {promotionsAvailable ? (
          privatePromotion ? (
            <>
              <p>
                {privatePromotion.kind === 'link'
                  ? 'Personal offer link loaded.'
                  : 'Personal offer selected.'}
              </p>
              <button
                type="button"
                className="secondary-button"
                disabled={opening}
                onClick={() => setPrivatePromotion(undefined)}
              >
                Remove personal offer
              </button>
            </>
          ) : (
            <>
              <label htmlFor="checkout-promo-code">Promo code (optional)</label>
              <input
                id="checkout-promo-code"
                value={promotionCode}
                maxLength={48}
                autoComplete="off"
                disabled={opening}
                onChange={(event) => setPromotionCode(event.target.value)}
              />
            </>
          )
        ) : linkedPromotion ? (
          <p>
            Promo codes and personal offers are unavailable for this checkout.
          </p>
        ) : null}
        {chosen ? (
          <button
            type="submit"
            className="secondary-button"
            disabled={opening || (projectRequired && !selectedProject)}
          >
            {opening ? 'Opening checkout…' : `Review ${chosen[1]}`}
          </button>
        ) : (
          <p role="status">No offers are currently available.</p>
        )}
      </form>
    </section>
  );
}
