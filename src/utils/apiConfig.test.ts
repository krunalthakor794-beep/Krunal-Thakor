import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApiUrl, normalizeApiBaseUrl } from './apiConfig';

test('normalizeApiBaseUrl strips trailing slashes and whitespace safely', () => {
  assert.equal(normalizeApiBaseUrl(''), '');
  assert.equal(normalizeApiBaseUrl('   '), '');
  assert.equal(normalizeApiBaseUrl('https://jarvis-api.example.com/'), 'https://jarvis-api.example.com');
  assert.equal(normalizeApiBaseUrl('https://jarvis-api.example.com///'), 'https://jarvis-api.example.com');
});

test('buildApiUrl returns relative path when VITE_API_BASE_URL is unset', () => {
  assert.equal(buildApiUrl('/api/chat'), '/api/chat');
  assert.equal(buildApiUrl('api/weather?city=Mumbai'), '/api/weather?city=Mumbai');
});
