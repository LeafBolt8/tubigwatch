// Dependency-free tokenizer for the Maynilad advisory table fragment shape.
//
// The Maynilad WP REST endpoints /wp-json/interruptions/{emergency,scheduled,rotational}
// return a JSON object whose value is a STRING containing an HTML <table> fragment, e.g.
//   "<div id=\"emergency_sched\" ...><table class=\"advisory-table\"><thead>...<tr>...</tr>...</table></div>"
//
// This is NOT a JSON array of objects and NOT a full HTML document. The shape is narrow and
// stable (verbatim column headers observed on 2026-10-16, confirmed across emergency + scheduled +
// rotational + the route index). Given that, a small regex/tokenizer is acceptable here; we do NOT
// pull in cheerio/jsdom (and the task says not to).
//
// Assumptions we assert (and would STOP on if violated by a future fixture):
//  - The fragment contains exactly one <table class="advisory-table">.
//  - Headers are in <thead><th>...</th>...</thead>.
//  - Rows are in <tbody> or directly under <table> as <tr><td>...</td>...</tr>.
//  - Cells are plain <td>...</td> with no nested <table>/<td>.
//  - HTML entities are the common ones (&amp; &lt; &gt; &quot; &#39; &#039; &#8217; &#8220; &#8221;).
//    We decode the common set; anything exotic is left as-is (better than failing the whole fetch).
//
// Reject malformed input with a typed ParseError — never return partial rows.

export class ParseError extends Error {
  constructor(message: string, public readonly raw: string) {
    super(message);
    this.name = 'ParseError';
  }
}

/** Hard cap so a hostile upstream fragment cannot make the regexes walk unbounded input. */
export const MAX_HTML_BYTES = 512 * 1024;

function assertHtmlSize(input: string): void {
  if (new TextEncoder().encode(input).byteLength > MAX_HTML_BYTES) {
    throw new ParseError(`HTML fragment exceeds ${MAX_HTML_BYTES} bytes`, '');
  }
}

const ENTITY_RE = /&(?:amp|lt|gt|quot|#39|#039|#8216|#8217|#8220|#8221);/g;
const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#039;': "'",
  '&#8216;': "'",
  '&#8217;': "'",
  '&#8220;': '"',
  '&ldquo;': '"',
  '&#8221;': '"',
  '&rdquo;': '"',
};

export type ParsedTable = { headers: string[]; rows: string[][] };

function decodeEntities(s: string): string {
  return s.replace(ENTITY_RE, (m) => ENTITY_MAP[m] ?? m);
}

/** Return true when the fragment contains no <tr> after the header. */
export function isEmptyFragment(fragment: string): boolean {
  return !/<tr[\s>]/i.test(fragment);
}

// \b after the tag name: without it "<th[^>]*>" also matches "<thead>", swallowing the
// first header cell's opening tag into the capture.
const TH_RE = /<th\b[^>]*>([\s\S]*?)<\/th>/gi;
const TD_RE = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
const TR_RE = /<tr\b[\s>][\s\S]*?<\/tr>/gi;
const TABLE_OPEN_RE = /<table[^>]*class\s*=\s*["']?\s*(?:advisory-table|maynilad-table)/si;

export function parseHtmlTable(fragment: string): ParsedTable {
  assertHtmlSize(fragment);
  const trimmed = fragment.trim();
  if (!trimmed) throw new ParseError('empty fragment', fragment);

  if (!TABLE_OPEN_RE.test(trimmed)) {
    throw new ParseError('no advisory-table found in fragment', fragment);
  }

  // Headers. TH_RE is module-level and stateful (/g), so reset it before every scan: an earlier
  // throw would otherwise leave lastIndex pointing into a different fragment.
  TH_RE.lastIndex = 0;
  const headers: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = TH_RE.exec(trimmed)) !== null) {
    headers.push(decodeEntities(m[1]!.trim()));
  }
  if (headers.length === 0) {
    throw new ParseError('no <th> headers found in fragment', fragment);
  }

  const rows = collectRows(trimmed, headers, fragment);

  // Zero rows with a valid header is a real empty state (rotational returns exactly this), not an
  // error — the caller distinguishes "nothing published" from "fetch failed" via isEmptyFragment().
  return { headers, rows };
}

/**
 * Rows-only variant for pagination continuations.
 *
 * When Maynilad is asked for a cursor (`?id=<data-next>`) it answers with `{ next, html }` where
 * `html` is the bare `<tr>` list — no `<table>` wrapper and no `<thead>`. The column set is the
 * one page 1 already established, so the caller passes those headers in and cell counts are
 * checked against them the same way parseHtmlTable() does.
 */
export function parseHtmlRows(html: string, headers: string[]): string[][] {
  assertHtmlSize(html);
  if (!html.trim()) throw new ParseError('empty row fragment', html);
  return collectRows(html, headers, html);
}

/**
 * Shared row walk: each <tr> holds one or more <td>, entities decoded, cells trimmed.
 *
 * TR_RE and TD_RE are module-level and stateful (/g). A throw below leaves their lastIndex
 * mid-scan, which made the next parse start partway into its own input and return fewer rows.
 * Both are reset here so every call scans from offset 0.
 */
function collectRows(source: string, headers: string[], raw: string): string[][] {
  TR_RE.lastIndex = 0;
  TD_RE.lastIndex = 0;
  const rows: string[][] = [];
  let rowIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TR_RE.exec(source)) !== null) {
    rowIndex++;
    const tr = m[0];
    const cells: string[] = [];
    let cell: RegExpExecArray | null;
    while ((cell = TD_RE.exec(tr)) !== null) {
      cells.push(decodeEntities(cell[1]!.trim()));
    }
    if (cells.length === 0) continue; // skip header-only or empty rows
    if (cells.length !== headers.length) {
      throw new ParseError(
        `row ${rowIndex} has ${cells.length} cells, expected ${headers.length}`,
        raw,
      );
    }
    rows.push(cells);
  }
  return rows;
}
