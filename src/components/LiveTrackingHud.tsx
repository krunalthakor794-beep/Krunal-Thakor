import { useState } from 'react';
import {
  AlertTriangle,
  CloudRain,
  Compass,
  Droplets,
  ExternalLink,
  Info,
  MapPin,
  Navigation,
  RefreshCw,
  Square,
  Wind,
} from 'lucide-react';
import type { LanguageCode } from '../types/assistant';
import { formatAssistantTimestamp } from '../utils/jarvisLogic';
import {
  getAndroidTrackingDisclosures,
  type LiveLocationSnapshot,
  type LiveWeatherSnapshot,
  type WeatherAlertItem,
} from '../utils/liveTracking';

interface LiveTrackingHudProps {
  language: LanguageCode;
  isTracking: boolean;
  isRefreshingWeather: boolean;
  location: LiveLocationSnapshot | null;
  weather: LiveWeatherSnapshot | null;
  alerts: WeatherAlertItem[];
  trackingError: string | null;
  isTopLevel: boolean;
  isSecureContext: boolean;
  onStartTracking: () => void;
  onStopTracking: () => void;
  onRefreshWeather: () => void;
  onDismissAlert: (id: string) => void;
}

export function LiveTrackingHud({
  language,
  isTracking,
  isRefreshingWeather,
  location,
  weather,
  alerts,
  trackingError,
  isTopLevel,
  isSecureContext,
  onStartTracking,
  onStopTracking,
  onRefreshWeather,
  onDismissAlert,
}: LiveTrackingHudProps) {
  const [showAndroidDetails, setShowAndroidDetails] = useState(false);
  const isHindi = language === 'hi-IN';
  const disclosures = getAndroidTrackingDisclosures(language, isTopLevel, isSecureContext);
  const topLevelHref = typeof window !== 'undefined' ? window.location.href : '';

  const cityDisplay =
    location?.locationName ||
    weather?.locationName ||
    (location
      ? isHindi
        ? 'स्थान पहचाना जा रहा है...'
        : 'Resolving area & city...'
      : isHindi
        ? 'निष्क्रिय (अनुमति प्रतीक्षित)'
        : 'Standby (tap Start Live Tracking)');

  return (
    <section
      aria-label={isHindi ? 'लाइव GPS व मौसम HUD' : 'Live GPS & Weather HUD'}
      data-testid="live-tracking-hud"
      className="w-full rounded-xl border border-cyan-500/25 bg-[#060A13]/85 p-3 text-left"
    >
      {/* Header Status Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
              isTracking
                ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.85)] animate-pulse'
                : trackingError
                  ? 'bg-rose-400'
                  : 'bg-slate-500'
            }`}
          />
          <span className="font-display text-xs font-semibold tracking-wide text-cyan-200 truncate">
            {isHindi ? 'लाइव GPS व मौसम' : 'LIVE GPS & WEATHER'}
          </span>
          <span
            data-testid="tracking-status-badge"
            className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
              isTracking
                ? 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-700 bg-slate-900/70 text-slate-400'
            }`}
          >
            {isTracking
              ? isHindi
                ? 'ACTIVE · सक्रिय'
                : 'ACTIVE'
              : isHindi
                ? 'OFF · बंद'
                : 'OFF'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowAndroidDetails((prev) => !prev)}
          aria-expanded={showAndroidDetails}
          data-testid="android-tracking-info-toggle"
          className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-cyan-500/20 px-2 text-[11px] text-cyan-300 hover:bg-cyan-500/10"
        >
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isHindi ? 'Android / गोपनीयता' : 'Android / Privacy'}</span>
        </button>
      </div>

      {/* Explicit Start / Stop / Update Controls */}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onStartTracking}
          disabled={isTracking}
          data-testid="start-tracking-button"
          className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
            isTracking
              ? 'cursor-not-allowed border border-cyan-500/20 bg-cyan-950/35 text-cyan-400/60'
              : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
          }`}
        >
          <Navigation className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Start Live Tracking</span>
        </button>

        <button
          type="button"
          onClick={onStopTracking}
          disabled={!isTracking}
          data-testid="stop-tracking-button"
          className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${
            isTracking
              ? 'border-rose-400/60 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
              : 'cursor-not-allowed border-slate-800 bg-slate-900/50 text-slate-500'
          }`}
        >
          <Square className="h-3 w-3 fill-current shrink-0" aria-hidden="true" />
          <span>Stop Tracking</span>
        </button>

        {isTracking && (
          <button
            type="button"
            onClick={onRefreshWeather}
            disabled={isRefreshingWeather}
            aria-label={isHindi ? 'मौसम अपडेट करें' : 'Update weather'}
            data-testid="refresh-tracked-weather-button"
            className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshingWeather ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      {/* Iframe / Insecure Environment Warning */}
      {disclosures.iframeBlockedMessage && (
        <div
          role="note"
          data-testid="iframe-location-warning"
          className="mt-2.5 flex flex-col gap-1.5 rounded-lg border border-amber-400/40 bg-amber-950/35 px-2.5 py-2 text-[11px] text-amber-100"
        >
          <p className="leading-snug">{disclosures.iframeBlockedMessage}</p>
          {topLevelHref && (
            <a
              href={topLevelHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit items-center gap-1 rounded-md border border-amber-300/40 bg-amber-500/15 px-2 py-1 font-semibold text-amber-100 hover:bg-amber-500/25"
            >
              <span>{isHindi ? 'पूर्ण HTTPS Chrome टैब में खोलें' : 'Open Top-Level Chrome Tab'}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>
      )}

      {/* Tracking Error Banner */}
      {trackingError && (
        <div
          role="alert"
          data-testid="tracking-error-banner"
          className="mt-2.5 flex items-start gap-2 rounded-lg border border-rose-500/45 bg-rose-950/40 px-2.5 py-2 text-[11px] text-rose-100"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
          <span className="leading-snug">{trackingError}</span>
        </div>
      )}

      {/* Live Location Coordinates, City/Area & Timestamp */}
      {(isTracking || location) && (
        <div
          data-testid="live-location-readout"
          className="mt-2.5 rounded-lg border border-cyan-500/20 bg-[#0B1221]/90 p-2.5 text-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-1.5 min-w-0">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
              <div className="min-w-0">
                <p
                  data-testid="tracked-city-display"
                  className="font-medium text-sky-100 leading-snug break-words"
                >
                  {cityDisplay}
                </p>
                {location?.area && location?.city && (
                  <p className="text-[11px] text-cyan-300/85">
                    {isHindi ? `क्षेत्र: ${location.area} · शहर: ${location.city}` : `Area: ${location.area} · City: ${location.city}`}
                  </p>
                )}
              </div>
            </div>
            {location && (
              <span
                data-testid="tracked-updated-time"
                className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400"
              >
                {formatAssistantTimestamp(location.updatedAt, language)}
              </span>
            )}
          </div>

          {location && (
            <div
              data-testid="tracked-coordinates"
              className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-cyan-300/95"
            >
              <span>Lat: {location.lat.toFixed(5)}°</span>
              <span>Lon: {location.lon.toFixed(5)}°</span>
              {location.accuracyMeters !== null && (
                <span className="text-slate-400">±{Math.round(location.accuracyMeters)}m</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Live Open-Meteo Weather Telemetry on HUD */}
      {weather && (
        <div
          data-testid="tracked-weather-readout"
          className="mt-2 rounded-lg border border-cyan-500/20 bg-[#0F1B33]/75 p-2.5 text-xs"
        >
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-lg font-bold tabular-nums text-cyan-200">
                {Math.round(weather.temperatureC * 10) / 10}°C
              </span>
              <span className="text-[11px] text-slate-300">
                {isHindi
                  ? `महसूस ${Math.round(weather.feelsLikeC * 10) / 10}°C`
                  : `Feels ${Math.round(weather.feelsLikeC * 10) / 10}°C`}
              </span>
            </div>
            <span className="text-[11px] font-medium text-cyan-300">
              {weather.conditionLabel}
            </span>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-cyan-500/15 pt-2 text-[11px] text-slate-200">
            <div className="flex items-center gap-1 min-w-0">
              <Droplets className="h-3 w-3 shrink-0 text-cyan-400" aria-hidden="true" />
              <span className="truncate tabular-nums">
                {typeof weather.humidityPercent === 'number' ? `${weather.humidityPercent}%` : '—'}
              </span>
            </div>
            <div className="flex items-center gap-1 min-w-0">
              <Wind className="h-3 w-3 shrink-0 text-cyan-400" aria-hidden="true" />
              <span className="truncate tabular-nums">
                {typeof weather.windKmh === 'number' ? `${weather.windKmh} km/h` : '—'}
              </span>
            </div>
            <div className="flex items-center gap-1 min-w-0">
              <Compass className="h-3 w-3 shrink-0 text-cyan-400" aria-hidden="true" />
              <span className="truncate tabular-nums">
                {weather.windDirectionLabel ?? '—'}
              </span>
            </div>
          </div>

          <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
            <span>
              {isHindi
                ? `वर्षा: ${typeof weather.precipitationMm === 'number' ? `${weather.precipitationMm} mm` : '—'}`
                : `Precip: ${typeof weather.precipitationMm === 'number' ? `${weather.precipitationMm} mm` : '—'}`}
              {typeof weather.todayForecast?.precipitationProbabilityMax === 'number'
                ? isHindi
                  ? ` · संभावना ${weather.todayForecast.precipitationProbabilityMax}%`
                  : ` · Rain ${weather.todayForecast.precipitationProbabilityMax}%`
                : ''}
            </span>
            <span className="font-mono">{weather.source}</span>
          </div>
        </div>
      )}

      {/* Weather Alerts (Rain & Significant Change — Deduplicated) */}
      {alerts.length > 0 && (
        <div data-testid="live-weather-alerts" className="mt-2 space-y-1.5">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              role="status"
              data-testid={`weather-alert-${alert.kind}`}
              className="flex items-start justify-between gap-2 rounded-lg border border-amber-400/45 bg-amber-950/35 px-2.5 py-1.5 text-[11px] text-amber-100"
            >
              <div className="flex items-start gap-1.5 min-w-0">
                <CloudRain className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                <span className="leading-snug">{alert.message}</span>
              </div>
              <button
                type="button"
                onClick={() => onDismissAlert(alert.id)}
                aria-label={isHindi ? 'अलर्ट हटाएं' : 'Dismiss alert'}
                className="shrink-0 text-[10px] font-semibold text-amber-300 hover:text-white"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Honest Browser Foreground Limitation & Native Android Disclosure */}
      {(isTracking || showAndroidDetails) && (
        <div
          data-testid="android-tracking-disclosure"
          className="mt-2 space-y-1 rounded-lg border border-cyan-500/15 bg-[#081020] px-2.5 py-2 text-[10px] sm:text-[11px] text-slate-300 leading-relaxed"
        >
          <p>{disclosures.browserLimitation}</p>
          {showAndroidDetails && (
            <>
              <p className="text-cyan-200/90">{disclosures.nativeAndroidNote}</p>
              <p className="text-slate-400">
                {isHindi
                  ? 'गोपनीयता: GPS निर्देशांक केवल आपके ब्राउज़र से Open-Meteo / Nominatim मौसम अनुरोधों तक सीमित रहते हैं—Gemini AI को कभी नहीं भेजे जाते और न ही सहेजे जाते हैं।'
                  : 'Privacy: GPS coordinates are used strictly for live weather/area lookup and are never sent to Gemini AI or persisted.'}
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
