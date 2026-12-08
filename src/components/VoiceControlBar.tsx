import { useRef, type FormEvent, type RefObject } from 'react';
import { Camera, Mic, MicOff, Radio, Send, Square, Volume2, VolumeX } from 'lucide-react';
import type { LanguageCode, MicPermissionState } from '../types/assistant';
import { getLocalizedCopy } from '../utils/jarvisLogic';

interface VoiceControlBarProps {
  language: LanguageCode;
  textInput: string;
  onTextInputChange: (value: string) => void;
  onSubmitText: () => void;
  isListening: boolean;
  isSpeaking: boolean;
  isThinking: boolean;
  isMuted: boolean;
  wakeWordEnabled: boolean;
  permissionState: MicPermissionState;
  recognitionSupported: boolean;
  onToggleListening: () => void;
  onToggleWakeWord: () => void;
  onStopListening: () => void;
  onStopSpeaking: () => void;
  onToggleMute: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
  onSelectImage: (file: File) => void;
}

export function VoiceControlBar({
  language,
  textInput,
  onTextInputChange,
  onSubmitText,
  isListening,
  isSpeaking,
  isThinking,
  isMuted,
  wakeWordEnabled,
  permissionState,
  recognitionSupported,
  onToggleListening,
  onToggleWakeWord,
  onStopListening,
  onStopSpeaking,
  onToggleMute,
  inputRef,
  onSelectImage,
}: VoiceControlBarProps) {
  const copy = getLocalizedCopy(language);
  const micDisabled = !recognitionSupported || permissionState === 'unsupported';
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (textInput.trim() && !isThinking) {
      onSubmitText();
    }
  };

  return (
    <div className="flex flex-col gap-2.5 sm:gap-3">
      {/* Hands-Free Start JARVIS / Stop JARVIS & Stop Listening Row */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {!wakeWordEnabled ? (
          <button
            type="button"
            onClick={onToggleWakeWord}
            data-testid="start-jarvis-button"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-cyan-400/60 bg-cyan-500/15 px-5 py-2 text-xs sm:text-sm font-semibold text-cyan-100 transition-colors hover:border-cyan-300 hover:bg-cyan-500/25 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{copy.startJarvisLabel}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleWakeWord}
            data-testid="stop-jarvis-button"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-rose-400/60 bg-rose-500/20 px-5 py-2 text-xs sm:text-sm font-semibold text-rose-100 transition-colors hover:bg-rose-500/30 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <Square className="h-3.5 w-3.5 fill-current shrink-0" aria-hidden="true" />
            <span>{copy.stopJarvisLabel}</span>
          </button>
        )}

        {isListening && (
          <button
            type="button"
            onClick={onStopListening}
            data-testid="stop-listening-button"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-2 text-xs sm:text-sm font-semibold text-amber-100 transition-colors hover:bg-amber-500/25 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <Square className="h-3.5 w-3.5 fill-current shrink-0" aria-hidden="true" />
            <span>{copy.micStopLabel}</span>
          </button>
        )}
      </div>

      {/* Primary Ergonomic Voice Deck (Thumb-friendly on Android Mobile Chrome) */}
      <div className="flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? copy.unmuteLabel : copy.muteLabel}
          aria-pressed={isMuted}
          className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            isMuted
              ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
              : 'border-cyan-500/30 bg-[#0B1221] text-cyan-200 hover:border-cyan-400/60 hover:bg-cyan-500/10'
          }`}
        >
          {isMuted ? (
            <VolumeX className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Volume2 className="h-5 w-5" aria-hidden="true" />
          )}
        </button>

        {/* Large Central Microphone Button */}
        <button
          type="button"
          onClick={onToggleListening}
          disabled={micDisabled || isThinking}
          aria-label={
            micDisabled
              ? copy.micUnsupportedLabel
              : isListening
                ? copy.micStopLabel
                : copy.micStartLabel
          }
          aria-pressed={isListening}
          data-testid="mic-button"
          className={`relative flex h-16 w-16 sm:h-[72px] sm:w-[72px] items-center justify-center rounded-full border-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#060A13] ${
            micDisabled
              ? 'cursor-not-allowed border-slate-700 bg-slate-900/70 text-slate-500'
              : isListening
                ? 'border-cyan-200 bg-cyan-500 text-slate-950 shadow-[0_0_28px_rgba(0,216,255,0.6)] scale-105'
                : 'border-cyan-400/70 bg-[#0E223D] text-cyan-200 hover:border-cyan-300 hover:bg-cyan-500/20 active:scale-95'
          }`}
        >
          {micDisabled ? (
            <MicOff className="h-7 w-7" aria-hidden="true" />
          ) : (
            <Mic className="h-7 w-7" aria-hidden="true" />
          )}
        </button>

        {/* Stop Speaking Button (active during speech synthesis) */}
        <button
          type="button"
          onClick={onStopSpeaking}
          disabled={!isSpeaking}
          aria-label={copy.stopSpeakingLabel}
          className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            isSpeaking
              ? 'border-rose-400/60 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
              : 'cursor-not-allowed border-slate-800 bg-[#0B1221]/60 text-slate-600'
          }`}
        >
          <Square className="h-4 w-4 fill-current" aria-hidden="true" />
        </button>
      </div>

      {/* Text Input & Fallback Chat Form */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 rounded-2xl border border-cyan-500/25 bg-[#0B1221] p-1.5 focus-within:border-cyan-400/70"
      >
        <label htmlFor="jarvis-text-input" className="sr-only">
          {copy.inputPlaceholder}
        </label>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          disabled={isThinking}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onSelectImage(file);
            event.currentTarget.value = '';
          }}
          aria-label={language === 'hi-IN' ? 'प्रोडक्ट फोटो स्कैन करें' : 'Scan product photo'}
        />
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          disabled={isThinking}
          aria-label={language === 'hi-IN' ? 'प्रोडक्ट फोटो स्कैन करें' : 'Scan product photo'}
          title={language === 'hi-IN' ? 'प्रोडक्ट फोटो स्कैन करें' : 'Scan product photo'}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/10 disabled:opacity-50"
        >
          <Camera className="h-5 w-5" aria-hidden="true" />
        </button>
        <input
          id="jarvis-text-input"
          ref={inputRef}
          type="text"
          value={textInput}
          onChange={(e) => onTextInputChange(e.target.value)}
          placeholder={
            micDisabled || permissionState === 'denied'
              ? copy.fallbackInputPlaceholder
              : copy.inputPlaceholder
          }
          disabled={isThinking}
          className="min-h-[44px] flex-1 bg-transparent px-3 text-sm sm:text-base text-slate-100 placeholder:text-slate-400 focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!textInput.trim() || isThinking}
          aria-label={copy.sendLabel}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 whitespace-nowrap shrink-0"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">{copy.sendLabel}</span>
        </button>
      </form>
    </div>
  );
}
