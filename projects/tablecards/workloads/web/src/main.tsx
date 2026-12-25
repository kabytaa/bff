import { createBffAuthBrowserClient } from '@tofler/bff-auth/browser';
import { BffAuthProvider } from '@tofler/bff-auth/react';
import { ConvexReactClient } from 'convex/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';

import { TableCardsApplicationProvider } from './application-context';
import { readTableCardsWebConfiguration } from './config';
import { createTableCardsRouter } from './router';
import { AccountNavigation } from './auth-navigation';
import {
  configureAnalytics,
  configureOperationalErrors,
  reportOperationalError,
  configurePublicPageviews,
  trackPublicPageview,
} from './analytics';
import './styles.css';
import '@tofler/bff-auth/analytics/styles.css';
import './analytics-choice.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('TableCards root element is missing');
// The router takes over the prerendered metadata on every navigation.
document.head
  .querySelectorAll(
    'title, meta[name="description"], link[rel="canonical"], script[type="application/ld+json"]',
  )
  .forEach((tag) => tag.remove());
const root = createRoot(rootElement);
try {
  const configuration = readTableCardsWebConfiguration();
  configureAnalytics(configuration.analytics);
  configureOperationalErrors(configuration.analytics);
  const authClient = createBffAuthBrowserClient({
    bffBaseUrl: configuration.bffBaseUrl,
    environmentKey: configuration.environmentKey,
    sessionAdapterBaseUrl: configuration.sessionAdapterUrl,
    ...(configuration.webOrigin === undefined
      ? {}
      : { webOrigin: configuration.webOrigin }),
  });
  const convexClient = new ConvexReactClient(configuration.convexUrl);

  const tableCardsRouter = createTableCardsRouter(convexClient);
  configurePublicPageviews(configuration.analytics);
  trackPublicPageview(tableCardsRouter.state.location.pathname);
  tableCardsRouter.subscribe((state) =>
    trackPublicPageview(state.location.pathname),
  );
  const navigateAccount = (path: string) => {
    void tableCardsRouter.navigate(path, { replace: true });
  };
  const currentPathname = () => tableCardsRouter.state.location.pathname;

  root.render(
    <StrictMode>
      <BffAuthProvider client={authClient}>
        <AccountNavigation
          navigate={navigateAccount}
          pathname={currentPathname}
        />

        <TableCardsApplicationProvider
          operations={{
            apiBaseUrl: configuration.bffBaseUrl,
            environmentKey: configuration.environmentKey,
          }}
          developmentControlsEnabled={configuration.developmentControlsEnabled}
        >
          <RouterProvider router={tableCardsRouter} />
        </TableCardsApplicationProvider>
      </BffAuthProvider>
    </StrictMode>,
  );
} catch (error) {
  reportOperationalError('configuration_error', error);
  root.render(
    <StrictMode>
      <main className="configuration-error">
        <p className="eyebrow">TableCards configuration</p>
        <h1>This development surface is not configured yet.</h1>
        <p>
          The public backend and authentication origins are required before the
          creator can start.
        </p>
      </main>
    </StrictMode>,
  );
}
