import type { JarvisSkill } from './types';
import {
  getLocalAsiaKolkataDateTime,
  isDateTimeCommand,
  isHindiDateTimeQuery,
} from '../utils/localClock';

export const dateTimeSkill: JarvisSkill = {
  id: 'date-time',
  category: 'core',
  title: {
    'hi-IN': 'दिनांक और समय',
    'en-US': 'Date & Time',
  },
  description: {
    'hi-IN': 'डिवाइस घड़ी (Asia/Kolkata, hi-IN) से बिना इंटरनेट वर्तमान दिनांक, दिन और समय बताता है।',
    'en-US': 'Calculates exact current date and time locally (Asia/Kolkata, hi-IN) with zero API or internet dependency.',
  },
  voiceExamples: {
    'hi-IN': ['अभी कितने बजे हैं?', 'समय क्या हुआ है?', 'आज की तारीख क्या है?'],
    'en-US': ['What time is it?', "What is today's date?"],
  },
  match(transcript) {
    if (isDateTimeCommand(transcript)) {
      return { matched: true };
    }
    return { matched: false };
  },
  async execute(ctx) {
    // Always calculate fresh Date() at the exact moment of the question.
    // Force Hindi (hi-IN) response whenever a Hindi time/date phrase is spoken.
    const isHindiPhrase = isHindiDateTimeQuery(ctx.rawTranscript);
    const effectiveLocale = isHindiPhrase ? 'hi-IN' : ctx.language;
    const snapshot = getLocalAsiaKolkataDateTime(new Date(), effectiveLocale);

    return {
      skillTitle: this.title[effectiveLocale],
      displayText: snapshot.message,
      spokenText: snapshot.spokenText,
      spokenLanguage: effectiveLocale,
      details: [
        { label: effectiveLocale === 'hi-IN' ? 'समय' : 'Time', value: snapshot.timeStr },
        { label: effectiveLocale === 'hi-IN' ? 'दिनांक' : 'Date', value: snapshot.dateStr },
        {
          label: effectiveLocale === 'hi-IN' ? 'समय क्षेत्र' : 'Time Zone',
          value: snapshot.timeZone,
        },
      ],
    };
  },
};
