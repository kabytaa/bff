// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const transactionId = `txn_${'a'.repeat(26)}`;

afterEach(() => {
  document.head.querySelectorAll('script').forEach((script) => script.remove());
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('Paddle overlay adapter', () => {
  it.each(['sandbox', 'live'] as const)(
    'opens the bound transaction in %s',
    async (mode) => {
      const { openPaddleCheckout, PADDLE_JS_URL } =
        await import('./paddleCheckout');
      const token = `${mode === 'sandbox' ? 'test' : 'live'}_checkout_fixture_token_0001`;
      const report = vi.fn();
      const paddle = {
        Environment: { set: vi.fn() },
        Initialize: vi.fn(),
        Checkout: { open: vi.fn() },
      };
      vi.stubGlobal('Paddle', paddle);
      const opening = openPaddleCheckout(mode, token, transactionId, report);
      const script = document.head.querySelector('script');
      expect(script?.src).toBe(PADDLE_JS_URL);
      script?.dispatchEvent(new Event('load'));
      await opening;
      if (mode === 'sandbox')
        expect(paddle.Environment.set).toHaveBeenCalledExactlyOnceWith(
          'sandbox',
        );
      else expect(paddle.Environment.set).not.toHaveBeenCalled();
      expect(paddle.Initialize).toHaveBeenCalledExactlyOnceWith({
        token,
        eventCallback: expect.any(Function),
      });
      expect(paddle.Checkout.open).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ transactionId }),
      );
    },
  );

  it('rejects a Sandbox token before loading any script in Live', async () => {
    const { openPaddleCheckout } = await import('./paddleCheckout');
    await expect(
      openPaddleCheckout(
        'live',
        'test_checkout_fixture_token_0001',
        transactionId,
        vi.fn(),
      ),
    ).rejects.toThrow('Paddle checkout is unavailable');
    expect(document.head.querySelector('script')).toBeNull();
  });
});
