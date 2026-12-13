import { DurableObject } from 'cloudflare:workers';

export interface BroadcastMessage {
  type:
    | 'EVENT_UPSERT'
    | 'EVENT_SOFT_DELETE'
    | 'CALENDAR_UPSERT'
    | 'CALENDAR_DELETE'
    | 'SESSION_REVOKED'
    | 'SPACE_PRO_UPDATED';
  payload?: unknown;
  actorName?: string;
  ts: number;
}

export class SpaceRoom extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      const displayName = url.searchParams.get('name') || 'メンバー';

      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ displayName });

      return new Response(null, { status: 101, webSocket: client });
    }

    if (request.method === 'POST' && url.pathname === '/broadcast') {
      const message = (await request.json()) as BroadcastMessage;
      const serialized = JSON.stringify(message);
      const sockets = this.ctx.getWebSockets();

      for (const ws of sockets) {
        try {
          ws.send(serialized);
          if (message.type === 'SESSION_REVOKED') {
            ws.close(4001, 'Session revoked by PIN rotation');
          }
        } catch {
          // Ignore broken sockets
        }
      }

      return new Response(JSON.stringify({ delivered: sockets.length }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message === 'string' && message === 'ping') {
      try {
        ws.send('pong');
      } catch {
        // ignore
      }
    }
  }

  async webSocketClose(): Promise<void> {
    // Hibernation API manages cleanup automatically
  }

  async webSocketError(): Promise<void> {
    // Ignore socket errors
  }
}
