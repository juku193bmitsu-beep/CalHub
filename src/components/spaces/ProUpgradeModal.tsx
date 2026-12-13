import React, { useEffect, useState } from 'react';
import {
  X,
  Crown,
  Check,
  Palette,
  Eye,
  Image as ImageIcon,
  ShieldCheck,
  ExternalLink,
  Sparkles,
  FileText,
} from 'lucide-react';
import { useCalendar } from '../../contexts/CalendarContext';
import { SpaceApiService, ApiError } from '../../services/spaceApi';
import { TermsModal } from '../common/TermsModal';

interface ProUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  reason?: string | null;
  onOpenCreateSpace?: () => void;
}

export const ProUpgradeModal: React.FC<ProUpgradeModalProps> = ({
  isOpen,
  onClose,
  reason = null,
  onOpenCreateSpace,
}) => {
  const { activeSession, isPro, updateActiveSessionMeta } = useCalendar();
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean>(false);
  const [devMockEnabled, setDevMockEnabled] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isTokushohoOpen, setIsTokushohoOpen] = useState<boolean>(false);

  const isCreator = activeSession?.role === 'creator';

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (!activeSession || !isCreator || isPro) return;

    let cancelled = false;
    setIsLoading(true);
    SpaceApiService.getProCheckout(activeSession.spaceId, activeSession.token)
      .then((res) => {
        if (cancelled) return;
        setConfigured(res.configured);
        setCheckoutUrl(res.url || null);
        setDevMockEnabled(Boolean(res.devMockEnabled));
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof ApiError ? err.message : '決済情報の取得に失敗しました');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeSession, isCreator, isPro]);

  if (!isOpen) return null;

  const handleDevActivate = async () => {
    if (!activeSession) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await SpaceApiService.activateProDev(activeSession.spaceId, activeSession.token);
      updateActiveSessionMeta({ isPro: res.isPro, viewOnlyToken: res.viewOnlyToken });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : '有効化に失敗しました');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-blue-50 to-indigo-50/70 dark:from-slate-900 dark:to-indigo-950/30 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                CalHub プロプラン
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                1回買い切り・招待メンバーはずっと無料
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 hover:bg-white/70 dark:hover:bg-slate-800 transition"
            aria-label="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {reason && (
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-200 font-medium">
              {reason}
            </div>
          )}

          {/* Price Card */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-center space-y-1">
            <div className="text-[11px] font-bold text-blue-600 dark:text-blue-400">
              月額課金なし・1共有カレンダー単位の買い切り
            </div>
            <div className="flex items-baseline justify-center gap-1">
              <span className="text-3xl font-black text-slate-900 dark:text-white tabular-nums">
                780
              </span>
              <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
                円（税込）
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              代表者1人の購入で、メンバーは何人でも登録不要・無料で使えます
            </p>
          </div>

          {/* 3 Pillars */}
          <div className="space-y-2.5">
            <div className="flex items-start gap-3 p-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60">
              <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Palette className="w-4 h-4" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  カテゴリー無制限 ＆ 自由な色分け
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  家族全員・メンバー別・役割別など3つ以上の枠を自由に追加し、並列比較や予定ごとの背景色・文字色変更が使えます。
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Eye className="w-4 h-4" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  見るだけのURL / QRコード発行（閲覧専用）
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  メンバーによる誤編集・誤削除を防げる閲覧専用リンクを発行できます（いつでも再発行・無効化可能）。
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60">
              <div className="w-8 h-8 rounded-xl bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                <ImageIcon className="w-4 h-4" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  カレンダー1枚画像書き出し（PNG保存）
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  1ヶ月の予定をきれいな1枚画像として保存でき、LINEグループやSNSへそのまま貼って共有できます。
                </p>
              </div>
            </div>
          </div>

          {/* Trust & Recovery assurance */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 text-[11px] text-slate-600 dark:text-slate-300 space-y-1 leading-relaxed">
            <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>広告完全なし・登録不要のまま安心サポート</span>
            </div>
            <p>
              決済時の領収書メール（Stripe決済ID）が購入の控えになります。万一URLや復旧キーを紛失された場合も領収書番号から照会できます。
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Action area */}
          {isPro ? (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-1.5">
              <Check className="w-4 h-4" />
              <span>この共有カレンダーはプロプラン有効です</span>
            </div>
          ) : !activeSession ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCreateSpace?.();
              }}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-1.5 transition active:scale-98"
            >
              <Sparkles className="w-4 h-4" />
              <span>まずは共有カレンダーを作成する（無料）</span>
            </button>
          ) : !isCreator ? (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              プロプランの購入は、この共有カレンダーの<strong>作成者</strong>のみ実行できます。作成者の方へご案内ください。
            </div>
          ) : configured && checkoutUrl ? (
            <a
              href={checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 transition active:scale-98"
            >
              <span>780円（買い切り）でプロ版を有効にする</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          ) : (
            <div className="space-y-2">
              {devMockEnabled ? (
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleDevActivate}
                  className="w-full min-h-[44px] py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold transition active:scale-98"
                >
                  {isLoading ? '処理中...' : '【開発確認用】プロプラン（780円）を有効化する'}
                </button>
              ) : (
                <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 text-center">
                  {isLoading
                    ? '決済リンクを準備中...'
                    : '現在、決済リンク（Stripe Payment Links）の設定準備中です。'}
                </div>
              )}
            </div>
          )}

          {/* Tokushoho link */}
          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => setIsTokushohoOpen(true)}
              className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 underline"
            >
              <FileText className="w-3 h-3" />
              <span>特定商取引法に基づく表記・利用規約を確認する</span>
            </button>
          </div>
        </div>
      </div>

      <TermsModal
        isOpen={isTokushohoOpen}
        onClose={() => setIsTokushohoOpen(false)}
        initialTab="tokushoho"
      />
    </div>
  );
};
