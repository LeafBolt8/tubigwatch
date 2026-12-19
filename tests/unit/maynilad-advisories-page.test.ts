import { describe, expect, test, vi, afterEach, beforeEach } from 'vitest';

import {
  ADVISORY_PAGE_URL,
  fetchMayniladOutages,
  parseServiceAdvisoriesHtml,
} from '@/lib/ingestion/maynilad';
import { parseHtmlTable, ParseError, MAX_HTML_BYTES } from '@/lib/ingestion/parse-html-table';
import { OutageSchema } from '@/lib/schemas/outage';

const ADVISORY_HEADER =
  '<thead><tr><th>City</th><th>Barangay</th><th>Specific Area</th><th>From</th><th>To</th>' +
  '<th>Time</th><th>Reason</th></tr></thead>';

const MANILA_ROW =
  '<tr style=""><td>Manila</td><td>Brgys. 48 to 55, 147</td><td>at Yuseco corner Dagupan, Manila</td>' +
  '<td>12/19/2026</td><td>12/20/2026</td><td>10:00 PM to 6:00 AM</td><td>Network Maintenance Activity</td></tr>';

// Hidden until "Load More" in the live DOM (style="display: none;").
const IMUS_HIDDEN_ROW =
  '<tr style="display: none;"><td>Imus City</td><td>Brgys. Anabu II-B to Anabu II-D</td>' +
  '<td>at Patindig Araw Pumping Station</td><td>12/1/2026</td><td>12/31/2026</td>' +
  '<td>11:59 PM to 11:00 AM</td><td>Network and Facility Limitations</td></tr>';

// From has the live source typo "12/18/202" (three-digit year).
const MUNTINLUPA_ROW =
  '<tr style=""><td>Muntinlupa City</td><td>Brgy. Tunasan</td>' +
  '<td>at National Road, Tunasan, Muntinlupa City</td><td>12/18/202</td><td>12/19/2026</td>' +
  '<td>10:00 PM to 6:00 AM</td><td>Network Repair Activity</td></tr>';

const VALENZUELA_ONGOING_ROW =
  '<tr style=""><td>Valenzuela City</td><td>Brgys. Malinta and Rincon</td>' +
  '<td>at J. Serrano, Rincon, Valenzuela City</td><td>12/18/2026</td><td>12/18/2026</td>' +
  '<td>Ongoing to 10:00 PM</td><td>Leak Repair Activity</td></tr>';

const SEPTIC_ROWS =
  '<tr style=""><td style="width:50%;overflow-wrap:anywhere;">CALOOCAN</td>' +
  '<td style="width:50%;overflow-wrap:anywhere;">Brgy. 1, 4 to 18</td></tr>' +
  '<tr style=""><td style="width:50%;overflow-wrap:anywhere;">LAS PIÑAS</td>' +
  '<td style="width:50%;overflow-wrap:anywhere;">Talon I, Talon III</td></tr>';

const SEPTIC_TABLE_HEADER =
  '<thead><tr><th style="width:50%;">City / Municipality</th>' +
  '<th style="width:50%;">Barangay</th></tr></thead>';

function advisoryPage(opts: { scheduled?: string; emergency?: string } = {}): string {
  const scheduled = opts.scheduled ?? MANILA_ROW + IMUS_HIDDEN_ROW;
  const emergency = opts.emergency ?? MUNTINLUPA_ROW + VALENZUELA_ONGOING_ROW;
  return (
    '<!DOCTYPE html><html lang="en-US"><head><title>Service Advisories - Maynilad</title></head><body>' +
    '<div class="e-n-tabs-heading" role="tablist">' +
    '<button id="e-n-tab-title-981764361" data-tab-title-id="e-n-tab-title-981764361" class="e-n-tab-title" role="tab" aria-controls="e-n-tab-content-981764361" data-tab-index="1"><span class="e-n-tab-title-text"> Scheduled Interruptions </span></button>' +
    '<button id="e-n-tab-title-981764362" data-tab-title-id="e-n-tab-title-981764362" class="e-n-tab-title" role="tab" aria-controls="e-n-tab-content-981764362" data-tab-index="2"><span class="e-n-tab-title-text"> Emergency Interruptions </span></button>' +
    '<button id="e-n-tab-title-981764363" data-tab-title-id="e-n-tab-title-981764363" class="e-n-tab-title" role="tab" aria-controls="e-n-tab-content-981764363" data-tab-index="3"><span class="e-n-tab-title-text"> Septic Tank Cleaning Schedules </span></button>' +
    '</div>' +
    '<div id="e-n-tab-content-981764361" role="tabpanel" aria-labelledby="e-n-tab-title-981764361" data-tab-index="1" class="elementor-element e-con">' +
    '<div class="maynilad-block"><div class="maynilad-wrap" data-maynilad-limit="5"><div class="maynilad-scroll">' +
    `<table class="maynilad-table" id="maynilad-table-sched">${ADVISORY_HEADER}<tbody>${scheduled}</tbody></table>` +
    '</div></div><div class="maynilad-loadmore"><a href="#" data-maynilad-loadmore="">Load More</a></div></div>' +
    '</div>' +
    '<div id="e-n-tab-content-981764362" role="tabpanel" aria-labelledby="e-n-tab-title-981764362" data-tab-index="2" class="elementor-element e-con">' +
    '<div class="maynilad-block"><div class="maynilad-wrap" data-maynilad-limit="5"><div class="maynilad-scroll">' +
    `<table class="maynilad-table" id="maynilad-table-emg">${ADVISORY_HEADER}<tbody>${emergency}</tbody></table>` +
    '</div></div></div>' +
    '</div>' +
    '<div id="e-n-tab-content-981764363" role="tabpanel" aria-labelledby="e-n-tab-title-981764363" data-tab-index="3" class="elementor-element e-con">' +
    '<div class="maynilad-block"><div style="text-align:center;font-weight:700;">September 2026 Septic Tank Cleaning Schedule</div>' +
    '<div class="maynilad-wrap"><div class="maynilad-scroll">' +
    `<table class="maynilad-table" id="maynilad-table-septic">${SEPTIC_TABLE_HEADER}<tbody>${SEPTIC_ROWS}</tbody></table>` +
    '</div></div></div>' +
    '</div>' +
    '</body></html>'
  );
}

function septicOnlyPage(): string {
  return (
    '<!DOCTYPE html><html><head><title>Service Advisories - Maynilad</title></head><body>' +
    '<button id="e-n-tab-title-981764363" class="e-n-tab-title" role="tab" aria-controls="e-n-tab-content-981764363"><span class="e-n-tab-title-text"> Septic Tank Cleaning Schedules </span></button>' +
    '<div id="e-n-tab-content-981764363" role="tabpanel" aria-labelledby="e-n-tab-title-981764363">' +
    '<div class="maynilad-block"><div class="maynilad-wrap"><div class="maynilad-scroll">' +
    `<table class="maynilad-table">${SEPTIC_TABLE_HEADER}<tbody>${SEPTIC_ROWS}</tbody></table>` +
    '</div></div></div></div>' +
    '<table class="site-footer"><tr><td>Footer table that is not an advisory</td></tr></table>' +
    '</body></html>'
  );
}

const LEGACY_HEADER =
  '<thead><tr><th>City</th><th>Barangay</th><th>Specific Area</th><th>From</th><th>To</th>' +
  '<th>Time</th><th>Reason</th></tr></thead>';

const LEGACY_EMERGENCY_FRAGMENT =
  '<div id="emergency_sched" class="table-container" data-page="1" data-max="0" data-next="0">' +
  `<table class="advisory-table">${LEGACY_HEADER}<tbody>` +
  '<tr><td>Quezon City</td><td>Brgy. One</td><td>at One</td><td>October 15, 2026</td>' +
  '<td>October 16, 2026</td><td>11:00 PM to 6:00 AM</td><td>Repair One</td></tr>' +
  '</tbody></table></div>';

const LEGACY_EMPTY_FRAGMENT =
  '<div id="scheduled_sched" class="table-container" data-page="1" data-max="0" data-next="0">' +
  `<table class="advisory-table">${LEGACY_HEADER}<thead><th>City</th></thead>` +
  '<tr><td colspan="7" align="center">None</td></tr></table></div>';

function htmlResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'content-type': 'text/html; charset=UTF-8' } });
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=UTF-8' },
  });
}

describe('parseServiceAdvisoriesHtml', () => {
  test('parses scheduled and emergency tables, includes hidden-by-JS rows, and ignores septic rows', () => {
    const parsed = parseServiceAdvisoriesHtml(advisoryPage());

    expect(parsed.recognizedTables).toBe(2);
    expect(parsed.ignoredSepticTables).toBe(1);
    expect(parsed.errors).toEqual([]);

    const scheduled = parsed.rows.filter((entry) => entry.kind === 'scheduled');
    const emergency = parsed.rows.filter((entry) => entry.kind === 'emergency');
    expect(scheduled.map((entry) => entry.row.city)).toEqual(['Manila', 'Imus City']);
    expect(emergency.map((entry) => entry.row.city)).toEqual(['Muntinlupa City', 'Valenzuela City']);
    expect(parsed.rows.some((entry) => entry.row.city === 'CALOOCAN' || entry.row.city === 'LAS PIÑAS')).toBe(
      false,
    );
  });

  test('converts M/D/YYYY and MM/DD/YYYY dates and time ranges into valid Manila ISO timestamps', () => {
    const parsed = parseServiceAdvisoriesHtml(advisoryPage());
    const find = (city: string) => parsed.rows.find((entry) => entry.row.city === city)?.row;

    const manila = find('Manila');
    expect(manila?.startsAt?.toISOString()).toBe('2026-12-19T14:00:00.000Z');
    expect(manila?.endsAt?.toISOString()).toBe('2026-12-19T22:00:00.000Z');

    const imus = find('Imus City');
    expect(imus?.startsAt?.toISOString()).toBe('2026-12-01T15:59:00.000Z');
    expect(imus?.endsAt?.toISOString()).toBe('2026-12-31T03:00:00.000Z');

    const muntinlupa = find('Muntinlupa City');
    expect(muntinlupa?.startsAt?.toISOString()).toBe('2026-12-18T14:00:00.000Z');
    expect(muntinlupa?.endsAt?.toISOString()).toBe('2026-12-18T22:00:00.000Z');

    const valenzuela = find('Valenzuela City');
    expect(valenzuela?.startsAt?.toISOString()).toBe('2026-12-17T16:00:00.000Z');
    expect(valenzuela?.endsAt?.toISOString()).toBe('2026-12-18T14:00:00.000Z');

    for (const entry of parsed.rows) {
      expect(entry.row.startsAt).toBeInstanceOf(Date);
      expect(Number.isNaN(entry.row.startsAt!.getTime())).toBe(false);
      expect(Number.isNaN(entry.row.endsAt!.getTime())).toBe(false);
    }
  });

  test('extracts individual tables from a shell page larger than the 512 KB table cap', () => {
    const bigShell = advisoryPage().replace('<body>', `<body><div>${'x'.repeat(MAX_HTML_BYTES + 64)}</div>`);

    const parsed = parseServiceAdvisoriesHtml(bigShell);

    expect(parsed.recognizedTables).toBe(2);
    expect(parsed.rows).toHaveLength(4);
  });

  test('parseHtmlTable still rejects a single table fragment larger than the 512 KB cap', () => {
    const oversized =
      `<table class="maynilad-table">${ADVISORY_HEADER}<tbody><tr><td>${'a'.repeat(MAX_HTML_BYTES + 64)}` +
      '</td></tr></tbody></table>';

    expect(() => parseHtmlTable(oversized)).toThrow(ParseError);
  });
});

describe('fetchMayniladOutages (Service Advisories primary source)', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('uses the Service Advisories page as the primary source and points source.url at it', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      if (url === ADVISORY_PAGE_URL) return Promise.resolve(htmlResponse(advisoryPage()));
      throw new Error(`unexpected legacy request: ${url}`);
    });
    globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch;
    const browserFactory = vi.fn();

    const result = await fetchMayniladOutages({ browserFactory });

    expect(browserFactory).not.toHaveBeenCalled();
    expect(result.freshness).toBe('fresh');
    expect(result.sourceErrors).toEqual([]);
    expect(result.outages).toHaveLength(4);
    expect(result.outages.filter((o) => o.status === 'active')).toHaveLength(2);
    expect(result.outages.filter((o) => o.status === 'scheduled')).toHaveLength(2);
    for (const outage of result.outages) {
      expect(outage.source.url).toBe(ADVISORY_PAGE_URL);
      expect(OutageSchema.safeParse(outage).success).toBe(true);
      expect(outage.reason).not.toBe('');
    }
    const cities = result.outages.flatMap((o) => o.affectedAreas.flatMap((a) => a.barangays.map((b) => b.city)));
    expect(cities).not.toContain('CALOOCAN');
    expect(cities).not.toContain('LAS PIÑAS');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('deduplicates identical city/barangay/schedule rows into one outage', async () => {
    const duplicateRow =
      '<tr style=""><td>Quezon City</td><td>Brgy. Pasong Putik</td><td>at Maligaya Inline Booster</td>' +
      '<td>12/19/2026</td><td>12/20/2026</td><td>10:00 PM to 6:00 AM</td><td>Facility Maintenance Activity</td></tr>';
    const html = advisoryPage({ scheduled: duplicateRow + duplicateRow, emergency: '' });
    globalThis.fetch = vi.fn(() => Promise.resolve(htmlResponse(html))) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(result.outages).toHaveLength(1);
    expect(result.outages[0]?.affectedAreas).toHaveLength(1);
    expect(result.outages[0]?.affectedAreas[0]?.barangays[0]?.city).toBe('Quezon City');
  });

  test('falls back to legacy endpoints when the Service Advisories page returns HTTP 500', async () => {
    globalThis.fetch = vi.fn((input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      if (url === ADVISORY_PAGE_URL) return Promise.resolve(htmlResponse('Server error', 500));
      if (url.endsWith('/emergency')) return Promise.resolve(jsonResponse(LEGACY_EMERGENCY_FRAGMENT));
      return Promise.resolve(jsonResponse(LEGACY_EMPTY_FRAGMENT));
    }) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(result.freshness).toBe('fresh');
    expect(result.sourceErrors).toEqual([]);
    expect(result.outages).toHaveLength(1);
    expect(result.outages[0]?.reason).toBe('Repair One');
    expect(result.outages[0]?.source.url).toContain('/wp-json/interruptions/emergency');
  });

  test('falls back to legacy endpoints when the page has no recognizable interruption tables', async () => {
    const requested: string[] = [];
    globalThis.fetch = vi.fn((input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      requested.push(url);
      if (url === ADVISORY_PAGE_URL) return Promise.resolve(htmlResponse(septicOnlyPage()));
      if (url.endsWith('/emergency')) return Promise.resolve(jsonResponse(LEGACY_EMERGENCY_FRAGMENT));
      return Promise.resolve(jsonResponse(LEGACY_EMPTY_FRAGMENT));
    }) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(requested[0]).toBe(ADVISORY_PAGE_URL);
    expect(requested.some((url) => url.endsWith('/emergency'))).toBe(true);
    expect(result.freshness).toBe('fresh');
    expect(result.outages).toHaveLength(1);
    expect(result.outages[0]?.source.url).toContain('/wp-json/interruptions/emergency');
    expect(result.outages.some((o) => o.reason.includes('CALOOCAN'))).toBe(false);
  });

  test('both sources failing reports unavailable source health, never a silent zero-outage read', async () => {
    globalThis.fetch = vi.fn((input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      if (url === ADVISORY_PAGE_URL) return Promise.resolve(htmlResponse('Server error', 500));
      return Promise.resolve(jsonResponse({ code: 'down' }, 500));
    }) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(result.freshness).toBe('unavailable');
    expect(result.outages).toEqual([]);
    expect(result.sourceErrors.length).toBeGreaterThan(0);
    expect(result.sourceErrors.length).toBe(3);
  });

  test('rejects a Service Advisories page larger than 2 MB before parsing its tables', async () => {
    const hugePage = advisoryPage() + `<div>${'a'.repeat(2 * 1024 * 1024 + 100)}</div>`;
    const requested: string[] = [];
    globalThis.fetch = vi.fn((input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      requested.push(url);
      if (url === ADVISORY_PAGE_URL) return Promise.resolve(htmlResponse(hugePage));
      return Promise.resolve(jsonResponse(LEGACY_EMPTY_FRAGMENT));
    }) as unknown as typeof globalThis.fetch;

    const result = await fetchMayniladOutages();

    expect(requested[0]).toBe(ADVISORY_PAGE_URL);
    expect(result.outages).toEqual([]);
    expect(result.sourceErrors).toEqual([]);
    expect(result.freshness).toBe('fresh');
  });
});
