import type { CustomerAuthPresentation } from '@bff/contracts';
import type { CSSProperties, ReactNode } from 'react';

export function CheckoutFrame({
  title,
  presentation,
  verifiedEnvironmentKey,
  wide = false,
  busy = false,
  children,
}: {
  readonly title: string;
  readonly presentation?: CustomerAuthPresentation;
  readonly verifiedEnvironmentKey?: string;
  readonly wide?: boolean;
  readonly busy?: boolean;
  readonly children: ReactNode;
}) {
  // Only identify the Business after a validated challenge or order response.
  const tableCards = presentation
    ? presentation.productName === 'TableCards'
    : /^tablecards(?:-development|-production)?$/u.test(
        verifiedEnvironmentKey ?? '',
      );
  const brand =
    presentation?.productName ?? (tableCards ? 'TableCards' : 'Tofler');
  const style = presentation
    ? ({ '--checkout-brand-color': presentation.accentColor } as CSSProperties)
    : undefined;

  return (
    <main
      className="checkout-shell"
      data-tablecards-paper={tableCards ? '' : undefined}
      data-theme={presentation?.theme ?? (tableCards ? 'light' : 'system')}
      style={style}
    >
      <div className={`checkout-frame${wide ? ' checkout-frame-wide' : ''}`}>
        <header className="checkout-brand">
          <span className="checkout-brand-mark" aria-hidden="true">
            {tableCards ? 'TC' : brand.slice(0, 1).toUpperCase()}
          </span>
          <span>{brand}</span>
        </header>
        <section
          className="checkout-panel"
          aria-labelledby="checkout-heading"
          aria-busy={busy}
        >
          <h1 id="checkout-heading">{title}</h1>
          {children}
        </section>
        <footer className="checkout-attribution">Checkout by Tofler</footer>
      </div>
    </main>
  );
}
