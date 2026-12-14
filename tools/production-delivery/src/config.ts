const PRODUCTION_BACKOFFICE_ORIGIN = 'https://ops.tofler.tech';
const PRODUCTION_CUSTOMER_AUTH_ORIGIN = 'https://auth.tofler.app';
const PRODUCTION_EXAMPLE_SESSION_ADAPTER_ORIGIN =
  'https://api.example.tofler.app';
const PRODUCTION_EXAMPLE_WEB_ORIGIN = 'https://example.tofler.app';
const PRODUCTION_EXAMPLE_ENVIRONMENT_KEY = 'example-production';
const PRODUCTION_OPERATOR_PROVIDER_URL =
  'https://business-factory-ai-provider.kabytaa.workers.dev';
const FULL_COMMIT_SHA = /^[0-9a-f]{40}$/;

export class ProductionConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProductionConfigError';
  }
}

export interface ProductionConfig {
  backofficeUrl: string;
  bffConvexSiteUrl: string;
  bffConvexUrl: string;
  commitSha: string;
  customerAuthUrl: string;
  customerEnvironmentKey: string;
  exampleConvexSiteUrl: string;
  exampleConvexUrl: string;
  exampleSessionAdapterUrl: string;
  exampleWebUrl: string;
  operatorRuntime?: OperatorRuntimeProductionConfig;
  tablecards?: TableCardsProductionConfig;
}

export interface OperatorRuntimeProductionConfig {
  providerBaseUrl: 'https://business-factory-ai-provider.kabytaa.workers.dev';
}

export interface TableCardsProductionConfig {
  convexSiteUrl: string;
  convexUrl: string;
  environmentKey: 'tablecards-production';
  sessionAdapterUrl: string;
  webUrl: string;
  aiUrl: string;
  dailyAiBudgetUsd: '1';
  analyticsToken?: string;
}

export interface BuildConfig extends ProductionConfig {
  injectedBffConvexUrl: string;
}

export interface ExampleDeploymentTargetConfig {
  deploymentName: string;
  exampleConvexUrl: string;
}

export type SmokeConfig = ProductionConfig;

function required(environment: NodeJS.ProcessEnv, name: string): string {
  const value = environment[name]?.trim();
  if (!value) {
    throw new ProductionConfigError(`${name} is required.`);
  }
  return value;
}

function httpsOrigin(
  environment: NodeJS.ProcessEnv,
  name: string,
  hostnameSuffix?: string,
): string {
  const raw = required(environment, name);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ProductionConfigError(`${name} must be a valid HTTPS origin.`);
  }

  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new ProductionConfigError(`${name} must be a valid HTTPS origin.`);
  }

  if (hostnameSuffix && !url.hostname.endsWith(hostnameSuffix)) {
    throw new ProductionConfigError(
      `${name} must use the expected ${hostnameSuffix} hostname.`,
    );
  }

  return url.origin;
}

function exactOrigin(
  environment: NodeJS.ProcessEnv,
  name: string,
  expected: string,
): string {
  const value = httpsOrigin(environment, name);
  if (value !== expected) {
    throw new ProductionConfigError(`${name} must be ${expected}.`);
  }
  return value;
}

function commitSha(environment: NodeJS.ProcessEnv): string {
  const value = required(environment, 'GITHUB_SHA').toLowerCase();
  if (!FULL_COMMIT_SHA.test(value)) {
    throw new ProductionConfigError(
      'GITHUB_SHA must be a full 40-character hexadecimal commit SHA.',
    );
  }
  return value;
}

function assertDeploymentPair(
  clientUrl: string,
  siteUrl: string,
  label: string,
): string {
  const siteDeployment = new URL(siteUrl).hostname.replace(
    /\.convex\.site$/u,
    '',
  );
  const clientDeployment = new URL(clientUrl).hostname.replace(
    /\.convex\.cloud$/u,
    '',
  );
  if (siteDeployment !== clientDeployment) {
    throw new ProductionConfigError(
      `${label} Convex site and client URLs must identify the same deployment.`,
    );
  }
  return clientDeployment;
}

function commonConfig(environment: NodeJS.ProcessEnv): ProductionConfig {
  const backofficeUrl = exactOrigin(
    environment,
    'BACKOFFICE_URL',
    PRODUCTION_BACKOFFICE_ORIGIN,
  );
  const customerAuthUrl = exactOrigin(
    environment,
    'CUSTOMER_AUTH_URL',
    PRODUCTION_CUSTOMER_AUTH_ORIGIN,
  );
  const exampleWebUrl = exactOrigin(
    environment,
    'EXAMPLE_WEB_URL',
    PRODUCTION_EXAMPLE_WEB_ORIGIN,
  );
  const exampleSessionAdapterUrl = exactOrigin(
    environment,
    'EXAMPLE_SESSION_ADAPTER_URL',
    PRODUCTION_EXAMPLE_SESSION_ADAPTER_ORIGIN,
  );
  const customerEnvironmentKey = required(
    environment,
    'BFF_CUSTOMER_ENVIRONMENT_KEY',
  );
  if (customerEnvironmentKey !== PRODUCTION_EXAMPLE_ENVIRONMENT_KEY) {
    throw new ProductionConfigError(
      `BFF_CUSTOMER_ENVIRONMENT_KEY must be ${PRODUCTION_EXAMPLE_ENVIRONMENT_KEY}.`,
    );
  }

  const bffConvexSiteUrl = httpsOrigin(
    environment,
    'CONVEX_SITE_URL',
    '.convex.site',
  );
  const bffConvexUrl = httpsOrigin(
    environment,
    'EXPECTED_CONVEX_URL',
    '.convex.cloud',
  );
  const exampleConvexSiteUrl = httpsOrigin(
    environment,
    'EXAMPLE_CONVEX_SITE_URL',
    '.convex.site',
  );
  const exampleConvexUrl = httpsOrigin(
    environment,
    'EXPECTED_EXAMPLE_CONVEX_URL',
    '.convex.cloud',
  );
  const bffDeployment = assertDeploymentPair(
    bffConvexUrl,
    bffConvexSiteUrl,
    'BFF',
  );
  const exampleDeployment = assertDeploymentPair(
    exampleConvexUrl,
    exampleConvexSiteUrl,
    'Example',
  );
  if (bffDeployment === exampleDeployment) {
    throw new ProductionConfigError(
      'BFF and Example must use separate Convex deployments.',
    );
  }

  const tablecardsEnabled =
    environment.TABLECARDS_PRODUCTION_ENABLED === 'true';
  const tablecards = tablecardsEnabled
    ? readTableCardsConfig(environment)
    : undefined;
  const operatorRuntime =
    environment.BFF_OPERATOR_PRODUCTION_ENABLED === 'true'
      ? readOperatorRuntimeConfig(environment)
      : undefined;
  if (
    tablecards &&
    [bffDeployment, exampleDeployment].includes(
      new URL(tablecards.convexUrl).hostname.replace(/\.convex\.cloud$/u, ''),
    )
  ) {
    throw new ProductionConfigError(
      'TableCards must use a separate Convex deployment.',
    );
  }

  return {
    backofficeUrl,
    bffConvexSiteUrl,
    bffConvexUrl,
    commitSha: commitSha(environment),
    customerAuthUrl,
    customerEnvironmentKey,
    exampleConvexSiteUrl,
    exampleConvexUrl,
    exampleSessionAdapterUrl,
    exampleWebUrl,
    ...(operatorRuntime ? { operatorRuntime } : {}),
    ...(tablecards ? { tablecards } : {}),
  };
}

function readOperatorRuntimeConfig(
  environment: NodeJS.ProcessEnv,
): OperatorRuntimeProductionConfig {
  if (required(environment, 'BFF_OPERATOR_CAPS_VERIFIED') !== 'verified') {
    throw new ProductionConfigError(
      'BFF_OPERATOR_CAPS_VERIFIED must be verified when production operator runtime is enabled.',
    );
  }
  const providerBaseUrl = exactOrigin(
    environment,
    'BFF_OPERATIONS_PROVIDER_BASE_URL',
    PRODUCTION_OPERATOR_PROVIDER_URL,
  );
  return {
    providerBaseUrl:
      providerBaseUrl as OperatorRuntimeProductionConfig['providerBaseUrl'],
  };
}

function readTableCardsConfig(
  environment: NodeJS.ProcessEnv,
): TableCardsProductionConfig {
  const webUrl = exactOrigin(
    environment,
    'TABLECARDS_WEB_URL',
    'https://tablecards.tofler.app',
  );
  const sessionAdapterUrl = exactOrigin(
    environment,
    'TABLECARDS_SESSION_ADAPTER_URL',
    'https://api.tablecards.tofler.app',
  );
  const convexUrl = httpsOrigin(
    environment,
    'EXPECTED_TABLECARDS_CONVEX_URL',
    '.convex.cloud',
  );
  const convexSiteUrl = httpsOrigin(
    environment,
    'TABLECARDS_CONVEX_SITE_URL',
    '.convex.site',
  );
  assertDeploymentPair(convexUrl, convexSiteUrl, 'TableCards');
  if (
    required(environment, 'TABLECARDS_ENVIRONMENT_KEY') !==
    'tablecards-production'
  ) {
    throw new ProductionConfigError(
      'TABLECARDS_ENVIRONMENT_KEY must be tablecards-production.',
    );
  }
  if (required(environment, 'TABLECARDS_AI_DAILY_BUDGET_USD') !== '1') {
    throw new ProductionConfigError(
      'The reviewed production AI budget must be 1 USD/day.',
    );
  }
  const analyticsToken =
    environment.TABLECARDS_PRODUCTION_POSTHOG_TOKEN?.trim();
  if (analyticsToken && !/^phc_[a-zA-Z0-9_-]{16,128}$/u.test(analyticsToken)) {
    throw new ProductionConfigError('Expected a public PostHog project token.');
  }
  const aiUrl = required(environment, 'TABLECARDS_CLOUDFLARE_AI_URL');
  if (
    aiUrl !==
    'https://business-factory-tablecards-ai.kabytaa.workers.dev/generate'
  ) {
    throw new ProductionConfigError(
      'TABLECARDS_CLOUDFLARE_AI_URL must identify the separate production adapter.',
    );
  }
  return {
    webUrl,
    sessionAdapterUrl,
    convexUrl,
    convexSiteUrl,
    environmentKey: 'tablecards-production',
    aiUrl,
    dailyAiBudgetUsd: '1',
    ...(analyticsToken ? { analyticsToken } : {}),
  };
}

export function readTableCardsDeploymentTargetConfig(
  environment: NodeJS.ProcessEnv = process.env,
): { deploymentName: string; convexUrl: string } {
  const convexUrl = httpsOrigin(
    environment,
    'EXPECTED_TABLECARDS_CONVEX_URL',
    '.convex.cloud',
  );
  const match = /^prod:([a-z0-9-]+)\|.+$/u.exec(
    required(environment, 'CONVEX_DEPLOY_KEY'),
  );
  if (
    !match ||
    match[1] !== new URL(convexUrl).hostname.replace(/\.convex\.cloud$/u, '')
  ) {
    throw new ProductionConfigError(
      'CONVEX_DEPLOY_KEY must target the exact TableCards production deployment.',
    );
  }
  return { deploymentName: match[1], convexUrl };
}

export function readBuildConfig(
  environment: NodeJS.ProcessEnv = process.env,
): BuildConfig {
  const common = commonConfig(environment);
  const injectedBffConvexUrl = httpsOrigin(
    environment,
    'BFF_DEPLOY_CONVEX_URL',
    '.convex.cloud',
  );
  if (injectedBffConvexUrl !== common.bffConvexUrl) {
    throw new ProductionConfigError(
      'BFF_DEPLOY_CONVEX_URL does not match EXPECTED_CONVEX_URL.',
    );
  }
  return { ...common, injectedBffConvexUrl };
}

export function readSmokeConfig(
  environment: NodeJS.ProcessEnv = process.env,
): SmokeConfig {
  return commonConfig(environment);
}

export function readExampleDeploymentTargetConfig(
  environment: NodeJS.ProcessEnv = process.env,
): ExampleDeploymentTargetConfig {
  const exampleConvexUrl = httpsOrigin(
    environment,
    'EXPECTED_EXAMPLE_CONVEX_URL',
    '.convex.cloud',
  );
  const deployKey = required(environment, 'CONVEX_DEPLOY_KEY');
  const match = /^prod:([a-z0-9-]+)\|.+$/u.exec(deployKey);
  if (!match) {
    throw new ProductionConfigError(
      'CONVEX_DEPLOY_KEY must be a deployment-scoped production key.',
    );
  }
  const deploymentName = match[1];
  const expectedDeploymentName = new URL(exampleConvexUrl).hostname.replace(
    /\.convex\.cloud$/u,
    '',
  );
  if (deploymentName !== expectedDeploymentName) {
    throw new ProductionConfigError(
      'CONVEX_DEPLOY_KEY does not target EXPECTED_EXAMPLE_CONVEX_URL.',
    );
  }
  return { deploymentName, exampleConvexUrl };
}
