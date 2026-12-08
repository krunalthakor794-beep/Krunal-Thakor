
import 'dotenv/config';
import express from 'express';
import { google } from 'googleapis';
import pg from 'pg';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const { Pool } = pg;
const app = express();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const GROQ_MODEL = 'openai/gpt-oss-20b';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

app.use(express.json({ limit: '10mb' }));

// --------------------------------------------------
// DATABASE
// --------------------------------------------------

const db = process.env.SUPABASE_DB_URL
  ? new Pool({
      connectionString: process.env.SUPABASE_DB_URL,
      ssl: { rejectUnauthorized: false },
      max: 5,
    })
  : null;

// --------------------------------------------------
// SESSION AND COOKIE SECURITY
// --------------------------------------------------

const SESSION_SECRET = process.env.SESSION_SECRET || '';

function signValue(value: string): string {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(value)
    .digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const first = Buffer.from(a);
  const second = Buffer.from(b);

  return (
    first.length === second.length &&
    crypto.timingSafeEqual(first, second)
  );
}

function getCookie(req: express.Request, name: string): string {
  const cookies = req.headers.cookie || '';

  const item = cookies
    .split(';')
    .map(value => value.trim())
    .find(value => value.startsWith(`${name}=`));

  return item
    ? decodeURIComponent(item.slice(name.length + 1))
    : '';
}

function setCookie(
  res: express.Response,
  name: string,
  value: string,
  maxAge: number
) {
  res.cookie(name, value, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    maxAge,
    path: '/',
  });
}

function createSession(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      email,
      created: Date.now(),
    })
  ).toString('base64url');

  return `${payload}.${signValue(payload)}`;
}

function getSessionEmail(req: express.Request): string | null {
  if (!SESSION_SECRET) return null;

  const authorization = req.headers.authorization || '';
  const bearer = authorization.startsWith('Bearer ')
    ? authorization.slice(7).trim()
    : '';
  const token = bearer || getCookie(req, 'jarvis_session');
  const parts = token.split('.');

  if (parts.length !== 2) return null;

  const [payload, signature] = parts;

  if (!safeEqual(signValue(payload), signature)) {
    return null;
  }

  try {
    const session = JSON.parse(
      Buffer.from(payload, 'base64url').toString()
    );

    if (
      !session.email ||
      !session.created ||
      Date.now() - session.created > 7 * 24 * 60 * 60 * 1000
    ) {
      return null;
    }

    return String(session.email);
  } catch {
    return null;
  }
}

function requireGmailLogin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const email = getSessionEmail(req);

  if (!email) {
    return res.status(401).json({
      success: false,
      error: 'Please login to Gmail first.',
    });
  }

  (req as any).gmailEmail = email;
  next();
}

// --------------------------------------------------
// CORS
// --------------------------------------------------

const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);

const appOrigin = (() => {
  try {
    return process.env.APP_URL
      ? new URL(process.env.APP_URL).origin
      : '';
  } catch {
    return '';
  }
})();

const allowedOrigins = new Set([
  'https://localhost',
  'http://localhost',
  'http://localhost:3000',
  'capacitor://localhost',
  appOrigin,
  ...configuredOrigins,
].filter(Boolean));

app.use((req, res, next) => {
  const origin = req.headers.origin;

  const allowed =
    !origin ||
    allowedOrigins.has(origin) ||
    /^https?:\/\/localhost(:\d+)?$/.test(origin) ||
    /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin);

  if (origin && allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }

  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization'
  );
  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET, POST, OPTIONS'
  );

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
});

// --------------------------------------------------
// JARVIS AI
// --------------------------------------------------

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
    'You are J.A.R.V.I.S., a futuristic, intelligent and polite AI voice assistant. ' +
    'Keep responses concise and natural for spoken playback, normally 1 to 4 sentences. ' +
    'Give detailed steps when requested. Do not use unnecessary markdown. ' +
    'Never claim to perform an action on the phone unless it has actually been performed. ' +
    'CRITICAL EMAIL ACCURACY RULE: Never invent, guess, autocomplete, or fabricate an email address, sender identity, message, or Gmail search result. Never present placeholder addresses such as name@example.com or kunal.thakor@example.com as real. You do not have direct access to your Gmail through this chat model. Only state an email address or email detail when it is explicitly present in verified Gmail API data supplied in the current request or conversation. If no verified Gmail result is available, clearly say that you cannot verify it and direct the user to use the JARVIS Gmail search feature. Do not infer an address from a contact name. ';

  if (language === 'hi-IN') {
    return base +
      'Respond in natural conversational Hindi using Devanagari script. ' +
      'Address the user respectfully. If asked for English, use English.';
  }

  return base +
    'Respond in clear natural English. If asked for Hindi, use Hindi.';
}

function friendlyError(
  status: number,
  rawMessage: string,
  language: string
) {
  const hindi = language === 'hi-IN';

  if (
    rawMessage.includes('GROQ_API_KEY') ||
    rawMessage.includes('invalid_api_key') ||
    status === 401
  ) {
    return {
      status: 503,
      message: hindi
        ? 'Groq API Key सर्वर पर सेट नहीं है या गलत है।'
        : 'Groq API key is missing or invalid.',
    };
  }

  if (status === 429) {
    return {
      status: 429,
      message: hindi
        ? 'अभी अनुरोध की सीमा पूरी हो गई है। थोड़ी देर बाद प्रयास करें।'
        : 'Rate limit reached. Please try again later.',
    };
  }

  if (status === 502 || status === 503) {
    return {
      status,
      message: hindi
        ? 'AI सेवा अभी उपलब्ध नहीं है। बाद में प्रयास करें।'
        : 'AI service is temporarily unavailable.',
    };
  }

  return {
    status: 500,
    message: hindi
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
    ...history.map(item => ({
      role: item.role === 'model' ? 'assistant' : 'user',
      content: item.text,
    })),
    {
      role: 'user',
      content: message,
    },
  ];

  let lastError = 'Unknown Groq error';

  for (let attempt = 1; attempt <= 2; attempt++) {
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

      const data: any = await response.json();

      if (!response.ok) {
        lastError = data.error?.message || `Groq HTTP ${response.status}`;

        const error: any = new Error(lastError);
        error.status = response.status;
        throw error;
      }

      const text = data.choices?.[0]?.message?.content?.trim();

      if (!text) {
        throw new Error('Groq returned an empty response.');
      }

      return {
        text,
        model: GROQ_MODEL,
      };
    } catch (error: any) {
      if (error.status) throw error;

      lastError = error.message || 'Unknown network error';

      if (attempt < 2) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  }

  throw new Error(lastError);
}

app.post('/api/chat', async (req, res) => {
  const body = (req.body || {}) as ChatRequestBody;
  const message =
    typeof body.message === 'string'
      ? body.message.trim()
      : '';

  const language =
    body.language === 'en-US' ? 'en-US' : 'hi-IN';

  if (!message) {
    return res.status(400).json({
      error: language === 'hi-IN'
        ? 'कृपया कोई संदेश या प्रश्न दर्ज करें।'
        : 'Please enter a message or question.',
    });
  }

  if (message.length > 4000) {
    return res.status(400).json({
      error: language === 'hi-IN'
        ? 'संदेश बहुत लंबा है।'
        : 'Message is too long.',
    });
  }

  const history: IncomingTurn[] = Array.isArray(body.history)
    ? body.history
        .slice(-12)
        .filter(
          (item): item is IncomingTurn =>
            Boolean(item) &&
            (item.role === 'user' || item.role === 'model') &&
            typeof item.text === 'string'
        )
        .map(item => ({
          role: item.role,
          text: item.text.trim().slice(0, 4000),
        }))
    : [];

  try {
    const result = await generateWithGroq(
      message,
      history,
      language
    );

    res.json({
      reply: result.text,
      language,
      model: result.model,
    });
  } catch (error: any) {
    console.error('Groq chat error:', error);

    const friendly = friendlyError(
      error.status || 500,
      error.message || 'Unknown server error',
      language
    );

    res.status(friendly.status).json({
      error: friendly.message,
    });
  }
});


// --------------------------------------------------
// PRODUCT PHOTO SCANNER (VISION + EXPIRY CHECK)
// --------------------------------------------------

app.post('/api/product/scan', async (req, res) => {
  const language = req.body?.language === 'en-US' ? 'en-US' : 'hi-IN';
  const imageData = typeof req.body?.imageData === 'string' ? req.body.imageData : '';

  if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(imageData)) {
    return res.status(400).json({
      success: false,
      error: language === 'hi-IN' ? 'कृपया JPG, PNG या WebP प्रोडक्ट फोटो चुनें।' : 'Please select a JPG, PNG, or WebP product photo.',
    });
  }

  if (imageData.length > 9_000_000) {
    return res.status(413).json({
      success: false,
      error: language === 'hi-IN' ? 'फोटो बहुत बड़ी है। कृपया छोटी फोटो लें।' : 'Image is too large. Please use a smaller photo.',
    });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      success: false,
      error: language === 'hi-IN' ? 'AI सेवा की API key उपलब्ध नहीं है।' : 'AI service API key is unavailable.',
    });
  }

  try {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const prompt = language === 'hi-IN'
      ? `आप J.A.R.V.I.S. Product Scanner हैं। आज भारत की तारीख ${today} है। केवल इसी अपलोड की गई फोटो में साफ़ दिखने वाली जानकारी पढ़ें। पहले जाँचें कि फोटो में वास्तव में कौन-सा उत्पाद दिख रहा है; अस्पष्ट होने पर नाम न गढ़ें। ब्रांड, उत्पाद/वेरिएंट, श्रेणी, नेट मात्रा, MRP, Mfd/पैकिंग तारीख, छपी हुई Expiry Date और छपी हुई Best Before अवधि अलग-अलग बताएं। हर तारीख के साथ पैकेट पर दिखने वाला ठीक वही टेक्स्ट लिखें; जो साफ़ न पढ़े उसे "स्पष्ट नहीं" लिखें। महत्वपूर्ण अनिवार्य वैधता नियम: केवल Mfd/निर्माण तारीख होने से उत्पाद को "अभी वैध", "नया" या "उपयोग के लिए उपयुक्त" कभी घोषित न करें। "अभी वैध" तभी कहें जब फोटो में स्पष्ट Expiry Date हो और वह आज या भविष्य की हो, अथवा स्पष्ट Best Before अवधि और उससे गणना के लिए स्पष्ट Mfd/पैकिंग तारीख दोनों पढ़ी जा सकें। "एक्सपायर" तभी कहें जब यही स्पष्ट छपी जानकारी गणना से साबित करे कि तारीख बीत चुकी है। यदि Expiry Date और Best Before अवधि दोनों नहीं दिखतीं, या कोई जरूरी तारीख अस्पष्ट/कटी/विरोधाभासी है, तो वैधता का निष्कर्ष न दें; ठीक यह कहें: "वैधता की पुष्टि नहीं की जा सकती—पैकेट पर Expiry Date या Best Before अवधि स्पष्ट नहीं दिख रही।" भविष्य की Mfd तारीख, आज से नई तारीख, पैकेट की सील, TOKEN INSIDE या उत्पाद के सामान्य शेल्फ-लाइफ के आधार पर अनुमान न लगाएं। फोटो में मौजूद न होने वाली जानकारी न जोड़ें। उत्पाद की सुरक्षा/गुणवत्ता की गारंटी न दें। संक्षिप्त हिंदी में उत्तर दें।`
      : `You are J.A.R.V.I.S. Product Scanner. Today's date in India is ${today}. Read only information clearly visible in this exact uploaded photo. First verify what product is actually pictured; do not invent a product identity if unclear. Report brand, product/variant, category, net quantity, MRP, printed Mfd/packed date, printed Expiry Date, and printed Best Before duration separately. Quote the exact visible date text; mark unclear text as "unclear". Mandatory validity rule: an Mfd/manufacturing date alone must NEVER be used to declare a product "still valid", "new", or "suitable to use". Say "still within date" only if a clearly visible printed Expiry Date is today or later, OR both a clearly visible Best Before duration and the clear Mfd/packed date needed to calculate it are present. Say "expired" only when that clearly printed information proves the date has passed. If neither Expiry Date nor Best Before duration is visible, or any required date is unclear/cropped/contradictory, do not give a validity verdict; say exactly: "Validity cannot be confirmed—the package's Expiry Date or Best Before duration is not clearly visible." Never infer from a future/new Mfd date, package seal, TOKEN INSIDE, or typical shelf life. Never add details not visible in the photo. Do not guarantee product safety or quality. Reply concisely.`;

    const response = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'qwen/qwen3.8-27b',
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: imageData } },
          ],
        }],
        temperature: 0.1,
        max_completion_tokens: 900,
      }),
      signal: AbortSignal.timeout(60000),
    });

    const data: any = await response.json();
    if (!response.ok) {
      console.error('Product vision API error:', data);
      return res.status(response.status === 429 ? 429 : 502).json({
        success: false,
        error: language === 'hi-IN' ? 'फोटो की जाँच अभी नहीं हो सकी। थोड़ी देर बाद फिर प्रयास करें।' : 'Could not analyze the photo right now. Please try again.',
      });
    }

    let analysis = data.choices?.[0]?.message?.content?.trim();
    if (!analysis) throw new Error('Vision model returned an empty result.');

    // Deterministic validity check: do not let the vision model invent the date arithmetic.
    // Apply this only when BOTH Mfd (MM/YYYY) and Best Before (N months) are explicitly present in its extraction.
    const mfdMatch = analysis.match(/\\bMfd\\b[^\\n:：]{0,45}[:：]?\\s*(0?[1-9]|1[0-2])[\\/-](20\\d{2})/i)
      || analysis.match(/निर्माण(?:\s*\/\s*पैकिंग)?\s*तारीख[^\\n:：]{0,30}[:：]?\\s*(0?[1-9]|1[0-2])[\\/-](20\\d{2})/i);
    const bestBeforeMatch = analysis.match(/Best\\s*Before(?:\\s*(?:अवधि|duration))?[^\\n]{0,60}?(\\d{1,3})\\s*(?:months?|महीने|माह)/i)
      || analysis.match(/बेस्ट\\s*बिफोर[^\\n]{0,50}?(\\d{1,3})\\s*(?:महीने|माह)/i);

    if (mfdMatch && bestBeforeMatch) {
      const mfdMonth = Number(mfdMatch[1]);
      const mfdYear = Number(mfdMatch[2]);
      const durationMonths = Number(bestBeforeMatch[1]);
      if (durationMonths > 0 && durationMonths <= 240) {
        const expiryMonthIndex = (mfdYear * 12) + (mfdMonth - 1) + durationMonths;
        const expiryYear = Math.floor(expiryMonthIndex / 12);
        const expiryMonth = (expiryMonthIndex % 12) + 1;
        const lastDay = new Date(Date.UTC(expiryYear, expiryMonth, 0)).getUTCDate();
        const expiryEnd = `${expiryYear}-${String(expiryMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        const isExpired = expiryEnd < today;

        const automaticVerdict = language === 'hi-IN'
          ? `\\n\\n**JARVIS की स्वचालित तारीख जाँच:** Mfd ${String(mfdMonth).padStart(2, '0')}/${mfdYear} + Best Before ${durationMonths} महीने = ${String(expiryMonth).padStart(2, '0')}/${expiryYear} के अंतिम दिन तक (${expiryEnd})। आज की तारीख ${today} है। ${isExpired ? '**Best Before अवधि समाप्त हो चुकी है।**' : '**Best Before अवधि अभी समाप्त नहीं हुई है।**'}`
          : `\\n\\n**JARVIS automatic date check:** Mfd ${String(mfdMonth).padStart(2, '0')}/${mfdYear} + Best Before ${durationMonths} months = through the last day of ${String(expiryMonth).padStart(2, '0')}/${expiryYear} (${expiryEnd}). Today's date is ${today}. ${isExpired ? '**The Best Before period has ended.**' : '**The Best Before period has not ended yet.**'}`;

        analysis += automaticVerdict;
      }
    }

    return res.json({ success: true, analysis, checkedDate: today });
  } catch (error: any) {
    console.error('Product scan error:', error);
    return res.status(502).json({
      success: false,
      error: language === 'hi-IN' ? 'फोटो की जाँच में समस्या आई। दोबारा प्रयास करें।' : 'There was a problem analyzing the photo. Please try again.',
    });
  }
});

// --------------------------------------------------
// HEALTH AND DATABASE TEST
// --------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'JARVIS',
    provider: 'Groq',
    model: GROQ_MODEL,
    groqConfigured: Boolean(process.env.GROQ_API_KEY),
    databaseConfigured: Boolean(db),
    gmailConfigured: Boolean(
      process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_REDIRECT_URI &&
      SESSION_SECRET
    ),
  });
});

app.get('/api/gmail/db-test', async (_req, res) => {
  if (!db) {
    return res.status(503).json({
      success: false,
      message: 'SUPABASE_DB_URL is missing.',
    });
  }

  try {
    await db.query('SELECT NOW() AS time');

    res.json({
      success: true,
      message: 'Database Connected',
    });
  } catch (error) {
    console.error('Database error:', error);

    res.status(500).json({
      success: false,
      message: 'Database Connection Failed',
    });
  }
});

// --------------------------------------------------
// WEATHER
// --------------------------------------------------

function describeWeather(code: number, language: string): string {
  const hindi = language === 'hi-IN';

  if (code === 0) return hindi ? 'साफ़ आसमान' : 'Clear sky';
  if (code <= 3) return hindi ? 'हल्के बादल' : 'Partly cloudy';
  if (code === 45 || code === 48) return hindi ? 'कोहरा' : 'Fog';
  if (code >= 51 && code <= 57) return hindi ? 'हल्की फुहार' : 'Drizzle';
  if (code >= 61 && code <= 67) return hindi ? 'बारिश' : 'Rain';
  if (code >= 71 && code <= 77) return hindi ? 'बर्फ़बारी' : 'Snow';
  if (code >= 80 && code <= 82) return hindi ? 'बारिश की बौछारें' : 'Rain showers';
  if (code >= 95) return hindi ? 'गरज के साथ बारिश' : 'Thunderstorm';

  return hindi ? 'परिवर्तनशील मौसम' : 'Variable conditions';
}

function compassDirection(
  degrees: number,
  language: string
): string {
  const english = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const hindi = [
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
  const label = language === 'hi-IN' ? hindi[index] : english[index];

  return `${label} (${Math.round(normalized)}°)`;
}

async function reverseGeocode(
  lat: number,
  lon: number,
  language: string
) {
  const fallback = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=16&accept-language=${language === 'hi-IN' ? 'hi,en' : 'en'}`,
      {
        headers: {
          'User-Agent': 'JARVIS-Voice-Assistant/1.0',
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!response.ok) {
      return {
        locationName: fallback,
        resolvedCity: null,
        areaName: null,
      };
    }

    const data: any = await response.json();
    const address = data.address || {};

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

    const locationName = [
      area,
      city,
      address.country,
    ].filter(Boolean).join(', ') || fallback;

    return {
      locationName,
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

app.get('/api/weather', async (req, res) => {
  const language =
    req.query.lang === 'en-US' ? 'en-US' : 'hi-IN';

  const hindi = language === 'hi-IN';

  const city =
    typeof req.query.city === 'string'
      ? req.query.city.trim()
      : '';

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
    let locationName = hindi
      ? 'आपका वर्तमान स्थान'
      : 'Your current location';

    let resolvedCity: string | null = null;
    let areaName: string | null = null;

    if (city) {
      const geoResponse = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
        { signal: AbortSignal.timeout(10000) }
      );

      if (!geoResponse.ok) {
        return res.status(502).json({
          error: 'Geocoding service is unavailable.',
        });
      }

      const geoData: any = await geoResponse.json();
      const place = geoData.results?.[0];

      if (!place) {
        return res.status(404).json({
          error: hindi ? 'शहर नहीं मिला।' : 'City not found.',
        });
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
        return res.json({
          locationName,
          resolvedCity,
          areaName,
          coordinates: { lat: latitude, lon: longitude },
        });
      }
    } else {
      return res.status(400).json({
        error: hindi
          ? 'शहर का नाम बताएं या स्थान की अनुमति दें।'
          : 'Provide a city or location coordinates.',
      });
    }

    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}` +
      `&longitude=${longitude}` +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m' +
      '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,weather_code' +
      '&forecast_days=1&timezone=auto';

    // Open-Meteo's public forecast API is api.open-meteo.com.
    // customer-api.open-meteo.com requires a customer API key, so do not use it as a public fallback.
    let weatherResponse: Response | null = null;
    let lastWeatherError = '';

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        weatherResponse = await fetch(
          forecastUrl,
          { signal: AbortSignal.timeout(25000) }
        );
        if (weatherResponse.ok) break;

        lastWeatherError = await weatherResponse.text().catch(() => '');
        console.error('Open-Meteo forecast response error:', {
          attempt,
          status: weatherResponse.status,
          body: lastWeatherError.slice(0, 1000),
        });
      } catch (fetchError: any) {
        lastWeatherError = fetchError?.message || String(fetchError);
        console.error('Open-Meteo forecast network error:', {
          attempt,
          error: lastWeatherError,
        });
      }

      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
    }

    if (!weatherResponse?.ok) {
      return res.status(502).json({
        error: hindi
          ? 'मौसम सेवा से कनेक्शन नहीं हो पा रहा। कृपया थोड़ी देर बाद फिर प्रयास करें।'
          : 'Could not connect to the weather service. Please try again shortly.',
        details: lastWeatherError.slice(0, 300),
      });
    }

    const weather: any = await weatherResponse.json();
    const current = weather.current;
    const daily = weather.daily;

    if (!current || typeof current.temperature_2m !== 'number') {
      return res.status(502).json({
        error: 'Incomplete weather data.',
      });
    }

    const code = current.weather_code ?? -1;

    const conditionLabel = describeWeather(code, language);
    const windDirectionLabel = current.wind_direction_10m == null
      ? null
      : compassDirection(current.wind_direction_10m, language);
    const maxTemp = daily?.temperature_2m_max?.[0] ?? null;
    const minTemp = daily?.temperature_2m_min?.[0] ?? null;
    const rainProbability = daily?.precipitation_probability_max?.[0] ?? null;
    const dailyCondition = describeWeather(
      daily?.weather_code?.[0] ?? code,
      language
    );

    res.json({
      // Fields used by the current weather skill UI.
      locationName,
      resolvedCity,
      areaName,
      coordinates: { lat: latitude, lon: longitude },
      temperatureC: current.temperature_2m,
      feelsLikeC: current.apparent_temperature ?? null,
      humidityPercent: current.relative_humidity_2m ?? null,
      windKmh: current.wind_speed_10m ?? null,
      windDirectionDegrees: current.wind_direction_10m ?? null,
      windDirectionLabel,
      precipitationMm: current.precipitation ?? null,
      weatherCode: code,
      conditionLabel,
      todayForecast: {
        tempMaxC: maxTemp,
        tempMinC: minTemp,
        precipitationProbabilityMax: rainProbability,
        precipitationSumMm: daily?.precipitation_sum?.[0] ?? null,
        conditionLabel: dailyCondition,
      },
      source: 'Open-Meteo',
      // Keep legacy fields for any older UI consumers.
      current: {
        temperature: current.temperature_2m,
        humidity: current.relative_humidity_2m ?? null,
        feelsLike: current.apparent_temperature ?? null,
        precipitation: current.precipitation ?? null,
        weatherCode: code,
        condition: conditionLabel,
        windSpeed: current.wind_speed_10m ?? null,
        windDirection: windDirectionLabel,
      },
      today: {
        maxTemp,
        minTemp,
        precipitationProbability: rainProbability,
        precipitation: daily?.precipitation_sum?.[0] ?? null,
        condition: dailyCondition,
      },
    });
  } catch (error: any) {
    console.error('Weather error:', error);

    res.status(500).json({
      error: error.message || 'Weather service error.',
    });
  }
});

// --------------------------------------------------
// GOOGLE OAUTH
// --------------------------------------------------

const GOOGLE_REDIRECT_URI =
  process.env.GOOGLE_REDIRECT_URI ||
  'https://krunal-thakor.onrender.com/auth/google/callback';

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI
);

function gmailSetupReady() {
  return Boolean(
    db &&
    SESSION_SECRET &&
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET
  );
}

const mobileAuthCodes = new Map<string, { email: string; expiresAt: number }>();

app.post('/api/gmail/mobile-exchange', (req, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const entry = mobileAuthCodes.get(code);
  if (!entry || entry.expiresAt < Date.now()) {
    mobileAuthCodes.delete(code);
    return res.status(401).json({ success: false, error: 'Google login handoff expired. Please connect again.' });
  }
  mobileAuthCodes.delete(code);
  return res.json({
    success: true,
    token: createSession(entry.email),
    email: entry.email,
  });
});

app.get('/auth/google', (req, res) => {
  if (!gmailSetupReady()) {
    return res.status(503).send(
      'Gmail setup incomplete. Check database, Google credentials and SESSION_SECRET.'
    );
  }

  const isAndroid = req.query.platform === 'android';
  setCookie(res, 'jarvis_oauth_platform', isAndroid ? 'android' : 'web', 10 * 60 * 1000);
  const state = crypto.randomBytes(24).toString('hex');
  const signature = signValue(state);

  setCookie(
    res,
    'jarvis_oauth_state',
    `${state}.${signature}`,
    10 * 60 * 1000
  );

  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    state,
    scope: [
      'openid',
      'email',
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.send',
    ],
  });

  res.redirect(url);
});

app.get('/auth/google/callback', async (req, res) => {
  try {
    if (!gmailSetupReady() || !db) {
      return res.status(503).send('Gmail setup is incomplete.');
    }
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const savedState = getCookie(req, 'jarvis_oauth_state');

    res.clearCookie('jarvis_oauth_state', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
    const isAndroid = getCookie(req, 'jarvis_oauth_platform') === 'android';
    res.clearCookie('jarvis_oauth_platform', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });

    const stateParts = savedState.split('.');
    const savedValue = stateParts[0] || '';
    const savedSignature = stateParts[1] || '';

    if (
      !code ||
      !state ||
      !savedValue ||
      !savedSignature ||
      !safeEqual(state, savedValue) ||
      !safeEqual(signValue(savedValue), savedSignature)
    ) {
      return res.status(400).send('Google login verification failed.');
    }

    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const oauth2 = google.oauth2({
      auth: oauth2Client,
      version: 'v2',
    });

    const profile = await oauth2.userinfo.get();
    const email = profile.data.email;

    if (!email) {
      return res.status(400).send('Could not identify Google account.');
    }

    const existing = await db.query(
      'SELECT refresh_token FROM public.jarvis_gmail_tokens WHERE user_id = $1',
      [email]
    );

    const refreshToken =
      tokens.refresh_token || existing.rows[0]?.refresh_token;

    if (!refreshToken) {
      return res.status(400).send(
        'Google did not return a refresh token. Please login again.'
      );
    }

    await db.query(
      `INSERT INTO public.jarvis_gmail_tokens
       (user_id, refresh_token, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (user_id)
       DO UPDATE SET
         refresh_token = EXCLUDED.refresh_token,
         updated_at = NOW()`,
      [email, refreshToken]
    );

    setCookie(
      res,
      'jarvis_session',
      createSession(email),
      7 * 24 * 60 * 60 * 1000
    );

    if (isAndroid) {
      const handoffCode = crypto.randomBytes(32).toString('hex');
      mobileAuthCodes.set(handoffCode, {
        email,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
      return res.redirect(
        `com.jarvis.voiceassistant://oauth/callback?code=${handoffCode}`
      );
    }

    res.redirect(process.env.APP_URL || '/');
  } catch (error) {
    console.error('Google OAuth callback error:', error);
    res.status(500).send('Gmail login failed. Please check Render logs.');
  }
});


async function getGmailClient(email: string) {
  if (!db) {
    throw new Error('Database is not configured.');
  }

  const result = await db.query(
    'SELECT refresh_token FROM public.jarvis_gmail_tokens WHERE user_id = $1',
    [email]
  );

  const refreshToken = result.rows[0]?.refresh_token;

  if (!refreshToken) {
    throw new Error('Gmail account is not connected.');
  }

  const client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI
  );

  client.setCredentials({
    refresh_token: refreshToken,
  });

  return google.gmail({
    version: 'v1',
    auth: client,
  });
}

app.get(
  '/api/gmail/status',
  requireGmailLogin,
  async (req, res) => {
    try {
      const email = (req as any).gmailEmail;
      const gmail = await getGmailClient(email);

      const profile = await gmail.users.getProfile({
        userId: 'me',
      });

      res.json({
        success: true,
        connected: true,
        email: profile.data.emailAddress || email,
      });
    } catch (error: any) {
      console.error('Gmail status error:', error);

      res.status(500).json({
        success: false,
        error: error.message || 'Could not check Gmail status.',
      });
    }
  }
);

app.get(
  '/api/gmail/search',
  requireGmailLogin,
  async (req, res) => {
    try {
      const email = (req as any).gmailEmail;

      const query =
        typeof req.query.q === 'string'
          ? req.query.q.slice(0, 500)
          : 'in:inbox';

      const maxResults = Math.min(
        Math.max(Number(req.query.maxResults) || 10, 1),
        50
      );

      const gmail = await getGmailClient(email);

      const result = await gmail.users.messages.list({
        userId: 'me',
        q: query,
        maxResults,
      });

      const messages = result.data.messages || [];

      const items = await Promise.all(
        messages.map(async item => {
          const message = await gmail.users.messages.get({
            userId: 'me',
            id: item.id!,
            format: 'metadata',
            metadataHeaders: [
              'From',
              'To',
              'Subject',
              'Date',
            ],
          });

          const headers = message.data.payload?.headers || [];

          const header = (name: string) =>
            headers.find(
              h => h.name?.toLowerCase() === name.toLowerCase()
            )?.value || '';

          return {
            id: item.id,
            threadId: item.threadId,
            from: header('From'),
            to: header('To'),
            subject: header('Subject'),
            date: header('Date'),
            snippet: message.data.snippet || '',
          };
        })
      );

      res.json({
        success: true,
        count: items.length,
        messages: items,
      });
    } catch (error: any) {
      console.error('Gmail search error:', error);

      res.status(500).json({
        success: false,
        error: error.message || 'Gmail search failed.',
      });
    }
  }
);


function decodeEmailBody(data?: string | null): string {
  if (!data) return '';

  return Buffer.from(
    data.replace(/-/g, '+').replace(/_/g, '/'),
    'base64'
  ).toString('utf8');
}

function findBody(part: any, mimeType: string): string {
  if (!part) return '';

  if (
    part.mimeType === mimeType &&
    part.body?.data
  ) {
    return decodeEmailBody(part.body.data);
  }

  for (const child of part.parts || []) {
    const found = findBody(child, mimeType);
    if (found) return found;
  }

  return '';
}

app.get(
  '/api/gmail/read/:id',
  requireGmailLogin,
  async (req, res) => {
    try {
      const email = (req as any).gmailEmail;
      const id = String(req.params.id || '');

      if (!id) {
        return res.status(400).json({
          success: false,
          error: 'Email ID is required.',
        });
      }

      const gmail = await getGmailClient(email);

      const result = await gmail.users.messages.get({
        userId: 'me',
        id,
        format: 'full',
      });

      const payload = result.data.payload;
      const headers = payload?.headers || [];

      const header = (name: string) =>
        headers.find(
          h => h.name?.toLowerCase() === name.toLowerCase()
        )?.value || '';

      const htmlBody = findBody(payload, 'text/html');
      const textBody =
        findBody(payload, 'text/plain') ||
        result.data.snippet ||
        '';

      res.json({
        success: true,
        email: {
          id,
          threadId: result.data.threadId,
          from: header('From'),
          to: header('To'),
          subject: header('Subject'),
          date: header('Date'),
          body: textBody.slice(0, 30000),
          htmlBody: htmlBody.slice(0, 60000),
          snippet: result.data.snippet || '',
        },
      });
    } catch (error: any) {
      console.error('Gmail read error:', error);

      res.status(500).json({
        success: false,
        error: error.message || 'Could not read email.',
      });
    }
  }
);

app.post(
  '/api/gmail/send',
  requireGmailLogin,
  async (req, res) => {
    try {
      const email = (req as any).gmailEmail;

      const to = String(req.body?.to || '').trim();
      const subject = String(req.body?.subject || '').trim();
      const body = String(req.body?.body || '').trim();
      const confirmed = req.body?.confirmed === true;

      if (!confirmed) {
        return res.status(400).json({
          success: false,
          error: 'User confirmation is required before sending.',
        });
      }

      if (
        !to ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ||
        !subject ||
        !body
      ) {
        return res.status(400).json({
          success: false,
          error: 'Valid recipient, subject and body are required.',
        });
      }

      if (
        to.length > 320 ||
        subject.length > 500 ||
        body.length > 20000
      ) {
        return res.status(400).json({
          success: false,
          error: 'Email content is too long.',
        });
      }

      const gmail = await getGmailClient(email);

      const rawMessage = [
        `To: ${to}`,
        `Subject: ${subject.replace(/[\r\n]/g, ' ')}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset="UTF-8"',
        'Content-Transfer-Encoding: 8bit',
        '',
        body,
      ].join('\r\n');

      const raw = Buffer.from(rawMessage).toString('base64url');

      const sent = await gmail.users.messages.send({
        userId: 'me',
        requestBody: { raw },
      });

      res.json({
        success: true,
        message: 'Email sent successfully.',
        id: sent.data.id,
        threadId: sent.data.threadId,
      });
    } catch (error: any) {
      console.error('Gmail send error:', error);

      res.status(500).json({
        success: false,
        error: error.message || 'Could not send email.',
      });
    }
  }
);


// --------------------------------------------------
// GMAIL LOGOUT
// --------------------------------------------------

app.post('/api/gmail/logout', (req, res) => {
  res.clearCookie('jarvis_session', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });

  res.json({
    success: true,
    message: 'Logged out from JARVIS Gmail session.',
  });
});

// --------------------------------------------------
// VITE AND STATIC FRONTEND
// --------------------------------------------------

async function startServer() {
  if (isProduction) {
    app.use(express.static(path.join(__dirname, 'dist')));

    app.use((req, res, next) => {
      if (
        req.method === 'GET' &&
        !req.path.startsWith('/api/') &&
        !req.path.startsWith('/auth/')
      ) {
        return res.sendFile(
          path.join(__dirname, 'dist', 'index.html')
        );
      }

      next();
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
      },
      appType: 'spa',
    });

    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JARVIS server running on port ${PORT}`);
  });
}

startServer().catch(error => {
  console.error('Could not start JARVIS server:', error);
  process.exit(1);
});


