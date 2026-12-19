import React, { useState } from 'react';
import { QrCode, Users, Wifi, WifiOff, ChevronDown, Plus, KeyRound, Eye, Crown } from 'lucide-react';
import { useCalendar } from '../../contexts/CalendarContext';
import { useEvents } from '../../contexts/EventContext';
import { isSampleEvent } from '../../services/mockData';

interface SpaceBarProps {
  onOpenOnboarding: (mode: 'choice' | 'create' | 'join') => void;
  onOpenInvite: () => void;
}

export const SpaceBar: React.FC<SpaceBarProps> = ({ onOpenOnboarding, onOpenInvite }) => {
  const { sessions, activeSession, selectSpace, isPro, isReadOnly } = useCalendar();
  const { wsConnected, pendingSyncCount, events } = useEvents();
  const [showSwitcher, setShowSwitcher] = useState(false);

  if (!activeSession) {
    return (
      <div className="pt-safe px-3 pb-2 bg-slate-50/95 dark:bg-slate-900/95 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs shrink-0 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <Users className="w-4 h-4 text-blue-600 shrink-0" />
          <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
            {events.some(isSampleEvent) ? 'サンプル表示中' : '端末内表示'}
          </span>
          <span className="hidden lg:inline text-slate-500 dark:text-slate-400 truncate">予定を共有するのに、登録はいらない。</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => onOpenOnboarding('join')}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 active:scale-95 transition"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>参加</span>
          </button>
          <button
            onClick={() => onOpenOnboarding('create')}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1 active:scale-95 transition shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>共有を作る</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative pt-safe px-3 pb-2 bg-white/95 dark:bg-slate-900/95 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs shrink-0 z-30">
      <div className="flex items-center gap-2 min-w-0">
        <button
          onClick={() => setShowSwitcher((prev) => !prev)}
          className="min-h-[36px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-slate-800 dark:text-slate-100 min-w-0 active:scale-95 transition"
        >
          <span className="truncate max-w-[140px] sm:max-w-[220px]">
            {activeSession.spaceName}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>

        {isPro && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60 text-[10px] font-bold shrink-0">
            <Crown className="w-2.5 h-2.5" />
            <span>PRO</span>
          </span>
        )}

        {isReadOnly && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 text-[10px] font-bold shrink-0">
            <Eye className="w-2.5 h-2.5" />
            <span>見るだけ</span>
          </span>
        )}

        <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300">
          {activeSession.displayName}
        </span>

        <span
          className={`inline-flex items-center gap-1 text-[10px] font-medium ${
            wsConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
          }`}
          title={wsConnected ? 'リアルタイム同期中' : 'オフラインまたは再接続中'}
        >
          {wsConnected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
          <span className="hidden sm:inline">
            {wsConnected ? '同期中' : 'オフライン'}
          </span>
        </span>

        {pendingSyncCount > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-[10px] font-bold">
            未送信 {pendingSyncCount}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onOpenInvite}
          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-semibold flex items-center gap-1 active:scale-95 transition"
        >
          <QrCode className="w-3.5 h-3.5" />
          <span>招待 / QR</span>
        </button>
      </div>

      {showSwitcher && (
        <div className="absolute top-full left-3 mt-1 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 z-50">
          <div className="px-2 py-1 text-[10px] font-bold text-slate-400 uppercase">
            参加中の共有カレンダー
          </div>
          {sessions.map((s) => (
            <button
              key={s.spaceId}
              onClick={() => {
                selectSpace(s.spaceId);
                setShowSwitcher(false);
              }}
              className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between ${
                s.spaceId === activeSession.spaceId
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <span className="truncate">{s.spaceName}</span>
              <span className="text-[10px] text-slate-400 shrink-0 ml-2">
                {s.role === 'creator' ? '作成者' : s.role === 'viewer' ? '見るだけ' : 'メンバー'}
              </span>
            </button>
          ))}
          <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
          <button
            onClick={() => {
              setShowSwitcher(false);
              onOpenOnboarding('create');
            }}
            className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-blue-600 dark:text-blue-400 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新しい共有カレンダーを作る</span>
          </button>
          <button
            onClick={() => {
              setShowSwitcher(false);
              onOpenOnboarding('join');
            }}
            className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-600 dark:text-slate-300 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>合言葉で別のカレンダーに参加</span>
          </button>
        </div>
      )}
    </div>
  );
};
