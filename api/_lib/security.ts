import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export interface ApiRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (payload: Record<string, unknown>) => void;
  setHeader: (name: string, value: string | string[]) => void;
}

export interface EntitlementPayload {
  v: 1;
  encKey: string; // AES-256-GCM encrypted license key (iv.tag.ciphertext)
  keyHint: string; // Masked last-4 suffix only
  iat: number; // unix seconds
  exp: number; // unix seconds
  revAt: number; // last Gumroad verification unix seconds
}

export const ENTITLEMENT_COOKIE_NAME = 'simureel_entitlement';
const ENTITLEMENT_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const REVALIDATION_INTERVAL_SECONDS = 60 * 60 * 24; // 24 hours

const LICENSE_KEY_REGEX = /^[A-Za-z0-9._-]{6,128}$/;

// Bounded in-memory per-instance rate limiter
interface RateBucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateBucket>();
const MAX_RATE_BUCKETS = 2000;

export function getClientIp(req: ApiRequest): string {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].split(',')[0].trim();
  }
  const realIp = req.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function checkRateLimit(
  scope: string,
  ip: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const key = `${scope}:${ip}`;

  // Prune expired buckets if map grows large
  if (rateBuckets.size > MAX_RATE_BUCKETS) {
    for (const [k, bucket] of rateBuckets.entries()) {
      if (bucket.resetAt <= now) {
        rateBuckets.delete(k);
      }
    }
  }

  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function validateLicenseKeyInput(raw: unknown): {
  valid: boolean;
  licenseKey?: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Please enter a valid license key.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter your license key.' };
  }
  if (trimmed.length < 6 || trimmed.length > 128 || !LICENSE_KEY_REGEX.test(trimmed)) {
    return { valid: false, error: 'Invalid license key format.' };
  }
  return { valid: true, licenseKey: trimmed };
}

export function maskLicenseKey(licenseKey: string): string {
  const clean = licenseKey.replace(/[^A-Za-z0-9]/g, '');
  if (clean.length <= 4) return '••••';
  return `••••-${clean.slice(-4).toUpperCase()}`;
}

export function parseJsonBody(body: unknown): Record<string, unknown> | null {
  if (!body) return {};
  if (typeof body === 'string') {
    if (body.length > 4096) return null;
    try {
      const parsed: unknown = JSON.parse(body);
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof body === 'object' && !Array.isArray(body)) {
    return body as Record<string, unknown>;
  }
  return null;
}

function getSigningSecret(): string {
  const configured = process.env.PRO_ENTITLEMENT_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  // Fallback server-only deployment secret (set PRO_ENTITLEMENT_SECRET in Vercel for strongest isolation)
  const deploymentSeed = [
    process.env.VERCEL_PROJECT_ID || 'simureel-local',
    process.env.GUMROAD_PRODUCT_ID || 'yconmt',
    'simureel-entitlement-v1-fallback',
  ].join('|');
  return createHash('sha256').update(deploymentSeed).digest('hex');
}

function deriveEncryptionKey(): Buffer {
  return createHash('sha256')
    .update(`aes:${getSigningSecret()}`)
    .digest();
}

function encryptLicenseKey(licenseKey: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(licenseKey, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptLicenseKey(encKey: string): string | null {
  try {
    const parts = encKey.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const encrypted = Buffer.from(dataB64, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', deriveEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function createSignedEntitlementToken(licenseKey: string): {
  token: string;
  payload: EntitlementPayload;
} {
  const now = Math.floor(Date.now() / 1000);
  const payload: EntitlementPayload = {
    v: 1,
    encKey: encryptLicenseKey(licenseKey),
    keyHint: maskLicenseKey(licenseKey),
    iat: now,
    exp: now + ENTITLEMENT_TTL_SECONDS,
    revAt: now,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return { token: `${encodedPayload}.${sig}`, payload };
}

export function verifySignedEntitlementToken(token: string): EntitlementPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encodedPayload, receivedSig] = parts;
    const expectedSig = createHmac('sha256', getSigningSecret())
      .update(encodedPayload)
      .digest('base64url');

    const a = Buffer.from(receivedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return null;
    }

    const decoded: unknown = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    );
    if (typeof decoded !== 'object' || decoded === null) return null;

    const payload = decoded as Partial<EntitlementPayload>;
    if (
      payload.v !== 1 ||
      typeof payload.encKey !== 'string' ||
      typeof payload.keyHint !== 'string' ||
      typeof payload.iat !== 'number' ||
      typeof payload.exp !== 'number' ||
      typeof payload.revAt !== 'number'
    ) {
      return null;
    }

    const now = Math.floor(Date.now() / 1000);
    if (payload.exp <= now) {
      return null;
    }

    return payload as EntitlementPayload;
  } catch {
    return null;
  }
}

export function readCookie(req: ApiRequest, cookieName: string): string | null {
  const rawHeader = req.headers?.cookie;
  const header = Array.isArray(rawHeader) ? rawHeader.join('; ') : rawHeader;
  if (!header) return null;

  const segments = header.split(';');
  for (const segment of segments) {
    const idx = segment.indexOf('=');
    if (idx <= 0) continue;
    const name = segment.slice(0, idx).trim();
    if (name === cookieName) {
      return decodeURIComponent(segment.slice(idx + 1).trim());
    }
  }
  return null;
}

export function buildEntitlementCookieHeader(token: string): string {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = [
    `${ENTITLEMENT_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${ENTITLEMENT_TTL_SECONDS}`,
  ];
  if (isProd) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearEntitlementCookieHeader(): string {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = [
    `${ENTITLEMENT_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isProd) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

interface GumroadVerifyResponse {
  success?: boolean;
  purchase?: {
    refunded?: boolean;
    chargebacked?: boolean;
    disputed?: boolean;
    subscription_cancelled_at?: string | null;
    subscription_failed_at?: string | null;
  };
}

export type GumroadVerifyOutcome =
  | { status: 'valid' }
  | { status: 'invalid' }
  | { status: 'upstream_error' };

export async function verifyWithGumroad(
  licenseKey: string,
  incrementUsesCount: boolean
): Promise<GumroadVerifyOutcome> {
  const params = new URLSearchParams();
  params.set('license_key', licenseKey);
  params.set('increment_uses_count', incrementUsesCount ? 'true' : 'false');

  const productId = process.env.GUMROAD_PRODUCT_ID?.trim();
  if (productId) {
    params.set('product_id', productId);
  } else {
    params.set('product_permalink', 'yconmt');
  }

  try {
    const response = await fetch('https://api.gumroad.com/v2/licenses/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
      signal: AbortSignal.timeout(8000),
    });

    if (response.status >= 500) {
      return { status: 'upstream_error' };
    }

    let data: GumroadVerifyResponse = {};
    try {
      data = (await response.json()) as GumroadVerifyResponse;
    } catch {
      return { status: 'upstream_error' };
    }

    const isActivePurchase =
      data.success === true &&
      !data.purchase?.refunded &&
      !data.purchase?.chargebacked &&
      !data.purchase?.disputed;

    return isActivePurchase ? { status: 'valid' } : { status: 'invalid' };
  } catch {
    return { status: 'upstream_error' };
  }
}

export function applySecurityHeaders(res: ApiResponse): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}
