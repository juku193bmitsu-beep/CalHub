import { CalendarEvent } from '../types/calendar';

const DB_NAME = 'calhub_database_v1';
const DB_VERSION = 2;
const STORE_EVENTS = 'events';
const STORE_SYNC_QUEUE = 'sync_queue';
const STORAGE_KEY_FALLBACK_QUEUE = 'calhub_sync_queue_v1';

export interface SyncQueueItem {
  id: string;
  spaceId?: string;
  action: 'insert' | 'update' | 'delete';
  calendarId: string;
  eventId: string;
  eventData?: Partial<CalendarEvent>;
  expectedUpdatedAt?: number;
  createdAt: number;
  retryCount: number;
  lastError?: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_EVENTS)) {
        db.createObjectStore(STORE_EVENTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadEventsFromDb(): Promise<CalendarEvent[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EVENTS, 'readonly');
      const store = tx.objectStore(STORE_EVENTS);
      const request = store.getAll();

      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.warn('Failed to load from IndexedDB, falling back to empty:', err);
    return [];
  }
}

export async function saveEventsToDb(events: CalendarEvent[]): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EVENTS, 'readwrite');
      const store = tx.objectStore(STORE_EVENTS);

      events.forEach((event) => {
        if (event && event.id) {
          store.put(event);
        }
      });

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error('Failed to save events to IndexedDB:', err);
  }
}

export async function clearEventsDb(): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EVENTS, 'readwrite');
      const store = tx.objectStore(STORE_EVENTS);
      const request = store.clear();

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Failed to clear IndexedDB:', err);
  }
}

export async function deleteEventFromDb(id: string): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_EVENTS, 'readwrite');
      const store = tx.objectStore(STORE_EVENTS);
      const request = store.delete(id);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Failed to delete event from IndexedDB:', err);
  }
}

// ==========================================
// OUTBOX / SYNC QUEUE WITH COALESCING
// ==========================================

function getFallbackQueue(): SyncQueueItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_FALLBACK_QUEUE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function saveFallbackQueue(items: SyncQueueItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_FALLBACK_QUEUE, JSON.stringify(items));
  } catch {
    // ignore
  }
}

async function persistFullQueue(items: SyncQueueItem[]): Promise<void> {
  saveFallbackQueue(items);
  try {
    const db = await openDB();
    if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_SYNC_QUEUE);
      store.clear();
      items.forEach((it) => store.put(it));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.warn('Failed to persist queue to IndexedDB, fallback stored:', e);
  }
}

export async function loadSyncQueue(): Promise<SyncQueueItem[]> {
  try {
    const db = await openDB();
    if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
      return getFallbackQueue();
    }
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readonly');
      const store = tx.objectStore(STORE_SYNC_QUEUE);
      const request = store.getAll();

      request.onsuccess = () => {
        const items: SyncQueueItem[] = request.result || [];
        const fallback = getFallbackQueue();
        if (fallback.length > 0 && items.length === 0) {
          resolve(fallback.sort((a, b) => a.createdAt - b.createdAt));
        } else {
          resolve(items.sort((a, b) => a.createdAt - b.createdAt));
        }
      };
      request.onerror = () => resolve(getFallbackQueue());
    });
  } catch {
    return getFallbackQueue();
  }
}

/**
 * Enqueue a sync operation with coalescing for the same eventId so
 * offline insert -> update -> delete sequences never duplicate or race.
 */
export async function addToSyncQueue(
  item: Omit<SyncQueueItem, 'id' | 'createdAt' | 'retryCount'>
): Promise<SyncQueueItem | null> {
  const queue = await loadSyncQueue();
  const existingIdx = queue.findIndex(
    (q) => q.eventId === item.eventId && (!item.spaceId || q.spaceId === item.spaceId)
  );

  if (existingIdx !== -1) {
    const existing = queue[existingIdx];

    if (existing.action === 'insert') {
      if (item.action === 'update') {
        const merged: SyncQueueItem = {
          ...existing,
          calendarId: item.calendarId || existing.calendarId,
          eventData: { ...existing.eventData, ...item.eventData },
        };
        queue[existingIdx] = merged;
        await persistFullQueue(queue);
        return merged;
      }
      if (item.action === 'delete') {
        queue.splice(existingIdx, 1);
        await persistFullQueue(queue);
        return null;
      }
    } else if (existing.action === 'update') {
      if (item.action === 'update') {
        const merged: SyncQueueItem = {
          ...existing,
          calendarId: item.calendarId || existing.calendarId,
          eventData: { ...existing.eventData, ...item.eventData },
          expectedUpdatedAt: existing.expectedUpdatedAt ?? item.expectedUpdatedAt,
        };
        queue[existingIdx] = merged;
        await persistFullQueue(queue);
        return merged;
      }
      if (item.action === 'delete') {
        const replaced: SyncQueueItem = {
          ...existing,
          action: 'delete',
          eventData: undefined,
        };
        queue[existingIdx] = replaced;
        await persistFullQueue(queue);
        return replaced;
      }
    }
  }

  const queueItem: SyncQueueItem = {
    ...item,
    id: `sq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now(),
    retryCount: 0,
  };
  queue.push(queueItem);
  await persistFullQueue(queue);
  return queueItem;
}

export async function removeSyncQueueItem(queueItemId: string): Promise<void> {
  const queue = await loadSyncQueue();
  const filtered = queue.filter((it) => it.id !== queueItemId);
  await persistFullQueue(filtered);
}

export async function clearSyncQueue(): Promise<void> {
  await persistFullQueue([]);
}
