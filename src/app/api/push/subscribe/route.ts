import { NextRequest, NextResponse } from 'next/server';

import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { z } from 'zod';

import { isAllowedPushEndpoint } from '@/lib/push/endpoint-allowlist';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '',
  token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '',
});

const limiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(20, '10 m'),
  prefix: 'tubigwatch:push-subscribe',
});

const MAX_BODY_BYTES = 16 * 1024;

function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const first = forwarded?.split(',')[0]?.trim();
  return first || request.headers.get('x-real-ip') || 'unknown';
}

async function rateLimitError(request: NextRequest): Promise<NextResponse | null> {
  try {
    const limited = await limiter.limit(clientIp(request));
    if (limited.success) return null;

    const retryAfter = Number.isFinite(limited.reset)
      ? Math.max(1, Math.ceil((limited.reset - Date.now()) / 1000))
      : 60;

    return NextResponse.json(
      { error: 'Too many requests. Please try again later.' },
      { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': String(retryAfter) } },
    );
  } catch (error) {
    // Redis being down must not block legitimate subscribers; validation and storage still run.
    console.warn('Push subscribe rate limiter unavailable, failing open:', error);
    return null;
  }
}

const FavoriteSchema = z.object({
  type: z.enum(['city', 'barangay']),
  name: z.string().min(1).max(200),
});

const SubscribeSchema = z.object({
  subscription: z.object({
    endpoint: z
      .string()
      .url()
      .max(2048)
      .refine(isAllowedPushEndpoint, {
        message: 'Push endpoint must be an official Web Push service URL.',
      }),
    expirationTime: z.number().nullable().optional(),
    keys: z.object({
      p256dh: z.string().min(1).max(512),
      auth: z.string().min(1).max(512),
    }),
  }),
  favorites: z.array(FavoriteSchema).max(200).default([]),
});

export async function POST(request: NextRequest) {
  const rateLimited = await rateLimitError(request);
  if (rateLimited) return rateLimited;

  const contentLength = request.headers.get('content-length');
  if (contentLength !== null) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
    }
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = SubscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid push subscription payload.', issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { subscription, favorites } = parsed.data;

  try {
    await redis.set(`push-sub:${subscription.endpoint}`, { subscription, favorites });
  } catch (error) {
    console.error('Failed to save push subscription:', error);
    return NextResponse.json({ error: 'Could not save subscription.' }, { status: 500 });
  }

  return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
}
