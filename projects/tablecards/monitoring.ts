import { PUBLIC_OFFER_AVAILABILITY } from './libs/core/src/catalog';
import config from './monitoring.json';

// Configuration for the deployment tool. Secrets are separate Worker bindings.
const lane = process.argv[2];
if (lane !== 'development' && lane !== 'production')
  throw Error('Choose a monitoring environment');
const { label, goal, outcome, funnel } = config;
const available = Object.keys(PUBLIC_OFFER_AVAILABILITY).filter(
  (key) =>
    PUBLIC_OFFER_AVAILABILITY[key as keyof typeof PUBLIC_OFFER_AVAILABILITY],
);
const development = lane === 'development';
console.info(
  JSON.stringify({
    lane,
    bff: development
      ? 'https://compassionate-buffalo-689.convex.site'
      : 'https://exuberant-goldfinch-830.convex.site',
    auth: development
      ? 'https://auth-dev.tofler.app'
      : 'https://auth.tofler.app',
    ops: development
      ? 'https://ops-dev.tofler.tech'
      : 'https://ops.tofler.tech',
    products: [{ label, goal, outcome, funnel, available, ...config[lane] }],
  }),
);
