import { readFileSync } from 'node:fs';
import { sampleGuests } from './pages/sample-guests';
import { describe, expect, it } from 'vitest';

import {
  applyGuestMapping,
  parseCsvText,
  parseGuestFile,
  parsePastedGrid,
  suggestGuestMapping,
} from './imports';

describe('browser import preparation', () => {
  it('imports the public sample with the same names and tables as the PDF', async () => {
    const csv = readFileSync(
      new URL('../public/sample-guest-list.csv', import.meta.url),
      'utf8',
    );
    const upload = await parseGuestFile(
      new File([csv], 'sample-guest-list.csv'),
    );
    expect(applyGuestMapping(upload, upload.suggestedMapping).guests).toEqual(
      sampleGuests,
    );
  });

  it('recognizes common headers without changing row order or duplicates', () => {
    const table = parseCsvText(
      'Guest Name,Table,Meal\nAda Lovelace,2,Vegan\nAda Lovelace,4,Fish',
    );
    const result = applyGuestMapping(table, table.suggestedMapping);

    expect(table.suggestedMapping).toEqual({
      name: 0,
      table: 1,
      marker: 2,
      headerRows: 1,
    });
    expect(result.ok).toBe(true);
    expect(result.guests).toEqual([
      { name: 'Ada Lovelace', table: '2', marker: 'Vegan' },
      { name: 'Ada Lovelace', table: '4', marker: 'Fish' },
    ]);
  });

  it('defaults an unlabelled sheet to the first column as the name', () => {
    expect(
      suggestGuestMapping([
        ['Ada', '1'],
        ['Lin', '2'],
      ]),
    ).toEqual({ name: 0, headerRows: 0 });
  });

  it('prepares a pasted spreadsheet grid for explicit mapping', () => {
    const table = parsePastedGrid('Name\tTable\nAda\t1');
    expect(table.kind).toBe('pasted');
    expect(table.suggestedMapping).toEqual({
      name: 0,
      table: 1,
      headerRows: 1,
    });
    expect(applyGuestMapping(table, table.suggestedMapping).guests).toEqual([
      { name: 'Ada', table: '1' },
    ]);
  });

  it.each(['', '\n', '\r\n'])(
    'keeps guest rows with a final %j',
    async (ending) => {
      for (const prefix of ['', '\uFEFF']) {
        const csv =
          prefix +
          ['Name,Table', '"Li, Zoë",4', '', 'Álex,4', 'Álex,4'].join(
            ending || '\n',
          ) +
          ending;
        const parsed = parseCsvText(csv);
        const upload = await parseGuestFile(new File([csv], 'guests.csv'));
        expect(upload).toEqual(parsed);
        expect(parsed.rows[2]).toEqual(['']);
        expect(
          applyGuestMapping(upload, upload.suggestedMapping).guests,
        ).toEqual([
          { name: 'Li, Zoë', table: '4' },
          { name: 'Álex', table: '4' },
          { name: 'Álex', table: '4' },
        ]);
      }
    },
  );

  it('detects an Excel semicolon separator even with a final newline', () => {
    const table = parseCsvText('Name;Table\r\n"Li, Zoë";4\r\n');
    expect(table.rows[1]).toEqual(['Li, Zoë', '4']);
  });

  it('returns a clear parser error for malformed CSV', () => {
    expect(() => parseCsvText('name\n"unfinished')).toThrow();
  });
});
