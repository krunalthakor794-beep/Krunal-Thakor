import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Contact, ExternalLink, MapPin, Navigation, Phone, Search, Sparkles, Volume2, X } from 'lucide-react';
import type {
  ChatActionButton,
  ChatMessage,
  LanguageCode,
  ManualPhoneFallbackConfig,
  QuickCommand,
  SkillActionLink,
} from '../types/assistant';
import { combineCountryCodeAndPhone } from '../utils/contactPicker';
import { formatAssistantTimestamp, getLocalizedCopy } from '../utils/jarvisLogic';
import {
  getWhatsAppWorkflowCopy,
  validatePhoneNumberWithCountryCode,
} from '../utils/whatsappWorkflow';

interface ChatHistoryProps {
  messages: ChatMessage[];
  language: LanguageCode;
  isThinking: boolean;
  isPickingContact?: boolean;
  isLocatingWeather?: boolean;
  isWhatsAppAwaitingRecipient?: boolean;
  quickCommands: QuickCommand[];
  onQuickCommand: (prompt: string) => void;
  onReplaySpeech: (text: string, msgLang: LanguageCode) => void;
  onActionButton?: (kind: ChatActionButton['kind']) => void;
  onActionLinkClick?: (link: SkillActionLink) => void;
  onSubmitManualPhone?: (fullPhone: string, recipientNameHint?: string) => void;
  onSubmitManualCity?: (cityName: string) => void;
}

function ManualPhoneFallbackForm({
  config,
  language,
  onSubmitManualPhone,
}: {
  config: ManualPhoneFallbackConfig;
  language: LanguageCode;
  onSubmitManualPhone: (fullPhone: string, recipientNameHint?: string) => void;
}) {
  const waCopy = getWhatsAppWorkflowCopy(language);
  const [countryCode, setCountryCode] = useState(
    config.defaultCountryCode || '+91'
  );
  const [phoneDigits, setPhoneDigits] = useState(config.initialPhone ?? '');
  const [inlineError, setInlineError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const combined = combineCountryCodeAndPhone(countryCode, phoneDigits);
    const validation = validatePhoneNumberWithCountryCode(combined);

    if (!validation.valid || !validation.e164) {
      setInlineError(
        validation.missingCountryCode
          ? waCopy.missingCountryCodeDisplay
          : waCopy.invalidNumberDisplay
      );
      return;
    }

    setInlineError(null);
    onSubmitManualPhone(validation.e164, config.recipientNameHint);
  };

  return (
    <form
      onSubmit={handleSubmit}
      data-testid="manual-phone-fallback-form"
      className="mt-3 rounded-xl border border-cyan-500/30 bg-[#081020]/90 p-3 space-y-2.5"
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-cyan-200">
        <Phone className="h-3.5 w-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
        <span>{waCopy.manualPhoneHeading}</span>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <input
            type="text"
            value={countryCode}
            onChange={(e) => {
              setCountryCode(e.target.value);
              if (inlineError) setInlineError(null);
            }}
            aria-label={waCopy.countryCodeAria}
            data-testid="manual-country-code-input"
            inputMode="tel"
            maxLength={6}
            className="h-11 w-14 shrink-0 rounded-lg border border-cyan-500/35 bg-[#0B1221] px-2 text-center font-mono text-sm font-semibold text-cyan-200 focus:border-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
          />

          <input
            type="tel"
            value={phoneDigits}
            onChange={(e) => {
              setPhoneDigits(e.target.value);
              if (inlineError) setInlineError(null);
            }}
            aria-label={waCopy.phoneInputAria}
            data-testid="manual-phone-input"
            inputMode="tel"
            placeholder={waCopy.phoneInputPlaceholder}
            className="h-11 min-w-0 flex-1 rounded-lg border border-cyan-500/35 bg-[#0B1221] px-3 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
          />
        </div>

        <button
          type="submit"
          data-testid="manual-phone-submit"
          className="h-11 w-full sm:w-auto shrink-0 rounded-lg bg-cyan-500 px-4 text-xs sm:text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 whitespace-nowrap"
        >
          {waCopy.useNumberBtn}
        </button>
      </div>

      {inlineError && (
        <p
          role="alert"
          data-testid="manual-phone-error"
          className="text-xs text-rose-300 leading-snug"
        >
          {inlineError}
        </p>
      )}
    </form>
  );
}

function ManualCityFallbackForm({
  language,
  onSubmitManualCity,
}: {
  language: LanguageCode;
  onSubmitManualCity: (cityName: string) => void;
}) {
  const isHindi = language === 'hi-IN';
  const [cityInput, setCityInput] = useState('');
  const [inlineError, setInlineError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = cityInput.trim();
    if (cleaned.length < 2) {
      setInlineError(
        isHindi ? 'कृपया सही शहर का नाम लिखें।' : 'Please enter a valid city name.'
      );
      return;
    }
    setInlineError(null);
    onSubmitManualCity(cleaned);
    setCityInput('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      data-testid="manual-city-fallback-form"
      className="mt-3 rounded-xl border border-cyan-500/30 bg-[#081020]/90 p-3 space-y-2"
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-cyan-200">
        <Search className="h-3.5 w-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
        <span>
          {isHindi
            ? 'शहर का नाम दर्ज करें (Manual City Entry)'
            : 'Enter City Name Manually'}
        </span>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={cityInput}
          onChange={(e) => {
            setCityInput(e.target.value);
            if (inlineError) setInlineError(null);
          }}
          aria-label={isHindi ? 'शहर का नाम' : 'City name'}
          data-testid="manual-city-input"
          placeholder={isHindi ? 'जैसे मुंबई, जयपुर, सूरत...' : 'e.g. Mumbai, Jaipur, Surat...'}
          className="h-11 min-w-0 flex-1 rounded-lg border border-cyan-500/35 bg-[#0B1221] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
        />
        <button
          type="submit"
          data-testid="manual-city-submit"
          className="h-11 w-full sm:w-auto shrink-0 rounded-lg bg-cyan-500 px-4 text-xs sm:text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 whitespace-nowrap"
        >
          {isHindi ? 'मौसम देखें' : 'Get Weather'}
        </button>
      </div>

      {inlineError && (
        <p role="alert" className="text-xs text-rose-300 leading-snug">
          {inlineError}
        </p>
      )}
    </form>
  );
}

export function ChatHistory({
  messages,
  language,
  isThinking,
  isPickingContact = false,
  isLocatingWeather = false,
  isWhatsAppAwaitingRecipient = false,
  quickCommands,
  onQuickCommand,
  onReplaySpeech,
  onActionButton,
  onActionLinkClick,
  onSubmitManualPhone,
  onSubmitManualCity,
}: ChatHistoryProps) {
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const copy = getLocalizedCopy(language);

  let lastManualFallbackIndex = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].manualPhoneFallback) {
      lastManualFallbackIndex = i;
      break;
    }
  }

  let lastManualCityFallbackIndex = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].manualCityFallback) {
      lastManualCityFallbackIndex = i;
      break;
    }
  }

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isThinking]);

  return (
    <div
      className="flex flex-1 flex-col min-h-0 rounded-2xl border border-cyan-500/20 bg-[#0B1221]/85"
      data-testid="chat-history-panel"
    >
      <div className="hud-scroll flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 flex flex-col">
        {messages.length === 0 ? (
          <div className="my-auto flex flex-col items-center py-2 sm:py-6 text-center">
            <div className="mb-2.5 flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-500/10 text-cyan-300">
              <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </div>
            <h2 className="font-display text-base sm:text-xl font-semibold text-sky-50 max-w-md text-balance">
              {copy.emptyTitle}
            </h2>
            <p className="mt-1.5 max-w-md text-xs sm:text-sm text-slate-300 leading-relaxed">
              {copy.emptySubtitle}
            </p>

            {/* Quick Prompt Action Buttons */}
            <div className="mt-3.5 sm:mt-5 grid w-full max-w-lg grid-cols-2 gap-2 sm:gap-2.5">
              {quickCommands.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => onQuickCommand(cmd.prompt)}
                  className="min-h-[44px] rounded-xl border border-cyan-500/25 bg-[#0F1B33]/80 px-3 py-2 text-left text-xs sm:text-sm font-medium text-sky-100 transition-colors hover:border-cyan-400/60 hover:bg-cyan-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  {cmd.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, msgIdx) => {
            const isUser = msg.role === 'user';
            const showManualFallback = Boolean(
              msg.manualPhoneFallback &&
                isWhatsAppAwaitingRecipient &&
                msgIdx === lastManualFallbackIndex &&
                onSubmitManualPhone
            );
            const showManualCityFallback = Boolean(
              msg.manualCityFallback &&
                msgIdx === lastManualCityFallbackIndex &&
                onSubmitManualCity
            );
            return (
              <article
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-1 flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                  <span className={isUser ? 'text-sky-300' : 'text-cyan-300'}>
                    {isUser ? (language === 'hi-IN' ? 'आप' : 'You') : 'J.A.R.V.I.S.'}
                  </span>
                  {msg.skillTitle && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-sky-300/90 font-sans">{msg.skillTitle}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <time>{formatAssistantTimestamp(msg.timestamp, language)}</time>
                </div>

                <div
                  className={`max-w-[90%] sm:max-w-[84%] rounded-2xl px-4 py-3 text-sm sm:text-[15px] leading-relaxed ${
                    msg.isError
                      ? 'border border-rose-500/40 bg-rose-950/40 text-rose-100'
                      : isUser
                        ? 'border border-sky-400/35 bg-sky-600/25 text-sky-50'
                        : 'border border-cyan-500/25 bg-[#0F1B33]/90 text-slate-100'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>

                  {msg.details && msg.details.length > 0 && (
                    <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-cyan-500/15 pt-2.5 text-xs">
                      {msg.details.map((item, idx) => (
                        <div key={idx} className="flex flex-col gap-0.5">
                          <dt className="text-slate-400">{item.label}</dt>
                          <dd className="font-mono tabular-nums text-cyan-100 break-words">
                            {item.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}

                  {showManualFallback && msg.manualPhoneFallback && onSubmitManualPhone && (
                    <ManualPhoneFallbackForm
                      config={msg.manualPhoneFallback}
                      language={language}
                      onSubmitManualPhone={onSubmitManualPhone}
                    />
                  )}

                  {showManualCityFallback && onSubmitManualCity && (
                    <ManualCityFallbackForm
                      language={language}
                      onSubmitManualCity={onSubmitManualCity}
                    />
                  )}

                  {msg.actionButtons && msg.actionButtons.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-cyan-500/15 pt-2.5">
                      {msg.actionButtons.map((btn) => {
                        const disabled =
                          (btn.kind === 'pick-contact' && isPickingContact) ||
                          (btn.kind === 'use-location-weather' && isLocatingWeather);
                        return (
                          <button
                            key={btn.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => onActionButton?.(btn.kind)}
                            data-testid={`chat-action-${btn.kind}`}
                            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                              disabled
                                ? 'cursor-wait border border-cyan-500/20 bg-cyan-950/40 text-cyan-400/60'
                                : btn.variant === 'secondary'
                                  ? 'border border-cyan-500/35 bg-[#0B1221] text-cyan-200 hover:bg-cyan-500/15'
                                  : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                            }`}
                          >
                            {btn.kind === 'pick-contact' ? (
                              <Contact className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            ) : btn.kind === 'use-location-weather' ? (
                              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            ) : btn.kind === 'start-live-tracking' ? (
                              <Navigation className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            ) : btn.kind === 'enter-city-weather' ? (
                              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            ) : (
                              <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <span>{btn.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {msg.actionLinks && msg.actionLinks.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-cyan-500/15 pt-2.5">
                      {msg.actionLinks.map((link, idx) => (
                        <a
                          key={idx}
                          href={link.href}
                          target={link.isExternal && /^https?:\/\//i.test(link.href) ? '_blank' : undefined}
                          rel={link.isExternal && /^https?:\/\//i.test(link.href) ? 'noopener noreferrer' : undefined}
                          onClick={(event) => {
                            onActionLinkClick?.(link);
                            if (link.href.startsWith('intent://')) {
                              event.preventDefault();
                              window.location.href = link.href;
                            }
                          }}
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                            link.variant === 'secondary'
                              ? 'border border-cyan-500/35 bg-[#0B1221] text-cyan-200 hover:bg-cyan-500/15'
                              : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                          }`}
                        >
                          <span>{link.label}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  )}

                  {!isUser && !msg.isError && (
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => onReplaySpeech(msg.text, msg.language)}
                        aria-label={copy.replayLabel}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-cyan-300 hover:bg-cyan-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 transition-colors"
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{copy.replayLabel}</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}

        {isThinking && (
          <div className="flex flex-col items-start" aria-live="polite">
            <span className="mb-1 text-xs font-mono text-cyan-300">J.A.R.V.I.S.</span>
            <div className="flex items-center gap-2 rounded-2xl border border-amber-400/30 bg-[#0F1B33]/90 px-4 py-3 text-sm text-amber-200">
              <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" aria-hidden="true" />
              <span>{copy.statusLabels.thinking}</span>
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>
    </div>
  );
}
