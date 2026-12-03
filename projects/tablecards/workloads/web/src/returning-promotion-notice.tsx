import type { BillingAvailability } from '@bff/contracts';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTableCardsBackend } from './use-tablecards-backend';

export function ReturningPromotionNotice() {
  const backend = useTableCardsBackend();
  const [offer, setOffer] = useState<BillingAvailability['personalOffer']>();
  useEffect(() => {
    let active = true;
    void backend
      .getSandboxCheckoutAvailability()
      .then(({ personalOffer }) => {
        if (active) setOffer(personalOffer);
      })
      .catch(() => {
        if (active) setOffer(undefined);
      });
    return () => {
      active = false;
    };
  }, [backend]);

  if (!offer || offer.validBefore <= Date.now()) return null;
  return (
    <aside className="notice" aria-label="Personal offer">
      <strong>{offer.label}</strong>{' '}
      <Link to="/settings">View personal offer</Link>
    </aside>
  );
}
