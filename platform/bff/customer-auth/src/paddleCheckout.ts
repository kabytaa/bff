export const PADDLE_JS_URL = 'https://cdn.paddle.com/paddle/v2/paddle.js';

export type PaddleMode = 'sandbox' | 'live';

type CheckoutUpdate = 'completed' | 'closed' | 'error';

export type OpenPaddleCheckout = (
  mode: PaddleMode,
  token: string,
  transactionId: string,
  onUpdate: (update: CheckoutUpdate) => void,
) => Promise<void>;

interface PaddleJs {
  Environment: { set(environment: 'sandbox'): void };
  Initialize(options: {
    token: string;
    eventCallback: (event: unknown) => void;
  }): void;
  Checkout: {
    open(options: {
      transactionId: string;
      settings: {
        displayMode: 'overlay';
        allowLogout: boolean;
        allowDiscountRemoval: boolean;
        allowedPaymentMethods: ['card'];
        showAddDiscounts: boolean;
        showAddTaxId: boolean;
      };
    }): void;
  };
}

let loaded: Promise<PaddleJs> | undefined;
let initializedToken: string | undefined;
let currentCheckout:
  | {
      transactionId: string;
      report: Parameters<OpenPaddleCheckout>[3];
    }
  | undefined;

export function isPaddleClientToken(mode: PaddleMode, token: string): boolean {
  const prefix = mode === 'sandbox' ? 'test_' : 'live_';
  return (
    token.startsWith(prefix) &&
    /^[A-Za-z0-9_-]{16,128}$/u.test(token.slice(prefix.length))
  );
}

function reportCheckoutEvent(event: unknown) {
  if (
    !currentCheckout ||
    typeof event !== 'object' ||
    event === null ||
    !('name' in event)
  ) {
    return;
  }
  const { transactionId, report } = currentCheckout;
  if (event.name === 'checkout.error') {
    currentCheckout = undefined;
    report('error');
    return;
  }
  if (event.name !== 'checkout.completed' && event.name !== 'checkout.closed')
    return;
  if (
    !('data' in event) ||
    typeof event.data !== 'object' ||
    event.data === null ||
    !('transaction_id' in event.data) ||
    event.data.transaction_id !== transactionId
  ) {
    return;
  }
  currentCheckout = undefined;
  report(event.name === 'checkout.completed' ? 'completed' : 'closed');
}

function loadPaddle(): Promise<PaddleJs> {
  if (loaded) return loaded;
  loaded = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PADDLE_JS_URL;
    script.async = true;
    script.referrerPolicy = 'no-referrer';

    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      loaded = undefined;
      reject(new Error('Paddle checkout is unavailable.'));
    };
    const timeout = window.setTimeout(fail, 10_000);

    script.onload = () => {
      const paddle = (window as Window & { Paddle?: PaddleJs }).Paddle;
      if (!paddle) {
        fail();
        return;
      }
      window.clearTimeout(timeout);
      resolve(paddle);
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return loaded;
}

export const openPaddleCheckout: OpenPaddleCheckout = async (
  mode,
  token,
  transactionId,
  report,
) => {
  if (!isPaddleClientToken(mode, token))
    throw new Error('Paddle checkout is unavailable.');
  const paddle = await loadPaddle();
  if (initializedToken && initializedToken !== token) {
    throw new Error('Paddle checkout configuration changed.');
  }
  if (!initializedToken) {
    if (mode === 'sandbox') paddle.Environment.set('sandbox');
    paddle.Initialize({ token, eventCallback: reportCheckoutEvent });
    initializedToken = token;
  }

  currentCheckout = { transactionId, report };
  try {
    paddle.Checkout.open({
      transactionId,
      settings: {
        displayMode: 'overlay',
        allowLogout: false,
        allowDiscountRemoval: false,
        allowedPaymentMethods: ['card'],
        showAddDiscounts: false,
        showAddTaxId: false,
      },
    });
  } catch (error) {
    currentCheckout = undefined;
    throw error;
  }
};
