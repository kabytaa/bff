import { readdir, readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

import {
  BACKOFFICE_DEVELOPMENT_AUTOMATION_ISSUER,
  BACKOFFICE_DEVELOPMENT_AUTOMATION_SUBJECT,
  BACKOFFICE_GOOGLE_CLIENT_ID,
  CUSTOMER_GOOGLE_CLIENT_ID,
} from '../../libs/config/src/index.ts';

const output = resolve('dist/platform/bff/customer-auth');
const forbidden = [
  'BFF_DEVELOPMENT_AUTH_DO_NOT_SHIP',
  '__BFF_DEVELOPMENT_AUTOMATION_TOKEN__',
  'development-auth',
  'BFF_CUSTOMER_DEVELOPMENT_AUTH_DO_NOT_SHIP',
  '__BFF_CUSTOMER_DEVELOPMENT_GRANT__',
  'main.developmentAuth',
  BACKOFFICE_DEVELOPMENT_AUTOMATION_ISSUER,
  BACKOFFICE_DEVELOPMENT_AUTOMATION_SUBJECT,
  BACKOFFICE_GOOGLE_CLIENT_ID,
  'ops-dev.tofler.tech',
  'sandbox-buy.paddle.com',
  'sandbox-api.paddle.com',
  'sandbox-cdn.paddle.com',
  'Paddle Sandbox',
];
const forbiddenFileNames = ['developmentAuth', 'index.development-auth.html'];

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(directory, entry.name);
      return entry.isDirectory() ? files(path) : [path];
    }),
  );
  return nested.flat();
}

const headers = await readFile(join(output, '_headers'), 'utf8');
const liveCheckout = headers.includes('https://buy.paddle.com');
const scriptUrl = 'https://cdn.paddle.com/paddle/v2/paddle.js';
let includesCustomerClient = false;
let includesPaddle = false;
for (const file of await files(output)) {
  for (const marker of forbiddenFileNames) {
    if (file.includes(marker)) {
      throw new Error(
        `Production customer-auth bundle contains a development entry: ${marker}`,
      );
    }
  }
  if (
    !['.html', '.js', '.css'].includes(extname(file)) &&
    file !== join(output, '_headers')
  )
    continue;
  const content = await readFile(file, 'utf8');
  includesCustomerClient ||= content.includes(CUSTOMER_GOOGLE_CLIENT_ID);
  includesPaddle ||=
    file !== join(output, '_headers') && content.includes(scriptUrl);
  for (const marker of forbidden) {
    if (content.includes(marker)) {
      throw new Error(
        `Production customer-auth bundle contains forbidden marker: ${marker}`,
      );
    }
  }
}

if (!includesCustomerClient) {
  throw new Error(
    'Production bundle is missing the reviewed customer client ID',
  );
}

if (
  includesPaddle !== liveCheckout ||
  (!liveCheckout && headers.includes('paddle.com'))
) {
  throw new Error(
    'Production checkout code and live Paddle hosting policy disagree.',
  );
}
if (liveCheckout) {
  const [baseline, ...checkoutRules] = headers.trim().split('\n\n');
  const checkoutPaths = [
    '/billing',
    '/billing/recovery',
    '/billing/payment-method',
  ];
  if (
    baseline.includes('paddle.com') ||
    checkoutRules.length !== checkoutPaths.length ||
    checkoutPaths.some(
      (path, index) => !checkoutRules[index].startsWith(`${path}\n`),
    ) ||
    checkoutRules.some(
      (rule) =>
        !rule.includes(scriptUrl) ||
        !rule.includes('frame-src https://buy.paddle.com '),
    )
  ) {
    throw new Error(
      'Live Paddle is permitted only on the three checkout routes.',
    );
  }
}

console.info(
  'Production customer-auth bundle passed the identity and checkout lane checks.',
);
