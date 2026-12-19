import type { HubCalendar, CalendarEvent } from '../types/calendar';

export const MOCK_CALENDARS: HubCalendar[] = [
  {
    id: 'primary',
    summary: 'メイン（個人）',
    backgroundColor: '#039be5',
    foregroundColor: '#ffffff',
    primary: true,
    selected: true,
  },
  {
    id: 'work',
    summary: '仕事・経営',
    backgroundColor: '#3f51b5',
    foregroundColor: '#ffffff',
    selected: true,
  },
  {
    id: 'family',
    summary: '家族・プライベート',
    backgroundColor: '#0b8043',
    foregroundColor: '#ffffff',
    selected: true,
  },
  {
    id: 'project_hub',
    summary: 'チームの予定',
    backgroundColor: '#8e24aa',
    foregroundColor: '#ffffff',
    selected: true,
  },
];

// Helper to format date string
const toIso = (year: number, month: number, day: number, hour: number, minute: number = 0) => {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00+09:00`;
};

const toDateString = (year: number, month: number, day: number) => {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${year}-${pad(month)}-${pad(day)}`;
};

export function generateInitialMockEvents(): CalendarEvent[] {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();

  return [
    // 複数日またぎ予定 (出張)
    {
      id: 'event-multi-1',
      calendarId: 'work',
      summary: '出張（サンプル）',
      description: '複数日予定のサンプル',
      location: '出張先',
      start: { date: toDateString(year, month, Math.max(1, day - 1)) },
      end: { date: toDateString(year, month, Math.min(28, day + 3)) },
      isAllDay: true,
      backgroundColor: '#3f51b5',
    },
    // 単日 複数日またぎ (週末旅行)
    {
      id: 'event-multi-2',
      calendarId: 'family',
      summary: '家族旅行（サンプル）',
      description: '家族の複数日予定のサンプル',
      location: '旅行先',
      start: { date: toDateString(year, month, Math.min(25, day + 5)) },
      end: { date: toDateString(year, month, Math.min(27, day + 7)) },
      isAllDay: true,
      backgroundColor: '#0b8043',
    },
    // 今日の予定 1
    {
      id: 'event-today-1',
      calendarId: 'primary',
      summary: '読書（サンプル）',
      description: '時間指定の予定のサンプル',
      start: { dateTime: toIso(year, month, day, 7, 0) },
      end: { dateTime: toIso(year, month, day, 8, 0) },
      backgroundColor: '#039be5',
    },
    // 今日の予定 2 (URL付き)
    {
      id: 'event-today-2',
      calendarId: 'project_hub',
      summary: '定例ミーティング（サンプル）',
      description: '会議のサンプル',
      location: 'オンライン',
      start: { dateTime: toIso(year, month, day, 10, 30) },
      end: { dateTime: toIso(year, month, day, 12, 0) },
      backgroundColor: '#8e24aa',
    },
    // 今日の予定 3
    {
      id: 'event-today-3',
      calendarId: 'work',
      summary: '打ち合わせ（サンプル）',
      description: '打ち合わせのサンプル',
      location: '会議室',
      start: { dateTime: toIso(year, month, day, 14, 0) },
      end: { dateTime: toIso(year, month, day, 15, 30) },
      backgroundColor: '#3f51b5',
    },
    // 今日の予定 4 (夜)
    {
      id: 'event-today-4',
      calendarId: 'family',
      summary: '家族で夕食（サンプル）',
      description: '家族の予定のサンプル',
      location: 'レストラン',
      start: { dateTime: toIso(year, month, day, 19, 0) },
      end: { dateTime: toIso(year, month, day, 21, 0) },
      backgroundColor: '#0b8043',
    },
    // 翌日の予定
    {
      id: 'event-tomorrow-1',
      calendarId: 'work',
      summary: '週間ミーティング（サンプル）',
      description: '翌日の予定のサンプル',
      start: { dateTime: toIso(year, month, Math.min(28, day + 1), 9, 0) },
      end: { dateTime: toIso(year, month, Math.min(28, day + 1), 10, 0) },
      backgroundColor: '#3f51b5',
    },
    // 月末の予定
    {
      id: 'event-monthend',
      calendarId: 'project_hub',
      summary: '書類整理（サンプル）',
      description: '作業予定のサンプル',
      start: { dateTime: toIso(year, month, Math.min(28, day + 2), 16, 0) },
      end: { dateTime: toIso(year, month, Math.min(28, day + 2), 17, 30) },
      backgroundColor: '#8e24aa',
    },
  ];
}

// Reserved IDs for built-in demonstration events, including previously cached samples.
const SAMPLE_EVENT_IDS = new Set([
  'event-multi-1', 'event-multi-2', 'event-today-1', 'event-today-2',
  'event-today-3', 'event-today-4', 'event-tomorrow-1', 'event-monthend',
]);

export function isSampleEvent(event: Pick<CalendarEvent, 'id'>): boolean {
  return SAMPLE_EVENT_IDS.has(event.id);
}
