import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.jarvis.voiceassistant',
  appName: 'J.A.R.V.I.S.',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    Geolocation: {
      // Uses Android FINE / COARSE location declared in AndroidManifest.xml
    },
  },
};

export default config;
