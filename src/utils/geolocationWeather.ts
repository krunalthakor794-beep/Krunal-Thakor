import type { LanguageCode } from '../types/assistant';
import { isNativeCapacitorRuntime } from './apiConfig';

export type GeolocationFailureReason =
  | 'unsupported'
  | 'insecure_context'
  | 'permission_denied'
  | 'position_unavailable'
  | 'timeout'
  | 'unknown_error';

export interface GeolocationEnvCheck {
  supported: boolean;
  isSecureContext: boolean;
  isTopLevel: boolean;
  blockReason?: 'unsupported' | 'insecure_context';
}

export interface CoordinatesResult {
  ok: boolean;
  lat?: number;
  lon?: number;
  accuracyMeters?: number;
  reason?: GeolocationFailureReason;
}

export function getGeolocationEnvironment(): GeolocationEnvCheck {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      isSecureContext: false,
      isTopLevel: true,
      blockReason: 'unsupported',
    };
  }

  let isTopLevel = true;
  try {
    isTopLevel = window.self === window.top;
  } catch {
    isTopLevel = false;
  }

  const secure = window.isSecureContext === true || isNativeCapacitorRuntime();
  if (!secure) {
    return {
      supported: false,
      isSecureContext: false,
      isTopLevel,
      blockReason: 'insecure_context',
    };
  }

  if (
    !isNativeCapacitorRuntime() &&
    (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function')
  ) {
    return {
      supported: false,
      isSecureContext: true,
      isTopLevel,
      blockReason: 'unsupported',
    };
  }

  return {
    supported: true,
    isSecureContext: true,
    isTopLevel,
  };
}

export function mapGeolocationPositionErrorCode(code: number): GeolocationFailureReason {
  if (code === 1) return 'permission_denied';
  if (code === 2) return 'position_unavailable';
  if (code === 3) return 'timeout';
  return 'unknown_error';
}

/**
 * Invokes @capacitor/geolocation on native Android APK or navigator.geolocation.getCurrentPosition()
 * synchronously on browsers so Android Chrome preserves the user-tap gesture.
 */
export function requestHighAccuracyCoordinates(
  geolocationApi?: Pick<Geolocation, 'getCurrentPosition'>
): Promise<CoordinatesResult> {
  if (!geolocationApi && isNativeCapacitorRuntime()) {
    return (async () => {
      try {
        const { Geolocation } = await import('@capacitor/geolocation');
        const perm = await Geolocation.requestPermissions();
        if (perm.location === 'denied' && perm.coarseLocation === 'denied') {
          return { ok: false, reason: 'permission_denied' as const };
        }
        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        });
        return {
          ok: true,
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('denied') || msg.includes('permission')) {
          return { ok: false, reason: 'permission_denied' as const };
        }
        if (msg.includes('timeout')) {
          return { ok: false, reason: 'timeout' as const };
        }
        return { ok: false, reason: 'position_unavailable' as const };
      }
    })();
  }

  if (!geolocationApi) {
    const env = getGeolocationEnvironment();
    if (!env.supported) {
      const reason = env.blockReason ?? 'unsupported';
      console.error('[JARVIS Weather/GPS] Geolocation unavailable before request:', {
        reason,
        isSecureContext: env.isSecureContext,
        isTopLevel: env.isTopLevel,
      });
      return Promise.resolve({
        ok: false,
        reason,
      });
    }
  }

  const geo = geolocationApi ?? navigator.geolocation;

  return new Promise((resolve) => {
    try {
      geo.getCurrentPosition(
        (pos) => {
          resolve({
            ok: true,
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy,
          });
        },
        (err) => {
          const reason = mapGeolocationPositionErrorCode(err.code);
          console.error('[JARVIS Weather/GPS] getCurrentPosition error:', {
            code: err.code,
            message: err.message,
            reason,
          });
          resolve({
            ok: false,
            reason,
          });
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        }
      );
    } catch (err: unknown) {
      console.error('[JARVIS Weather/GPS] getCurrentPosition threw:', err);
      resolve({
        ok: false,
        reason: 'unknown_error',
      });
    }
  });
}

export interface WatchPositionCallbacks {
  onFix: (coords: {
    lat: number;
    lon: number;
    accuracyMeters: number | null;
    timestamp: number;
  }) => void;
  onError: (reason: GeolocationFailureReason, rawMessage: string) => void;
}

/**
 * Starts continuous GPS tracking via navigator.geolocation.watchPosition()
 * only when supported, secure (HTTPS), and invoked by an explicit user action.
 */
export function startGeolocationWatch(
  callbacks: WatchPositionCallbacks,
  geolocationApi?: Pick<Geolocation, 'watchPosition' | 'clearWatch'>
): { ok: true; watchId: number } | { ok: false; reason: GeolocationFailureReason } {
  if (!geolocationApi) {
    const env = getGeolocationEnvironment();
    if (!env.supported || typeof navigator.geolocation?.watchPosition !== 'function') {
      const reason = env.blockReason ?? 'unsupported';
      console.error('[JARVIS Tracking/GPS] watchPosition unavailable before start:', {
        reason,
        isSecureContext: env.isSecureContext,
        isTopLevel: env.isTopLevel,
      });
      return { ok: false, reason };
    }
  }

  const geo = geolocationApi ?? navigator.geolocation;

  try {
    const watchId = geo.watchPosition(
      (pos) => {
        callbacks.onFix({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyMeters:
            typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
              ? pos.coords.accuracy
              : null,
          timestamp: typeof pos.timestamp === 'number' && pos.timestamp > 0 ? pos.timestamp : Date.now(),
        });
      },
      (err) => {
        const reason = mapGeolocationPositionErrorCode(err.code);
        console.error('[JARVIS Tracking/GPS] watchPosition error:', {
          code: err.code,
          message: err.message,
          reason,
        });
        callbacks.onError(reason, err.message || reason);
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );

    return { ok: true, watchId };
  } catch (err: unknown) {
    console.error('[JARVIS Tracking/GPS] watchPosition threw:', err);
    return { ok: false, reason: 'unknown_error' };
  }
}

export function stopGeolocationWatch(
  watchId: number | null,
  geolocationApi?: Pick<Geolocation, 'clearWatch'>
): void {
  if (watchId === null) return;
  try {
    const geo = geolocationApi ?? (typeof navigator !== 'undefined' ? navigator.geolocation : undefined);
    geo?.clearWatch?.(watchId);
  } catch (err: unknown) {
    console.error('[JARVIS Tracking/GPS] clearWatch threw:', err);
  }
}

export function getGeolocationErrorMessage(
  reason: GeolocationFailureReason,
  language: LanguageCode,
  isTopLevel = true
): { displayText: string; spokenText: string } {
  const isHindi = language === 'hi-IN';

  if (reason === 'insecure_context') {
    return {
      displayText: isHindi
        ? 'लोकेशन अनुमति के लिए सुरक्षित HTTPS पेज आवश्यक है। कृपया शहर का नाम नीचे लिखकर मौसम देखें।'
        : 'Geolocation requires an HTTPS page. Please type a city name below to check weather.',
      spokenText: isHindi
        ? 'लोकेशन अनुमति के लिए HTTPS आवश्यक है। कृपया शहर का नाम बताएं।'
        : 'Location requires HTTPS. Please enter a city name.',
    };
  }

  if (reason === 'unsupported') {
    return {
      displayText: isHindi
        ? 'इस ब्राउज़र में GPS लोकेशन समर्थित नहीं है। कृपया नीचे शहर का नाम लिखकर भेजें।'
        : 'Geolocation is not supported in this browser. Please type a city name below.',
      spokenText: isHindi
        ? 'इस ब्राउज़र में लोकेशन समर्थित नहीं है। कृपया शहर का नाम बताएं।'
        : 'Location is not supported here. Please enter a city name.',
    };
  }

  if (reason === 'permission_denied') {
    if (!isTopLevel) {
      return {
        displayText: isHindi
          ? 'एम्बेडेड फ़्रेम में ब्राउज़र ने लोकेशन अनुमति रोक दी है। कृपया "Open in Top-Level Tab" से पूर्ण Chrome टैब में खोलें, या नीचे शहर का नाम लिखकर भेजें।'
          : 'Location permission was blocked inside this embedded frame. Open in a top-level Chrome tab to allow GPS, or type a city name below.',
        spokenText: isHindi
          ? 'लोकेशन अनुमति ब्लॉक है। कृपया शहर का नाम बताएं या पूर्ण टैब में खोलें।'
          : 'Location permission is blocked here. Please enter a city name or open in a top-level tab.',
      };
    }
    return {
      displayText: isHindi
        ? 'लोकेशन अनुमति अस्वीकृत हुई। आप Chrome पता बार के लॉक/सेटिंग आइकन से Location की अनुमति दे सकते हैं, या नीचे शहर का नाम लिखकर भेजें।'
        : 'Location permission was denied. Allow Location in Chrome site settings (address bar lock icon), or type your city name below.',
      spokenText: isHindi
        ? 'लोकेशन अनुमति नहीं मिली। कृपया नीचे अपने शहर का नाम लिखें या बोलें।'
        : 'Location permission was denied. Please enter or say your city name.',
    };
  }

  if (reason === 'timeout') {
    return {
      displayText: isHindi
        ? 'GPS सिग्नल मिलने में समय समाप्त हो गया। कृपया "Allow My Location" फिर से दबाएं या शहर का नाम लिखकर भेजें।'
        : 'Timed out while acquiring GPS coordinates. Tap "Allow My Location" to retry or type a city name below.',
      spokenText: isHindi
        ? 'GPS लोकेशन मिलने में समय समाप्त हो गया। कृपया शहर का नाम बताएं।'
        : 'Location request timed out. Please retry or enter a city name.',
    };
  }

  return {
    displayText: isHindi
      ? 'डिवाइस से वर्तमान GPS स्थान उपलब्ध नहीं हो सका। कृपया नीचे शहर का नाम लिखकर मौसम देखें।'
      : 'Current GPS location is unavailable from your device. Please type a city name below.',
    spokenText: isHindi
      ? 'वर्तमान स्थान उपलब्ध नहीं हो सका। कृपया शहर का नाम बताएं।'
      : 'Current location is unavailable. Please enter a city name.',
  };
}
