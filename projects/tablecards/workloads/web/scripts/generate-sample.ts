// From the repository root, run pnpm exec tsx --tsconfig tsconfig.base.json projects/tablecards/workloads/web/scripts/generate-sample.ts
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import Papa from 'papaparse';
import { sampleGuests } from '../src/pages/sample-guests';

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
    guests: sampleGuests,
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

const csv = Papa.unparse(
  {
    fields: ['Name', 'Table'],
    data: sampleGuests.map(({ name, table }) => [name, table]),
  },
  { newline: '\n' },
);
// Include the UTF-8 byte order mark so Excel recognizes accented names.
await writeFile(
  join(publicDir, 'sample-guest-list.csv'),
  '\uFEFF' + csv + '\n',
);
