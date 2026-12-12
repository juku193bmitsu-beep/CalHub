import React from 'react';
import { X, Sparkles, Copy, MoveHorizontal, Smartphone, ZoomIn, Plus } from 'lucide-react';

interface QuickGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * 30-second Quick Guide highlighting core & hidden mobile features.
 */
export const QuickGuideModal: React.FC<QuickGuideModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const tips = [
    {
      icon: <Plus className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
      title: '1. 予定をサッと追加する',
      desc: '右下の「＋ 予定を追加」ボタン、またはカレンダーの日付をタップすると、すぐに予定を作成できます。',
    },
    {
      icon: <Copy className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
      title: '2. 同じ予定を連続コピー＆貼り付け',
      desc: '予定の詳細画面から「コピー」を押したあと、貼り付けたい日付をポンポンとタップするだけで何日でも連続作成できます（シフト入力に最適です）。',
    },
    {
      icon: <MoveHorizontal className="w-4 h-4 text-violet-600 dark:text-violet-400" />,
      title: '3. 左右スワイプで月・週を切り替え',
      desc: '画面を左右にスワイプすると前後の月・週へ滑らかに移動します。下の年月（「2026年12月」など）をタップするとドラムロールで一気に移動できます。',
    },
    {
      icon: <ZoomIn className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
      title: '4. 二本指ピンチで文字サイズ調整',
      desc: '縦型表示では、二本指で広げる・狭める操作（ピンチズーム）で行の高さや見やすさを直感的に調整できます。',
    },
    {
      icon: <Smartphone className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
      title: '5. ホーム画面に追加してアプリ化',
      desc: 'Safariの「共有」やChromeのメニューから「ホーム画面に追加」を選ぶと、通常のアプリのように全画面で快適に開けます。',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50/80 dark:bg-slate-950/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                30秒でわかる CalHub ガイド
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                毎日がちょっと楽になる便利ワザ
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

        <div className="p-5 overflow-y-auto space-y-3">
          {tips.map((tip) => (
            <div
              key={tip.title}
              className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 flex items-start gap-3"
            >
              <div className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center shrink-0 shadow-2xs">
                {tip.icon}
              </div>
              <div className="space-y-0.5">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  {tip.title}
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {tip.desc}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[42px] py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition active:scale-95"
          >
            さっそく使ってみる
          </button>
        </div>
      </div>
    </div>
  );
};
