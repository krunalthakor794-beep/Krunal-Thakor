import type {
  LanguageCode,
  SkillActionLink,
  SkillDetailItem,
} from '../types/assistant';

export interface SkillMatchResult {
  matched: boolean;
  params?: Record<string, string>;
}

export interface SkillExecutionContext {
  language: LanguageCode;
  params: Record<string, string>;
  rawTranscript: string;
  requestLocation: () => Promise<{ lat: number; lon: number }>;
  userAgent?: string;
}

export interface SkillExecutionResult {
  skillTitle: string;
  displayText: string;
  spokenText: string;
  spokenLanguage?: LanguageCode;
  actionLinks?: SkillActionLink[];
  details?: SkillDetailItem[];
  isError?: boolean;
}

export interface JarvisSkill {
  id: string;
  category: 'core' | 'web' | 'utility';
  title: Record<LanguageCode, string>;
  description: Record<LanguageCode, string>;
  voiceExamples: Record<LanguageCode, string[]>;
  match: (transcript: string, language: LanguageCode) => SkillMatchResult;
  execute: (ctx: SkillExecutionContext) => Promise<SkillExecutionResult>;
}

export interface FutureSkillSlot {
  id: string;
  title: Record<LanguageCode, string>;
  description: Record<LanguageCode, string>;
  moduleFile: string;
  plannedCommands: Record<LanguageCode, string[]>;
}
