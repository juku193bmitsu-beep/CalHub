import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { CalendarEvent, HubCalendar } from '../types/calendar';
import { generateInitialMockEvents, isSampleEvent } from '../services/mockData';
import { useCalendar } from './CalendarContext';
import { SpaceApiService, ApiError } from '../services/spaceApi';
import { trackMetric } from '../services/analytics';
import { isEventOnDate, formatLocalDate, parseLocalDate } from '../services/dateUtils';
import {
  loadEventsFromDb,
  saveEventsToDb,
  deleteEventFromDb,
  clearEventsDb,
  loadSyncQueue,
  addToSyncQueue,
  removeSyncQueueItem,
  clearSyncQueue,
} from '../services/storageDb';

export interface EventStats {
  total: number;
  minYear: number | null;
  maxYear: number | null;
}

interface EventContextType {
  events: CalendarEvent[];
  trashEvents: CalendarEvent[];
  filteredEvents: CalendarEvent[];
  isSyncingEvents: boolean;
  isFetchingMonth: boolean;
  wsConnected: boolean;
  syncStatusMessage: string | null;
  eventStats: EventStats;
  pendingSyncCount: number;
  processPendingSyncQueue: () => Promise<void>;
  addEvent: (event: Omit<CalendarEvent, 'id'>) => Promise<CalendarEvent>;
  updateEvent: (id: string, updates: Partial<CalendarEvent>) => Promise<void>;
  deleteEvent: (id: string) => Promise<void>;
  restoreEvent: (id: string) => Promise<void>;
  moveEventDate: (id: string, targetDateStr: string) => Promise<void>;
  moveEventCalendar: (id: string, targetCalendarId: string) => Promise<void>;
  searchEvents: (query: string) => CalendarEvent[];
  getEventsForDate: (date: Date) => CalendarEvent[];
  fetchEventsForMonth: (year: number, month: number, force?: boolean) => Promise<number>;
  refreshEvents: () => Promise<void>;
  clearAllEvents: () => void;
  resetToMockEvents: () => void;
}

const EventContext = createContext<EventContextType | null>(null);

const STORAGE_KEY_EVENTS = 'calhub_events_v2';
const STORAGE_KEY_FIRST_EVENT_TRACKED = 'calhub_first_event_tracked_v1';

export const EventProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    visibleCalendarIds,
    activeSession,
    isReadOnly,
    calendars,
    setCalendarsFromSync,
    upsertCalendarFromWs,
    removeCalendarFromWs,
    updateActiveSessionMeta,
    leaveSpace,
  } = useCalendar();

  const [isSyncingEvents, setIsSyncingEvents] = useState<boolean>(false);
  const [isFetchingMonth, setIsFetchingMonth] = useState<boolean>(false);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [syncStatusMessage, setSyncStatusMessage] = useState<string | null>(null);
  const [trashEvents, setTrashEvents] = useState<CalendarEvent[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);

  const isSyncingRef = useRef<boolean>(false);
  const isProcessingQueueRef = useRef<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);

  const [storedEvents, setEvents] = useState<CalendarEvent[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_EVENTS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return activeSession ? parsed.filter((event: CalendarEvent) => !isSampleEvent(event)) : parsed;
      }
    } catch {}
    return activeSession ? [] : generateInitialMockEvents();
  });

  // Never show the built-in sample rows inside a shared calendar, even before sync completes.
  const events = useMemo(() => activeSession
    ? storedEvents.filter((event) => !isSampleEvent(event))
    : storedEvents, [activeSession, storedEvents]);

  useEffect(() => {
    loadSyncQueue().then((q) => setPendingSyncCount(q.length));
  }, []);

  useEffect(() => {
    if (!activeSession) {
      loadEventsFromDb().then((dbEvents) => {
        if (dbEvents && dbEvents.length > 0) {
          setEvents(dbEvents);
        }
      });
    }
  }, [activeSession]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_EVENTS, JSON.stringify(events));
    } catch {}
  }, [events]);

  const showToast = useCallback((msg: string, duration = 4000) => {
    setSyncStatusMessage(msg);
    setTimeout(() => {
      setSyncStatusMessage((curr) => (curr === msg ? null : curr));
    }, duration);
  }, []);

  const handleSessionRevoked = useCallback(() => {
    if (!activeSession) return;
    leaveSpace(activeSession.spaceId);
    showToast('合言葉が変更されたため、再度参加し直す必要があります', 6000);
  }, [activeSession, leaveSpace, showToast]);

  const syncFullSpace = useCallback(async () => {
    if (!activeSession || isSyncingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    try {
      isSyncingRef.current = true;
      setIsSyncingEvents(true);
      const data = await SpaceApiService.syncSpace(activeSession.spaceId, activeSession.token);
      if (data.space) {
        updateActiveSessionMeta({
          isPro: data.space.isPro,
          viewOnlyToken: data.space.viewOnlyToken,
          spaceName: data.space.name,
        });
      }
      if (data.calendars.length > 0) {
        setCalendarsFromSync(data.calendars);
      }
      setEvents(data.events);
      setTrashEvents(data.trashEvents || []);
      await clearEventsDb();
      await saveEventsToDb(data.events);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionRevoked();
      } else {
        console.warn('Space sync failed:', err);
      }
    } finally {
      isSyncingRef.current = false;
      setIsSyncingEvents(false);
    }
  }, [activeSession, setCalendarsFromSync, updateActiveSessionMeta, handleSessionRevoked]);

  const processPendingSyncQueue = useCallback(async () => {
    if (!activeSession || isProcessingQueueRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    try {
      isProcessingQueueRef.current = true;
      const queue = await loadSyncQueue();
      const targetItems = queue.filter(
        (q) => (!q.spaceId || q.spaceId === activeSession.spaceId) && !isSampleEvent({ id: q.eventId })
      );
      if (targetItems.length === 0) {
        setPendingSyncCount(queue.length);
        return;
      }

      let successCount = 0;

      for (const item of targetItems) {
        try {
          if (item.action === 'insert' && item.eventData) {
            const res = await SpaceApiService.createEvent(
              activeSession.spaceId,
              activeSession.token,
              item.eventData
            );
            setEvents((prev) => {
              const updated = prev.map((ev) => (ev.id === item.eventId ? res.event : ev));
              saveEventsToDb(updated);
              return updated;
            });
            deleteEventFromDb(item.eventId);
            await removeSyncQueueItem(item.id);
            successCount++;
          } else if (item.action === 'update' && item.eventData) {
            if (!item.eventId.startsWith('event-')) {
              const res = await SpaceApiService.updateEvent(
                activeSession.spaceId,
                activeSession.token,
                item.eventId,
                {
                  ...item.eventData,
                  expectedUpdatedAt: item.expectedUpdatedAt,
                }
              );
              setEvents((prev) => {
                const filtered = prev.filter((ev) => ev.id !== item.eventId && ev.id !== res.event.id);
                return [...filtered, res.event];
              });
            }
            await removeSyncQueueItem(item.id);
            successCount++;
          } else if (item.action === 'delete') {
            if (!item.eventId.startsWith('event-')) {
              const res = await SpaceApiService.softDeleteEvent(
                activeSession.spaceId,
                activeSession.token,
                item.eventId
              );
              if (res.event) {
                setTrashEvents((prev) => [res.event!, ...prev.filter((t) => t.id !== res.event!.id)]);
              }
            }
            await removeSyncQueueItem(item.id);
            successCount++;
          }
        } catch (err) {
          if (err instanceof ApiError) {
            if (err.status === 401) {
              handleSessionRevoked();
              break;
            }
            if (err.status === 409 && err.latestEvent) {
              setEvents((prev) =>
                prev.map((ev) => (ev.id === err.latestEvent!.id ? err.latestEvent! : ev))
              );
              await removeSyncQueueItem(item.id);
              showToast('他のメンバーの更新を優先して同期しました');
              continue;
            }
            if (err.status === 403 || err.status === 404) {
              await removeSyncQueueItem(item.id);
              showToast(err.message);
              continue;
            }
          }
          console.warn('Sync queue item retry postponed:', err);
        }
      }

      const remaining = await loadSyncQueue();
      setPendingSyncCount(remaining.length);
      if (successCount > 0) {
        showToast(`オフライン変更 ${successCount} 件を同期しました`);
      }
    } finally {
      isProcessingQueueRef.current = false;
    }
  }, [activeSession, handleSessionRevoked, showToast]);

  // Initial sync & WebSocket real-time connection when activeSession changes
  useEffect(() => {
    if (!activeSession) {
      setWsConnected(false);
      return;
    }

    processPendingSyncQueue().then(() => {
      syncFullSpace();
    });

    let closedByCleanup = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

    const connectWs = () => {
      if (closedByCleanup) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/api/spaces/${encodeURIComponent(
        activeSession.spaceId
      )}/ws?token=${encodeURIComponent(activeSession.token)}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        heartbeatTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, 30000);
      };

      ws.onmessage = (evt) => {
        if (evt.data === 'pong') return;
        try {
          const msg = JSON.parse(evt.data) as {
            type: string;
            payload?: unknown;
            actorName?: string;
          };

          if (msg.type === 'SESSION_REVOKED') {
            handleSessionRevoked();
            return;
          }

          if (msg.type === 'SPACE_PRO_UPDATED') {
            updateActiveSessionMeta({ isPro: true });
            showToast('プロプラン（780円買い切り）が有効になりました！', 5000);
            syncFullSpace();
            return;
          }

          if (msg.type === 'EVENT_UPSERT' && msg.payload) {
            const ev = msg.payload as CalendarEvent;
            setEvents((prev) => {
              const exists = prev.some((item) => item.id === ev.id);
              const next = exists ? prev.map((item) => (item.id === ev.id ? ev : item)) : [...prev, ev];
              saveEventsToDb(next);
              return next;
            });
            setTrashEvents((prev) => prev.filter((item) => item.id !== ev.id));
            if (msg.actorName && msg.actorName !== activeSession.displayName) {
              showToast(`${msg.actorName}さんが「${ev.summary}」を更新しました`, 3000);
            }
          } else if (msg.type === 'EVENT_SOFT_DELETE' && msg.payload) {
            const ev = msg.payload as CalendarEvent;
            setEvents((prev) => prev.filter((item) => item.id !== ev.id));
            deleteEventFromDb(ev.id);
            setTrashEvents((prev) => [ev, ...prev.filter((item) => item.id !== ev.id)]);
            if (msg.actorName && msg.actorName !== activeSession.displayName) {
              showToast(`${msg.actorName}さんが「${ev.summary}」を削除しました`, 3000);
            }
          } else if (msg.type === 'CALENDAR_UPSERT' && msg.payload) {
            upsertCalendarFromWs(msg.payload as HubCalendar);
          } else if (msg.type === 'CALENDAR_DELETE' && msg.payload) {
            const { id } = msg.payload as { id: string };
            removeCalendarFromWs(id);
            setEvents((prev) => prev.filter((ev) => ev.calendarId !== id));
          }
        } catch {
          // ignore malformed ws message
        }
      };

      ws.onclose = (evt) => {
        setWsConnected(false);
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        if (evt.code === 4001) {
          handleSessionRevoked();
          return;
        }
        if (!closedByCleanup) {
          reconnectTimer = setTimeout(connectWs, 4000);
        }
      };
    };

    connectWs();

    const handleOnline = () => {
      processPendingSyncQueue().then(() => syncFullSpace());
    };
    window.addEventListener('online', handleOnline);

    return () => {
      closedByCleanup = true;
      window.removeEventListener('online', handleOnline);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [
    activeSession,
    processPendingSyncQueue,
    syncFullSpace,
    handleSessionRevoked,
    upsertCalendarFromWs,
    removeCalendarFromWs,
    updateActiveSessionMeta,
    showToast,
  ]);

  const filteredEvents = useMemo(() => {
    return events.filter((e) => visibleCalendarIds.has(e.calendarId));
  }, [events, visibleCalendarIds]);

  const eventStats = useMemo<EventStats>(() => {
    let minYear = 9999;
    let maxYear = 0;
    for (const ev of events) {
      const dateStr = ev.start.date || ev.start.dateTime?.slice(0, 10);
      if (dateStr && dateStr.length >= 4) {
        const y = parseInt(dateStr.slice(0, 4), 10);
        if (!isNaN(y)) {
          if (y < minYear) minYear = y;
          if (y > maxYear) maxYear = y;
        }
      }
    }
    return {
      total: events.length,
      minYear: minYear === 9999 ? null : minYear,
      maxYear: maxYear === 0 ? null : maxYear,
    };
  }, [events]);

  const fetchEventsForMonth = useCallback(
    async (_year: number, _month: number, force = false): Promise<number> => {
      if (!activeSession) return 0;
      if (force) {
        setIsFetchingMonth(true);
        await syncFullSpace();
        setIsFetchingMonth(false);
      }
      return events.length;
    },
    [activeSession, syncFullSpace, events.length]
  );

  const refreshEvents = useCallback(async () => {
    await processPendingSyncQueue();
    await syncFullSpace();
  }, [processPendingSyncQueue, syncFullSpace]);

  const addEvent = async (eventData: Omit<CalendarEvent, 'id'>): Promise<CalendarEvent> => {
    if (isReadOnly) {
      showToast('閲覧専用リンクのため予定を追加できません');
      throw new Error('READ_ONLY');
    }
    const tempId = `event-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newEvent: CalendarEvent = {
      ...eventData,
      id: tempId,
      createdByName: activeSession?.displayName,
      updatedByName: activeSession?.displayName,
      updatedAt: Date.now(),
    };

    setEvents((prev) => [...prev, newEvent]);
    saveEventsToDb([newEvent]);

    try {
      if (!localStorage.getItem(STORAGE_KEY_FIRST_EVENT_TRACKED)) {
        localStorage.setItem(STORAGE_KEY_FIRST_EVENT_TRACKED, '1');
        trackMetric('first_event_created', activeSession?.spaceId);
      }
    } catch {}

    if (activeSession) {
      try {
        const res = await SpaceApiService.createEvent(
          activeSession.spaceId,
          activeSession.token,
          eventData
        );
        setEvents((prev) => {
          const filtered = prev.filter((ev) => ev.id !== tempId && ev.id !== res.event.id);
          return [...filtered, res.event];
        });
        deleteEventFromDb(tempId);
        saveEventsToDb([res.event]);
        return res.event;
      } catch (err) {
        if (err instanceof ApiError && err.status === 403) {
          setEvents((prev) => prev.filter((ev) => ev.id !== tempId));
          deleteEventFromDb(tempId);
          showToast(err.message);
          throw err;
        }
        await addToSyncQueue({
          spaceId: activeSession.spaceId,
          action: 'insert',
          calendarId: eventData.calendarId || calendars[0]?.id || 'primary',
          eventId: tempId,
          eventData,
        });
        const q = await loadSyncQueue();
        setPendingSyncCount(q.length);
        showToast('オフラインのためローカルに保存しました（復帰時に同期）');
      }
    }

    return newEvent;
  };

  const updateEvent = async (id: string, updates: Partial<CalendarEvent>) => {
    if (isReadOnly) {
      showToast('閲覧専用リンクのため予定を編集できません');
      return;
    }
    const existing = events.find((e) => e.id === id);
    const calId = updates.calendarId || existing?.calendarId || calendars[0]?.id || 'primary';
    const expectedUpdatedAt = existing?.updatedAt;

    setEvents((prev) => {
      const next = prev.map((ev) =>
        ev.id === id
          ? { ...ev, ...updates, updatedByName: activeSession?.displayName || ev.updatedByName }
          : ev
      );
      const changed = next.find((e) => e.id === id);
      if (changed) saveEventsToDb([changed]);
      return next;
    });

    if (activeSession) {
      try {
        if (!id.startsWith('event-')) {
          const res = await SpaceApiService.updateEvent(
            activeSession.spaceId,
            activeSession.token,
            id,
            { ...updates, expectedUpdatedAt }
          );
          setEvents((prev) => prev.map((ev) => (ev.id === id ? res.event : ev)));
          saveEventsToDb([res.event]);
        } else {
          await addToSyncQueue({
            spaceId: activeSession.spaceId,
            action: 'update',
            calendarId: calId,
            eventId: id,
            eventData: updates,
            expectedUpdatedAt,
          });
          const q = await loadSyncQueue();
          setPendingSyncCount(q.length);
        }
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 409 && err.latestEvent) {
            setEvents((prev) => prev.map((ev) => (ev.id === id ? err.latestEvent! : ev)));
            saveEventsToDb([err.latestEvent]);
            showToast('他のメンバーが先に更新していたため最新の内容に合わせました');
            return;
          }
          if (err.status === 403) {
            if (existing) {
              setEvents((prev) => prev.map((ev) => (ev.id === id ? existing : ev)));
              saveEventsToDb([existing]);
            }
            showToast(err.message);
            return;
          }
        }
        await addToSyncQueue({
          spaceId: activeSession.spaceId,
          action: 'update',
          calendarId: calId,
          eventId: id,
          eventData: updates,
          expectedUpdatedAt,
        });
        const q = await loadSyncQueue();
        setPendingSyncCount(q.length);
      }
    }
  };

  const deleteEvent = async (id: string) => {
    if (isReadOnly) {
      showToast('閲覧専用リンクのため予定を削除できません');
      return;
    }
    const target = events.find((e) => e.id === id);
    setEvents((prev) => prev.filter((ev) => ev.id !== id));
    deleteEventFromDb(id);

    if (target) {
      setTrashEvents((prev) => [{ ...target, deletedAt: Date.now() }, ...prev]);
    }

    if (activeSession && target) {
      try {
        if (!id.startsWith('event-')) {
          await SpaceApiService.softDeleteEvent(activeSession.spaceId, activeSession.token, id);
        } else {
          await addToSyncQueue({
            spaceId: activeSession.spaceId,
            action: 'delete',
            calendarId: target.calendarId,
            eventId: id,
          });
          const q = await loadSyncQueue();
          setPendingSyncCount(q.length);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 403) {
          setEvents((prev) => [...prev, target]);
          saveEventsToDb([target]);
          setTrashEvents((prev) => prev.filter((t) => t.id !== id));
          showToast(err.message);
          return;
        }
        await addToSyncQueue({
          spaceId: activeSession.spaceId,
          action: 'delete',
          calendarId: target.calendarId,
          eventId: id,
        });
        const q = await loadSyncQueue();
        setPendingSyncCount(q.length);
      }
    }
  };

  const restoreEvent = async (id: string) => {
    if (isReadOnly) return;
    if (!activeSession) {
      const found = trashEvents.find((t) => t.id === id);
      if (found) {
        const restored = { ...found, deletedAt: null };
        setTrashEvents((prev) => prev.filter((t) => t.id !== id));
        setEvents((prev) => [...prev, restored]);
        saveEventsToDb([restored]);
      }
      return;
    }

    const res = await SpaceApiService.restoreEvent(activeSession.spaceId, activeSession.token, id);
    setTrashEvents((prev) => prev.filter((t) => t.id !== id));
    setEvents((prev) => [...prev.filter((e) => e.id !== id), res.event]);
    saveEventsToDb([res.event]);
    showToast(`「${res.event.summary}」を復元しました`);
  };

  const moveEventDate = async (id: string, targetDateStr: string) => {
    const target = events.find((e) => e.id === id);
    if (!target) return;

    let updates: Partial<CalendarEvent> = {};
    if (target.isAllDay || target.start.date) {
      const oldStart = parseLocalDate(target.start.date || targetDateStr);
      const oldEnd = parseLocalDate(target.end.date || target.start.date || targetDateStr);
      const diffMs = oldEnd.getTime() - oldStart.getTime();
      const newStart = parseLocalDate(targetDateStr);
      const newEnd = new Date(newStart.getTime() + diffMs);
      updates = {
        start: { date: formatLocalDate(newStart) },
        end: { date: formatLocalDate(newEnd) },
      };
    } else if (target.start.dateTime && target.end.dateTime) {
      const oldStart = new Date(target.start.dateTime);
      const oldEnd = new Date(target.end.dateTime);
      const durationMs = oldEnd.getTime() - oldStart.getTime();
      const targetParts = parseLocalDate(targetDateStr);
      const newStart = new Date(
        targetParts.getFullYear(),
        targetParts.getMonth(),
        targetParts.getDate(),
        oldStart.getHours(),
        oldStart.getMinutes(),
        0
      );
      const newEnd = new Date(newStart.getTime() + durationMs);
      const pad = (n: number) => n.toString().padStart(2, '0');
      const toIso = (d: Date) =>
        `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
          d.getHours()
        )}:${pad(d.getMinutes())}:00+09:00`;

      updates = {
        start: { dateTime: toIso(newStart) },
        end: { dateTime: toIso(newEnd) },
      };
    }

    await updateEvent(id, updates);
  };

  const moveEventCalendar = async (id: string, targetCalendarId: string) => {
    await updateEvent(id, { calendarId: targetCalendarId });
  };

  const searchEvents = (query: string): CalendarEvent[] => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return events.filter(
      (e) =>
        e.summary.toLowerCase().includes(q) ||
        (e.description && e.description.toLowerCase().includes(q)) ||
        (e.location && e.location.toLowerCase().includes(q))
    );
  };

  const getEventsForDate = (date: Date): CalendarEvent[] => {
    const pad = (n: number) => n.toString().padStart(2, '0');
    const targetStr = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    return filteredEvents.filter((ev) => isEventOnDate(ev, targetStr));
  };

  const clearAllEvents = () => {
    setEvents([]);
    setTrashEvents([]);
    clearEventsDb();
    clearSyncQueue();
    setPendingSyncCount(0);
    try {
      localStorage.removeItem(STORAGE_KEY_EVENTS);
    } catch {}
  };

  const resetToMockEvents = () => {
    if (activeSession) return;
    const mocks = generateInitialMockEvents();
    setEvents(mocks);
    localStorage.setItem(STORAGE_KEY_EVENTS, JSON.stringify(mocks));
  };

  return (
    <EventContext.Provider
      value={{
        events,
        trashEvents,
        filteredEvents,
        isSyncingEvents,
        isFetchingMonth,
        wsConnected,
        syncStatusMessage,
        eventStats,
        pendingSyncCount,
        processPendingSyncQueue,
        addEvent,
        updateEvent,
        deleteEvent,
        restoreEvent,
        moveEventDate,
        moveEventCalendar,
        searchEvents,
        getEventsForDate,
        fetchEventsForMonth,
        refreshEvents,
        clearAllEvents,
        resetToMockEvents,
      }}
    >
      {children}
    </EventContext.Provider>
  );
};

export const useEvents = () => {
  const context = useContext(EventContext);
  if (!context) throw new Error('useEvents must be used within an EventProvider');
  return context;
};
