export type LanguageCode = 'hi-IN' | 'en-US';

export type AssistantStatus =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'error';

export type WakeWordPhase = 'off' | 'standby' | 'awake';

export type MicPermissionState =
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unsupported';

export interface SkillActionLink {
  label: string;
  href: string;
  isExternal?: boolean;
  variant?: 'primary' | 'secondary';
}

export interface SkillDetailItem {
  label: string;
  value: string;
}

export interface ChatActionButton {
  id: string;
  label: string;
  kind:
    | 'pick-contact'
    | 'cancel-whatsapp'
    | 'use-location-weather'
    | 'enter-city-weather'
    | 'cancel-weather'
    | 'start-live-tracking'
    | 'stop-live-tracking';
  variant?: 'primary' | 'secondary';
}

export interface ManualPhoneFallbackConfig {
  defaultCountryCode: string;
  initialPhone?: string;
  recipientNameHint?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  language: LanguageCode;
  isError?: boolean;
  containsPrivateLocation?: boolean;
  actionLinks?: SkillActionLink[];
  actionButtons?: ChatActionButton[];
  manualPhoneFallback?: ManualPhoneFallbackConfig;
  manualCityFallback?: boolean;
  details?: SkillDetailItem[];
  skillTitle?: string;
}

export interface QuickCommand {
  id: string;
  label: string;
  prompt: string;
}

export interface SpeechSupportInfo {
  recognitionSupported: boolean;
  continuousSupported: boolean;
  synthesisSupported: boolean;
}
