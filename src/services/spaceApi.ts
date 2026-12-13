import { CalendarEvent, HubCalendar, SpaceMeta, SpaceSession } from '../types/calendar';

const STORAGE_KEY_SESSIONS = 'calhub_space_sessions_v1';
const STORAGE_KEY_ACTIVE_SPACE = 'calhub_active_space_id_v1';

export class ApiError extends Error {
  status: number;
  code?: string;
  latestEvent?: CalendarEvent;

  constructor(message: string, status: number, code?: string, latestEvent?: CalendarEvent) {
    super(message);
    this.status = status;
    this.code = code;
    this.latestEvent = latestEvent;
  }
}

export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /\b(Line|FBAN|FBAV|Instagram|Twitter|Slack|MicroMessenger)\b/i.test(ua);
}

export function loadSavedSessions(): SpaceSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SESSIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSpaceSession(session: SpaceSession): SpaceSession[] {
  const existing = loadSavedSessions().filter((s) => s.spaceId !== session.spaceId);
  const next = [session, ...existing];
  try {
    localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(next));
    localStorage.setItem(STORAGE_KEY_ACTIVE_SPACE, session.spaceId);
  } catch {
    // ignore
  }
  return next;
}

export function removeSpaceSession(spaceId: string): SpaceSession[] {
  const next = loadSavedSessions().filter((s) => s.spaceId !== spaceId);
  try {
    localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(next));
    const active = localStorage.getItem(STORAGE_KEY_ACTIVE_SPACE);
    if (active === spaceId) {
      if (next.length > 0) {
        localStorage.setItem(STORAGE_KEY_ACTIVE_SPACE, next[0].spaceId);
      } else {
        localStorage.removeItem(STORAGE_KEY_ACTIVE_SPACE);
      }
    }
  } catch {
    // ignore
  }
  return next;
}

export function getActiveSpaceId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY_ACTIVE_SPACE);
  } catch {
    return null;
  }
}

export function setActiveSpaceId(spaceId: string | null): void {
  try {
    if (spaceId) {
      localStorage.setItem(STORAGE_KEY_ACTIVE_SPACE, spaceId);
    } else {
      localStorage.removeItem(STORAGE_KEY_ACTIVE_SPACE);
    }
  } catch {
    // ignore
  }
}

async function requestJson<T>(url: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiError(
      data.error || `通信エラー (${res.status})`,
      res.status,
      data.code,
      data.latestEvent
    );
  }
  return data as T;
}

export class SpaceApiService {
  static async createSpace(input: {
    name: string;
    pin: string;
    displayName: string;
    initialCalendarName?: string;
  }): Promise<{
    space: { id: string; name: string; role: 'creator'; displayName: string; isPro?: boolean };
    token: string;
    recoveryKey: string;
    calendar: HubCalendar;
  }> {
    return requestJson('/api/spaces', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  static async getSpaceMeta(spaceId: string): Promise<SpaceMeta> {
    return requestJson(`/api/spaces/${encodeURIComponent(spaceId)}/meta`);
  }

  static async joinSpace(
    spaceId: string,
    input: { pin: string; displayName: string }
  ): Promise<{
    space: { id: string; name: string; role: 'member'; displayName: string; isPro?: boolean };
    token: string;
  }> {
    return requestJson(`/api/spaces/${encodeURIComponent(spaceId)}/join`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  static async joinViewer(
    spaceId: string,
    input: { viewToken: string; displayName?: string }
  ): Promise<{
    space: { id: string; name: string; role: 'viewer'; displayName: string; isPro?: boolean };
    token: string;
  }> {
    return requestJson(`/api/spaces/${encodeURIComponent(spaceId)}/join-viewer`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  static async recoverCreator(
    spaceId: string,
    input: { recoveryKey: string; displayName: string }
  ): Promise<{
    space: {
      id: string;
      name: string;
      role: 'creator';
      displayName: string;
      isPro?: boolean;
      viewOnlyToken?: string | null;
    };
    token: string;
  }> {
    return requestJson(`/api/spaces/${encodeURIComponent(spaceId)}/recover`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  static async getProCheckout(
    spaceId: string,
    token: string
  ): Promise<{
    configured: boolean;
    url?: string;
    priceJpy: number;
    devMockEnabled?: boolean;
  }> {
    return requestJson(`/api/spaces/${encodeURIComponent(spaceId)}/pro-checkout`, {}, token);
  }

  static async activateProDev(
    spaceId: string,
    token: string
  ): Promise<{ isPro: boolean; viewOnlyToken: string }> {
    return requestJson(
      `/api/spaces/${encodeURIComponent(spaceId)}/pro-activate-dev`,
      { method: 'POST' },
      token
    );
  }

  static async ensureViewOnlyToken(
    spaceId: string,
    token: string,
    rotate = false
  ): Promise<{ viewOnlyToken: string }> {
    return requestJson(
      `/api/spaces/${encodeURIComponent(spaceId)}/view-token`,
      {
        method: 'POST',
        body: JSON.stringify({ rotate }),
      },
      token
    );
  }

  static async rotatePin(
    spaceId: string,
    token: string,
    newPin: string
  ): Promise<{ token: string; tokenVersion: number }> {
    return requestJson(
      `/api/spaces/${encodeURIComponent(spaceId)}/rotate-pin`,
      {
        method: 'POST',
        body: JSON.stringify({ newPin }),
      },
      token
    );
  }

  static async syncSpace(
    spaceId: string,
    token: string
  ): Promise<{
    space: {
      id: string;
      name: string;
      role: 'creator' | 'member' | 'viewer';
      displayName: string;
      isPro?: boolean;
      viewOnlyToken?: string | null;
    } | null;
    calendars: HubCalendar[];
    events: CalendarEvent[];
    trashEvents: CalendarEvent[];
    serverTime: number;
  }> {
    return requestJson(`/api/spaces/${encodeURIComponent(spaceId)}/sync`, {}, token);
  }

  static async createCalendar(
    spaceId: string,
    token: string,
    data: { summary: string; backgroundColor?: string; foregroundColor?: string }
  ): Promise<{ calendar: HubCalendar }> {
    return requestJson(
      `/api/spaces/${encodeURIComponent(spaceId)}/calendars`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
      token
    );
  }

  static async updateCalendar(
    spaceId: string,
    token: string,
    calId: string,
    updates: {
      summary?: string;
      backgroundColor?: string;
      foregroundColor?: string;
      customTextColor?: string | null;
      isLocked?: boolean;
    }
  ): Promise<{ calendar: HubCalendar }> {
    return requestJson(
      `/api/spaces/${encodeURIComponent(spaceId)}/calendars/${encodeURIComponent(calId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      },
      token
    );
  }

  static async deleteCalendar(spaceId: string, token: string, calId: string): Promise<void> {
    await requestJson(
      `/api/spaces/${encodeURIComponent(spaceId)}/calendars/${encodeURIComponent(calId)}`,
      { method: 'DELETE' },
      token
    );
  }

  static async createEvent(
    spaceId: string,
    token: string,
    event: Partial<CalendarEvent>
  ): Promise<{ event: CalendarEvent }> {
    return requestJson(
      `/api/spaces/${encodeURIComponent(spaceId)}/events`,
      {
        method: 'POST',
        body: JSON.stringify(event),
      },
      token
    );
  }

  static async updateEvent(
    spaceId: string,
    token: string,
    eventId: string,
    updates: Partial<CalendarEvent> & { expectedUpdatedAt?: number }
  ): Promise<{ event: CalendarEvent }> {
    return requestJson(
      `/api/spaces/${encodeURIComponent(spaceId)}/events/${encodeURIComponent(eventId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      },
      token
    );
  }

  static async softDeleteEvent(
    spaceId: string,
    token: string,
    eventId: string
  ): Promise<{ ok: boolean; event?: CalendarEvent }> {
    return requestJson(
      `/api/spaces/${encodeURIComponent(spaceId)}/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE' },
      token
    );
  }

  static async restoreEvent(
    spaceId: string,
    token: string,
    eventId: string
  ): Promise<{ event: CalendarEvent }> {
    return requestJson(
      `/api/spaces/${encodeURIComponent(spaceId)}/events/${encodeURIComponent(eventId)}/restore`,
      { method: 'POST' },
      token
    );
  }
}
