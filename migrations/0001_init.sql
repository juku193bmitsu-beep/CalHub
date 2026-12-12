-- CalHub v2 D1 Schema (Initial)

CREATE TABLE IF NOT EXISTS spaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  recovery_hash TEXT NOT NULL,
  recovery_salt TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 1,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS calendars (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  description TEXT,
  background_color TEXT NOT NULL,
  foreground_color TEXT NOT NULL,
  custom_text_color TEXT,
  is_locked INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_calendars_space_id ON calendars(space_id);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  calendar_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  description TEXT,
  location TEXT,
  start_date TEXT,
  start_datetime TEXT,
  end_date TEXT,
  end_datetime TEXT,
  is_all_day INTEGER NOT NULL DEFAULT 0,
  background_color TEXT,
  foreground_color TEXT,
  custom_text_color TEXT,
  created_by_name TEXT,
  updated_by_name TEXT,
  deleted_at INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_space_updated ON events(space_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_events_space_calendar ON events(space_id, calendar_id);

CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL,
  anon_id TEXT NOT NULL,
  space_hash TEXT,
  utm_source TEXT,
  utm_campaign TEXT,
  ref TEXT,
  meta_json TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_analytics_event_time ON analytics_events(event_name, created_at);
