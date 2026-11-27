import type { LanguageCode } from '../types/assistant';
import { instagramSkill, whatsappSkill } from './appLaunchSkills';
import { dateTimeSkill } from './dateTimeSkill';
import { phoneLookupSkill } from './phoneLookupSkill';
import type { FutureSkillSlot, JarvisSkill } from './types';
import { weatherSkill } from './weatherSkill';

/**
 * Modular active skills registry.
 * New skills can be created as standalone files under src/skills/ and registered here independently.
 */
export const CORE_SKILLS: JarvisSkill[] = [
  dateTimeSkill,
  weatherSkill,
  phoneLookupSkill,
  instagramSkill,
  whatsappSkill,
];

/**
 * Extensible plugin slots displayed in the Future Features modular section.
 */
export const FUTURE_SKILL_SLOTS: FutureSkillSlot[] = [
  {
    id: 'smart-home-control',
    title: {
      'hi-IN': 'स्मार्ट होम कंट्रोल',
      'en-US': 'Smart Home Control',
    },
    description: {
      'hi-IN': 'रोशनी, पंखे और IoT उपकरणों के लिए मॉड्यूलर होम असिस्टेंट ब्रिज स्लॉट।',
      'en-US': 'Pluggable IoT / Home Assistant skill slot for lights, climate, and scenes.',
    },
    moduleFile: 'src/skills/smartHomeSkill.ts',
    plannedCommands: {
      'hi-IN': ['कमरे की लाइट चालू करो'],
      'en-US': ['Turn on desk lights'],
    },
  },
  {
    id: 'calendar-reminders',
    title: {
      'hi-IN': 'कैलेंडर और रिमाइंडर',
      'en-US': 'Calendar & Reminders',
    },
    description: {
      'hi-IN': 'मीटिंग शेड्यूल और वॉयस रिमाइंडर जोड़ने के लिए स्वतंत्र मॉड्यूल स्लॉट।',
      'en-US': 'Independent module slot for OAuth calendar events and timed reminders.',
    },
    moduleFile: 'src/skills/calendarSkill.ts',
    plannedCommands: {
      'hi-IN': ['शाम 5 बजे का रिमाइंडर लगाओ'],
      'en-US': ['Remind me at 5 PM'],
    },
  },
  {
    id: 'news-briefings',
    title: {
      'hi-IN': 'दैनिक समाचार बुलेटिन',
      'en-US': 'Live News Briefing',
    },
    description: {
      'hi-IN': 'पसंदीदा विषयों की मुख्य सुर्खियों के लिए मॉड्यूलर न्यूज़ फीड स्लॉट।',
      'en-US': 'Extensible RSS / news API module for spoken morning briefings.',
    },
    moduleFile: 'src/skills/newsSkill.ts',
    plannedCommands: {
      'hi-IN': ['आज की मुख्य खबरें सुनाओ'],
      'en-US': ['Read today’s top tech headlines'],
    },
  },
];

export interface MatchedSkillEntry {
  skill: JarvisSkill;
  params: Record<string, string>;
}

export function findMatchingSkill(
  transcript: string,
  language: LanguageCode,
  enabledSkillIds?: Set<string>
): MatchedSkillEntry | null {
  for (const skill of CORE_SKILLS) {
    if (enabledSkillIds && !enabledSkillIds.has(skill.id)) {
      continue;
    }
    const result = skill.match(transcript, language);
    if (result.matched) {
      return {
        skill,
        params: result.params ?? {},
      };
    }
  }
  return null;
}
