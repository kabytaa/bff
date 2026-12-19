import { httpRouter } from 'convex/server';

import { mountConvexBffAuthRoutes } from '@tofler/bff-auth/convex/server';
import { httpAction } from './_generated/server';
import { download, upload } from './files';
import { reportingHealth } from './operationEvents';
import { readProjectUsage } from './paymentUsage';
import {
  tablecardsCustomerSession,
  tablecardsServiceVersion,
} from './environment';

const http = httpRouter();
http.route({
  path: '/v1/monitoring/source',
  method: 'GET',
  handler: reportingHealth,
});
mountConvexBffAuthRoutes(http, tablecardsCustomerSession);
http.route({
  path: '/v1/billing/internal/project-usage',
  method: 'POST',
  handler: readProjectUsage,
});

for (const method of ['POST', 'OPTIONS'] as const) {
  http.route({ path: '/v1/files/artwork', method, handler: upload });
}
for (const method of ['GET', 'OPTIONS'] as const) {
  for (const kind of ['assets', 'exports']) {
    http.route({ pathPrefix: `/v1/files/${kind}/`, method, handler: download });
  }
}

http.route({
  path: '/v1/health',
  method: 'GET',
  handler: httpAction(async () =>
    Response.json(
      {
        status: 'ok',
        service: 'tablecards-backend',
        version: tablecardsServiceVersion(),
      },
      {
        headers: {
          'access-control-allow-origin': '*',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      },
    ),
  ),
});

export default http;
