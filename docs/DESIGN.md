# CalHub（カルハブ）システム設計書

> **「予定を共有するのに、登録はいらない。」**  
> アカウント登録不要・合言葉とURLですぐに使える、モバイル最適化リアルタイム共有カレンダー

---

## 1. システム概要・本番環境

| 項目 | 内容 |
| :--- | :--- |
| **プロダクト名** | CalHub（カルハブ） |
| **本番URL** | `https://calhub.hubmake.workers.dev` |
| **リポジトリ** | `https://github.com/juku193bmitsu-beep/CalHub` |
| **フロントエンド** | React 18, TypeScript, Vite 6, Tailwind CSS, Lucide Icons, `qrcode`, `@dnd-kit/core` |
| **バックエンド / ホスティング** | Cloudflare Workers (`src/worker/index.ts`) + Static Assets (`./dist`) |
| **データベース** | Cloudflare D1 (`calhub-db` / Region: APAC / ID: `100cdc70-2f6f-4e6c-86a8-b7422943aa53`) |
| **リアルタイム同期** | Cloudflare Durable Objects (`SpaceRoom` / WebSocket) |
| **決済** | Stripe Payment Links + Stripe Webhook（1共有カレンダー単位・780円税込・1回買い切り・セール無し固定） |
| **PWA対応** | `public/manifest.json`, `public/sw.js`（ホーム画面追加・静的アセットキャッシュ対応／`/api/*` 非キャッシュ） |

---

## 2. システムアーキテクチャ

```mermaid
flowchart LR
  User["スマホ / PC ブラウザ (PWA)"] -->|"HTTPS / Assets"| Worker["Cloudflare Workers (src/worker/index.ts)"]
  User <-->|"WebSocket (/api/spaces/:id/ws)"| DO["Durable Object: SpaceRoom"]
  Worker -->|"REST API (/api/*)"| D1[("Cloudflare D1: calhub-db")]
  Worker -->|"Broadcast"| DO
  Stripe["Stripe Payment Links"] -->|"Webhook (/api/webhooks/stripe)"| Worker
  User <-->|"オフライン保存・送信キュー"| Local["IndexedDB / localStorage"]
```

---

## 3. 料金・プラン設計（広告完全なし）

* **フリープラン（0円・ずっと無料）**:
  * 参加人数無制限・アカウント登録不要・4画面表示・リアルタイム同期・ごみ箱復元
  * カテゴリー（枠）：**2つまで**（並列比較ビューも体験可能・固定の識別2色 `#039be5` / `#33b679` を自動適用）
  * 予定件数上限：1,000件 / 共有カレンダー
* **プロプラン（780円・税込 / 1回買い切り / 1共有カレンダー・セール無し固定）**:
  * 代表者1人の購入で、招待されたメンバー全員が登録不要・無料で利用可能
  * カテゴリー（枠）：**無制限** ＆ カテゴリー別・予定別の自由な色分け・カラーカスタマイズ
  * **閲覧専用URL / QRコード発行**（`/view/:spaceId/:viewToken`・サーバー側 `403 READ_ONLY` 強制・URL再発行対応）
  * **カレンダー1枚画像書き出し**（`src/services/calendarImageExport.ts`・Canvas 2D API による高画質PNG保存）
  * 予定件数上限：10,000件 / 共有カレンダー

---

## 4. UI / UX 設計（モバイルファースト）

### 画面レイアウト構造（`src/App.tsx`）
1. **上部共有バー (`SpaceBar.tsx`)**
   * 未参加時：「予定を共有するのに、登録はいらない。」＋「参加」「共有を作る」ボタン
   * 参加時：共有カレンダー切替ドロップダウン、`PRO` / `見るだけ` バッジ、自分の表示名、同期状態、未送信件数、「招待 / QR」ボタン
2. **メインカレンダー領域 (`main`)**
   * **縦型ビュー (`VerticalView.tsx`)**: デフォルト。1日〜31日を縦に一覧表示、複数日予定のSVG矢印描画、二本指ピンチズーム、左右スワイプ月移動。
   * **月間ビュー (`MonthlyView.tsx`)**: 日〜土の7列グリッド。
   * **週間ビュー (`WeeklyView.tsx`)**: 週間・時間軸表示。
   * **並列比較ビュー (`CompareView.tsx`)**: 複数カテゴリーの並列比較。
3. **下部1段ナビゲーションバー (`Header.tsx`)**
   * 片手の親指で届く画面下部に1段で配置し、各ボタン `min-h-[40px]` 以上を確保。
   * 左：`＜ 年月（ドラムロール選択） ＞` / 中央：`今日` / 右：`表示切替`・`未送信`・`検索`・`設定`
4. **プライマリアクション FAB (`App.tsx`)**
   * 画面右下に「＋ 予定を追加」ボタンを常設（コピー連続貼り付けモード中・閲覧専用モード中は非表示）。
5. **モーダル・サポートUI**
   * `EventDetailModal.tsx`: 予定の作成・編集・削除・コピー（閲覧専用時は編集UI非表示、無料版時は色カスタマイズをプロ案内へロック）
   * `SpaceOnboardingModal.tsx`: 共有カレンダーの作成・参加・閲覧専用参加（`/view/:id/:token`）・管理者復旧キー復元・LINE Keepメモ控えコピー
   * `InviteModal.tsx`: 「みんなも書き込めるURL」と「見るだけのURL（プロ版）」のタブ分離、QR生成、1枚画像書き出し
   * `ProUpgradeModal.tsx`: プロプラン（780円買い切り）案内・Stripe決済リンク遷移・特商法表記リンク
   * `SettingsModal.tsx`: カテゴリー管理（2枠制限＆プロ誘導）・共有と安全・ごみ箱復元・デザイン/表示・利用規約/特商法表記
   * `TermsModal.tsx`: 利用規約・免責事項・プライバシーポリシー・特定商取引法に基づく表記（2タブ構成）
   * `QuickGuideModal.tsx`: 30秒でわかる CalHub ガイド

---

## 5. データベース設計（`migrations/0001_init.sql`, `0002_monetization.sql`）

1. **`spaces`**: 共有カレンダー
   * `id`, `name`, `pin_hash`, `pin_salt`, `recovery_hash`, `recovery_salt`, `token_version`, `failed_attempts`, `locked_until`, `is_pro`, `pro_activated_at`, `stripe_session_id`, `buyer_email_hash`, `view_only_token`, `created_at`, `updated_at`
2. **`calendars`**: 共有カレンダー内のカテゴリー
   * `id`, `space_id`, `summary`, `description`, `background_color`, `foreground_color`, `custom_text_color`, `is_locked`, `sort_order`, `updated_at`
3. **`events`**: 予定データ（論理削除 `deleted_at` によりごみ箱復元に対応）
   * `id`, `space_id`, `calendar_id`, `summary`, `description`, `location`, `start_date`, `start_datetime`, `end_date`, `end_datetime`, `is_all_day`, `background_color`, `foreground_color`, `custom_text_color`, `created_by_name`, `updated_by_name`, `deleted_at`, `updated_at`
4. **`analytics_events`**: 匿名メトリクス
   * `id`, `event_name`, `anon_id`, `space_hash`, `utm_source`, `utm_campaign`, `ref`, `meta_json`, `created_at`

---

## 6. API エンドポイント（`src/worker/index.ts`）

| メソッド | パス | 用途 |
| :--- | :--- | :--- |
| `GET` | `/api/health` | ヘルスチェック |
| `POST` | `/api/metrics` | 匿名利用メトリクス記録 |
| `POST` | `/api/webhooks/stripe` | Stripe Webhook（HMAC-SHA256署名検証 → `is_pro=1` 有効化＆リアルタイム通知） |
| `POST` | `/api/spaces` | 共有カレンダー新規作成（合言葉・復旧キー発行） |
| `GET` | `/api/spaces/:id/meta` | 参加画面用の共有カレンダー名・プロ状態取得 |
| `POST` | `/api/spaces/:id/join` | 合言葉による参加・トークン発行（`member`） |
| `POST` | `/api/spaces/:id/join-viewer` | 閲覧専用トークンによる参加（`viewer`・プロ版限定） |
| `POST` | `/api/spaces/:id/recover` | 管理者復旧キーによる権限復元（`creator`） |
| `GET` | `/api/spaces/:id/pro-checkout` | Stripe Payment Links URL取得（作成者のみ） |
| `POST` | `/api/spaces/:id/view-token` | 閲覧専用URLトークンの発行・再発行（作成者＆プロ版のみ） |
| `GET` | `/api/spaces/:id/ws` | Durable Object (`SpaceRoom`) への WebSocket 接続 |
| `POST` | `/api/spaces/:id/rotate-pin` | 合言葉変更＆既存セッション一括無効化（作成者のみ） |
| `GET` | `/api/spaces/:id/sync` | 共有カレンダー・カテゴリー・予定・ごみ箱の一括同期 |
| `POST` | `/api/spaces/:id/calendars` | カテゴリー作成（無料版2枠制限・固定2色強制） |
| `PATCH/DELETE` | `/api/spaces/:id/calendars/:calId` | カテゴリー更新・ロック・削除（無料版色変更ブロック） |
| `POST` | `/api/spaces/:id/events` | 予定作成（件数上限・無料版色正規化・閲覧専用ブロック） |
| `PATCH/DELETE` | `/api/spaces/:id/events/:eventId` | 予定更新・論理削除（競合検知409・閲覧専用ブロック） |
| `POST` | `/api/spaces/:id/events/:eventId/restore` | 削除した予定をごみ箱から復元（閲覧専用ブロック） |

---

## 7. セキュリティ＆データ保護設計

* **認証とトークン**: 合言葉および管理者復旧キーは PBKDF2-SHA256（100,000回＋ランダムソルト）でハッシュ化し、`TOKEN_SECRET` で HMAC-SHA256 署名したトークンを発行。
* **閲覧専用（Read-Only）の二重保護**: フロントエンドで編集・削除・ドラッグ・長押しコピーUIを無効化しつつ、Workers API 側でも `role === 'viewer'` の全書き込みリクエストを `403 READ_ONLY` で確実に拒否。
* **セッション一括無効化**: 作成者が「合言葉を変更」すると `token_version` がインクリメントされ、過去のトークンは即座に無効化される。閲覧専用URLも「URLを再発行」で旧リンクを即時失効可能。
* **誤操作・データ消失対策**:
  * 予定削除は論理削除（`deleted_at`）とし、設定画面のごみ箱からワンタップ復元可能。
  * オフライン時の変更はローカルキューに保持し、オンライン復帰時に自動再送信。
  * アプリ内ブラウザ（LINE等）で開かれた場合は、キャッシュ消失を防ぐため標準ブラウザでの開き直しを案内。
