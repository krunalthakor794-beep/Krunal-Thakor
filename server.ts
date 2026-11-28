import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import type { CountryCode } from 'libphonenumber-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface IncomingTurn {
  role: 'user' | 'model';
  text: string;
}

interface ChatRequestBody {
  message?: string;
  language?: string;
  history?: IncomingTurn[];
}

function buildSystemInstruction(language: string): string {
  const isHindi = language === 'hi-IN';
  const base =
    'You are J.A.R.V.I.S., a futuristic, intelligent, polite, and highly capable AI voice assistant inspired by Tony Stark’s HUD assistant. ' +
    'Keep responses concise, crisp, and natural for spoken voice playback (ideally 1 to 4 clear sentences unless detailed steps are requested). ' +
    'Avoid heavy markdown symbols like asterisks, hashtags, or code fences unless specifically asked for code. ';

  if (isHindi) {
    return (
      base +
      'The user’s active language is Hindi (hi-IN). Respond in natural, clear, conversational Hindi (Devanagari script) by default—addressing the user respectfully ("जी", "सर" या सहज सम्मानजनक हिंदी). If the user explicitly asks in English or requests an English response, answer clearly in English.'
    );
  }

  return (
    base +
    'The user’s active language is English (en-US). Respond in crisp, articulate English by default. If the user writes or speaks in Hindi, respond naturally in Hindi.'
  );
}

function extractFriendlyGeminiError(rawMessage: string, language: string): {
  status: number;
  message: string;
} {
  const isHindi = language === 'hi-IN';

  if (
    rawMessage.includes('GEMINI_API_KEY') ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED')
  ) {
    return {
      status: 503,
      message: isHindi
        ? 'सर्वर पर Gemini API कुंजी कॉन्फ़िगर या मान्य नहीं है। कृपया Settings > Secrets जांचें।'
        : 'Gemini API key is not configured or invalid on the server. Check Settings > Secrets.',
    };
  }

  let parsedMsg = rawMessage;
  let parsedCode = 500;
  try {
    const jsonStart = rawMessage.indexOf('{');
    if (jsonStart !== -1) {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed?.error?.message) {
        parsedMsg = parsed.error.message;
      }
      if (typeof parsed?.error?.code === 'number') {
        parsedCode = parsed.error.code;
      }
    }
  } catch {
    // Keep rawMessage if not JSON
  }

  if (parsedCode === 503 || rawMessage.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message: isHindi
        ? 'Gemini सेवा पर अभी अधिक ट्रैफ़िक है। कृपया कुछ सेकंड बाद पुनः प्रयास करें।'
        : 'Gemini is currently experiencing temporary high demand. Please try again in a moment.',
    };
  }

  if (parsedCode === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: isHindi
        ? 'अनुरोध सीमा पार हो गई है। कृपया थोड़ी देर बाद प्रयास करें।'
        : 'Rate limit reached. Please wait a moment and try again.',
    };
  }

  return {
    status: 500,
    message: isHindi
      ? `सहायक से उत्तर प्राप्त करने में समस्या आई: ${parsedMsg}`
      : `Unable to reach assistant: ${parsedMsg}`,
  };
}

async function generateWithRetry(
  ai: GoogleGenAI,
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>,
  language: string
): Promise<{ text: string; model: string }> {
  const maxAttempts = 2;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: buildSystemInstruction(language),
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });
      return { text: (response.text ?? '').trim(), model: 'gemini-4-hydrogen' };
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : '';
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('ECONNRESET');

      if (!isTransient) {
        throw err;
      }
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
      }
    }
  }

  // Fallback to gemini-3.1-flash-lite when primary model has temporary 503 demand spike
  const fallbackMsg = lastError instanceof Error ? lastError.message : '';
  if (fallbackMsg.includes('503') || fallbackMsg.includes('UNAVAILABLE')) {
    const fallbackResponse = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents,
      config: {
        systemInstruction: buildSystemInstruction(language),
      },
    });
    return {
      text: (fallbackResponse.text ?? '').trim(),
      model: 'gemini-3.1-flash-lite',
    };
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const configuredOrigins = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const appUrlOrigin = (() => {
    const raw = process.env.APP_URL?.trim();
    if (!raw || raw === 'MY_APP_URL') return '';
    try {
      return new URL(raw).origin;
    } catch {
      return '';
    }
  })();
  const allowedOrigins = new Set<string>([
    'https://localhost',
    'http://localhost',
    'http://localhost:3000',
    'capacitor://localhost',
    ...(appUrlOrigin ? [appUrlOrigin] : []),
    ...configuredOrigins,
  ]);

  app.use('/api', (req, res, next) => {
    const reqOrigin = req.headers.origin;
    if (
      reqOrigin &&
      (allowedOrigins.has(reqOrigin) ||
        /^https?:\/\/localhost(:\d+)?$/.test(reqOrigin) ||
        /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(reqOrigin))
    ) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
    });
  });

  app.post('/api/chat', async (req, res) => {
    const body = (req.body ?? {}) as ChatRequestBody;
    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    const language = body.language === 'en-US' ? 'en-US' : 'hi-IN';

    try {
      if (!rawMessage) {
        res.status(400).json({
          error:
            language === 'hi-IN'
              ? 'कृपया कोई संदेश या प्रश्न दर्ज करें।'
              : 'Please enter a message or question.',
        });
        return;
      }

      if (rawMessage.length > 4000) {
        res.status(400).json({
          error:
            language === 'hi-IN'
              ? 'संदेश बहुत लंबा है (अधिकतम 4000 अक्षर)।'
              : 'Message is too long (maximum 4000 characters).',
        });
        return;
      }

      const ai = getGeminiClient();

      const sanitizedHistory: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> =
        Array.isArray(body.history)
          ? body.history
              .slice(-12)
              .filter(
                (item): item is IncomingTurn =>
                  Boolean(item) &&
                  (item.role === 'user' || item.role === 'model') &&
                  typeof item.text === 'string' &&
                  item.text.trim().length > 0
              )
              .map((item) => ({
                role: item.role,
                parts: [{ text: item.text.trim().slice(0, 4000) }],
              }))
          : [];

      const contents = [
        ...sanitizedHistory,
        {
          role: 'user' as const,
          parts: [{ text: rawMessage }],
        },
      ];

      const result = await generateWithRetry(ai, contents, language);

      const replyText = result.text;
      if (!replyText) {
        res.status(502).json({
          error:
            language === 'hi-IN'
              ? 'जेमिनी से कोई उत्तर प्राप्त नहीं हुआ। कृपया पुनः प्रयास करें।'
              : 'No response was returned from Gemini. Please try again.',
        });
        return;
      }

      res.json({
        reply: replyText,
        language,
        model: result.model,
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown server error';
      console.error('Gemini /api/chat error:', errorMessage);

      const friendly = extractFriendlyGeminiError(errorMessage, language);
      res.status(friendly.status).json({
        error: friendly.message,
      });
    }
  });

  function describeWmoWeather(code: number, language: string): string {
    const isHindi = language === 'hi-IN';
    if (code === 0) return isHindi ? 'साफ़ आसमान' : 'Clear sky';
    if (code >= 1 && code <= 3) return isHindi ? 'हल्के बादल' : 'Partly cloudy';
    if (code === 45 || code === 48) return isHindi ? 'कोहरा' : 'Foggy';
    if (code >= 51 && code <= 57) return isHindi ? 'हल्की फुहार' : 'Drizzle';
    if (code >= 61 && code <= 67) return isHindi ? 'बारिश' : 'Rain';
    if (code >= 71 && code <= 77) return isHindi ? 'बर्फ़बारी' : 'Snow';
    if (code >= 80 && code <= 82) return isHindi ? 'तेज़ बौछारें' : 'Rain showers';
    if (code >= 95 && code <= 99) return isHindi ? 'आँधी और गरज के साथ बारिश' : 'Thunderstorm';
    return isHindi ? 'परिवर्तनशील मौसम' : 'Variable conditions';
  }

  function formatCompassDirection(deg: number, language: 'hi-IN' | 'en-US'): string {
    const normalized = ((deg % 360) + 360) % 360;
    const dirsEn = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const dirsHi = ['उत्तर', 'उत्तर-पूर्व', 'पूर्व', 'दक्षिण-पूर्व', 'दक्षिण', 'दक्षिण-पश्चिम', 'पश्चिम', 'उत्तर-पश्चिम'];
    const idx = Math.round(normalized / 45) % 8;
    const label = language === 'hi-IN' ? dirsHi[idx] : dirsEn[idx];
    return `${label} (${Math.round(normalized)}°)`;
  }

  async function reverseGeocodeCoordinates(
    lat: number,
    lon: number,
    language: 'hi-IN' | 'en-US'
  ): Promise<{ locationName: string; resolvedCity: string | null; areaName: string | null }> {
    const fallbackCoordLabel = `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(
      lon
    ).toFixed(4)}° ${lon >= 0 ? 'E' : 'W'}`;
    try {
      const acceptLang = language === 'hi-IN' ? 'hi,en' : 'en';
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lon))}&zoom=16&accept-language=${acceptLang}`;
      const resp = await fetch(url, {
        headers: {
          'User-Agent': 'JARVIS-Voice-Assistant/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });
      if (!resp.ok) {
        console.error('[Weather API] Nominatim reverse geocode HTTP error:', resp.status);
        return { locationName: fallbackCoordLabel, resolvedCity: null, areaName: null };
      }
      const data = (await resp.json()) as {
        address?: {
          neighbourhood?: string;
          suburb?: string;
          quarter?: string;
          city_district?: string;
          residential?: string;
          road?: string;
          city?: string;
          town?: string;
          municipality?: string;
          state_district?: string;
          village?: string;
          county?: string;
          state?: string;
          country?: string;
        };
      };
      const addr = data.address;
      if (!addr) {
        return { locationName: fallbackCoordLabel, resolvedCity: null, areaName: null };
      }
      const cityCandidate =
        addr.city ||
        addr.town ||
        addr.municipality ||
        addr.state_district ||
        addr.village ||
        addr.county ||
        addr.state ||
        '';
      const cleanCity = cityCandidate.trim();
      const rawArea =
        addr.neighbourhood ||
        addr.suburb ||
        addr.quarter ||
        addr.city_district ||
        addr.residential ||
        addr.road ||
        '';
      const cleanArea =
        rawArea.trim() && rawArea.trim().toLowerCase() !== cleanCity.toLowerCase()
          ? rawArea.trim()
          : '';

      if (!cleanCity && !cleanArea) {
        return { locationName: fallbackCoordLabel, resolvedCity: null, areaName: null };
      }
      const country = addr.country?.trim() || '';
      const parts: string[] = [];
      if (cleanArea) parts.push(cleanArea);
      if (cleanCity) parts.push(cleanCity);
      if (country && !parts.some((p) => p.includes(country))) {
        parts.push(country);
      }
      return {
        locationName: parts.join(', '),
        resolvedCity: cleanCity || cleanArea || null,
        areaName: cleanArea || null,
      };
    } catch (err: unknown) {
      console.error('[Weather API] Nominatim reverse geocode failed:', err);
      return { locationName: fallbackCoordLabel, resolvedCity: null, areaName: null };
    }
  }

  app.get('/api/weather', async (req, res) => {
    const language = req.query.lang === 'en-US' ? 'en-US' : 'hi-IN';
    const isHindi = language === 'hi-IN';
    const cityParam = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const latParam = typeof req.query.lat === 'string' ? Number(req.query.lat) : Number.NaN;
    const lonParam = typeof req.query.lon === 'string' ? Number(req.query.lon) : Number.NaN;
    const reverseOnly = req.query.reverseOnly === 'true';

    try {
      let latitude = latParam;
      let longitude = lonParam;
      let locationName = isHindi ? 'आपका वर्तमान स्थान' : 'Your current location';
      let isGpsLookup = false;
      let resolvedCity: string | null = null;
      let areaName: string | null = null;

      if (cityParam) {
        const hasDevanagari = /\p{Script=Devanagari}/u.test(cityParam);
        const searchLanguages = hasDevanagari ? ['hi', 'en'] : ['en', 'hi'];

        interface GeoResult {
          name: string;
          country?: string;
          admin1?: string;
          latitude: number;
          longitude: number;
        }
        let top: GeoResult | undefined;
        let geoServiceOk = false;

        for (const geoLang of searchLanguages) {
          const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
            cityParam
          )}&count=1&language=${geoLang}&format=json`;
          const geoResp = await fetch(geoUrl, { signal: AbortSignal.timeout(8000) });
          if (geoResp.ok) {
            geoServiceOk = true;
            const geoData = (await geoResp.json()) as { results?: GeoResult[] };
            if (geoData.results?.[0]) {
              top = geoData.results[0];
              break;
            }
          }
        }

        if (!geoServiceOk) {
          res.status(502).json({
            error: isHindi
              ? 'शहर खोज सेवा अभी उपलब्ध नहीं है।'
              : 'Geocoding service is temporarily unavailable.',
          });
          return;
        }

        if (!top) {
          res.status(404).json({
            error: isHindi
              ? `"${cityParam}" शहर नहीं मिला। कृपया सही शहर का नाम बोलें या लिखें।`
              : `Could not find city "${cityParam}". Please check the city name and try again.`,
          });
          return;
        }
        latitude = top.latitude;
        longitude = top.longitude;
        resolvedCity = top.name;
        locationName = top.country ? `${top.name}, ${top.country}` : top.name;
      } else if (
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        latitude >= -90 &&
        latitude <= 90 &&
        longitude >= -180 &&
        longitude <= 180
      ) {
        isGpsLookup = true;
        const rev = await reverseGeocodeCoordinates(latitude, longitude, language);
        locationName = rev.locationName;
        resolvedCity = rev.resolvedCity;
        areaName = rev.areaName;

        if (reverseOnly) {
          res.json({
            locationName,
            resolvedCity,
            areaName,
            coordinates: {
              lat: Math.round(latitude * 10000) / 10000,
              lon: Math.round(longitude * 10000) / 10000,
            },
          });
          return;
        }
      } else {
        res.status(400).json({
          error: isHindi
            ? 'मौसम जानने के लिए शहर का नाम बताएं या स्थान की अनुमति दें।'
            : 'Please provide a city name or allow location access to check live weather.',
        });
        return;
      }

      const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
        String(latitude)
      )}&longitude=${encodeURIComponent(
        String(longitude)
      )}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,weather_code&forecast_days=1&timezone=auto`;

      const weatherResp = await fetch(forecastUrl, { signal: AbortSignal.timeout(8000) });
      if (!weatherResp.ok) {
        console.error('[Weather API] Open-Meteo upstream HTTP error:', weatherResp.status);
        res.status(502).json({
          error: isHindi
            ? 'मौसम API से डेटा प्राप्त नहीं हो सका।'
            : 'Weather API failed to respond.',
        });
        return;
      }

      const weatherJson = (await weatherResp.json()) as {
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          apparent_temperature?: number;
          precipitation?: number;
          weather_code?: number;
          wind_speed_10m?: number;
          wind_direction_10m?: number;
        };
        daily?: {
          temperature_2m_max?: Array<number | null>;
          temperature_2m_min?: Array<number | null>;
          precipitation_probability_max?: Array<number | null>;
          precipitation_sum?: Array<number | null>;
          weather_code?: Array<number | null>;
        };
      };

      const cur = weatherJson.current;
      if (!cur || typeof cur.temperature_2m !== 'number') {
        res.status(502).json({
          error: isHindi
            ? 'मौसम डेटा अधूरा प्राप्त हुआ।'
            : 'Incomplete weather data received.',
        });
        return;
      }

      const weatherCode = typeof cur.weather_code === 'number' ? cur.weather_code : -1;
      const windDirDeg =
        typeof cur.wind_direction_10m === 'number' ? cur.wind_direction_10m : null;
      const daily = weatherJson.daily;
      const maxTemp =
        typeof daily?.temperature_2m_max?.[0] === 'number'
          ? daily.temperature_2m_max[0]
          : null;
      const minTemp =
        typeof daily?.temperature_2m_min?.[0] === 'number'
          ? daily.temperature_2m_min[0]
          : null;
      const rainProb =
        typeof daily?.precipitation_probability_max?.[0] === 'number'
          ? daily.precipitation_probability_max[0]
          : null;
      const rainSum =
        typeof daily?.precipitation_sum?.[0] === 'number'
          ? daily.precipitation_sum[0]
          : null;
      const dailyCode =
        typeof daily?.weather_code?.[0] === 'number' ? daily.weather_code[0] : null;

      const todayForecast =
        maxTemp !== null ||
        minTemp !== null ||
        rainProb !== null ||
        rainSum !== null ||
        dailyCode !== null
          ? {
              tempMaxC: maxTemp,
              tempMinC: minTemp,
              precipitationProbabilityMax: rainProb,
              precipitationSumMm: rainSum,
              conditionLabel:
                dailyCode !== null ? describeWmoWeather(dailyCode, language) : null,
            }
          : null;

      res.json({
        locationName,
        resolvedCity,
        areaName,
        coordinates: isGpsLookup
          ? {
              lat: Math.round(latitude * 10000) / 10000,
              lon: Math.round(longitude * 10000) / 10000,
            }
          : null,
        temperatureC: cur.temperature_2m,
        feelsLikeC:
          typeof cur.apparent_temperature === 'number'
            ? cur.apparent_temperature
            : cur.temperature_2m,
        humidityPercent:
          typeof cur.relative_humidity_2m === 'number' ? cur.relative_humidity_2m : null,
        windKmh: typeof cur.wind_speed_10m === 'number' ? cur.wind_speed_10m : null,
        windDirectionDegrees: windDirDeg,
        windDirectionLabel:
          windDirDeg !== null ? formatCompassDirection(windDirDeg, language) : null,
        precipitationMm: typeof cur.precipitation === 'number' ? cur.precipitation : null,
        weatherCode,
        conditionLabel: describeWmoWeather(weatherCode, language),
        todayForecast,
        source: 'Open-Meteo',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Weather fetch failed';
      console.error('Weather /api/weather error:', msg);
      res.status(502).json({
        error: isHindi
          ? 'मौसम की जानकारी प्राप्त करने में नेटवर्क समस्या आई।'
          : 'Network error while fetching live weather data.',
      });
    }
  });

  app.post('/api/phone-lookup', async (req, res) => {
    const body = (req.body ?? {}) as {
      phoneNumber?: string;
      defaultCountry?: string;
      language?: string;
    };
    const language = body.language === 'en-US' ? 'en-US' : 'hi-IN';
    const isHindi = language === 'hi-IN';
    const rawPhone = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : '';
    const defaultCountry = (
      typeof body.defaultCountry === 'string' && /^[A-Z]{2}$/.test(body.defaultCountry)
        ? body.defaultCountry
        : 'IN'
    ) as CountryCode;

    if (!rawPhone) {
      res.status(400).json({
        error: isHindi
          ? 'कृपया जांच के लिए फ़ोन नंबर दर्ज करें (जैसे +91 9876543210)।'
          : 'Please enter a phone number to validate and look up (e.g. +91 9876543210).',
      });
      return;
    }

    const parsed = parsePhoneNumberFromString(rawPhone, defaultCountry);
    if (!parsed) {
      res.status(400).json({
        error: isHindi
          ? 'फ़ोन नंबर का प्रारूप मान्य नहीं है। कृपया देश कोड के साथ नंबर दर्ज करें।'
          : 'Unrecognized phone number format. Include a country code such as +91 or +1.',
      });
      return;
    }

    const isValid = parsed.isValid();
    const isPossible = parsed.isPossible();
    const numberType = parsed.getType() ?? 'UNKNOWN';
    const e164 = parsed.number;

    // Public business / spam lookup ONLY via legitimate configured provider; never expose personal identity or private location
    let publicProvider: string | null = null;
    let carrier: string | null = null;
    let spamRisk: string | null = null;
    let publicNote = '';

    const ipqsKey = process.env.IPQS_API_KEY?.trim();
    const abstractKey = process.env.ABSTRACT_PHONE_API_KEY?.trim();

    if (isValid && ipqsKey) {
      try {
        const ipqsResp = await fetch(
          `https://www.ipqualityscore.com/api/json/phone/${encodeURIComponent(
            ipqsKey
          )}/${encodeURIComponent(e164)}`,
          { signal: AbortSignal.timeout(7000) }
        );
        if (ipqsResp.ok) {
          const data = (await ipqsResp.json()) as {
            success?: boolean;
            carrier?: string;
            line_type?: string;
            fraud_score?: number;
            spammer?: boolean;
            recent_abuse?: boolean;
            VOIP?: boolean;
          };
          if (data.success) {
            publicProvider = 'IPQualityScore';
            carrier = data.carrier || null;
            const highRisk =
              Boolean(data.spammer) ||
              Boolean(data.recent_abuse) ||
              (typeof data.fraud_score === 'number' && data.fraud_score >= 75);
            spamRisk = highRisk
              ? isHindi
                ? `उच्च स्पैम/जोखिम संकेत (स्कोर ${data.fraud_score ?? 'N/A'})`
                : `Elevated spam/risk signal (score ${data.fraud_score ?? 'N/A'})`
              : isHindi
                ? `कम स्पैम जोखिम (स्कोर ${data.fraud_score ?? 0})`
                : `Low spam risk (score ${data.fraud_score ?? 0})`;
            publicNote = data.VOIP
              ? isHindi
                ? 'VoIP / वर्चुअल नंबर'
                : 'VoIP / virtual line detected'
              : isHindi
                ? 'सार्वजनिक कैरियर व स्पैम जांच पूर्ण'
                : 'Public carrier and spam screening completed';
          }
        }
      } catch {
        publicNote = isHindi
          ? 'बाहरी स्पैम सेवा से संपर्क नहीं हो सका।'
          : 'External spam reputation service could not be reached.';
      }
    } else if (isValid && abstractKey) {
      try {
        const absResp = await fetch(
          `https://phonevalidation.abstractapi.com/v1/?api_key=${encodeURIComponent(
            abstractKey
          )}&phone=${encodeURIComponent(e164)}`,
          { signal: AbortSignal.timeout(7000) }
        );
        if (absResp.ok) {
          const data = (await absResp.json()) as {
            carrier?: string;
            type?: string;
          };
          publicProvider = 'AbstractAPI';
          carrier = data.carrier || null;
          publicNote = isHindi
            ? 'सार्वजनिक कैरियर जानकारी प्राप्त हुई (स्पैम स्कोर उपलब्ध नहीं)'
            : 'Public carrier metadata retrieved (spam score not provided by this plan)';
        }
      } catch {
        publicNote = isHindi
          ? 'बाहरी नंबर लुकअप सेवा से संपर्क नहीं हो सका।'
          : 'External phone lookup service could not be reached.';
      }
    } else {
      publicNote = isHindi
        ? 'संरचनात्मक सत्यापन (libphonenumber) पूर्ण। लाइव सार्वजनिक बिज़नेस/स्पैम डेटाबेस जांच के लिए सर्वर पर IPQS_API_KEY या ABSTRACT_PHONE_API_KEY कॉन्फ़िगर होना आवश्यक है। निजी व्यक्तिगत पहचान या लोकेशन कभी प्रदर्शित नहीं की जाती।'
        : 'Structural validation (libphonenumber) completed. Live public business/spam database lookup requires IPQS_API_KEY or ABSTRACT_PHONE_API_KEY on the server. Private personal identity and location are never exposed.';
    }

    res.json({
      isValid,
      isPossible,
      e164,
      international: parsed.formatInternational(),
      national: parsed.formatNational(),
      country: parsed.country ?? 'UNKNOWN',
      countryCallingCode: `+${parsed.countryCallingCode}`,
      numberType,
      publicProvider,
      carrier,
      spamRisk,
      publicNote,
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`J.A.R.V.I.S. server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
