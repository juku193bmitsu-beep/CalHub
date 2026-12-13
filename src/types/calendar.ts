export interface HubCalendar {
  id: string;
  spaceId?: string;
  summary: string;
  description?: string;
  backgroundColor: string;
  foregroundColor: string;
  customTextColor?: string;
  isLocked?: boolean;
  sortOrder?: number;
  updatedAt?: number;
  primary?: boolean;
  selected?: boolean;
}

export interface CalendarEventDateTime {
  dateTime?: string; // ISO string e.g. "2026-11-18T14:00:00+09:00"
  date?: string;     // YYYY-MM-DD for all-day events e.g. "2026-11-18"
  timeZone?: string;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  summary: string;
  description?: string;
  location?: string;
  start: CalendarEventDateTime;
  end: CalendarEventDateTime;
  colorId?: string;
  backgroundColor?: string;
  foregroundColor?: string;
  customTextColor?: string;
  isAllDay?: boolean;
  status?: 'confirmed' | 'tentative' | 'cancelled';
  recurringEventId?: string;
  createdByName?: string;
  updatedByName?: string;
  deletedAt?: number | null;
  updatedAt?: number;
}

export interface PaletteColor {
  background: string;
  foreground: string;
}

export interface GoogleColorsResponse {
  calendar: Record<string, PaletteColor>;
  event: Record<string, PaletteColor>;
}

export type SpaceRole = 'creator' | 'member' | 'viewer';

export interface SpaceSession {
  spaceId: string;
  spaceName: string;
  role: SpaceRole;
  displayName: string;
  token: string;
  isPro?: boolean;
  viewOnlyToken?: string | null;
}

export interface SpaceMeta {
  id: string;
  name: string;
  isPro?: boolean;
}
