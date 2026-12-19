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

it('keeps the public Studio information visible after the app loads at the bare origin', async () => {
  await openPage('/');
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
  '/?transaction=invalid',
  '/#invalid',
  '/checkout',
  '/billing',
])('keeps the application in control of %s', async (path) => {
  await openPage(path);
  expect(mount).toHaveBeenCalledWith(document.getElementById('root'));
});
