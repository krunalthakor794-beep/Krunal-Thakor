import test from 'node:test';
import assert from 'node:assert/strict';
import { getWhatsAppAppHref, INSTAGRAM_URL, WHATSAPP_WEB_URL } from './appLaunchSkills';
import { extractPhoneNumberCandidate } from './phoneLookupSkill';
import { CORE_SKILLS, FUTURE_SKILL_SLOTS, findMatchingSkill } from './registry';
import {
  cleanCityCandidate,
  extractWeatherCity,
  getAllowLocationWeatherPrompt,
  isCurrentLocationWeatherRequest,
  weatherSkill,
} from './weatherSkill';

import {
  getLocalAsiaKolkataDateTime,
  handleLocalTimeIntent,
} from '../utils/localClock';

test('date-time intent handler matches Hindi, Hinglish, and English phrases with Asia/Kolkata', async () => {
  const hindiAndHinglishPrompts = [
    'अभी कितने बजे हैं?',
    'समय क्या हुआ है',
    'time kya hua hai',
    'abhi kitne baje hai',
    'आज की तारीख क्या है?',
    'हे जार्विस समय क्या हुआ है',
  ];

  for (const prompt of hindiAndHinglishPrompts) {
    const res = handleLocalTimeIntent(prompt, 'en-US', new Date('2026-11-27T07:13:25.000Z'));
    assert.ok(res?.handled, `Failed to intercept locally: ${prompt}`);
    assert.equal(res.spokenLanguage, 'hi-IN');
    assert.ok(res.displayText.includes('12:43:25'));
    assert.equal(res.details[2]?.value, 'Asia/Kolkata');
  }

  const enPrompts = ['what time is it', "today's date", 'What is the current date and time?'];
  for (const prompt of enPrompts) {
    const match = findMatchingSkill(prompt, 'en-US');
    assert.equal(match?.skill.id, 'date-time', `Failed to match: ${prompt}`);
    const res = handleLocalTimeIntent(prompt, 'en-US', new Date('2026-11-27T07:13:25.000Z'));
    assert.ok(res?.handled);
    assert.equal(res.details[2]?.value, 'Asia/Kolkata');
  }

  // General non-time questions must NOT be intercepted
  assert.equal(handleLocalTimeIntent('Explain time complexity in algorithms', 'en-US'), null);
  assert.equal(handleLocalTimeIntent('What is the weather in Ahmedabad?', 'en-US'), null);

  // Verify exact Asia/Kolkata timezone calculation from a fixed UTC instant
  // 2026-11-27T07:13:25.000Z == 12:43:25 pm IST (UTC+5:30), Friday 27 November 2026
  const fixedSnapshot = getLocalAsiaKolkataDateTime(
    new Date('2026-11-27T07:13:25.000Z'),
    'hi-IN'
  );
  assert.equal(fixedSnapshot.timeZone, 'Asia/Kolkata');
  assert.ok(fixedSnapshot.timeStr.includes('12:43:25'));
  assert.ok(fixedSnapshot.dateStr.includes('27'));
  assert.ok(fixedSnapshot.dateStr.includes('2026'));
});

test('weather skill matches Hindi, Hinglish, and English and extracts cities without defaulting to Delhi', async () => {
  // User-specified exact examples
  assert.equal(extractWeatherCity('अहमदाबाद का लाइव मौसम बताओ'), 'Ahmedabad');
  assert.equal(extractWeatherCity('Delhi weather batao'), 'Delhi');
  assert.equal(extractWeatherCity('मुंबई का मौसम कैसा है'), 'Mumbai');
  assert.equal(extractWeatherCity('What is the weather in Ahmedabad?'), 'Ahmedabad');

  // Additional Hindi, Hinglish, and English variants (including unlisted cities)
  assert.equal(extractWeatherCity('Weather in Mumbai'), 'Mumbai');
  assert.equal(extractWeatherCity('Tell me Ahmedabad weather today'), 'Ahmedabad');
  assert.equal(extractWeatherCity('What is the temperature of Surat right now?'), 'Surat');
  assert.equal(extractWeatherCity('Ahmedabad ka mausam batao'), 'Ahmedabad');
  assert.equal(extractWeatherCity('Aaj Mumbai mein mausam kaisa hai?'), 'Mumbai');
  assert.equal(extractWeatherCity('आज अहमदाबाद में मौसम कैसा है?'), 'Ahmedabad');
  assert.equal(extractWeatherCity('मौसम मुंबई का बताओ'), 'Mumbai');
  assert.equal(extractWeatherCity('गोधरा का लाइव मौसम बताओ'), 'गोधरा');
  assert.equal(extractWeatherCity('Tell me San Francisco live weather forecast please'), 'San Francisco');

  // No city queries must return empty string (never default to Delhi)
  assert.equal(extractWeatherCity("What's the weather?"), '');
  assert.equal(extractWeatherCity('आज का लाइव मौसम बताओ'), '');
  assert.equal(extractWeatherCity('मेरे शहर का मौसम बताओ'), '');
  assert.equal(extractWeatherCity('मौसम बताओ'), '');
  assert.equal(extractWeatherCity('Abhi mausam kaisa hai'), '');

  // Follow-up city cleaner strips politeness/filler words & normalizes Hindi names
  assert.equal(cleanCityCandidate('Ahmedabad please'), 'Ahmedabad');
  assert.equal(cleanCityCandidate('अहमदाबाद'), 'Ahmedabad');
  assert.equal(cleanCityCandidate('आज'), '');

  const hindiLiveMatch = findMatchingSkill('अहमदाबाद का लाइव मौसम बताओ', 'hi-IN');
  assert.equal(hindiLiveMatch?.skill.id, 'weather');
  assert.equal(hindiLiveMatch?.params.city, 'Ahmedabad');

  const hinglishMatch = findMatchingSkill('Delhi weather batao', 'hi-IN');
  assert.equal(hinglishMatch?.skill.id, 'weather');
  assert.equal(hinglishMatch?.params.city, 'Delhi');

  const enMatch = findMatchingSkill('Weather in Bengaluru', 'en-US');
  assert.equal(enMatch?.skill.id, 'weather');
  assert.equal(enMatch?.params.city, 'Bengaluru');

  // Executing without city or useCurrentLocation must ask for city instead of triggering GPS or Delhi
  let gpsCalled = false;
  const noCityRes = await weatherSkill.execute({
    language: 'hi-IN',
    params: {},
    rawTranscript: 'आज का मौसम बताओ',
    requestLocation: async () => {
      gpsCalled = true;
      return { lat: 0, lon: 0 };
    },
  });
  assert.equal(gpsCalled, false);
  assert.ok(noCityRes.displayText.includes('किस शहर'));

  // Current-location weather request detection (must never extract pronouns or "GPS" as city)
  const locPhrases = [
    'मेरे वर्तमान GPS स्थान का मौसम बताओ',
    'मेरे यहाँ का मौसम बताओ',
    'Main jahan hoon wahan ka mausam batao',
    'Weather at my current location',
    'मैं जहाँ बैठा हूँ वहाँ का मौसम बताओ',
    'मेरे यहाँ का मौसम कैसा है?',
    'jahan main baitha hoon wahan ka mausam batao',
    'What is the weather where I am?',
  ];
  for (const phrase of locPhrases) {
    assert.equal(isCurrentLocationWeatherRequest(phrase), true, `Expected location intent: ${phrase}`);
    assert.equal(extractWeatherCity(phrase), '', `Must not extract pronoun/GPS as city: ${phrase}`);
    const locMatch = findMatchingSkill(phrase, 'hi-IN');
    assert.equal(locMatch?.skill.id, 'weather');
    assert.equal(locMatch?.params.currentLocationIntent, 'true');
  }

  assert.equal(getAllowLocationWeatherPrompt('hi-IN').allowLocationBtn, 'Allow My Location');
  assert.equal(getAllowLocationWeatherPrompt('en-US').allowLocationBtn, 'Allow My Location');

  // Weather API failure with coordinates must return honest error and never invent weather data
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const loggedErrors: unknown[] = [];
  console.error = (...args: unknown[]) => {
    loggedErrors.push(args);
  };
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: 'Upstream weather error' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  try {
    const apiErrRes = await weatherSkill.execute({
      language: 'hi-IN',
      params: { lat: '12.9716', lon: '77.5946' },
      rawTranscript: 'मेरे वर्तमान GPS स्थान का मौसम बताओ',
      requestLocation: async () => ({ lat: 12.9716, lon: 77.5946 }),
    });
    assert.equal(apiErrRes.isError, true);
    assert.ok(apiErrRes.displayText.includes('Upstream weather error'));
    assert.ok(!apiErrRes.displayText.includes('°C'));
    assert.ok(loggedErrors.length >= 1);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }
});

test('phone lookup skill matches voice commands and extracts phone digits', () => {
  assert.equal(
    extractPhoneNumberCandidate('Check phone number +91 98765 43210 please'),
    '+91 98765 43210'
  );
  const match = findMatchingSkill('फ़ोन नंबर +91 9876543210 जांचें', 'hi-IN');
  assert.equal(match?.skill.id, 'phone-lookup');
  assert.equal(match?.params.phoneNumber, '+91 9876543210');
});

test('instagram and whatsapp skills match commands and provide authentic URLs', async () => {
  const igMatch = findMatchingSkill('Open Instagram', 'en-US');
  assert.equal(igMatch?.skill.id, 'open-instagram');
  const igRes = await igMatch!.skill.execute({
    language: 'en-US',
    params: {},
    rawTranscript: 'Open Instagram',
    requestLocation: async () => ({ lat: 0, lon: 0 }),
  });
  assert.equal(igRes.actionLinks?.[0]?.href, INSTAGRAM_URL);

  const waMatch = findMatchingSkill('व्हाट्सएप खोलो', 'hi-IN');
  assert.equal(waMatch?.skill.id, 'open-whatsapp');
  const waRes = await waMatch!.skill.execute({
    language: 'hi-IN',
    params: {},
    rawTranscript: 'व्हाट्सएप खोलो',
    requestLocation: async () => ({ lat: 0, lon: 0 }),
    userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
  });
  assert.ok(waRes.actionLinks?.[0]?.href.startsWith('intent://send#Intent;scheme=whatsapp;package=com.whatsapp;'));
  assert.ok(waRes.actionLinks?.[0]?.href.includes('S.browser_fallback_url='));
  assert.equal(waRes.actionLinks?.[0]?.isExternal, true);
  assert.equal(waRes.actionLinks?.[1]?.href, WHATSAPP_WEB_URL);
  assert.equal(getWhatsAppAppHref('Mozilla/5.0 (iPhone)'), 'whatsapp://send');
});

test('enabledSkillIds filter disables individual skills cleanly and Future Slots exist', () => {
  const onlyDate = new Set(['date-time']);
  assert.equal(findMatchingSkill('Open Instagram', 'en-US', onlyDate), null);
  assert.equal(CORE_SKILLS.length, 5);
  assert.ok(FUTURE_SKILL_SLOTS.length >= 3);
});
