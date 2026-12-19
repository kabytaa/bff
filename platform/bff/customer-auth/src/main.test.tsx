// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';

const mount = vi.hoisted(() => vi.fn(() => ({ render: vi.fn() })));
vi.mock('react-dom/client', () => ({ createRoot: mount }));

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  mount.mockClear();
});

async function openPage(path: string) {
  const html = readFileSync('platform/bff/customer-auth/index.html', 'utf8');
  document.body.innerHTML = new DOMParser().parseFromString(
    html,
    'text/html',
  ).body.innerHTML;
  window.history.replaceState(null, '', path);
  vi.stubGlobal('__BFF_PADDLE_MODE__', null);
  await import('./main');
}

it.each([
  '/',
  '/?utm_source=example',
  '/?utm_source=a&utm_medium=email&utm_campaign=winter&gclid=123',
  '/?fbclid=1&msclkid=2&UTM_CONTENT=test',
])('keeps the public Studio information visible at %s', async (path) => {
  await openPage(path);
  expect(mount).not.toHaveBeenCalled();
  expect(document.querySelector('h1')?.textContent).toBe(
    'Sign-in and checkout',
  );
  expect(document.querySelector('footer')?.textContent).toContain(
    'KooMasha Solutions',
  );
});

it.each([
  '/?environment=example-production&transaction=abcdefghijklmnop',
  '/?utm_source=email&environment=example-production&transaction=abcdefghijklmnop',
  '/?utm_campaign=test&transaction=',
  '/?environment=invalid&utm_source=example',
  '/?utm_source=test&%74ransaction=bad',
  '/?utm_source=test&_ptxn=invalid',
  '/?utm_source=test#invalid',
  '/?unknown=1',
  '/?transaction=invalid',
  '/#invalid',
  '/checkout',
  '/checkout?utm_source=test',
  '/billing',
  '/billing?_ptxn=invalid&utm_source=example',
  '/billing/recovery#invalid',
  '/billing/payment-method#invalid',
])('keeps the application in control of %s', async (path) => {
  await openPage(path);
  expect(mount).toHaveBeenCalledWith(document.getElementById('root'));
});
