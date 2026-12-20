import { describe, it, expect } from 'vitest';
import worker from './film-worker';

function get(range?: string, init?: RequestInit, path = '/media/olivia.mp4') {
  const headers = new Headers(init?.headers);
  if (range) headers.set('range', range);
  const request = new Request('https://tablecards.test' + path, {
    ...init,
    headers,
  });
  const ASSETS = {
    fetch: async () =>
      new Response('abcdefghij', {
        headers: {
          'content-type': 'video/mp4',
          'content-length': '10',
          etag: '"original"',
          'x-robots-tag': 'noindex, nofollow',
        },
      }),
  };
  return worker.fetch(request, { ASSETS });
}

describe('homepage film playback', () => {
  it.each([
    ['bytes=0-1', 'ab', '0-1'],
    ['bytes=6-', 'ghij', '6-9'],
    ['bytes=7-12', 'hij', '7-9'],
    ['bytes=-2', 'ij', '8-9'],
    ['bytes=3-5', 'def', '3-5'],
  ])(
    'serves %s and preserves the preview headers',
    async (range, expected, positions) => {
      const response = await get(range);
      expect(response.status).toBe(206);
      expect(response.headers.get('Accept-Ranges')).toBe('bytes');
      expect(response.headers.get('Content-Range')).toBe(
        `bytes ${positions}/10`,
      );
      expect(response.headers.get('Content-Length')).toBe(
        String(expected.length),
      );
      expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(await response.text()).toBe(expected);
    },
  );
  it.each(['bytes=10-', 'bytes=9-3', 'bytes=-0'])(
    'rejects unsatisfiable %s',
    async (range) => {
      const response = await get(range);
      expect(response.status).toBe(416);
      expect(response.headers.get('Content-Range')).toBe('bytes */10');
      expect(await response.text()).toBe('');
    },
  );
  it('leaves ordinary loads, unmatched validators and other paths alone', async () => {
    for (const response of [
      await get(),
      await get('bytes=1-3', { headers: { 'if-range': '"older"' } }),
      await get('bytes=1-2', {}, '/create'),
    ]) {
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('abcdefghij');
    }
  });
});
