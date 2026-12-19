export const PRO_CHECKOUT_URL = 'https://simureel.gumroad.com/l/yconmt';
export const PRO_PRICE_LABEL = '$9';

export type ProFeatureReason =
  | 'watermark'
  | 'custom-music'
  | 'custom-image'
  | 'hyper-rings-cap'
  | 'blade-tiers-cap'
  | 'blade-race'
  | 'blade-royale'
  | 'hd-export'
  | 'general';

export interface LicenseValidationResult {
  valid: boolean;
  keyHint?: string;
  error?: string;
}

export interface EntitlementStatus {
  active: boolean;
  keyHint: string | null;
}

interface VerifyLicenseApiResponse {
  valid?: boolean;
  keyHint?: string;
  message?: string;
}

interface EntitlementApiResponse {
  active?: boolean;
  keyHint?: string;
}

// Clean up any legacy client-only boolean flag so localStorage can never spoof Pro state.
export function clearLegacyProFlags(): void {
  try {
    window.localStorage.removeItem('simureel_pro_unlocked');
    window.localStorage.removeItem('simureel_pro_license_key');
  } catch {
    // Ignore storage restriction
  }
}

export async function fetchServerEntitlement(): Promise<EntitlementStatus> {
  clearLegacyProFlags();
  try {
    const response = await fetch('/api/entitlement', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!response.ok) {
      return { active: false, keyHint: null };
    }
    const data = (await response.json()) as EntitlementApiResponse;
    if (data.active === true) {
      return {
        active: true,
        keyHint: typeof data.keyHint === 'string' ? data.keyHint : null,
      };
    }
    return { active: false, keyHint: null };
  } catch {
    return { active: false, keyHint: null };
  }
}

export async function activateProLicense(rawInput: string): Promise<LicenseValidationResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter your Gumroad license key.' };
  }

  try {
    const response = await fetch('/api/verify-license', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ licenseKey: trimmed }),
    });

    let data: VerifyLicenseApiResponse = {};
    try {
      data = (await response.json()) as VerifyLicenseApiResponse;
    } catch {
      return {
        valid: false,
        error: 'Unable to verify license key right now. Please try again.',
      };
    }

    if (response.ok && data.valid === true) {
      clearLegacyProFlags();
      return {
        valid: true,
        keyHint: typeof data.keyHint === 'string' ? data.keyHint : 'PRO',
      };
    }

    return {
      valid: false,
      error: data.message || 'Invalid or refunded license key.',
    };
  } catch {
    return {
      valid: false,
      error: 'Network error while verifying license. Please try again.',
    };
  }
}
