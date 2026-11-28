import type { JarvisSkill } from './types';
import { buildApiUrl } from '../utils/apiConfig';

export function extractPhoneNumberCandidate(transcript: string): string {
  const match = /(\+?\d[\d\s\-().]{6,18}\d)/.exec(transcript);
  return match?.[1]?.trim() ?? '';
}

const EN_PHONE_REGEX =
  /\b(lookup|check|verify|validate|spam\s*check|phone\s*number|caller\s*(?:id|lookup))\b/i;
const HI_PHONE_REGEX =
  /(फ़ोन\s*नंबर|फोन\s*नंबर|नंबर\s*(?:जांच|चेक|लुकअप|सत्यापित)|स्पैम\s*(?:चेक|जांच))/;

export const phoneLookupSkill: JarvisSkill = {
  id: 'phone-lookup',
  category: 'utility',
  title: {
    'hi-IN': 'फ़ोन नंबर पहचान व सत्यापन',
    'en-US': 'Phone Number Identity Lookup',
  },
  description: {
    'hi-IN': 'नंबर सत्यापन, देश कोड और सार्वजनिक बिज़नेस/स्पैम जानकारी दिखाता है (निजी पहचान कभी उजागर नहीं करता)।',
    'en-US': 'Validates phone numbers, shows country code, line type, and public business/spam info without exposing private personal identity.',
  },
  voiceExamples: {
    'hi-IN': ['फ़ोन नंबर +91 9876543210 जांचें'],
    'en-US': ['Check phone number +91 9876543210'],
  },
  match(transcript) {
    const trimmed = transcript.trim();
    const candidate = extractPhoneNumberCandidate(trimmed);
    if (EN_PHONE_REGEX.test(trimmed) || HI_PHONE_REGEX.test(trimmed)) {
      const params: Record<string, string> = {};
      if (candidate) {
        params.phoneNumber = candidate;
      }
      return {
        matched: true,
        params,
      };
    }
    return { matched: false };
  },
  async execute(ctx) {
    const isHindi = ctx.language === 'hi-IN';
    const phoneNumber = (ctx.params.phoneNumber ?? '').trim();

    if (!phoneNumber) {
      const prompt = isHindi
        ? 'कृपया जांचने के लिए फ़ोन नंबर बोलें या स्किल्स पैनल में दर्ज करें (जैसे +91 9876543210)।'
        : 'Please speak or enter the phone number to validate and look up (for example +91 9876543210).';
      return {
        skillTitle: this.title[ctx.language],
        displayText: prompt,
        spokenText: prompt,
      };
    }

    const resp = await fetch(buildApiUrl('/api/phone-lookup'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumber,
        defaultCountry: isHindi ? 'IN' : 'US',
        language: ctx.language,
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      error?: string;
      isValid?: boolean;
      e164?: string;
      international?: string;
      country?: string;
      countryCallingCode?: string;
      numberType?: string;
      publicProvider?: string | null;
      carrier?: string | null;
      spamRisk?: string | null;
      publicNote?: string;
    };

    if (!resp.ok || !data.e164) {
      const errText =
        data.error ||
        (isHindi
          ? 'फ़ोन नंबर की जांच नहीं हो सकी।'
          : 'Could not validate that phone number.');
      return {
        skillTitle: this.title[ctx.language],
        displayText: errText,
        spokenText: errText,
        isError: true,
      };
    }

    const validLabel = data.isValid
      ? isHindi
        ? 'मान्य (Valid)'
        : 'Valid'
      : isHindi
        ? 'अमान्य (Invalid)'
        : 'Invalid';

    const spokenSummary = isHindi
      ? `नंबर ${data.international ?? data.e164} ${validLabel} है। देश कोड ${data.countryCallingCode} (${data.country}) है।${data.spamRisk ? ` ${data.spamRisk}` : ''}`
      : `Number ${data.international ?? data.e164} is ${validLabel}. Country code is ${data.countryCallingCode} (${data.country}).${data.spamRisk ? ` ${data.spamRisk}` : ''}`;

    const details = [
      { label: isHindi ? 'स्थिति' : 'Status', value: validLabel },
      { label: isHindi ? 'अंतर्राष्ट्रीय' : 'International', value: data.international ?? data.e164 },
      {
        label: isHindi ? 'देश कोड' : 'Country Code',
        value: `${data.countryCallingCode ?? ''} (${data.country ?? 'UNKNOWN'})`,
      },
      { label: isHindi ? 'प्रकार' : 'Line Type', value: data.numberType ?? 'UNKNOWN' },
    ];

    if (data.carrier) {
      details.push({ label: isHindi ? 'कैरियर' : 'Carrier', value: data.carrier });
    }
    if (data.spamRisk) {
      details.push({
        label: isHindi ? 'सार्वजनिक स्पैम स्थिति' : 'Public Spam Check',
        value: data.spamRisk,
      });
    }

    const displayText = [spokenSummary.trim(), data.publicNote?.trim()]
      .filter(Boolean)
      .join('\n');

    return {
      skillTitle: this.title[ctx.language],
      displayText,
      spokenText: spokenSummary.trim(),
      details,
    };
  },
};
