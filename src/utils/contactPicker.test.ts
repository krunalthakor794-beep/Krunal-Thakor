import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyContactPickerError,
  combineCountryCodeAndPhone,
  getContactPickerEnvironment,
  pickSingleContact,
} from './contactPicker';

test('getContactPickerEnvironment enforces HTTPS top-level context and navigator.contacts.select', () => {
  const sameWindow = {};
  (sameWindow as { self: unknown; top: unknown }).self = sameWindow;
  (sameWindow as { self: unknown; top: unknown }).top = sameWindow;

  const validEnv = getContactPickerEnvironment(
    {
      isSecureContext: true,
      self: sameWindow,
      top: sameWindow,
      location: { protocol: 'https:', hostname: 'example.run.app' },
    },
    {
      contacts: {
        select: async () => [],
      },
    }
  );
  assert.equal(validEnv.supported, true);
  assert.equal(validEnv.hasContactsApi, true);
  assert.equal(validEnv.isSecureContext, true);
  assert.equal(validEnv.isTopLevel, true);

  // Embedded iframe must fail top-level check even when navigator.contacts exists
  const iframeEnv = getContactPickerEnvironment(
    {
      isSecureContext: true,
      self: {},
      top: {},
      location: { protocol: 'https:', hostname: 'example.run.app' },
    },
    {
      contacts: {
        select: async () => [],
      },
    }
  );
  assert.equal(iframeEnv.supported, false);
  assert.equal(iframeEnv.isTopLevel, false);
  assert.equal(iframeEnv.blockReason, 'not_top_level');

  // HTTP non-secure context must fail
  const insecureEnv = getContactPickerEnvironment(
    {
      isSecureContext: false,
      self: sameWindow,
      top: sameWindow,
      location: { protocol: 'http:', hostname: '192.168.1.5' },
    },
    {
      contacts: {
        select: async () => [],
      },
    }
  );
  assert.equal(insecureEnv.supported, false);
  assert.equal(insecureEnv.isSecureContext, false);
  assert.equal(insecureEnv.blockReason, 'insecure_context');

  // Missing navigator.contacts.select
  const unsupportedEnv = getContactPickerEnvironment(
    {
      isSecureContext: true,
      self: sameWindow,
      top: sameWindow,
      location: { protocol: 'https:', hostname: 'example.run.app' },
    },
    {}
  );
  assert.equal(unsupportedEnv.supported, false);
  assert.equal(unsupportedEnv.hasContactsApi, false);
  assert.equal(unsupportedEnv.blockReason, 'unsupported_api');
});

test('pickSingleContact handles valid selection, empty cancellation, missing tel, and SecurityError honestly', async () => {
  const topWin = {
    isSecureContext: true,
    self: {} as unknown,
    top: {} as unknown,
    location: { protocol: 'https:', hostname: 'example.run.app' },
  };
  topWin.self = topWin;
  topWin.top = topWin;

  const success = await pickSingleContact(topWin, {
    contacts: {
      select: async () => [{ name: ['Aarav'], tel: ['+91 98765 43210'] }],
    },
  });
  assert.equal(success.ok, true);
  assert.equal(success.name, 'Aarav');
  assert.equal(success.tel, '+91 98765 43210');

  const cancelled = await pickSingleContact(topWin, {
    contacts: {
      select: async () => [],
    },
  });
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.reason, 'user_cancelled');
  assert.equal(cancelled.canRetry, true);

  const noTel = await pickSingleContact(topWin, {
    contacts: {
      select: async () => [{ name: ['NoPhone'], tel: [] }],
    },
  });
  assert.equal(noTel.ok, false);
  assert.equal(noTel.reason, 'no_phone_number');
  assert.equal(noTel.name, 'NoPhone');

  const blocked = await pickSingleContact(topWin, {
    contacts: {
      select: async () => {
        const err = new Error('Blocked');
        err.name = 'SecurityError';
        throw err;
      },
    },
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'permission_denied');
  assert.equal(blocked.canRetry, false);
});

test('combineCountryCodeAndPhone defaults to +91 and avoids duplicating existing international prefixes', () => {
  assert.equal(combineCountryCodeAndPhone('+91', '98765 43210'), '+919876543210');
  assert.equal(combineCountryCodeAndPhone('+91', '09876543210'), '+919876543210');
  assert.equal(combineCountryCodeAndPhone('+91', '+44 7911 123456'), '+447911123456');
  assert.equal(combineCountryCodeAndPhone('1', '415 555 2671'), '+14155552671');
});

test('classifyContactPickerError maps InvalidStateError inside iframe to not_top_level and QuotaExceededError to rate_limited', () => {
  const err = new Error('Top-level browsing context required');
  err.name = 'InvalidStateError';
  const res = classifyContactPickerError(err, false);
  assert.equal(res.reason, 'not_top_level');
  assert.equal(res.canRetry, false);

  const rateErr = new Error('Too many contact picker requests');
  rateErr.name = 'QuotaExceededError';
  const rateRes = classifyContactPickerError(rateErr, true);
  assert.equal(rateRes.reason, 'rate_limited');
  assert.equal(rateRes.canRetry, false);

  const throttled = new Error('Contacts API rate limit exceeded');
  throttled.name = 'NotAllowedError';
  assert.equal(classifyContactPickerError(throttled, true).reason, 'rate_limited');
});
