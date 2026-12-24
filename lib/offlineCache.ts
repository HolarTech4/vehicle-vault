export interface CacheableDocument {
  id: string;
  title: string;
  file_url?: string | null;
  file_name?: string | null;
  resolveUrl?: () => Promise<string>;
}

export interface CacheAllProgress {
  completed: number;
  total: number;
  cached: number;
  skipped: number;
  failed: number;
  currentTitle?: string;
}

const DB_NAME = 'autovault-offline-v1';
const STORE_NAME = 'paper-blobs';

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function hasCachedPaper(id: string): Promise<boolean> {
  const db = await openCacheDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(Boolean(req.result?.blob));
    req.onerror = () => reject(req.error);
  });
}

export async function savePaperBlob(doc: CacheableDocument, blob: Blob): Promise<void> {
  const db = await openCacheDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({
      id: doc.id,
      fileName: doc.file_name ?? `${doc.title}.bin`,
      mimeType: blob.type || 'application/octet-stream',
      cachedAt: Date.now(),
      blob,
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function cacheAllPapers(
  documents: CacheableDocument[],
  onProgress?: (progress: CacheAllProgress) => void,
  concurrency = 3
): Promise<CacheAllProgress> {
  const eligible = documents.filter((d) => Boolean(d.file_url || d.resolveUrl));
  const state: CacheAllProgress = {
    completed: 0,
    total: eligible.length,
    cached: 0,
    skipped: 0,
    failed: 0,
  };

  onProgress?.({ ...state });

  let cursor = 0;

  async function worker() {
    while (cursor < eligible.length) {
      const doc = eligible[cursor++];
      state.currentTitle = doc.title;
      onProgress?.({ ...state });

      try {
        if (await hasCachedPaper(doc.id)) {
          state.skipped += 1;
        } else {
          const targetUrl = doc.resolveUrl ? await doc.resolveUrl() : doc.file_url!;
          const res = await fetch(targetUrl, { cache: 'no-store' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const blob = await res.blob();
          await savePaperBlob(doc, blob);
          state.cached += 1;
        }
      } catch {
        state.failed += 1;
      } finally {
        state.completed += 1;
        onProgress?.({ ...state });
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, eligible.length) }, () => worker());
  await Promise.all(workers);

  delete state.currentTitle;
  onProgress?.({ ...state });
  return state;
}
