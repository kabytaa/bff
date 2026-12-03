import { useEffect, useRef, useState } from 'react';

import type {
  ProjectSummary,
  SandboxCheckoutOffer,
  TableCardsBackend,
} from '../backend';
import { safeProductMessage } from '../product-error';

export function SandboxCheckoutSection({
  backend,
  activeProjects,
}: {
  readonly backend: TableCardsBackend;
  readonly activeProjects: readonly ProjectSummary[];
}) {
  const [projectId, setProjectId] = useState('');
  const [opening, setOpening] = useState<SandboxCheckoutOffer | null>(null);
  const [error, setError] = useState<string | null>(null);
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
  async function open(offer: SandboxCheckoutOffer) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || checkoutStarted.current) return;
    checkoutStarted.current = true;
    setError(null);
    setOpening(offer);
    try {
      const { checkoutUrl } = await backend.previewSandboxCheckout(
        offer,
        offer === 'event_pass' ? selectedProject?.id : undefined,
      );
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
          {opening === 'event_pass' ? 'Opening checkout…' : 'Review Event Pass'}
        </button>
      </form>
      <button
        type="button"
        className="secondary-button"
        disabled={opening !== null}
        onClick={() => void open('planner_pro')}
      >
        {opening === 'planner_pro' ? 'Opening checkout…' : 'Review Planner Pro'}
      </button>
    </section>
  );
}
