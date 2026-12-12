import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Copy, Check, Download, Share2, PlusCircle, ShieldCheck } from 'lucide-react';
import { useCalendar } from '../../contexts/CalendarContext';
import { trackMetric } from '../../services/analytics';

interface InviteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenCreateNew: () => void;
}

export const InviteModal: React.FC<InviteModalProps> = ({
  isOpen,
  onClose,
  onOpenCreateNew,
}) => {
  const { activeSession } = useCalendar();
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);

  const inviteUrl =
    typeof window !== 'undefined' && activeSession
      ? `${window.location.origin}/join/${activeSession.spaceId}`
      : '';

  useEffect(() => {
    if (!isOpen || !inviteUrl) return;
    QRCode.toDataURL(inviteUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error('QR generation failed:', err));
  }, [isOpen, inviteUrl]);

  if (!isOpen || !activeSession) return null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedUrl(true);
      trackMetric('invite_url_copy', activeSession.spaceId);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {}
  };

  const handleCopyTemplate = async () => {
    const text = `共有カレンダー「${activeSession.spaceName}」に招待します！\n以下のリンクを開いて、合言葉とあなたの名前を入れるだけで参加できます（会員登録不要）。\n${inviteUrl}\n\n※合言葉は別途お伝えします（CalHub：予定を共有するのに、登録はいらない。）`;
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
    link.download = `calhub-invite-${activeSession.spaceId}.png`;
    link.click();
    trackMetric('invite_qr_download', activeSession.spaceId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
              メンバーを招待する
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

        <div className="p-5 space-y-4">
          {/* QR Code */}
          <div className="flex flex-col items-center bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 border border-slate-200 dark:border-slate-700">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="招待QRコード"
                className="w-44 h-44 rounded-lg bg-white p-1.5 shadow-sm"
              />
            ) : (
              <div className="w-44 h-44 rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse" />
            )}
            <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-300 text-center">
              カメラで読み取るだけで参加画面が開きます
            </p>
            <div className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>安全のため、QRコードに合言葉は含まれません</span>
            </div>
          </div>

          {/* URL Copy */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              招待リンク
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteUrl}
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

          {/* Safety Notice */}
          <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-xl px-3 py-2 leading-relaxed">
            ※招待リンクと合言葉を知っている方は誰でも予定を閲覧・編集できます。SNS等の公開の場には貼らず、共有したい相手にのみお伝えください。万一意図しない人に共有された場合も、設定画面から合言葉を変更して全員の接続をリセットできます。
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
