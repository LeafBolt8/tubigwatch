import { describe, expect, test } from 'vitest';

import { parseHtmlTable, ParseError } from '@/lib/ingestion/parse-html-table';

// A row with three cells against a two-column header: the row walk throws after it has already
// matched the <tr>, which is what used to leave the module-level /g regex mid-scan.
const MALFORMED =
  '<table class="advisory-table"><thead><th>City</th><th>Barangay</th></thead>' +
  '<tr><td>Quezon City</td><td>Brgy. A</td><td>unexpected third cell</td></tr></table>';

const VALID =
  '<table class="advisory-table"><thead><th>City</th><th>Barangay</th></thead><tbody>' +
  '<tr><td>Quezon City</td><td>Brgy. Holy Spirit</td></tr>' +
  '<tr><td>Pasay City</td><td>Brgy. 183</td></tr>' +
  '</tbody></table>';

describe('parseHtmlTable (sequential calls)', () => {
  test('a ParseError on one table does not shorten the next parse', () => {
    expect(() => parseHtmlTable(MALFORMED)).toThrow(ParseError);

    // No resync call in between: the parser itself must start each scan at offset 0.
    const table = parseHtmlTable(VALID);

    expect(table.headers).toEqual(['City', 'Barangay']);
    expect(table.rows).toEqual([
      ['Quezon City', 'Brgy. Holy Spirit'],
      ['Pasay City', 'Brgy. 183'],
    ]);
  });
});

describe('parseHtmlTable input caps', () => {
  test('rejects an HTML fragment larger than 512 KB with ParseError', () => {
    const huge = `<table class="advisory-table"><thead><th>City</th></thead><tbody><tr><td>${'a'.repeat(512 * 1024 + 100)}</td></tr></tbody></table>`;

    expect(() => parseHtmlTable(huge)).toThrow(ParseError);
  });
});
