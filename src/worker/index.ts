import {
  generateRecoveryKey,
  hashSecret,
  randomId,
  SessionTokenPayload,
  sha256Hex,
  signSessionToken,
  verifySecret,
  verifySessionToken,
} from './crypto';
import { BroadcastMessage, SpaceRoom } from './spaceRoom';

export { SpaceRoom };

export interface Env {
  DB: D1Database;
  SPACE_ROOM: DurableObjectNamespace;
  ASSETS: Fetcher;
  TOKEN_SECRET?: string;
}

const DEFAULT_CALENDAR_COLORS = [
  { bg: '#039be5', fg: '#ffffff' },
  { bg: '#33b679', fg: '#ffffff' },
  { bg: '#f4511e', fg: '#ffffff' },
  { bg: '#8e24aa', fg: '#ffffff' },
];

const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60 * 1000;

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
  return env.TOKEN_SECRET || 'calhub-local-dev-secret-change-in-production';
}

function extractBearer(request: Request): string | null {
  const auth = request.headers.get('Authorization');
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const url = new URL(request.url);
  return url.searchParams.get('token');
}

async function authenticateSpaceRequest(
  request: Request,
  env: Env,
  spaceId: string
): Promise<{ session: SessionTokenPayload } | { response: Response }> {
  const token = extractBearer(request);
  if (!token) {
    return { response: errorJson('認証が必要です', 401, 'UNAUTHORIZED') };
  }
  const session = await verifySessionToken(token, getSecret(env));
  if (!session || session.spaceId !== spaceId) {
    return { response: errorJson('セッションが無効です', 401, 'INVALID_SESSION') };
  }

  const space = await env.DB.prepare('SELECT token_version FROM spaces WHERE id = ?')
    .bind(spaceId)
    .first<{ token_version: number }>();

  if (!space) {
    return { response: errorJson('共有スペースが見つかりません', 404, 'SPACE_NOT_FOUND') };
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

  return { session };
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

      // Anonymous analytics endpoint
      if (request.method === 'POST' && path === '/api/metrics') {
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
          getSecret(env)
        );

        return json(
          {
            space: { id: spaceId, name, role: 'creator', displayName },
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
        const space = await env.DB.prepare('SELECT id, name FROM spaces WHERE id = ?')
          .bind(spaceId)
          .first<{ id: string; name: string }>();
        if (!space) {
          return errorJson('共有カレンダーが見つかりません', 404, 'SPACE_NOT_FOUND');
        }
        return json({ id: space.id, name: space.name });
      }

      // POST /api/spaces/:spaceId/join
      if (request.method === 'POST' && subPath === 'join') {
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
          'SELECT id, name, pin_hash, pin_salt, token_version, failed_attempts, locked_until FROM spaces WHERE id = ?'
        )
          .bind(spaceId)
          .first<{
            id: string;
            name: string;
            pin_hash: string;
            pin_salt: string;
            token_version: number;
            failed_attempts: number;
            locked_until: number | null;
          }>();

        if (!space) {
          return errorJson('共有カレンダーが見つかりません', 404, 'SPACE_NOT_FOUND');
        }

        const now = Date.now();
        if (space.locked_until && space.locked_until > now) {
          const waitMin = Math.ceil((space.locked_until - now) / 60000);
          return errorJson(
            `合言葉の入力ミスが続いたため制限中です。約${waitMin}分後にお試しください`,
            429,
            'RATE_LIMITED'
          );
        }

        const valid = await verifySecret(pin, space.pin_salt, space.pin_hash);
        if (!valid) {
          const attempts = space.failed_attempts + 1;
          const lockedUntil = attempts >= MAX_PIN_ATTEMPTS ? now + LOCKOUT_MS : null;
          await env.DB.prepare(
            'UPDATE spaces SET failed_attempts = ?, locked_until = ? WHERE id = ?'
          )
            .bind(attempts >= MAX_PIN_ATTEMPTS ? 0 : attempts, lockedUntil, spaceId)
            .run();
          return errorJson(
            '合言葉が違うようです。共有した相手にもう一度確認してみてください',
            401,
            'INVALID_PIN'
          );
        }

        if (space.failed_attempts > 0 || space.locked_until) {
          await env.DB.prepare(
            'UPDATE spaces SET failed_attempts = 0, locked_until = NULL WHERE id = ?'
          )
            .bind(spaceId)
            .run();
        }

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
          space: { id: space.id, name: space.name, role: 'member', displayName },
          token,
        });
      }

      // POST /api/spaces/:spaceId/recover (Creator recovery key)
      if (request.method === 'POST' && subPath === 'recover') {
        const body = (await request.json()) as { recoveryKey?: string; displayName?: string };
        const recoveryKey = (body.recoveryKey || '').trim().toUpperCase();
        const displayName = (body.displayName || '').trim() || '作成者';

        const space = await env.DB.prepare(
          'SELECT id, name, recovery_hash, recovery_salt, token_version, failed_attempts, locked_until FROM spaces WHERE id = ?'
        )
          .bind(spaceId)
          .first<{
            id: string;
            name: string;
            recovery_hash: string;
            recovery_salt: string;
            token_version: number;
            failed_attempts: number;
            locked_until: number | null;
          }>();

        if (!space) {
          return errorJson('共有カレンダーが見つかりません', 404, 'SPACE_NOT_FOUND');
        }

        const now = Date.now();
        if (space.locked_until && space.locked_until > now) {
          return errorJson('試行回数制限中です。しばらく待ってから再度お試しください', 429);
        }

        const valid = await verifySecret(recoveryKey, space.recovery_salt, space.recovery_hash);
        if (!valid) {
          const attempts = space.failed_attempts + 1;
          const lockedUntil = attempts >= MAX_PIN_ATTEMPTS ? now + LOCKOUT_MS : null;
          await env.DB.prepare(
            'UPDATE spaces SET failed_attempts = ?, locked_until = ? WHERE id = ?'
          )
            .bind(attempts >= MAX_PIN_ATTEMPTS ? 0 : attempts, lockedUntil, spaceId)
            .run();
          return errorJson('管理者復旧キーが一致しません', 401, 'INVALID_RECOVERY_KEY');
        }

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
          space: { id: space.id, name: space.name, role: 'creator', displayName },
          token,
        });
      }

      // All endpoints below require valid space session token
      const auth = await authenticateSpaceRequest(request, env, spaceId);
      if ('response' in auth) {
        return auth.response;
      }
      const { session } = auth;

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
        const space = await env.DB.prepare('SELECT id, name FROM spaces WHERE id = ?')
          .bind(spaceId)
          .first<{ id: string; name: string }>();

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
          space: space ? { ...space, role: session.role, displayName: session.displayName } : null,
          calendars: (calResult.results || []).map(mapCalendarRow),
          events: (activeEventsResult.results || []).map(mapEventRow),
          trashEvents: (trashResult.results || []).map(mapEventRow),
          serverTime: Date.now(),
        });
      }

      // POST /api/spaces/:spaceId/calendars
      if (request.method === 'POST' && subPath === 'calendars') {
        const body = (await request.json()) as {
          summary?: string;
          backgroundColor?: string;
          foregroundColor?: string;
          customTextColor?: string;
        };
        const summary = (body.summary || '').trim();
        if (!summary || summary.length > 40) {
          return errorJson('カレンダー名（1〜40文字）を入力してください', 400);
        }

        const countRow = await env.DB.prepare(
          'SELECT COUNT(*) as cnt FROM calendars WHERE space_id = ?'
        )
          .bind(spaceId)
          .first<{ cnt: number }>();

        const sortOrder = countRow?.cnt ?? 0;
        const fallbackColor = DEFAULT_CALENDAR_COLORS[sortOrder % DEFAULT_CALENDAR_COLORS.length];
        const calId = `cal_${randomId(8)}`;
        const now = Date.now();

        const bg = body.backgroundColor || fallbackColor.bg;
        const fg = body.foregroundColor || fallbackColor.fg;

        await env.DB.prepare(
          `INSERT INTO calendars (id, space_id, summary, background_color, foreground_color, custom_text_color, is_locked, sort_order, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
        )
          .bind(calId, spaceId, summary, bg, fg, body.customTextColor || null, sortOrder, now)
          .run();

        const calendar = {
          id: calId,
          spaceId,
          summary,
          backgroundColor: bg,
          foregroundColor: fg,
          customTextColor: body.customTextColor,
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
            return errorJson('このカレンダーは閲覧専用にロックされています', 403, 'CALENDAR_LOCKED');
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
          'SELECT id, is_locked FROM calendars WHERE id = ? AND space_id = ?'
        )
          .bind(calendarId, spaceId)
          .first<{ id: string; is_locked: number }>();

        if (!cal) {
          return errorJson('対象のカレンダーが見つかりません', 404);
        }
        if (cal.is_locked === 1 && session.role !== 'creator') {
          return errorJson('このカレンダーは閲覧専用のため編集できません', 403, 'CALENDAR_LOCKED');
        }

        const summary = (body.summary || '').trim();
        if (!summary) {
          return errorJson('予定のタイトルを入力してください', 400);
        }

        const eventId =
          body.id && !body.id.startsWith('event-') ? body.id : `evt_${randomId(10)}`;
        const now = Date.now();
        const isAllDay = body.isAllDay || !!body.start?.date ? 1 : 0;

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
            body.backgroundColor || null,
            body.foregroundColor || null,
            body.customTextColor || null,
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
        const eventId = eventMatch[1];
        const existing = await env.DB.prepare(
          'SELECT e.*, c.is_locked FROM events e JOIN calendars c ON e.calendar_id = c.id WHERE e.id = ? AND e.space_id = ?'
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
          if (targetCalId !== String(existing.calendar_id)) {
            const targetCal = await env.DB.prepare(
              'SELECT id, is_locked FROM calendars WHERE id = ? AND space_id = ?'
            )
              .bind(targetCalId, spaceId)
              .first<{ id: string; is_locked: number }>();
            if (!targetCal) return errorJson('移動先カレンダーが見つかりません', 404);
            if (targetCal.is_locked === 1 && session.role !== 'creator') {
              return errorJson('移動先カレンダーは閲覧専用です', 403, 'CALENDAR_LOCKED');
            }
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
              body.backgroundColor === null
                ? null
                : body.backgroundColor ?? (existing.background_color as string | null),
              body.foregroundColor === null
                ? null
                : body.foregroundColor ?? (existing.foreground_color as string | null),
              body.customTextColor === null
                ? null
                : body.customTextColor ?? (existing.custom_text_color as string | null),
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
