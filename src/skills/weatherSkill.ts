import type { SkillDetailItem } from '../types/assistant';
import type { JarvisSkill } from './types';
import { buildApiUrl } from '../utils/apiConfig';

const KNOWN_CITY_ALIASES: Array<[RegExp, string]> = [
  [/^(?:new\s+delhi|नई\s*दिल्ली|नयी\s*दिल्ली|नयी\s*दिल्ही)$/i, 'New Delhi'],
  [/^(?:delhi|dilli|दिल्ली|दिल्ही)$/i, 'Delhi'],
  [/^(?:ahmedabad|ahmadabad|amdavad|अहमदाबाद|अहमदावाद)$/i, 'Ahmedabad'],
  [/^(?:mumbai|bombay|मुंबई|मुम्बई|बंबई)$/i, 'Mumbai'],
  [/^(?:bengaluru|bangalore|बेंगलुरु|बंगलौर|बैंगलोर)$/i, 'Bengaluru'],
  [/^(?:kolkata|calcutta|कोलकाता|कलकत्ता)$/i, 'Kolkata'],
  [/^(?:chennai|madras|चेन्नई|मद्रास)$/i, 'Chennai'],
  [/^(?:hyderabad|हैदराबाद)$/i, 'Hyderabad'],
  [/^(?:pune|poona|पुणे|पूना)$/i, 'Pune'],
  [/^(?:surat|सूरत)$/i, 'Surat'],
  [/^(?:vadodara|baroda|वडोदरा|बड़ौदा)$/i, 'Vadodara'],
  [/^(?:rajkot|राजकोट)$/i, 'Rajkot'],
  [/^(?:gandhinagar|गांधीनगर|गाँधीनगर)$/i, 'Gandhinagar'],
  [/^(?:bhavnagar|भावनगर)$/i, 'Bhavnagar'],
  [/^(?:jamnagar|जामनगर)$/i, 'Jamnagar'],
  [/^(?:jaipur|जयपुर)$/i, 'Jaipur'],
  [/^(?:udaipur|उदयपुर)$/i, 'Udaipur'],
  [/^(?:jodhpur|जोधपुर)$/i, 'Jodhpur'],
  [/^(?:kota|कोटा)$/i, 'Kota'],
  [/^(?:lucknow|लखनऊ)$/i, 'Lucknow'],
  [/^(?:kanpur|कानपुर)$/i, 'Kanpur'],
  [/^(?:varanasi|banaras|वाराणसी|बनारस)$/i, 'Varanasi'],
  [/^(?:agra|आगरा)$/i, 'Agra'],
  [/^(?:patna|पटना)$/i, 'Patna'],
  [/^(?:indore|इंदौर)$/i, 'Indore'],
  [/^(?:bhopal|भोपाल)$/i, 'Bhopal'],
  [/^(?:nagpur|नागपुर)$/i, 'Nagpur'],
  [/^(?:nashik|नासिक)$/i, 'Nashik'],
  [/^(?:chandigarh|चंडीगढ़|चण्डीगढ़)$/i, 'Chandigarh'],
  [/^(?:amritsar|अमृतसर)$/i, 'Amritsar'],
  [/^(?:noida|नोएडा)$/i, 'Noida'],
  [/^(?:gurugram|gurgaon|गुरुग्राम|गुड़गांव|गुडगांव)$/i, 'Gurugram'],
  [/^(?:ghaziabad|गाजियाबाद|गाज़ियाबाद)$/i, 'Ghaziabad'],
  [/^(?:faridabad|फरीदाबाद)$/i, 'Faridabad'],
  [/^(?:ranchi|रांची|राँची)$/i, 'Ranchi'],
  [/^(?:raipur|रायपुर)$/i, 'Raipur'],
  [/^(?:bhubaneswar|भुवनेश्वर)$/i, 'Bhubaneswar'],
  [/^(?:guwahati|गुवाहाटी)$/i, 'Guwahati'],
  [/^(?:kochi|कोच्चि)$/i, 'Kochi'],
  [/^(?:thiruvananthapuram|तिरुवनंतपुरम)$/i, 'Thiruvananthapuram'],
  [/^(?:visakhapatnam|विशाखापत्तनम)$/i, 'Visakhapatnam'],
  [/^(?:shimla|शिमला)$/i, 'Shimla'],
  [/^(?:dehradun|देहरादून)$/i, 'Dehradun'],
  [/^(?:srinagar|श्रीनगर)$/i, 'Srinagar'],
  [/^(?:jammu|जम्मू)$/i, 'Jammu'],
  [/^(?:london|लंदन)$/i, 'London'],
  [/^(?:dubai|दुबई)$/i, 'Dubai'],
  [/^(?:new\s+york|न्यूयॉर्क|न्यू\s*यॉर्क)$/i, 'New York'],
  [/^(?:tokyo|टोक्यो)$/i, 'Tokyo'],
  [/^(?:singapore|सिंगापुर)$/i, 'Singapore'],
  [/^(?:paris|पेरिस)$/i, 'Paris'],
];

export function normalizeKnownCityName(rawCity: string): string {
  const collapsed = rawCity.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  for (const [pattern, canonical] of KNOWN_CITY_ALIASES) {
    if (pattern.test(collapsed)) {
      return canonical;
    }
  }
  return collapsed;
}

const CITY_STOP_WORDS = new Set([
  // English fillers, temporal words & weather terms
  'a',
  'about',
  'an',
  'and',
  'area',
  'at',
  'be',
  'can',
  'check',
  'city',
  'climate',
  'condition',
  'conditions',
  'current',
  'currently',
  'find',
  'for',
  'forecast',
  'from',
  'get',
  'give',
  'hello',
  'here',
  'hey',
  'hi',
  'how',
  "how's",
  'hows',
  'humidity',
  'i',
  'in',
  'is',
  'it',
  'jarvis',
  'just',
  'kindly',
  'know',
  'latest',
  'like',
  'live',
  'local',
  'location',
  'me',
  'my',
  'now',
  'of',
  'on',
  'only',
  'or',
  'our',
  'place',
  'please',
  'plz',
  'rain',
  'raining',
  'rainy',
  'real',
  'realtime',
  'report',
  'right',
  'show',
  'sir',
  'status',
  'tell',
  'temp',
  'temperature',
  'the',
  'there',
  'this',
  'time',
  'to',
  'today',
  "today's",
  'todays',
  'tomorrow',
  'tonight',
  'town',
  'update',
  'want',
  'weather',
  'what',
  "what's",
  'whats',
  'where',
  'which',
  'will',
  'wind',
  'with',
  'you',
  // Hinglish fillers, postpositions & weather terms
  'aaj',
  'abhi',
  'apna',
  'barish',
  'barsat',
  'bata',
  'bataen',
  'bataiye',
  'batao',
  'bolo',
  'chahta',
  'chahti',
  'chal',
  'dekh',
  'dekho',
  'dikhao',
  'garam',
  'h',
  'hai',
  'hain',
  'hamen',
  'ho',
  'hoga',
  'hogi',
  'hoon',
  'hun',
  'janna',
  'ji',
  'ka',
  'kaisa',
  'kaise',
  'kaisi',
  'kal',
  'ke',
  'ki',
  'ko',
  'kripaya',
  'kya',
  'mausam',
  'me',
  'mein',
  'mera',
  'mere',
  'mosam',
  'mujhe',
  'par',
  'pe',
  'raha',
  'rahi',
  'se',
  'shahar',
  'sunao',
  'tapman',
  'thanda',
  'yaha',
  'yahan',
  // Hindi Devanagari fillers, postpositions & weather terms
  'अपना',
  'अपडेट',
  'अभी',
  'आज',
  'इधर',
  'उधर',
  'कल',
  'का',
  'की',
  'के',
  'को',
  'कैसा',
  'कैसी',
  'कैसे',
  'कृपया',
  'क्या',
  'खड़ा',
  'खड़ी',
  'गर्मी',
  'चल',
  'चाहता',
  'चाहती',
  'जगह',
  'जहां',
  'जहाँ',
  'जानना',
  'जार्विस',
  'जी',
  'जीपीएस',
  'ठंड',
  'ताजा',
  'ताज़ा',
  'तापमान',
  'टाइम',
  'दिखाओ',
  'देखो',
  'नगर',
  'नमी',
  'पर',
  'पूर्वानुमान',
  'बता',
  'बताइए',
  'बताएं',
  'बताओ',
  'बरसात',
  'बारिश',
  'बैठा',
  'बैठी',
  'बैठे',
  'बोलो',
  'मुझे',
  'मेरा',
  'मेरी',
  'मेरे',
  'में',
  'मै',
  'मैं',
  'मौसम',
  'यहा',
  'यहाँ',
  'यहां',
  'रहा',
  'रही',
  'रियल',
  'रिपोर्ट',
  'लाइव',
  'लोकेशन',
  'वर्तमान',
  'वह',
  'वहा',
  'वहाँ',
  'वहां',
  'वेदर',
  'शहर',
  'सर',
  'सुनाओ',
  'से',
  'स्थान',
  'हम',
  'हवा',
  'हूं',
  'हूँ',
  'हैं',
  'है',
  'हे',
  'हो',
  'होगा',
  'होगी',
  'jahan',
  'jaha',
  'baitha',
  'baithi',
  'baithe',
  'wahan',
  'waha',
  'main',
  'mai',
  'hum',
  'meri',
  'am',
  'sitting',
  'standing',
  'gps',
]);

/**
 * Strips punctuation and non-city weather/filler/postposition words across the input
 * so phrases like "अहमदाबाद का लाइव मौसम बताओ" or "Tell me Ahmedabad live weather"
 * resolve cleanly to canonical city names like "Ahmedabad".
 */
export function cleanCityCandidate(raw: string): string {
  const cleaned = raw
    .replace(/[?!।,;:()"'“”‘’]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  const tokens = cleaned
    .split(' ')
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, '').trim())
    .filter((t) => t.length > 0 && !CITY_STOP_WORDS.has(t.toLowerCase()));

  if (tokens.length === 0) {
    return '';
  }

  const joined = tokens.join(' ').trim();
  if (!joined || joined.length < 2 || /^\d+$/.test(joined)) {
    return '';
  }

  return normalizeKnownCityName(joined);
}

const CURRENT_LOCATION_WEATHER_REGEX =
  /(?:\bgps\b|जीपीएस|जह[ाँां]|यह[ाँां]\s+क[ाी]|वह[ाँां]\s+क[ाी]|(?:मेरे|मेरी|वर्तमान|मौजूदा)\s+(?:\S+\s+){0,2}(?:यह[ाँां]|स्थान|लोकेशन|पास|location)|(?:main|mai|mein|hum)\s+jaha[n]?|jaha[n]?\s+(?:main|mai|hum|ho+n?|hu)|yaha[n]?\s+k[ai]|waha[n]?\s+k[ai]|mere?\s+(?:yaha[n]?|sthan|paas|pas|location)|meri\s+(?:current\s+)?location|current\s+(?:gps\s+)?location|my\s+(?:current\s+)?(?:gps\s+)?location|where\s+i\s+(?:am|'m)|right\s+here|\bweather\s+here\b|\blocal\s+weather\b|\bmausam\s+here\b)/i;

export function isCurrentLocationWeatherRequest(transcript: string): boolean {
  const trimmed = transcript.trim();
  if (!trimmed) return false;
  return CURRENT_LOCATION_WEATHER_REGEX.test(trimmed);
}

export function extractWeatherCity(transcript: string): string {
  const trimmed = transcript
    .replace(/[?!।]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!trimmed) return '';

  // Never mistake current-location phrases like "मैं जहाँ बैठा हूँ वहाँ का मौसम बताओ" for a city
  if (isCurrentLocationWeatherRequest(trimmed)) {
    return '';
  }

  // 1. Direct clause before Hindi/Hinglish postpositions & optional weather adjectives
  //    e.g., "अहमदाबाद का लाइव मौसम बताओ", "मुंबई का मौसम कैसा है", "आज अहमदाबाद में लाइव मौसम"
  const postpositionMatch =
    /([\p{L}\p{M}\p{N}\s.-]{1,60}?)\s+(?:का|की|के|में|पर|ka|ki|ke|mein|me|par)\s+(?:(?:लाइव|ताजा|ताज़ा|वर्तमान|आज\s+का|live|current|today(?:'s|s)?)\s+)*(?:मौसम|तापमान|वेदर|बारिश|बरसात|mausam|mosam|tapman|barish|barsat|weather|temperature|forecast|climate)(?=$|[\s?!।,.:;])/iu.exec(
      trimmed
    );
  if (postpositionMatch?.[1]) {
    const candidate = cleanCityCandidate(postpositionMatch[1]);
    if (candidate) return candidate;
  }

  // 2. English preposition after weather keyword:
  //    e.g., "What is the weather in Ahmedabad?", "Weather forecast for Mumbai today"
  const enInMatch =
    /(?:^|\s)(?:weather|temperature|temp|forecast|climate|rain|mausam|mosam|tapman|barish)\s+(?:forecast\s+|report\s+|update\s+)?(?:in|at|for|of)\s+([\p{L}\p{M}\p{N}\s.-]{2,60})/iu.exec(
      trimmed
    );
  if (enInMatch?.[1]) {
    const candidate = cleanCityCandidate(enInMatch[1]);
    if (candidate) return candidate;
  }

  // 3. Fallback across the full utterance: strip all weather terms, fillers, and postpositions
  //    e.g., "Delhi weather batao" -> "Delhi", "मौसम मुंबई का बताओ" -> "Mumbai", "क्या आज बारिश होगी अहमदाबाद में?" -> "Ahmedabad"
  const fullPhraseCandidate = cleanCityCandidate(trimmed);
  if (fullPhraseCandidate) {
    return fullPhraseCandidate;
  }

  return '';
}

const EN_HINGLISH_WEATHER_REGEX =
  /\b(weather|temperature|forecast|climate|humidity|rain(?:ing|y)?|mausam|mosam|tapman|barish|barsat)\b/i;
const HI_WEATHER_REGEX = /(मौसम|तापमान|वेदर|बारिश|बरसात)/;

export function isWeatherIntent(transcript: string): boolean {
  const trimmed = transcript.trim();
  return EN_HINGLISH_WEATHER_REGEX.test(trimmed) || HI_WEATHER_REGEX.test(trimmed);
}

export function getAskWeatherCityPrompt(language: 'hi-IN' | 'en-US'): {
  displayText: string;
  spokenText: string;
  askLocationBtn: string;
  cancelBtn: string;
} {
  if (language === 'hi-IN') {
    return {
      displayText:
        'आप किस शहर का मौसम जानना चाहते हैं? कृपया शहर का नाम बोलें या नीचे लिखकर भेजें (जैसे अहमदाबाद, मुंबई या जयपुर), या अपने वर्तमान स्थान के लिए नीचे बटन दबाएं।',
      spokenText:
        'आप किस शहर का मौसम जानना चाहते हैं? कृपया शहर का नाम बताएं या Allow My Location दबाएं।',
      askLocationBtn: 'Allow My Location',
      cancelBtn: 'रद्द करें',
    };
  }
  return {
    displayText:
      "Which city's weather would you like to check? Please say or type the city name below (e.g., Ahmedabad, Mumbai, or Bengaluru), or tap Allow My Location.",
    spokenText:
      "Which city's weather would you like to check? Please tell me a city name or tap Allow My Location.",
    askLocationBtn: 'Allow My Location',
    cancelBtn: 'Cancel',
  };
}

export function getAllowLocationWeatherPrompt(language: 'hi-IN' | 'en-US'): {
  displayText: string;
  spokenText: string;
  allowLocationBtn: string;
  manualCityBtn: string;
  cancelBtn: string;
} {
  if (language === 'hi-IN') {
    return {
      displayText:
        'आपके वर्तमान स्थान का सही मौसम देखने के लिए नीचे "Allow My Location" बटन दबाएं ताकि ब्राउज़र GPS लोकेशन की अनुमति मांग सके, या सीधे शहर का नाम लिखें।',
      spokenText:
        'आपके वर्तमान स्थान का मौसम देखने के लिए कृपया Allow My Location बटन दबाएं।',
      allowLocationBtn: 'Allow My Location',
      manualCityBtn: 'शहर का नाम लिखें',
      cancelBtn: 'रद्द करें',
    };
  }
  return {
    displayText:
      'Tap "Allow My Location" below so your browser can request GPS permission and fetch real-time weather where you are, or enter a city manually.',
    spokenText: 'Please tap Allow My Location to share your GPS position for live weather.',
    allowLocationBtn: 'Allow My Location',
    manualCityBtn: 'Enter City Manually',
    cancelBtn: 'Cancel',
  };
}

export const weatherSkill: JarvisSkill = {
  id: 'weather',
  category: 'core',
  title: {
    'hi-IN': 'लाइव मौसम',
    'en-US': 'Live Weather',
  },
  description: {
    'hi-IN':
      'Open-Meteo API से किसी भी शहर या वर्तमान GPS लोकेशन का तापमान, अनुभव तापमान, नमी, हवा और आज का पूर्वानुमान देता है।',
    'en-US':
      "Fetches live temperature, feels-like, humidity, wind, and today's forecast for any city or current GPS coordinates.",
  },
  voiceExamples: {
    'hi-IN': ['अहमदाबाद का मौसम कैसा है?', 'मैं जहाँ बैठा हूँ वहाँ का मौसम बताओ'],
    'en-US': ['Weather in Ahmedabad', 'Weather at my current location'],
  },
  match(transcript) {
    const trimmed = transcript.trim();
    if (isWeatherIntent(trimmed)) {
      if (isCurrentLocationWeatherRequest(trimmed)) {
        return {
          matched: true,
          params: { currentLocationIntent: 'true' },
        };
      }
      const city = extractWeatherCity(trimmed);
      const params: Record<string, string> = {};
      if (city) {
        params.city = city;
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
    const city = (ctx.params.city ?? '').trim();
    const paramLat = (ctx.params.lat ?? '').trim();
    const paramLon = (ctx.params.lon ?? '').trim();
    const useCurrentLocation = ctx.params.useCurrentLocation === 'true';

    let query = `lang=${encodeURIComponent(ctx.language)}`;
    if (city) {
      query += `&city=${encodeURIComponent(city)}`;
    } else if (paramLat && paramLon) {
      query += `&lat=${encodeURIComponent(paramLat)}&lon=${encodeURIComponent(paramLon)}`;
    } else if (useCurrentLocation) {
      try {
        const coords = await ctx.requestLocation();
        query += `&lat=${encodeURIComponent(String(coords.lat))}&lon=${encodeURIComponent(
          String(coords.lon)
        )}`;
      } catch (err: unknown) {
        const errMsg =
          err instanceof Error
            ? err.message
            : isHindi
              ? 'लोकेशन की अनुमति नहीं मिली। कृपया ब्राउज़र में स्थान अनुमति दें या शहर का नाम बताएं।'
              : 'Location permission was not granted. Allow location access or enter a city name.';
        return {
          skillTitle: this.title[ctx.language],
          displayText: errMsg,
          spokenText: errMsg,
          isError: true,
        };
      }
    } else {
      const prompt = getAskWeatherCityPrompt(ctx.language);
      return {
        skillTitle: this.title[ctx.language],
        displayText: prompt.displayText,
        spokenText: prompt.spokenText,
      };
    }

    let resp: Response;
    try {
      resp = await fetch(buildApiUrl(`/api/weather?${query}`));
    } catch (err: unknown) {
      console.error('[JARVIS Weather] Network error fetching /api/weather:', err, { query });
      const netErr = isHindi
        ? 'मौसम सर्वर से कनेक्शन नहीं हो सका। कृपया इंटरनेट जांचें और पुनः प्रयास करें।'
        : 'Could not reach the weather server. Check your internet connection and try again.';
      return {
        skillTitle: this.title[ctx.language],
        displayText: netErr,
        spokenText: netErr,
        spokenLanguage: ctx.language,
        isError: true,
      };
    }

    const data = (await resp.json().catch(() => ({}))) as {
      error?: string;
      locationName?: string;
      resolvedCity?: string | null;
      areaName?: string | null;
      coordinates?: { lat: number; lon: number } | null;
      temperatureC?: number;
      feelsLikeC?: number;
      humidityPercent?: number | null;
      windKmh?: number | null;
      windDirectionDegrees?: number | null;
      windDirectionLabel?: string | null;
      precipitationMm?: number | null;
      conditionLabel?: string;
      todayForecast?: {
        tempMaxC?: number | null;
        tempMinC?: number | null;
        precipitationProbabilityMax?: number | null;
        precipitationSumMm?: number | null;
        conditionLabel?: string | null;
      } | null;
      source?: string;
    };

    if (!resp.ok || typeof data.temperatureC !== 'number') {
      console.error('[JARVIS Weather] API returned error or incomplete data:', {
        status: resp.status,
        error: data.error,
        query,
      });
      const errText =
        data.error ||
        (isHindi
          ? 'मौसम की जानकारी अभी उपलब्ध नहीं हो सकी।'
          : 'Weather information is currently unavailable.');
      return {
        skillTitle: this.title[ctx.language],
        displayText: errText,
        spokenText: errText,
        spokenLanguage: ctx.language,
        isError: true,
      };
    }

    const tempRounded = Math.round(data.temperatureC * 10) / 10;
    const feelsRounded =
      typeof data.feelsLikeC === 'number' ? Math.round(data.feelsLikeC * 10) / 10 : null;
    const loc = data.locationName ?? (city || (isHindi ? 'आपका स्थान' : 'Current location'));
    const cond = data.conditionLabel ?? '';

    const forecast = data.todayForecast;
    const hasMinMax =
      typeof forecast?.tempMinC === 'number' && typeof forecast?.tempMaxC === 'number';
    const maxRounded =
      typeof forecast?.tempMaxC === 'number' ? Math.round(forecast.tempMaxC * 10) / 10 : null;
    const minRounded =
      typeof forecast?.tempMinC === 'number' ? Math.round(forecast.tempMinC * 10) / 10 : null;
    const rainProb =
      typeof forecast?.precipitationProbabilityMax === 'number'
        ? forecast.precipitationProbabilityMax
        : null;

    const forecastSummaryParts: string[] = [];
    if (hasMinMax) {
      forecastSummaryParts.push(
        isHindi
          ? `न्यूनतम ${minRounded}°C / अधिकतम ${maxRounded}°C`
          : `Min ${minRounded}°C / Max ${maxRounded}°C`
      );
    }
    if (forecast?.conditionLabel) {
      forecastSummaryParts.push(forecast.conditionLabel);
    }
    if (rainProb !== null) {
      forecastSummaryParts.push(
        isHindi ? `बारिश की संभावना ${rainProb}%` : `Rain chance ${rainProb}%`
      );
    }

    const messageParts = [
      isHindi
        ? `${loc} में अभी ${tempRounded}°C तापमान है${cond ? ` और मौसम ${cond} है` : ''}।`
        : `In ${loc}, it is currently ${tempRounded}°C${cond ? ` — ${cond.toLowerCase()}` : ''}.`,
    ];

    if (feelsRounded !== null) {
      messageParts.push(
        isHindi
          ? `महसूस तापमान ${feelsRounded}°C`
          : `Feels like ${feelsRounded}°C`
      );
    }
    if (typeof data.humidityPercent === 'number') {
      messageParts.push(
        isHindi ? `नमी ${data.humidityPercent}%` : `humidity ${data.humidityPercent}%`
      );
    }
    if (typeof data.windKmh === 'number') {
      const dirSuffix = data.windDirectionLabel ? ` (${data.windDirectionLabel})` : '';
      messageParts.push(
        isHindi ? `हवा ${data.windKmh} km/h${dirSuffix}` : `wind ${data.windKmh} km/h${dirSuffix}`
      );
    }
    if (typeof data.precipitationMm === 'number') {
      messageParts.push(
        isHindi ? `वर्षा ${data.precipitationMm} mm` : `precipitation ${data.precipitationMm} mm`
      );
    }

    let summaryLine = messageParts[0];
    if (messageParts.length > 1) {
      summaryLine +=
        ' ' +
        messageParts.slice(1).join(', ') +
        (isHindi ? '।' : '.');
    }

    if (forecastSummaryParts.length > 0) {
      summaryLine += isHindi
        ? ` आज का पूर्वानुमान: ${forecastSummaryParts.join(', ')}।`
        : ` Today's forecast: ${forecastSummaryParts.join(', ')}.`;
    }

    const details: SkillDetailItem[] = [
      { label: isHindi ? 'स्थान' : 'Location', value: loc },
      { label: isHindi ? 'तापमान' : 'Temperature', value: `${tempRounded}°C` },
      {
        label: isHindi ? 'अनुभव तापमान' : 'Feels Like',
        value: feelsRounded !== null ? `${feelsRounded}°C` : '—',
      },
      { label: isHindi ? 'स्थिति' : 'Condition', value: cond || '—' },
      {
        label: isHindi ? 'नमी' : 'Humidity',
        value: typeof data.humidityPercent === 'number' ? `${data.humidityPercent}%` : '—',
      },
      {
        label: isHindi ? 'हवा की गति व दिशा' : 'Wind & Direction',
        value:
          typeof data.windKmh === 'number'
            ? `${data.windKmh} km/h${data.windDirectionLabel ? ` · ${data.windDirectionLabel}` : ''}`
            : '—',
      },
      {
        label: isHindi ? 'वर्षा (Precipitation)' : 'Precipitation',
        value: typeof data.precipitationMm === 'number' ? `${data.precipitationMm} mm` : '—',
      },
    ];

    if (data.coordinates) {
      details.push({
        label: isHindi ? 'GPS निर्देशांक' : 'GPS Coordinates',
        value: `${data.coordinates.lat}°, ${data.coordinates.lon}°`,
      });
    }

    if (forecastSummaryParts.length > 0) {
      details.push({
        label: isHindi ? 'आज का पूर्वानुमान' : "Today's Forecast",
        value: forecastSummaryParts.join(' · '),
      });
    }

    return {
      skillTitle: this.title[ctx.language],
      displayText: summaryLine,
      spokenText: summaryLine,
      spokenLanguage: ctx.language,
      details,
    };
  },
};

