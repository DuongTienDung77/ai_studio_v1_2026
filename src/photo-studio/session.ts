// HP Photo — "Tiếp tục chỉnh sửa" session store. The whole working set
// (original blobs + edit history + retouch strokes) lives in IndexedDB on the
// device, so the user can close the tab and resume later. Nothing is uploaded.

import type { PhotoEdits, PhotoState, RetouchStroke } from './pipeline';

export type SessionPhoto = {
  id: string;
  name: string;
  blob: Blob;
  edits: PhotoEdits;
  strokes: RetouchStroke[];
  past: PhotoState[];
  future: PhotoState[];
  // Mặt nạ AI tách người đóng gói thành PNG (nếu đã phân tích) — khôi phục
  // phiên giữ nguyên hiệu ứng AI mà không phải phân tích lại.
  maskBlob?: Blob;
};

export type PhotoSession = {
  savedAt: number;
  activeId: string;
  photos: SessionPhoto[];
};

const DB_NAME = 'hp-photo-session';
const STORE_NAME = 'session';
const SESSION_KEY = 'current';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
  });
}

function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDatabase().then((db) => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const request = run(tx.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    tx.oncomplete = () => db.close();
  }));
}

export async function loadSession(): Promise<PhotoSession | null> {
  try {
    const record = await withStore<PhotoSession | undefined>('readonly', (store) => store.get(SESSION_KEY));
    return record && Array.isArray(record.photos) && record.photos.length > 0 ? record : null;
  } catch {
    return null;
  }
}

export async function saveSession(session: PhotoSession): Promise<void> {
  await withStore('readwrite', (store) => store.put(session, SESSION_KEY));
}

export async function clearSession(): Promise<void> {
  try {
    await withStore('readwrite', (store) => store.delete(SESSION_KEY));
  } catch {
    // Nothing to clean up.
  }
}
