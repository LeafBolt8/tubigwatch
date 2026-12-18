import { describe, expect, it } from 'vitest';

import { buildOutageIcs } from '@/lib/utils/calendar-ics';
import type { Outage } from '@/lib/schemas/outage';

function outage(overrides: Partial<Outage> = {}): Outage {
  return {
    id: 'maynilad-qc-kalusugan-20261220-0900',
    concessionaire: 'maynilad',
    status: 'scheduled',
    reason: 'Valve repair, mainline; leak\nline two',
    startsAt: new Date('2026-12-20T01:00:00Z'),
    endsAt: new Date('2026-12-20T05:00:00Z'),
    affectedAreas: [
      {
        barangays: [{ name: 'Kalusugan', city: 'Quezon City', province: 'Metro Manila' }],
        streets: ['Quirino Highway'],
      },
    ],
    source: {
      url: 'https://www.mayniladwater.com.ph/advisories/qc-kalusugan',
      fetchedAt: new Date('2026-12-18T00:00:00Z'),
    },
    confidence: 'official',
    city: 'Quezon City',
    ...overrides,
  };
}

describe('buildOutageIcs', () => {
  it('builds an RFC 5545 calendar event with a one-hour display alarm', () => {
    const result = buildOutageIcs(outage(), { now: new Date('2026-12-18T00:00:00Z') });

    expect(result).not.toBeNull();
    if (!result) throw new Error('expected a calendar file');

    const { filename, ics } = result;
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('PRODID:-//TubigWatch//Water Outage Reminder//EN');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('UID:');
    expect(ics).toContain('DTSTAMP:20261218T000000Z');
    expect(ics).toContain('DTSTART:20261220T010000Z');
    expect(ics).toContain('DTEND:20261220T050000Z');
    expect(ics).toContain('SUMMARY:Water outage:');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('ACTION:DISPLAY');
    expect(ics).toContain('TRIGGER:-PT1H');
    expect(ics).toContain('END:VALARM');
    expect(ics).toContain('END:VEVENT');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
    expect(filename).toMatch(/^tubigwatch-[a-z0-9-]+\.ics$/);
  });

  it('escapes commas, semicolons and newlines in text properties', () => {
    const result = buildOutageIcs(outage(), { now: new Date('2026-12-18T00:00:00Z') });
    if (!result) throw new Error('expected a calendar file');

    expect(result.ics).toContain('Valve repair\\, mainline\\; leak\\nline two');
    expect(result.ics).not.toContain('Valve repair, mainline; leak');
  });

  it('produces a safe filename slug even when the id contains path characters', () => {
    const result = buildOutageIcs(
      outage({ id: '../../evil path; rm -rf /' }),
      { now: new Date('2026-12-18T00:00:00Z') },
    );
    if (!result) throw new Error('expected a calendar file');

    expect(result.filename).toMatch(/^tubigwatch-[a-z0-9-]+\.ics$/);
    expect(result.filename).not.toContain('..');
    expect(result.filename).not.toMatch(/[/\\;]/);
    expect(result.filename.length).toBeLessThanOrEqual(96);
  });

  it('uses estimatedRestoration when endsAt is absent', () => {
    const result = buildOutageIcs(
      outage({ endsAt: undefined, estimatedRestoration: new Date('2026-12-20T06:00:00Z') }),
      { now: new Date('2026-12-18T00:00:00Z') },
    );
    if (!result) throw new Error('expected a calendar file');

    expect(result.ics).toContain('DTEND:20261220T060000Z');
  });

  it('returns null when timestamps are missing or unparseable', () => {
    expect(buildOutageIcs(outage({ startsAt: new Date('not-a-date') }))).toBeNull();
    expect(buildOutageIcs(outage({ endsAt: undefined, estimatedRestoration: undefined }))).toBeNull();
    expect(buildOutageIcs(outage({ endsAt: new Date('not-a-date') }))).toBeNull();
    expect(
      buildOutageIcs(outage({ endsAt: new Date('2026-12-20T00:00:00Z') })),
    ).toBeNull();
  });
});
