// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';

import type { CustomerAuthTransactionChallenge } from '@bff/contracts';
import {
  loadGoogleIdentityApi,
  renderGoogleIdentityButton,
  type GoogleIdentityApi,
} from './googleIdentity';

const challenge: CustomerAuthTransactionChallenge = {
  reference: 'login_abcdefghijklmnop',
  environmentKey: 'example-development',
  purpose: 'ownership_transfer',
  intent: 'continue',
  presentation: {
    productName: 'Example',
    theme: 'system',
    accentColor: '#314EC6',
  },
  environmentName: 'Development',
  returnUrl: 'https://example.tofler.app/',
  enabledProviders: ['google'],
  providerNonce: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
  callbackUrl: 'https://api.example.tofler.app/_tofler/auth/callback',
  expiresAt: 1_800_000_000_000,
};

describe('Google Identity Services button', () => {
  it('enables origin-only referrers before the Google client and its button load', async () => {
    expect(document.head.querySelector('meta[name="referrer"]')).toBeNull();
    const pending = loadGoogleIdentityApi();
    const script = document.head.querySelector(
      'script[data-customer-google-identity]',
    );
    const policy = script?.previousElementSibling;
    expect(policy?.getAttribute('name')).toBe('referrer');
    expect(policy?.getAttribute('content')).toBe('strict-origin');
    script?.dispatchEvent(new Event('error'));
    await expect(pending).rejects.toThrow(
      'Google Identity Services could not be loaded',
    );
    script?.remove();
    policy?.remove();
  });

  it('binds the BFF nonce and returns the credential without decoding it', () => {
    let callback: ((response: { credential: string }) => void) | undefined;
    const initialize = vi.fn<GoogleIdentityApi['initialize']>((options) => {
      callback = options.callback;
    });
    const renderButton = vi.fn<GoogleIdentityApi['renderButton']>();
    const replaceChildren = vi.fn();
    const onCredential = vi.fn();

    renderGoogleIdentityButton({
      api: { initialize, renderButton },
      challenge,
      clientId: 'public-google-client-id.apps.googleusercontent.com',
      element: { replaceChildren } as unknown as HTMLElement,
      onCredential,
    });

    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        auto_select: false,
        client_id: 'public-google-client-id.apps.googleusercontent.com',
        nonce: challenge.providerNonce,
        ux_mode: 'popup',
      }),
    );
    expect(renderButton).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ text: 'continue_with' }),
    );
    callback?.({ credential: 'opaque-google-credential' });
    expect(onCredential).toHaveBeenCalledWith('opaque-google-credential');
  });
});
