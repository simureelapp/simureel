import {
  applySecurityHeaders,
  buildClearEntitlementCookieHeader,
  buildEntitlementCookieHeader,
  checkRateLimit,
  createSignedEntitlementToken,
  decryptLicenseKey,
  ENTITLEMENT_COOKIE_NAME,
  getClientIp,
  readCookie,
  REVALIDATION_INTERVAL_SECONDS,
  verifySignedEntitlementToken,
  verifyWithGumroad,
  type ApiRequest,
  type ApiResponse,
} from './_lib/security.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  applySecurityHeaders(res);

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ active: false, message: 'Method not allowed.' });
    return;
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit('entitlement', ip, 60, 5 * 60 * 1000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.status(429).json({ active: false, message: 'Too many requests.' });
    return;
  }

  const rawCookie = readCookie(req, ENTITLEMENT_COOKIE_NAME);
  if (!rawCookie) {
    res.status(200).json({ active: false });
    return;
  }

  const payload = verifySignedEntitlementToken(rawCookie);
  if (!payload) {
    res.setHeader('Set-Cookie', buildClearEntitlementCookieHeader());
    res.status(200).json({ active: false });
    return;
  }

  const now = Math.floor(Date.now() / 1000);
  const needsBackgroundRevalidation = now - payload.revAt >= REVALIDATION_INTERVAL_SECONDS;

  if (needsBackgroundRevalidation) {
    const licenseKey = decryptLicenseKey(payload.encKey);
    if (!licenseKey) {
      res.setHeader('Set-Cookie', buildClearEntitlementCookieHeader());
      res.status(200).json({ active: false });
      return;
    }

    // Background revalidation MUST NOT increment Gumroad uses count
    const outcome = await verifyWithGumroad(licenseKey, false);
    if (outcome.status === 'invalid') {
      res.setHeader('Set-Cookie', buildClearEntitlementCookieHeader());
      res.status(200).json({ active: false });
      return;
    }

    if (outcome.status === 'valid') {
      const refreshed = createSignedEntitlementToken(licenseKey);
      res.setHeader('Set-Cookie', buildEntitlementCookieHeader(refreshed.token));
      res.status(200).json({
        active: true,
        keyHint: refreshed.payload.keyHint,
        expiresAt: refreshed.payload.exp,
      });
      return;
    }
    // On transient Gumroad outage, keep existing valid signed entitlement active until exp
  }

  res.status(200).json({
    active: true,
    keyHint: payload.keyHint,
    expiresAt: payload.exp,
  });
}
