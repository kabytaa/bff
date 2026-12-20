// From the repository root, run pnpm exec tsx --tsconfig tsconfig.base.json projects/tablecards/workloads/web/scripts/generate-sample.ts
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  TABLECARDS_FONTS,
  getDesignDefinition,
  renderTableCardsPdf,
} from '@tablecards/core';

const publicDir = join(import.meta.dirname, '../public');
const design = getDesignDefinition('garden-sage');
const bytes = await renderTableCardsPdf(
  {
    designId: design.id,
    layoutId: 'portrait_4',
    guests: [
      { name: 'Olivia Bennett', table: 'TABLE 4' },
      { name: 'Sofía Elena Martínez', table: 'TABLE 4' },
      { name: 'Zoë Li', table: 'TABLE 5' },
      { name: 'André de la Cruz', table: 'TABLE 5' },
    ],
  },
  {
    fontBytes: await readFile(
      join(publicDir, TABLECARDS_FONTS.sans.publicPath),
    ),
    serifFontBytes: await readFile(
      join(publicDir, TABLECARDS_FONTS.serif.publicPath),
    ),
    fontFamilyName: TABLECARDS_FONTS.sans.family,
    backgroundImage: {
      bytes: await readFile(join(publicDir, design.artwork.publicPath)),
      mimeType: design.artwork.mimeType,
    },
  },
);

await writeFile(join(publicDir, 'sample-place-cards.pdf'), bytes);
