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
| **PWA対応** | `public/manifest.json`, `public/sw.js`（ホーム画面追加・オフラインキャッシュ対応） |

---

## 2. システムアーキテクチャ

```mermaid
flowchart LR
  User["スマホ / PC ブラウザ (PWA)"] -->|"HTTPS / Assets"| Worker["Cloudflare Workers (src/worker/index.ts)"]
  User <-->|"WebSocket (/api/spaces/:id/ws)"| DO["Durable Object: SpaceRoom"]
  Worker -->|"REST API (/api/*)"| D1[("Cloudflare D1: calhub-db")]
  Worker -->|"Broadcast"| DO
  User <-->|"オフライン保存・送信キュー"| Local["IndexedDB / localStorage"]
```

---

## 3. UI / UX 設計（モバイルファースト）

### 画面レイアウト構造（`src/App.tsx`）
1. **上部共有バー (`SpaceBar.tsx`)**
   * 未参加時：「予定を共有するのに、登録はいらない。」＋「参加」「共有を作る」ボタン
   * 参加時：スペース切替ドロップダウン、自分の表示名、同期状態（`同期中` / `オフライン`）、未送信件数、「招待 / QR」ボタン
2. **メインカレンダー領域 (`main`)**
   * **縦型ビュー (`VerticalView.tsx`)**: デフォルト。1日〜31日を縦に一覧表示、複数日予定のSVG矢印描画、二本指ピンチズーム、左右スワイプ月移動。
   * **月間ビュー (`MonthlyView.tsx`)**: 日〜土の7列グリッド。
   * **週間ビュー (`WeeklyView.tsx`)**: 週間・時間軸表示。
   * **並列比較ビュー (`CompareView.tsx`)**: 複数カテゴリーの並列比較。
3. **下部1段ナビゲーションバー (`Header.tsx`)**
   * 片手の親指で届く画面下部に1段で配置し、各ボタン `min-h-[40px]` 以上を確保。
   * 左：`＜ 年月（ドラムロール選択） ＞` / 中央：`今日` / 右：`表示切替`・`未送信`・`検索`・`設定`
4. **プライマリアクション FAB (`App.tsx`)**
   * 画面右下に「＋ 予定を追加」ボタンを常設（コピー連続貼り付けモード中は非表示）。
5. **モーダル・サポートUI**
   * `EventDetailModal.tsx`: 予定の作成・編集・削除・コピー（ソフトウェアキーボード出現時の `visualViewport` 高さ追従対応）
   * `CopyStatusBar.tsx`: コピー連続貼り付けモード時の案内バー
   * `SpaceOnboardingModal.tsx`: 共有スペースの作成・参加・管理者復旧キー復元・インアプリブラウザ警告
   * `InviteModal.tsx`: QRコード生成・招待URLコピー・LINE等向け案内文コピー
   * `SettingsModal.tsx`: 表示カテゴリー管理・共有と安全・ごみ箱復元・矢印/文字スタイル・テーマ切替
   * `TermsModal.tsx`: 利用規約・免責事項・プライバシーポリシー
   * `QuickGuideModal.tsx`: 30秒でわかる CalHub ガイド

---

## 4. データベース設計（`migrations/0001_init.sql`）

1. **`spaces`**: 共有カレンダー空間
   * `id`, `name`, `pin_hash`, `pin_salt`, `recovery_hash`, `recovery_salt`, `token_version`, `failed_attempts`, `locked_until`, `created_at`, `updated_at`
2. **`calendars`**: スペース内のカテゴリー（カレンダー）
   * `id`, `space_id`, `summary`, `description`, `background_color`, `foreground_color`, `custom_text_color`, `is_locked`, `sort_order`, `updated_at`
3. **`events`**: 予定データ（論理削除 `deleted_at` によりごみ箱復元に対応）
   * `id`, `space_id`, `calendar_id`, `summary`, `description`, `location`, `start_date`, `start_datetime`, `end_date`, `end_datetime`, `is_all_day`, `background_color`, `foreground_color`, `custom_text_color`, `created_by_name`, `updated_by_name`, `deleted_at`, `updated_at`
4. **`analytics_events`**: 匿名メトリクス（LP閲覧、作成・参加・招待コピー等の計測）
   * `id`, `event_name`, `anon_id`, `space_hash`, `utm_source`, `utm_campaign`, `ref`, `meta_json`, `created_at`

---

## 5. API エンドポイント（`src/worker/index.ts`）

| メソッド | パス | 用途 |
| :--- | :--- | :--- |
| `GET` | `/api/health` | ヘルスチェック |
| `POST` | `/api/metrics` | 匿名利用メトリクス記録 |
| `POST` | `/api/spaces` | 共有カレンダー新規作成（合言葉・復旧キー発行） |
| `GET` | `/api/spaces/:id/meta` | 参加画面用のスペース名取得 |
| `POST` | `/api/spaces/:id/join` | 合言葉による参加・トークン発行 |
| `POST` | `/api/spaces/:id/recover` | 管理者復旧キーによる権限復元 |
| `GET` | `/api/spaces/:id/ws` | Durable Object (`SpaceRoom`) への WebSocket 接続 |
| `POST` | `/api/spaces/:id/rotate-pin` | 合言葉変更＆既存セッション一括無効化（作成者のみ） |
| `GET` | `/api/spaces/:id/sync` | 差分・月別イベント＆カレンダー同期 |
| `POST` | `/api/spaces/:id/calendars` | カテゴリー作成 |
| `PATCH/DELETE` | `/api/spaces/:id/calendars/:calId` | カテゴリー更新・ロック・削除 |
| `POST` | `/api/spaces/:id/events` | 予定作成 |
| `PATCH/DELETE` | `/api/spaces/:id/events/:eventId` | 予定更新・論理削除（ごみ箱移動） |
| `POST` | `/api/spaces/:id/events/:eventId/restore` | 削除した予定をごみ箱から復元 |

---

## 6. セキュリティ＆データ保護設計

* **認証とトークン**: 合言葉および管理者復旧キーはランダムソルト付きハッシュとして D1 に保存し、Workers シークレット `TOKEN_SECRET` で署名したトークンを発行。
* **セッション一括無効化**: 作成者が「合言葉を変更」すると `token_version` がインクリメントされ、過去のトークンは即座に無効化される。
* **誤操作・データ消失対策**:
  * 予定削除は論理削除（`deleted_at`）とし、設定画面のごみ箱からワンタップ復元可能。
  * オフライン時の変更はローカルキューに保持し、オンライン復帰時に自動再送信。
  * アプリ内ブラウザ（LINE等）で開かれた場合は、キャッシュ消失を防ぐため標準ブラウザでの開き直しを案内。
