import type { Outage } from '@/lib/schemas/outage';
import { slugify } from '@/lib/utils/slugify';

const CRLF = '\r\n';
const MAX_SUMMARY_SLUG_LENGTH = 80;

export type OutageIcs = {
  filename: string;
  ics: string;
};

function parseDate(value: Date | string | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function foldLine(line: string): string {
  if (line.length <= 75) return line;
  const pieces: string[] = [];
  let rest = line;
  while (rest.length > 75) {
    pieces.push(rest.slice(0, 75));
    rest = rest.slice(75);
  }
  pieces.push(rest);
  return pieces.join(`${CRLF} `);
}

function sanitizeUid(id: string): string {
  const cleaned = id.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || 'outage';
}

function safeFilename(id: string): string {
  const rawSlug = slugify(id) || 'outage';
  const trimmed = rawSlug.slice(0, MAX_SUMMARY_SLUG_LENGTH).replace(/-+$/g, '');
  return `tubigwatch-${trimmed || 'outage'}.ics`;
}

/**
 * Builds a self-contained RFC 5545 calendar reminder for one advisory.
 *
 * Returns null when the advisory has no usable start/end window, so the card only offers the
 * Remind action when the downloaded file will be a valid event.
 */
export function buildOutageIcs(
  outage: Outage,
  options: { now?: Date | string } = {},
): OutageIcs | null {
  const start = parseDate(outage.startsAt);
  const end = parseDate(outage.endsAt ?? outage.estimatedRestoration);
  if (!start || !end || end.getTime() <= start.getTime()) return null;

  const now = parseDate(options.now) ?? new Date();
  const location = Array.from(
    new Set(
      outage.affectedAreas.flatMap((area) =>
        area.barangays.map((barangay) => barangay.city).filter((city): city is string => Boolean(city)),
      ),
    ),
  ).join(', ');

  const reason = escapeText(outage.reason);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TubigWatch//Water Outage Reminder//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${sanitizeUid(outage.id)}@tubigwatch`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${utcStamp(start)}`,
    `DTEND:${utcStamp(end)}`,
    `SUMMARY:Water outage: ${reason}`,
    `DESCRIPTION:${reason}`,
    ...(location ? [`LOCATION:${escapeText(location)}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Water outage starts in 1 hour',
    'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return {
    filename: safeFilename(outage.id),
    ics: `${lines.map(foldLine).join(CRLF)}${CRLF}`,
  };
}
