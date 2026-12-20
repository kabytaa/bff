import { createRenderManifest, FINISHED_CARD } from '@tablecards/core';
import { expect, it } from 'vitest';
import { firstCrowdedSheet } from './artwork-readability';

it('flags the first name over artwork and respects the selected ink', () => {
  const { width, height } = FINISHED_CARD;
  const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
  const render = (color: string) =>
    createRenderManifest({
      designId: 'minimal-ivory',
      nameStyle: { position: 'center', color, size: 'large', font: 'serif' },
      guests: [
        ...Array.from({ length: 4 }, () => ({ name: 'Jo' })),
        { name: 'Olivia Bennett' },
      ],
    });
  const dark = render('#202020');
  expect(firstCrowdedSheet(dark, pixels)).toBe(-1);
  expect(firstCrowdedSheet(render('#FFFFFF'), pixels)).toBe(0);
  for (let y = 55; y < 90; y++)
    pixels.fill(80, (y * width + 48) * 4, (y * width + 80) * 4);
  expect(firstCrowdedSheet(dark, pixels)).toBe(1);
  expect(firstCrowdedSheet(render('#FFFFFF'), pixels.fill(0))).toBe(-1);
});
