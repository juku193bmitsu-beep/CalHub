import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { HubCalendar, SpaceSession } from '../types/calendar';
import {
  ArrowDesignSettings,
  UserPreferences,
  EventDisplayStyle,
  VerticalFontSize,
  VerticalFontWeight,
  MonthlyFontSize,
  MonthlyFontWeight,
} from '../types/settings';
import { MOCK_CALENDARS } from '../services/mockData';
import {
  SpaceApiService,
  loadSavedSessions,
  saveSpaceSession,
  removeSpaceSession,
  getActiveSpaceId,
  setActiveSpaceId,
} from '../services/spaceApi';

const DEFAULT_ARROW_SETTINGS: ArrowDesignSettings = {
  thickness: 'normal',
  pattern: 'solid',
  headStyle: 'standard',
};

interface CalendarContextType {
  calendars: HubCalendar[];
  setCalendarsFromSync: (cals: HubCalendar[]) => void;
  upsertCalendarFromWs: (cal: HubCalendar) => void;
  removeCalendarFromWs: (calId: string) => void;
  visibleCalendarIds: Set<string>;
  toggleCalendarVisibility: (id: string) => void;
  setAllCalendarsVisible: (visible: boolean) => void;
  arrowSettings: ArrowDesignSettings;
  updateArrowSettings: (settings: Partial<ArrowDesignSettings>) => void;
  allDayEventStyle: EventDisplayStyle;
  setAllDayEventStyle: (style: EventDisplayStyle) => void;
  timedEventStyle: EventDisplayStyle;
  setTimedEventStyle: (style: EventDisplayStyle) => void;
  verticalFontSize: VerticalFontSize;
  setVerticalFontSize: (size: VerticalFontSize) => void;
  verticalFontWeight: VerticalFontWeight;
  setVerticalFontWeight: (weight: VerticalFontWeight) => void;
  monthlyFontSize: MonthlyFontSize;
  setMonthlyFontSize: (size: MonthlyFontSize) => void;
  monthlyFontWeight: MonthlyFontWeight;
  setMonthlyFontWeight: (weight: MonthlyFontWeight) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  sessions: SpaceSession[];
  activeSession: SpaceSession | null;
  authToken: string | null;
  isPro: boolean;
  isReadOnly: boolean;
  setAuthToken: (token: string | null) => void;
  addSession: (session: SpaceSession) => void;
  selectSpace: (spaceId: string) => void;
  leaveSpace: (spaceId: string) => void;
  updateActiveSessionToken: (token: string) => void;
  updateActiveSessionMeta: (
    updates: Partial<Pick<SpaceSession, 'isPro' | 'viewOnlyToken' | 'spaceName'>>
  ) => void;
  ensureViewOnlyToken: (rotate?: boolean) => Promise<string | null>;
  isSyncing: boolean;
  refreshCalendars: () => Promise<void>;
  createCalendar: (summary: string, backgroundColor?: string) => Promise<HubCalendar | null>;
  toggleCalendarLock: (id: string) => Promise<void>;
  updateCalendarColor: (id: string, colors: { backgroundColor?: string; customTextColor?: string }) => void;
}

const CalendarContext = createContext<CalendarContextType | null>(null);

const STORAGE_KEY_PREFS = 'calhub_preferences_v1';
const STORAGE_KEY_CALENDARS = 'calhub_cached_calendars_v1';

export const CalendarProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [sessions, setSessions] = useState<SpaceSession[]>(() => loadSavedSessions());
  const [activeSpaceId, setActiveSpaceIdState] = useState<string | null>(() => {
    const saved = loadSavedSessions();
    const active = getActiveSpaceId();
    if (active && saved.some((s) => s.spaceId === active)) return active;
    return saved[0]?.spaceId || null;
  });

  const activeSession = sessions.find((s) => s.spaceId === activeSpaceId) || null;
  const authToken = activeSession?.token || null;
  const isPro = Boolean(activeSession?.isPro);
  const isReadOnly = activeSession?.role === 'viewer';

  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const [calendars, setCalendars] = useState<HubCalendar[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CALENDARS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return MOCK_CALENDARS;
  });

  const [visibleCalendarIds, setVisibleCalendarIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PREFS);
      if (saved) {
        const parsed: UserPreferences = JSON.parse(saved);
        if (parsed.visibleCalendarIds && parsed.visibleCalendarIds.length > 0) {
          return new Set(parsed.visibleCalendarIds);
        }
      }
    } catch {
      // fallback
    }
    return new Set(MOCK_CALENDARS.map((c) => c.id));
  });

  const [arrowSettings, setArrowSettings] = useState<ArrowDesignSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PREFS);
      if (saved) {
        const parsed: UserPreferences = JSON.parse(saved);
        if (parsed.arrowSettings) return parsed.arrowSettings;
      }
    } catch {
      // fallback
    }
    return DEFAULT_ARROW_SETTINGS;
  });

  const [allDayEventStyle, setAllDayEventStyle] = useState<EventDisplayStyle>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PREFS);
      if (saved) {
        const parsed: UserPreferences = JSON.parse(saved);
        if (
          parsed.allDayEventStyle === 'filled' ||
          parsed.allDayEventStyle === 'underbar' ||
          parsed.allDayEventStyle === 'none'
        ) {
          return parsed.allDayEventStyle;
        }
      }
    } catch {}
    return 'filled';
  });

  const [timedEventStyle, setTimedEventStyle] = useState<EventDisplayStyle>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PREFS);
      if (saved) {
        const parsed: UserPreferences = JSON.parse(saved);
        if (
          parsed.timedEventStyle === 'filled' ||
          parsed.timedEventStyle === 'underbar' ||
          parsed.timedEventStyle === 'none'
        ) {
          return parsed.timedEventStyle;
        }
        if ((parsed.timedEventStyle as string | undefined) === 'badge') {
          return 'filled';
        }
      }
    } catch {}
    return 'underbar';
  });

  const [monthlyFontSize, setMonthlyFontSize] = useState<MonthlyFontSize>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PREFS);
      if (saved) {
        const parsed: UserPreferences = JSON.parse(saved);
        if (parsed.monthlyFontSize) return parsed.monthlyFontSize;
      }
    } catch {}
    return 'large';
  });

  const [monthlyFontWeight, setMonthlyFontWeight] = useState<MonthlyFontWeight>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PREFS);
      if (saved) {
        const parsed: UserPreferences = JSON.parse(saved);
        if (parsed.monthlyFontWeight) return parsed.monthlyFontWeight;
      }
    } catch {}
    return 'bold';
  });

  const [verticalFontSize, setVerticalFontSize] = useState<VerticalFontSize>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PREFS);
      if (saved) {
        const parsed: UserPreferences = JSON.parse(saved);
        if (parsed.verticalFontSize) return parsed.verticalFontSize;
      }
    } catch {}
    return 'large';
  });

  const [verticalFontWeight, setVerticalFontWeight] = useState<VerticalFontWeight>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PREFS);
      if (saved) {
        const parsed: UserPreferences = JSON.parse(saved);
        if (parsed.verticalFontWeight) return parsed.verticalFontWeight;
      }
    } catch {}
    return 'bold';
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PREFS);
      if (saved) {
        const parsed: UserPreferences = JSON.parse(saved);
        if (parsed.theme === 'dark' || parsed.theme === 'light') return parsed.theme;
      }
    } catch {}
    return 'light';
  });

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    try {
      const prefs: Partial<UserPreferences> = {
        visibleCalendarIds: Array.from(visibleCalendarIds),
        arrowSettings,
        allDayEventStyle,
        timedEventStyle,
        verticalFontSize,
        verticalFontWeight,
        monthlyFontSize,
        monthlyFontWeight,
        theme,
      };
      localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(prefs));
    } catch (e) {
      console.error('Failed to save preferences to localStorage', e);
    }
  }, [
    visibleCalendarIds,
    arrowSettings,
    allDayEventStyle,
    timedEventStyle,
    verticalFontSize,
    verticalFontWeight,
    monthlyFontSize,
    monthlyFontWeight,
    theme,
  ]);

  const setCalendarsFromSync = useCallback((cals: HubCalendar[]) => {
    if (cals.length === 0) return;
    setCalendars(cals);
    try {
      localStorage.setItem(STORAGE_KEY_CALENDARS, JSON.stringify(cals));
    } catch {}
    setVisibleCalendarIds((prev) => {
      const validIds = new Set(cals.map((c) => c.id));
      const kept = new Set(Array.from(prev).filter((id) => validIds.has(id)));
      if (kept.size > 0) return kept;
      return validIds;
    });
  }, []);

  const upsertCalendarFromWs = useCallback((cal: HubCalendar) => {
    setCalendars((prev) => {
      const exists = prev.some((c) => c.id === cal.id);
      const next = exists ? prev.map((c) => (c.id === cal.id ? cal : c)) : [...prev, cal];
      try {
        localStorage.setItem(STORAGE_KEY_CALENDARS, JSON.stringify(next));
      } catch {}
      return next;
    });
    setVisibleCalendarIds((prev) => new Set([...prev, cal.id]));
  }, []);

  const removeCalendarFromWs = useCallback((calId: string) => {
    setCalendars((prev) => {
      const next = prev.filter((c) => c.id !== calId);
      try {
        localStorage.setItem(STORAGE_KEY_CALENDARS, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const addSession = useCallback((session: SpaceSession) => {
    const next = saveSpaceSession(session);
    setSessions(next);
    setActiveSpaceIdState(session.spaceId);
  }, []);

  const selectSpace = useCallback((spaceId: string) => {
    setActiveSpaceId(spaceId);
    setActiveSpaceIdState(spaceId);
  }, []);

  const leaveSpace = useCallback((spaceId: string) => {
    const next = removeSpaceSession(spaceId);
    setSessions(next);
    setActiveSpaceIdState(next[0]?.spaceId || null);
    if (next.length === 0) {
      setCalendars(MOCK_CALENDARS);
      setVisibleCalendarIds(new Set(MOCK_CALENDARS.map((c) => c.id)));
    }
  }, []);

  const updateActiveSessionToken = useCallback(
    (newToken: string) => {
      if (!activeSession) return;
      const updated: SpaceSession = { ...activeSession, token: newToken };
      const next = saveSpaceSession(updated);
      setSessions(next);
    },
    [activeSession]
  );

  const updateActiveSessionMeta = useCallback(
    (updates: Partial<Pick<SpaceSession, 'isPro' | 'viewOnlyToken' | 'spaceName'>>) => {
      setSessions((prev) => {
        if (!activeSpaceId) return prev;
        const target = prev.find((s) => s.spaceId === activeSpaceId);
        if (!target) return prev;
        const nextIsPro = updates.isPro !== undefined ? updates.isPro : target.isPro;
        const nextViewToken =
          updates.viewOnlyToken !== undefined ? updates.viewOnlyToken : target.viewOnlyToken;
        const nextName = updates.spaceName !== undefined ? updates.spaceName : target.spaceName;
        if (
          nextIsPro === target.isPro &&
          nextViewToken === target.viewOnlyToken &&
          nextName === target.spaceName
        ) {
          return prev;
        }
        const updated: SpaceSession = {
          ...target,
          isPro: nextIsPro,
          viewOnlyToken: nextViewToken,
          spaceName: nextName,
        };
        return saveSpaceSession(updated);
      });
    },
    [activeSpaceId]
  );

  const ensureViewOnlyToken = useCallback(
    async (rotate = false): Promise<string | null> => {
      if (!activeSession || activeSession.role !== 'creator') return null;
      const res = await SpaceApiService.ensureViewOnlyToken(
        activeSession.spaceId,
        activeSession.token,
        rotate
      );
      updateActiveSessionMeta({ viewOnlyToken: res.viewOnlyToken });
      return res.viewOnlyToken;
    },
    [activeSession, updateActiveSessionMeta]
  );

  const setAuthToken = useCallback(
    (token: string | null) => {
      if (!token && activeSession) {
        leaveSpace(activeSession.spaceId);
      }
    },
    [activeSession, leaveSpace]
  );

  const refreshCalendars = useCallback(async () => {
    if (!activeSession) {
      setCalendars(MOCK_CALENDARS);
      return;
    }
    try {
      setIsSyncing(true);
      const res = await SpaceApiService.syncSpace(activeSession.spaceId, activeSession.token);
      if (res.calendars.length > 0) {
        setCalendarsFromSync(res.calendars);
      }
    } catch (err) {
      console.error('Failed to refresh space calendars:', err);
    } finally {
      setIsSyncing(false);
    }
  }, [activeSession, setCalendarsFromSync]);

  const createCalendar = useCallback(
    async (summary: string, backgroundColor?: string): Promise<HubCalendar | null> => {
      if (!activeSession) return null;
      const res = await SpaceApiService.createCalendar(activeSession.spaceId, activeSession.token, {
        summary,
        backgroundColor,
      });
      upsertCalendarFromWs(res.calendar);
      return res.calendar;
    },
    [activeSession, upsertCalendarFromWs]
  );

  const toggleCalendarLock = useCallback(
    async (id: string) => {
      if (!activeSession || activeSession.role !== 'creator') return;
      const target = calendars.find((c) => c.id === id);
      if (!target) return;
      const res = await SpaceApiService.updateCalendar(
        activeSession.spaceId,
        activeSession.token,
        id,
        { isLocked: !target.isLocked }
      );
      upsertCalendarFromWs(res.calendar);
    },
    [activeSession, calendars, upsertCalendarFromWs]
  );

  const toggleCalendarVisibility = useCallback((id: string) => {
    setVisibleCalendarIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        if (next.size > 1) next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const setAllCalendarsVisible = useCallback(
    (visible: boolean) => {
      if (visible) {
        setVisibleCalendarIds(new Set(calendars.map((c) => c.id)));
      } else {
        const firstId = calendars[0]?.id || 'primary';
        setVisibleCalendarIds(new Set([firstId]));
      }
    },
    [calendars]
  );

  const updateArrowSettings = useCallback((settings: Partial<ArrowDesignSettings>) => {
    setArrowSettings((prev) => ({ ...prev, ...settings }));
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const updateCalendarColor = useCallback(
    (id: string, colors: { backgroundColor?: string; customTextColor?: string }) => {
      setCalendars((prev) => {
        const next = prev.map((cal) =>
          cal.id === id
            ? {
                ...cal,
                ...(colors.backgroundColor !== undefined
                  ? { backgroundColor: colors.backgroundColor }
                  : {}),
                ...(colors.customTextColor !== undefined
                  ? { customTextColor: colors.customTextColor }
                  : {}),
              }
            : cal
        );
        try {
          localStorage.setItem(STORAGE_KEY_CALENDARS, JSON.stringify(next));
        } catch {}
        return next;
      });

      if (activeSession) {
        SpaceApiService.updateCalendar(activeSession.spaceId, activeSession.token, id, {
          backgroundColor: colors.backgroundColor,
          customTextColor: colors.customTextColor ?? null,
        }).catch((err) => console.warn('Calendar color update failed:', err));
      }
    },
    [activeSession]
  );

  return (
    <CalendarContext.Provider
      value={{
        calendars,
        setCalendarsFromSync,
        upsertCalendarFromWs,
        removeCalendarFromWs,
        visibleCalendarIds,
        toggleCalendarVisibility,
        setAllCalendarsVisible,
        arrowSettings,
        updateArrowSettings,
        allDayEventStyle,
        setAllDayEventStyle,
        timedEventStyle,
        setTimedEventStyle,
        verticalFontSize,
        setVerticalFontSize,
        verticalFontWeight,
        setVerticalFontWeight,
        monthlyFontSize,
        setMonthlyFontSize,
        monthlyFontWeight,
        setMonthlyFontWeight,
        theme,
        toggleTheme,
        sessions,
        activeSession,
        authToken,
        isPro,
        isReadOnly,
        setAuthToken,
        addSession,
        selectSpace,
        leaveSpace,
        updateActiveSessionToken,
        updateActiveSessionMeta,
        ensureViewOnlyToken,
        isSyncing,
        refreshCalendars,
        createCalendar,
        toggleCalendarLock,
        updateCalendarColor,
      }}
    >
      {children}
    </CalendarContext.Provider>
  );
};

export const useCalendar = () => {
  const context = useContext(CalendarContext);
  if (!context) throw new Error('useCalendar must be used within a CalendarProvider');
  return context;
};
