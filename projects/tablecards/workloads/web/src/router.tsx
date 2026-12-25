import { BffConvexProvider } from '@tofler/bff-auth/convex/client';
import type { ConvexReactClient } from 'convex/react';
import {
  createBrowserRouter,
  isRouteErrorResponse,
  Link,
  Outlet,
  useRouteError,
} from 'react-router-dom';
import { useEffect } from 'react';
import { reportOperationalError } from './analytics';

import { ApplicationShell } from './layouts/application-shell';
import { excelPath, SearchMetadata } from './search-metadata';
import { PublicShell } from './layouts/public-shell';
import { Component as LandingPage } from './pages/landing-page';
import { PolicyPage } from './pages/policy-page';
import { ContactPage, SupportSurveyPage, TableCardsHelpRoot } from './help';

function RouteError() {
  const error = useRouteError();
  useEffect(() => {
    if (error && (!isRouteErrorResponse(error) || error.status >= 500))
      reportOperationalError('route_error', error);
  }, [error]);
  return (
    <main className="route-state" id="public-content" tabIndex={-1}>
      <p className="eyebrow">TableCards</p>
      <h1>This page is unavailable.</h1>
      <p>The address may be outdated, or the page could not be loaded.</p>
      <Link className="button" to="/">
        Return home
      </Link>
    </main>
  );
}

export function createTableCardsRouter(client: ConvexReactClient) {
  return createBrowserRouter([
    {
      element: (
        <>
          <SearchMetadata />
          <TableCardsHelpRoot />
        </>
      ),
      children: [
        // The public film must survive the initial session check. Convex
        // remounts its children on identity changes, including loading → guest.
        {
          element: <PublicShell />,
          errorElement: <RouteError />,
          children: [
            { index: true, element: <LandingPage /> },
            { path: excelPath, lazy: () => import('./pages/excel-guide') },
          ],
        },
        {
          element: (
            <BffConvexProvider client={client}>
              <Outlet />
            </BffConvexProvider>
          ),
          children: [
            {
              element: <PublicShell />,
              errorElement: <RouteError />,
              children: [
                { path: 'privacy', element: <PolicyPage kind="privacy" /> },
                { path: 'terms', element: <PolicyPage kind="terms" /> },
                { path: 'contact', element: <ContactPage /> },
                { path: 'support/feedback', element: <SupportSurveyPage /> },
                {
                  path: 'invite/:invitationToken',
                  lazy: () => import('./pages/invitation-page'),
                },
                { path: '*', element: <RouteError /> },
              ],
            },
            {
              path: 'create',
              lazy: () => import('./pages/create-page'),
              errorElement: <RouteError />,
            },
            {
              element: <ApplicationShell />,
              errorElement: <RouteError />,
              children: [
                {
                  path: 'projects',
                  lazy: () => import('./pages/projects-page'),
                },
                {
                  path: 'projects/:projectId',
                  lazy: () => import('./pages/project-page'),
                },
                { path: 'designs', lazy: () => import('./pages/designs-page') },
                {
                  path: 'settings',
                  lazy: () => import('./pages/account-page'),
                },
                {
                  path: 'settings/team',
                  lazy: () => import('./pages/team-page'),
                },
              ],
            },
          ],
        },
      ],
    },
  ]);
}
