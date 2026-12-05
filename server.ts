
import 'dotenv/config';
import express from 'express';
import { google } from 'googleapis';
import pg from 'pg';

const { Pool } = pg;

const db = new Pool({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: {
    rejectUnauthorized: false
  }
});
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const GROQ_MODEL = 'openai/gpt-oss-20b';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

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
  const base =
    'You are J.A.R.V.I.S., a futuristic, intelligent, polite AI voice assistant. ' +
    'Keep responses concise and natural for spoken playback, normally 1 to 4 sentences. ' +
    'Give detailed steps when requested. Do not use unnecessary markdown. ' +
    'Never claim to perform an action on the phone unless it has actually been performed. ';

  if (language === 'hi-IN') {
    return (
      base +
      'The active language is Hindi. Respond in natural conversational Hindi using Devanagari script. ' +
      'Address the user respectfully. If the user explicitly asks for English, respond in English.'
    );
  }

  return (
    base +
    'The active language is English. Respond in clear, natural English. ' +
    'If the user explicitly asks for Hindi, respond in Hindi.'
  );
}

function friendlyError(
  status: number,
  rawMessage: string,
  language: string
): { status: number; message: string } {
  const isHindi = language === 'hi-IN';

  if (
    rawMessage.includes('GROQ_API_KEY') ||
    rawMessage.includes('invalid_api_key') ||
    rawMessage.includes('Incorrect API key') ||
    status === 401
  ) {
    return {
      status: 503,
      message: isHindi
        ? 'Groq API Key सर्वर पर सेट नहीं है या गलत है। सर्वर की Environment Variables जांचें।'
        : 'Groq API key is missing or invalid. Check the server environment variables.',
    };
  }

  if (status === 429) {
    return {
      status: 429,
      message: isHindi
        ? 'अभी अनुरोध की सीमा पूरी हो गई है। कृपया थोड़ी देर बाद प्रयास करें।'
        : 'Groq rate limit reached. Please wait and try again.',
    };
  }

  if (status === 503 || status === 502) {
    return {
      status,
      message: isHindi
        ? 'AI सेवा अभी उपलब्ध नहीं है। कृपया कुछ देर बाद प्रयास करें।'
        : 'The AI service is temporarily unavailable. Please try again.',
    };
  }

  return {
    status: 500,
    message: isHindi
      ? `JARVIS को उत्तर प्राप्त करने में समस्या आई: ${rawMessage}`
      : `JARVIS could not get a response: ${rawMessage}`,
  };
}

async function generateWithGroq(
  message: string,
  history: IncomingTurn[],
  language: string
): Promise<{ text: string; model: string }> {
  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey || apiKey === 'MY_GROQ_API_KEY') {
    throw new Error('GROQ_API_KEY is not configured on the server.');
  }

  const messages = [
    {
      role: 'system',
      content: buildSystemInstruction(language),
    },
    ...history.map((item) => ({
      role: item.role === 'model' ? 'assistant' : 'user',
      content: item.text,
    })),
    {
      role: 'user',
      content: message,
    },
  ];

  let lastError = 'Unknown Groq error';

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(GROQ_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages,
          reasoning_effort: 'low',
          max_completion_tokens: 1200,
        }),
        signal: AbortSignal.timeout(45000),
      });

      const data = (await response.json()) as {
        choices?: Array<{
          message?: { content?: string | null };
        }>;
        error?: { message?: string };
      };

      if (!response.ok) {
        lastError = data.error?.message || `Groq HTTP ${response.status}`;

        if (
          response.status !== 429 &&
          response.status < 500
        ) {
          const error = new Error(lastError) as Error & { status?: number };
          error.status = response.status;
          throw error;
        }

        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          continue;
        }

        const error = new Error(lastError) as Error & { status?: number };
        error.status = response.status;
        throw error;
      }

      const text = data.choices?.[0]?.message?.content?.trim() || '';

      if (!text) {
        throw new Error('Groq returned an empty response.');
      }

      return {
        text,
        model: GROQ_MODEL,
      };
    } catch (err: unknown) {
      if (
        err instanceof Error &&
        'status' in err &&
        typeof (err as Error & { status?: number }).status === 'number'
      ) {
        throw err;
      }

      lastError = err instanceof Error ? err.message : 'Unknown network error';

      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }

  throw new Error(lastError);
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '1mb' }));
app.get('/api/gmail/db-test', async (_req, res) => {
  try {
    const result = await db.query('SELECT NOW() AS time');
    res.json({ success: true, message: 'Database Connected' });
  } catch (error) {
    console.error('Database error:', error);
    res.status(500).json({ success: false, message: 'Database Connection Failed' });
  }
});
const GOOGLE_REDIRECT_URI =
  process.env.GOOGLE_REDIRECT_URI ||
  'https://krunal-thakor.onrender.com/auth/google/callback';

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI
);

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
    const origin = req.headers.origin;

    if (
      origin &&
      (allowedOrigins.has(origin) ||
        /^https?:\/\/localhost(:\d+)?$/.test(origin) ||
        /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization'
      );
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      groqConfigured: Boolean(
        process.env.GROQ_API_KEY &&
        process.env.GROQ_API_KEY !== 'MY_GROQ_API_KEY'
      ),
      provider: 'Groq',
      model: GROQ_MODEL,
    });
  });

  // JARVIS AI chat
  app.post('/api/chat', async (req, res) => {
    const body = (req.body ?? {}) as ChatRequestBody;
    const message =
      typeof body.message === 'string' ? body.message.trim() : '';

    const language = body.language === 'en-US' ? 'en-US' : 'hi-IN';

    try {
      if (!message) {
        res.status(400).json({
          error:
            language === 'hi-IN'
              ? 'कृपया कोई संदेश या प्रश्न दर्ज करें।'
              : 'Please enter a message or question.',
        });
        return;
      }

      if (message.length > 4000) {
        res.status(400).json({
          error:
            language === 'hi-IN'
              ? 'संदेश बहुत लंबा है। अधिकतम 4000 अक्षर भेजें।'
              : 'Message is too long. Maximum 4000 characters.',
        });
        return;
      }

      const history: IncomingTurn[] = Array.isArray(body.history)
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
              text: item.text.trim().slice(0, 4000),
            }))
        : [];

      const result = await generateWithGroq(message, history, language);

      res.json({
        reply: result.text,
        language,
        model: result.model,
      });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      const errorMessage = error.message || 'Unknown server error';

      console.error('Groq /api/chat error:', errorMessage);

      const friendly = friendlyError(
        error.status || 500,
        errorMessage,
        language
      );

      res.status(friendly.status).json({
        error: friendly.message,
      });
    }
  });

  // Weather descriptions
  function describeWeather(code: number, language: string): string {
    const hi = language === 'hi-IN';

    if (code === 0) return hi ? 'साफ़ आसमान' : 'Clear sky';
    if (code <= 3) return hi ? 'हल्के बादल' : 'Partly cloudy';
    if (code === 45 || code === 48) return hi ? 'कोहरा' : 'Foggy';
    if (code >= 51 && code <= 57) return hi ? 'हल्की फुहार' : 'Drizzle';
    if (code >= 61 && code <= 67) return hi ? 'बारिश' : 'Rain';
    if (code >= 71 && code <= 77) return hi ? 'बर्फ़बारी' : 'Snow';
    if (code >= 80 && code <= 82) return hi ? 'तेज़ बौछारें' : 'Rain showers';
    if (code >= 95) return hi ? 'गरज के साथ बारिश' : 'Thunderstorm';

    return hi ? 'परिवर्तनशील मौसम' : 'Variable conditions';
  }

  function compassDirection(
    degrees: number,
    language: string
  ): string {
    const directionsEn = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const directionsHi = [
      'उत्तर',
      'उत्तर-पूर्व',
      'पूर्व',
      'दक्षिण-पूर्व',
      'दक्षिण',
      'दक्षिण-पश्चिम',
      'पश्चिम',
      'उत्तर-पश्चिम',
    ];

    const normalized = ((degrees % 360) + 360) % 360;
    const index = Math.round(normalized / 45) % 8;
    const label =
      language === 'hi-IN'
        ? directionsHi[index]
        : directionsEn[index];

    return `${label} (${Math.round(normalized)}°)`;
  }

  async function reverseGeocode(
    lat: number,
    lon: number,
    language: string
  ) {
    const fallback = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

    try {
      const acceptLanguage = language === 'hi-IN' ? 'hi,en' : 'en';

      const url =
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2` +
        `&lat=${encodeURIComponent(String(lat))}` +
        `&lon=${encodeURIComponent(String(lon))}` +
        `&zoom=16&accept-language=${acceptLanguage}`;

      const response = await fetch(url, {
        headers: {
          'User-Agent': 'JARVIS-Voice-Assistant/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        return {
          locationName: fallback,
          resolvedCity: null,
          areaName: null,
        };
      }

      const data = (await response.json()) as {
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

      const address = data.address;
      if (!address) {
        return {
          locationName: fallback,
          resolvedCity: null,
          areaName: null,
        };
      }

      const city =
        address.city ||
        address.town ||
        address.municipality ||
        address.state_district ||
        address.village ||
        address.county ||
        address.state ||
        '';

      const area =
        address.neighbourhood ||
        address.suburb ||
        address.quarter ||
        address.city_district ||
        address.residential ||
        address.road ||
        '';

      const parts = [area, city, address.country].filter(Boolean);

      return {
        locationName: parts.join(', ') || fallback,
        resolvedCity: city || null,
        areaName: area || null,
      };
    } catch (error) {
      console.error('Reverse geocoding error:', error);

      return {
        locationName: fallback,
        resolvedCity: null,
        areaName: null,
      };
    }
  }

  // Weather API
  app.get('/api/weather', async (req, res) => {
    const language = req.query.lang === 'en-US' ? 'en-US' : 'hi-IN';
    const isHindi = language === 'hi-IN';

    const city =
      typeof req.query.city === 'string' ? req.query.city.trim() : '';

    let latitude =
      typeof req.query.lat === 'string'
        ? Number(req.query.lat)
        : Number.NaN;

    let longitude =
      typeof req.query.lon === 'string'
        ? Number(req.query.lon)
        : Number.NaN;

    const reverseOnly = req.query.reverseOnly === 'true';

    try {
      let locationName = isHindi
        ? 'आपका वर्तमान स्थान'
        : 'Your current location';

      let resolvedCity: string | null = null;
      let areaName: string | null = null;

      if (city) {
        const geoUrl =
          `https://geocoding-api.open-meteo.com/v1/search?name=` +
          `${encodeURIComponent(city)}&count=1&language=en&format=json`;

        const geoResponse = await fetch(geoUrl, {
          signal: AbortSignal.timeout(10000),
        });

        if (!geoResponse.ok) {
          res.status(502).json({
            error: isHindi
              ? 'शहर खोज सेवा अभी उपलब्ध नहीं है।'
              : 'Geocoding service is unavailable.',
          });
          return;
        }

        const geoData = (await geoResponse.json()) as {
          results?: Array<{
            name: string;
            country?: string;
            latitude: number;
            longitude: number;
          }>;
        };

        const place = geoData.results?.[0];

        if (!place) {
          res.status(404).json({
            error: isHindi
              ? `${city} शहर नहीं मिला।`
              : `Could not find city "${city}".`,
          });
          return;
        }

        latitude = place.latitude;
        longitude = place.longitude;
        resolvedCity = place.name;
        locationName = place.country
          ? `${place.name}, ${place.country}`
          : place.name;
      } else if (
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        latitude >= -90 &&
        latitude <= 90 &&
        longitude >= -180 &&
        longitude <= 180
      ) {
        const place = await reverseGeocode(
          latitude,
          longitude,
          language
        );

        locationName = place.locationName;
        resolvedCity = place.resolvedCity;
        areaName = place.areaName;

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
            : 'Provide a city name or allow location access.',
        });
        return;
      }

      const forecastUrl =
        `https://api.open-meteo.com/v1/forecast?latitude=${latitude}` +
        `&longitude=${longitude}` +
        '&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m' +
        '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,weather_code' +
        '&forecast_days=1&timezone=auto';

      const weatherResponse = await fetch(forecastUrl, {
        signal: AbortSignal.timeout(10000),
      });

      if (!weatherResponse.ok) {
        res.status(502).json({
          error: isHindi
            ? 'मौसम API से डेटा प्राप्त नहीं हुआ।'
            : 'Weather API did not return data.',
        });
        return;
      }

      const weather = (await weatherResponse.json()) as {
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
          temperature_2m_max?: number[];
          temperature_2m_min?: number[];
          precipitation_probability_max?: number[];
          precipitation_sum?: number[];
          weather_code?: number[];
        };
      };

      const current = weather.current;
      const daily = weather.daily;

      if (!current || typeof current.temperature_2m !== 'number') {
        res.status(502).json({
          error: isHindi
            ? 'मौसम डेटा अधूरा प्राप्त हुआ।'
            : 'Incomplete weather data received.',
        });
        return;
      }

      const code = current.weather_code ?? -1;
      const dailyCode = daily?.weather_code?.[0] ?? code;

      res.json({
        locationName,
        resolvedCity,
        areaName,
        coordinates: {
          lat: latitude,
          lon: longitude,
        },
        current: {
          temperature: current.temperature_2m,
          humidity: current.relative_humidity_2m ?? null,
          feelsLike: current.apparent_temperature ?? null,
          precipitation: current.precipitation ?? null,
          weatherCode: code,
          condition: describeWeather(code, language),
          windSpeed: current.wind_speed_10m ?? null,
          windDirection: current.wind_direction_10m == null
            ? null
            : compassDirection(current.wind_direction_10m, language),
        },
        today: {
          maxTemp: daily?.temperature_2m_max?.[0] ?? null,
          minTemp: daily?.temperature_2m_min?.[0] ?? null,
          precipitationProbability:
            daily?.precipitation_probability_max?.[0] ?? null,
          precipitation: daily?.precipitation_sum?.[0] ?? null,
          weatherCode: dailyCode,
          condition: describeWeather(dailyCode, language),
        },
      });
    } catch (error) {
      console.error('Weather API error:', error);

      res.status(500).json({
        error: isHindi
          ? 'मौसम की जानकारी प्राप्त करने में समस्या आई।'
          : 'Unable to retrieve weather information.',
      });
    }
  });

  // Development server / Production static files
  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
      },
      appType: 'spa',
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');

    app.use(express.static(distDir));

    app.use((_req, res) => {
      const indexPath = path.join(distDir, 'index.html');

      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`J.A.R.V.I.S. server listening on port ${PORT}`);
    console.log(`AI provider: Groq (${GROQ_MODEL})`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
