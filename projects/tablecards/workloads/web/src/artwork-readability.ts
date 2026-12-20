import {
  FINISHED_CARD,
  NOTO_SANS_METRICS,
  NOTO_SERIF_METRICS,
  type RenderManifest,
} from '@tablecards/core';
import { useEffect, useMemo, useState } from 'react';

// Sample the already authorized local image at one pixel per print point.
// The two faces are identical, so inspecting the upright face covers both.
export function firstCrowdedSheet(
  manifest: RenderManifest,
  pixels: Uint8ClampedArray,
) {
  const { width, height } = FINISHED_CARD;
  return manifest.pages.findIndex((page) => {
    let originY = 0;
    for (const text of page.commands) {
      if (text.type === 'fill_rectangle') originY = text.y;
      if (text.type !== 'text' || text.role !== 'name' || text.rotation !== 0)
        continue;
      const metrics =
        text.fontFamily === 'serif' ? NOTO_SERIF_METRICS : NOTO_SANS_METRICS;
      const baseline =
        height -
        (text.centerY - originY) +
        metrics.heightAtSize(text.fontSize) / 2;
      const left = Math.floor(
        (width - metrics.widthOfTextAtSize(text.text, text.fontSize)) / 2,
      );
      const top = Math.floor(baseline - text.fontSize * 0.85);
      const bottom = Math.ceil(baseline + text.fontSize * 0.2);
      const rgb = parseInt(text.color.slice(1), 16);
      const ink = ((rgb >> 16) + 2 * ((rgb >> 8) & 255) + (rgb & 255)) / 4;
      let faint = 0,
        light = 0,
        dark = 0;
      const area = (width - 2 * left) * (bottom - top);
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < width - left; x++) {
          const i = 4 * (y * width + x);
          const tone = (pixels[i]! + 2 * pixels[i + 1]! + pixels[i + 2]!) / 4;
          if (Math.abs(tone - ink) < 75) faint++;
          if (tone >= 200) light++;
          if (tone <= 145) dark++;
        }
      }
      // Advisory only. Look for low contrast or strong artwork crossing a
      // name, ignoring a few stray pixels and faint paper textures.
      if (faint > area * 0.06 || (light > area * 0.12 && dark > area * 0.05))
        return true;
    }
    return false;
  });
}

export function useCrowdedSheet(url?: string, manifest?: RenderManifest) {
  const [sample, setSample] = useState<{
    url: string;
    pixels: Uint8ClampedArray;
  }>();
  useEffect(() => {
    if (!url?.startsWith('blob:')) return;
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      const { width, height } = FINISHED_CARD;
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.fillStyle = 'white';
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);
      setSample({
        url,
        pixels: context.getImageData(0, 0, width, height).data,
      });
    };
    image.src = url;
    return () => {
      image.onload = null;
    };
  }, [url]);
  return useMemo(
    () =>
      manifest && sample && sample.url === url
        ? firstCrowdedSheet(manifest, sample.pixels)
        : -1,
    [manifest, sample, url],
  );
}
