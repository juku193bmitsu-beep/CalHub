import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Copy,
  Check,
  Download,
  Share2,
  PlusCircle,
  ShieldCheck,
  Eye,
  Edit3,
  Crown,
  RefreshCw,
  Image as ImageIcon,
} from 'lucide-react';
import { useCalendar } from '../../contexts/CalendarContext';
import { useEvents } from '../../contexts/EventContext';
import { trackMetric } from '../../services/analytics';
import { exportMonthlyCalendarImage } from '../../services/calendarImageExport';

interface InviteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenCreateNew: () => void;
  onOpenProUpgrade: (reason?: string) => void;
  currentDate: Date;
}

export const InviteModal: React.FC<InviteModalProps> = ({
  isOpen,
  onClose,
  onOpenCreateNew,
  onOpenProUpgrade,
  currentDate,
}) => {
  const { activeSession, isPro, isReadOnly, calendars, visibleCalendarIds, ensureViewOnlyToken } =
    useCalendar();
  const { filteredEvents } = useEvents();

  const [shareTab, setShareTab] = useState<'edit' | 'view'>('edit');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [isGeneratingToken, setIsGeneratingToken] = useState(false);
  const [imageSavedNotice, setImageSavedNotice] = useState(false);

  const isCreator = activeSession?.role === 'creator';
  const viewOnlyToken = activeSession?.viewOnlyToken || null;

  const editInviteUrl =
    typeof window !== 'undefined' && activeSession
      ? `${window.location.origin}/join/${activeSession.spaceId}`
      : '';

  const viewInviteUrl =
    typeof window !== 'undefined' && activeSession && viewOnlyToken
      ? `${window.location.origin}/view/${activeSession.spaceId}/${viewOnlyToken}`
      : '';

  const activeUrl = shareTab === 'edit' ? editInviteUrl : viewInviteUrl;

  useEffect(() => {
    if (!isOpen) return;
    setShareTab('edit');
    setImageSavedNotice(false);
  }, [isOpen]);

  // Auto-generate view-only token when creator opens 'view' tab on a Pro calendar
  useEffect(() => {
    if (!isOpen || shareTab !== 'view' || !isPro || !isCreator || viewOnlyToken) return;
    setIsGeneratingToken(true);
    ensureViewOnlyToken(false)
      .catch((err) => console.error('Failed to ensure view token:', err))
      .finally(() => setIsGeneratingToken(false));
  }, [isOpen, shareTab, isPro, isCreator, viewOnlyToken, ensureViewOnlyToken]);

  useEffect(() => {
    if (!isOpen || !activeUrl) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(activeUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error('QR generation failed:', err));
  }, [isOpen, activeUrl]);

  if (!isOpen || !activeSession) return null;

  const handleCopyUrl = async () => {
    if (!activeUrl) return;
    try {
      await navigator.clipboard.writeText(activeUrl);
      setCopiedUrl(true);
      trackMetric('invite_url_copy', activeSession.spaceId);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {}
  };

  const handleCopyTemplate = async () => {
    if (!activeUrl) return;
    const text =
      shareTab === 'edit'
        ? `共有カレンダー「${activeSession.spaceName}」に招待します！\n以下のリンクを開いて、合言葉とあなたの名前を入れるだけで予定を見たり追加したりできます（会員登録不要）。\n${editInviteUrl}\n\n※合言葉は別途お伝えします（CalHub：予定を共有するのに、登録はいらない。）`
        : `共有カレンダー「${activeSession.spaceName}」の予定表（見るだけ専用）です！\n以下のリンクを開くだけで最新の予定を確認できます（会員登録・編集操作不要）。\n${viewInviteUrl}\n\n（CalHub：予定を共有するのに、登録はいらない。）`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg(true);
      trackMetric('invite_template_copy', activeSession.spaceId);
      setTimeout(() => setCopiedMsg(false), 2000);
    } catch {}
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `calhub-${shareTab === 'view' ? 'view' : 'invite'}-${activeSession.spaceId}.png`;
    link.click();
    trackMetric('invite_qr_download', activeSession.spaceId);
  };

  const handleRotateViewToken = async () => {
    if (!isCreator || !isPro) return;
    if (
      !window.confirm(
        '閲覧専用URLを新しく再発行しますか？（以前の閲覧専用URLは使えなくなります）'
      )
    ) {
      return;
    }
    setIsGeneratingToken(true);
    try {
      await ensureViewOnlyToken(true);
    } finally {
      setIsGeneratingToken(false);
    }
  };

  const handleExportImage = () => {
    if (!isPro) {
      onClose();
      onOpenProUpgrade(
        'カレンダー1枚画像書き出しはプロプラン（780円・1回買い切り）の機能です。LINEグループにそのまま貼れる画像を保存できます。'
      );
      return;
    }
    const visibleCals = calendars.filter((c) => visibleCalendarIds.has(c.id));
    exportMonthlyCalendarImage({
      year: currentDate.getFullYear(),
      month: currentDate.getMonth() + 1,
      spaceName: activeSession.spaceName,
      calendars: visibleCals.length > 0 ? visibleCals : calendars,
      events: filteredEvents,
    });
    setImageSavedNotice(true);
    setTimeout(() => setImageSavedNotice(false), 2500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
              共有・招待・画像保存
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeSession.spaceName}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Share mode switcher (Clear distinction to prevent mis-sharing) */}
        {!isReadOnly && (
          <div className="px-5 pt-3 shrink-0">
            <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
              <button
                type="button"
                onClick={() => setShareTab('edit')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition flex items-center justify-center gap-1 ${
                  shareTab === 'edit'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>みんなも書き込めるURL</span>
              </button>
              <button
                type="button"
                onClick={() => setShareTab('view')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition flex items-center justify-center gap-1 ${
                  shareTab === 'view'
                    ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>見るだけのURL</span>
                {!isPro && <Crown className="w-3 h-3 text-amber-500" />}
              </button>
            </div>
          </div>
        )}

        <div className="p-5 space-y-4 overflow-y-auto">
          {shareTab === 'view' && !isPro ? (
            /* Locked Read-only URL Upsell */
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-center space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <Eye className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  見るだけのURL（閲覧専用）
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  メンバーによる誤編集・誤削除を防ぎ、安心して予定表を配れるプロプラン（780円・1回買い切り）の機能です。
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenProUpgrade(
                    '閲覧専用URLの発行はプロプラン（780円・1回買い切り）で解放されます。'
                  );
                }}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Crown className="w-4 h-4" />
                <span>プロプラン（780円買い切り）を見る</span>
              </button>
            </div>
          ) : shareTab === 'view' && !isCreator ? (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              閲覧専用URLの発行・確認は、この共有カレンダーの<strong>作成者</strong>のみ行えます。
            </div>
          ) : (
            <>
              {/* QR Code */}
              <div className="flex flex-col items-center bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 border border-slate-200 dark:border-slate-700">
                {qrDataUrl && !isGeneratingToken ? (
                  <img
                    src={qrDataUrl}
                    alt={shareTab === 'view' ? '閲覧専用QRコード' : '招待QRコード'}
                    className="w-40 h-40 rounded-lg bg-white p-1.5 shadow-sm"
                  />
                ) : (
                  <div className="w-40 h-40 rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse" />
                )}
                <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-300 text-center">
                  {shareTab === 'view'
                    ? '読み取るだけで最新の予定を閲覧できます（編集不可）'
                    : 'カメラで読み取るだけで参加画面が開きます'}
                </p>
                <div className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {shareTab === 'view'
                      ? '閲覧専用のため、予定の変更・削除は一切できません'
                      : '安全のため、QRコードに合言葉は含まれません'}
                  </span>
                </div>
              </div>

              {/* URL Copy */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {shareTab === 'view' ? '見るだけのURL（閲覧専用）' : 'みんなも書き込めるURL（招待リンク）'}
                  </label>
                  {shareTab === 'view' && isCreator && (
                    <button
                      type="button"
                      disabled={isGeneratingToken}
                      onClick={handleRotateViewToken}
                      className="text-[11px] text-slate-500 hover:text-blue-600 flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${isGeneratingToken ? 'animate-spin' : ''}`} />
                      <span>URLを再発行</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={activeUrl}
                    className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 select-all"
                  />
                  <button
                    onClick={handleCopyUrl}
                    className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                  >
                    {copiedUrl ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedUrl ? 'コピー済み' : 'URLコピー'}</span>
                  </button>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={handleCopyTemplate}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
                >
                  {copiedMsg ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Share2 className="w-4 h-4 text-blue-600" />
                  )}
                  <span>{copiedMsg ? '案内文をコピー済み' : 'LINE等に送る案内文'}</span>
                </button>
                <button
                  onClick={handleDownloadQr}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                  <span>QR画像を保存</span>
                </button>
              </div>
            </>
          )}

          {/* 1-Image Monthly Export (Pro Feature) */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                <span>{currentDate.getMonth() + 1}月の予定を1枚画像で保存</span>
                {!isPro && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-[9px] font-bold">
                    PRO
                  </span>
                )}
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                LINEグループやSNSにそのまま貼れる高画質PNGを書き出します
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportImage}
              className="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shrink-0 flex items-center gap-1 transition active:scale-95"
            >
              {imageSavedNotice ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>保存済</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>画像保存</span>
                </>
              )}
            </button>
          </div>

          {/* Safety Notice */}
          <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-xl px-3 py-2 leading-relaxed">
            {shareTab === 'view'
              ? '※見るだけのURLを知っている方は予定を閲覧できます。意図しない人に共有された場合は「URLを再発行」で古いリンクを無効化できます。'
              : '※招待リンクと合言葉を知っている方は誰でも予定を閲覧・編集できます。SNS等の公開の場には貼らず、共有したい相手にのみお伝えください。設定画面から合言葉を変更して全員の接続をリセットできます。'}
          </p>

          {/* Participant Viral CTA */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              別のグループ用にもう1つ作りますか？
            </span>
            <button
              onClick={() => {
                onClose();
                onOpenCreateNew();
              }}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>自分たちのカレンダーを作る</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
