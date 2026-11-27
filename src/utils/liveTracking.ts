import type { LanguageCode } from '../types/assistant';

export const TRACKING_REFRESH_DISTANCE_METERS = 500;
export const TRACKING_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export interface LiveLocationSnapshot {
  lat: number;
  lon: number;
  accuracyMeters: number | null;
  updatedAt: number;
  city: string | null;
  area: string | null;
  locationName: string | null;
}

export interface LiveWeatherSnapshot {
  locationName: string;
  resolvedCity: string | null;
  areaName: string | null;
  lat: number;
  lon: number;
  temperatureC: number;
  feelsLikeC: number;
  humidityPercent: number | null;
  windKmh: number | null;
  windDirectionDegrees: number | null;
  windDirectionLabel: string | null;
  precipitationMm: number | null;
  weatherCode: number;
  conditionLabel: string;
  todayForecast?: {
    tempMaxC?: number | null;
    tempMinC?: number | null;
    precipitationProbabilityMax?: number | null;
    precipitationSumMm?: number | null;
    conditionLabel?: string | null;
  } | null;
  fetchedAt: number;
  source: string;
}

export interface WeatherAlertItem {
  id: string;
  dedupKey: string;
  kind: 'rain' | 'change';
  title: string;
  message: string;
  spokenText: string;
  createdAt: number;
}

export type LiveTrackingVoiceCommand =
  | 'start_tracking'
  | 'stop_tracking'
  | 'where_am_i'
  | 'refresh_weather'
  | 'live_weather';

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export interface WeatherRefreshDecision {
  shouldFetch: boolean;
  reason: 'initial' | 'moved_500m' | 'elapsed_5m' | 'manual' | 'throttled';
  distanceMeters: number;
  elapsedMs: number;
}

/**
 * Prevents unnecessary Open-Meteo requests on every GPS tick:
 * fetches immediately on initial fix, manual update, when moved >= 500 m, or after >= 5 minutes.
 */
export function shouldRefreshTrackedWeather(
  nextLat: number,
  nextLon: number,
  nowMs: number,
  lastFetch: { lat: number; lon: number; fetchedAt: number } | null,
  options?: {
    force?: boolean;
    minDistanceMeters?: number;
    minIntervalMs?: number;
  }
): WeatherRefreshDecision {
  const minDistanceMeters = options?.minDistanceMeters ?? TRACKING_REFRESH_DISTANCE_METERS;
  const minIntervalMs = options?.minIntervalMs ?? TRACKING_REFRESH_INTERVAL_MS;

  if (!lastFetch) {
    return {
      shouldFetch: true,
      reason: options?.force ? 'manual' : 'initial',
      distanceMeters: 0,
      elapsedMs: 0,
    };
  }

  const distanceMeters = calculateDistanceMeters(
    lastFetch.lat,
    lastFetch.lon,
    nextLat,
    nextLon
  );
  const elapsedMs = Math.max(0, nowMs - lastFetch.fetchedAt);

  if (options?.force) {
    return {
      shouldFetch: true,
      reason: 'manual',
      distanceMeters,
      elapsedMs,
    };
  }

  if (distanceMeters >= minDistanceMeters) {
    return {
      shouldFetch: true,
      reason: 'moved_500m',
      distanceMeters,
      elapsedMs,
    };
  }

  if (elapsedMs >= minIntervalMs) {
    return {
      shouldFetch: true,
      reason: 'elapsed_5m',
      distanceMeters,
      elapsedMs,
    };
  }

  return {
    shouldFetch: false,
    reason: 'throttled',
    distanceMeters,
    elapsedMs,
  };
}

export function isRainWeatherCode(code: number): boolean {
  return (code >= 51 && code <= 67) || (code >= 80 && code <= 99);
}

function getConditionBucket(code: number): 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'other' {
  if (code === 0) return 'clear';
  if (code >= 1 && code <= 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (isRainWeatherCode(code)) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  return 'other';
}

/**
 * Evaluates rain forecast & significant weather changes between updates while
 * suppressing duplicate notifications via deterministic dedupKeys.
 */
export function evaluateTrackedWeatherAlerts(
  previousWeather: LiveWeatherSnapshot | null,
  nextWeather: LiveWeatherSnapshot,
  sentDedupKeys: Set<string>,
  language: LanguageCode,
  nowMs = Date.now()
): WeatherAlertItem[] {
  const isHindi = language === 'hi-IN';
  const alerts: WeatherAlertItem[] = [];
  const locKey = (nextWeather.resolvedCity || nextWeather.locationName || 'gps')
    .trim()
    .toLowerCase();
  const displayLoc = nextWeather.locationName || (isHindi ? 'आपका वर्तमान स्थान' : 'your current location');

  // 1. Rain alert (active rain OR precipitation > 0 OR forecast rain probability >= 50%)
  const rainProb = nextWeather.todayForecast?.precipitationProbabilityMax ?? 0;
  const activePrecip = nextWeather.precipitationMm ?? 0;
  const hasActiveRain = isRainWeatherCode(nextWeather.weatherCode) || activePrecip > 0;
  const hasForecastRain = rainProb >= 50;

  if (hasActiveRain || hasForecastRain) {
    const rainTier = hasActiveRain ? 'active' : 'forecast';
    const rainKey = `rain:${locKey}:${rainTier}`;
    if (!sentDedupKeys.has(rainKey)) {
      const msg = hasActiveRain
        ? isHindi
          ? `${displayLoc} में अभी बारिश / बौछार दर्ज की गई है (${activePrecip} mm, ${nextWeather.conditionLabel})।`
          : `Rain detected at ${displayLoc} (${activePrecip} mm, ${nextWeather.conditionLabel}).`
        : isHindi
          ? `${displayLoc} में आज बारिश की संभावना ${rainProb}% है।`
          : `Rain forecast for ${displayLoc} today (${rainProb}% probability).`;

      alerts.push({
        id: `alert-rain-${nowMs}`,
        dedupKey: rainKey,
        kind: 'rain',
        title: isHindi ? 'बारिश चेतावनी' : 'Rain Alert',
        message: msg,
        spokenText: msg,
        createdAt: nowMs,
      });
    }
  }

  // 2. Significant weather change alert compared with prior tracked sample
  if (previousWeather) {
    const tempDelta = nextWeather.temperatureC - previousWeather.temperatureC;
    const absTempDelta = Math.round(Math.abs(tempDelta) * 10) / 10;
    const prevBucket = getConditionBucket(previousWeather.weatherCode);
    const nextBucket = getConditionBucket(nextWeather.weatherCode);
    const bucketChanged = prevBucket !== nextBucket;
    const windDelta =
      typeof previousWeather.windKmh === 'number' && typeof nextWeather.windKmh === 'number'
        ? Math.round((nextWeather.windKmh - previousWeather.windKmh) * 10) / 10
        : 0;
    const significantTempChange = absTempDelta >= 2.5;
    const significantWindChange = Math.abs(windDelta) >= 15;

    if (bucketChanged || significantTempChange || significantWindChange) {
      const tempBucket = significantTempChange
        ? `${tempDelta > 0 ? 'warm' : 'cool'}:${Math.round(nextWeather.temperatureC)}`
        : 'steady';
      const windTag = significantWindChange ? `w:${windDelta > 0 ? 'up' : 'dn'}` : 'w0';
      const changeKey = `change:${locKey}:${prevBucket}->${nextBucket}:${tempBucket}:${windTag}`;

      if (!sentDedupKeys.has(changeKey)) {
        const changeReasons: string[] = [];
        if (bucketChanged) {
          changeReasons.push(
            isHindi
              ? `स्थिति ${previousWeather.conditionLabel} से बदलकर ${nextWeather.conditionLabel} हो गई`
              : `conditions shifted from ${previousWeather.conditionLabel} to ${nextWeather.conditionLabel}`
          );
        }
        if (significantTempChange) {
          changeReasons.push(
            isHindi
              ? `तापमान ${absTempDelta}°C ${tempDelta > 0 ? 'बढ़ा' : 'गिरा'} (अभी ${nextWeather.temperatureC}°C)`
              : `temperature ${tempDelta > 0 ? 'rose' : 'dropped'} by ${absTempDelta}°C (now ${nextWeather.temperatureC}°C)`
          );
        }
        if (significantWindChange) {
          changeReasons.push(
            isHindi
              ? `हवा की गति में बदलाव (${nextWeather.windKmh} km/h)`
              : `wind speed shifted to ${nextWeather.windKmh} km/h`
          );
        }

        const msg = isHindi
          ? `${displayLoc} में मौसम में बड़ा बदलाव: ${changeReasons.join(', ')}।`
          : `Significant weather change at ${displayLoc}: ${changeReasons.join(', ')}.`;

        alerts.push({
          id: `alert-change-${nowMs}`,
          dedupKey: changeKey,
          kind: 'change',
          title: isHindi ? 'मौसम परिवर्तन अलर्ट' : 'Weather Change Alert',
          message: msg,
          spokenText: msg,
          createdAt: nowMs,
        });
      }
    }
  }

  return alerts;
}

const START_TRACKING_REGEX =
  /(?:^|\b)(?:start\s+(?:live\s+)?(?:gps\s+)?(?:location(?:\s+tracking)?|tracking)|enable\s+live\s+(?:location|tracking)|लाइव\s+(?:लोकेशन|जीपीएस|ट्रैकिंग)\s+(?:शुरू|चालू|ऑन)|live\s+(?:location|tracking)\s+(?:shuru|chalu|on)\s*(?:karo|kijiye)?)(?:\b|$|[?!।.])/i;

const STOP_TRACKING_REGEX =
  /(?:^|\b)(?:stop\s+(?:live\s+)?(?:gps\s+)?(?:location(?:\s+tracking)?|tracking)|disable\s+live\s+(?:location|tracking)|ट्रैकिंग\s+(?:बंद|रोको|रोकें|ऑफ़)|लाइव\s+(?:लोकेशन|ट्रैकिंग)\s+(?:बंद|रोको|रोकें)|(?:live\s+)?tracking\s+(?:band|rok|stop)\s*(?:karo|do|kijiye)?)(?:\b|$|[?!।.])/i;

const WHERE_AM_I_REGEX =
  /(?:\b(?:main|mai|mein|hum)\s+abhi\s+kaha[n]?\s+(?:hoon|hu|hun|hai)\b|\bwhere\s+am\s+i(?:\s+right\s+now|\s+now)?\b|\bmy\s+live\s+(?:gps\s+)?location\b|मैं\s+अभी\s+कह[ाँां]\s+ह[ूूँ]|मेरा\s+(?:वर्तमान|लाइव)\s+(?:जीपीएस\s+)?स्थान\s+क्या\s+है)/i;

const REFRESH_WEATHER_REGEX =
  /(?:मौसम\s+अपडेट\s*(?:करो|कीजिए|करें)|ताज[ा़]\s+मौसम\s+(?:अपडेट|दिखाओ)|\bmausam\s+update\s*(?:karo|kijiye|do)?\b|\b(?:update|refresh)\s+(?:the\s+)?(?:live\s+)?weather\b|\bweather\s+(?:update|refresh)\s*(?:karo|please)?\b)/i;

/**
 * Matches Feature 3 live GPS & weather voice commands while avoiding collisions
 * with explicit city weather queries or unrelated Gemini prompts.
 */
export function matchLiveTrackingVoiceCommand(
  transcript: string
): LiveTrackingVoiceCommand | null {
  const trimmed = transcript
    .trim()
    .replace(/^(?:hey\s+|हे\s+)?j\.?a\.?r\.?v\.?i\.?s\.?[\s,.:;-]+/i, '')
    .replace(/^(?:जार्विस[\s,.:;-]+)/i, '')
    .trim();

  if (!trimmed) return null;

  if (STOP_TRACKING_REGEX.test(trimmed)) {
    return 'stop_tracking';
  }

  if (START_TRACKING_REGEX.test(trimmed)) {
    return 'start_tracking';
  }

  if (REFRESH_WEATHER_REGEX.test(trimmed)) {
    return 'refresh_weather';
  }

  if (WHERE_AM_I_REGEX.test(trimmed) && !/(?:मौसम|mausam|weather|temperature|rain)/i.test(trimmed)) {
    return 'where_am_i';
  }

  // "JARVIS, live weather batao" or "JARVIS, mere yahan ka mausam batao"
  if (/^(?:live\s+weather\s*(?:batao|bataiye|show|check|tell\s+me)?|लाइव\s+(?:मौसम|वेदर)\s*(?:बताओ|बताइए|दिखाओ)?)[?!।.\s]*$/i.test(trimmed)) {
    return 'live_weather';
  }

  return null;
}

export function getAndroidTrackingDisclosures(
  language: LanguageCode,
  isTopLevel: boolean,
  isSecureContext: boolean
): {
  browserLimitation: string;
  nativeAndroidNote: string;
  iframeBlockedMessage: string;
} {
  const isHindi = language === 'hi-IN';
  return {
    browserLimitation: isHindi
      ? 'ब्राउज़र सीमा: लाइव GPS ट्रैकिंग केवल तभी चलती है जब यह HTTPS Chrome टैब स्क्रीन पर खुला रहे। पेज बैकग्राउंड करने या स्क्रीन लॉक होने पर ब्राउज़र ट्रैकिंग रुक सकती है।'
      : 'Browser notice: Live GPS tracking runs only while this HTTPS Chrome tab stays open in the foreground. Browser tracking may pause when the page is backgrounded or the screen is locked.',
    nativeAndroidNote: isHindi
      ? 'विश्वसनीय बैकग्राउंड ट्रैकिंग के लिए नेटिव Android ऐप (Foreground Service + ACCESS_FINE_LOCATION और ACCESS_BACKGROUND_LOCATION अनुमति) आवश्यक होती है—वेब ब्राउज़र बैकग्राउंड GPS की गारंटी नहीं देते।'
      : 'For reliable background tracking, a native Android app with a Foreground Service, ACCESS_FINE_LOCATION, and ACCESS_BACKGROUND_LOCATION permissions is required—mobile browsers cannot guarantee background GPS.',
    iframeBlockedMessage: !isSecureContext
      ? isHindi
        ? 'GPS ट्रैकिंग के लिए सुरक्षित HTTPS टॉप-लेवल Chrome टैब आवश्यक है।'
        : 'Live GPS tracking requires a secure HTTPS top-level Chrome tab.'
      : !isTopLevel
        ? isHindi
          ? 'एम्बेडेड AI Studio iframe ने लोकेशन अनुमति रोक दी है। GPS के लिए इस पेज को पूर्ण (Top-Level) HTTPS Chrome टैब में खोलें।'
          : 'The embedded iframe may block Geolocation permissions. Open this page in a top-level HTTPS Chrome tab for live GPS tracking.'
        : '',
  };
}
