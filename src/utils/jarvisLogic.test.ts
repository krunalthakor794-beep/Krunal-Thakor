import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConversationPayload,
  detectWakeWordPhrase,
  formatAssistantTimestamp,
  getLocalizedCopy,
  getQuickCommands,
  mapSpeechErrorToMessage,
  sanitizeTextForSpeech,
  selectPreferredVoice,
} from './jarvisLogic';
import type { ChatMessage } from '../types/assistant';

test('sanitizeTextForSpeech strips markdown formatting cleanly', () => {
  const input = '## नमस्ते\n**जार्विस** तैयार है! `npm run dev` और *तेज़* [लिंक](https://example.com) देखें।';
  const cleaned = sanitizeTextForSpeech(input);
  assert.equal(cleaned, 'नमस्ते जार्विस तैयार है! npm run dev और तेज़ लिंक देखें।');
});

test('buildConversationPayload filters errors, private GPS locations, and bounds history turns', () => {
  const messages: ChatMessage[] = [
    { id: '1', role: 'user', text: 'First', timestamp: 1000, language: 'en-US' },
    { id: '2', role: 'assistant', text: 'Error!', timestamp: 2000, language: 'en-US', isError: true },
    {
      id: '2b',
      role: 'assistant',
      text: 'GPS 12.9716, 77.5946',
      timestamp: 2500,
      language: 'en-US',
      containsPrivateLocation: true,
    },
    { id: '3', role: 'assistant', text: 'Reply 1', timestamp: 3000, language: 'en-US' },
    { id: '4', role: 'user', text: 'Second', timestamp: 4000, language: 'en-US' },
  ];

  const payload = buildConversationPayload(messages, 2);
  assert.deepEqual(payload, [
    { role: 'model', text: 'Reply 1' },
    { role: 'user', text: 'Second' },
  ]);
});

test('selectPreferredVoice picks Google Hindi voice for hi-IN', () => {
  const voices = [
    { lang: 'en-US', name: 'Microsoft David', default: true },
    { lang: 'hi-IN', name: 'Android Generic Hindi' },
    { lang: 'hi-IN', name: 'Google हिन्दी' },
  ];
  const chosen = selectPreferredVoice(voices, 'hi-IN');
  assert.equal(chosen?.name, 'Google हिन्दी');
});

test('selectPreferredVoice falls back gracefully when target language is missing', () => {
  const voices = [
    { lang: 'fr-FR', name: 'French Voice' },
    { lang: 'en-GB', name: 'English UK', default: true },
  ];
  const chosen = selectPreferredVoice(voices, 'hi-IN');
  assert.equal(chosen?.name, 'English UK');
});

test('mapSpeechErrorToMessage distinguishes permission errors in Hindi and English', () => {
  const hiErr = mapSpeechErrorToMessage('not-allowed', 'hi-IN');
  assert.equal(hiErr.isPermissionError, true);
  assert.ok(hiErr.message.includes('माइक्रोफ़ोन'));

  const enErr = mapSpeechErrorToMessage('no-speech', 'en-US');
  assert.equal(enErr.isPermissionError, false);
  assert.ok(enErr.message.includes('No speech'));
});

test('formatAssistantTimestamp handles invalid timestamps safely', () => {
  assert.equal(formatAssistantTimestamp(Number.NaN, 'en-US'), '--:--');
  const formatted = formatAssistantTimestamp(1700000000000, 'hi-IN');
  assert.ok(formatted.length >= 4);
});

test('getQuickCommands and getLocalizedCopy return valid bilingual data', () => {
  const hiCmds = getQuickCommands('hi-IN');
  const enCmds = getQuickCommands('en-US');
  assert.equal(hiCmds.length, 4);
  assert.equal(enCmds.length, 4);
  assert.equal(getLocalizedCopy('hi-IN').statusLabels.idle, 'STANDBY · तैयार');
  assert.equal(getLocalizedCopy('en-US').statusLabels.idle, 'STANDBY');
  assert.equal(getLocalizedCopy('en-US').statusLabels.listening, 'LISTENING');
  assert.equal(getLocalizedCopy('en-US').statusLabels.thinking, 'THINKING');
  assert.equal(getLocalizedCopy('en-US').statusLabels.speaking, 'SPEAKING');
  assert.equal(getLocalizedCopy('en-US').startJarvisLabel, 'Start JARVIS');
  assert.equal(getLocalizedCopy('en-US').stopJarvisLabel, 'Stop JARVIS');
});

test('detectWakeWordPhrase detects Hey JARVIS and हे जार्विस accurately', () => {
  assert.deepEqual(detectWakeWordPhrase('Hey JARVIS'), {
    detected: true,
    trailingCommand: '',
  });
  assert.deepEqual(detectWakeWordPhrase('hey j.a.r.v.i.s., what time is it?'), {
    detected: true,
    trailingCommand: 'what time is it?',
  });
  assert.deepEqual(detectWakeWordPhrase('हे जार्विस आज का मौसम बताओ'), {
    detected: true,
    trailingCommand: 'आज का मौसम बताओ',
  });
  assert.deepEqual(detectWakeWordPhrase('हे जार्विस'), {
    detected: true,
    trailingCommand: '',
  });
  assert.deepEqual(detectWakeWordPhrase('jarvis what is up'), {
    detected: false,
    trailingCommand: '',
  });
});
