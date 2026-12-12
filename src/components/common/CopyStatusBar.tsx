import React from 'react';
import { useClipboard } from '../../contexts/ClipboardContext';
import { Copy, X } from 'lucide-react';

export const CopyStatusBar: React.FC = () => {
  const { copiedEvent, clearClipboard } = useClipboard();

  if (!copiedEvent) return null;

  let timeBadge = '終日';
  if (!copiedEvent.isAllDay && copiedEvent.start?.dateTime) {
    const d = new Date(copiedEvent.start.dateTime);
    if (!Number.isNaN(d.getTime())) {
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      timeBadge = `${hh}:${mm}〜`;
    }
  }

  return (
    <div className="fixed bottom-20 sm:bottom-20 inset-x-3 z-40 flex justify-center pointer-events-none animate-in fade-in slide-in-from-bottom-3 duration-200">
      <div className="pointer-events-auto bg-slate-900/95 dark:bg-slate-800/95 text-white backdrop-blur-md px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-3 border border-slate-700/60 max-w-md w-full justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
            <Copy className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <p className="text-xs font-semibold truncate">
                コピー中:「{copiedEvent.summary}」
              </p>
              <span className="px-1.5 py-0.5 rounded bg-slate-800 dark:bg-slate-700 text-[10px] text-blue-300 font-medium shrink-0">
                {timeBadge}
              </span>
            </div>
            <p className="text-[10px] text-slate-300">
              貼り付けたい日をタップ（そのまま連続で貼れます）
            </p>
          </div>
        </div>

        <button
          onClick={clearClipboard}
          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 text-xs font-medium flex items-center gap-1 transition active:scale-95 shrink-0 text-slate-200"
        >
          <X className="w-3.5 h-3.5" />
          <span>終了</span>
        </button>
      </div>
    </div>
  );
};
