import type { JarvisSkill } from './types';

export const INSTAGRAM_URL = 'https://www.instagram.com/';
export const WHATSAPP_WEB_URL = 'https://www.whatsapp.com/';

export function getWhatsAppAppHref(userAgent?: string): string {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isAndroid = /android/i.test(ua);
  if (isAndroid) {
    const fallback = encodeURIComponent(WHATSAPP_WEB_URL);
    return `intent://send#Intent;scheme=whatsapp;package=com.whatsapp;S.browser_fallback_url=${fallback};end`;
  }
  return 'whatsapp://send';
}

const EN_INSTAGRAM_REGEX = /\b(?:open|launch|start|go\s+to)?\s*instagram\b/i;
const HI_INSTAGRAM_REGEX = /(इंस्टाग्राम\s*(?:खोलो|ओपन|चलाओ)?|इंस्टाग्राम)/;

const EN_WHATSAPP_REGEX = /\b(?:open|launch|start|go\s+to)?\s*whatsapp\b/i;
const HI_WHATSAPP_REGEX = /(व्हाट्सएप|वॉट्सऐप|व्हाट्सऐप)/;

export const instagramSkill: JarvisSkill = {
  id: 'open-instagram',
  category: 'web',
  title: {
    'hi-IN': 'Instagram खोलें',
    'en-US': 'Open Instagram',
  },
  description: {
    'hi-IN': 'https://www.instagram.com/ के माध्यम से Instagram खोलने का सीधा लिंक प्रदान करता है।',
    'en-US': 'Provides direct launch access to Instagram at https://www.instagram.com/.',
  },
  voiceExamples: {
    'hi-IN': ['इंस्टाग्राम खोलो'],
    'en-US': ['Open Instagram'],
  },
  match(transcript) {
    const trimmed = transcript.trim();
    if (EN_INSTAGRAM_REGEX.test(trimmed) || HI_INSTAGRAM_REGEX.test(trimmed)) {
      return { matched: true };
    }
    return { matched: false };
  },
  async execute(ctx) {
    const isHindi = ctx.language === 'hi-IN';
    const text = isHindi
      ? 'Instagram खोलने के लिए नीचे दिए गए बटन पर टैप करें (ब्राउज़र सुरक्षा के कारण वॉइस से ऑटो-पॉपअप ब्लॉक हो सकता है)।'
      : 'Instagram launch link is ready below. Tap "Open Instagram" to launch https://www.instagram.com/ directly.';

    return {
      skillTitle: this.title[ctx.language],
      displayText: text,
      spokenText: isHindi
        ? 'इंस्टाग्राम लिंक तैयार है। कृपया स्क्रीन पर बटन दबाकर इंस्टाग्राम खोलें।'
        : 'Instagram link is ready. Please tap the Open Instagram button on your screen.',
      actionLinks: [
        {
          label: isHindi ? 'Instagram खोलें' : 'Open Instagram',
          href: INSTAGRAM_URL,
          isExternal: true,
          variant: 'primary',
        },
      ],
    };
  },
};

export const whatsappSkill: JarvisSkill = {
  id: 'open-whatsapp',
  category: 'web',
  title: {
    'hi-IN': 'WhatsApp खोलें',
    'en-US': 'Open WhatsApp',
  },
  description: {
    'hi-IN': 'https://www.whatsapp.com/ या डिवाइस पर इंस्टॉल WhatsApp ऐप खोलने के विकल्प देता है।',
    'en-US': 'Launches WhatsApp Web (https://www.whatsapp.com/) or the installed WhatsApp app where supported.',
  },
  voiceExamples: {
    'hi-IN': ['व्हाट्सएप खोलो'],
    'en-US': ['Open WhatsApp'],
  },
  match(transcript) {
    const trimmed = transcript.trim();
    if (EN_WHATSAPP_REGEX.test(trimmed) || HI_WHATSAPP_REGEX.test(trimmed)) {
      return { matched: true };
    }
    return { matched: false };
  },
  async execute(ctx) {
    const isHindi = ctx.language === 'hi-IN';
    const appHref = getWhatsAppAppHref(ctx.userAgent);

    const text = isHindi
      ? 'WhatsApp वेब या इंस्टॉल किया गया ऐप खोलने के लिए नीचे विकल्प चुनें।'
      : 'Choose WhatsApp Web or attempt to launch the installed WhatsApp app below.';

    return {
      skillTitle: this.title[ctx.language],
      displayText: text,
      spokenText: isHindi
        ? 'व्हाट्सएप विकल्प तैयार हैं। कृपया स्क्रीन पर व्हाट्सएप वेब या ऐप बटन दबाएं।'
        : 'WhatsApp launch options are ready on your screen.',
      actionLinks: [
        {
          label: isHindi ? 'WhatsApp ऐप खोलें' : 'Open Installed App',
          href: appHref,
          isExternal: true,
          variant: 'primary',
        },
        {
          label: isHindi ? 'WhatsApp वेब खोलें' : 'Open WhatsApp Web',
          href: WHATSAPP_WEB_URL,
          isExternal: true,
          variant: 'secondary',
        },
      ],
    };
  },
};
