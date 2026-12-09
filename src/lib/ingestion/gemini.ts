import { GoogleGenAI } from '@google/genai';
import { createHash } from 'node:crypto';

import { OutageSchema, type Outage } from '@/lib/schemas/outage';
import { MAX_SOURCE_ERROR_LENGTH, sanitizeSourceError } from '@/lib/schemas/source-health';
import { deriveProvince } from '@/lib/utils/province';
import {
  GeminiOutagesJsonSchema,
  GeminiRawOutageSchema,
  validateGeminiRawPayload,
  hydrateGeminiOutages,
  type GeminiRawOutage,
} from './gemini-schema';

let genaiClient: GoogleGenAI | null = null;

/** Created on first use, so importing this module never needs an API key. */
function getGenaiClient(): GoogleGenAI {
  genaiClient ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return genaiClient;
}

const GEMINI_MODEL = 'gemini-3.8-flash';

export type GeminiExtractResult = {
  outages: Outage[];
  error: string | null;
};

export async function extractOutagesFromUrl(
  url: string,
  concessionaire: 'maynilad' | 'manila-water' = 'maynilad',
): Promise<GeminiExtractResult> {
  const operator = concessionaire === 'manila-water' ? 'Manila Water' : 'Maynilad';

  const prompt = `Extract all water service interruptions from this page into the provided JSON schema. If no outages are present, return an empty array. The URL is: ${url}

IMPORTANT: This page belongs to ${operator}. Set the \`concessionaire\` field to "${concessionaire}" on every outage you extract.

IMPORTANT: The \`affectedAreas\` field must be an array. Each barangay must be a separate object in the \`barangays\` array. If the website says 'Brgys. 36, 162 and 164', split them into 3 separate barangay objects (e.g., name: '36', name: '162', name: '164'). If it says 'Brgys. 198 to 220', expand the range into individual barangay objects (e.g., '198', '199', '200'). Do not leave a comma-separated list inside a single object.

IMPORTANT: You must extract data from BOTH the 'Emergency Water Service Interruption Schedule' AND the 'Scheduled Water Service Interruptions' tables. Do not skip the Scheduled table. Ensure you capture every row from both tables.

IMPORTANT: Do not combine different cities into a single outage. Each distinct row in the table must be its own outage object. If two rows share the same reason and date/time window but are in different cities, keep them as separate outages.`;

  const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await getGenaiClient().models.generateContent({
        model: GEMINI_MODEL,
        contents: [prompt],
        config: {
          tools: [{ urlContext: {} }],
          responseMimeType: 'application/json',
          responseSchema: GeminiOutagesJsonSchema,
        },
      });

      const raw = response.text ?? '';
      const parsed = validateGeminiRawPayload(JSON.parse(raw));

      if (!parsed.success) {
        return { outages: [], error: `gemini parse failed: ${parsed.error.message}` };
      }

      const fetchedAt = new Date();
      const hydrated = hydrateGeminiOutages(parsed.data, url, fetchedAt);

      return {
        outages: hydrated.filter((o): o is Outage => o !== null),
        error: hydrated.some((o) => o === null)
          ? `gemini hydration skipped ${hydrated.filter((o) => o === null).length} row(s)`
          : null,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[Gemini Extraction Failed] ${url}:`, message);

      if (
        attempt < 3 &&
        (message.includes('503') || message.includes('UNAVAILABLE'))
      ) {
        await delay(2000);
        continue;
      }

      return { outages: [], error: message };
    }
  }

  return { outages: [], error: 'gemini: exhausted retries after 503/UNAVAILABLE' };
}

// ---------- search-grounded Maynilad fallback ----------
//
// The scheduled scraper calls this only after Maynilad's own endpoints answer nothing. Google
// Search grounding is used as a last resort, and every row it returns is treated as untrusted:
// it is validated per row, forced to `maynilad` / `inferred`, given a deterministic id, and
// dropped when its window has already closed. Nothing here runs on Vercel — no `src/app/**`
// or `src/lib/cache/**` module imports this file.

/** How long one fallback call may take. Named so a caller cannot silently pass a magic number. */
export const GEMINI_FALLBACK_TIMEOUT_MS = 45_000;

/** Matches the model the URL extractor uses: `gemini-2.5-flash` answers 404 for new API keys. */
const GEMINI_FALLBACK_DEFAULT_MODEL = 'gemini-3.8-flash';
/** Hard cap on the model's answer before parsing, so a runaway body cannot be scanned. */
const MAX_RESPONSE_CHARS = 200_000;
/** Cap on per-row notes kept in the result; the rest are summarized in one line. */
const MAX_REPORTED_ISSUES = 10;
/** Where a grounded row points when the model did not name a page. Not an outage source. */
const MAYNI_ADVISORY_URL = 'https://www.mayniladwater.com.ph/service-advisories-2/';

/** One call to the model. Injected in tests so no test ever touches the network. */
export type GeminiFallbackClient = (request: {
  prompt: string;
  model: string;
  signal: AbortSignal;
}) => Promise<{ text: string }>;

export type MayniladGeminiFallbackOptions = {
  /** Defaults to `process.env.GEMINI_API_KEY`. An empty value turns the fallback off. */
  apiKey?: string;
  /** Defaults to `process.env.GEMINI_MODEL`, then to the model the URL extractor uses. */
  model?: string;
  /** Clock seam, so the "is this row still current" check is deterministic in tests. */
  now?: () => Date;
  timeoutMs?: number;
  /** Test seam: replaces the real `@google/genai` call. */
  client?: GeminiFallbackClient;
};

export type MayniladGeminiFallbackResult = {
  /** Validated, current Maynilad rows. Safe to hand to `mergeSnapshot()`. */
  outages: Outage[];
  /** Fatal problems only (no key, provider failure, unparseable answer). Empty on success. */
  sourceErrors: string[];
  /** Per-row rejects. Never fatal, never rendered as a banner error. */
  validationIssues: string[];
  /** True only when at least one usable row came back. */
  usedFallback: boolean;
};

function buildMayniladFallbackPrompt(now: Date): string {
  const today = new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'full',
  }).format(now);

  return `You fill a data gap for TubigWatch, an unofficial Philippine water-service dashboard.

Search the web for current and upcoming Maynilad Water Services water service interruptions: the weekly maintenance schedule and emergency advisories that Maynilad publishes for its West Zone service area in Metro Manila and Cavite.

Rules:
- Today is ${today} (Asia/Manila). Only include an advisory whose service window is still open or starts within the next 7 days.
- Maynilad Water Services only. Never return a Manila Water advisory.
- Use an official Maynilad advisory page as the source, and put that page URL in sourceUrl.
- Write startsAt and endsAt as ISO-8601 with a +08:00 offset.
- Each distinct advisory row is its own outage. Never merge different cities.
- Each barangay is a separate object. Expand ranges and comma lists into single barangays.
- Leave out anything you cannot verify on an official Maynilad page.

Return JSON only, matching the response schema.`;
}

function redactSecret(message: string, secret: string): string {
  const scrubbed = secret.length > 0 ? message.split(secret).join('[redacted]') : message;
  return sanitizeSourceError(scrubbed);
}

/**
 * The SDK wraps provider failures as `{ "error": { "message": ... } }` JSON. Keeping only the
 * message keeps a banner note readable and stops a long payload from filling the stored error.
 */
function describeProviderError(message: string): string {
  const brace = message.indexOf('{');
  if (brace === -1) return message;

  try {
    const parsed: unknown = JSON.parse(message.slice(brace));
    if (parsed === null || typeof parsed !== 'object') return message;
    const errorBody = (parsed as { error?: unknown }).error;
    if (errorBody === null || typeof errorBody !== 'object') return message;
    const providerMessage = (errorBody as { message?: unknown }).message;
    return typeof providerMessage === 'string' ? providerMessage : message;
  } catch {
    return message;
  }
}

function stripCodeFence(text: string): string {
  if (!text.startsWith('```')) return text;
  const firstBreak = text.indexOf('\n');
  if (firstBreak === -1) return text;
  const body = text.slice(firstBreak + 1);
  const end = body.lastIndexOf('```');
  return (end === -1 ? body : body.slice(0, end)).trim();
}

/** Parses the model's answer without a regex, so a fenced block cannot cause backtracking. */
function parsePayload(text: string): unknown {
  const bounded = text.slice(0, MAX_RESPONSE_CHARS).trim();
  return JSON.parse(stripCodeFence(bounded));
}

function makeFallbackId(startsAt: Date, barangayNames: string[]): string {
  const key = ['maynilad', startsAt.toISOString(), ...barangayNames.slice().sort()].join('|');
  return `maynilad-gemini-${createHash('sha1').update(key).digest('hex').slice(0, 16)}`;
}

function buildFallbackOutage(raw: GeminiRawOutage, now: Date): { outage: Outage } | { issue: string } {
  const startsAt = new Date(raw.startsAt);
  if (Number.isNaN(startsAt.getTime())) return { issue: 'start time unreadable' };

  const endsAt = raw.endsAt ? new Date(raw.endsAt) : null;
  if (endsAt && Number.isNaN(endsAt.getTime())) return { issue: 'end time unreadable' };
  if (endsAt && endsAt.getTime() < now.getTime()) return { issue: 'window already closed before this run' };

  const barangays = raw.affectedAreas
    .flatMap((area) => area.barangays)
    .map((barangay) => ({
      name: barangay.name.trim(),
      city: barangay.city.trim(),
      province: deriveProvince(barangay.city),
      ...(barangay.psgcCode ? { psgcCode: barangay.psgcCode } : {}),
    }))
    .filter((barangay) => barangay.name !== '' && barangay.city !== '');

  if (barangays.length === 0) return { issue: 'no usable barangay' };

  const cities = [...new Set(barangays.map((barangay) => barangay.city))];

  const outage: Outage = {
    id: makeFallbackId(
      startsAt,
      barangays.map((barangay) => barangay.name),
    ),
    concessionaire: 'maynilad',
    status: raw.status,
    reason: raw.reason.trim(),
    startsAt,
    ...(endsAt ? { endsAt } : {}),
    affectedAreas: [{ barangays, streets: [], notes: '' }],
    source: { url: raw.sourceUrl ?? MAYNI_ADVISORY_URL, fetchedAt: now, raw: '' },
    // Grounded rows are never presented as official: the dashboard marks them inferred.
    confidence: 'inferred',
    ...(cities.length === 1 ? { city: cities[0]! } : {}),
  };

  const parsed = OutageSchema.safeParse(outage);
  if (!parsed.success) return { issue: 'failed schema validation' };

  return { outage: parsed.data };
}

/** Rejects with a bounded error when the call outlives `timeoutMs`; the abort signal is honoured. */
function withTimeout<T>(promise: Promise<T>, timeoutMs: number, controller: AbortController): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function createDefaultClient(apiKey: string): GeminiFallbackClient {
  return async (request) => {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: request.model,
      contents: [request.prompt],
      config: {
        tools: [{ googleSearch: {} }],
        responseMimeType: 'application/json',
        responseSchema: GeminiOutagesJsonSchema,
      },
    });
    return { text: response.text ?? '' };
  };
}

/**
 * Searches the web for Maynilad advisories and returns only rows that pass every check.
 * Never throws: a missing key, a provider error, or a prose answer becomes a `sourceErrors` entry,
 * so the scraper can keep its existing carry-forward behaviour unchanged.
 */
export async function fetchMayniladGeminiFallback(
  opts: MayniladGeminiFallbackOptions = {},
): Promise<MayniladGeminiFallbackResult> {
  const apiKey = (opts.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
  const now = opts.now ?? (() => new Date());
  const model = opts.model ?? process.env.GEMINI_MODEL ?? GEMINI_FALLBACK_DEFAULT_MODEL;
  const timeoutMs = opts.timeoutMs ?? GEMINI_FALLBACK_TIMEOUT_MS;

  if (apiKey === '') {
    return {
      outages: [],
      sourceErrors: ['Gemini fallback skipped: GEMINI_API_KEY not configured'],
      validationIssues: [],
      usedFallback: false,
    };
  }

  const client = opts.client ?? createDefaultClient(apiKey);
  const requestedAt = now();
  const controller = new AbortController();

  let text: string;
  try {
    const response = await withTimeout(
      client({ prompt: buildMayniladFallbackPrompt(requestedAt), model, signal: controller.signal }),
      timeoutMs,
      controller,
    );
    text = response.text ?? '';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      outages: [],
      sourceErrors: [`Gemini fallback request failed: ${redactSecret(describeProviderError(message), apiKey)}`],
      validationIssues: [],
      usedFallback: false,
    };
  }

  let payload: unknown;
  try {
    payload = parsePayload(text);
  } catch {
    return {
      outages: [],
      sourceErrors: ['Gemini fallback returned invalid JSON'],
      validationIssues: [],
      usedFallback: false,
    };
  }

  const rows =
    payload !== null && typeof payload === 'object' && Array.isArray((payload as { outages?: unknown }).outages)
      ? ((payload as { outages: unknown[] }).outages)
      : null;

  if (!rows) {
    return {
      outages: [],
      sourceErrors: ['Gemini fallback returned invalid JSON: no outages array'],
      validationIssues: [],
      usedFallback: false,
    };
  }

  const outages: Outage[] = [];
  const issues: string[] = [];

  rows.forEach((row, index) => {
    const position = index + 1;
    const parsedRow = GeminiRawOutageSchema.safeParse(row);
    if (!parsedRow.success) {
      issues.push(`row ${position} rejected: shape did not validate`);
      return;
    }
    if (parsedRow.data.concessionaire !== 'maynilad') {
      issues.push(`row ${position} rejected: not a Maynilad advisory`);
      return;
    }

    const built = buildFallbackOutage(parsedRow.data, requestedAt);
    if ('issue' in built) {
      issues.push(`row ${position} rejected: ${built.issue}`);
      return;
    }
    outages.push(built.outage);
  });

  const omitted = issues.length > MAX_REPORTED_ISSUES ? issues.length - MAX_REPORTED_ISSUES : 0;
  const reportedIssues = [
    ...issues.slice(0, MAX_REPORTED_ISSUES),
    ...(omitted > 0 ? [`${omitted} more row(s) rejected`] : []),
  ].map((issue) => sanitizeSourceError(issue).slice(0, MAX_SOURCE_ERROR_LENGTH));

  return {
    outages,
    sourceErrors: [],
    validationIssues: reportedIssues,
    usedFallback: outages.length > 0,
  };
}
