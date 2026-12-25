/// <reference types="vite/client" />

import type {} from '@tofler/bff-auth/analytics/build-config';

declare global {
  interface ImportMetaEnv {
    readonly VITE_BFF_SITE_URL?: string;
    readonly VITE_PADDLE_CLIENT_TOKEN?: string;
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }

  declare const __BFF_PADDLE_MODE__: 'sandbox' | 'live' | null;
}
