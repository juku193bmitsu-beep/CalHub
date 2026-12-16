import {
  generateRecoveryKey,
  hashSecret,
  randomId,
  SessionTokenPayload,
  sha256Hex,
  signSessionToken,
  verifySecret,
  verifySessionToken,
  verifyStripeWebhookSignature,
} from './crypto';
import { BroadcastMessage, SpaceRoom } from './spaceRoom';

export { SpaceRoom };

export interface Env {
  DB: D1Database;
  SPACE_ROOM: DurableObjectNamespace;
  ASSETS: Fetcher;
  RL_CREATE_SPACE?: RateLimit;
  RL_METRICS?: RateLimit;
  RL_AUTH?: RateLimit;
  RL_AUTH_IP?: RateLimit;
  TOKEN_SECRET?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PAYMENT_LINK_URL?: string;
  DEV_ALLOW_PRO_MOCK?: string;
}

const DEFAULT_CALENDAR_COLORS = [
  { bg: '#039be5', fg: '#ffffff' },
  { bg: '#33b679', fg: '#ffffff' },
  { bg: '#f4511e', fg: '#ffffff' },
  { bg: '#8e24aa', fg: '#ffffff' },
];

const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60 * 1000;
const AUTH_ATTEMPT_TTL_MS = 24 * 60 * 60 * 1000;
const AUTH_CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
const MIN_TOKEN_SECRET_LENGTH = 32;
let lastAuthCleanupAt = 0;
const FREE_MAX_CATEGORIES = 2;
const FREE_MAX_EVENTS = 1000;
const PRO_MAX_EVENTS = 10000;
const PRO_PRICE_JPY = 780;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function errorJson(message: string, status = 400, code?: string): Response {
  return json({ error: message, code }, status);
}

function getSecret(env: Env): string {
  const secret = (env.TOKEN_SECRET || '').trim();
  if (secret.length < MIN_TOKEN_SECRET_LENGTH) {
    throw new Error('TOKEN_SECRET is not configured or does not meet minimum length');
  }
  return secret;
}

function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp && cfIp.trim()) return cfIp.trim();
  const xff = request.headers.get('X-Forwarded-For');
  if (xff && xff.trim()) return xff.split(',')[0].trim();
  return 'unknown';
}

async function enforceRateLimit(limiter: RateLimit | undefined, key: string): Promise<Response | null> {
  if (!limiter) return null;
  const { success } = await limiter.limit({ key });
  if (!success) {
    return errorJson(
      'リクエストが集中しています。しばらく待ってから再度お試しください',
      429,
      'RATE_LIMITED'
    );
  }
  return null;
}

async function getAuthAttemptKey(spaceId: string, ip: string): Promise<string> {
  const ipHash = await sha256Hex(ip);
  return `${spaceId}:${ipHash}`;
}

async function checkAuthLockout(
  env: Env,
  attemptKey: string,
  now: number
): Promise<Response | null> {
  const row = await env.DB.prepare(
    'SELECT failed_attempts, locked_until FROM auth_attempts WHERE attempt_key = ?'
  )
    .bind(attemptKey)
    .first<{ failed_attempts: number; locked_until: number | null }>();

  if (row?.locked_until && row.locked_until > now) {
    const waitMin = Math.ceil((row.locked_until - now) / 60000);
    return errorJson(
      `試行回数の上限に達したため制限中です。約${waitMin}分後にお試しください`,
      429,
      'RATE_LIMITED'
    );
  }
  return null;
}

async function recordAuthFailure(env: Env, attemptKey: string, now: number): Promise<void> {
  const row = await env.DB.prepare(
    'SELECT failed_attempts FROM auth_attempts WHERE attempt_key = ?'
  )
    .bind(attemptKey)
    .first<{ failed_attempts: number }>();

  const attempts = (row?.failed_attempts ?? 0) + 1;
  const lockedUntil = attempts >= MAX_PIN_ATTEMPTS ? now + LOCKOUT_MS : null;
  const storedAttempts = attempts >= MAX_PIN_ATTEMPTS ? 0 : attempts;

  await env.DB.prepare(
    `INSERT INTO auth_attempts (attempt_key, failed_attempts, locked_until, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(attempt_key) DO UPDATE SET
       failed_attempts = excluded.failed_attempts,
       locked_until = excluded.locked_until,
       updated_at = excluded.updated_at`
  )
    .bind(attemptKey, storedAttempts, lockedUntil, now)
    .run();
}

async function clearAuthFailures(env: Env, attemptKey: string): Promise<void> {
  await env.DB.prepare('DELETE FROM auth_attempts WHERE attempt_key = ?').bind(attemptKey).run();
}

export async function cleanupExpiredAuthAttempts(
  env: Env,
  now = Date.now(),
  maxAgeMs = AUTH_ATTEMPT_TTL_MS
): Promise<void> {
  const cutoff = now - maxAgeMs;
  await env.DB.prepare(
    `DELETE FROM auth_attempts
     WHERE updated_at < ?
       AND (locked_until IS NULL OR locked_until <= ?)`
  )
    .bind(cutoff, now)
    .run();
}

function scheduleAuthAttemptsCleanup(env: Env, ctx: ExecutionContext, now: number): void {
  if (now - lastAuthCleanupAt < AUTH_CLEANUP_INTERVAL_MS) return;
  lastAuthCleanupAt = now;
  ctx.waitUntil(
    cleanupExpiredAuthAttempts(env, now).catch((err) => {
      console.warn(
        JSON.stringify({ level: 'warn', action: 'auth_attempts_cleanup', message: String(err) })
      );
    })
  );
}

function extractBearer(request: Request): string | null {
  const auth = request.headers.get('Authorization');
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const url = new URL(request.url);
  return url.searchParams.get('token');
}

interface SpaceAuthState {
  token_version: number;
  is_pro: number;
  view_only_token: string | null;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function authenticateSpaceRequest(
  request: Request,
  env: Env,
  spaceId: string
): Promise<{ session: SessionTokenPayload; spaceState: SpaceAuthState } | { response: Response }> {
  const token = extractBearer(request);
  if (!token) {
    return { response: errorJson('認証が必要です', 401, 'UNAUTHORIZED') };
  }
  const session = await verifySessionToken(token, getSecret(env));
  if (!session || session.spaceId !== spaceId) {
    return { response: errorJson('セッションが無効です', 401, 'INVALID_SESSION') };
  }

  const space = await env.DB.prepare(
    'SELECT token_version, is_pro, view_only_token FROM spaces WHERE id = ?'
  )
    .bind(spaceId)
    .first<SpaceAuthState>();

  if (!space) {
    return { response: errorJson('共有カレンダーが見つかりません', 404, 'SPACE_NOT_FOUND') };
  }
  if (space.token_version !== session.tokenVersion) {
    return {
      response: errorJson(
        '合言葉が変更されたため、再度参加し直す必要があります',
        401,
        'SESSION_REVOKED'
      ),
    };
  }

  return { session, spaceState: space };
}

function mapCalendarRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    spaceId: String(row.space_id),
    summary: String(row.summary),
    description: row.description ? String(row.description) : undefined,
    backgroundColor: String(row.background_color),
    foregroundColor: String(row.foreground_color),
    customTextColor: row.custom_text_color ? String(row.custom_text_color) : undefined,
    isLocked: Number(row.is_locked) === 1,
    sortOrder: Number(row.sort_order ?? 0),
    updatedAt: Number(row.updated_at),
  };
}

function mapEventRow(row: Record<string, unknown>) {
  const isAllDay = Number(row.is_all_day) === 1;
  return {
    id: String(row.id),
    calendarId: String(row.calendar_id),
    summary: String(row.summary),
    description: row.description ? String(row.description) : undefined,
    location: row.location ? String(row.location) : undefined,
    start: isAllDay
      ? { date: row.start_date ? String(row.start_date) : undefined }
      : { dateTime: row.start_datetime ? String(row.start_datetime) : undefined },
    end: isAllDay
      ? { date: row.end_date ? String(row.end_date) : undefined }
      : { dateTime: row.end_datetime ? String(row.end_datetime) : undefined },
    backgroundColor: row.background_color ? String(row.background_color) : undefined,
    foregroundColor: row.foreground_color ? String(row.foreground_color) : undefined,
    customTextColor: row.custom_text_color ? String(row.custom_text_color) : undefined,
    isAllDay,
    createdByName: row.created_by_name ? String(row.created_by_name) : undefined,
    updatedByName: row.updated_by_name ? String(row.updated_by_name) : undefined,
    deletedAt: row.deleted_at != null ? Number(row.deleted_at) : null,
    updatedAt: Number(row.updated_at),
  };
}

async function broadcastToRoom(
  env: Env,
  spaceId: string,
  message: BroadcastMessage
): Promise<void> {
  try {
    const id = env.SPACE_ROOM.idFromName(spaceId);
    const stub = env.SPACE_ROOM.get(id);
    await stub.fetch('https://space-room/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
    });
  } catch (err) {
    console.error('Failed to broadcast to SpaceRoom:', err);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (!path.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      // Health check
      if (request.method === 'GET' && path === '/api/health') {
        return json({ ok: true, ts: Date.now() });
      }

      // Stripe Webhook (One-time 780 JPY Pro purchase per shared calendar)
      if (request.method === 'POST' && path === '/api/webhooks/stripe') {
        if (!env.STRIPE_WEBHOOK_SECRET) {
          return errorJson('Stripe webhook secret is not configured', 503, 'WEBHOOK_NOT_CONFIGURED');
        }
        const sigHeader = request.headers.get('Stripe-Signature') || '';
        const rawBody = await request.text();
        const isValid = await verifyStripeWebhookSignature(
          rawBody,
          sigHeader,
          env.STRIPE_WEBHOOK_SECRET
        );
        if (!isValid) {
          return errorJson('Invalid Stripe signature', 400, 'INVALID_SIGNATURE');
        }

        const event = JSON.parse(rawBody) as {
          type?: string;
          data?: {
            object?: {
              id?: string;
              client_reference_id?: string | null;
              payment_status?: string;
              customer_details?: { email?: string | null } | null;
              customer_email?: string | null;
            };
          };
        };

        if (event.type === 'checkout.session.completed' && event.data?.object) {
          const obj = event.data.object;
          const targetSpaceId = obj.client_reference_id;
          if (targetSpaceId && obj.payment_status === 'paid') {
            const now = Date.now();
            const rawEmail = (obj.customer_details?.email || obj.customer_email || '')
              .trim()
              .toLowerCase();
            const emailHash = rawEmail ? await sha256Hex(rawEmail) : null;
            const existing = await env.DB.prepare(
              'SELECT id, view_only_token FROM spaces WHERE id = ?'
            )
              .bind(targetSpaceId)
              .first<{ id: string; view_only_token: string | null }>();

            if (existing) {
              const viewToken = existing.view_only_token || randomId(16);
              await env.DB.prepare(
                `UPDATE spaces
                 SET is_pro = 1, pro_activated_at = ?, stripe_session_id = ?, buyer_email_hash = ?, view_only_token = ?, updated_at = ?
                 WHERE id = ?`
              )
                .bind(now, obj.id || null, emailHash, viewToken, now, targetSpaceId)
                .run();

              ctx.waitUntil(
                broadcastToRoom(env, targetSpaceId, {
                  type: 'SPACE_PRO_UPDATED',
                  payload: { isPro: true },
                  ts: now,
                })
              );
            }
          }
        }

        return json({ received: true });
      }

      // Anonymous analytics endpoint
      if (request.method === 'POST' && path === '/api/metrics') {
        const ip = getClientIp(request);
        const rlRes = await enforceRateLimit(env.RL_METRICS, `metrics:${ip}`);
        if (rlRes) return rlRes;

        const body = (await request.json()) as {
          eventName?: string;
          anonId?: string;
          spaceId?: string;
          utmSource?: string;
          utmCampaign?: string;
          ref?: string;
          meta?: Record<string, unknown>;
        };
        if (!body.eventName || !body.anonId) {
          return errorJson('Missing eventName or anonId', 400);
        }
        const spaceHash = body.spaceId ? await sha256Hex(body.spaceId) : null;
        await env.DB.prepare(
          `INSERT INTO analytics_events (id, event_name, anon_id, space_hash, utm_source, utm_campaign, ref, meta_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            randomId(12),
            body.eventName.slice(0, 64),
            body.anonId.slice(0, 64),
            spaceHash,
            body.utmSource ? body.utmSource.slice(0, 64) : null,
            body.utmCampaign ? body.utmCampaign.slice(0, 64) : null,
            body.ref ? body.ref.slice(0, 64) : null,
            body.meta ? JSON.stringify(body.meta).slice(0, 512) : null,
            Date.now()
          )
          .run();
        return json({ ok: true });
      }

      // Create new space
      if (request.method === 'POST' && path === '/api/spaces') {
        const ip = getClientIp(request);
        const rlRes = await enforceRateLimit(env.RL_CREATE_SPACE, `create:${ip}`);
        if (rlRes) return rlRes;

        const body = (await request.json()) as {
          name?: string;
          pin?: string;
          displayName?: string;
          initialCalendarName?: string;
        };
        const name = (body.name || '').trim();
        const pin = (body.pin || '').trim();
        const displayName = (body.displayName || '').trim() || '作成者';
        const initialCalName = (body.initialCalendarName || '').trim() || 'みんなの予定';

        if (!name || name.length > 50) {
          return errorJson('共有カレンダー名（1〜50文字）を入力してください', 400);
        }
        if (pin.length < 4 || pin.length > 32) {
          return errorJson('合言葉は4〜32文字で設定してください', 400);
        }

        const tokenSecret = getSecret(env);
        const spaceId = randomId(9);
        const calId = `cal_${randomId(8)}`;
        const now = Date.now();
        const recoveryKey = generateRecoveryKey();
        const pinHashed = await hashSecret(pin);
        const recHashed = await hashSecret(recoveryKey);
        const color = DEFAULT_CALENDAR_COLORS[0];

        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO spaces (id, name, pin_hash, pin_salt, recovery_hash, recovery_salt, token_version, failed_attempts, locked_until, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 1, 0, NULL, ?, ?)`
          ).bind(
            spaceId,
            name,
            pinHashed.hash,
            pinHashed.salt,
            recHashed.hash,
            recHashed.salt,
            now,
            now
          ),
          env.DB.prepare(
            `INSERT INTO calendars (id, space_id, summary, background_color, foreground_color, is_locked, sort_order, updated_at)
             VALUES (?, ?, ?, ?, ?, 0, 0, ?)`
          ).bind(calId, spaceId, initialCalName, color.bg, color.fg, now),
        ]);

        const token = await signSessionToken(
          {
            spaceId,
            role: 'creator',
            displayName: displayName.slice(0, 30),
            tokenVersion: 1,
          },
          tokenSecret
        );

        return json(
          {
            space: { id: spaceId, name, role: 'creator', displayName, isPro: false },
            token,
            recoveryKey,
            calendar: {
              id: calId,
              spaceId,
              summary: initialCalName,
              backgroundColor: color.bg,
              foregroundColor: color.fg,
              isLocked: false,
              sortOrder: 0,
              updatedAt: now,
            },
          },
          201
        );
      }

      // Match /api/spaces/:spaceId/...
      const spaceMatch = path.match(/^\/api\/spaces\/([A-Za-z0-9_-]+)(?:\/(.*))?$/);
      if (!spaceMatch) {
        return errorJson('Not found', 404);
      }
      const spaceId = spaceMatch[1];
      const subPath = spaceMatch[2] || '';

      // GET /api/spaces/:spaceId/meta (public metadata before PIN)
      if (request.method === 'GET' && subPath === 'meta') {
        const space = await env.DB.prepare('SELECT id, name, is_pro FROM spaces WHERE id = ?')
          .bind(spaceId)
          .first<{ id: string; name: string; is_pro: number }>();
        if (!space) {
          return errorJson('共有カレンダーが見つかりません', 404, 'SPACE_NOT_FOUND');
        }
        return json({ id: space.id, name: space.name, isPro: space.is_pro === 1 });
      }

      // POST /api/spaces/:spaceId/join-viewer (Read-only URL access for Pro calendars)
      if (request.method === 'POST' && subPath === 'join-viewer') {
        const ip = getClientIp(request);
        const ipRl = await enforceRateLimit(env.RL_AUTH_IP, `auth_ip:${ip}`);
        if (ipRl) return ipRl;
        const viewerRl = await enforceRateLimit(env.RL_AUTH, `viewer:${ip}:${spaceId}`);
        if (viewerRl) return viewerRl;

        const body = (await request.json()) as { viewToken?: string; displayName?: string };
        const viewToken = (body.viewToken || '').trim();
        const displayName = (body.displayName || '').trim().slice(0, 30) || '閲覧者';

        if (!viewToken) {
          return errorJson('閲覧専用トークンが無効です', 400, 'INVALID_VIEW_TOKEN');
        }

        const space = await env.DB.prepare(
          'SELECT id, name, is_pro, view_only_token, token_version FROM spaces WHERE id = ?'
        )
          .bind(spaceId)
          .first<{
            id: string;
            name: string;
            is_pro: number;
            view_only_token: string | null;
            token_version: number;
          }>();

        if (!space) {
          return errorJson('共有カレンダーが見つかりません', 404, 'SPACE_NOT_FOUND');
        }
        if (space.is_pro !== 1 || !space.view_only_token || !timingSafeEqual(viewToken, space.view_only_token)) {
          return errorJson(
            'この閲覧専用リンクは無効か、作成者によって再発行されました',
            401,
            'INVALID_VIEW_TOKEN'
          );
        }

        const token = await signSessionToken(
          {
            spaceId,
            role: 'viewer',
            displayName,
            tokenVersion: space.token_version,
          },
          getSecret(env)
        );

        return json({
          space: { id: space.id, name: space.name, role: 'viewer', displayName, isPro: true },
          token,
        });
      }

      // POST /api/spaces/:spaceId/join
      if (request.method === 'POST' && subPath === 'join') {
        const ip = getClientIp(request);
        const ipRl = await enforceRateLimit(env.RL_AUTH_IP, `auth_ip:${ip}`);
        if (ipRl) return ipRl;
        const spaceRl = await enforceRateLimit(env.RL_AUTH, `auth:${ip}:${spaceId}`);
        if (spaceRl) return spaceRl;

        const body = (await request.json()) as { pin?: string; displayName?: string };
        const pin = (body.pin || '').trim();
        const displayName = (body.displayName || '').trim();

        if (!displayName || displayName.length > 30) {
          return errorJson('表示名（1〜30文字）を入力してください', 400);
        }
        if (!pin) {
          return errorJson('合言葉を入力してください', 400);
        }

        const space = await env.DB.prepare(
          'SELECT id, name, pin_hash, pin_salt, token_version, is_pro FROM spaces WHERE id = ?'
        )
          .bind(spaceId)
          .first<{
            id: string;
            name: string;
            pin_hash: string;
            pin_salt: string;
            token_version: number;
            is_pro: number;
          }>();

        if (!space) {
          return errorJson('共有カレンダーが見つかりません', 404, 'SPACE_NOT_FOUND');
        }

        const now = Date.now();
        const attemptKey = await getAuthAttemptKey(spaceId, ip);
        const lockoutRes = await checkAuthLockout(env, attemptKey, now);
        if (lockoutRes) return lockoutRes;

        const valid = await verifySecret(pin, space.pin_salt, space.pin_hash);
        if (!valid) {
          await recordAuthFailure(env, attemptKey, now);
          scheduleAuthAttemptsCleanup(env, ctx, now);
          return errorJson(
            '合言葉が違うようです。共有した相手にもう一度確認してみてください',
            401,
            'INVALID_PIN'
          );
        }

        await clearAuthFailures(env, attemptKey);

        const token = await signSessionToken(
          {
            spaceId,
            role: 'member',
            displayName,
            tokenVersion: space.token_version,
          },
          getSecret(env)
        );

        return json({
          space: {
            id: space.id,
            name: space.name,
            role: 'member',
            displayName,
            isPro: space.is_pro === 1,
          },
          token,
        });
      }

      // POST /api/spaces/:spaceId/recover (Creator recovery key)
      if (request.method === 'POST' && subPath === 'recover') {
        const ip = getClientIp(request);
        const ipRl = await enforceRateLimit(env.RL_AUTH_IP, `auth_ip:${ip}`);
        if (ipRl) return ipRl;
        const recoverRl = await enforceRateLimit(env.RL_AUTH, `recover:${ip}:${spaceId}`);
        if (recoverRl) return recoverRl;

        const body = (await request.json()) as { recoveryKey?: string; displayName?: string };
        const recoveryKey = (body.recoveryKey || '').trim().toUpperCase();
        const displayName = (body.displayName || '').trim() || '作成者';

        const space = await env.DB.prepare(
          'SELECT id, name, recovery_hash, recovery_salt, token_version, is_pro, view_only_token FROM spaces WHERE id = ?'
        )
          .bind(spaceId)
          .first<{
            id: string;
            name: string;
            recovery_hash: string;
            recovery_salt: string;
            token_version: number;
            is_pro: number;
            view_only_token: string | null;
          }>();

        if (!space) {
          return errorJson('共有カレンダーが見つかりません', 404, 'SPACE_NOT_FOUND');
        }

        const now = Date.now();
        const attemptKey = await getAuthAttemptKey(spaceId, ip);
        const lockoutRes = await checkAuthLockout(env, attemptKey, now);
        if (lockoutRes) return lockoutRes;

        const valid = await verifySecret(recoveryKey, space.recovery_salt, space.recovery_hash);
        if (!valid) {
          await recordAuthFailure(env, attemptKey, now);
          scheduleAuthAttemptsCleanup(env, ctx, now);
          return errorJson('管理者復旧キーが一致しません', 401, 'INVALID_RECOVERY_KEY');
        }

        await clearAuthFailures(env, attemptKey);

        const token = await signSessionToken(
          {
            spaceId,
            role: 'creator',
            displayName: displayName.slice(0, 30),
            tokenVersion: space.token_version,
          },
          getSecret(env)
        );

        return json({
          space: {
            id: space.id,
            name: space.name,
            role: 'creator',
            displayName,
            isPro: space.is_pro === 1,
            viewOnlyToken: space.is_pro === 1 ? space.view_only_token : null,
          },
          token,
        });
      }

      // All endpoints below require valid space session token
      const auth = await authenticateSpaceRequest(request, env, spaceId);
      if ('response' in auth) {
        return auth.response;
      }
      const { session, spaceState } = auth;
      const isPro = spaceState.is_pro === 1;
      const isViewer = session.role === 'viewer';

      // GET /api/spaces/:spaceId/pro-checkout (Creator only)
      if (request.method === 'GET' && subPath === 'pro-checkout') {
        if (session.role !== 'creator') {
          return errorJson('プロプランの購入は作成者のみ実行できます', 403, 'FORBIDDEN');
        }
        const baseLink = (env.STRIPE_PAYMENT_LINK_URL || '').trim();
        if (!baseLink) {
          return json({
            configured: false,
            priceJpy: PRO_PRICE_JPY,
            devMockEnabled: env.DEV_ALLOW_PRO_MOCK === 'true',
          });
        }
        const checkoutUrl = new URL(baseLink);
        checkoutUrl.searchParams.set('client_reference_id', spaceId);
        return json({
          configured: true,
          url: checkoutUrl.toString(),
          priceJpy: PRO_PRICE_JPY,
          devMockEnabled: env.DEV_ALLOW_PRO_MOCK === 'true',
        });
      }

      // POST /api/spaces/:spaceId/pro-activate-dev (Local/staging verification only)
      if (request.method === 'POST' && subPath === 'pro-activate-dev') {
        if (env.DEV_ALLOW_PRO_MOCK !== 'true') {
          return errorJson('Not available in production', 403, 'FORBIDDEN');
        }
        if (session.role !== 'creator') {
          return errorJson('作成者のみ実行できます', 403, 'FORBIDDEN');
        }
        const now = Date.now();
        const viewToken = spaceState.view_only_token || randomId(16);
        await env.DB.prepare(
          `UPDATE spaces
           SET is_pro = 1, pro_activated_at = ?, stripe_session_id = ?, view_only_token = ?, updated_at = ?
           WHERE id = ?`
        )
          .bind(now, `dev_mock_${randomId(8)}`, viewToken, now, spaceId)
          .run();

        ctx.waitUntil(
          broadcastToRoom(env, spaceId, {
            type: 'SPACE_PRO_UPDATED',
            payload: { isPro: true },
            ts: now,
          })
        );

        return json({ isPro: true, viewOnlyToken: viewToken });
      }

      // POST /api/spaces/:spaceId/view-token (Creator & Pro only: generate or rotate read-only link)
      if (request.method === 'POST' && subPath === 'view-token') {
        if (session.role !== 'creator') {
          return errorJson('閲覧専用リンクの発行は作成者のみ実行できます', 403, 'FORBIDDEN');
        }
        if (!isPro) {
          return errorJson(
            `閲覧専用URLの発行はプロプラン（${PRO_PRICE_JPY}円・1回買い切り）の機能です`,
            403,
            'PRO_REQUIRED'
          );
        }
        const body = (await request.json().catch(() => ({}))) as { rotate?: boolean };
        const shouldRotate = body.rotate === true || !spaceState.view_only_token;
        const nextToken = shouldRotate ? randomId(16) : spaceState.view_only_token!;
        if (shouldRotate) {
          const now = Date.now();
          await env.DB.prepare(
            'UPDATE spaces SET view_only_token = ?, updated_at = ? WHERE id = ?'
          )
            .bind(nextToken, now, spaceId)
            .run();
        }
        return json({ viewOnlyToken: nextToken });
      }

      // WebSocket upgrade
      if (request.method === 'GET' && subPath === 'ws') {
        const id = env.SPACE_ROOM.idFromName(spaceId);
        const stub = env.SPACE_ROOM.get(id);
        const wsUrl = new URL(request.url);
        wsUrl.searchParams.set('name', session.displayName);
        return stub.fetch(new Request(wsUrl.toString(), request));
      }

      // POST /api/spaces/:spaceId/rotate-pin (Creator only)
      if (request.method === 'POST' && subPath === 'rotate-pin') {
        if (session.role !== 'creator') {
          return errorJson('合言葉の変更は作成者のみ実行できます', 403, 'FORBIDDEN');
        }
        const body = (await request.json()) as { newPin?: string };
        const newPin = (body.newPin || '').trim();
        if (newPin.length < 4 || newPin.length > 32) {
          return errorJson('新しい合言葉は4〜32文字で設定してください', 400);
        }

        const now = Date.now();
        const hashed = await hashSecret(newPin);
        const updated = await env.DB.prepare(
          `UPDATE spaces
           SET pin_hash = ?, pin_salt = ?, token_version = token_version + 1, updated_at = ?
           WHERE id = ?
           RETURNING token_version`
        )
          .bind(hashed.hash, hashed.salt, now, spaceId)
          .first<{ token_version: number }>();

        const newTokenVersion = updated?.token_version ?? session.tokenVersion + 1;

        ctx.waitUntil(
          broadcastToRoom(env, spaceId, {
            type: 'SESSION_REVOKED',
            ts: now,
          })
        );

        const newToken = await signSessionToken(
          {
            spaceId,
            role: 'creator',
            displayName: session.displayName,
            tokenVersion: newTokenVersion,
          },
          getSecret(env)
        );

        return json({ token: newToken, tokenVersion: newTokenVersion });
      }

      // GET /api/spaces/:spaceId/sync
      if (request.method === 'GET' && subPath === 'sync') {
        const space = await env.DB.prepare(
          'SELECT id, name, is_pro, view_only_token FROM spaces WHERE id = ?'
        )
          .bind(spaceId)
          .first<{ id: string; name: string; is_pro: number; view_only_token: string | null }>();

        const calResult = await env.DB.prepare(
          'SELECT * FROM calendars WHERE space_id = ? ORDER BY sort_order ASC, updated_at ASC'
        )
          .bind(spaceId)
          .all<Record<string, unknown>>();

        const activeEventsResult = await env.DB.prepare(
          'SELECT * FROM events WHERE space_id = ? AND deleted_at IS NULL'
        )
          .bind(spaceId)
          .all<Record<string, unknown>>();

        const trashRetentionCutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
        const trashResult = await env.DB.prepare(
          'SELECT * FROM events WHERE space_id = ? AND deleted_at IS NOT NULL AND deleted_at >= ? ORDER BY deleted_at DESC LIMIT 50'
        )
          .bind(spaceId, trashRetentionCutoff)
          .all<Record<string, unknown>>();

        return json({
          space: space
            ? {
                id: space.id,
                name: space.name,
                role: session.role,
                displayName: session.displayName,
                isPro: space.is_pro === 1,
                viewOnlyToken:
                  session.role === 'creator' && space.is_pro === 1 ? space.view_only_token : null,
              }
            : null,
          calendars: (calResult.results || []).map(mapCalendarRow),
          events: (activeEventsResult.results || []).map(mapEventRow),
          trashEvents: isViewer ? [] : (trashResult.results || []).map(mapEventRow),
          serverTime: Date.now(),
        });
      }

      // POST /api/spaces/:spaceId/calendars
      if (request.method === 'POST' && subPath === 'calendars') {
        if (isViewer) {
          return errorJson('閲覧専用リンクのためカテゴリーを追加できません', 403, 'READ_ONLY');
        }
        const body = (await request.json()) as {
          summary?: string;
          backgroundColor?: string;
          foregroundColor?: string;
          customTextColor?: string;
        };
        const summary = (body.summary || '').trim();
        if (!summary || summary.length > 40) {
          return errorJson('カテゴリー名（1〜40文字）を入力してください', 400);
        }

        const countRow = await env.DB.prepare(
          'SELECT COUNT(*) as cnt FROM calendars WHERE space_id = ?'
        )
          .bind(spaceId)
          .first<{ cnt: number }>();

        const currentCount = countRow?.cnt ?? 0;
        if (!isPro && currentCount >= FREE_MAX_CATEGORIES) {
          return errorJson(
            `無料プランはカテゴリー${FREE_MAX_CATEGORIES}つまでです。プロプラン（${PRO_PRICE_JPY}円・1回買い切り）で無制限に追加できます`,
            403,
            'PRO_REQUIRED'
          );
        }

        const sortOrder = currentCount;
        const fallbackColor = DEFAULT_CALENDAR_COLORS[sortOrder % DEFAULT_CALENDAR_COLORS.length];
        const calId = `cal_${randomId(8)}`;
        const now = Date.now();

        // Free plan uses fixed 2 distinct colors for clean side-by-side comparison; Pro allows custom colors
        const bg = isPro ? body.backgroundColor || fallbackColor.bg : fallbackColor.bg;
        const fg = isPro ? body.foregroundColor || fallbackColor.fg : fallbackColor.fg;
        const customText = isPro ? body.customTextColor || null : null;

        await env.DB.prepare(
          `INSERT INTO calendars (id, space_id, summary, background_color, foreground_color, custom_text_color, is_locked, sort_order, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
        )
          .bind(calId, spaceId, summary, bg, fg, customText, sortOrder, now)
          .run();

        const calendar = {
          id: calId,
          spaceId,
          summary,
          backgroundColor: bg,
          foregroundColor: fg,
          customTextColor: customText || undefined,
          isLocked: false,
          sortOrder,
          updatedAt: now,
        };

        ctx.waitUntil(
          broadcastToRoom(env, spaceId, {
            type: 'CALENDAR_UPSERT',
            payload: calendar,
            actorName: session.displayName,
            ts: now,
          })
        );

        return json({ calendar }, 201);
      }

      // PATCH / DELETE /api/spaces/:spaceId/calendars/:calId
      const calMatch = subPath.match(/^calendars\/([A-Za-z0-9_-]+)$/);
      if (calMatch) {
        const calId = calMatch[1];
        const existing = await env.DB.prepare(
          'SELECT * FROM calendars WHERE id = ? AND space_id = ?'
        )
          .bind(calId, spaceId)
          .first<Record<string, unknown>>();

        if (!existing) {
          return errorJson('カレンダーが見つかりません', 404);
        }

        if (request.method === 'PATCH') {
          if (isViewer) {
            return errorJson('閲覧専用リンクのためカテゴリーを編集できません', 403, 'READ_ONLY');
          }
          const body = (await request.json()) as {
            summary?: string;
            backgroundColor?: string;
            foregroundColor?: string;
            customTextColor?: string | null;
            isLocked?: boolean;
          };

          if (typeof body.isLocked === 'boolean' && session.role !== 'creator') {
            return errorJson('閲覧ロックの切り替えは作成者のみ可能です', 403, 'FORBIDDEN');
          }
          if (Number(existing.is_locked) === 1 && session.role !== 'creator') {
            return errorJson('このカテゴリーは閲覧専用にロックされています', 403, 'CALENDAR_LOCKED');
          }

          const isChangingColor =
            (body.backgroundColor !== undefined &&
              body.backgroundColor !== String(existing.background_color)) ||
            (body.foregroundColor !== undefined &&
              body.foregroundColor !== String(existing.foreground_color)) ||
            (body.customTextColor !== undefined &&
              body.customTextColor !== (existing.custom_text_color as string | null));

          if (!isPro && isChangingColor) {
            return errorJson(
              `色のカスタマイズはプロプラン（${PRO_PRICE_JPY}円・1回買い切り）の機能です`,
              403,
              'PRO_REQUIRED'
            );
          }

          const now = Date.now();
          const summary = body.summary !== undefined ? body.summary.trim() : String(existing.summary);
          const bg = body.backgroundColor ?? String(existing.background_color);
          const fg = body.foregroundColor ?? String(existing.foreground_color);
          const customText =
            body.customTextColor === null
              ? null
              : body.customTextColor ?? (existing.custom_text_color as string | null);
          const isLocked =
            typeof body.isLocked === 'boolean'
              ? body.isLocked
                ? 1
                : 0
              : Number(existing.is_locked);

          await env.DB.prepare(
            `UPDATE calendars
             SET summary = ?, background_color = ?, foreground_color = ?, custom_text_color = ?, is_locked = ?, updated_at = ?
             WHERE id = ? AND space_id = ?`
          )
            .bind(summary, bg, fg, customText, isLocked, now, calId, spaceId)
            .run();

          const calendar = {
            id: calId,
            spaceId,
            summary,
            backgroundColor: bg,
            foregroundColor: fg,
            customTextColor: customText || undefined,
            isLocked: isLocked === 1,
            sortOrder: Number(existing.sort_order ?? 0),
            updatedAt: now,
          };

          ctx.waitUntil(
            broadcastToRoom(env, spaceId, {
              type: 'CALENDAR_UPSERT',
              payload: calendar,
              actorName: session.displayName,
              ts: now,
            })
          );

          return json({ calendar });
        }

        if (request.method === 'DELETE') {
          if (session.role !== 'creator') {
            return errorJson('カレンダーの削除は作成者のみ可能です', 403, 'FORBIDDEN');
          }
          const countRow = await env.DB.prepare(
            'SELECT COUNT(*) as cnt FROM calendars WHERE space_id = ?'
          )
            .bind(spaceId)
            .first<{ cnt: number }>();

          if ((countRow?.cnt ?? 0) <= 1) {
            return errorJson('最後の1つのカレンダーは削除できません', 400);
          }

          await env.DB.batch([
            env.DB.prepare('DELETE FROM events WHERE calendar_id = ? AND space_id = ?').bind(
              calId,
              spaceId
            ),
            env.DB.prepare('DELETE FROM calendars WHERE id = ? AND space_id = ?').bind(
              calId,
              spaceId
            ),
          ]);

          ctx.waitUntil(
            broadcastToRoom(env, spaceId, {
              type: 'CALENDAR_DELETE',
              payload: { id: calId },
              actorName: session.displayName,
              ts: Date.now(),
            })
          );

          return json({ ok: true });
        }
      }

      // POST /api/spaces/:spaceId/events
      if (request.method === 'POST' && subPath === 'events') {
        if (isViewer) {
          return errorJson('閲覧専用リンクのため予定を追加できません', 403, 'READ_ONLY');
        }
        const body = (await request.json()) as {
          id?: string;
          calendarId?: string;
          summary?: string;
          description?: string;
          location?: string;
          start?: { date?: string; dateTime?: string };
          end?: { date?: string; dateTime?: string };
          isAllDay?: boolean;
          backgroundColor?: string;
          foregroundColor?: string;
          customTextColor?: string;
        };

        const calendarId = body.calendarId || '';
        const cal = await env.DB.prepare(
          'SELECT id, is_locked, background_color FROM calendars WHERE id = ? AND space_id = ?'
        )
          .bind(calendarId, spaceId)
          .first<{ id: string; is_locked: number; background_color: string }>();

        if (!cal) {
          return errorJson('対象のカテゴリーが見つかりません', 404);
        }
        if (cal.is_locked === 1 && session.role !== 'creator') {
          return errorJson('このカテゴリーは閲覧専用のため編集できません', 403, 'CALENDAR_LOCKED');
        }

        const eventCountRow = await env.DB.prepare(
          'SELECT COUNT(*) as cnt FROM events WHERE space_id = ? AND deleted_at IS NULL'
        )
          .bind(spaceId)
          .first<{ cnt: number }>();
        const maxEvents = isPro ? PRO_MAX_EVENTS : FREE_MAX_EVENTS;
        if ((eventCountRow?.cnt ?? 0) >= maxEvents) {
          return errorJson(
            `予定件数の上限（${maxEvents.toLocaleString()}件）に達しました`,
            403,
            'EVENT_LIMIT_REACHED'
          );
        }

        const summary = (body.summary || '').trim();
        if (!summary) {
          return errorJson('予定のタイトルを入力してください', 400);
        }

        const eventId =
          body.id && !body.id.startsWith('event-') ? body.id : `evt_${randomId(10)}`;
        const now = Date.now();
        const isAllDay = body.isAllDay || !!body.start?.date ? 1 : 0;

        // Free plan uses category standard color; Pro allows custom event background/text colors
        const effectiveBg = isPro ? body.backgroundColor || null : cal.background_color;
        const effectiveFg = isPro ? body.foregroundColor || null : null;
        const effectiveCustomText = isPro ? body.customTextColor || null : null;

        await env.DB.prepare(
          `INSERT INTO events (
            id, space_id, calendar_id, summary, description, location,
            start_date, start_datetime, end_date, end_datetime, is_all_day,
            background_color, foreground_color, custom_text_color,
            created_by_name, updated_by_name, deleted_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
        )
          .bind(
            eventId,
            spaceId,
            calendarId,
            summary.slice(0, 200),
            body.description ? body.description.slice(0, 4000) : null,
            body.location ? body.location.slice(0, 500) : null,
            body.start?.date || null,
            body.start?.dateTime || null,
            body.end?.date || null,
            body.end?.dateTime || null,
            isAllDay,
            effectiveBg,
            effectiveFg,
            effectiveCustomText,
            session.displayName,
            session.displayName,
            now
          )
          .run();

        const created = await env.DB.prepare('SELECT * FROM events WHERE id = ?')
          .bind(eventId)
          .first<Record<string, unknown>>();
        const mapped = created ? mapEventRow(created) : null;

        ctx.waitUntil(
          broadcastToRoom(env, spaceId, {
            type: 'EVENT_UPSERT',
            payload: mapped,
            actorName: session.displayName,
            ts: now,
          })
        );

        return json({ event: mapped }, 201);
      }

      // POST /api/spaces/:spaceId/events/:eventId/restore
      const restoreMatch = subPath.match(/^events\/([A-Za-z0-9_-]+)\/restore$/);
      if (request.method === 'POST' && restoreMatch) {
        if (isViewer) {
          return errorJson('閲覧専用リンクのため予定を復元できません', 403, 'READ_ONLY');
        }
        const eventId = restoreMatch[1];
        const existing = await env.DB.prepare(
          'SELECT e.*, c.is_locked FROM events e JOIN calendars c ON e.calendar_id = c.id WHERE e.id = ? AND e.space_id = ?'
        )
          .bind(eventId, spaceId)
          .first<Record<string, unknown>>();

        if (!existing) {
          return errorJson('予定が見つかりません', 404);
        }
        if (Number(existing.is_locked) === 1 && session.role !== 'creator') {
          return errorJson('閲覧専用カレンダーの予定は復元できません', 403, 'CALENDAR_LOCKED');
        }

        const now = Date.now();
        await env.DB.prepare(
          'UPDATE events SET deleted_at = NULL, updated_by_name = ?, updated_at = ? WHERE id = ? AND space_id = ?'
        )
          .bind(session.displayName, now, eventId, spaceId)
          .run();

        const restored = await env.DB.prepare('SELECT * FROM events WHERE id = ?')
          .bind(eventId)
          .first<Record<string, unknown>>();
        const mapped = restored ? mapEventRow(restored) : null;

        ctx.waitUntil(
          broadcastToRoom(env, spaceId, {
            type: 'EVENT_UPSERT',
            payload: mapped,
            actorName: session.displayName,
            ts: now,
          })
        );

        return json({ event: mapped });
      }

      // PATCH / DELETE /api/spaces/:spaceId/events/:eventId
      const eventMatch = subPath.match(/^events\/([A-Za-z0-9_-]+)$/);
      if (eventMatch) {
        if (isViewer) {
          return errorJson('閲覧専用リンクのため予定を編集・削除できません', 403, 'READ_ONLY');
        }
        const eventId = eventMatch[1];
        const existing = await env.DB.prepare(
          'SELECT e.*, c.is_locked, c.background_color as cal_bg_color FROM events e JOIN calendars c ON e.calendar_id = c.id WHERE e.id = ? AND e.space_id = ?'
        )
          .bind(eventId, spaceId)
          .first<Record<string, unknown>>();

        if (!existing) {
          return errorJson('予定が見つかりません', 404);
        }
        if (Number(existing.is_locked) === 1 && session.role !== 'creator') {
          return errorJson('このカレンダーは閲覧専用のため編集できません', 403, 'CALENDAR_LOCKED');
        }

        if (request.method === 'PATCH') {
          const body = (await request.json()) as {
            calendarId?: string;
            summary?: string;
            description?: string | null;
            location?: string | null;
            start?: { date?: string; dateTime?: string };
            end?: { date?: string; dateTime?: string };
            isAllDay?: boolean;
            backgroundColor?: string | null;
            foregroundColor?: string | null;
            customTextColor?: string | null;
            expectedUpdatedAt?: number;
          };

          if (
            body.expectedUpdatedAt !== undefined &&
            Number(existing.updated_at) > body.expectedUpdatedAt
          ) {
            return json(
              {
                error: '他のメンバーによってこの予定が更新されています',
                code: 'CONFLICT',
                latestEvent: mapEventRow(existing),
              },
              409
            );
          }

          const targetCalId = body.calendarId ?? String(existing.calendar_id);
          let targetCalBgColor = existing.cal_bg_color as string | null;
          if (targetCalId !== String(existing.calendar_id)) {
            const targetCal = await env.DB.prepare(
              'SELECT id, is_locked, background_color FROM calendars WHERE id = ? AND space_id = ?'
            )
              .bind(targetCalId, spaceId)
              .first<{ id: string; is_locked: number; background_color: string }>();
            if (!targetCal) return errorJson('移動先カテゴリーが見つかりません', 404);
            if (targetCal.is_locked === 1 && session.role !== 'creator') {
              return errorJson('移動先カテゴリーは閲覧専用です', 403, 'CALENDAR_LOCKED');
            }
            targetCalBgColor = targetCal.background_color;
          }

          const now = Date.now();
          const isAllDay =
            body.isAllDay !== undefined
              ? body.isAllDay
                ? 1
                : 0
              : body.start?.date
              ? 1
              : body.start?.dateTime
              ? 0
              : Number(existing.is_all_day);

          const startDate =
            body.start !== undefined
              ? isAllDay === 1
                ? body.start.date || null
                : null
              : (existing.start_date as string | null);
          const startDateTime =
            body.start !== undefined
              ? isAllDay === 0
                ? body.start.dateTime || null
                : null
              : (existing.start_datetime as string | null);
          const endDate =
            body.end !== undefined
              ? isAllDay === 1
                ? body.end.date || null
                : null
              : (existing.end_date as string | null);
          const endDateTime =
            body.end !== undefined
              ? isAllDay === 0
                ? body.end.dateTime || null
                : null
              : (existing.end_datetime as string | null);

          await env.DB.prepare(
            `UPDATE events
             SET calendar_id = ?, summary = ?, description = ?, location = ?,
                 start_date = ?, start_datetime = ?, end_date = ?, end_datetime = ?,
                 is_all_day = ?, background_color = ?, foreground_color = ?, custom_text_color = ?,
                 updated_by_name = ?, updated_at = ?
             WHERE id = ? AND space_id = ?`
          )
            .bind(
              targetCalId,
              body.summary !== undefined ? body.summary.trim().slice(0, 200) : String(existing.summary),
              body.description === null
                ? null
                : body.description !== undefined
                ? body.description.slice(0, 4000)
                : (existing.description as string | null),
              body.location === null
                ? null
                : body.location !== undefined
                ? body.location.slice(0, 500)
                : (existing.location as string | null),
              startDate,
              startDateTime,
              endDate,
              endDateTime,
              isAllDay,
              isPro
                ? body.backgroundColor === null
                  ? null
                  : body.backgroundColor ?? (existing.background_color as string | null)
                : targetCalBgColor,
              isPro
                ? body.foregroundColor === null
                  ? null
                  : body.foregroundColor ?? (existing.foreground_color as string | null)
                : null,
              isPro
                ? body.customTextColor === null
                  ? null
                  : body.customTextColor ?? (existing.custom_text_color as string | null)
                : null,
              session.displayName,
              now,
              eventId,
              spaceId
            )
            .run();

          const updated = await env.DB.prepare('SELECT * FROM events WHERE id = ?')
            .bind(eventId)
            .first<Record<string, unknown>>();
          const mapped = updated ? mapEventRow(updated) : null;

          ctx.waitUntil(
            broadcastToRoom(env, spaceId, {
              type: 'EVENT_UPSERT',
              payload: mapped,
              actorName: session.displayName,
              ts: now,
            })
          );

          return json({ event: mapped });
        }

        if (request.method === 'DELETE') {
          const now = Date.now();
          await env.DB.prepare(
            'UPDATE events SET deleted_at = ?, updated_by_name = ?, updated_at = ? WHERE id = ? AND space_id = ?'
          )
            .bind(now, session.displayName, now, eventId, spaceId)
            .run();

          const deleted = await env.DB.prepare('SELECT * FROM events WHERE id = ?')
            .bind(eventId)
            .first<Record<string, unknown>>();
          const mapped = deleted ? mapEventRow(deleted) : null;

          ctx.waitUntil(
            broadcastToRoom(env, spaceId, {
              type: 'EVENT_SOFT_DELETE',
              payload: mapped,
              actorName: session.displayName,
              ts: now,
            })
          );

          return json({ ok: true, event: mapped });
        }
      }

      return errorJson('Not found', 404);
    } catch (err) {
      console.error(JSON.stringify({ level: 'error', path, message: String(err) }));
      return errorJson('サーバーエラーが発生しました', 500, 'INTERNAL_ERROR');
    }
  },
};
