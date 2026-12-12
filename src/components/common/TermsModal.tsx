import React from 'react';
import { X, ShieldAlert, FileText, Lock, AlertTriangle } from 'lucide-react';

interface TermsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Displays Terms of Service, Privacy Policy, and Disclaimers to protect users and operators.
 */
export const TermsModal: React.FC<TermsModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50/80 dark:bg-slate-950/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                利用規約・免責事項・プライバシー
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                CalHubを安心・安全にお使いいただくために
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
            aria-label="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span>1. データの保存と消失リスクについて（重要）</span>
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-300">
              <li>
                共有カレンダー未参加時（デモ／個人利用）の予定は、お使いの端末のブラウザ内のみに保存されます。ブラウザの履歴・キャッシュ削除、シークレットモードでの利用、端末の故障・機種変更等によりデータが消失する場合があります。
              </li>
              <li>
                共有カレンダーを作成した際に発行される「管理者リカバリーキー」を紛失した場合、管理者権限の再取得はできなくなります。
              </li>
              <li>
                業務や生活上の極めて重要な予定については、他の記録手段と併用するなどのバックアップをおすすめします。
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 text-sm">
              <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0" />
              <span>2. 共有機能のご利用と禁止事項</span>
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-300">
              <li>
                CalHubの共有カレンダーは、アカウント登録なしで「招待URL」と「合言葉」を知っている方が閲覧・編集できる仕組みです。URLや合言葉の管理は利用者の責任にて厳重に行い、SNS等の不特定多数が見られる場所へ公開しないでください。
              </li>
              <li>
                マイナンバー、クレジットカード番号、パスワード、機密性の高い個人情報、法令または公序良俗に反する内容の入力は固くお断りします。
              </li>
              <li>
                不正アクセスやサーバーへ過度な負荷をかける行為が確認された場合、予告なく該当スペースの利用を制限することがあります。
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 text-sm">
              <Lock className="w-4 h-4 text-blue-500 shrink-0" />
              <span>3. プライバシーポリシー</span>
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              CalHubは、メールアドレス・電話番号・外部SNSアカウントや個人の連絡先情報を一切収集しません。共有カレンダー機能をご利用の場合のみ、同期に必要な「予定データ」「表示名」「カレンダー設定」をサーバー上に保存します。
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              4. 免責事項
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              本サービスは現状有姿で提供されます。通信環境の不具合、システムメンテナンス、天災等による一時停止や同期遅延、またはデータの消失・変更等によって利用者に生じた損害について、運営者は故意または重過失がある場合を除き一切の責任を負いません。また、予告なく機能の変更・終了を行う場合があります。
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[42px] py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition active:scale-95"
          >
            確認して閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
