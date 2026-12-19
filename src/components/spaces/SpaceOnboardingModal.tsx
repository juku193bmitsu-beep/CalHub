import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Users,
  KeyRound,
  Copy,
  Check,
  AlertTriangle,
  ExternalLink,
  ShieldAlert,
  Sparkles,
  Download,
} from 'lucide-react';
import { useCalendar } from '../../contexts/CalendarContext';
import { SpaceApiService, isInAppBrowser, ApiError } from '../../services/spaceApi';
import { trackMetric } from '../../services/analytics';
import { TermsModal } from '../common/TermsModal';

interface SpaceOnboardingModalProps {
  isOpen: boolean;
  initialMode: 'choice' | 'create' | 'join' | 'view';
  initialSpaceId?: string | null;
  initialViewToken?: string | null;
  onClose: () => void;
}

export const SpaceOnboardingModal: React.FC<SpaceOnboardingModalProps> = ({
  isOpen,
  initialMode,
  initialSpaceId = null,
  initialViewToken = null,
  onClose,
}) => {
  const { addSession, activeSession, setCalendarsFromSync } = useCalendar();

  const [mode, setMode] = useState<'choice' | 'create' | 'join' | 'view' | 'created' | 'recover'>(
    initialMode
  );
  const [spaceIdInput, setSpaceIdInput] = useState(initialSpaceId || '');
  const [spaceNameMeta, setSpaceNameMeta] = useState<string | null>(null);
  const [spaceName, setSpaceName] = useState('');
  const [initialCalName, setInitialCalName] = useState('みんなの予定');
  const [pin, setPin] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');

  const [createdRecoveryKey, setCreatedRecoveryKey] = useState<string | null>(null);
  const [createdSpaceId, setCreatedSpaceId] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedKeepMemo, setCopiedKeepMemo] = useState(false);
  const [savedKeyBackup, setSavedKeyBackup] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedCurrentUrl, setCopiedCurrentUrl] = useState(false);
  const [isTermsOpen, setIsTermsOpen] = useState(false);

  const inApp = isInAppBrowser();

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setErrorMsg(null);
    setPin('');
    setRecoveryKeyInput('');
    setSavedKeyBackup(false);
    if (initialSpaceId) {
      setSpaceIdInput(initialSpaceId);
      trackMetric('join_view', initialSpaceId);
      SpaceApiService.getSpaceMeta(initialSpaceId)
        .then((meta) => setSpaceNameMeta(meta.name))
        .catch(() => setSpaceNameMeta(null));
    }
  }, [isOpen, initialMode, initialSpaceId]);

  useEffect(() => {
    if (mode !== 'created' || !createdSpaceId) return;
    const url = `${window.location.origin}/join/${createdSpaceId}`;
    QRCode.toDataURL(url, { width: 240, margin: 2 })
      .then(setQrUrl)
      .catch(() => setQrUrl(null));
  }, [mode, createdSpaceId]);

  if (!isOpen) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const fromParticipant = !!activeSession;
      const res = await SpaceApiService.createSpace({
        name: spaceName.trim(),
        pin: pin.trim(),
        displayName: displayName.trim() || '作成者',
        initialCalendarName: initialCalName.trim() || 'みんなの予定',
      });

      setCalendarsFromSync([res.calendar]);
      addSession({
        spaceId: res.space.id,
        spaceName: res.space.name,
        role: 'creator',
        displayName: res.space.displayName,
        token: res.token,
        isPro: Boolean(res.space.isPro),
      });

      trackMetric(
        fromParticipant ? 'space_create_from_participant' : 'space_create_complete',
        res.space.id
      );

      setCreatedSpaceId(res.space.id);
      setCreatedRecoveryKey(res.recoveryKey);
      setMode('created');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : '作成に失敗しました');
    } finally {
      setIsLoading(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const targetId = spaceIdInput.trim().replace(/^.*\/join\//, '');
      const res = await SpaceApiService.joinSpace(targetId, {
        pin: pin.trim(),
        displayName: displayName.trim(),
      });

      addSession({
        spaceId: res.space.id,
        spaceName: res.space.name,
        role: 'member',
        displayName: res.space.displayName,
        token: res.token,
        isPro: Boolean(res.space.isPro),
      });

      trackMetric('join_complete', res.space.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : '参加に失敗しました');
    } finally {
      setIsLoading(false);
    }
  };

  const handleJoinViewer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!initialSpaceId || !initialViewToken) return;
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const res = await SpaceApiService.joinViewer(initialSpaceId, {
        viewToken: initialViewToken,
        displayName: displayName.trim() || '閲覧者',
      });
      addSession({
        spaceId: res.space.id,
        spaceName: res.space.name,
        role: 'viewer',
        displayName: res.space.displayName,
        token: res.token,
        isPro: Boolean(res.space.isPro),
      });
      trackMetric('join_viewer_complete', res.space.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : '閲覧専用カレンダーを開けませんでした');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const targetId = spaceIdInput.trim().replace(/^.*\/join\//, '');
      const res = await SpaceApiService.recoverCreator(targetId, {
        recoveryKey: recoveryKeyInput.trim(),
        displayName: displayName.trim() || '作成者',
      });
      addSession({
        spaceId: res.space.id,
        spaceName: res.space.name,
        role: 'creator',
        displayName: res.space.displayName,
        token: res.token,
        isPro: Boolean(res.space.isPro),
        viewOnlyToken: res.space.viewOnlyToken || null,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : '復元に失敗しました');
    } finally {
      setIsLoading(false);
    }
  };

  const createdInviteUrl = createdSpaceId
    ? `${window.location.origin}/join/${createdSpaceId}`
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
      onClick={mode === 'created' ? undefined : onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
              {mode === 'create' && '新しく共有カレンダーを作る'}
              {mode === 'join' && (spaceNameMeta ? `「${spaceNameMeta}」に参加` : '合言葉で参加する')}
              {mode === 'view' && (spaceNameMeta ? `「${spaceNameMeta}」を見る（閲覧専用）` : '共有カレンダーを見る（閲覧専用）')}
              {mode === 'recover' && '管理者権限の復元'}
              {mode === 'created' && '共有カレンダーができました'}
              {mode === 'choice' && '予定を共有するのに、登録はいらない。'}
            </h2>
          </div>
          {mode !== 'created' && (
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="閉じる"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          {inApp && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p>
                  アプリ内ブラウザで開かれています。予定や参加状態が消えないよう、右上のメニュー等から
                  <strong> Safari / Chrome（標準ブラウザ）</strong> で開き直すことをおすすめします。
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(window.location.href).then(() => {
                    setCopiedCurrentUrl(true);
                    setTimeout(() => setCopiedCurrentUrl(false), 2000);
                  });
                }}
                className="w-full py-1.5 rounded-lg bg-amber-600 text-white font-semibold flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{copiedCurrentUrl ? 'URLをコピーしました' : 'このページのURLをコピー'}</span>
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          {mode === 'choice' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                GoogleやLINEなどのアカウント登録は一切不要です。職場・チーム・家族だけの専用カレンダーを3秒で始められます。
              </p>
              <button
                onClick={() => setMode('create')}
                className="w-full p-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-left flex items-center gap-3 shadow-sm"
              >
                <Sparkles className="w-5 h-5 shrink-0" />
                <div>
                  <div className="text-sm font-bold">新しく共有カレンダーを作る</div>
                  <div className="text-[11px] text-blue-100">
                    URLとQRコードを発行して仲間を招待します
                  </div>
                </div>
              </button>
              <button
                onClick={() => setMode('join')}
                className="w-full p-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left flex items-center gap-3"
              >
                <KeyRound className="w-5 h-5 text-slate-600 dark:text-slate-300 shrink-0" />
                <div>
                  <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    招待URL・合言葉で参加する
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    共有されたリンクやIDと合言葉を入力します
                  </div>
                </div>
              </button>
            </div>
          )}

          {mode === 'create' && (
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  共有カレンダー名（グループ名）
                </label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  placeholder="例：〇〇店 シフト、開発チーム、佐藤家"
                  value={spaceName}
                  onChange={(e) => setSpaceName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  最初のカテゴリー名
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={initialCalName}
                  onChange={(e) => setInitialCalName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  合言葉（4文字以上・メンバーに伝える鍵）
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={32}
                  placeholder="例：sakura2026"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  あなたの表示名
                </label>
                <input
                  type="text"
                  required
                  maxLength={30}
                  placeholder="例：店長、たなか"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                ※外部アカウント不要でURLと合言葉を知っている人が閲覧・編集できます。機密情報や個人番号等の入力はお控えください。作成することで
                <button
                  type="button"
                  onClick={() => setIsTermsOpen(true)}
                  className="text-blue-600 dark:text-blue-400 underline font-semibold mx-0.5"
                >
                  利用規約・免責事項
                </button>
                に同意したものとみなします。
              </p>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold transition active:scale-98"
              >
                {isLoading ? '作成中...' : '共有カレンダーを作成する'}
              </button>
            </form>
          )}

          {mode === 'join' && (
            <form onSubmit={handleJoin} className="space-y-3">
              {!initialSpaceId && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    招待URL または カレンダーID
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="https://.../join/xxxx または ID"
                    value={spaceIdInput}
                    onChange={(e) => setSpaceIdInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  合言葉
                </label>
                <input
                  type="password"
                  required
                  placeholder="共有された合言葉を入力"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  あなたの表示名（予定の作成者として表示されます）
                </label>
                <input
                  type="text"
                  required
                  maxLength={30}
                  placeholder="例：さとう"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                ※共有カレンダー内の予定はメンバー全員が閲覧・編集できます。参加することで
                <button
                  type="button"
                  onClick={() => setIsTermsOpen(true)}
                  className="text-blue-600 dark:text-blue-400 underline font-semibold mx-0.5"
                >
                  利用規約・免責事項
                </button>
                に同意したものとみなします。
              </p>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 transition active:scale-98"
              >
                <Users className="w-4 h-4" />
                <span>{isLoading ? '確認中...' : 'このカレンダーに参加する'}</span>
              </button>
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => setMode('recover')}
                  className="text-[11px] text-slate-500 hover:text-blue-600 underline"
                >
                  作成者で機種変更・履歴消去された方（復旧キーで復元）
                </button>
              </div>
            </form>
          )}

          {mode === 'view' && (
            <form onSubmit={handleJoinViewer} className="space-y-3">
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
                このリンクは<strong>見るだけ専用（閲覧専用）</strong>です。会員登録や合言葉の入力なしで、最新の予定をすぐに確認できます（予定の追加・変更・削除はできません）。
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                閲覧を開始することで
                <button
                  type="button"
                  onClick={() => setIsTermsOpen(true)}
                  className="text-blue-600 dark:text-blue-400 underline font-semibold mx-0.5"
                >
                  利用規約・免責事項
                </button>
                に同意したものとみなします。
              </p>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 transition active:scale-98"
              >
                <Users className="w-4 h-4" />
                <span>{isLoading ? '読み込み中...' : '予定表を見る（閲覧専用）'}</span>
              </button>
            </form>
          )}

          {mode === 'recover' && (
            <form onSubmit={handleRecover} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  招待URL または カレンダーID
                </label>
                <input
                  type="text"
                  required
                  value={spaceIdInput}
                  onChange={(e) => setSpaceIdInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  管理者復旧キー（CHUB-XXXX-XXXX-XXXX）
                </label>
                <input
                  type="text"
                  required
                  placeholder="CHUB-...."
                  value={recoveryKeyInput}
                  onChange={(e) => setRecoveryKeyInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  表示名
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="作成者"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-sm font-bold"
              >
                {isLoading ? '復元中...' : '管理者権限を復元する'}
              </button>
            </form>
          )}

          {mode === 'created' && createdRecoveryKey && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>管理者復旧キー（必ず控えてください）</span>
                  </div>
                  {savedKeyBackup && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                      <Check className="w-3 h-3" />
                      控え済み
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                  機種変更やブラウザデータ消去時に管理者権限を復元する唯一の鍵です（再表示できません）。スクショまたは下のボタンで控えてください。
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-mono font-bold text-slate-800 dark:text-slate-100 select-all">
                    {createdRecoveryKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(createdRecoveryKey).then(() => {
                        setCopiedKey(true);
                        setSavedKeyBackup(true);
                        setTimeout(() => setCopiedKey(false), 2000);
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1 shrink-0 transition active:scale-95"
                  >
                    {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey ? 'コピー済' : 'キーをコピー'}</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      const content = `【CalHub 管理者控え】\nカレンダー名：${spaceName.trim()}\n招待URL：${createdInviteUrl}\n合言葉：${pin.trim()}\n管理者復旧キー：${createdRecoveryKey}\n※復旧キーは第三者に共有せず、LINEのKeepメモ等に保管してください。`;
                      navigator.clipboard.writeText(content).then(() => {
                        setCopiedKeepMemo(true);
                        setSavedKeyBackup(true);
                        setTimeout(() => setCopiedKeepMemo(false), 2500);
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1.5 transition active:scale-95"
                  >
                    {copiedKeepMemo ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKeepMemo ? '控えをコピーしました' : 'LINE Keepメモ用に控えをコピー'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const content = `CalHub 共有カレンダー 管理者控え\n================================\nカレンダー名: ${spaceName.trim()}\nカレンダーID: ${createdSpaceId || ''}\n招待URL: ${createdInviteUrl}\n管理者復旧キー: ${createdRecoveryKey}\n\n※この復旧キーは管理者権限の復元に必要です。第三者に共有しないでください。\n`;
                      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `calhub-recovery-${createdSpaceId || 'calendar'}.txt`;
                      a.click();
                      URL.revokeObjectURL(url);
                      setSavedKeyBackup(true);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white/80 dark:bg-slate-900/80 hover:bg-white text-amber-900 dark:text-amber-200 text-[11px] font-semibold flex items-center gap-1.5 transition active:scale-95"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>テキスト保存 (.txt)</span>
                  </button>
                  {!savedKeyBackup && (
                    <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      ※まだ控えていません
                    </span>
                  )}
                </div>
              </div>

              {qrUrl && (
                <div className="flex flex-col items-center bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <img src={qrUrl} alt="招待QR" className="w-36 h-36 rounded bg-white p-1" />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(createdInviteUrl).then(() => {
                        setCopiedInvite(true);
                        setTimeout(() => setCopiedInvite(false), 2000);
                      });
                    }}
                    className="mt-2 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedInvite ? '招待URLをコピー済み' : '招待URLをコピー'}</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                className={`w-full min-h-[44px] py-2.5 rounded-xl text-white text-sm font-bold transition active:scale-98 ${
                  savedKeyBackup
                    ? 'bg-blue-600 hover:bg-blue-700 shadow-sm'
                    : 'bg-slate-700 hover:bg-slate-800 dark:bg-slate-800'
                }`}
              >
                {savedKeyBackup ? '控え完了！カレンダーを使い始める' : '復旧キーを控えたので使い始める'}
              </button>
            </div>
          )}
        </div>
      </div>

      <TermsModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
    </div>
  );
};
