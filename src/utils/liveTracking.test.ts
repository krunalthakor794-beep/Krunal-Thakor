import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDistanceMeters,
  evaluateTrackedWeatherAlerts,
  getAndroidTrackingDisclosures,
  matchLiveTrackingVoiceCommand,
  shouldRefreshTrackedWeather,
  type LiveWeatherSnapshot,
} from './liveTracking';
import { findMatchingSkill } from '../skills/registry';

test('calculateDistanceMeters accurately computes Haversine movement distances', () => {
  assert.equal(calculateDistanceMeters(12.9716, 77.5946, 12.9716, 77.5946), 0);

  // ~610m north in Bengaluru
  const d610 = calculateDistanceMeters(12.9716, 77.5946, 12.9771, 77.5946);
  assert.ok(d610 > 550 && d610 < 670, `Expected ~610m, got ${d610}`);

  // ~110m north in Bengaluru
  const d110 = calculateDistanceMeters(12.9716, 77.5946, 12.9726, 77.5946);
  assert.ok(d110 > 90 && d110 < 130, `Expected ~111m, got ${d110}`);
});

test('shouldRefreshTrackedWeather enforces 500m movement and 5-minute refresh throttles', () => {
  const t0 = 1_700_000_000_000;

  // Initial fix -> fetch immediately
  const init = shouldRefreshTrackedWeather(12.9716, 77.5946, t0, null);
  assert.equal(init.shouldFetch, true);
  assert.equal(init.reason, 'initial');

  const lastFetch = { lat: 12.9716, lon: 77.5946, fetchedAt: t0 };

  // Moved 110m after 30s -> throttled (no unnecessary API call)
  const smallMove = shouldRefreshTrackedWeather(12.9726, 77.5946, t0 + 30_000, lastFetch);
  assert.equal(smallMove.shouldFetch, false);
  assert.equal(smallMove.reason, 'throttled');

  // Moved 610m (>= 500m) after 30s -> refresh
  const moved500 = shouldRefreshTrackedWeather(12.9771, 77.5946, t0 + 30_000, lastFetch);
  assert.equal(moved500.shouldFetch, true);
  assert.equal(moved500.reason, 'moved_500m');

  // Stationary after 5 minutes (300,000 ms) -> refresh
  const elapsed5m = shouldRefreshTrackedWeather(12.9716, 77.5946, t0 + 5 * 60 * 1000, lastFetch);
  assert.equal(elapsed5m.shouldFetch, true);
  assert.equal(elapsed5m.reason, 'elapsed_5m');

  // Manual force refresh -> always fetch
  const forced = shouldRefreshTrackedWeather(12.9716, 77.5946, t0 + 5_000, lastFetch, { force: true });
  assert.equal(forced.shouldFetch, true);
  assert.equal(forced.reason, 'manual');
});

test('evaluateTrackedWeatherAlerts detects rain and weather changes without repeating duplicates', () => {
  const baseClear: LiveWeatherSnapshot = {
    locationName: 'Indiranagar, Bengaluru, India',
    resolvedCity: 'Bengaluru',
    areaName: 'Indiranagar',
    lat: 12.9716,
    lon: 77.5946,
    temperatureC: 27,
    feelsLikeC: 28,
    humidityPercent: 50,
    windKmh: 8,
    windDirectionDegrees: 90,
    windDirectionLabel: 'E (90°)',
    precipitationMm: 0,
    weatherCode: 0,
    conditionLabel: 'Clear sky',
    todayForecast: { precipitationProbabilityMax: 10 },
    fetchedAt: 1000,
    source: 'Open-Meteo',
  };

  const sentKeys = new Set<string>();
  const clearAlerts = evaluateTrackedWeatherAlerts(null, baseClear, sentKeys, 'en-US', 1000);
  assert.equal(clearAlerts.length, 0);

  // Sudden rain + 3.5C temperature drop
  const rainyShift: LiveWeatherSnapshot = {
    ...baseClear,
    temperatureC: 23.5,
    precipitationMm: 2.4,
    weatherCode: 63,
    conditionLabel: 'Rain',
    todayForecast: { precipitationProbabilityMax: 85 },
    fetchedAt: 2000,
  };

  const firstAlerts = evaluateTrackedWeatherAlerts(baseClear, rainyShift, sentKeys, 'en-US', 2000);
  assert.equal(firstAlerts.length, 2);
  assert.equal(firstAlerts[0].kind, 'rain');
  assert.equal(firstAlerts[1].kind, 'change');
  for (const a of firstAlerts) sentKeys.add(a.dedupKey);

  // Repeating identical update -> 0 duplicate notifications
  const repeatAlerts = evaluateTrackedWeatherAlerts(rainyShift, rainyShift, sentKeys, 'en-US', 3000);
  assert.equal(repeatAlerts.length, 0);
});

test('matchLiveTrackingVoiceCommand recognizes all Feature 3 commands accurately', () => {
  assert.equal(matchLiveTrackingVoiceCommand('JARVIS, start live location.'), 'start_tracking');
  assert.equal(matchLiveTrackingVoiceCommand('JARVIS, main abhi kahan hoon?'), 'where_am_i');
  assert.equal(matchLiveTrackingVoiceCommand('JARVIS, stop tracking.'), 'stop_tracking');
  assert.equal(matchLiveTrackingVoiceCommand('JARVIS, mausam update karo.'), 'refresh_weather');
  assert.equal(matchLiveTrackingVoiceCommand('JARVIS, live weather batao.'), 'live_weather');

  // "JARVIS, mere yahan ka mausam batao." routes to weatherSkill currentLocationIntent
  const mereYahanSkill = findMatchingSkill('JARVIS, mere yahan ka mausam batao.', 'hi-IN');
  assert.equal(mereYahanSkill?.skill.id, 'weather');
  assert.equal(mereYahanSkill?.params.currentLocationIntent, 'true');

  // General Gemini questions must not match tracking commands
  assert.equal(matchLiveTrackingVoiceCommand('Explain quantum entanglement'), null);
});

test('getAndroidTrackingDisclosures states browser foreground limits and native Android requirements honestly', () => {
  const embedded = getAndroidTrackingDisclosures('en-US', false, true);
  assert.ok(embedded.iframeBlockedMessage.includes('top-level HTTPS Chrome tab'));
  assert.ok(embedded.browserLimitation.includes('backgrounded'));
  assert.ok(embedded.nativeAndroidNote.includes('ACCESS_BACKGROUND_LOCATION'));

  const topHi = getAndroidTrackingDisclosures('hi-IN', true, true);
  assert.equal(topHi.iframeBlockedMessage, '');
  assert.ok(topHi.browserLimitation.includes('बैकग्राउंड'));
  assert.ok(topHi.nativeAndroidNote.includes('ACCESS_BACKGROUND_LOCATION'));
});
