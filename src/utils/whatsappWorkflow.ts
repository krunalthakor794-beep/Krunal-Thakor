import { parsePhoneNumberFromString } from 'libphonenumber-js';
import type { LanguageCode } from '../types/assistant';

export type WhatsAppFlowStep =
  | 'idle'
  | 'awaiting_recipient'
  | 'awaiting_message'
  | 'awaiting_confirmation';

export interface WhatsAppDraft {
  step: WhatsAppFlowStep;
  recipientName?: string;
  recipientE164?: string;
  recipientInternational?: string;
  recipientDigits?: string;
  messageText?: string;
  pendingContactNameQuery?: string;
}

export const INITIAL_WHATSAPP_DRAFT: WhatsAppDraft = {
  step: 'idle',
};

const ASSISTANT_PREFIX_REGEX =
  /^(?:(?:hey|ok|hi|hello)\s+)?j\.?a\.?r\.?v\.?i\.?s\.?[\s,.:;!?-]+|^(?:हे\s+)?जार्विस[\s,.:;!?-]+/i;

const WHATSAPP_KEYWORD_REGEX =
  /(?:whatsapp|what'?s\s*app|व्हाट्स\s*ऐ?ए?प|वॉट्स\s*ऐ?ए?प|व्हाट्सएप|वॉट्सएप|व्हाट्सऐप|वॉट्सऐप)/i;

const MESSAGE_ACTION_KEYWORD_REGEX =
  /(?:message|msg|sandesh|sms|chat|text|dm|मैसेज|मेसेज|संदेश|चैट|लिखना|लिखो|भेजना|भेजो|भेजें|भेज|bhejna|bhejni|bhejo|bhej|send|write|compose)/i;

const CANCEL_REGEX =
  /^(?:cancel|stop|abort|exit|quit|never\s*mind|no|nah|nope|don't|do\s+not|mat\s+kholo|mat\s+bhejo|nahi|na|band\s+karo|chhodo|रद्द(?:\s+करें|\s+करो)?|नहीं|मत\s+खोलो|मत\s+भेजो|बंद\s+करो|रोको|छोड़ो)$/i;

const CONFIRM_REGEX =
  /^(?:yes(?:\s+(?:please|open(?:\s+whatsapp)?|confirm|do\s+it))?|yeah|yep|yup|ok|okay|sure|confirm|open(?:\s+whatsapp)?|go\s+ahead|proceed|do\s+it|haan(?:\s+(?:kholo|khol\s+do|bhai|kar\s+do|bhejo|please))?|ha|haa|han|ji\s*haan(?:\s+kholo)?|kholo|khol\s+do|whatsapp\s+kholo|bhej\s+do|theek\s+hai|thik\s+hai|chalo|हाँ(?:\s+(?:खोलो|खोल\s+दो|ठीक\s+है))?|हां(?:\s+(?:खोलो|खोल\s+दो))?|जी\s*हाँ|ठीक\s+है|खोलो|खोल\s+दो|व्हाट्सएप\s+खोलो|ओके)$/i;

export function stripAssistantPrefix(transcript: string): string {
  return transcript.trim().replace(ASSISTANT_PREFIX_REGEX, '').trim();
}

export function isWhatsAppMessageStartIntent(transcript: string): boolean {
  const cleaned = stripAssistantPrefix(transcript);
  if (!cleaned) return false;
  return (
    WHATSAPP_KEYWORD_REGEX.test(cleaned) &&
    MESSAGE_ACTION_KEYWORD_REGEX.test(cleaned)
  );
}

export function isCancelWorkflowIntent(transcript: string): boolean {
  const cleaned = stripAssistantPrefix(transcript)
    .replace(/[?.!,।]+$/g, '')
    .trim();
  if (!cleaned) return false;
  return CANCEL_REGEX.test(cleaned);
}

export function isConfirmOpenIntent(transcript: string): boolean {
  const cleaned = stripAssistantPrefix(transcript)
    .replace(/[?.!,।]+$/g, '')
    .trim();
  if (!cleaned) return false;
  return CONFIRM_REGEX.test(cleaned);
}

/**
 * Normalizes spoken words like "plus 91 98765 43210" or "प्लस 91..." into "+919876543210".
 */
export function normalizeSpokenPhoneInput(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:plus|प्लस)\s+/i, '+')
    .replace(/[^\d+]/g, '');
}

export function looksLikePhoneInput(raw: string): boolean {
  const trimmed = raw.trim();
  const normalized = normalizeSpokenPhoneInput(trimmed);
  const digitCount = normalized.replace(/\D/g, '').length;
  return digitCount >= 4 || /^\+?\d/.test(normalized);
}

export interface PhoneValidationOutcome {
  valid: boolean;
  e164?: string;
  international?: string;
  digits?: string;
  missingCountryCode?: boolean;
  errorCode?: 'empty' | 'missing_country_code' | 'invalid';
}

/**
 * Validates a recipient phone number strictly requiring a country code.
 * Never invents missing digits or guesses a country code when absent.
 */
export function validatePhoneNumberWithCountryCode(
  rawInput: string
): PhoneValidationOutcome {
  const cleaned = normalizeSpokenPhoneInput(rawInput);
  if (!cleaned) {
    return { valid: false, errorCode: 'empty' };
  }

  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length < 7) {
    return { valid: false, errorCode: 'invalid' };
  }

  // If user entered a number starting with '+', parse strictly with international prefix
  if (cleaned.startsWith('+')) {
    const parsed = parsePhoneNumberFromString(cleaned);
    if (!parsed || !parsed.isValid()) {
      return { valid: false, errorCode: 'invalid' };
    }
    return {
      valid: true,
      e164: parsed.number,
      international: parsed.formatInternational(),
      digits: parsed.number.replace(/^\+/, ''),
    };
  }

  // Without '+', local 10-digit numbers or 0-prefixed trunk numbers lack an explicit country code
  if (digitsOnly.length <= 10 || digitsOnly.startsWith('0')) {
    return {
      valid: false,
      missingCountryCode: true,
      errorCode: 'missing_country_code',
    };
  }

  // 11-15 digits without '+': check if it already starts with a valid country calling code
  const parsedWithPlus = parsePhoneNumberFromString(`+${digitsOnly}`);
  if (parsedWithPlus && parsedWithPlus.isValid()) {
    return {
      valid: true,
      e164: parsedWithPlus.number,
      international: parsedWithPlus.formatInternational(),
      digits: parsedWithPlus.number.replace(/^\+/, ''),
    };
  }

  return {
    valid: false,
    missingCountryCode: true,
    errorCode: 'missing_country_code',
  };
}

/**
 * Builds the official https://wa.me/COUNTRYCODENUMBER?text=URL_ENCODED_MESSAGE URL.
 */
export function buildWhatsAppWaMeUrl(
  countryCodeAndDigits: string,
  messageText: string
): string {
  const cleanDigits = countryCodeAndDigits.replace(/\D/g, '');
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(messageText)}`;
}

/**
 * Builds an Android intent URI targeting installed WhatsApp with wa.me browser fallback.
 */
export function buildWhatsAppAndroidIntentUrl(
  countryCodeAndDigits: string,
  messageText: string
): string {
  const cleanDigits = countryCodeAndDigits.replace(/\D/g, '');
  const fallbackUrl = buildWhatsAppWaMeUrl(cleanDigits, messageText);
  return `intent://send?phone=${cleanDigits}&text=${encodeURIComponent(
    messageText
  )}#Intent;scheme=whatsapp;package=com.whatsapp;S.browser_fallback_url=${encodeURIComponent(
    fallbackUrl
  )};end`;
}

export function getWhatsAppWorkflowCopy(language: LanguageCode) {
  const isHindi = language === 'hi-IN';
  return {
    title: isHindi ? 'WhatsApp वॉइस मैसेज' : 'WhatsApp Voice Message',
    askRecipientDisplay: isHindi
      ? 'किसको मैसेज भेजना है? नीचे "Select Contact" बटन दबाकर संपर्क चुनें, या देश कोड के साथ फ़ोन नंबर (+91...) बोलें/दर्ज करें।'
      : 'किसको मैसेज भेजना है? (Who would you like to message?) Tap "Select Contact" below or speak/enter the phone number with country code (e.g., +91 9876543210).',
    askRecipientSpoken: isHindi
      ? 'किसको मैसेज भेजना है? संपर्क चुनें बटन दबाएं या देश कोड के साथ नंबर बताएं।'
      : 'Who would you like to message? Tap Select Contact or say the phone number with country code.',
    pickContactLabel: 'Select Contact',
    openTopLevelTabLabel: isHindi
      ? 'पूर्ण Chrome टैब में खोलें'
      : 'Open in Top-Level Tab',
    manualPhoneHeading: isHindi
      ? 'मैन्युअल फ़ोन नंबर दर्ज करें (+91 डिफ़ॉल्ट)'
      : 'Enter phone number manually (+91 default)',
    countryCodeAria: isHindi ? 'देश कोड' : 'Country code',
    phoneInputAria: isHindi ? 'फ़ोन नंबर' : 'Phone number',
    phoneInputPlaceholder: '98765 43210',
    useNumberBtn: isHindi ? 'नंबर उपयोग करें' : 'Use Number',
    askMessageDisplay: (recipientLabel: string) =>
      isHindi
        ? `प्राप्तकर्ता चयनित: ${recipientLabel}।\nक्या मैसेज भेजना है? हिंदी या अंग्रेज़ी में अपना संदेश बोलें या टाइप करें।`
        : `Recipient selected: ${recipientLabel}.\nWhat message should I prepare? Speak or type your message in Hindi or English.`,
    askMessageSpoken: isHindi
      ? 'क्या मैसेज भेजना है?'
      : 'What message should I prepare?',
    confirmDisplay: (recipientLabel: string, message: string) =>
      isHindi
        ? `संदेश समीक्षा के लिए तैयार है:\n• प्राप्तकर्ता: ${recipientLabel}\n• संदेश: "${message}"\n\nक्या मैं WhatsApp खोलूँ? ("हाँ" बोलें या नीचे WhatsApp खोलें बटन पर टैप करें — संदेश भेजने से पहले WhatsApp में जांच कर स्वयं Send दबाएं।)`
        : `Message ready for review:\n• Recipient: ${recipientLabel}\n• Message: "${message}"\n\nShould I open WhatsApp? (Say "Yes" / "Haan" or tap Open WhatsApp below. You will review and press Send inside WhatsApp.)`,
    confirmSpoken: (recipientLabel: string, message: string) =>
      isHindi
        ? `प्राप्तकर्ता ${recipientLabel} के लिए संदेश है: ${message}। क्या मैं WhatsApp खोलूँ?`
        : `Message for ${recipientLabel} is: ${message}. Should I open WhatsApp?`,
    missingCountryCodeDisplay: isHindi
      ? 'इस नंबर में देश कोड (Country Code) नहीं मिला। कृपया देश कोड (+91 आदि) के साथ पूरा फ़ोन नंबर नीचे दर्ज करें या बोलें।'
      : 'Country code is missing. Please provide the full phone number with country code (e.g., +91 9876543210) below.',
    missingCountryCodeSpoken: isHindi
      ? 'कृपया देश कोड के साथ पूरा फ़ोन नंबर बताएं, जैसे प्लस 91 और नंबर।'
      : 'Please provide the phone number with country code, such as plus 91.',
    invalidNumberDisplay: isHindi
      ? 'यह फ़ोन नंबर अमान्य लगता है। कृपया देश कोड (+91) के साथ सही फ़ोन नंबर दर्ज करें।'
      : 'That phone number appears invalid. Please enter a valid phone number with country code (e.g., +91 9876543210).',
    invalidNumberSpoken: isHindi
      ? 'यह नंबर अमान्य है। कृपया देश कोड के साथ सही फ़ोन नंबर बताएं।'
      : 'That phone number is invalid. Please provide a valid number with country code.',
    contactNameNeedsTapDisplay: (nameQuery: string) =>
      isHindi
        ? `"${nameQuery}" को आपके डिवाइस Contacts में खोजने के लिए ब्राउज़र को आपकी स्पष्ट अनुमति और टैप की आवश्यकता है। नीचे "संपर्क चुनें (Select Contact)" पर टैप करें, या सीधे फ़ोन नंबर (+91...) बोलें/दर्ज करें।`
        : `To look up "${nameQuery}" in your device Contacts, Android Chrome requires your explicit tap. Tap "Select Contact" below, or speak/enter the phone number with +91.`,
    contactNameNeedsTapSpoken: (nameQuery: string) =>
      isHindi
        ? `${nameQuery} का नंबर चुनने के लिए स्क्रीन पर Select Contact बटन दबाएं, या देश कोड के साथ नंबर बोलें।`
        : `Tap Select Contact on screen to choose ${nameQuery}, or enter their phone number with +91.`,
    contactUnsupportedDisplay: isHindi
      ? 'डिवाइस Contact Picker इस ब्राउज़र या एम्बेडेड फ़्रेम में उपलब्ध नहीं है। कृपया नीचे +91 के साथ फ़ोन नंबर मैन्युअल रूप से दर्ज करें।'
      : 'Device Contact Picker is unavailable in this browser or embedded frame. Please enter the phone number manually below with +91.',
    contactCancelledDisplay: isHindi
      ? 'संपर्क चयन रद्द किया गया या Contacts अनुमति नहीं दी गई। आप नीचे +91 के साथ फ़ोन नंबर दर्ज कर सकते हैं या पुनः प्रयास कर सकते हैं।'
      : 'Contact selection was cancelled or permission was declined. You can enter the phone number manually below with +91 or try again.',
    cancelledDisplay: isHindi
      ? 'WhatsApp संदेश प्रक्रिया रद्द कर दी गई है।'
      : 'WhatsApp messaging workflow cancelled.',
    cancelledSpoken: isHindi
      ? 'व्हाट्सएप संदेश रद्द कर दिया गया है।'
      : 'WhatsApp message cancelled.',
    readyToOpenDisplay: (recipientLabel: string) =>
      isHindi
        ? `${recipientLabel} के लिए WhatsApp चैट लिंक तैयार है। नीचे "WhatsApp खोलें (wa.me)" पर टैप करें और WhatsApp ऐप/वेब में संदेश जांचकर स्वयं Send दबाएं। (यदि ऐप इंस्टॉल नहीं है, तो यह wa.me वेब पेज खोलेगा।)`
        : `WhatsApp chat link for ${recipientLabel} is ready. Tap "Open WhatsApp (wa.me)" below, then review and press Send inside WhatsApp. (If WhatsApp is not installed, wa.me will open its web fallback.)`,
    readyToOpenSpoken: isHindi
      ? 'व्हाट्सएप चैट तैयार है। स्क्रीन पर व्हाट्सएप खोलें बटन दबाएं और संदेश जांचकर सेंड करें।'
      : 'WhatsApp chat link is ready. Tap Open WhatsApp on your screen, then review and press Send.',
    openWhatsAppBtn: isHindi ? 'WhatsApp खोलें (wa.me)' : 'Open WhatsApp (wa.me)',
    openWhatsAppAppBtn: isHindi ? 'WhatsApp ऐप में खोलें' : 'Open in WhatsApp App',
    cancelBtn: isHindi ? 'रद्द करें' : 'Cancel',
    clarifyConfirmDisplay: isHindi
      ? 'कृपया पुष्टि करने के लिए "हाँ" या "WhatsApp खोलो" बोलें (या नीचे बटन दबाएं), अथवा रद्द करने के लिए "नहीं" बोलें।'
      : 'Please say "Yes" to open WhatsApp (or tap the button below), or say "Cancel" to abort.',
  };
}
