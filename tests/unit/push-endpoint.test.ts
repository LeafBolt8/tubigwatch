import { describe, expect, test } from 'vitest';

import { isAllowedPushEndpoint } from '@/lib/push/endpoint-allowlist';

describe('isAllowedPushEndpoint', () => {
  test.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://android.googleapis.com/gcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://foo.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://api.push.apple.com/3/device/abc',
    'https://wns2-bl2p.notify.windows.com/w/?token=abc',
  ])('allows official push host %s', (url) => {
    expect(isAllowedPushEndpoint(url)).toBe(true);
  });

  test.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://evil.example.com/hook',
    'https://evil-fcm.googleapis.com/x',
    'https://fcm.googleapis.com.evil.example/x',
    'https://169.254.169.254/latest',
    'https://127.0.0.1/x',
    'https://user:pass@fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://push.services.mozilla.com/wpush/v2/abc',
    'not a url',
    '',
  ])('rejects disallowed endpoint %s', (url) => {
    expect(isAllowedPushEndpoint(url)).toBe(false);
  });
});
