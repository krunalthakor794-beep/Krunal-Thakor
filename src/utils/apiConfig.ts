export function normalizeApiBaseUrl(rawUrl?: string): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/+$/, '');
}

/**
 * Returns the backend API base URL for standalone Capacitor Android APK builds
 * (e.g. VITE_API_BASE_URL="https://jarvis-api.example.com"), or "" on hosted web
 * where Express serves both UI and /api/* routes from the same origin.
 *
 * SECURITY: Gemini API keys are NEVER placed in VITE_* env vars or bundled into APKs.
 */
export function getApiBaseUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env !== 'undefined'
      ? (import.meta.env.VITE_API_BASE_URL as string | undefined)
      : undefined;
  // Native APK fallback: keep Android builds connected even if the GitHub
  // Actions repository variable is missing during the Vite build.
  const fallbackUrl = isNativeCapacitorRuntime()
    ? 'https://krunal-thakor.onrender.com'
    : '';
  return normalizeApiBaseUrl(envUrl || fallbackUrl);
}

export function buildApiUrl(routePath: string): string {
  const normalizedPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function isNativeCapacitorRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}
