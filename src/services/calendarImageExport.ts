import { CalendarEvent, HubCalendar } from '../types/calendar';
import { getJapaneseHoliday } from '../constants/holidays';
import { formatLocalDate, isEventOnDate } from './dateUtils';
import { getAutoTextColor, hexToRgba } from './colorUtils';

interface ExportCalendarImageOptions {
  year: number;
  month: number; // 1-12
  spaceName: string;
  calendars: HubCalendar[];
  events: CalendarEvent[];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

/**
 * Renders a crisp, high-resolution (2x) 1-month grid calendar PNG using native Canvas 2D API.
 * Designed for 100% compatibility across iOS Safari, Android Chrome, and LINE in-app browsers.
 */
export function exportMonthlyCalendarImage({
  year,
  month,
  spaceName,
  calendars,
  events,
}: ExportCalendarImageOptions): string {
  const firstDay = new Date(year, month - 1, 1);
  const startDayOfWeek = firstDay.getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const totalCells = Math.ceil((startDayOfWeek + daysInMonth) / 7) * 7;
  const weeksCount = totalCells / 7;

  const width = 1200;
  const headerHeight = 112;
  const weekdayHeight = 42;
  const footerHeight = 56;
  const paddingX = 28;
  const cellHeight = weeksCount === 6 ? 156 : 182;
  const gridWidth = width - paddingX * 2;
  const cellWidth = gridWidth / 7;
  const height = headerHeight + weekdayHeight + weeksCount * cellHeight + footerHeight;

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('画像の生成に失敗しました');
  }
  ctx.scale(scale, scale);

  const fontStack =
    '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Header
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 38px ${fontStack}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(`${year}年 ${month}月`, paddingX, 48);

  if (spaceName) {
    ctx.fillStyle = '#475569';
    ctx.font = `600 18px ${fontStack}`;
    ctx.fillText(spaceName, paddingX, 86);
  }

  // Category legend (top right, up to 5)
  const legendCals = calendars.slice(0, 5);
  let legendX = width - paddingX;
  ctx.font = `600 14px ${fontStack}`;
  for (let i = legendCals.length - 1; i >= 0; i--) {
    const cal = legendCals[i];
    const label = cal.summary.length > 10 ? `${cal.summary.slice(0, 10)}…` : cal.summary;
    const textW = ctx.measureText(label).width;
    const pillW = textW + 28;
    legendX -= pillW;
    if (legendX < width * 0.45) break;

    drawRoundedRect(ctx, legendX, 34, pillW, 28, 14);
    ctx.fillStyle = hexToRgba(cal.backgroundColor || '#039be5', 0.14);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(legendX + 12, 48, 5, 0, Math.PI * 2);
    ctx.fillStyle = cal.backgroundColor || '#039be5';
    ctx.fill();

    ctx.fillStyle = '#1e293b';
    ctx.fillText(label, legendX + 22, 49);
    legendX -= 8;
  }

  // Weekday header
  const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
  const gridTop = headerHeight + weekdayHeight;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(paddingX, headerHeight, gridWidth, weekdayHeight);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.strokeRect(paddingX, headerHeight, gridWidth, weekdayHeight);

  weekdays.forEach((wd, idx) => {
    const cx = paddingX + idx * cellWidth + cellWidth / 2;
    ctx.font = `700 16px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = idx === 0 ? '#e11d48' : idx === 6 ? '#2563eb' : '#475569';
    ctx.fillText(wd, cx, headerHeight + weekdayHeight / 2);
  });
  ctx.textAlign = 'left';

  // Calendar map for color lookup
  const calMap = new Map<string, HubCalendar>();
  calendars.forEach((c) => calMap.set(c.id, c));

  // Grid cells
  for (let cellIdx = 0; cellIdx < totalCells; cellIdx++) {
    const row = Math.floor(cellIdx / 7);
    const col = cellIdx % 7;
    const x = paddingX + col * cellWidth;
    const y = gridTop + row * cellHeight;

    const dayNum = cellIdx - startDayOfWeek + 1;
    const isCurrentMonth = dayNum >= 1 && dayNum <= daysInMonth;

    // Cell background
    ctx.fillStyle = isCurrentMonth
      ? col === 0
        ? '#fff1f2'
        : col === 6
        ? '#eff6ff'
        : '#ffffff'
      : '#f8fafc';
    ctx.fillRect(x, y, cellWidth, cellHeight);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, cellWidth, cellHeight);

    if (!isCurrentMonth) continue;

    const cellDate = new Date(year, month - 1, dayNum);
    const dateStr = formatLocalDate(cellDate);
    const holiday = getJapaneseHoliday(cellDate);

    // Day number
    ctx.font = `700 17px ${fontStack}`;
    ctx.fillStyle =
      col === 0 || holiday ? '#e11d48' : col === 6 ? '#2563eb' : '#0f172a';
    ctx.fillText(String(dayNum), x + 10, y + 20);

    // Holiday name
    if (holiday) {
      ctx.font = `600 11px ${fontStack}`;
      ctx.fillStyle = '#e11d48';
      const hText = truncateText(ctx, holiday, cellWidth - 44);
      ctx.fillText(hText, x + 36, y + 20);
    }

    // Events for this day
    const dayEvents = events.filter((ev) => isEventOnDate(ev, dateStr));
    const maxVisible = weeksCount === 6 ? 4 : 5;
    const barHeight = 22;
    const barGap = 4;
    let curY = y + 36;

    dayEvents.slice(0, maxVisible).forEach((ev) => {
      const cal = calMap.get(ev.calendarId);
      const bg = ev.backgroundColor || cal?.backgroundColor || '#039be5';
      const isAllDay = !!ev.isAllDay || !!ev.start.date;

      drawRoundedRect(ctx, x + 6, curY, cellWidth - 12, barHeight, 5);
      ctx.fillStyle = isAllDay ? bg : hexToRgba(bg, 0.16);
      ctx.fill();

      if (!isAllDay) {
        ctx.fillStyle = bg;
        drawRoundedRect(ctx, x + 6, curY, 3.5, barHeight, 2);
        ctx.fill();
      }

      const timePrefix =
        !isAllDay && ev.start.dateTime
          ? `${new Date(ev.start.dateTime).toLocaleTimeString('ja-JP', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })} `
          : '';

      ctx.font = `600 12px ${fontStack}`;
      ctx.fillStyle = isAllDay
        ? ev.customTextColor || getAutoTextColor(bg)
        : ev.customTextColor || '#0f172a';
      const label = truncateText(ctx, `${timePrefix}${ev.summary}`, cellWidth - 24);
      ctx.fillText(label, x + 13, curY + barHeight / 2 + 0.5);

      curY += barHeight + barGap;
    });

    if (dayEvents.length > maxVisible) {
      ctx.font = `600 11px ${fontStack}`;
      ctx.fillStyle = '#64748b';
      ctx.fillText(`+${dayEvents.length - maxVisible}件`, x + 10, curY + 8);
    }
  }

  // Subtle brand footer
  ctx.fillStyle = '#94a3b8';
  ctx.font = `600 13px ${fontStack}`;
  ctx.textAlign = 'right';
  ctx.fillText('CalHub — 予定を共有するのに、登録はいらない。', width - paddingX, height - 26);
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  const safeName = (spaceName || 'calhub').replace(/[\\/:*?"<>|]/g, '_').slice(0, 24);
  link.download = `${safeName}_${year}-${String(month).padStart(2, '0')}.png`;
  link.click();

  return dataUrl;
}
