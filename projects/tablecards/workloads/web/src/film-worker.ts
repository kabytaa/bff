type Assets = { fetch(request: Request): Promise<Response> };

// Cloudflare static assets currently ignore Range. Safari probes the first
// two bytes before playback and Chromium needs 206 responses for seeking.
// Only the film takes this route. Pass everything else to static hosting.
export default {
  async fetch(request: Request, { ASSETS }: { ASSETS: Assets }) {
    const asset = await ASSETS.fetch(request);
    if (
      new URL(request.url).pathname !== '/media/olivia.mp4' ||
      asset.status !== 200 ||
      !asset.headers.get('content-type')?.startsWith('video/mp4')
    )
      return asset;

    const headers = new Headers(asset.headers);
    headers.set('Accept-Ranges', 'bytes');
    const range = request.headers.get('Range')?.match(/^bytes=(\d*)-(\d*)$/i);
    const ifRange = request.headers.get('If-Range');
    if (
      request.method !== 'GET' ||
      (!range?.[1] && !range?.[2]) ||
      (ifRange && ifRange !== headers.get('ETag'))
    )
      return new Response(asset.body, { headers });

    // The single bundled clip is under 9 MB. Keep just one backing buffer.
    const bytes = await asset.arrayBuffer();
    const length = bytes.byteLength;
    const start = range[1]
      ? Number(range[1])
      : Math.max(length - Number(range[2]), 0);
    const end =
      range[1] && range[2]
        ? Math.min(Number(range[2]), length - 1)
        : length - 1;
    if (start > end || start >= length) {
      headers.set('Content-Range', `bytes */${length}`);
      headers.delete('Content-Length');
      return new Response(null, { status: 416, headers });
    }
    const slice = new Uint8Array(bytes, start, end - start + 1);
    headers.set('Content-Length', String(slice.byteLength));
    headers.set('Content-Range', `bytes ${start}-${end}/${length}`);
    return new Response(slice, { status: 206, headers });
  },
};
