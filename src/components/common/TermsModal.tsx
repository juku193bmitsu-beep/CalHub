import React, { useEffect, useState } from 'react';
import { X, ShieldAlert, FileText, Lock, AlertTriangle, Scale } from 'lucide-react';

interface TermsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'terms' | 'tokushoho';
}

/**
 * Displays Terms of Service, Privacy Policy, Disclaimers, and Specified Commercial Transactions Act notice.
 */
export const TermsModal: React.FC<TermsModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'terms',
}) => {
  const [activeTab, setActiveTab] = useState<'terms' | 'tokushoho'>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-150"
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
                利用規約・プライバシー・特商法表記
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

        {/* Tabs */}
        <div className="px-5 pt-3 shrink-0">
          <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
            <button
              type="button"
              onClick={() => setActiveTab('terms')}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition flex items-center justify-center gap-1 ${
                activeTab === 'terms'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>利用規約・プライバシー</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tokushoho')}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition flex items-center justify-center gap-1 ${
                activeTab === 'tokushoho'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>特定商取引法に基づく表記</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          {activeTab === 'terms' ? (
            <>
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
                    共有カレンダーの通常利用において自動削除は行いませんが、一定期間（例：1年以上）アクセスや更新が一切ない無料カレンダーの整理、またはシステム障害・サービス終了等によりデータが削除される場合があります。
                  </li>
                  <li>
                    共有カレンダー作成時に発行される「管理者復旧キー」を紛失した場合、原則として管理者権限の再取得はできません（プロプラン購入時は、決済時の領収書番号等による照会サポートをご利用いただけます）。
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
                    CalHubの共有カレンダーは、アカウント登録なしで「招待URL」と「合言葉」（または閲覧専用URL）を知っている方がアクセスできる仕組みです。URLや合言葉の管理は利用者の責任にて厳重に行い、SNS等の不特定多数が見られる場所へ公開しないでください。
                  </li>
                  <li>
                    マイナンバー、クレジットカード番号、パスワード、機密性の高い個人情報、法令または公序良俗に反する内容の入力は固くお断りします。
                  </li>
                  <li>
                    不正アクセス、ボットによる大量作成、サーバーへ過度な負荷をかける行為が確認された場合、予告なく該当する共有カレンダーの利用を制限・削除することがあります。
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                  3. 有料プラン（プロプラン）および返金ポリシー
                </h3>
                <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-300">
                  <li>
                    プロプランは「1共有カレンダー単位の1回買い切り（780円・税込）」です。月額課金・自動更新はありません。
                  </li>
                  <li>
                    デジタルコンテンツの性質上、決済完了後の返品・キャンセル・返金は原則としてお受けできません（システム障害等によりプロ機能が提供されない場合を除きます）。
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 text-sm">
                  <Lock className="w-4 h-4 text-blue-500 shrink-0" />
                  <span>4. プライバシーポリシー</span>
                </h3>
                <p className="text-slate-600 dark:text-slate-300">
                  CalHubは、通常の利用においてアカウント登録・電話番号・外部SNSアカウント等の個人情報を収集しません。共有カレンダー機能をご利用の場合は、同期に必要な「予定データ」「表示名」「カテゴリー設定」をサーバー上に保存します。プロプラン購入時の決済はStripe社のシステム上で安全に処理され、当サービスはカード番号を保持しません（購入後の照会サポート目的でのみ決済IDおよびメールアドレスのハッシュ値を保持する場合があります）。
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                  5. 免責事項
                </h3>
                <p className="text-slate-600 dark:text-slate-300">
                  本サービスは現状有姿で提供されます。通信環境の不具合、システムメンテナンス、天災等による一時停止や同期遅延、またはデータの消失・変更等によって利用者に生じた損害について、運営者は故意または重過失がある場合を除き一切の責任を負いません。また、予告なく機能の変更・終了を行う場合があります。
                </p>
              </section>
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                特定商取引法第11条に基づき、有料プラン（CalHub プロプラン）に関する事項を以下の通り表記します。
              </p>
              <dl className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                {[
                  ['販売事業者', 'HubMake 運営事務局（代表者氏名・所在地・電話番号はご請求時に遅滞なく開示いたします）'],
                  ['販売価格', 'プロプラン：780円（税込）／ 1共有カレンダー（1回買い切り・月額課金なし）'],
                  ['商品代金以外の必要料金', 'インターネット接続料金、通信料金等はお客様のご負担となります。'],
                  ['お支払い方法', 'クレジットカード決済等（Stripe Payment Links 利用）'],
                  ['お支払い時期', '購入手続き完了時に即時決済されます。'],
                  ['商品の引渡時期', '決済完了後、対象となる共有カレンダーのプロ機能が即時有効化されます。'],
                  ['返品・キャンセルについて', 'デジタルコンテンツの性質上、決済完了後の返品・返金・キャンセルは原則としてお受けできません。万一決済完了後にプロ機能が反映されない場合は、Stripe領収書に記載の決済IDを添えてお問い合わせください。'],
                  ['動作環境', '最新版の iOS Safari / Android Chrome / デスクトップ版主要ブラウザ'],
                ].map(([label, value]) => (
                  <div key={label} className="p-3 bg-white dark:bg-slate-900/50 space-y-0.5">
                    <dt className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                      {label}
                    </dt>
                    <dd className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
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
