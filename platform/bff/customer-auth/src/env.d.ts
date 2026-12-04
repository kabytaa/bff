/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BFF_SITE_URL?: string;
  readonly VITE_PADDLE_CLIENT_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare const __BFF_PADDLE_MODE__: 'sandbox' | 'live' | null;
