import {
  applySecurityHeaders,
  buildClearEntitlementCookieHeader,
  buildEntitlementCookieHeader,
  checkRateLimit,
  createSignedEntitlementToken,
  getClientIp,
  parseJsonBody,
  validateLicenseKeyInput,
  verifyWithGumroad,
  type ApiRequest,
  type ApiResponse,
} from './_lib/security.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  applySecurityHeaders(res);

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ valid: false, message: 'Method not allowed.' });
    return;
  }

  // Rate limit: 8 license activation attempts per IP per 10 minutes
  const ip = getClientIp(req);
  const limit = checkRateLimit('verify-license', ip, 8, 10 * 60 * 1000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.status(429).json({
      valid: false,
      message: 'Too many verification attempts. Please wait a few minutes and try again.',
    });
    return;
  }

  const body = parseJsonBody(req.body);
  if (!body) {
    res.status(400).json({ valid: false, message: 'Invalid request payload.' });
    return;
  }

  const keyCheck = validateLicenseKeyInput(body.licenseKey);
  if (!keyCheck.valid || !keyCheck.licenseKey) {
    res.status(400).json({
      valid: false,
      message: keyCheck.error || 'Invalid license key format.',
    });
    return;
  }

  // Explicit user activation: increment Gumroad uses count
  const outcome = await verifyWithGumroad(keyCheck.licenseKey, true);

  if (outcome.status === 'upstream_error') {
    res.status(502).json({
      valid: false,
      message: 'License verification service is temporarily unavailable. Please try again.',
    });
    return;
  }

  if (outcome.status !== 'valid') {
    res.setHeader('Set-Cookie', buildClearEntitlementCookieHeader());
    res.status(400).json({
      valid: false,
      message: 'Invalid or refunded license key.',
    });
    return;
  }

  // Issue cryptographically signed HttpOnly entitlement cookie (never expose raw Gumroad data)
  const { token, payload } = createSignedEntitlementToken(keyCheck.licenseKey);
  res.setHeader('Set-Cookie', buildEntitlementCookieHeader(token));
  res.status(200).json({
    valid: true,
    keyHint: payload.keyHint,
    expiresAt: payload.exp,
  });
}
