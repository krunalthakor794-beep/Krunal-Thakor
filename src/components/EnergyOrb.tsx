import { useEffect, useState } from 'react';
import type { AssistantStatus, LanguageCode, WakeWordPhase } from '../types/assistant';
import { getLocalizedCopy } from '../utils/jarvisLogic';
import { getLocalAsiaKolkataDateTime } from '../utils/localClock';

interface EnergyOrbProps {
  status: AssistantStatus;
  language: LanguageCode;
  wakeWordPhase: WakeWordPhase;
  audioLevels: number[];
  interimTranscript: string;
  onOrbClick: () => void;
}

export function EnergyOrb({
  status,
  language,
  wakeWordPhase,
  audioLevels,
  interimTranscript,
  onOrbClick,
}: EnergyOrbProps) {
  const copy = getLocalizedCopy(language);
  const [liveClock, setLiveClock] = useState(() =>
    getLocalAsiaKolkataDateTime(new Date(), 'hi-IN')
  );

  useEffect(() => {
    const updateClock = () => {
      setLiveClock(getLocalAsiaKolkataDateTime(new Date(), 'hi-IN'));
    };
    updateClock();
    const timerId = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timerId);
  }, []);

  const isListening = status === 'listening';
  const isThinking = status === 'thinking';
  const isSpeaking = status === 'speaking';
  const isError = status === 'error';
  const isWakeStandby = wakeWordPhase === 'standby' && status === 'idle';

  const ringColor = isError
    ? '#F43F5E'
    : isListening
      ? '#38BDF8'
      : isThinking
        ? '#F59E0B'
        : '#00D8FF';

  const coreGlow = isError
    ? 'rgba(244, 63, 94, 0.32)'
    : isThinking
      ? 'rgba(245, 158, 11, 0.35)'
      : isListening || isSpeaking
        ? 'rgba(0, 216, 255, 0.45)'
        : isWakeStandby
          ? 'rgba(0, 216, 255, 0.34)'
          : 'rgba(14, 165, 233, 0.25)';

  const statusText = copy.statusLabels[status];

  return (
    <section
      aria-label="Holographic Energy Core and Voice Visualizer"
      className="relative flex flex-col items-center justify-center py-0.5 sm:py-1.5 select-none"
    >
      {/* Interactive Holographic Orb */}
      <button
        type="button"
        onClick={onOrbClick}
        aria-label={isListening ? copy.micStopLabel : copy.micStartLabel}
        data-testid="energy-orb-trigger"
        data-status={status}
        data-wake-phase={wakeWordPhase}
        className="group relative flex h-32 w-32 sm:h-44 sm:w-44 lg:h-52 lg:w-52 xl:h-56 xl:w-56 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-4 focus-visible:ring-offset-[#060A13] transition-transform duration-200 active:scale-[0.98]"
      >
        {/* Outer reactive pulse when active */}
        {(isListening || isSpeaking) && (
          <span
            aria-hidden="true"
            className="animate-orb-pulse absolute inset-3 rounded-full border border-cyan-400/50"
          />
        )}

        {/* Ambient radial core bloom */}
        <div
          aria-hidden="true"
          className="absolute inset-8 rounded-full blur-2xl transition-colors duration-300"
          style={{ backgroundColor: coreGlow }}
        />

        {/* Multi-ring SVG Holographic HUD */}
        <svg
          viewBox="0 0 260 260"
          className="relative z-10 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="jarvisCoreGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#E0F7FF" stopOpacity="0.95" />
              <stop offset="38%" stopColor={ringColor} stopOpacity="0.72" />
              <stop offset="78%" stopColor="#0284C7" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#060A13" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Static precision degree scale outer ring */}
          <circle
            cx="130"
            cy="130"
            r="122"
            fill="none"
            stroke="rgba(56, 189, 248, 0.16)"
            strokeWidth="1"
            strokeDasharray="2 6"
          />

          {/* Outer segmented rotating ring */}
          <g
            className={
              isListening || isThinking || isSpeaking
                ? 'animate-orb-cw-fast origin-[130px_130px]'
                : 'animate-orb-cw origin-[130px_130px]'
            }
          >
            <circle
              cx="130"
              cy="130"
              r="112"
              fill="none"
              stroke={ringColor}
              strokeOpacity="0.55"
              strokeWidth="2"
              strokeDasharray="64 18 20 18"
              strokeLinecap="round"
            />
          </g>

          {/* Mid counter-rotating calibration ring */}
          <g
            className={
              isListening || isThinking || isSpeaking
                ? 'animate-orb-ccw-fast origin-[130px_130px]'
                : 'animate-orb-ccw origin-[130px_130px]'
            }
          >
            <circle
              cx="130"
              cy="130"
              r="94"
              fill="none"
              stroke="#38BDF8"
              strokeOpacity="0.45"
              strokeWidth="1.5"
              strokeDasharray="32 14 8 14"
            />
            <circle
              cx="130"
              cy="130"
              r="84"
              fill="none"
              stroke={ringColor}
              strokeOpacity="0.3"
              strokeWidth="1"
              strokeDasharray="4 8"
            />
          </g>

          {/* Inner reactor segmented ring */}
          <g className="animate-orb-cw origin-[130px_130px]">
            <circle
              cx="130"
              cy="130"
              r="68"
              fill="none"
              stroke={ringColor}
              strokeOpacity="0.75"
              strokeWidth="2.5"
              strokeDasharray="24 10"
            />
          </g>

          {/* Core Energy Sphere */}
          <circle
            cx="130"
            cy="130"
            r="52"
            fill="url(#jarvisCoreGrad)"
            className="animate-orb-breathe origin-[130px_130px]"
          />
          <circle
            cx="130"
            cy="130"
            r="28"
            fill="none"
            stroke="#E0F7FF"
            strokeOpacity="0.7"
            strokeWidth="1.5"
          />
          <circle cx="130" cy="130" r="12" fill="#E0F7FF" fillOpacity="0.9" />
        </svg>
      </button>

      {/* Live Voice Visualizer Bars */}
      <div
        aria-hidden="true"
        className="mt-1 flex h-8 items-center justify-center gap-1 px-4"
        data-testid="voice-visualizer"
      >
        {audioLevels.map((level, index) => {
          const heightPx = Math.round(4 + level * 26);
          return (
            <span
              key={index}
              className="w-1 rounded-full transition-[height,background-color] duration-75"
              style={{
                height: `${heightPx}px`,
                backgroundColor: isError
                  ? 'rgba(244, 63, 94, 0.8)'
                  : isThinking
                    ? 'rgba(245, 158, 11, 0.85)'
                    : isListening || isSpeaking
                      ? 'rgba(0, 216, 255, 0.9)'
                      : isWakeStandby
                        ? 'rgba(56, 189, 248, 0.45)'
                        : 'rgba(56, 189, 248, 0.28)',
              }}
            />
          );
        })}
      </div>

      {/* Explicit Status Readout (Text + Glyph, non-hue-only) */}
      <div className="mt-1.5 flex flex-col items-center gap-1 text-center">
        <div
          role="status"
          aria-live="polite"
          data-testid="assistant-status"
          className={`flex items-center gap-2 font-display text-sm sm:text-base font-semibold tracking-wide ${
            isError
              ? 'text-rose-400'
              : isThinking
                ? 'text-amber-300'
                : isListening || isSpeaking
                  ? 'text-cyan-300'
                  : isWakeStandby
                    ? 'text-cyan-200'
                    : 'text-sky-200/85'
          }`}
        >
          <span aria-hidden="true" className="text-xs">
            {isError ? '▲' : isThinking ? '◆' : isListening || isSpeaking ? '●' : '○'}
          </span>
          <span>{statusText}</span>
        </div>

        {/* Real-Time Client Clock (Asia/Kolkata · hi-IN) */}
        <div
          data-testid="live-clock-display"
          aria-label="Live IST clock"
          className="mt-0.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-lg border border-cyan-500/20 bg-[#060A13]/75 px-3 py-1 font-mono text-[11px] sm:text-xs tabular-nums text-cyan-200/95"
        >
          <span className="font-semibold text-cyan-300">{liveClock.timeStr}</span>
          <span aria-hidden="true" className="text-cyan-500/50">·</span>
          <span className="text-slate-300">{liveClock.dateStr}</span>
          <span className="hidden sm:inline text-[10px] text-cyan-400/75">
            (IST · {liveClock.timeZone})
          </span>
        </div>

        {isWakeStandby && (
          <p className="text-xs text-cyan-300/90" data-testid="wake-standby-hint">
            {copy.wakeWordStandbyHint}
          </p>
        )}

        {/* Live Interim Speech Transcript Preview */}
        {interimTranscript && (
          <p
            aria-live="polite"
            className="mt-1 max-w-xs sm:max-w-sm rounded-lg border border-cyan-500/25 bg-[#0B1221]/90 px-3 py-1.5 text-xs sm:text-sm text-cyan-100"
          >
            “{interimTranscript}”
          </p>
        )}
      </div>
    </section>
  );
}
