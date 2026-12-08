/**
 * Google Maps JavaScript API: key storage and a one-time script loader.
 *
 * The key comes from VITE_GOOGLE_MAPS_API_KEY or from the Provenance page (kept in
 * this browser's localStorage). A Maps JavaScript key is visible to the browser by
 * design: restrict it by HTTP referrer in the Google Cloud console.
 * Without a key, or if Google rejects it, the map falls back to OpenStreetMap tiles.
 */
const LS_KEY = 'hsn.maps.v1';
const envKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? '';

function readKey(): string {
  try {
    return localStorage.getItem(LS_KEY)?.trim() || envKey;
  } catch {
    return envKey;
  }
}

let key = readKey();
let authFailed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export interface MapsState {
  key: string;
  /** Google rejected the key (bad key, API not enabled, billing, or referrer not allowed). */
  authFailed: boolean;
}
let snapshot: MapsState = { key, authFailed };

export const mapsConfig = {
  get: (): MapsState => snapshot,
  setKey(next: string): void {
    key = next.trim();
    authFailed = false;
    try {
      if (key) localStorage.setItem(LS_KEY, key);
      else localStorage.removeItem(LS_KEY);
    } catch {
      /* storage blocked: keep it for this page only */
    }
    snapshot = { key, authFailed };
    emit();
  },
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

let loading: Promise<typeof google.maps> | null = null;
let loadedKey = '';

/** Loads the Maps JavaScript API once per page. A different key needs a reload. */
export function loadGoogleMaps(): Promise<typeof google.maps> {
  if (!key) return Promise.reject(new Error('No Google Maps API key is set'));
  if (loading && loadedKey !== key) return Promise.reject(new Error('The API key changed. Reload the page to use the new key.'));
  if (loading) return loading;
  loadedKey = key;
  loading = new Promise((resolve, reject) => {
    const w = window as unknown as Record<string, unknown>;
    // Google calls this global when it rejects the key.
    w.gm_authFailure = () => {
      authFailed = true;
      snapshot = { key, authFailed };
      emit();
    };
    w.__bridgewayMapsReady = () => resolve(google.maps);
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=__bridgewayMapsReady`;
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error('Could not load the Google Maps script'));
    };
    document.head.appendChild(s);
  });
  return loading;
}
