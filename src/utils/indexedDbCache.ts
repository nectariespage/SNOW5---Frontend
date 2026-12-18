import type { CacheEntryMeta, ForecastPayload, PushPreferences, SpatialGridData } from '../types/weather';

const DB_NAME = 'snow5_observatory_idb';
const DB_VERSION = 1;
const STORE_SNAPSHOTS = 'snapshots';
const STORE_ARCHIVE = 'archive';
const STORE_PREFS = 'prefs';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) db.createObjectStore(STORE_SNAPSHOTS);
        if (!db.objectStoreNames.contains(STORE_ARCHIVE)) db.createObjectStore(STORE_ARCHIVE, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(STORE_PREFS)) db.createObjectStore(STORE_PREFS);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbPutSnapshot(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
    tx.objectStore(STORE_SNAPSHOTS).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function idbGetSnapshot<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
    const req = tx.objectStore(STORE_SNAPSHOTS).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => resolve(null);
  });
}

export async function idbSaveGrid(grid: SpatialGridData): Promise<void> {
  await idbPutSnapshot('grid:latest', grid);
}

export async function idbLoadGrid(): Promise<SpatialGridData | null> {
  return idbGetSnapshot<SpatialGridData>('grid:latest');
}

export async function idbSaveForecastBundle(bundle: Partial<Record<string, ForecastPayload>>): Promise<void> {
  await idbPutSnapshot('forecast:bundle', bundle);
}

export async function idbLoadForecastBundle(): Promise<Partial<Record<string, ForecastPayload>> | null> {
  return idbGetSnapshot<Partial<Record<string, ForecastPayload>>>('forecast:bundle');
}

export async function idbGetArchive(): Promise<CacheEntryMeta[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_ARCHIVE, 'readonly');
    const req = tx.objectStore(STORE_ARCHIVE).getAll();
    req.onsuccess = () => resolve((req.result as CacheEntryMeta[]) || []);
    req.onerror = () => resolve([]);
  });
}

export async function idbPutArchiveEntry(entry: CacheEntryMeta): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_ARCHIVE, 'readwrite');
    tx.objectStore(STORE_ARCHIVE).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function idbDeleteArchiveEntry(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_ARCHIVE, 'readwrite');
    tx.objectStore(STORE_ARCHIVE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function idbClearArchive(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_ARCHIVE, 'readwrite');
    tx.objectStore(STORE_ARCHIVE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export const DEFAULT_PUSH_PREFS: PushPreferences = {
  towns: ['Sinaia Oras', 'Brasov', 'Starchiojd'],
  heavySnowCm: 10,
  rainOnSnow: true,
  valleyFrost: true,
  newRunReady: true,
  quietStartHour: 23,
  quietEndHour: 7,
  lang: 'en',
};

export async function idbSavePushPrefs(prefs: PushPreferences): Promise<void> {
  const db = await openDb();
  if (!db) {
    try {
      localStorage.setItem('snow5_push_prefs', JSON.stringify(prefs));
    } catch {}
    return;
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_PREFS, 'readwrite');
    tx.objectStore(STORE_PREFS).put(prefs, 'user_push_prefs');
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function idbLoadPushPrefs(): Promise<PushPreferences> {
  const db = await openDb();
  if (!db) {
    try {
      const raw = localStorage.getItem('snow5_push_prefs');
      if (raw) return { ...DEFAULT_PUSH_PREFS, ...JSON.parse(raw) };
    } catch {}
    return DEFAULT_PUSH_PREFS;
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_PREFS, 'readonly');
    const req = tx.objectStore(STORE_PREFS).get('user_push_prefs');
    req.onsuccess = () => resolve({ ...DEFAULT_PUSH_PREFS, ...((req.result as Partial<PushPreferences>) || {}) });
    req.onerror = () => resolve(DEFAULT_PUSH_PREFS);
  });
}
