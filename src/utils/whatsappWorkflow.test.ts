import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppWaMeUrl,
  isCancelWorkflowIntent,
  isConfirmOpenIntent,
  isWhatsAppMessageStartIntent,
  looksLikePhoneInput,
  validatePhoneNumberWithCountryCode,
} from './whatsappWorkflow';

test('WhatsApp message start intent detects Hindi, Hinglish, mixed-script, and English without hijacking Open WhatsApp', () => {
  assert.equal(isWhatsAppMessageStartIntent('WhatsApp पर मैसेज भेजना है'), true);
  assert.equal(isWhatsAppMessageStartIntent('राहुल को WhatsApp पर मैसेज भेजना है'), true);
  assert.equal(isWhatsAppMessageStartIntent('WhatsApp पे संदेश भेजो'), true);
  assert.equal(isWhatsAppMessageStartIntent('WhatsApp par message bhejna hai'), true);
  assert.equal(isWhatsAppMessageStartIntent('Hey JARVIS WhatsApp par message bhejna hai'), true);
  assert.equal(isWhatsAppMessageStartIntent('व्हाट्सएप पर मैसेज भेजना है'), true);
  assert.equal(isWhatsAppMessageStartIntent('Send a WhatsApp message'), true);

  assert.equal(isWhatsAppMessageStartIntent('Open WhatsApp'), false);
  assert.equal(isWhatsAppMessageStartIntent('व्हाट्सएप खोलो'), false);
});

test('validatePhoneNumberWithCountryCode requires valid country code and never invents numbers', () => {
  const validPlus = validatePhoneNumberWithCountryCode('+91 98765 43210');
  assert.equal(validPlus.valid, true);
  assert.equal(validPlus.digits, '919876543210');
  assert.equal(validPlus.e164, '+919876543210');

  const validSpokenPlus = validatePhoneNumberWithCountryCode('plus 91 9876543210');
  assert.equal(validSpokenPlus.valid, true);
  assert.equal(validSpokenPlus.digits, '919876543210');

  const validWithoutPlus = validatePhoneNumberWithCountryCode('919876543210');
  assert.equal(validWithoutPlus.valid, true);
  assert.equal(validWithoutPlus.digits, '919876543210');

  // Missing country code must fail cleanly instead of guessing +91
  const missingCC = validatePhoneNumberWithCountryCode('9876543210');
  assert.equal(missingCC.valid, false);
  assert.equal(missingCC.missingCountryCode, true);

  const invalidShort = validatePhoneNumberWithCountryCode('12345');
  assert.equal(invalidShort.valid, false);
  assert.equal(invalidShort.errorCode, 'invalid');
});

test('looksLikePhoneInput distinguishes contact names from phone numbers', () => {
  assert.equal(looksLikePhoneInput('+91 9876543210'), true);
  assert.equal(looksLikePhoneInput('9876543210'), true);
  assert.equal(looksLikePhoneInput('Rahul Sharma'), false);
  assert.equal(looksLikePhoneInput('माँ'), false);
});

test('buildWhatsAppWaMeUrl formats exact wa.me link with URL-encoded Hindi and English text', () => {
  const urlHi = buildWhatsAppWaMeUrl('919876543210', 'नमस्ते, कल सुबह मिलते हैं!');
  assert.equal(
    urlHi,
    'https://wa.me/919876543210?text=%E0%A4%A8%E0%A4%AE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%87%2C%20%E0%A4%95%E0%A4%B2%20%E0%A4%B8%E0%A5%81%E0%A4%AC%E0%A4%B9%20%E0%A4%AE%E0%A4%BF%E0%A4%B2%E0%A4%A4%E0%A5%87%20%E0%A4%B9%E0%A5%88%E0%A4%82!'
  );

  const urlEn = buildWhatsAppWaMeUrl('+14155552671', 'Hello there');
  assert.equal(urlEn, 'https://wa.me/14155552671?text=Hello%20there');
});

test('confirm and cancel intent matchers work in Hindi, Hinglish, and English', () => {
  assert.equal(isConfirmOpenIntent('हाँ'), true);
  assert.equal(isConfirmOpenIntent('Haan kholo'), true);
  assert.equal(isConfirmOpenIntent('Yes'), true);
  assert.equal(isConfirmOpenIntent('Open WhatsApp'), true);

  assert.equal(isCancelWorkflowIntent('नहीं'), true);
  assert.equal(isCancelWorkflowIntent('Cancel'), true);
  assert.equal(isCancelWorkflowIntent('mat kholo'), true);
});
