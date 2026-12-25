import {
  BusinessAnalyticsChoice,
  BusinessAnalyticsDisclosure,
} from '@tofler/bff-auth/analytics/react';
import { Link } from 'react-router-dom';
import {
  analyticsChoice,
  setAnalyticsChoice,
  subscribeAnalytics,
  track,
} from './analytics';

const client = {
  choice: analyticsChoice,
  setChoice: setAnalyticsChoice,
  subscribe: subscribeAnalytics,
};
const onAllowed = () => track('landing_viewed');
const props = {
  client,
  productName: 'TableCards',
  purpose: 'from adding names to getting your PDF',
  exclusions: 'We leave out names, emails and guest lists.',
  detail: 'Shows which steps you use and when a guest list fails to load.',
  privacyLink: <Link to="/privacy">Privacy</Link>,
  onAllowed,
};

export function AnalyticsChoice({ settings = false }: { settings?: boolean }) {
  return <BusinessAnalyticsChoice {...props} settings={settings} />;
}

export function AnalyticsDisclosure() {
  return (
    <BusinessAnalyticsDisclosure
      {...props}
      observedSteps="from opening TableCards to previewing cards, signing in, exporting a PDF or starting checkout"
      categories="We include general traffic source, screen size category, import method, card count range, design category, selected offer and broad error categories."
      exclusions="Analytics excludes names, email addresses, guest lists, file contents, account details and payment information."
    />
  );
}
