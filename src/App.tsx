import React, { useState, useEffect } from 'react';
import { CalendarProvider } from './contexts/CalendarContext';
import { EventProvider, useEvents } from './contexts/EventContext';
import { ClipboardProvider, useClipboard } from './contexts/ClipboardContext';
import { Header } from './components/common/Header';
import { SpaceBar } from './components/common/SpaceBar';
import { CopyStatusBar } from './components/common/CopyStatusBar';
import { SpaceOnboardingModal } from './components/spaces/SpaceOnboardingModal';
import { InviteModal } from './components/spaces/InviteModal';
import { ProUpgradeModal } from './components/spaces/ProUpgradeModal';
import { useCalendar } from './contexts/CalendarContext';
import { captureUtmParams, trackMetric } from './services/analytics';
import { VerticalView } from './components/views/VerticalView';
import { MonthlyView } from './components/views/MonthlyView';
import { WeeklyView } from './components/views/WeeklyView';
import { CompareView } from './components/views/CompareView';
import { EventDetailModal } from './components/events/EventDetailModal';
import { SearchModal } from './components/search/SearchModal';
import { SettingsModal } from './components/settings/SettingsModal';
import { YearMonthPickerModal } from './components/pickers/YearMonthPickerModal';
import { CalendarViewType } from './types/view';
import { CalendarEvent } from './types/calendar';
import { formatLocalDate, parseLocalDate, addMonthsSafe } from './services/dateUtils';
import { Check, RefreshCw, Copy, Plus } from 'lucide-react';

const STORAGE_KEY_VIEW = 'calhub_view_type_v1';

export const CalHubApp: React.FC = () => {
  const { isReadOnly } = useCalendar();
  const {
    addEvent,
    syncStatusMessage,
    isSyncingEvents,
    isFetchingMonth,
    fetchEventsForMonth,
  } = useEvents();
  const { copiedEvent, copyToastMessage } = useClipboard();

  const [onboardingState, setOnboardingState] = useState<{
    isOpen: boolean;
    mode: 'choice' | 'create' | 'join' | 'view';
    spaceId?: string | null;
    viewToken?: string | null;
  }>(() => {
    if (typeof window !== 'undefined') {
      captureUtmParams();
      const viewMatch = window.location.pathname.match(/^\/view\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)/);
      if (viewMatch) {
        return { isOpen: true, mode: 'view', spaceId: viewMatch[1], viewToken: viewMatch[2] };
      }
      const match = window.location.pathname.match(/^\/join\/([A-Za-z0-9_-]+)/);
      if (match) {
        return { isOpen: true, mode: 'join', spaceId: match[1], viewToken: null };
      }
      trackMetric('lp_view');
    }
    return { isOpen: false, mode: 'choice', spaceId: null, viewToken: null };
  });
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [proModalState, setProModalState] = useState<{ isOpen: boolean; reason?: string | null }>({
    isOpen: false,
    reason: null,
  });

  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [pasteToast, setPasteToast] = useState<string | null>(null);

  // Fetch events for target 3-month window with debouncing (350ms) to prevent excessive API calls during fast swiping
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchEventsForMonth(currentDate.getFullYear(), currentDate.getMonth() + 1);
    }, 350);
    return () => clearTimeout(timer);
  }, [currentDate, fetchEventsForMonth]);

  // Persist view type preference in localStorage
  const [viewType, setViewType] = useState<CalendarViewType>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_VIEW);
      if (saved === 'vertical' || saved === 'month' || saved === 'week' || saved === 'compare') {
        return saved;
      }
    } catch {
      // fallback
    }
    return 'vertical'; // Default to Vertical View as per spec
  });

  const handleViewChange = (newView: CalendarViewType) => {
    setViewType(newView);
    try {
      localStorage.setItem(STORAGE_KEY_VIEW, newView);
    } catch {
      // ignore
    }
  };

  // Modals
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(new Date());
  const [targetEvent, setTargetEvent] = useState<CalendarEvent | null>(null);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isArrowSettingsOpen, setIsArrowSettingsOpen] = useState(false);
  const [isYearMonthPickerOpen, setIsYearMonthPickerOpen] = useState(false);
  const [flipDirection, setFlipDirection] = useState<'prev' | 'next' | null>(null);

  // Navigations with page turn direction and safe month rollover
  const handlePrev = () => {
    setFlipDirection('prev');
    if (viewType === 'week') {
      const d = new Date(currentDate);
      d.setDate(d.getDate() - 7);
      setCurrentDate(d);
    } else {
      setCurrentDate((prev) => addMonthsSafe(prev, -1));
    }
  };

  const handleNext = () => {
    setFlipDirection('next');
    if (viewType === 'week') {
      const d = new Date(currentDate);
      d.setDate(d.getDate() + 7);
      setCurrentDate(d);
    } else {
      setCurrentDate((prev) => addMonthsSafe(prev, 1));
    }
  };

  const handleToday = () => {
    setFlipDirection(null);
    setCurrentDate(new Date());
  };

  const handleSelectYearMonth = (year: number, month: number) => {
    setFlipDirection(null);
    const maxDays = new Date(year, month, 0).getDate();
    const clampedDay = Math.min(currentDate.getDate(), maxDays);
    setCurrentDate(new Date(year, month - 1, clampedDay));
  };

  // Universal Date Click Handler (handles both Paste and Open Detail)
  const handleDateClick = (date: Date) => {
    if (copiedEvent && !isReadOnly) {
      // Fast continuous paste to this date
      const targetDateStr = formatLocalDate(date);

      if (copiedEvent.isAllDay || copiedEvent.start.date) {
        addEvent({
          ...copiedEvent,
          start: { date: targetDateStr },
          end: { date: targetDateStr },
        });
      } else {
        const oldStart = new Date(copiedEvent.start.dateTime || '');
        const oldEnd = new Date(copiedEvent.end.dateTime || '');
        const durationMs = oldEnd.getTime() - oldStart.getTime();

        const newStart = new Date(oldStart);
        newStart.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
        const newEnd = new Date(newStart.getTime() + durationMs);

        addEvent({
          ...copiedEvent,
          start: { dateTime: newStart.toISOString() },
          end: { dateTime: newEnd.toISOString() },
        });
      }

      setPasteToast(`${date.getMonth() + 1}/${date.getDate()} に貼り付けました`);
      setTimeout(() => setPasteToast(null), 1800);
      return;
    }

    setSelectedDate(date);
    setTargetEvent(null);
    setIsDetailOpen(true);
  };

  const handleEventClick = (event: CalendarEvent) => {
    setTargetEvent(event);
    const dateStr = event.start.date || event.start.dateTime;
    if (dateStr) {
      setSelectedDate(parseLocalDate(dateStr));
    }
    setIsDetailOpen(true);
  };

  const handleSelectSearchedEvent = (event: CalendarEvent) => {
    setTargetEvent(event);
    const dateStr = event.start.date || event.start.dateTime;
    if (dateStr) {
      const d = parseLocalDate(dateStr);
      setCurrentDate(d);
      setSelectedDate(d);
    }
    setIsDetailOpen(true);
  };

  return (
    <div className="flex flex-col h-full w-full max-w-7xl mx-auto bg-white dark:bg-slate-900 overflow-hidden relative shadow-2xl">
      {/* Space Status, Switcher & Invite Bar (Top Bar) */}
      <SpaceBar
        onOpenOnboarding={(mode) => setOnboardingState({ isOpen: true, mode, spaceId: null })}
        onOpenInvite={() => setIsInviteOpen(true)}
      />

      {/* Main Calendar View Area */}
      <main className="flex-1 flex overflow-hidden relative">
        <div
          key={
            viewType === 'vertical' || viewType === 'month'
              ? viewType
              : `${viewType}-${currentDate.getFullYear()}-${currentDate.getMonth()}-${
                  viewType === 'week' ? currentDate.getDate() : ''
                }`
          }
          className={`flex-1 flex flex-col h-full w-full overflow-hidden ${
            viewType !== 'month' && viewType !== 'vertical' && flipDirection === 'next'
              ? 'animate-page-turn-next'
              : viewType !== 'month' && viewType !== 'vertical' && flipDirection === 'prev'
              ? 'animate-page-turn-prev'
              : ''
          }`}
        >
          {viewType === 'vertical' && (
            <VerticalView
              currentDate={currentDate}
              onDateClick={handleDateClick}
              onEventClick={handleEventClick}
              onPrevMonth={handlePrev}
              onNextMonth={handleNext}
            />
          )}
          {viewType === 'month' && (
            <MonthlyView
              currentDate={currentDate}
              onDateClick={handleDateClick}
              onEventClick={handleEventClick}
              onPrevMonth={handlePrev}
              onNextMonth={handleNext}
            />
          )}
          {viewType === 'week' && (
            <WeeklyView
              currentDate={currentDate}
              onDateClick={handleDateClick}
              onEventClick={handleEventClick}
              onPrevWeek={handlePrev}
              onNextWeek={handleNext}
            />
          )}
          {viewType === 'compare' && (
            <CompareView
              currentDate={currentDate}
              onDateClick={handleDateClick}
              onEventClick={handleEventClick}
              onPrevMonth={handlePrev}
              onNextMonth={handleNext}
            />
          )}
        </div>
      </main>

      {/* Bottom Navigation & Control Bar (Thumb-accessible 1-row bar) */}
      <Header
        currentDate={currentDate}
        viewType={viewType}
        onViewChange={handleViewChange}
        onPrev={handlePrev}
        onNext={handleNext}
        onToday={handleToday}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenArrowSettings={() => setIsArrowSettingsOpen(true)}
        onOpenYearMonthPicker={() => setIsYearMonthPickerOpen(true)}
      />

      {/* Primary Action FAB: Add New Event (Hidden during copy-paste mode or read-only viewer mode) */}
      {!copiedEvent && !isReadOnly && (
        <button
          type="button"
          onClick={() => {
            setSelectedDate(currentDate);
            setTargetEvent(null);
            setIsDetailOpen(true);
          }}
          className="absolute bottom-20 sm:bottom-24 right-4 sm:right-6 z-30 h-12 sm:h-13 px-4 sm:px-5 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-600/30 flex items-center gap-1.5 font-bold text-sm transition active:scale-95"
          aria-label="予定を追加"
          title="新しい予定を追加"
        >
          <Plus className="w-5 h-5 stroke-[2.5]" />
          <span>予定を追加</span>
        </button>
      )}

      {/* Sync Status Toast / Indicator (Foreground & Background sync) */}
      {(syncStatusMessage || isFetchingMonth) && (
        <div className="fixed top-4 inset-x-0 z-50 flex justify-center pointer-events-none animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="bg-slate-900/95 text-white dark:bg-slate-800/95 px-4 py-2 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-semibold backdrop-blur-md border border-slate-700/80 max-w-sm">
            {isSyncingEvents || isFetchingMonth ? (
              <RefreshCw className="w-4 h-4 text-blue-400 animate-spin shrink-0" />
            ) : (
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span className="truncate">
              {syncStatusMessage || `${currentDate.getFullYear()}年${currentDate.getMonth() + 1}月の予定を読み込み中...`}
            </span>
          </div>
        </div>
      )}

      {/* Copy & Paste Toast Notifications */}
      {(copyToastMessage || pasteToast) && (
        <div className="fixed top-16 inset-x-0 z-50 flex justify-center pointer-events-none animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="bg-slate-900/95 text-white dark:bg-slate-800/95 px-4 py-2.5 rounded-2xl shadow-2xl flex items-center gap-2 text-xs font-semibold backdrop-blur-md border border-slate-700/80 max-w-sm">
            {copyToastMessage ? (
              <Copy className="w-4 h-4 text-blue-400 shrink-0" />
            ) : (
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span className="truncate">{copyToastMessage || pasteToast}</span>
          </div>
        </div>
      )}

      {/* Modals & Sticky Overlays */}
      <EventDetailModal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        initialDate={selectedDate}
        targetEvent={targetEvent}
        onOpenProUpgrade={(reason) => setProModalState({ isOpen: true, reason })}
      />

      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onSelectEvent={handleSelectSearchedEvent}
      />

      <SettingsModal
        isOpen={isArrowSettingsOpen}
        onClose={() => setIsArrowSettingsOpen(false)}
        onOpenProUpgrade={(reason) => setProModalState({ isOpen: true, reason })}
      />

      <YearMonthPickerModal
        isOpen={isYearMonthPickerOpen}
        onClose={() => setIsYearMonthPickerOpen(false)}
        currentDate={currentDate}
        onSelectYearMonth={handleSelectYearMonth}
      />

      <SpaceOnboardingModal
        isOpen={onboardingState.isOpen}
        initialMode={onboardingState.mode}
        initialSpaceId={onboardingState.spaceId}
        initialViewToken={onboardingState.viewToken}
        onClose={() => {
          setOnboardingState((prev) => ({ ...prev, isOpen: false }));
          if (
            typeof window !== 'undefined' &&
            (window.location.pathname.startsWith('/join/') ||
              window.location.pathname.startsWith('/view/'))
          ) {
            window.history.replaceState({}, '', '/');
          }
        }}
      />

      <InviteModal
        isOpen={isInviteOpen}
        onClose={() => setIsInviteOpen(false)}
        onOpenCreateNew={() =>
          setOnboardingState({ isOpen: true, mode: 'create', spaceId: null, viewToken: null })
        }
        onOpenProUpgrade={(reason) => setProModalState({ isOpen: true, reason })}
        currentDate={currentDate}
      />

      <ProUpgradeModal
        isOpen={proModalState.isOpen}
        reason={proModalState.reason}
        onClose={() => setProModalState({ isOpen: false, reason: null })}
        onOpenCreateSpace={() =>
          setOnboardingState({ isOpen: true, mode: 'create', spaceId: null, viewToken: null })
        }
      />

      <CopyStatusBar />
    </div>
  );
};

export default function App() {
  return (
    <CalendarProvider>
      <EventProvider>
        <ClipboardProvider>
          <CalHubApp />
        </ClipboardProvider>
      </EventProvider>
    </CalendarProvider>
  );
}
