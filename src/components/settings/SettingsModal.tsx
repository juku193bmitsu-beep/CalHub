import React, { useState, useEffect } from 'react';
import { useCalendar } from '../../contexts/CalendarContext';
import { useEvents } from '../../contexts/EventContext';
import { SpaceApiService, ApiError } from '../../services/spaceApi';
import {
  ArrowThickness,
  ArrowPattern,
  ArrowHeadStyle,
  EventDisplayStyle,
  VerticalFontSize,
  VerticalFontWeight,
  MonthlyFontSize,
  MonthlyFontWeight,
} from '../../types/settings';
import {
  X,
  Check,
  Calendar as CalendarIcon,
  Sliders,
  Users,
  LogOut,
  Sun,
  Moon,
  Trash2,
  RotateCcw,
  Palette,
  Type,
  Info,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Lock,
  Unlock,
  KeyRound,
  Plus,
  Crown,
} from 'lucide-react';
import { TEXT_COLOR_PRESETS, BG_COLOR_PRESETS } from '../../services/colorUtils';
import { TermsModal } from '../common/TermsModal';
import { QuickGuideModal } from '../common/QuickGuideModal';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'calendars' | 'space' | 'arrows';
  onOpenProUpgrade?: (reason?: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'calendars',
  onOpenProUpgrade,
}) => {
  const {
    calendars,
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
    activeSession,
    isPro,
    isReadOnly,
    leaveSpace,
    updateActiveSessionToken,
    createCalendar,
    toggleCalendarLock,
    theme,
    toggleTheme,
    updateCalendarColor,
  } = useCalendar();

  const {
    trashEvents,
    restoreEvent,
    clearAllEvents,
    resetToMockEvents,
    refreshEvents,
    eventStats,
    isSyncingEvents,
    pendingSyncCount,
    processPendingSyncQueue,
  } = useEvents();

  const [activeTab, setActiveTab] = useState<'calendars' | 'space' | 'arrows'>(initialTab);
  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const [termsInitialTab, setTermsInitialTab] = useState<'terms' | 'tokushoho'>('terms');
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [newCalName, setNewCalName] = useState('');
  const [newCalError, setNewCalError] = useState<string | null>(null);
  const [newPinInput, setNewPinInput] = useState('');
  const [pinRotateStatus, setPinRotateStatus] = useState<string | null>(null);
  const [dataActionNotice, setDataActionNotice] = useState<string | null>(null);
  const [editingCalId, setEditingCalId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setPinRotateStatus(null);
      setNewPinInput('');
    }
  }, [isOpen, initialTab]);

  // Escape key listener to close
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isAllSelected = calendars.every((c) => visibleCalendarIds.has(c.id));

  const canCustomizeColors = !activeSession || isPro;
  const reachedFreeCategoryLimit = Boolean(activeSession && !isPro && calendars.length >= 2);

  const handleAddCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (reachedFreeCategoryLimit) {
      onOpenProUpgrade?.(
        '無料プランはカテゴリー2つまでです。3つ目以降はプロプラン（780円・1回買い切り）で無制限に追加できます。'
      );
      return;
    }
    if (!newCalName.trim()) return;
    setNewCalError(null);
    try {
      await createCalendar(newCalName.trim());
      setNewCalName('');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PRO_REQUIRED') {
        onOpenProUpgrade?.(err.message);
      } else {
        setNewCalError(err instanceof ApiError ? err.message : 'カテゴリーの追加に失敗しました');
      }
    }
  };

  const handleRotatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || activeSession.role !== 'creator') return;
    if (newPinInput.trim().length < 4) {
      setPinRotateStatus('合言葉は4文字以上で入力してください');
      return;
    }
    try {
      const res = await SpaceApiService.rotatePin(
        activeSession.spaceId,
        activeSession.token,
        newPinInput.trim()
      );
      updateActiveSessionToken(res.token);
      setNewPinInput('');
      setPinRotateStatus('合言葉を変更し、他の全員の接続をリセットしました');
    } catch (err) {
      setPinRotateStatus(err instanceof ApiError ? err.message : '変更に失敗しました');
    }
  };

  const handleClearDemoData = () => {
    if (window.confirm('現在のすべての予定を消去し、白紙のカレンダーにしますか？（ご自身の予定だけを入力して本番利用したい場合に便利です）')) {
      clearAllEvents();
      setDataActionNotice('予定をすべて消去しました。新しい予定を入力してご利用ください。');
      setTimeout(() => setDataActionNotice(null), 3500);
    }
  };

  const handleResetDemoData = () => {
    if (window.confirm('初期サンプル予定（出張・レビュー定例・旅行など）を再読み込みしますか？')) {
      resetToMockEvents();
      setDataActionNotice('サンプル予定を復元しました。');
      setTimeout(() => setDataActionNotice(null), 3500);
    }
  };

  const thicknesses: { id: ArrowThickness; label: string }[] = [
    { id: 'thin', label: '細め (2px)' },
    { id: 'normal', label: '標準 (3px)' },
    { id: 'thick', label: '太め (4px)' },
  ];

  const patterns: { id: ArrowPattern; label: string }[] = [
    { id: 'solid', label: '実線 (ソリッド)' },
    { id: 'dashed', label: '破線 (ダッシュ)' },
  ];

  const heads: { id: ArrowHeadStyle; label: string }[] = [
    { id: 'standard', label: '三角矢印' },
    { id: 'circle', label: '丸ノード' },
    { id: 'minimal', label: 'ミニマル' },
    { id: 'none', label: 'なし (直線)' },
  ];

  const fontSizes: { id: VerticalFontSize; label: string; shortLabel: string }[] = [
    { id: 'xsmall', label: '極小', shortLabel: '極小' },
    { id: 'small', label: '小', shortLabel: '小' },
    { id: 'normal', label: '標準', shortLabel: '標準' },
    { id: 'medium', label: '中大', shortLabel: '中大' },
    { id: 'large', label: '大 (推奨)', shortLabel: '大' },
    { id: 'xlarge', label: '特大', shortLabel: '特大' },
    { id: 'huge', label: '極大', shortLabel: '極大' },
  ];

  const fontWeights: { id: VerticalFontWeight; label: string }[] = [
    { id: 'normal', label: '通常' },
    { id: 'bold', label: '太字 (推奨)' },
    { id: 'extrabold', label: '極太' },
  ];

  const allDayStyles: { id: EventDisplayStyle; label: string; desc: string }[] = [
    { id: 'filled', label: '濃い (推奨)', desc: '濃い背景に白文字' },
    { id: 'underbar', label: 'アンダーライン', desc: '黒文字に下線' },
    { id: 'none', label: '何もなし', desc: 'ドットと文字のみ' },
  ];

  const timedStyles: { id: EventDisplayStyle; label: string; desc: string }[] = [
    { id: 'underbar', label: 'アンダーライン (推奨)', desc: '黒文字に下線' },
    { id: 'filled', label: '濃い', desc: '濃い背景に白文字' },
    { id: 'none', label: '何もなし', desc: 'ドットと文字のみ' },
  ];

  const monthlyFontSizes: { id: MonthlyFontSize; label: string; desc: string }[] = [
    { id: 'small', label: '小', desc: 'コンパクト' },
    { id: 'normal', label: '標準', desc: '標準サイズ' },
    { id: 'large', label: '大 (推奨)', desc: '見やすく快適' },
    { id: 'xlarge', label: '特大', desc: '最大サイズ' },
  ];

  const monthlyFontWeights: { id: MonthlyFontWeight; label: string }[] = [
    { id: 'normal', label: '通常' },
    { id: 'bold', label: '太字 (推奨)' },
    { id: 'extrabold', label: '極太' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150 select-none">
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92dvh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                設定
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                表示カテゴリー・共有と安全・矢印デザイン・外観テーマ
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={toggleTheme}
              className="min-h-[44px] flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition active:scale-95 border border-slate-200/60 dark:border-slate-700 shadow-2xs whitespace-nowrap shrink-0"
              title="ライト / ダークモード切り替え"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span>ライト</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600" />
                  <span>ダーク</span>
                </>
              )}
            </button>

            <button
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
              aria-label="閉じる"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Segmented Control (3 Tabs) */}
        <div className="px-5 pt-3 shrink-0">
          <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shadow-inner">
            <button
              onClick={() => setActiveTab('calendars')}
              className={`flex-1 min-h-[44px] px-1 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1 whitespace-nowrap ${
                activeTab === 'calendars'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              <span>カテゴリー</span>
            </button>
            <button
              onClick={() => setActiveTab('space')}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1 ${
                activeTab === 'space'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>共有・安全</span>
            </button>
            <button
              onClick={() => setActiveTab('arrows')}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1 ${
                activeTab === 'arrows'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>デザイン・表示</span>
            </button>
          </div>
        </div>

        {/* Tab Content Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* TAB 1: CALENDARS CATEGORY VISIBILITY */}
          {activeTab === 'calendars' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-1">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  表示するカレンダー
                </span>
                <button
                  type="button"
                  onClick={() => setAllCalendarsVisible(!isAllSelected)}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {isAllSelected ? 'すべて解除' : 'すべて選択'}
                </button>
              </div>

              <div className="space-y-2">
                {calendars.map((cal) => {
                  const isChecked = visibleCalendarIds.has(cal.id);
                  const isEditingThis = editingCalId === cal.id;

                  return (
                    <div
                      key={cal.id}
                      className={`rounded-2xl border transition-all overflow-hidden ${
                        isChecked
                          ? 'border-blue-400/80 bg-white dark:bg-slate-900 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 opacity-70'
                      }`}
                    >
                      {/* Main Category Row */}
                      <div className="flex items-center justify-between p-3 gap-2">
                        <div
                          onClick={() => toggleCalendarVisibility(cal.id)}
                          className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 shadow-xs ring-1 ring-black/10"
                            style={{ backgroundColor: cal.backgroundColor }}
                          />
                          <span
                            className={`text-sm font-semibold truncate ${
                              isChecked
                                ? 'text-slate-800 dark:text-slate-100'
                                : 'text-slate-400 line-through'
                            }`}
                          >
                            {cal.summary}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {activeSession?.role === 'creator' ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleCalendarLock(cal.id);
                              }}
                              className={`px-2 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1 transition ${
                                cal.isLocked
                                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                              }`}
                              title={cal.isLocked ? '閲覧のみ（ロック解除）' : '全員編集可（閲覧専用にロック）'}
                            >
                              {cal.isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                              <span className="text-[11px] hidden sm:inline">
                                {cal.isLocked ? '閲覧のみ' : '編集可'}
                              </span>
                            </button>
                          ) : (
                            cal.isLocked && (
                              <span className="px-2 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-semibold flex items-center gap-1">
                                <Lock className="w-3 h-3" />
                                <span>閲覧のみ</span>
                              </span>
                            )
                          )}
                          {/* Color Customization Toggle */}
                          {!isReadOnly && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!canCustomizeColors) {
                                onOpenProUpgrade?.(
                                  'カテゴリーや予定の色カスタマイズはプロプラン（780円・1回買い切り）の機能です。'
                                );
                                return;
                              }
                              setEditingCalId(isEditingThis ? null : cal.id);
                            }}
                            className={`px-2 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1 transition active:scale-95 ${
                              isEditingThis
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200'
                            }`}
                            title={
                              canCustomizeColors
                                ? 'カテゴリー色と文字色を変更'
                                : 'プロプラン（780円買い切り）で色変更を解放'
                            }
                          >
                            {canCustomizeColors ? (
                              <Palette className="w-3.5 h-3.5" />
                            ) : (
                              <Crown className="w-3.5 h-3.5 text-amber-500" />
                            )}
                            <span className="text-[11px] hidden sm:inline">色変更</span>
                            {canCustomizeColors &&
                              (isEditingThis ? (
                                <ChevronUp className="w-3 h-3 ml-0.5" />
                              ) : (
                                <ChevronDown className="w-3 h-3 ml-0.5" />
                              ))}
                          </button>
                          )}

                          {/* Custom Checkbox Toggle */}
                          <div
                            onClick={() => toggleCalendarVisibility(cal.id)}
                            className={`w-5 h-5 rounded-md flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                              isChecked
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                            }`}
                          >
                            {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                        </div>
                      </div>

                      {/* Expandable Color Palette for this category */}
                      {isEditingThis && (
                        <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200/80 dark:border-slate-700/80 space-y-3 animate-in fade-in">
                          {/* 1. Category Default Text Color */}
                          <div>
                            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1.5 flex items-center gap-1">
                              <Type className="w-3 h-3 text-slate-500" />
                              このカテゴリーの文字色
                            </label>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {TEXT_COLOR_PRESETS.map((p) => {
                                const isFgSel = (cal.customTextColor || 'auto') === p.value;
                                if (p.value === 'auto') {
                                  return (
                                    <button
                                      key="auto"
                                      type="button"
                                      onClick={() =>
                                        updateCalendarColor(cal.id, { customTextColor: 'auto' })
                                      }
                                      className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border ${
                                        isFgSel
                                          ? 'bg-blue-600 text-white border-blue-600 ring-1 ring-blue-400'
                                          : 'bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                                      }`}
                                    >
                                      自動
                                    </button>
                                  );
                                }
                                return (
                                  <button
                                    key={p.value}
                                    type="button"
                                    onClick={() =>
                                      updateCalendarColor(cal.id, { customTextColor: p.value })
                                    }
                                    title={p.label}
                                    className={`w-5 h-5 rounded-full border transition active:scale-95 ${
                                      isFgSel
                                        ? 'ring-2 ring-blue-500 scale-110'
                                        : 'border-slate-300 dark:border-slate-600 hover:scale-105'
                                    }`}
                                    style={{ backgroundColor: p.bgHex }}
                                  />
                                );
                              })}

                              {/* Custom HTML Color Picker for Text */}
                              <label
                                title="カスタム文字色"
                                className="relative w-5 h-5 rounded-full border border-dashed border-slate-400 dark:border-slate-500 flex items-center justify-center cursor-pointer text-[9px] font-bold text-slate-500 hover:text-blue-500"
                              >
                                +
                                <input
                                  type="color"
                                  value={
                                    cal.customTextColor && cal.customTextColor !== 'auto'
                                      ? cal.customTextColor
                                      : '#000000'
                                  }
                                  onChange={(e) =>
                                    updateCalendarColor(cal.id, { customTextColor: e.target.value })
                                  }
                                  className="opacity-0 absolute inset-0 cursor-pointer w-full h-full"
                                />
                              </label>
                            </div>
                          </div>

                          {/* 2. Category Background Color */}
                          <div>
                            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1.5 flex items-center gap-1">
                              <Palette className="w-3 h-3 text-slate-500" />
                              カテゴリーの背景色
                            </label>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {BG_COLOR_PRESETS.map((p) => {
                                const isBgSel = cal.backgroundColor === p.value;
                                return (
                                  <button
                                    key={p.value}
                                    type="button"
                                    onClick={() =>
                                      updateCalendarColor(cal.id, { backgroundColor: p.value })
                                    }
                                    title={p.label}
                                    className={`w-5 h-5 rounded-full border transition active:scale-95 ${
                                      isBgSel
                                        ? 'ring-2 ring-blue-500 scale-110'
                                        : 'border-slate-300 dark:border-slate-600 hover:scale-105'
                                    }`}
                                    style={{ backgroundColor: p.bgHex }}
                                  />
                                );
                              })}

                              {/* Custom HTML Color Picker for Background */}
                              <label
                                title="カスタム背景色"
                                className="relative w-5 h-5 rounded-full border border-dashed border-slate-400 dark:border-slate-500 flex items-center justify-center cursor-pointer text-[9px] font-bold text-slate-500 hover:text-blue-500"
                              >
                                +
                                <input
                                  type="color"
                                  value={cal.backgroundColor || '#039be5'}
                                  onChange={(e) =>
                                    updateCalendarColor(cal.id, { backgroundColor: e.target.value })
                                  }
                                  className="opacity-0 absolute inset-0 cursor-pointer w-full h-full"
                                />
                              </label>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {activeSession && !isReadOnly && (
                reachedFreeCategoryLimit ? (
                  <div className="p-3.5 rounded-2xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 space-y-2 mt-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-blue-900 dark:text-blue-200">
                      <Crown className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>カテゴリーを3つ以上に増やしますか？</span>
                    </div>
                    <p className="text-[11px] text-blue-800/90 dark:text-blue-300/90 leading-relaxed">
                      無料プランは2つまで（並列比較も体験可）です。プロプラン（780円・1回買い切り）なら、家族やメンバーの枠を無制限に増やせます（招待メンバーはずっと無料）。
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenProUpgrade?.(
                          '家族やメンバーの枠を何人でも増やせます（780円・1回買い切り・メンバーは全員無料）。'
                        )
                      }
                      className="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-98"
                    >
                      <Crown className="w-3.5 h-3.5" />
                      <span>プロプラン（780円買い切り）を見る</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5 pt-2">
                    <form onSubmit={handleAddCalendar} className="flex gap-2">
                      <input
                        type="text"
                        maxLength={40}
                        placeholder="新しいカテゴリー名（例：シフト、公式行事）"
                        value={newCalName}
                        onChange={(e) => setNewCalName(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                      />
                      <button
                        type="submit"
                        className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>追加</span>
                      </button>
                    </form>
                    {newCalError && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">{newCalError}</p>
                    )}
                  </div>
                )
              )}

              <p className="text-[11px] text-slate-400 dark:text-slate-500 pt-1 leading-relaxed">
                ※ チェックを外したカレンダーの予定は非表示になります。作成者は鍵アイコンで「閲覧のみ」にロックできます。
              </p>
            </div>
          )}

          {/* TAB 2: SPACE SHARING, TRASH & SECURITY */}
          {activeTab === 'space' && (
            <div className="space-y-4">
              {/* Space Status Card */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          activeSession ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                        }`}
                      />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {activeSession
                          ? `${activeSession.spaceName}（${
                              activeSession.role === 'creator'
                                ? '作成者'
                                : activeSession.role === 'viewer'
                                ? '見るだけ'
                                : 'メンバー'
                            }）`
                          : 'デモモード（ローカル保存中）'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {activeSession
                        ? `表示名: ${activeSession.displayName} ／ リアルタイム同期対応`
                        : '下のバーから共有カレンダーを作成または参加できます'}
                    </p>
                  </div>

                  {activeSession && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm('この共有カレンダーから退出しますか？（招待URLと合言葉でいつでも再参加できます）')) {
                          leaveSpace(activeSession.spaceId);
                          onClose();
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-xl border border-rose-300 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold flex items-center gap-1 transition shrink-0"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>退出</span>
                    </button>
                  )}
                </div>

                {/* Plan status & upgrade CTA */}
                {activeSession && (
                  <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                      <Crown
                        className={`w-3.5 h-3.5 ${
                          isPro ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'
                        }`}
                      />
                      <span className="font-semibold">
                        {isPro ? 'プロプラン（買い切り有効）' : 'フリープラン（0円・ずっと無料）'}
                      </span>
                    </div>
                    {!isPro && (
                      <button
                        type="button"
                        onClick={() => onOpenProUpgrade?.()}
                        className="px-2.5 py-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0"
                      >
                        プロ版（780円）を見る
                      </button>
                    )}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between">
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="font-semibold">端末内キャッシュ: </span>
                    <span className="font-bold text-blue-600 dark:text-blue-400">
                      {eventStats.total.toLocaleString()} 件
                    </span>
                  </div>
                  {activeSession && (
                    <button
                      type="button"
                      disabled={isSyncingEvents}
                      onClick={() => refreshEvents()}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition shrink-0"
                    >
                      <RotateCcw className={`w-3.5 h-3.5 ${isSyncingEvents ? 'animate-spin' : ''}`} />
                      <span>{isSyncingEvents ? '同期中...' : '最新に同期'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Outbox Pending Changes Card */}
              {pendingSyncCount > 0 && (
                <div className="p-3.5 rounded-2xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/80 dark:bg-amber-950/30 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200">
                  <div className="flex items-center gap-2">
                    <CloudUpload className="w-4 h-4 text-amber-600 shrink-0 animate-pulse" />
                    <div>
                      <span className="font-bold">未送信の予定: {pendingSyncCount} 件</span>
                      <p className="text-[10px] text-amber-700/80 dark:text-amber-400/80">
                        オンライン復帰時に自動送信されます
                      </p>
                    </div>
                  </div>
                  {activeSession && (
                    <button
                      type="button"
                      onClick={() => processPendingSyncQueue()}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shrink-0"
                    >
                      今すぐ送信
                    </button>
                  )}
                </div>
              )}

              {/* Trash & One-tap Restore */}
              {!isReadOnly && (
              <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>ごみ箱（削除した予定の復元）</span>
                  </span>
                  <span className="text-[11px] text-slate-400">{trashEvents.length} 件</span>
                </div>
                {trashEvents.length === 0 ? (
                  <p className="text-[11px] text-slate-400">現在ごみ箱に予定はありません</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {trashEvents.slice(0, 10).map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                            {ev.summary}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {ev.start.date || ev.start.dateTime?.slice(0, 10)}
                            {ev.updatedByName ? ` ・ 操作: ${ev.updatedByName}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => restoreEvent(ev.id)}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold shrink-0"
                        >
                          元に戻す
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              )}

              {/* Creator-only: PIN Rotation */}
              {activeSession?.role === 'creator' && (
                <form
                  onSubmit={handleRotatePin}
                  className="p-3.5 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 space-y-2"
                >
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                    <span>合言葉を変更して全員をログアウトさせる</span>
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    メンバーの入れ替わりやURL漏洩時に、新しい合言葉へ切り替えて既存セッションを無効化できます。
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      minLength={4}
                      maxLength={32}
                      placeholder="新しい合言葉（4文字以上）"
                      value={newPinInput}
                      onChange={(e) => setNewPinInput(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    />
                    <button
                      type="submit"
                      className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0"
                    >
                      変更する
                    </button>
                  </div>
                  {pinRotateStatus && (
                    <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                      {pinRotateStatus}
                    </p>
                  )}
                </form>
              )}

              {/* Local Storage & Reset Options (when in Demo mode) */}
              {!activeSession && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                    デモデータの管理
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleClearDemoData}
                      className="flex-1 py-2 px-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-rose-100 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>デモデータを空にする</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetDemoData}
                      className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-100 transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>サンプル復元</span>
                    </button>
                  </div>
                  {dataActionNotice && (
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      {dataActionNotice}
                    </p>
                  )}
                </div>
              )}

              <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 space-y-2">
                <div className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  <Info className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                  <span>
                    プライバシーポリシー：CalHubは外部アカウントや個人連絡先を収集しません。共有カレンダー内の予定と表示名のみ同期用に保存されます。デモ（未参加）時の予定は端末のブラウザ内に保存されるため、履歴消去等で失われる場合があります。
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(true)}
                  className="w-full min-h-[38px] py-2 px-3 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-900/40 text-xs font-bold text-blue-700 dark:text-blue-300 transition"
                >
                  30秒でわかる使い方ガイド（便利ワザ）を見る
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTermsInitialTab('terms');
                      setIsTermsOpen(true);
                    }}
                    className="min-h-[38px] py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-blue-600 dark:text-blue-400 transition"
                  >
                    利用規約・プライバシー
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTermsInitialTab('tokushoho');
                      setIsTermsOpen(true);
                    }}
                    className="min-h-[38px] py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
                  >
                    特定商取引法表記
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: ARROW & VIEW STYLES */}
          {activeTab === 'arrows' && (
            <div className="space-y-4">
              {/* All-Day Events Style: 濃い | アンダーライン | 何もなし */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                    終日・連日予定の表示スタイル
                  </label>
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">
                    基本: 濃い（白文字）
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {allDayStyles.map((style) => (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => setAllDayEventStyle(style.id)}
                      className={`p-2.5 rounded-2xl border text-left transition flex flex-col gap-1.5 cursor-pointer ${
                        allDayEventStyle === style.id
                          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 font-bold shadow-2xs ring-1 ring-blue-400/50'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="text-xs font-bold">{style.label}</span>
                      {style.id === 'filled' ? (
                        <div className="px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[10px] truncate font-medium shadow-2xs">
                          終日出張
                        </div>
                      ) : style.id === 'underbar' ? (
                        <div className="px-1 py-0.5 border-b-[2.5px] border-blue-500 text-[10px] text-slate-800 dark:text-slate-100 truncate font-medium">
                          終日出張
                        </div>
                      ) : (
                        <div className="px-1 py-0.5 flex items-center gap-1 text-[10px] text-slate-800 dark:text-slate-100 truncate font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
                          <span>終日出張</span>
                        </div>
                      )}
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                        {style.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Timed Events Style: アンダーライン | 濃い | 何もなし */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                    時間指定予定の表示スタイル
                  </label>
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">
                    基本: アンダーライン
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {timedStyles.map((style) => (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => setTimedEventStyle(style.id)}
                      className={`p-2.5 rounded-2xl border text-left transition flex flex-col gap-1.5 cursor-pointer ${
                        timedEventStyle === style.id
                          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 font-bold shadow-2xs ring-1 ring-blue-400/50'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="text-xs font-bold">{style.label}</span>
                      {style.id === 'underbar' ? (
                        <div className="px-1 py-0.5 border-b-[2.5px] border-blue-500 text-[10px] text-slate-800 dark:text-slate-100 truncate font-medium">
                          10:00 会議
                        </div>
                      ) : style.id === 'filled' ? (
                        <div className="px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[10px] truncate font-medium shadow-2xs">
                          10:00 会議
                        </div>
                      ) : (
                        <div className="px-1 py-0.5 flex items-center gap-1 text-[10px] text-slate-800 dark:text-slate-100 truncate font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                          <span>10:00 会議</span>
                        </div>
                      )}
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                        {style.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Vertical Typography: Font Size & Weight Customization */}
              <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    縦型カレンダーの文字設定（日にち・曜日・予定）
                  </span>
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold bg-blue-100/70 dark:bg-blue-900/50 px-2 py-0.5 rounded-full">
                    行の高さは維持
                  </span>
                </div>

                {/* Typography Live Preview */}
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 flex items-end gap-2">
                  <div className="flex items-baseline gap-1 shrink-0 pb-[1px]">
                    <span
                      className={`tabular-nums leading-none font-black text-blue-600 dark:text-blue-400 ${
                        verticalFontSize === 'huge'
                          ? 'text-[16px]'
                          : verticalFontSize === 'xlarge'
                          ? 'text-[15px]'
                          : verticalFontSize === 'large'
                          ? 'text-[14px]'
                          : verticalFontSize === 'medium'
                          ? 'text-[13px]'
                          : verticalFontSize === 'normal'
                          ? 'text-xs'
                          : verticalFontSize === 'small'
                          ? 'text-[11px]'
                          : 'text-[10px]'
                      }`}
                    >
                      19
                    </span>
                    <span
                      className={`leading-none ${
                        verticalFontSize === 'huge'
                          ? 'text-[14px]'
                          : verticalFontSize === 'xlarge'
                          ? 'text-[13px]'
                          : verticalFontSize === 'large'
                          ? 'text-xs'
                          : verticalFontSize === 'medium'
                          ? 'text-[11.5px]'
                          : verticalFontSize === 'normal'
                          ? 'text-[11px]'
                          : verticalFontSize === 'small'
                          ? 'text-[10px]'
                          : 'text-[9px]'
                      } ${
                        verticalFontWeight === 'extrabold'
                          ? 'font-black'
                          : verticalFontWeight === 'bold'
                          ? 'font-bold'
                          : 'font-medium'
                      } text-slate-700 dark:text-slate-300`}
                    >
                      木
                    </span>
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    {/* 終日予定プレビュー */}
                    <div
                      style={
                        allDayEventStyle === 'underbar'
                          ? { borderBottom: '2.5px solid #3b82f6', backgroundColor: 'transparent' }
                          : allDayEventStyle === 'none'
                          ? { backgroundColor: 'transparent' }
                          : { backgroundColor: '#3b82f6' }
                      }
                      className={`h-[20px] px-2 flex items-center gap-1 overflow-hidden ${
                        allDayEventStyle === 'underbar'
                          ? 'border-b-[2.5px] border-blue-500 text-slate-800 dark:text-slate-100 rounded-none'
                          : allDayEventStyle === 'none'
                          ? 'text-slate-800 dark:text-slate-100'
                          : 'rounded-md text-white shadow-2xs'
                      }`}
                    >
                      {allDayEventStyle === 'none' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0 shadow-2xs" />
                      )}
                      <span className={`truncate leading-none ${verticalFontSize === 'huge' ? 'text-xs' : 'text-[11px]'} ${verticalFontWeight === 'extrabold' ? 'font-black' : verticalFontWeight === 'bold' ? 'font-bold' : 'font-medium'} ${allDayEventStyle === 'filled' ? 'text-white' : 'text-slate-800 dark:text-slate-100'}`}>
                        終日出張
                      </span>
                    </div>

                    {/* 時間指定予定プレビュー */}
                    <div
                      style={
                        timedEventStyle === 'underbar'
                          ? { borderBottom: '2.5px solid #3b82f6', backgroundColor: 'transparent' }
                          : timedEventStyle === 'none'
                          ? { backgroundColor: 'transparent' }
                          : { backgroundColor: '#3b82f6' }
                      }
                      className={`h-[20px] px-2 flex items-center gap-1 overflow-hidden ${
                        timedEventStyle === 'underbar'
                          ? 'border-b-[2.5px] border-blue-500 text-slate-800 dark:text-slate-100 rounded-none'
                          : timedEventStyle === 'none'
                          ? 'text-slate-800 dark:text-slate-100'
                          : 'rounded-md text-white shadow-2xs'
                      }`}
                    >
                      {timedEventStyle === 'none' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0 shadow-2xs" />
                      )}
                      <span className={`text-[10px] tabular-nums font-normal shrink-0 ${timedEventStyle === 'filled' ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'}`}>
                        10:00
                      </span>
                      <span className={`truncate leading-none ${verticalFontSize === 'huge' ? 'text-xs' : 'text-[11px]'} ${verticalFontWeight === 'extrabold' ? 'font-black' : verticalFontWeight === 'bold' ? 'font-bold' : 'font-medium'} ${timedEventStyle === 'filled' ? 'text-white' : 'text-slate-800 dark:text-slate-100'}`}>
                        企画会議
                      </span>
                    </div>
                  </div>
                </div>

                {/* Font Size Selector (7-step Granular Selection) */}
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                    <span>文字の大きさ（全7段階）</span>
                    <span className="text-blue-600 dark:text-blue-400 font-bold">
                      {fontSizes.find((f) => f.id === verticalFontSize)?.label || '大'} (
                      {Math.max(1, fontSizes.findIndex((f) => f.id === verticalFontSize) + 1)}/7)
                    </span>
                  </div>

                  {/* Stepper & Slider */}
                  <div className="flex items-center gap-2 mb-2">
                    <button
                      type="button"
                      disabled={fontSizes.findIndex((f) => f.id === verticalFontSize) <= 0}
                      onClick={() => {
                        const idx = Math.max(0, fontSizes.findIndex((f) => f.id === verticalFontSize) - 1);
                        setVerticalFontSize(fontSizes[idx].id);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600 disabled:opacity-30 text-xs font-bold transition active:scale-95 cursor-pointer"
                      title="小さくする"
                    >
                      －
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={fontSizes.length - 1}
                      step={1}
                      value={Math.max(0, fontSizes.findIndex((f) => f.id === verticalFontSize))}
                      onChange={(e) => setVerticalFontSize(fontSizes[Number(e.target.value)].id)}
                      className="flex-1 accent-blue-600 cursor-pointer h-2 bg-slate-200 dark:bg-slate-700 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={fontSizes.findIndex((f) => f.id === verticalFontSize) >= fontSizes.length - 1}
                      onClick={() => {
                        const idx = Math.min(
                          fontSizes.length - 1,
                          Math.max(0, fontSizes.findIndex((f) => f.id === verticalFontSize) + 1)
                        );
                        setVerticalFontSize(fontSizes[idx].id);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600 disabled:opacity-30 text-xs font-bold transition active:scale-95 cursor-pointer"
                      title="大きくする"
                    >
                      ＋
                    </button>
                  </div>

                  {/* 7-Step Segmented Pills */}
                  <div className="grid grid-cols-7 gap-1 bg-slate-200/60 dark:bg-slate-700/60 p-1 rounded-xl">
                    {fontSizes.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setVerticalFontSize(item.id)}
                        className={`py-1 rounded-md text-[10px] font-semibold transition active:scale-95 text-center ${
                          verticalFontSize === item.id
                            ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                        title={item.label}
                      >
                        {item.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Font Weight Selector */}
                <div>
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                    文字の太さ
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 bg-slate-200/60 dark:bg-slate-700/60 p-1 rounded-xl">
                    {fontWeights.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setVerticalFontWeight(item.id)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition active:scale-95 ${
                          verticalFontWeight === item.id
                            ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Monthly Typography: Font Size & Weight Customization */}
              <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    月間カレンダーの文字設定（日付・曜日・予定）
                  </span>
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold bg-blue-100/70 dark:bg-blue-900/50 px-2 py-0.5 rounded-full">
                    月表示に即時反映
                  </span>
                </div>

                {/* Monthly Preview */}
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 flex items-center gap-3">
                  <div className="flex flex-col items-center justify-center shrink-0 w-12 border-r border-slate-200 dark:border-slate-700 pr-2">
                    <span
                      className={`text-slate-500 dark:text-slate-400 leading-none mb-1 ${
                        monthlyFontSize === 'xlarge'
                          ? 'text-xs'
                          : monthlyFontSize === 'large'
                          ? 'text-[11px]'
                          : monthlyFontSize === 'normal'
                          ? 'text-[10px]'
                          : 'text-[9px]'
                      } ${
                        monthlyFontWeight === 'extrabold'
                          ? 'font-black'
                          : monthlyFontWeight === 'bold'
                          ? 'font-bold'
                          : 'font-normal'
                      }`}
                    >
                      金
                    </span>
                    <span
                      className={`tabular-nums leading-none text-blue-600 dark:text-blue-400 ${
                        monthlyFontSize === 'xlarge'
                          ? 'text-lg font-black'
                          : monthlyFontSize === 'large'
                          ? 'text-base font-bold'
                          : monthlyFontSize === 'normal'
                          ? 'text-sm font-bold'
                          : 'text-xs font-semibold'
                      } ${
                        monthlyFontWeight === 'extrabold'
                          ? 'font-black'
                          : monthlyFontWeight === 'bold'
                          ? 'font-bold'
                          : 'font-normal'
                      }`}
                    >
                      21
                    </span>
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div
                      className={`px-2 py-0.5 rounded bg-blue-600 text-white truncate shadow-2xs ${
                        monthlyFontSize === 'xlarge'
                          ? 'text-xs'
                          : monthlyFontSize === 'large'
                          ? 'text-[11.5px]'
                          : monthlyFontSize === 'normal'
                          ? 'text-[10.5px]'
                          : 'text-[9.5px]'
                      } ${
                        monthlyFontWeight === 'extrabold'
                          ? 'font-black'
                          : monthlyFontWeight === 'bold'
                          ? 'font-bold'
                          : 'font-medium'
                      }`}
                    >
                      終日出張
                    </div>
                    <div
                      className={`px-2 py-0.5 rounded border border-blue-400/60 bg-blue-50 dark:bg-blue-950/60 text-slate-800 dark:text-slate-100 truncate ${
                        monthlyFontSize === 'xlarge'
                          ? 'text-xs'
                          : monthlyFontSize === 'large'
                          ? 'text-[11.5px]'
                          : monthlyFontSize === 'normal'
                          ? 'text-[10.5px]'
                          : 'text-[9.5px]'
                      } ${
                        monthlyFontWeight === 'extrabold'
                          ? 'font-black'
                          : monthlyFontWeight === 'bold'
                          ? 'font-bold'
                          : 'font-medium'
                      }`}
                    >
                      14:00 定例ミーティング
                    </div>
                  </div>
                </div>

                {/* Monthly Font Size Selector */}
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                    <span>文字の大きさ</span>
                    <span className="text-blue-600 dark:text-blue-400 font-bold">
                      {monthlyFontSizes.find((f) => f.id === monthlyFontSize)?.label || '大'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 bg-slate-200/60 dark:bg-slate-700/60 p-1 rounded-xl">
                    {monthlyFontSizes.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setMonthlyFontSize(item.id)}
                        className={`py-1.5 px-1 rounded-lg text-xs font-semibold transition active:scale-95 text-center ${
                          monthlyFontSize === item.id
                            ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                        title={item.desc}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Monthly Font Weight Selector */}
                <div>
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                    文字の太さ
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 bg-slate-200/60 dark:bg-slate-700/60 p-1 rounded-xl">
                    {monthlyFontWeights.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setMonthlyFontWeight(item.id)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition active:scale-95 ${
                          monthlyFontWeight === item.id
                            ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Live Preview Box */}
              <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl flex items-center justify-center relative border border-slate-200 dark:border-slate-700">
                <div className="text-center absolute top-2 left-3 text-[10px] text-slate-400 font-semibold">
                  リアルタイムプレビュー
                </div>

                <svg className="w-48 h-16">
                  <defs>
                    <marker
                      id="settings-preview-arrowhead"
                      markerWidth="3.8"
                      markerHeight="3.8"
                      viewBox="0 0 12 12"
                      refX="10.5"
                      refY="6"
                      orient="auto"
                      markerUnits="strokeWidth"
                    >
                      {arrowSettings.headStyle === 'circle' ? (
                        <circle cx="6" cy="6" r="4.5" fill="#3b82f6" />
                      ) : arrowSettings.headStyle === 'minimal' ? (
                        <path d="M 2 1.5 L 10.5 6 L 2 10.5 L 4.5 6 Z" fill="#3b82f6" />
                      ) : arrowSettings.headStyle === 'none' ? null : (
                        <path d="M 1.5 1 L 11 6 L 1.5 11 L 4 6 Z" fill="#3b82f6" />
                      )}
                    </marker>
                  </defs>

                  <line
                    x1="20"
                    y1="32"
                    x2="160"
                    y2="32"
                    stroke="#3b82f6"
                    strokeWidth={
                      arrowSettings.thickness === 'thin' ? 2 : arrowSettings.thickness === 'thick' ? 4 : 2.8
                    }
                    strokeDasharray={
                      arrowSettings.pattern === 'dashed'
                        ? `${(arrowSettings.thickness === 'thin' ? 2 : arrowSettings.thickness === 'thick' ? 4 : 2.8) * 2} ${(arrowSettings.thickness === 'thin' ? 2 : arrowSettings.thickness === 'thick' ? 4 : 2.8) * 1.5}`
                        : undefined
                    }
                    strokeLinecap="round"
                    markerEnd="url(#settings-preview-arrowhead)"
                  />
                </svg>
              </div>

              {/* Thickness Options */}
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5 block">
                  線の太さ
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {thicknesses.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => updateArrowSettings({ thickness: t.id })}
                      className={`py-2 px-2 text-xs rounded-xl font-medium border text-center transition ${
                        arrowSettings.thickness === t.id
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 font-bold'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Pattern Options */}
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5 block">
                  パターンスタイル
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {patterns.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => updateArrowSettings({ pattern: p.id })}
                      className={`py-2 px-1 text-xs rounded-xl font-medium border text-center transition ${
                        arrowSettings.pattern === p.id
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 font-bold'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Arrowhead Options */}
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5 block">
                  先端の形状
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {heads.map((h) => (
                    <button
                      key={h.id}
                      onClick={() => updateArrowSettings({ headStyle: h.id })}
                      className={`py-2 px-2 text-xs rounded-xl font-medium border text-center transition ${
                        arrowSettings.headStyle === h.id
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 font-bold'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Button */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1">
            <span>CalHub</span>
            <span>v{__APP_VERSION__}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition shadow-sm active:scale-98"
          >
            完了
          </button>
        </div>
      </div>

      <TermsModal
        isOpen={isTermsOpen}
        onClose={() => setIsTermsOpen(false)}
        initialTab={termsInitialTab}
      />
      <QuickGuideModal isOpen={isGuideOpen} onClose={() => setIsGuideOpen(false)} />
    </div>
  );
};
