import { useEffect, useRef, useState } from 'react';

import {
  billingPromotionInputSchema,
  type BillingAvailability,
  type BillingPromotionInput,
} from '@bff/contracts';

import type {
  ProjectSummary,
  SandboxCheckoutOffer,
  TableCardsBackend,
} from '../backend';
import { safeProductMessage } from '../product-error';

export function SandboxCheckoutSection({
  backend,
  activeProjects,
  offers,
  personalOffer,
  linkedPromotion,
}: {
  readonly backend: TableCardsBackend;
  readonly activeProjects: readonly ProjectSummary[];
  readonly offers?: readonly string[];
  readonly personalOffer?: BillingAvailability['personalOffer'];
  readonly linkedPromotion?: BillingPromotionInput;
}) {
  const [projectId, setProjectId] = useState('');
  const [opening, setOpening] = useState<SandboxCheckoutOffer | null>(null);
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

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  const selectedProject = activeProjects.find(
    (project) => project.id === projectId,
  );
  const configured = offers ?? ['event_pass', 'planner_pro'];
  const options =
    privatePromotion?.kind === 'personal' && personalOffer
      ? configured.filter((offer) => personalOffer.offers.includes(offer))
      : configured;
  async function disableOfferReminder(key: string) {
    setDisablingReminder(true);
    setError(null);
    const signal = lifetime.current?.signal;
    try {
      const state = await backend.getSandboxCheckoutAvailability(key);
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
  async function open(offer: SandboxCheckoutOffer) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || checkoutStarted.current) return;
    const candidate =
      privatePromotion ??
      (promotionCode.trim()
        ? { kind: 'code', value: promotionCode }
        : undefined);
    const parsed = billingPromotionInputSchema.optional().safeParse(candidate);
    if (!parsed.success) {
      setError('Enter a valid promo code to review the offer.');
      return;
    }
    checkoutStarted.current = true;
    setError(null);
    setOpening(offer);
    try {
      const projectId =
        offer === 'event_pass' ? selectedProject?.id : undefined;
      const { checkoutUrl } = parsed.data
        ? await backend.previewSandboxCheckout(offer, projectId, parsed.data)
        : await backend.previewSandboxCheckout(offer, projectId);
      if (!signal.aborted) window.location.assign(checkoutUrl);
    } catch (caught) {
      if (signal.aborted) return;
      setError(
        safeProductMessage(caught, 'Sandbox checkout could not be started.'),
      );
      checkoutStarted.current = false;
      setOpening(null);
    }
  }

  return (
    <section
      className="page-section account-actions"
      aria-labelledby="sandbox-checkout-title"
    >
      <h2 id="sandbox-checkout-title">Paddle Sandbox checkout</h2>
      <p>
        Use Paddle test card details. These orders use Sandbox payments and
        benefits.
      </p>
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
            disabled={opening !== null}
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
              disabled={disablingReminder || opening !== null}
              onClick={() => void disableOfferReminder(personalOffer.key)}
            >
              {disablingReminder
                ? 'Turning off reminder…'
                : 'Turn off offer reminder'}
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="workspace-name-form">
        {privatePromotion ? (
          <>
            <p>
              {privatePromotion.kind === 'link'
                ? 'Personal offer link loaded.'
                : 'Personal offer selected.'}{' '}
              Eligibility is checked when you review an offer.
            </p>
            <button
              type="button"
              className="secondary-button"
              disabled={opening !== null}
              onClick={() => setPrivatePromotion(undefined)}
            >
              Remove personal offer
            </button>
          </>
        ) : (
          <>
            <label htmlFor="sandbox-promo-code">Promo code (optional)</label>
            <input
              id="sandbox-promo-code"
              value={promotionCode}
              maxLength={48}
              autoComplete="off"
              disabled={opening !== null}
              onChange={(event) => setPromotionCode(event.target.value)}
            />
          </>
        )}
      </div>
      {options.includes('event_pass') ? (
        <form
          className="workspace-name-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (selectedProject) void open('event_pass');
          }}
        >
          <label htmlFor="sandbox-checkout-project">Event Pass project</label>
          <select
            id="sandbox-checkout-project"
            value={selectedProject?.id ?? ''}
            disabled={opening !== null || activeProjects.length === 0}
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
            <p>Save a project to try Event Pass.</p>
          ) : null}
          <button
            type="submit"
            className="secondary-button"
            disabled={opening !== null || !selectedProject}
          >
            {opening === 'event_pass'
              ? 'Opening checkout…'
              : 'Review Event Pass'}
          </button>
        </form>
      ) : null}
      {(
        [
          ['planner_pro', 'Planner Pro'],
          ['studio', 'Studio'],
          ['ai_credit_pack', 'AI credit pack'],
        ] as const
      )
        .filter(([offer]) => options.includes(offer))
        .map(([offer, label]) => (
          <button
            key={offer}
            type="button"
            className="secondary-button"
            disabled={opening !== null}
            onClick={() => void open(offer)}
          >
            {opening === offer ? 'Opening checkout…' : `Review ${label}`}
          </button>
        ))}
    </section>
  );
}
