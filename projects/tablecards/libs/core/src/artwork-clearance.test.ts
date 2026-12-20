import { readFileSync } from 'node:fs';
import { decode } from 'jpeg-js';
import { expect, it } from 'vitest';
import { DESIGN_CATALOG, DESIGN_IDS } from './catalog';
import {
  createRenderManifest,
  FINISHED_CARD,
  NOTO_SANS_METRICS,
  NOTO_SERIF_METRICS,
  renderManifestPageToSvg,
} from './layout';

it.each(DESIGN_IDS)(
  'keeps printed text clear of the actual %s artwork',
  (designId) => {
    const file = new URL(
      '../../../workloads/web/public' +
        DESIGN_CATALOG[designId].artwork.publicPath,
      import.meta.url,
    );
    const image = decode(readFileSync(file));
    const scale = image.width / FINISHED_CARD.width;
    // Sample the area occupied by each line on the original JPEG, independent
    // of the geometry maintained by the fitter. Ignore faint paper texture.
    for (const font of ['sans', 'serif'] as const) {
      const { pages } = createRenderManifest({
        designId,
        nameStyle: {
          font,
          size: 'large',
          position: 'center',
          color: '#223322',
        },
        guests: [
          { name: 'Sofía Elena Martínez', table: 'TABLE 4' },
          {
            name: 'María Fernanda de la Cruz Hernández',
            table: 'TABLE 12',
            marker: 'Vegetarian',
          },
          { name: 'André de la Cruz', table: 'TABLE 5' },
          { name: 'Christopher Bartholomew Worthington III' },
          { name: 'Eleanor Rebecca Williams', table: 'Head table' },
          { name: 'Zoë Li' },
        ],
      });
      for (const page of pages) {
        let originY = 0;
        for (const line of page.commands) {
          if (line.type === 'fill_rectangle') originY = line.y;
          if (line.type !== 'text') continue;
          const metrics =
            line.fontFamily === 'serif'
              ? NOTO_SERIF_METRICS
              : NOTO_SANS_METRICS;
          const center =
            line.rotation === 180
              ? line.centerY - originY
              : FINISHED_CARD.height - (line.centerY - originY);
          const halfWidth =
            metrics.widthOfTextAtSize(line.text, line.fontSize) / 2;
          const baseline = center + metrics.heightAtSize(line.fontSize) / 2;
          const top = Math.floor((baseline - line.fontSize) * scale);
          const bottom = Math.ceil((baseline + line.fontSize * 0.25) * scale);
          const left = Math.floor(image.width / 2 - halfWidth * scale);
          let darkest = 255;
          for (let y = top; y < bottom; y++) {
            for (let x = left; x < image.width - left; x++) {
              const i = 4 * (y * image.width + x);
              darkest = Math.min(
                darkest,
                (image.data[i]! + 2 * image.data[i + 1]! + image.data[i + 2]!) /
                  4,
              );
            }
          }
          expect(
            darkest,
            font + ' ' + line.text + ' ' + line.rotation,
          ).toBeGreaterThan(200);
        }
      }
    }
  },
);

it('places both SVG baselines at the printed height and preserves spaces', () => {
  const manifest = createRenderManifest({
    designId: 'garden-sage',
    guests: [{ name: 'Zoë   Li' }],
  });
  const svg = renderManifestPageToSvg(manifest, 0);
  expect(svg).toContain('xml:space="preserve"');
  expect(svg).toContain('>Zoë   Li</text>');
  const page = manifest.pages[0]!;
  for (const cmd of page.commands) {
    if (cmd.type !== 'text') continue;
    const y = page.height - cmd.centerY;
    expect(svg).toContain(
      'y="' + (y + NOTO_SANS_METRICS.heightAtSize(cmd.fontSize) / 2) + '"',
    );
    if (cmd.rotation === 180)
      expect(svg).toContain('rotate(180 ' + cmd.centerX + ' ' + y + ')');
  }
});
