import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getGeolocationErrorMessage,
  mapGeolocationPositionErrorCode,
  requestHighAccuracyCoordinates,
  startGeolocationWatch,
  stopGeolocationWatch,
} from './geolocationWeather';

test('requestHighAccuracyCoordinates calls getCurrentPosition with enableHighAccuracy: true and resolves coords', async () => {
  let receivedOptions: PositionOptions | undefined;
  const mockGeo: Pick<Geolocation, 'getCurrentPosition'> = {
    getCurrentPosition(success, _error, options) {
      receivedOptions = options;
      success({
        coords: {
          latitude: 23.0225,
          longitude: 72.5714,
          accuracy: 12,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    },
  };

  const result = await requestHighAccuracyCoordinates(mockGeo);
  assert.equal(result.ok, true);
  assert.equal(result.lat, 23.0225);
  assert.equal(result.lon, 72.5714);
  assert.equal(receivedOptions?.enableHighAccuracy, true);
  assert.ok((receivedOptions?.timeout ?? 0) >= 10000);
});

test('requestHighAccuracyCoordinates handles permission denied and timeout honestly without guessing', async () => {
  const deniedGeo: Pick<Geolocation, 'getCurrentPosition'> = {
    getCurrentPosition(_success, error) {
      error?.({
        code: 1,
        message: 'User denied Geolocation',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
    },
  };
  const deniedRes = await requestHighAccuracyCoordinates(deniedGeo);
  assert.equal(deniedRes.ok, false);
  assert.equal(deniedRes.reason, 'permission_denied');
  assert.equal(deniedRes.lat, undefined);
  assert.equal(deniedRes.lon, undefined);

  assert.equal(mapGeolocationPositionErrorCode(3), 'timeout');
  const msgHi = getGeolocationErrorMessage('permission_denied', 'hi-IN', true);
  assert.ok(msgHi.displayText.includes('शहर का नाम'));
  const msgEnIframe = getGeolocationErrorMessage('permission_denied', 'en-US', false);
  assert.ok(msgEnIframe.displayText.includes('top-level Chrome tab'));
});

test('startGeolocationWatch uses enableHighAccuracy: true and stopGeolocationWatch clears subscription', () => {
  let watchOptions: PositionOptions | undefined;
  let clearedId: number | null = null;
  let capturedFix: { lat: number; lon: number } | null = null;

  const mockWatchGeo: Pick<Geolocation, 'watchPosition' | 'clearWatch'> = {
    watchPosition(success, _error, options) {
      watchOptions = options;
      success({
        coords: {
          latitude: 19.076,
          longitude: 72.8777,
          accuracy: 18,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: 1700000000000,
        toJSON: () => ({}),
      });
      return 42;
    },
    clearWatch(id) {
      clearedId = id;
    },
  };

  const started = startGeolocationWatch(
    {
      onFix: (fix) => {
        capturedFix = { lat: fix.lat, lon: fix.lon };
      },
      onError: () => {},
    },
    mockWatchGeo
  );

  assert.equal(started.ok, true);
  if (started.ok) {
    assert.equal(started.watchId, 42);
    stopGeolocationWatch(started.watchId, mockWatchGeo);
  }
  assert.equal(watchOptions?.enableHighAccuracy, true);
  assert.deepEqual(capturedFix, { lat: 19.076, lon: 72.8777 });
  assert.equal(clearedId, 42);
});
