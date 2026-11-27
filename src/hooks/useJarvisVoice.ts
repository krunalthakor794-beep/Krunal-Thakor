import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AssistantStatus,
  LanguageCode,
  MicPermissionState,
  SpeechSupportInfo,
  WakeWordPhase,
} from '../types/assistant';
import {
  detectWakeWordPhrase,
  mapSpeechErrorToMessage,
  sanitizeTextForSpeech,
  selectPreferredVoice,
} from '../utils/jarvisLogic';
import { playWakeActivationSound } from '../utils/soundEffects';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognitionLike, ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((this: SpeechRecognitionLike, ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function checkContinuousSupport(ctor: SpeechRecognitionConstructor | null): boolean {
  if (!ctor) return false;
  try {
    if ('continuous' in ctor.prototype) return true;
    const probe = new ctor();
    return 'continuous' in probe;
  } catch {
    return false;
  }
}

interface UseJarvisVoiceOptions {
  language: LanguageCode;
  isMuted: boolean;
  isThinking: boolean;
  isExternalBusy?: boolean;
  followUpActive?: boolean;
  onFinalTranscript: (transcript: string) => void;
  onVoiceError: (message: string, isPermissionError: boolean) => void;
}

export function useJarvisVoice({
  language,
  isMuted,
  isThinking,
  isExternalBusy = false,
  followUpActive = false,
  onFinalTranscript,
  onVoiceError,
}: UseJarvisVoiceOptions) {
  const [support] = useState<SpeechSupportInfo>(() => {
    const ctor = getSpeechRecognitionCtor();
    return {
      recognitionSupported: Boolean(ctor),
      continuousSupported: checkContinuousSupport(ctor),
      synthesisSupported:
        typeof window !== 'undefined' && 'speechSynthesis' in window,
    };
  });

  const [permissionState, setPermissionState] = useState<MicPermissionState>(() =>
    getSpeechRecognitionCtor() ? 'prompt' : 'unsupported'
  );
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [wakeWordPhase, setWakeWordPhase] = useState<WakeWordPhase>('off');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioLevels, setAudioLevels] = useState<number[]>(() =>
    Array.from({ length: 24 }, () => 0.12)
  );
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recognitionModeRef = useRef<'manual' | 'wake' | null>(null);
  const finalTranscriptRef = useRef('');
  const hasSubmittedRef = useRef(false);

  // Wake-word tracking refs
  const wakeWordEnabledRef = useRef(false);
  const wakeWordPhaseRef = useRef<WakeWordPhase>('off');
  const wakeSearchOffsetRef = useRef(0);
  const wakeMatchStartOffsetRef = useRef(0);
  const wakeLeadingCommandRef = useRef('');
  const wakeCapturedCommandRef = useRef('');
  const wakePauseTimerRef = useRef<number | null>(null);
  const wakeRestartTimerRef = useRef<number | null>(null);
  const wakeFatalErrorRef = useRef(false);
  const wakeConsecutiveErrorsRef = useRef(0);
  const isBusyRef = useRef(false);

  const animFrameRef = useRef<number | null>(null);
  const speechWatchdogRef = useRef<number | null>(null);
  const speakDelayTimerRef = useRef<number | null>(null);
  const followUpActiveRef = useRef(followUpActive);
  const lastInputWasManualVoiceRef = useRef(false);
  const manualWorkflowVoiceRef = useRef(false);
  const onFinalRef = useRef(onFinalTranscript);
  const onErrorRef = useRef(onVoiceError);

  followUpActiveRef.current = followUpActive;
  onFinalRef.current = onFinalTranscript;
  onErrorRef.current = onVoiceError;
  isBusyRef.current = isThinking || isSpeaking || isExternalBusy;

  useEffect(() => {
    if (!followUpActive) {
      lastInputWasManualVoiceRef.current = false;
      manualWorkflowVoiceRef.current = false;
    }
  }, [followUpActive]);

  const setWakePhaseSync = useCallback((phase: WakeWordPhase) => {
    wakeWordPhaseRef.current = phase;
    setWakeWordPhase(phase);
  }, []);

  const clearWakeTimers = useCallback(() => {
    if (wakePauseTimerRef.current !== null) {
      window.clearTimeout(wakePauseTimerRef.current);
      wakePauseTimerRef.current = null;
    }
    if (wakeRestartTimerRef.current !== null) {
      window.clearTimeout(wakeRestartTimerRef.current);
      wakeRestartTimerRef.current = null;
    }
  }, []);

  // Passive read-only permission query (never prompts the user automatically)
  useEffect(() => {
    if (!support.recognitionSupported) {
      setPermissionState('unsupported');
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      let mounted = true;
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((permStatus) => {
          if (!mounted) return;
          if (
            permStatus.state === 'granted' ||
            permStatus.state === 'denied' ||
            permStatus.state === 'prompt'
          ) {
            setPermissionState(permStatus.state);
          }
          permStatus.onchange = () => {
            if (!mounted) return;
            if (
              permStatus.state === 'granted' ||
              permStatus.state === 'denied' ||
              permStatus.state === 'prompt'
            ) {
              setPermissionState(permStatus.state);
            }
          };
        })
        .catch(() => {
          // Ignore browsers without microphone permission query support
        });
      return () => {
        mounted = false;
      };
    }
  }, [support.recognitionSupported]);

  // Load SpeechSynthesis voices asynchronously
  useEffect(() => {
    if (!support.synthesisSupported) return;

    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices();
      if (available.length > 0) {
        setVoices(available);
      }
    };

    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, [support.synthesisSupported]);

  // Harmonic visualizer animation while listening or speaking
  useEffect(() => {
    const activeWave = isListening || isSpeaking;
    if (!activeWave) {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      setAudioLevels(Array.from({ length: 24 }, () => 0.12));
      return;
    }

    let phase = 0;
    const tick = () => {
      phase += isListening ? 0.16 : 0.22;
      const next = Array.from({ length: 24 }, (_, idx) => {
        const centerDist = Math.abs(idx - 11.5) / 12;
        const envelope = 1 - centerDist * 0.55;
        const waveA = Math.sin(phase + idx * 0.45);
        const waveB = Math.cos(phase * 1.35 - idx * 0.32);
        const energy = (0.45 + 0.35 * waveA + 0.2 * waveB) * envelope;
        return Math.max(0.14, Math.min(1, energy));
      });
      setAudioLevels(next);
      animFrameRef.current = requestAnimationFrame(tick);
    };

    animFrameRef.current = requestAnimationFrame(tick);
    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [isListening, isSpeaking]);

  const stopSpeaking = useCallback(() => {
    if (speakDelayTimerRef.current !== null) {
      window.clearTimeout(speakDelayTimerRef.current);
      speakDelayTimerRef.current = null;
    }
    if (speechWatchdogRef.current !== null) {
      window.clearTimeout(speechWatchdogRef.current);
      speechWatchdogRef.current = null;
    }
    if (
      support.synthesisSupported &&
      (window.speechSynthesis.speaking || window.speechSynthesis.pending)
    ) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, [support.synthesisSupported]);

  const speak = useCallback(
    (rawText: string, targetLang: LanguageCode = language) => {
      if (isMuted || !support.synthesisSupported) {
        return;
      }

      const cleaned = sanitizeTextForSpeech(rawText);
      if (!cleaned) return;

      try {
        if (speakDelayTimerRef.current !== null) {
          window.clearTimeout(speakDelayTimerRef.current);
          speakDelayTimerRef.current = null;
        }
        if (speechWatchdogRef.current !== null) {
          window.clearTimeout(speechWatchdogRef.current);
          speechWatchdogRef.current = null;
        }

        const synth = window.speechSynthesis;
        const wasActive = Boolean(synth.speaking || synth.pending);
        if (wasActive) {
          synth.cancel();
        }

        const utterance = new SpeechSynthesisUtterance(cleaned);
        utterance.lang = targetLang;
        utterance.rate = 1.0;
        utterance.pitch = 1.0;

        const currentVoices = voices.length > 0 ? voices : synth.getVoices();
        const chosenVoice = selectPreferredVoice(currentVoices, targetLang);
        if (chosenVoice) {
          utterance.voice = chosenVoice;
        }

        utterance.onstart = () => {
          setIsSpeaking(true);
        };

        utterance.onend = () => {
          if (speechWatchdogRef.current !== null) {
            window.clearTimeout(speechWatchdogRef.current);
            speechWatchdogRef.current = null;
          }
          setIsSpeaking(false);
        };

        utterance.onerror = () => {
          if (speechWatchdogRef.current !== null) {
            window.clearTimeout(speechWatchdogRef.current);
            speechWatchdogRef.current = null;
          }
          setIsSpeaking(false);
        };

        const estimatedMs = Math.max(4000, Math.min(45000, cleaned.length * 95));
        speechWatchdogRef.current = window.setTimeout(() => {
          setIsSpeaking(false);
        }, estimatedMs);

        setIsSpeaking(true);

        const dispatchSpeech = () => {
          try {
            if (synth.paused && typeof synth.resume === 'function') {
              synth.resume();
            }
            synth.speak(utterance);
          } catch {
            setIsSpeaking(false);
          }
        };

        if (wasActive) {
          speakDelayTimerRef.current = window.setTimeout(() => {
            speakDelayTimerRef.current = null;
            dispatchSpeech();
          }, 60);
        } else {
          dispatchSpeech();
        }
      } catch {
        setIsSpeaking(false);
      }
    },
    [isMuted, language, support.synthesisSupported, voices]
  );

  useEffect(() => {
    if (isMuted) {
      stopSpeaking();
    }
  }, [isMuted, stopSpeaking]);

  const abortActiveRecognition = useCallback(() => {
    if (recognitionRef.current) {
      const current = recognitionRef.current;
      recognitionRef.current = null;
      recognitionModeRef.current = null;
      try {
        current.onend = null;
        current.onerror = null;
        current.onresult = null;
        current.abort();
      } catch {
        // Ignore abort errors
      }
    }
  }, []);

  const finalizeWakeCommand = useCallback(() => {
    clearWakeTimers();
    const command = wakeCapturedCommandRef.current.trim();
    wakeLeadingCommandRef.current = '';
    wakeCapturedCommandRef.current = '';
    setInterimTranscript('');
    setIsListening(false);

    if (wakeWordEnabledRef.current) {
      setWakePhaseSync('standby');
    } else {
      setWakePhaseSync('off');
    }

    abortActiveRecognition();

    if (command) {
      onFinalRef.current(command);
    }
  }, [abortActiveRecognition, clearWakeTimers, setWakePhaseSync]);

  const startWakeSession = useCallback(
    (startAwake = false) => {
      const RecognitionCtor = getSpeechRecognitionCtor();
      if (!RecognitionCtor || !wakeWordEnabledRef.current || isBusyRef.current) {
        return;
      }

      abortActiveRecognition();
      clearWakeTimers();

      wakeSearchOffsetRef.current = 0;
      wakeMatchStartOffsetRef.current = 0;
      wakeLeadingCommandRef.current = '';
      wakeCapturedCommandRef.current = '';

      if (startAwake) {
        setWakePhaseSync('awake');
        setIsListening(true);
        wakePauseTimerRef.current = window.setTimeout(() => {
          finalizeWakeCommand();
        }, 7500);
      }

      const recognition = new RecognitionCtor();
      recognition.lang = language;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        wakeConsecutiveErrorsRef.current = 0;
        setPermissionState('granted');
        if (wakeWordPhaseRef.current === 'off') {
          setWakePhaseSync('standby');
        }
      };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      wakeConsecutiveErrorsRef.current = 0;

      if (wakeWordPhaseRef.current === 'standby') {
        let combined = '';
        for (let i = wakeSearchOffsetRef.current; i < event.results.length; i += 1) {
          combined += `${event.results[i]?.[0]?.transcript ?? ''} `;
        }

        const match = detectWakeWordPhrase(combined);
        if (match.detected) {
          playWakeActivationSound();
          setWakePhaseSync('awake');
          setIsListening(true);

          wakeMatchStartOffsetRef.current = wakeSearchOffsetRef.current;
          wakeLeadingCommandRef.current = match.trailingCommand;
          wakeCapturedCommandRef.current = match.trailingCommand;
          setInterimTranscript(match.trailingCommand);

          // Wait for pause if trailing command exists, or up to 7s for user to begin speaking
          const initialTimeoutMs = match.trailingCommand ? 1600 : 7000;
          clearWakeTimers();
          wakePauseTimerRef.current = window.setTimeout(() => {
            finalizeWakeCommand();
          }, initialTimeoutMs);
        } else {
          // Advance offset past finalized non-wake results to keep buffer lean
          let nextOffset = wakeSearchOffsetRef.current;
          while (
            nextOffset < event.results.length &&
            event.results[nextOffset]?.isFinal
          ) {
            nextOffset += 1;
          }
          wakeSearchOffsetRef.current = nextOffset;
        }
        return;
      }

      if (wakeWordPhaseRef.current === 'awake') {
        let fullUtterance = '';
        let hasNewFinal = false;

        for (let i = wakeMatchStartOffsetRef.current; i < event.results.length; i += 1) {
          const res = event.results[i];
          const text = res?.[0]?.transcript ?? '';
          if (text) {
            fullUtterance += `${text} `;
          }
          if (res?.isFinal) {
            hasNewFinal = true;
          }
        }

        const wakeMatch = detectWakeWordPhrase(fullUtterance);
        const combinedCommand = wakeMatch.detected
          ? wakeMatch.trailingCommand
          : [wakeLeadingCommandRef.current, fullUtterance.trim()]
              .filter(Boolean)
              .join(' ')
              .trim();

        wakeCapturedCommandRef.current = combinedCommand;
        setInterimTranscript(combinedCommand);

        clearWakeTimers();
        const pauseDelay = combinedCommand
          ? hasNewFinal
            ? 850
            : 1500
          : 6000;

        wakePauseTimerRef.current = window.setTimeout(() => {
          finalizeWakeCommand();
        }, pauseDelay);
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (event.error === 'no-speech' || event.error === 'aborted') {
        return;
      }

      const mapped = mapSpeechErrorToMessage(event.error, language);
      if (
        mapped.isPermissionError ||
        event.error === 'audio-capture' ||
        event.error === 'network'
      ) {
        wakeFatalErrorRef.current = true;
        if (mapped.isPermissionError) {
          setPermissionState('denied');
        }
        wakeWordEnabledRef.current = false;
        setWakeWordEnabled(false);
        setWakePhaseSync('off');
        setIsListening(false);
        setInterimTranscript('');
        clearWakeTimers();
        onErrorRef.current(mapped.message, mapped.isPermissionError);
      } else {
        wakeConsecutiveErrorsRef.current += 1;
        if (wakeConsecutiveErrorsRef.current >= 4) {
          wakeFatalErrorRef.current = true;
          wakeWordEnabledRef.current = false;
          setWakeWordEnabled(false);
          setWakePhaseSync('off');
          setIsListening(false);
          onErrorRef.current(mapped.message, false);
        }
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      recognitionModeRef.current = null;

      // If user was actively speaking a command when recognition ended, submit it
      if (wakeWordPhaseRef.current === 'awake' && wakeCapturedCommandRef.current.trim()) {
        finalizeWakeCommand();
        return;
      }

      if (wakeWordPhaseRef.current === 'awake') {
        setIsListening(false);
        setInterimTranscript('');
        setWakePhaseSync(wakeWordEnabledRef.current ? 'standby' : 'off');
      }

      // Automatically restart continuous wake-word recognition if still enabled and page is active
      if (
        wakeWordEnabledRef.current &&
        !wakeFatalErrorRef.current &&
        !isBusyRef.current &&
        (typeof document === 'undefined' || !document.hidden)
      ) {
        clearWakeTimers();
        wakeRestartTimerRef.current = window.setTimeout(() => {
          if (
            wakeWordEnabledRef.current &&
            !wakeFatalErrorRef.current &&
            !isBusyRef.current &&
            (typeof document === 'undefined' || !document.hidden)
          ) {
            startWakeSession();
          }
        }, 350);
      }
    };

    recognitionRef.current = recognition;
    recognitionModeRef.current = 'wake';

    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      recognitionModeRef.current = null;
      if (
        wakeWordEnabledRef.current &&
        !wakeFatalErrorRef.current &&
        (typeof document === 'undefined' || !document.hidden)
      ) {
        wakeRestartTimerRef.current = window.setTimeout(() => {
          startWakeSession();
        }, 600);
      }
    }
  },
  [
    abortActiveRecognition,
    clearWakeTimers,
    finalizeWakeCommand,
    language,
    setWakePhaseSync,
  ]);

  // Pause wake recognition when page becomes hidden/locked; resume when open & active again
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleVisibilityChange = () => {
      if (!wakeWordEnabledRef.current) return;

      if (document.hidden) {
        clearWakeTimers();
        abortActiveRecognition();
        setIsListening(false);
        setInterimTranscript('');
        setWakePhaseSync('standby');
      } else if (!isBusyRef.current && !wakeFatalErrorRef.current) {
        setWakePhaseSync('standby');
        startWakeSession();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [abortActiveRecognition, clearWakeTimers, setWakePhaseSync, startWakeSession]);

  // Pause active wake or manual recognition while thinking, speaking, or external UI modal (e.g. Contact Picker) is open
  useEffect(() => {
    const busy = isThinking || isSpeaking || isExternalBusy;
    if (!busy) return;

    if (recognitionModeRef.current === 'wake') {
      clearWakeTimers();
      abortActiveRecognition();
      setIsListening(false);
      setInterimTranscript('');
      setWakePhaseSync(wakeWordEnabledRef.current ? 'standby' : 'off');
    } else if (recognitionModeRef.current === 'manual') {
      hasSubmittedRef.current = true;
      abortActiveRecognition();
      setIsListening(false);
      setInterimTranscript('');
    }
  }, [
    abortActiveRecognition,
    clearWakeTimers,
    isExternalBusy,
    isSpeaking,
    isThinking,
    setWakePhaseSync,
  ]);

  // Resume wake-word standby (or awake follow-up listening) after Gemini or a skill finishes speaking
  useEffect(() => {
    if (
      wakeWordEnabled &&
      !isThinking &&
      !isSpeaking &&
      !isExternalBusy &&
      !isListening &&
      !wakeFatalErrorRef.current &&
      recognitionRef.current === null &&
      (typeof document === 'undefined' || !document.hidden)
    ) {
      const timer = window.setTimeout(() => {
        if (
          wakeWordEnabledRef.current &&
          !isBusyRef.current &&
          recognitionRef.current === null &&
          (typeof document === 'undefined' || !document.hidden)
        ) {
          const shouldFollowUp = followUpActiveRef.current;
          setWakePhaseSync(shouldFollowUp ? 'awake' : 'standby');
          startWakeSession(shouldFollowUp);
        }
      }, 300);
      return () => window.clearTimeout(timer);
    }
  }, [
    followUpActive,
    isExternalBusy,
    isListening,
    isSpeaking,
    isThinking,
    setWakePhaseSync,
    startWakeSession,
    wakeWordEnabled,
  ]);

  const requestMicPermissionOnTap = useCallback(async (): Promise<boolean> => {
    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        // Release stream immediately so Android Chrome SpeechRecognition can acquire mic cleanly
        stream.getTracks().forEach((track) => track.stop());
        setPermissionState('granted');
        return true;
      } catch (err: unknown) {
        const errName = err instanceof Error ? err.name : '';
        const code =
          errName === 'NotFoundError' || errName === 'DevicesNotFoundError'
            ? 'audio-capture'
            : 'not-allowed';
        const mapped = mapSpeechErrorToMessage(code, language);
        if (mapped.isPermissionError) {
          setPermissionState('denied');
        }
        onErrorRef.current(mapped.message, mapped.isPermissionError);
        return false;
      }
    }
    return true;
  }, [language]);

  const enableWakeWord = useCallback(async () => {
    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      setPermissionState('unsupported');
      onErrorRef.current(
        language === 'hi-IN'
          ? 'इस ब्राउज़र में लगातार वेक वर्ड (Continuous SpeechRecognition) समर्थित नहीं है। Android मोबाइल Chrome का उपयोग करें या नीचे टेक्स्ट चैट से बात करें।'
          : 'Continuous Wake Word listening is unsupported in this browser (e.g. Firefox, iOS Safari, or headless browsers). Use Android Mobile Chrome or use text chat below.',
        false
      );
      return;
    }

    stopSpeaking();
    abortActiveRecognition();
    clearWakeTimers();

    const granted = await requestMicPermissionOnTap();
    if (!granted) {
      return;
    }

    wakeFatalErrorRef.current = false;
    wakeConsecutiveErrorsRef.current = 0;
    wakeWordEnabledRef.current = true;
    setWakeWordEnabled(true);
    setWakePhaseSync('standby');

    if (!support.continuousSupported) {
      onErrorRef.current(
        language === 'hi-IN'
          ? 'आपका ब्राउज़र पूर्ण continuous mode सीमित कर सकता है; JARVIS स्वचालित रीस्टार्ट के साथ सुनने का प्रयास करेगा। सर्वोत्तम अनुभव के लिए Android Chrome का उपयोग करें।'
          : 'This browser may limit continuous SpeechRecognition; JARVIS will attempt auto-restart while Wake Word is enabled. Android Chrome gives the best experience.',
        false
      );
    }

    startWakeSession();
  }, [
    abortActiveRecognition,
    clearWakeTimers,
    language,
    requestMicPermissionOnTap,
    setWakePhaseSync,
    startWakeSession,
    stopSpeaking,
    support.continuousSupported,
  ]);

  const disableWakeWord = useCallback(() => {
    wakeWordEnabledRef.current = false;
    wakeFatalErrorRef.current = false;
    setWakeWordEnabled(false);
    setWakePhaseSync('off');
    setIsListening(false);
    setInterimTranscript('');
    clearWakeTimers();
    abortActiveRecognition();
    stopSpeaking();
  }, [abortActiveRecognition, clearWakeTimers, setWakePhaseSync, stopSpeaking]);

  const stopListening = useCallback(() => {
    clearWakeTimers();
    if (recognitionModeRef.current === 'wake') {
      wakeLeadingCommandRef.current = '';
      wakeCapturedCommandRef.current = '';
      setIsListening(false);
      setInterimTranscript('');
      setWakePhaseSync(wakeWordEnabledRef.current ? 'standby' : 'off');
      abortActiveRecognition();
      if (wakeWordEnabledRef.current && !isBusyRef.current) {
        wakeRestartTimerRef.current = window.setTimeout(() => {
          startWakeSession();
        }, 250);
      }
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    setIsListening(false);
  }, [abortActiveRecognition, clearWakeTimers, setWakePhaseSync, startWakeSession]);

  const startListening = useCallback(async () => {
    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      setPermissionState('unsupported');
      onErrorRef.current(
        language === 'hi-IN'
          ? 'इस ब्राउज़र में वॉइस रिकग्निशन उपलब्ध नहीं है। कृपया टेक्स्ट चैट का उपयोग करें।'
          : 'Speech recognition is not supported in this browser. Please use text chat.',
        false
      );
      return;
    }

    stopSpeaking();
    clearWakeTimers();
    abortActiveRecognition();

    const granted = await requestMicPermissionOnTap();
    if (!granted) {
      return;
    }

    finalTranscriptRef.current = '';
    hasSubmittedRef.current = false;
    setInterimTranscript('');

    const recognition = new RecognitionCtor();
    recognition.lang = language;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setPermissionState('granted');
      setIsListening(true);
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalChunk += `${transcript} `;
        } else {
          interim += transcript;
        }
      }

      if (finalChunk.trim()) {
        finalTranscriptRef.current = `${finalTranscriptRef.current} ${finalChunk}`.trim();
      }

      setInterimTranscript(
        [finalTranscriptRef.current, interim].filter(Boolean).join(' ').trim()
      );
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      const mapped = mapSpeechErrorToMessage(event.error, language);
      if (mapped.isPermissionError) {
        setPermissionState('denied');
      }
      setIsListening(false);
      setInterimTranscript('');
      if (event.error !== 'aborted') {
        onErrorRef.current(mapped.message, mapped.isPermissionError);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      const captured = finalTranscriptRef.current.trim();
      setInterimTranscript('');
      recognitionRef.current = null;
      recognitionModeRef.current = null;

      if (captured && !hasSubmittedRef.current) {
        hasSubmittedRef.current = true;
        lastInputWasManualVoiceRef.current = true;
        manualWorkflowVoiceRef.current = true;
        onFinalRef.current(captured);
      } else {
        lastInputWasManualVoiceRef.current = false;
      }
    };

    recognitionRef.current = recognition;
    recognitionModeRef.current = 'manual';

    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      recognitionModeRef.current = null;
      setIsListening(false);
      lastInputWasManualVoiceRef.current = false;
      onErrorRef.current(
        language === 'hi-IN'
          ? 'माइक्रोफ़ोन शुरू नहीं हो सका। कृपया पुनः प्रयास करें या टेक्स्ट टाइप करें।'
          : 'Could not start microphone. Please try again or type your message.',
        false
      );
    }
  }, [
    abortActiveRecognition,
    clearWakeTimers,
    language,
    requestMicPermissionOnTap,
    stopSpeaking,
  ]);

  const prepareForTextInput = useCallback(() => {
    lastInputWasManualVoiceRef.current = false;
    manualWorkflowVoiceRef.current = false;
    if (recognitionModeRef.current === 'manual') {
      hasSubmittedRef.current = true;
      abortActiveRecognition();
      setIsListening(false);
      setInterimTranscript('');
    } else if (
      recognitionModeRef.current === 'wake' &&
      wakeWordPhaseRef.current === 'awake'
    ) {
      clearWakeTimers();
      abortActiveRecognition();
      setIsListening(false);
      setInterimTranscript('');
      setWakePhaseSync(wakeWordEnabledRef.current ? 'standby' : 'off');
    }
  }, [abortActiveRecognition, clearWakeTimers, setWakePhaseSync]);

  const markManualFollowUpIfVoiceActive = useCallback(() => {
    if (!wakeWordEnabledRef.current && manualWorkflowVoiceRef.current) {
      lastInputWasManualVoiceRef.current = true;
    }
  }, []);

  // Auto-open manual follow-up mic once after JARVIS finishes speaking a multi-step prompt
  useEffect(() => {
    if (
      followUpActive &&
      !wakeWordEnabled &&
      lastInputWasManualVoiceRef.current &&
      !isThinking &&
      !isSpeaking &&
      !isExternalBusy &&
      !isListening &&
      recognitionRef.current === null &&
      support.recognitionSupported &&
      (typeof document === 'undefined' || !document.hidden)
    ) {
      const timer = window.setTimeout(() => {
        if (
          followUpActiveRef.current &&
          !wakeWordEnabledRef.current &&
          lastInputWasManualVoiceRef.current &&
          !isBusyRef.current &&
          recognitionRef.current === null
        ) {
          lastInputWasManualVoiceRef.current = false;
          void startListening();
        }
      }, 350);
      return () => window.clearTimeout(timer);
    }
  }, [
    followUpActive,
    isExternalBusy,
    isListening,
    isSpeaking,
    isThinking,
    startListening,
    support.recognitionSupported,
    wakeWordEnabled,
  ]);

  // Restart wake session cleanly if language switches while wake-word mode is active
  useEffect(() => {
    if (wakeWordEnabledRef.current && !isBusyRef.current) {
      abortActiveRecognition();
      clearWakeTimers();
      setWakePhaseSync('standby');
      const timer = window.setTimeout(() => {
        startWakeSession();
      }, 200);
      return () => window.clearTimeout(timer);
    }
  }, [language, abortActiveRecognition, clearWakeTimers, setWakePhaseSync, startWakeSession]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      wakeWordEnabledRef.current = false;
      clearWakeTimers();
      abortActiveRecognition();
      if (speakDelayTimerRef.current !== null) {
        window.clearTimeout(speakDelayTimerRef.current);
      }
      if (speechWatchdogRef.current !== null) {
        window.clearTimeout(speechWatchdogRef.current);
      }
      if (support.synthesisSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [abortActiveRecognition, clearWakeTimers, support.synthesisSupported]);

  const deriveStatus = useCallback(
    (thinking: boolean, hasError: boolean): AssistantStatus => {
      if (isListening) return 'listening';
      if (thinking) return 'thinking';
      if (isSpeaking) return 'speaking';
      if (hasError) return 'error';
      return 'idle';
    },
    [isListening, isSpeaking]
  );

  return {
    support,
    permissionState,
    isListening,
    isSpeaking,
    wakeWordEnabled,
    wakeWordPhase,
    interimTranscript,
    audioLevels,
    startListening,
    stopListening,
    enableWakeWord,
    disableWakeWord,
    speak,
    stopSpeaking,
    prepareForTextInput,
    markManualFollowUpIfVoiceActive,
    deriveStatus,
  };
}
