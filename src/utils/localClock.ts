import type { LanguageCode, SkillDetailItem } from '../types/assistant';

export const ASIA_KOLKATA_TIMEZONE = 'Asia/Kolkata';

const ASSISTANT_PREFIX_REGEX =
  /^(?:(?:hey|ok|hi|hello)\s+)?j\.?a\.?r\.?v\.?i\.?s\.?[\s,.:;!?-]+|^(?:हे\s+)?जार्विस[\s,.:;!?-]+/i;

const EN_DATE_TIME_REGEX =
  /\b(what(?:'s| is)?\s+(?:the\s+)?(?:current\s+)?(?:time|date)|what\s+time\s+(?:is\s+it|right\s+now)|current\s+(?:date\s+and\s+time|time\s+and\s+date|time|date)|(?:date\s+and\s+time|time\s+and\s+date)|tell\s+(?:me\s+)?(?:the\s+)?(?:current\s+)?(?:time|date)|(?:what(?:'s| is)?\s+)?today(?:'?s)?\s+date|what\s+day\s+is\s+(?:it|today)|(?:check|show)\s+(?:the\s+)?(?:time|date)|time\s+please)\b/i;

const HI_DATE_TIME_REGEX =
  /(अभी\s*(?:क्या\s*)?(?:समय|टाइम|बजा|कितने\s+बजे|कितना\s+बजा)|कितने\s+बजे(?:\s*(?:हैं|है|हुए))?|कितना\s+बजा(?:\s*है)?|क्या\s+बजा\s*है|समय\s+क्या\s+(?:हुआ|है)|क्या\s+(?:समय|टाइम)\s+(?:हुआ|है)|अभी\s+समय\s+क्या|टाइम\s+क्या\s+(?:हुआ|है)|कितना\s+टाइम\s+(?:हुआ|है)|आज\s+(?:की\s+)?(?:तारीख|दिनांक|तिथि|डेट)(?:\s+क्या\s+है)?|तारीख\s+क्या\s+है|डेट\s+क्या\s+है|दिनांक\s+क्या\s+है|आज\s+कौन\s*(?:सा\s+दिन|सी\s+तारीख)|आज\s+क्या\s+(?:दिन|वार|तारीख)\s+है|तारीख\s+और\s+समय|दिनांक\s+और\s+समय|(?:समय|तारीख|टाइम|डेट|दिनांक)\s*(?:बताओ|बताइए|बताएं|बता\s+दो))/;

const HINGLISH_DATE_TIME_REGEX =
  /\b((?:abhi\s+)?(?:time|samay)\s+kya\s+(?:hua|huwa|hai)|kya\s+(?:time|samay)\s+(?:hua|huwa|hai)|(?:abhi\s+)?kitne\s+baje(?:\s+hain|\s+hai)?|(?:abhi\s+)?kitna\s+(?:baja|time\s+hua)(?:\s+hai)?|(?:time|samay|tarikh|date)\s+batao|(?:time|samay|tarikh|date)\s+bataiye|aaj\s+(?:ki\s+)?(?:tarikh|taarikh|date)\s+kya\s+hai|aaj\s+kya\s+(?:tarikh|taarikh|date|din)\s+hai|(?:tarikh|taarikh|date)\s+kya\s+hai|aaj\s+kaun\s*(?:sa\s+din|si\s+tarikh))\b/i;

function normalizeCommandText(transcript: string): string {
  return transcript.trim().replace(ASSISTANT_PREFIX_REGEX, '').trim();
}

export function isHindiDateTimeQuery(transcript: string): boolean {
  const cleaned = normalizeCommandText(transcript);
  return HI_DATE_TIME_REGEX.test(cleaned) || HINGLISH_DATE_TIME_REGEX.test(cleaned);
}

export function isDateTimeCommand(transcript: string): boolean {
  const cleaned = normalizeCommandText(transcript);
  if (!cleaned) return false;
  return (
    EN_DATE_TIME_REGEX.test(cleaned) ||
    HI_DATE_TIME_REGEX.test(cleaned) ||
    HINGLISH_DATE_TIME_REGEX.test(cleaned)
  );
}

export interface LocalClockSnapshot {
  timeStr: string;
  dateStr: string;
  spokenTimeStr: string;
  timeZone: string;
  locale: LanguageCode;
  message: string;
  spokenText: string;
}

/**
 * Calculates the real-time date and time on the client device using JavaScript Date()
 * and Intl.DateTimeFormat locked to the Asia/Kolkata timezone (IST) with Hindi (hi-IN) default.
 * Requires no API key or internet connection.
 */
export function getLocalAsiaKolkataDateTime(
  now: Date = new Date(),
  locale: LanguageCode = 'hi-IN'
): LocalClockSnapshot {
  const intlLocale = locale === 'hi-IN' ? 'hi-IN' : 'en-US';

  const timeStr = new Intl.DateTimeFormat(intlLocale, {
    timeZone: ASIA_KOLKATA_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(now);

  const spokenTimeStr = new Intl.DateTimeFormat(intlLocale, {
    timeZone: ASIA_KOLKATA_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(now);

  const dateStr = new Intl.DateTimeFormat(intlLocale, {
    timeZone: ASIA_KOLKATA_TIMEZONE,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(now);

  const message =
    locale === 'hi-IN'
      ? `अभी समय ${timeStr} है, और आज ${dateStr} है।`
      : `The current time in IST (Asia/Kolkata) is ${timeStr}, and today is ${dateStr}.`;

  const spokenText =
    locale === 'hi-IN'
      ? `अभी समय ${spokenTimeStr} है, और आज ${dateStr} है।`
      : `The current time is ${spokenTimeStr}, and today is ${dateStr}.`;

  return {
    timeStr,
    dateStr,
    spokenTimeStr,
    timeZone: ASIA_KOLKATA_TIMEZONE,
    locale,
    message,
    spokenText,
  };
}

export interface LocalTimeIntentResult {
  handled: boolean;
  skillTitle: string;
  displayText: string;
  spokenText: string;
  spokenLanguage: LanguageCode;
  details: SkillDetailItem[];
}

/**
 * Intercepts local time/date voice or text commands BEFORE any Gemini API call.
 * Uses client-side JavaScript new Date() and Intl.DateTimeFormat('hi-IN', { timeZone: 'Asia/Kolkata' }).
 */
export function handleLocalTimeIntent(
  transcript: string,
  activeLanguage: LanguageCode,
  now: Date = new Date()
): LocalTimeIntentResult | null {
  if (!isDateTimeCommand(transcript)) {
    return null;
  }

  const useHindi = isHindiDateTimeQuery(transcript) || activeLanguage === 'hi-IN';
  const effectiveLocale: LanguageCode = useHindi ? 'hi-IN' : 'en-US';
  const snapshot = getLocalAsiaKolkataDateTime(now, effectiveLocale);

  return {
    handled: true,
    skillTitle: effectiveLocale === 'hi-IN' ? 'दिनांक और समय' : 'Date & Time',
    displayText: snapshot.message,
    spokenText: snapshot.spokenText,
    spokenLanguage: effectiveLocale,
    details: [
      {
        label: effectiveLocale === 'hi-IN' ? 'समय' : 'Time',
        value: snapshot.timeStr,
      },
      {
        label: effectiveLocale === 'hi-IN' ? 'दिनांक' : 'Date',
        value: snapshot.dateStr,
      },
      {
        label: effectiveLocale === 'hi-IN' ? 'समय क्षेत्र' : 'Time Zone',
        value: snapshot.timeZone,
      },
    ],
  };
}
