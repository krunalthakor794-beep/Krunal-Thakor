import type { LanguageCode } from '../types/assistant';

export type ContactPickerBlockReason =
  | 'unsupported_api'
  | 'insecure_context'
  | 'not_top_level'
  | 'permission_denied'
  | 'rate_limited'
  | 'blocked_by_browser'
  | 'user_cancelled'
  | 'no_phone_number'
  | 'unknown_error';

export interface ContactPickerEntry {
  name?: string[];
  tel?: string[];
}

export interface ContactPickerApiLike {
  select: (
    properties: Array<'name' | 'tel'>,
    options?: { multiple?: boolean }
  ) => Promise<ContactPickerEntry[]>;
  getProperties?: () => Promise<string[]>;
}

export interface ContactPickerEnvironment {
  supported: boolean;
  hasContactsApi: boolean;
  isSecureContext: boolean;
  isTopLevel: boolean;
  blockReason?: ContactPickerBlockReason;
}

export interface ContactPickResult {
  ok: boolean;
  name?: string;
  tel?: string;
  reason?: ContactPickerBlockReason;
  canRetry: boolean;
}

interface WindowLike {
  isSecureContext?: boolean;
  self?: unknown;
  top?: unknown;
  location?: { protocol?: string; hostname?: string; href?: string };
}

interface NavigatorLike {
  contacts?: ContactPickerApiLike;
}

/**
 * Checks whether navigator.contacts.select is available AND the page is running
 * in a secure HTTPS (or localhost) top-level browsing context as required by Android Chrome.
 */
export function getContactPickerEnvironment(
  win?: WindowLike | null,
  nav?: NavigatorLike | null
): ContactPickerEnvironment {
  const targetWin: WindowLike | undefined =
    win !== undefined
      ? (win ?? undefined)
      : typeof window !== 'undefined'
        ? (window as unknown as WindowLike)
        : undefined;

  const targetNav: NavigatorLike | undefined =
    nav !== undefined
      ? (nav ?? undefined)
      : typeof navigator !== 'undefined'
        ? (navigator as unknown as NavigatorLike)
        : undefined;

  const hasContactsApi = Boolean(
    targetNav?.contacts && typeof targetNav.contacts.select === 'function'
  );

  const protocol = targetWin?.location?.protocol ?? '';
  const hostname = targetWin?.location?.hostname ?? '';
  const isLocalhost =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  const isHttpsOrLocal = protocol === 'https:' || isLocalhost;
  const isSecureContext = Boolean(targetWin?.isSecureContext && isHttpsOrLocal);

  let isTopLevel = false;
  if (targetWin) {
    try {
      isTopLevel = targetWin.self === targetWin.top;
    } catch {
      // Cross-origin frame access throws SecurityError -> definitely embedded, not top-level
      isTopLevel = false;
    }
  }

  if (!hasContactsApi) {
    return {
      supported: false,
      hasContactsApi: false,
      isSecureContext,
      isTopLevel,
      blockReason: 'unsupported_api',
    };
  }

  if (!isSecureContext) {
    return {
      supported: false,
      hasContactsApi: true,
      isSecureContext: false,
      isTopLevel,
      blockReason: 'insecure_context',
    };
  }

  if (!isTopLevel) {
    return {
      supported: false,
      hasContactsApi: true,
      isSecureContext: true,
      isTopLevel: false,
      blockReason: 'not_top_level',
    };
  }

  return {
    supported: true,
    hasContactsApi: true,
    isSecureContext: true,
    isTopLevel: true,
  };
}

/**
 * Combines a default country code (e.g. "+91") with user-entered digits for strict validation.
 * If the user already typed an international number starting with '+', preserves it cleanly.
 */
export function combineCountryCodeAndPhone(
  countryCode: string,
  phoneValue: string
): string {
  const trimmedPhone = phoneValue.trim();
  if (!trimmedPhone) return '';

  if (trimmedPhone.startsWith('+')) {
    return `+${trimmedPhone.slice(1).replace(/\D/g, '')}`;
  }

  const trimmedCode = countryCode.trim();
  const normalizedCodeDigits = trimmedCode.replace(/\D/g, '') || '91';
  let localDigits = trimmedPhone.replace(/\D/g, '');
  if (!localDigits) return '';

  // Strip trunk prefix '0' on 11-digit local numbers when combining with country code
  if (localDigits.length === 11 && localDigits.startsWith('0')) {
    localDigits = localDigits.slice(1);
  }

  return `+${normalizedCodeDigits}${localDigits}`;
}

export function classifyContactPickerError(
  err: unknown,
  isTopLevel: boolean
): { reason: ContactPickerBlockReason; canRetry: boolean } {
  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name: unknown }).name)
      : '';
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message: unknown }).message).toLowerCase()
      : '';

  if (
    name === 'QuotaExceededError' ||
    msg.includes('rate') ||
    msg.includes('limit') ||
    msg.includes('too many') ||
    msg.includes('quota') ||
    msg.includes('throttl') ||
    (name === 'InvalidStateError' &&
      (msg.includes('already') || msg.includes('pending') || msg.includes('in progress')))
  ) {
    return { reason: 'rate_limited', canRetry: false };
  }
  if (name === 'AbortError') {
    return { reason: 'user_cancelled', canRetry: true };
  }
  if (name === 'InvalidStateError') {
    return {
      reason: isTopLevel ? 'blocked_by_browser' : 'not_top_level',
      canRetry: false,
    };
  }
  if (name === 'SecurityError' || name === 'NotAllowedError') {
    return { reason: 'permission_denied', canRetry: false };
  }
  if (name === 'NotSupportedError' || name === 'TypeError') {
    return { reason: 'unsupported_api', canRetry: false };
  }
  return { reason: 'unknown_error', canRetry: false };
}

/**
 * Invokes navigator.contacts.select(['name', 'tel'], { multiple: false }) strictly once,
 * only when supported on a secure HTTPS top-level page.
 */
export async function pickSingleContact(
  win?: WindowLike | null,
  nav?: NavigatorLike | null
): Promise<ContactPickResult> {
  const env = getContactPickerEnvironment(win, nav);
  if (!env.supported) {
    return {
      ok: false,
      reason: env.blockReason ?? 'unsupported_api',
      canRetry: false,
    };
  }

  const targetNav: NavigatorLike | undefined =
    nav !== undefined
      ? (nav ?? undefined)
      : typeof navigator !== 'undefined'
        ? (navigator as unknown as NavigatorLike)
        : undefined;

  if (!targetNav?.contacts || typeof targetNav.contacts.select !== 'function') {
    return {
      ok: false,
      reason: 'unsupported_api',
      canRetry: false,
    };
  }

  try {
    const selected = await targetNav.contacts.select(['name', 'tel'], {
      multiple: false,
    });
    if (!Array.isArray(selected) || selected.length === 0) {
      return {
        ok: false,
        reason: 'user_cancelled',
        canRetry: true,
      };
    }

    const first = selected[0];
    const name = first?.name?.[0]?.trim() || undefined;
    const tel = first?.tel?.[0]?.trim() || undefined;

    if (!tel) {
      return {
        ok: false,
        name,
        reason: 'no_phone_number',
        canRetry: true,
      };
    }

    return {
      ok: true,
      name,
      tel,
      canRetry: false,
    };
  } catch (err: unknown) {
    const classified = classifyContactPickerError(err, env.isTopLevel);
    return {
      ok: false,
      reason: classified.reason,
      canRetry: classified.canRetry,
    };
  }
}

export function getContactPickerFallbackMessage(
  reason: ContactPickerBlockReason,
  language: LanguageCode,
  contactName?: string
): string {
  const isHindi = language === 'hi-IN';

  switch (reason) {
    case 'not_top_level':
      return isHindi
        ? 'यह ऐप अभी एम्बेडेड फ़्रेम (iframe) में खुला है। Android Chrome सुरक्षा नियम के अनुसार Contact Picker केवल शीर्ष-स्तरीय HTTPS पेज पर काम करता है। नीचे "नए टैब में खोलें" दबाएं या +91 के साथ फ़ोन नंबर दर्ज करें।'
        : 'This app is running inside an embedded frame. Android Chrome only allows the native Contact Picker on a top-level HTTPS page. Open in a top-level Chrome tab below or enter the phone number with +91 manually.';

    case 'insecure_context':
      return isHindi
        ? 'Contact Picker केवल सुरक्षित HTTPS पेज पर समर्थित है। कृपया नीचे +91 के साथ फ़ोन नंबर मैन्युअल रूप से दर्ज करें।'
        : 'Contact Picker requires a secure HTTPS page. Please enter the phone number manually below with +91.';

    case 'unsupported_api':
      return isHindi
        ? 'इस ब्राउज़र/डिवाइस में Contact Picker API (navigator.contacts.select) उपलब्ध नहीं है। कृपया नीचे +91 के साथ फ़ोन नंबर मैन्युअल रूप से दर्ज करें।'
        : 'Contact Picker API (navigator.contacts.select) is unavailable on this browser/device. Please enter the phone number manually below with +91.';

    case 'rate_limited':
      return isHindi
        ? 'Contact Picker पर बार-बार अनुरोध के कारण अस्थायी सीमा (Rate Limit) लागू हुई है। कृपया नीचे +91 के साथ फ़ोन नंबर मैन्युअल रूप से दर्ज करें।'
        : 'Contact Picker is temporarily rate-limited due to repeated requests. Please enter the phone number manually below with +91.';

    case 'permission_denied':
    case 'blocked_by_browser':
      return isHindi
        ? 'ब्राउज़र द्वारा Contacts अनुमति ब्लॉक या अस्वीकार कर दी गई है। कृपया नीचे +91 के साथ फ़ोन नंबर मैन्युअल रूप से दर्ज करें।'
        : 'Contacts access was blocked or declined by the browser. Please enter the phone number manually below with +91.';

    case 'no_phone_number':
      return isHindi
        ? `${contactName ? `"${contactName}" संपर्क में ` : 'चयनित संपर्क में '}कोई फ़ोन नंबर नहीं मिला। कृपया नीचे +91 के साथ नंबर दर्ज करें या दूसरा संपर्क चुनें।`
        : `${contactName ? `No phone number found on "${contactName}". ` : 'No phone number found on the selected contact. '}Please enter the number below with +91 or select another contact.`;

    case 'user_cancelled':
      return isHindi
        ? 'संपर्क चयन रद्द किया गया (कोई संपर्क नहीं चुना गया)। आप नीचे +91 के साथ फ़ोन नंबर दर्ज कर सकते हैं या फिर से Select Contact दबा सकते हैं।'
        : 'Contact selection was cancelled (no contact selected). You can enter the phone number manually below with +91 or tap Select Contact again.';

    default:
      return isHindi
        ? 'संपर्क सूची खोली नहीं जा सकी। कृपया नीचे +91 के साथ फ़ोन नंबर मैन्युअल रूप से दर्ज करें।'
        : 'Could not open the device contact list. Please enter the phone number manually below with +91.';
  }
}
