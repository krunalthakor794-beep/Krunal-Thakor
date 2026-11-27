import type { ChatMessage, LanguageCode, QuickCommand } from '../types/assistant';

export interface ConversationTurn {
  role: 'user' | 'model';
  text: string;
}

/**
 * Formats a epoch timestamp into a clean 24h or locale time string suitable for HUD logs.
 */
export function formatAssistantTimestamp(
  timestamp: number,
  language: LanguageCode
): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return '--:--';
  }
  const locale = language === 'hi-IN' ? 'hi-IN' : 'en-US';
  return date.toLocaleTimeString(locale, {
    timeZone: language === 'hi-IN' ? 'Asia/Kolkata' : undefined,
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Strips markdown tokens and decorative characters so browser SpeechSynthesis
 * reads replies naturally without pronouncing asterisks, backticks, or hashes.
 */
export function sanitizeTextForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Converts chat messages into a bounded array of conversation turns for Gemini API.
 * Excludes error messages, excludes private GPS location updates, and caps history length.
 */
export function buildConversationPayload(
  messages: ChatMessage[],
  maxTurns = 12
): ConversationTurn[] {
  const valid = messages.filter(
    (msg) =>
      !msg.isError &&
      !msg.containsPrivateLocation &&
      msg.text.trim().length > 0
  );
  const sliced = valid.slice(-maxTurns);
  return sliced.map((msg) => ({
    role: msg.role === 'user' ? 'user' : 'model',
    text: msg.text.trim(),
  }));
}

/**
 * Selects the best available SpeechSynthesisVoice for Hindi (hi-IN) or English (en-US/en-IN),
 * prioritizing Google / natural voices available on Android Chrome and Desktop.
 */
export function selectPreferredVoice<
  T extends { lang: string; name: string; default?: boolean; localService?: boolean }
>(voices: T[], language: LanguageCode): T | null {
  if (!voices || voices.length === 0) {
    return null;
  }

  const targetLower = language.toLowerCase();
  const baseLang = targetLower.split('-')[0];

  const exactMatches = voices.filter(
    (v) => v.lang.toLowerCase().replace('_', '-') === targetLower
  );
  const baseMatches = voices.filter((v) =>
    v.lang.toLowerCase().replace('_', '-').startsWith(baseLang)
  );

  const pool = exactMatches.length > 0 ? exactMatches : baseMatches;
  if (pool.length === 0) {
    return voices.find((v) => v.default) ?? voices[0];
  }

  // Prefer Google / Neural / Natural voices on Android Chrome & Desktop Chrome
  const preferredKeywords = ['google', 'natural', 'neural', 'lekha', 'heera', 'kalpana', 'daniel'];
  for (const kw of preferredKeywords) {
    const found = pool.find((v) => v.name.toLowerCase().includes(kw));
    if (found) {
      return found;
    }
  }

  return pool[0];
}

/**
 * Maps Web Speech API recognition error codes into clear, actionable bilingual messages.
 */
export function mapSpeechErrorToMessage(
  errorCode: string,
  language: LanguageCode
): { message: string; isPermissionError: boolean } {
  const isHindi = language === 'hi-IN';

  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return {
        isPermissionError: true,
        message: isHindi
          ? 'माइक्रोफ़ोन की अनुमति अस्वीकृत है। कृपया Chrome पता बार के लॉक आइकन से माइक्रोफ़ोन की अनुमति दें या नीचे टेक्स्ट चैट का उपयोग करें।'
          : 'Microphone permission denied. Allow microphone access from the Chrome address bar lock icon, or use text chat below.',
      };
    case 'audio-capture':
      return {
        isPermissionError: false,
        message: isHindi
          ? 'कोई सक्रिय माइक्रोफ़ोन नहीं मिला। कृपया अपने डिवाइस का माइक जांचें या टेक्स्ट इनपुट का उपयोग करें।'
          : 'No active microphone detected. Check your device microphone or use text chat below.',
      };
    case 'no-speech':
      return {
        isPermissionError: false,
        message: isHindi
          ? 'कोई आवाज़ सुनाई नहीं दी। माइक बटन दबाकर स्पष्ट बोलें या टेक्स्ट टाइप करें।'
          : 'No speech was detected. Tap the microphone and speak clearly, or type your message.',
      };
    case 'network':
      return {
        isPermissionError: false,
        message: isHindi
          ? 'वॉइस रिकग्निशन के लिए नेटवर्क कनेक्शन आवश्यक है। कृपया इंटरनेट जांचें या टेक्स्ट चैट का उपयोग करें।'
          : 'Voice recognition requires a network connection. Check your internet or use text chat.',
      };
    case 'aborted':
      return {
        isPermissionError: false,
        message: isHindi
          ? 'वॉइस इनपुट रोक दिया गया।'
          : 'Voice input was stopped.',
      };
    default:
      return {
        isPermissionError: false,
        message: isHindi
          ? 'वॉइस रिकग्निशन में समस्या आई। कृपया पुनः प्रयास करें या टेक्स्ट चैट का उपयोग करें।'
          : 'Voice recognition encountered an error. Please try again or use text chat.',
      };
  }
}

export interface WakeWordMatch {
  detected: boolean;
  trailingCommand: string;
}

/**
 * Detects the exact wake phrase "Hey JARVIS" (case/punctuation-insensitive, e.g. "hey j.a.r.v.i.s")
 * or "हे जार्विस" in speech transcripts and extracts any trailing spoken command after it.
 */
export function detectWakeWordPhrase(transcript: string): WakeWordMatch {
  const raw = transcript.trim();
  if (!raw) {
    return { detected: false, trailingCommand: '' };
  }

  // Match English "Hey JARVIS" / "Hey J.A.R.V.I.S." at word boundaries
  const enRegex = /\bhey[\s,.:;-]+j\.?a\.?r\.?v\.?i\.?s\.?\b[\s,.:;!?-]*/i;
  const enMatch = enRegex.exec(raw);
  if (enMatch) {
    const trailing = raw.slice(enMatch.index + enMatch[0].length).trim();
    return { detected: true, trailingCommand: trailing };
  }

  // Match Hindi "हे जार्विस"
  const hiRegex = /हे[\s,.:;-]+जार्विस[\s,.:;!?-]*/;
  const hiMatch = hiRegex.exec(raw);
  if (hiMatch) {
    const trailing = raw.slice(hiMatch.index + hiMatch[0].length).trim();
    return { detected: true, trailingCommand: trailing };
  }

  return { detected: false, trailingCommand: '' };
}

export function getQuickCommands(language: LanguageCode): QuickCommand[] {
  if (language === 'hi-IN') {
    return [
      {
        id: 'datetime',
        label: 'दिनांक व समय',
        prompt: 'अभी क्या तारीख और समय है?',
      },
      {
        id: 'weather',
        label: 'लाइव मौसम',
        prompt: 'मौसम बताओ',
      },
      {
        id: 'whatsapp',
        label: 'WhatsApp खोलें',
        prompt: 'व्हाट्सएप खोलो',
      },
      {
        id: 'intro',
        label: 'परिचय दें',
        prompt: 'जार्विस, अपना संक्षिप्त परिचय दें और बताएं आप मेरी क्या मदद कर सकते हैं?',
      },
    ];
  }

  return [
    {
      id: 'datetime',
      label: 'Date & Time',
      prompt: 'What is the current date and time?',
    },
    {
      id: 'weather',
      label: 'Live Weather',
      prompt: 'Check weather',
    },
    {
      id: 'instagram',
      label: 'Open Instagram',
      prompt: 'Open Instagram',
    },
    {
      id: 'intro',
      label: 'Introduce Yourself',
      prompt: 'JARVIS, give a brief introduction and explain how you can assist me.',
    },
  ];
}

export function getLocalizedCopy(language: LanguageCode) {
  const isHindi = language === 'hi-IN';
  return {
    brandTitle: 'J.A.R.V.I.S.',
    subtitle: isHindi ? 'होलोग्राफ़िक वॉइस असिस्टेंट' : 'Holographic Voice Assistant',
    statusLabels: {
      idle: isHindi ? 'STANDBY · तैयार' : 'STANDBY',
      listening: isHindi ? 'LISTENING · सुन रहा हूँ...' : 'LISTENING',
      thinking: isHindi ? 'THINKING · सोच रहा हूँ...' : 'THINKING',
      speaking: isHindi ? 'SPEAKING · बोल रहा हूँ...' : 'SPEAKING',
      error: isHindi ? 'ध्यान दें' : 'Attention',
    },
    startJarvisLabel: 'Start JARVIS',
    stopJarvisLabel: 'Stop JARVIS',
    wakeWordStandbyHint: isHindi
      ? 'हैंड्स-फ़्री सक्रिय · "Hey JARVIS" या "हे जार्विस" बोलें (केवल पेज खुला रहने तक)'
      : 'Hands-free active · Say "Hey JARVIS" or "हे जार्विस" (while page stays open)',
    wakeWordListeningHint: isHindi
      ? 'LISTENING · अब अपना कमांड बोलें...'
      : 'LISTENING · Speak your command now...',
    wakeWordUnsupportedBanner: isHindi
      ? 'इस ब्राउज़र में लगातार सुनने (Continuous Wake Word) की सुविधा समर्थित नहीं है। Android मोबाइल Chrome का उपयोग करें या नीचे माइक / टेक्स्ट चैट का उपयोग करें। ध्यान दें: ब्राउज़र बैकग्राउंड या लॉक स्क्रीन पर नहीं सुन सकते।'
      : 'Continuous Wake Word listening is unsupported in this browser (common in Firefox, iOS Safari, or headless browsers). Use Android Mobile Chrome while the page stays open, or use manual Mic / Text Chat below.',
    micStartLabel: isHindi ? 'बोलने के लिए दबाएं' : 'Tap to Speak',
    micStopLabel: isHindi ? 'सुनना रोकें (Stop Listening)' : 'Stop Listening',
    micUnsupportedLabel: isHindi ? 'माइक उपलब्ध नहीं' : 'Voice Unavailable',
    inputPlaceholder: isHindi
      ? 'यहाँ संदेश लिखें या माइक दबाकर बोलें...'
      : 'Type a command or tap the mic to speak...',
    fallbackInputPlaceholder: isHindi
      ? 'टेक्स्ट चैट से बात करें (माइक उपलब्ध नहीं)...'
      : 'Type your message here (voice fallback active)...',
    sendLabel: isHindi ? 'भेजें' : 'Send',
    stopSpeakingLabel: isHindi ? 'आवाज़ रोकें' : 'Stop Voice',
    muteLabel: isHindi ? 'आवाज़ बंद करें' : 'Mute Voice',
    unmuteLabel: isHindi ? 'आवाज़ चालू करें' : 'Unmute Voice',
    clearChatLabel: isHindi ? 'चैट साफ़ करें' : 'Clear Chat',
    skillsLabel: isHindi ? 'स्किल्स' : 'Skills',
    setupGuideLabel: isHindi ? 'सेटअप गाइड' : 'Setup Guide',
    emptyTitle: isHindi
      ? 'सिस्टम सक्रिय है। मैं आपकी क्या सहायता कर सकता हूँ?'
      : 'Systems online. How may I assist you today?',
    emptySubtitle: isHindi
      ? 'हैंड्स-फ़्री मोड के लिए "Start JARVIS" दबाएं और "Hey JARVIS" या "हे जार्विस" बोलें।'
      : 'Tap "Start JARVIS" for hands-free "Hey JARVIS" / "हे जार्विस" detection while this page is open.',
    unsupportedBanner: isHindi
      ? 'इस ब्राउज़र में Web Speech वॉइस रिकग्निशन और लगातार वेक वर्ड सुनना समर्थित नहीं है। Android मोबाइल Chrome का उपयोग करें या नीचे टेक्स्ट चैट से बात करें।'
      : 'Web Speech recognition and continuous wake-word listening are not supported in this browser. Use Android Mobile Chrome or continue using text chat below.',
    replayLabel: isHindi ? 'फिर से सुनें' : 'Replay voice',
  };
}
