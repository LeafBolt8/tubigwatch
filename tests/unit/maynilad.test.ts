import { describe, expect, test, vi, afterEach, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseHtmlTable, ParseError, isEmptyFragment } from '@/lib/ingestion/parse-html-table';
import { parseMayniladDate, parseMayniladTimeWindow } from '@/lib/ingestion/parse-maynilad';
import { normalizeBarangays } from '@/lib/ingestion/barangay-normalize';
import { rowToPartialOutage } from '@/lib/ingestion/row-to-partial-outage';
import { fetchMayniladOutages } from '@/lib/ingestion/maynilad';
import { OutageSchema } from '@/lib/schemas/outage';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAW_DIR = path.resolve(__dirname, '..', '..', 'src', 'lib', 'ingestion', '__fixtures__', 'raw');

function readRaw(name: string): string {
  return fs.readFileSync(path.join(RAW_DIR, name), 'utf8');
}

// ---------- parse-html-table: fixture bytes ----------

const emergencyRaw = readRaw('maynilad-wp_jsoninterruptionsemergency.json');
const rotationalRaw = readRaw('maynilad-wp_jsoninterruptionsrotational.json');

describe('parseHtmlTable (Maynilad fragment)', () => {
  test('parses the saved emergency fixture: 5 rows, 7 columns', () => {
    const parsed = JSON.parse(emergencyRaw) as string;
    const table = parseHtmlTable(parsed);
    expect(table.headers).toEqual([
      'City',
      'Barangay',
      'Specific Area',
      'From',
      'To',
      'Time',
      'Reason',
    ]);
    expect(table.rows).toHaveLength(5);
  });

  test('each emergency row has exactly 7 cells', () => {
    const table = parseHtmlTable(JSON.parse(emergencyRaw) as string);
    for (const row of table.rows) {
      expect(row).toHaveLength(7);
    }
  });

  test('decodes common HTML entities in cells', () => {
    const fragment =
      '<table class="advisory-table"><thead><th>City</th><th>Barangay</th></tr>' +
      '<tr><td>Quezon City &amp; Manila</td><td>Brgy. &quot;Holy Spirit&quot;</td></tr></table>';
    const table = parseHtmlTable(fragment);
    expect(table.headers).toEqual(['City', 'Barangay']);
    expect(table.rows).toEqual([['Quezon City & Manila', 'Brgy. "Holy Spirit"']]);
  });

  test('isEmptyFragment is true for the rotational empty fragment', () => {
    expect(isEmptyFragment(JSON.parse(rotationalRaw) as string)).toBe(true);
  });

  test('throws ParseError on input with no advisory-table', () => {
    expect(() => parseHtmlTable('just a string with no table')).toThrow(ParseError);
  });

  test('throws ParseError when a row has the wrong number of cells', () => {
    const fragment =
      '<table class="advisory-table"><thead><th>A</th><th>B</th></tr>' +
      '<tr><td>1</td></tr></table>';
    expect(() => parseHtmlTable(fragment)).toThrow(ParseError);
  });
});

// ---------- parse-maynilad: date + time ----------

describe('parseMayniladDate', () => {
  test('October 15, 2026 -> 2026-10-14T16:00:00.000Z (midnight Manila = 16:00 UTC previous day)', () => {
    expect(parseMayniladDate('October 15, 2026').toISOString()).toBe('2026-10-14T16:00:00.000Z');
  });

  test('October 01, 2026 (leading-zero day) parses', () => {
    expect(parseMayniladDate('October 01, 2026').toISOString()).toBe('2026-09-30T16:00:00.000Z');
  });

  test('throws on unrecognized format', () => {
    expect(() => parseMayniladDate('not a date')).toThrow();
  });
});

describe('parseMayniladTimeWindow', () => {
  test('handles uppercase PM/AM', () => {
    expect(parseMayniladTimeWindow('11:00 PM to 6:00 AM')).toEqual({
      startH: 23,
      startM: 0,
      endH: 6,
      endM: 0,
    });
  });

  test('handles lowercase pm/am (observed verbatim in the Manila row)', () => {
    expect(parseMayniladTimeWindow('10:00 pm to 6:00 am')).toEqual({
      startH: 22,
      startM: 0,
      endH: 6,
      endM: 0,
    });
  });

  test('handles 12 AM/PM edge cases', () => {
    expect(parseMayniladTimeWindow('12:00 AM to 12:00 PM')).toEqual({
      startH: 0,
      startM: 0,
      endH: 12,
      endM: 0,
    });
  });

  test('throws on unrecognized format', () => {
    expect(() => parseMayniladTimeWindow('not a time')).toThrow();
  });
});

// ---------- normalizeBarangays ----------

describe('normalizeBarangays', () => {
  test('Brgy. Holy Spirit -> one official barangay', () => {
    expect(normalizeBarangays('Brgy. Holy Spirit')).toEqual([
      { name: 'Holy Spirit', confidence: 'official' },
    ]);
  });

  test('Brgys. 160, 162 and 163 -> three official barangays', () => {
    expect(normalizeBarangays('Brgys. 160, 162 and 163')).toEqual([
      { name: '160', confidence: 'official' },
      { name: '162', confidence: 'official' },
      { name: '163', confidence: 'official' },
    ]);
  });

  test('range + and form stays inferred (Anabu II-C to ... Malagasang II-A to ...)', () => {
    const range =
      'Brgys. Anabu II-C to Anabu II-E, Malagasang I-D to Malagasang I-G and Malagasang II-A to Malagasang II-F';
    expect(normalizeBarangays(range)).toEqual([{ name: range, confidence: 'inferred' }]);
  });

  test('strips trailing ", <City>" when mixed into the area cell', () => {
    // Observed verbatim in the emergency fixture: "at Don Jose Street, Quezon City".
    expect(normalizeBarangays('at Don Jose Street, Quezon City')).toEqual([
      { name: 'at Don Jose Street', confidence: 'official' },
    ]);
  });
});

// ---------- rowToPartialOutage ----------

const EMERGENCY_HEADER: string[] = [
  'City',
  'Barangay',
  'Specific Area',
  'From',
  'To',
  'Time',
  'Reason',
];

describe('rowToPartialOutage', () => {
  test('Quezon City Holy Spirit row maps cleanly', () => {
    const row = rowToPartialOutage(
      [
        'Quezon City',
        'Brgy. Holy Spirit',
        'at Don Jose Street, Quezon City',
        'October 15, 2026',
        'October 16, 2026',
        '11:00 PM to 6:00 AM',
        'Network Repair Activity',
      ],
      'emergency',
      EMERGENCY_HEADER,
    )!;
    expect(row.city).toBe('Quezon City');
    expect(row.specificArea).toBe('at Don Jose Street');
    expect(row.barangays).toEqual([{ name: 'Holy Spirit', confidence: 'official' }]);
    // 11:00 PM Manila on Oct 15 = 15:00 UTC Oct 15; 6:00 AM Manila on Oct 16 = 22:00 UTC Oct 15.
    expect(row.startsAt?.toISOString()).toBe('2026-10-15T15:00:00.000Z');
    expect(row.endsAt?.toISOString()).toBe('2026-10-15T22:00:00.000Z');
    expect(row.reason).toBe('Network Repair Activity');
    expect(row.status).toBe('active');
  });

  test('Caloocan 160/162/163 row -> three official barangays', () => {
    const row = rowToPartialOutage(
      [
        'Caloocan City ',
        'Brgys. 160, 162 and 163',
        'at Reparo corner Tullahan, Lucas Cuadra and Tullahan corner Petron, Sto. Nino, Caloocan City',
        'October 15, 2026',
        'October 16, 2026',
        '10:00 PM to 6:00 AM ',
        'Network Repair Activity ',
      ],
      'emergency',
      EMERGENCY_HEADER,
    )!;
    expect(row.barangays).toEqual([
      { name: '160', confidence: 'official' },
      { name: '162', confidence: 'official' },
      { name: '163', confidence: 'official' },
    ]);
  });

  test('rotational (no To column) still parses with endsAt null', () => {
    const rotHeader: string[] = ['City', 'Barangay', 'Specific Area', 'From', 'Time', 'Reason'];
    const row = rowToPartialOutage(
      ['Quezon City', 'Brgy. X', 'at Some Place', 'October 15, 2026', '10:00 PM to 6:00 AM', 'Something'],
      'rotational',
      rotHeader,
    )!;
    expect(row.endsAt).toBeNull();
    expect(row.status).toBe('scheduled');
  });

  test('a row with an unparseable date keeps startsAt null (skipped, not fatal)', () => {
    const row = rowToPartialOutage(
      ['Quezon City', 'Brgy. X', 'at Place', 'bad-date', 'October 16, 2026', '', 'Something'],
      'emergency',
      EMERGENCY_HEADER,
    )!;
    expect(row.startsAt).toBeNull();
    expect(row.reason).toBe('Something');
    expect(row.status).toBe('active');
  });

  test('fetchMayniladOutages returns separate outages for rows from different cities', async () => {
    const fragment =
      '<table class="advisory-table"><thead><tr><th>City</th><th>Barangay</th><th>Specific Area</th><th>From</th><th>To</th><th>Time</th><th>Reason</th></tr></thead><tbody>' +
      '<tr><td>Pasay City</td><td>Brgy. BF Homes</td><td>BF Homes Service Center</td><td>October 15, 2026</td><td>October 15, 2026</td><td>6:00 AM to 6:00 PM</td><td>Water Service Interruption</td></tr>' +
      '<tr><td>Quezon City</td><td>Brgy. Baesa</td><td>Baesa Elementary School</td><td>October 15, 2026</td><td>October 15, 2026</td><td>6:00 AM to 6:00 PM</td><td>Water Service Interruption</td></tr>' +
      '</tbody></table>';

    globalThis.fetch = mockMayniladFetch(fragment);

    const result = await fetchMayniladOutages({ maxPages: 1 });

    expect(result.outages).toHaveLength(2);
    expect(result.outages[0]!.affectedAreas[0]!.barangays[0]?.city).toBe('Pasay City');
    expect(result.outages[1]!.affectedAreas[0]!.barangays[0]?.city).toBe('Quezon City');
  });

});

// ---------- grouping + fetch (mocked) ----------


const MAKE_MOCK_RESPONSE = (
  fragment: string,
  status = 200,
  contentType = 'application/json; charset=UTF-8',
) =>
  new Response(JSON.stringify(fragment), {
    status,
    headers: { 'content-type': contentType },
  });

/**
 * Route the mock by endpoint: emergency + scheduled serve `fragment`, rotational serves the saved
 * empty fixture (Maynilad really does return an empty rotational table).
 */
function mockMayniladFetch(fragment: string) {
  return vi.fn((input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    return Promise.resolve(
      url.endsWith('/rotational')
        ? new Response(rotationalRaw, {
            status: 200,
            headers: { 'content-type': 'application/json; charset=UTF-8' },
          })
        : MAKE_MOCK_RESPONSE(fragment),
    );
  });
}

describe('fetchMayniladOutages (mocked)', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('two identical rows collapse into ONE Outage with one affectedArea', async () => {
    const fragment = `<table class="advisory-table"><thead><tr><th>City</th><th>Barangay</th><th>Specific Area</th><th>From</th><th>To</th><th>Time</th><th>Reason</th></tr></thead><tbody>
<tr><td>Quezon City</td><td>Brgy. Holy Spirit</td><td>at Don Jose Street</td><td>October 15, 2026</td><td>October 16, 2026</td><td>11:00 PM to 6:00 AM</td><td>Network Repair Activity</td></tr>
<tr><td>Quezon City</td><td>Brgy. Holy Spirit</td><td>at Don Jose Street</td><td>October 15, 2026</td><td>October 16, 2026</td><td>11:00 PM to 6:00 AM</td><td>Network Repair Activity</td></tr>
</tbody></table>`;

    globalThis.fetch = mockMayniladFetch(fragment);
    const result = await fetchMayniladOutages();

    expect(result.sourceErrors).toHaveLength(0);
    expect(result.freshness).toBe('fresh');
    expect(result.outages).toHaveLength(1);
    const o = result.outages[0];
    expect(o).toBeDefined();
    if (!o) throw new Error('expected one outage');
    expect(o.affectedAreas).toHaveLength(1);
    expect(o.affectedAreas[0]?.barangays).toEqual([
      { name: 'Holy Spirit', city: 'Quezon City', province: 'Metro Manila', psgcCode: undefined },
    ]);
    expect(OutageSchema.safeParse(o).success).toBe(true);
  });

  test('rows that differ in reason stay separate outages', async () => {
    const fragment = `<table class="advisory-table"><thead><tr><th>City</th><th>Barangay</th><th>Specific Area</th><th>From</th><th>To</th><th>Time</th><th>Reason</th></tr></thead><tbody>
<tr><td>Quezon City</td><td>Brgy. A</td><td>at Place A</td><td>October 15, 2026</td><td>October 16, 2026</td><td>11:00 PM to 6:00 AM</td><td>Repair X</td></tr>
<tr><td>Quezon City</td><td>Brgy. A</td><td>at Place A</td><td>October 15, 2026</td><td>October 16, 2026</td><td>11:00 PM to 6:00 AM</td><td>Repair Y</td></tr>
</tbody></table>`;

    globalThis.fetch = mockMayniladFetch(fragment);
    const result = await fetchMayniladOutages();
    expect(result.outages).toHaveLength(2);
  });

  test('follows data-next as ?id=, adds page 2, and stops when page 3 repeats it', async () => {
    // Page 1 carries the cursor in its wrapper, exactly as the live endpoint does.
    const pageOne =
      '<div id="emergency_sched" class="table-container" data-page="1" data-max="9" data-next="111">' +
      '<table class="advisory-table"><thead><tr><th>City</th><th>Barangay</th><th>Specific Area</th>' +
      '<th>From</th><th>To</th><th>Time</th><th>Reason</th></tr></thead><tbody>' +
      '<tr><td>Quezon City</td><td>Brgy. One</td><td>at One</td><td>October 15, 2026</td>' +
      '<td>October 16, 2026</td><td>11:00 PM to 6:00 AM</td><td>Repair One</td></tr>' +
      '</tbody></table></div>';

    // A cursor response is { next, html } with a bare <tr> list — no <table>, no <thead> — and the
    // live endpoint sends `next` as a number, so the mock does too.
    const pageTwo = JSON.stringify({
      next: 222,
      html:
        '<tr><td>Quezon City</td><td>Brgy. Two</td><td>at Two</td><td>October 16, 2026</td>' +
        '<td>October 17, 2026</td><td>10:00 PM to 6:00 AM</td><td>Repair Two</td></tr>' +
        '<tr><td>Quezon City</td><td>Brgy. Three</td><td>at Three</td><td>October 16, 2026</td>' +
        '<td>October 17, 2026</td><td>10:00 PM to 6:00 AM</td><td>Repair Three</td></tr>',
    });

    const requested: string[] = [];
    globalThis.fetch = vi.fn((input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      requested.push(url);
      const ok = {
        status: 200,
        headers: { 'content-type': 'application/json; charset=UTF-8' },
      };
      if (url.endsWith('/emergency')) return Promise.resolve(new Response(JSON.stringify(pageOne), ok));
      // Page 3 is byte-identical to page 2, so the loop must stop there. Cursor responses are
      // already JSON text ({ next, html }), so they are not stringified a second time.
      if (url.includes('/emergency?id=')) return Promise.resolve(new Response(pageTwo, ok));
      return Promise.resolve(
        new Response(rotationalRaw, {
          status: 200,
          headers: { 'content-type': 'application/json; charset=UTF-8' },
        }),
      );
    });

    const result = await fetchMayniladOutages();

    expect(result.sourceErrors).toEqual([]);
    expect(result.outages.map((o) => o.reason).sort()).toEqual([
      'Repair One',
      'Repair Three',
      'Repair Two',
    ]);
    expect(result.pagesFetched).toBe(5); // emergency 3 (page 1, ?id=111, ?id=222) + other two
    expect(result.truncated).toBe(false);
    expect(requested.filter((u) => u.includes('/emergency'))).toEqual([
      expect.stringContaining('/emergency'),
      expect.stringContaining('/emergency?id=111'),
      expect.stringContaining('/emergency?id=222'),
    ]);
    // Five requests at the 1s politeness throttle plus two 500ms cursor gaps outlast the default.
  }, 15_000);

  test('an empty cursor page ends the chain and keeps the rows already read', async () => {
    // Seen live on the request past data-max: an empty <tr> body is the end of the data, not a parse
    // failure. Treating it as fatal used to throw away every row collected before it.
    const pageOne =
      '<div id="emergency_sched" class="table-container" data-page="1" data-max="9" data-next="111">' +
      '<table class="advisory-table"><thead><tr><th>City</th><th>Barangay</th><th>Specific Area</th>' +
      '<th>From</th><th>To</th><th>Time</th><th>Reason</th></tr></thead><tbody>' +
      '<tr><td>Quezon City</td><td>Brgy. One</td><td>at One</td><td>October 15, 2026</td>' +
      '<td>October 16, 2026</td><td>11:00 PM to 6:00 AM</td><td>Repair One</td></tr>' +
      '</tbody></table></div>';

    const requested: string[] = [];
    globalThis.fetch = vi.fn((input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      requested.push(url);
      const ok = { status: 200, headers: { 'content-type': 'application/json; charset=UTF-8' } };
      if (url.endsWith('/emergency')) return Promise.resolve(new Response(JSON.stringify(pageOne), ok));
      if (url.includes('/emergency?id=')) {
        return Promise.resolve(new Response(JSON.stringify({ next: 222, html: '' }), ok));
      }
      return Promise.resolve(new Response(rotationalRaw, ok));
    });

    const result = await fetchMayniladOutages();

    expect(result.sourceErrors).toEqual([]);
    expect(result.outages.map((o) => o.reason)).toEqual(['Repair One']);
    expect(result.endpoints[0]?.stoppedReason).toBe('data-max-reached');
    expect(result.endpoints[0]?.rowsCollected).toBe(1);
    expect(result.endpoints[0]?.pagesFetched).toBe(2);
    expect(result.truncated).toBe(false);
    expect(requested.filter((u) => u.includes('/emergency'))).toHaveLength(2);
  }, 15_000);

  test('hitting the page cap stops with a live cursor and reports truncated', async () => {
    // The mirror image of the previous test: the chain keeps moving, so the cap is what stops us and
    // the result has to say so — a capped read is not a complete one.
    const pageOne =
      '<div id="emergency_sched" class="table-container" data-page="1" data-max="9" data-next="111">' +
      '<table class="advisory-table"><thead><tr><th>City</th><th>Barangay</th><th>Specific Area</th>' +
      '<th>From</th><th>To</th><th>Time</th><th>Reason</th></tr></thead><tbody>' +
      '<tr><td>Quezon City</td><td>Brgy. One</td><td>at One</td><td>October 15, 2026</td>' +
      '<td>October 16, 2026</td><td>11:00 PM to 6:00 AM</td><td>Repair One</td></tr>' +
      '</tbody></table></div>';

    const pageTwo = JSON.stringify({
      next: 222,
      html:
        '<tr><td>Quezon City</td><td>Brgy. Two</td><td>at Two</td><td>October 16, 2026</td>' +
        '<td>October 17, 2026</td><td>10:00 PM to 6:00 AM</td><td>Repair Two</td></tr>',
    });

    const requested: string[] = [];
    globalThis.fetch = vi.fn((input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      requested.push(url);
      const ok = { status: 200, headers: { 'content-type': 'application/json; charset=UTF-8' } };
      if (url.endsWith('/emergency')) return Promise.resolve(new Response(JSON.stringify(pageOne), ok));
      // Only ?id=111 may be asked for: maxPages is 2, so page 1 + this page is all we are allowed.
      if (url.endsWith('/emergency?id=111')) {
        return Promise.resolve(new Response(pageTwo, ok));
      }
      if (url.includes('/emergency?id=')) {
        throw new Error(`requested past the cap: ${url}`);
      }
      return Promise.resolve(new Response(rotationalRaw, ok));
    });

    const result = await fetchMayniladOutages({ maxPages: 2 });

    expect(result.truncated).toBe(true);
    expect(result.endpoints[0]?.stoppedReason).toBe('cap-hit');
    expect(result.endpoints[0]?.pagesFetched).toBe(2);
    expect(result.outages.map((o) => o.reason).sort()).toEqual(['Repair One', 'Repair Two']);
    expect(requested.filter((u) => u.includes('/emergency'))).toHaveLength(2);
  }, 15_000);

  test('a mid-run abort keeps the rows already read and marks the read incomplete', async () => {
    // The overall deadline (or a caller's abort) can fire while a page is in flight. Rows from pages
    // already read must survive that, and the result must not present itself as a complete read.
    const pageOne =
      '<div id="emergency_sched" class="table-container" data-page="1" data-max="9" data-next="111">' +
      '<table class="advisory-table"><thead><tr><th>City</th><th>Barangay</th><th>Specific Area</th>' +
      '<th>From</th><th>To</th><th>Time</th><th>Reason</th></tr></thead><tbody>' +
      '<tr><td>Quezon City</td><td>Brgy. One</td><td>at One</td><td>October 15, 2026</td>' +
      '<td>October 16, 2026</td><td>11:00 PM to 6:00 AM</td><td>Repair One</td></tr>' +
      '</tbody></table></div>';

    const controller = new AbortController();
    const abortError = () => Object.assign(new Error('aborted'), { name: 'AbortError' });
    globalThis.fetch = vi.fn((input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      const ok = { status: 200, headers: { 'content-type': 'application/json; charset=UTF-8' } };
      if (url.endsWith('/emergency')) return Promise.resolve(new Response(JSON.stringify(pageOne), ok));
      if (url.includes('/emergency?id=')) {
        // Abort while this page is in flight, exactly as the deadline does.
        controller.abort();
        return Promise.reject(abortError());
      }
      return Promise.resolve(new Response(rotationalRaw, ok));
    });

    const result = await fetchMayniladOutages({ signal: controller.signal });

    expect(result.outages.map((o) => o.reason)).toEqual(['Repair One']);
    expect(result.endpoints[0]?.stoppedReason).toBe('aborted');
    expect(result.truncated).toBe(true);
  }, 15_000);

  test('a caller-supplied timeoutMs replaces the default scrape deadline', async () => {
    // The scheduled scraper passes its own 8-minute budget. If that option were ignored, the run
    // would still stop at the 180 s default, so a 50 ms deadline has to end this call quickly.
    globalThis.fetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
        new Promise((_resolve, reject) => {
          const abortError = () => Object.assign(new Error('aborted'), { name: 'AbortError' });
          if (init?.signal?.aborted) {
            reject(abortError());
            return;
          }
          init?.signal?.addEventListener('abort', () => reject(abortError()));
        }),
    );

    const started = Date.now();
    const result = await fetchMayniladOutages({ timeoutMs: 50 });

    expect(Date.now() - started).toBeLessThan(10_000);
    expect(result.outages).toEqual([]);
    expect(result.freshness).toBe('unavailable');
    expect(result.sourceErrors).toHaveLength(3);
  }, 15_000);

  test('all endpoints failing yields freshness unavailable + sourceErrors', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down'));
    const result = await fetchMayniladOutages();
    expect(result.outages).toHaveLength(0);
    expect(result.freshness).toBe('unavailable');
    expect(result.sourceErrors.length).toBeGreaterThan(0);
  });

  test('a 200 JSON answer never opens the browser fallback', async () => {
    const fragment = `<table class="advisory-table"><thead><tr><th>City</th><th>Barangay</th><th>Specific Area</th><th>From</th><th>To</th><th>Time</th><th>Reason</th></tr></thead><tbody>
<tr><td>Quezon City</td><td>Brgy. A</td><td>at Place A</td><td>October 15, 2026</td><td>October 16, 2026</td><td>11:00 PM to 6:00 AM</td><td>Repair X</td></tr>
</tbody></table>`;

    globalThis.fetch = mockMayniladFetch(fragment);
    const browserFactory = vi.fn();
    const result = await fetchMayniladOutages({ browserFactory });

    expect(browserFactory).not.toHaveBeenCalled();
    expect(result.freshness).toBe('fresh');
    expect(result.sourceErrors).toEqual([]);
    expect(result.outages).toHaveLength(1);
  });
});

// ---------- Cloudflare WAF fallback (dual transport) ----------

const CF_CHALLENGE_HTML =
  '<!DOCTYPE html><html lang="en-US"><head><title>Just a moment...</title>' +
  '<meta http-equiv="X-Cf-Mitigated" content="challenge"></head>' +
  '<body><div id="challenge-platform">cf-mitigated</div></body></html>';

function wafResponse(status = 403): Response {
  return new Response(CF_CHALLENGE_HTML, {
    status,
    headers: { 'content-type': 'text/html; charset=UTF-8' },
  });
}

const TABLE_HEADER =
  '<thead><tr><th>City</th><th>Barangay</th><th>Specific Area</th><th>From</th>' +
  '<th>To</th><th>Time</th><th>Reason</th></tr></thead>';

function tableRow(barangay: string, reason: string): string {
  return (
    `<tr><td>Quezon City</td><td>Brgy. ${barangay}</td><td>at ${barangay}</td>` +
    '<td>October 15, 2026</td><td>October 16, 2026</td>' +
    `<td>11:00 PM to 6:00 AM</td><td>${reason}</td></tr>`
  );
}

const EMERGENCY_PAGE_ONE =
  '<div id="emergency_sched" class="table-container" data-page="1" data-max="3" data-next="111">' +
  `<table class="advisory-table">${TABLE_HEADER}<tbody>${tableRow('One', 'Repair One')}</tbody></table></div>`;

/**
 * A fake browser session. No real Chromium is launched: the session answers from memory, exactly
 * like the page-context fetch does, so the unit test stays offline and deterministic.
 */
function fakeBrowserSession() {
  const calls: string[] = [];
  const close = vi.fn(async () => {});
  return {
    calls,
    close,
    session: {
      fetchJsonText: async (url: string): Promise<string> => {
        calls.push(url);
        if (url.endsWith('/emergency')) return JSON.stringify(EMERGENCY_PAGE_ONE);
        if (url.includes('/emergency?id=111')) {
          return JSON.stringify({ next: 222, html: tableRow('Two', 'Repair Two') });
        }
        if (url.includes('/emergency?id=222')) {
          return JSON.stringify({ next: '', html: tableRow('Three', 'Repair Three') });
        }
        if (url.endsWith('/scheduled')) {
          return JSON.stringify(
            `<table class="advisory-table">${TABLE_HEADER}<tbody>${tableRow('Four', 'Repair Four')}</tbody></table>`,
          );
        }
        return rotationalRaw;
      },
      close,
    },
  };
}

describe('fetchMayniladOutages Cloudflare fallback', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('403 challenge opens ONE browser session and every request goes through it', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(wafResponse(403)));
    globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch;

    const fake = fakeBrowserSession();
    const browserFactory = vi.fn(async () => fake.session);

    const result = await fetchMayniladOutages({ browserFactory });

    // Cloudflare is solved at most once per run.
    expect(browserFactory).toHaveBeenCalledTimes(1);
    // The blocked plain fetch was tried once; the rest of the run used the session.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fake.calls.filter((u) => u.includes('/emergency'))).toEqual([
      expect.stringContaining('/emergency'),
      expect.stringContaining('/emergency?id=111'),
      expect.stringContaining('/emergency?id=222'),
    ]);
    expect(fake.calls.some((u) => u.endsWith('/scheduled'))).toBe(true);
    expect(fake.calls.some((u) => u.endsWith('/rotational'))).toBe(true);
    expect(fake.close).toHaveBeenCalledTimes(1);

    expect(result.sourceErrors).toEqual([]);
    expect(result.freshness).toBe('fresh');
    expect(result.outages.map((o) => o.reason).sort()).toEqual([
      'Repair Four',
      'Repair One',
      'Repair Three',
      'Repair Two',
    ]);
    expect(result.outages.every((o) => OutageSchema.safeParse(o).success)).toBe(true);
    expect(result.endpoints.map((e) => e.stoppedReason)).toEqual([
      'data-max-reached',
      'data-max-reached',
      'data-max-reached',
    ]);
    expect(result.truncated).toBe(false);
  }, 20_000);

  test('503 also triggers the browser fallback', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(wafResponse(503)));
    globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch;
    const fake = fakeBrowserSession();
    const browserFactory = vi.fn(async () => fake.session);

    const result = await fetchMayniladOutages({ browserFactory });

    expect(browserFactory).toHaveBeenCalledTimes(1);
    expect(result.freshness).toBe('fresh');
    expect(fake.close).toHaveBeenCalledTimes(1);
  }, 20_000);

  test('an HTML challenge served with 200 also triggers the fallback', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(CF_CHALLENGE_HTML, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=UTF-8' },
        }),
      ),
    );
    globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch;
    const fake = fakeBrowserSession();
    const browserFactory = vi.fn(async () => fake.session);

    const result = await fetchMayniladOutages({ browserFactory });

    expect(browserFactory).toHaveBeenCalledTimes(1);
    expect(result.freshness).toBe('fresh');
  }, 20_000);

  test('403 plus a failing browser factory degrades to unavailable with sanitized errors', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(wafResponse(403)));
    globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch;
    const browserFactory = vi.fn(async () => {
      throw new Error('chromium launch failed <html>\u0000secret</html>'.repeat(20));
    });

    const result = await fetchMayniladOutages({ browserFactory });

    expect(result.outages).toEqual([]);
    expect(result.freshness).toBe('unavailable');
    expect(result.sourceErrors.length).toBe(3);
    // The factory is not retried for every endpoint after it failed once.
    expect(browserFactory).toHaveBeenCalledTimes(1);
    for (const message of result.sourceErrors) {
      expect(message.length).toBeLessThan(300);
      expect(message).not.toContain('<');
      expect(message).not.toContain('\u0000');
    }
    expect(result.endpoints.every((e) => e.stoppedReason === 'fetch-error')).toBe(true);
  }, 20_000);

  test('browserFactory: null keeps the scraper fetch-only', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(wafResponse(403)));
    globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages({ browserFactory: null });

    expect(result.freshness).toBe('unavailable');
    expect(result.sourceErrors.length).toBe(3);
    expect(result.outages).toEqual([]);
  });
});

// ---------- the live 0-outage empty state ----------

// Verbatim from the live endpoints (2026-12-09): when Maynilad has no interruption to publish it
// still answers with a full table, and the only row is one cell spanning all seven columns.
const EMERGENCY_EMPTY = `<div id="emergency_sched" class="table-container" data-page="1" data-max="0" data-next="0"><table class="advisory-table"><thead><th>City</th><th width='20%'>Barangay</th><th width='30%'>Specific Area</th><th>From</th><th>To</th><th>Time</th><th>Reason</th></thead><tr><td colspan='7' align='center'>None</td></tr></table></div>`;

const SCHEDULED_EMPTY = `<div id="scheduled_sched" class="table-container outage-table" data-page="1" data-max="0" data-next="0">  <div class="ot-card">    <div class="ot-scroll">      <table class="advisory-table ot ot-js-filter" role="table" aria-label="Service Interruption Schedule">        <thead>          <tr class="ot-bar">            <th>City</th>            <th width="20%">Barangay</th>            <th width="30%">Specific Area</th>            <th>From</th>            <th>To</th>            <th>Time</th>            <th>Reason</th>          </tr>        </thead>        <tbody><tr><td colspan="7" style="text-align:center;">No scheduled interruptions found.</td></tr>        </tbody>      </table>    </div>  </div></div>`;

/**
 * Known bug, followed up separately: a ParseError leaves `parse-html-table.ts`'s module-level /g
 * row regex mid-scan, so the next parse can start partway into its input. That file is out of this
 * pass's scope, so each test that expects an error re-parses a good table to put the regex back
 * at offset 0. Without this, the tests pass or fail by their order in the file.
 */
function resyncParser(): void {
  parseHtmlTable(JSON.parse(rotationalRaw) as string);
}

/**
 * Serves the given fragments. The rotational route keeps its saved empty fixture unless a third
 * fragment is passed, because that table has six columns, not seven.
 */
function mockEndpoints(emergency: string, scheduled: string, rotational?: string) {
  return vi.fn((input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    const body = url.endsWith('/scheduled')
      ? JSON.stringify(scheduled)
      : url.endsWith('/emergency')
        ? JSON.stringify(emergency)
        : rotational === undefined
          ? rotationalRaw
          : JSON.stringify(rotational);
    return Promise.resolve(
      new Response(body, {
        status: 200,
        headers: { 'content-type': 'application/json; charset=UTF-8' },
      }),
    );
  });
}

describe('fetchMayniladOutages (empty state)', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('the emergency colspan=7 "None" row is a clean 0-outage read', async () => {
    globalThis.fetch = mockEndpoints(EMERGENCY_EMPTY, EMERGENCY_EMPTY) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(result.sourceErrors).toEqual([]);
    expect(result.outages).toEqual([]);
    expect(result.freshness).toBe('fresh');
    expect(result.endpoints.map((e) => e.rowsCollected)).toEqual([0, 0, 0]);
  }, 20_000);

  test('the scheduled colspan=7 "No scheduled interruptions found." row is a clean read', async () => {
    globalThis.fetch = mockEndpoints(SCHEDULED_EMPTY, SCHEDULED_EMPTY) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(result.sourceErrors).toEqual([]);
    expect(result.outages).toEqual([]);
    expect(result.freshness).toBe('fresh');
  }, 20_000);

  test('a one-cell row with no colspan is still a schema error', async () => {
    const malformed = `<div id="emergency_sched" class="table-container" data-page="1" data-max="0" data-next="0"><table class="advisory-table"><thead><th>City</th><th width='20%'>Barangay</th><th width='30%'>Specific Area</th><th>From</th><th>To</th><th>Time</th><th>Reason</th></thead><tr><td>Unexpected schema change</td></tr></table></div>`;
    globalThis.fetch = mockEndpoints(malformed, malformed) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(result.outages).toEqual([]);
    expect(result.freshness).toBe('unavailable');
    expect(result.sourceErrors.length).toBeGreaterThan(0);
    expect(result.sourceErrors[0]).toContain('expected 7');
    resyncParser();
  }, 20_000);

  test('a colspan=7 row with unexpected text is still a schema error', async () => {
    const drifted = `<div id="emergency_sched" class="table-container" data-page="1" data-max="0" data-next="0"><table class="advisory-table"><thead><th>City</th><th width='20%'>Barangay</th><th width='30%'>Specific Area</th><th>From</th><th>To</th><th>Time</th><th>Reason</th></thead><tr><td colspan='7' align='center'>Unexpected schema change</td></tr></table></div>`;
    globalThis.fetch = mockEndpoints(drifted, drifted) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(result.freshness).toBe('unavailable');
    expect(result.sourceErrors[0]).toContain('expected 7');
    resyncParser();
  }, 20_000);

  // Live on 2026-12-10: the rotational table has six columns, so its empty-state cell spans six.
  const ROTATIONAL_EMPTY = `<div id="rotational_sched" class="table-container" data-page="1" data-max="0" data-next="0"><table class="advisory-table"><thead><th>City</th><th width='20%'>Barangay</th><th width='30%'>Specific Area</th><th>From</th><th>Time</th><th>Reason</th></thead><tr><td colspan='6' align='center'>None</td></tr></table></div>`;

  test('the rotational colspan=6 "None" row is a clean 0-outage read', async () => {
    globalThis.fetch = mockEndpoints(EMERGENCY_EMPTY, SCHEDULED_EMPTY, ROTATIONAL_EMPTY) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(result.sourceErrors).toEqual([]);
    expect(result.outages).toEqual([]);
    expect(result.freshness).toBe('fresh');
    expect(result.endpoints.map((e) => e.rowsCollected)).toEqual([0, 0, 0]);
  }, 20_000);

  test('a colspan=6 row on the seven-column emergency table is still a schema error', async () => {
    const sixOnSeven = EMERGENCY_EMPTY.replace("colspan='7'", "colspan='6'");
    globalThis.fetch = mockEndpoints(sixOnSeven, SCHEDULED_EMPTY, ROTATIONAL_EMPTY) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(result.freshness).toBe('unavailable');
    expect(result.sourceErrors.length).toBe(1);
    expect(result.sourceErrors[0]).toContain('emergency');
    expect(result.sourceErrors[0]).toContain('expected 7');
    resyncParser();
  }, 20_000);

  test('a one-cell rotational row with no colspan >= 6 is still a schema error', async () => {
    const malformed = ROTATIONAL_EMPTY.replace("<td colspan='6' align='center'>None</td>", '<td>None</td>');
    globalThis.fetch = mockEndpoints(EMERGENCY_EMPTY, SCHEDULED_EMPTY, malformed) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(result.sourceErrors.length).toBe(1);
    expect(result.sourceErrors[0]).toContain('expected 6');
    resyncParser();
  }, 20_000);
});
