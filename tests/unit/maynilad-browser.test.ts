import { describe, expect, it } from 'vitest';

import { buildHeadedLaunchOptions, isValidMayniladJsonBody } from '@/lib/ingestion/maynilad-browser';

describe('buildHeadedLaunchOptions', () => {
  it('hides the automation flag and keeps the requested channel', () => {
    const options = buildHeadedLaunchOptions('msedge');

    expect(options.headless).toBe(false);
    expect(options.channel).toBe('msedge');
    expect(options.ignoreDefaultArgs).toContain('--enable-automation');
    expect(options.args).toContain('--disable-blink-features=AutomationControlled');
  });

  it('leaves the channel out when none was asked for', () => {
    const options = buildHeadedLaunchOptions();

    expect(options.headless).toBe(false);
    expect(options.channel).toBeUndefined();
    expect(options.ignoreDefaultArgs).toEqual(['--enable-automation']);
  });
});

describe('isValidMayniladJsonBody', () => {
  it('accepts the JSON-encoded HTML string the endpoint returns', () => {
    const body = JSON.stringify('<tr><td>Holy Spirit</td><td>Quezon City</td></tr>');

    expect(isValidMayniladJsonBody(body)).toBe(true);
  });

  it('accepts an empty JSON string, which is a quiet schedule', () => {
    expect(isValidMayniladJsonBody(JSON.stringify(''))).toBe(true);
  });

  it('accepts a JSON object body', () => {
    expect(isValidMayniladJsonBody('{"html":"<tr></tr>","next":42}')).toBe(true);
  });

  it('rejects the Cloudflare challenge page', () => {
    expect(
      isValidMayniladJsonBody('<!DOCTYPE html><html><title>Just a moment...</title></html>'),
    ).toBe(false);
  });

  it('rejects empty or blank text', () => {
    expect(isValidMayniladJsonBody('')).toBe(false);
    expect(isValidMayniladJsonBody('   \n  ')).toBe(false);
  });

  it('rejects truncated JSON', () => {
    expect(isValidMayniladJsonBody('"<tr><td>Holy Spirit')).toBe(false);
  });

  it('rejects plain prose', () => {
    expect(isValidMayniladJsonBody('Service temporarily unavailable')).toBe(false);
  });
});
