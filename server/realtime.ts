import type { Response } from 'express';

/**
 * Lightweight Server-Sent Events (SSE) hub for real-time in-app notifications
 * and instant request status updates across both Customer and Owner dashboards.
 */
const clientsByUserId = new Map<number, Set<Response>>();

export interface RealtimePayload {
  type:
    | 'connected'
    | 'notification'
    | 'notifications_read'
    | 'booking_created'
    | 'booking_updated'
    | 'business_updated';
  [key: string]: unknown;
}

/**
 * Registers an authenticated SSE response stream for a given user ID.
 * Returns an unsubscribe cleanup callback to run when the client disconnects.
 */
export function registerRealtimeClient(userId: number, res: Response): () => void {
  let set = clientsByUserId.get(userId);
  if (!set) {
    set = new Set<Response>();
    clientsByUserId.set(userId, set);
  }
  set.add(res);

  // Heartbeat keep-alive keeps proxies/iframes from closing idle SSE streams
  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      cleanup();
    }
  }, 25_000);

  const cleanup = () => {
    clearInterval(keepAlive);
    const active = clientsByUserId.get(userId);
    if (active) {
      active.delete(res);
      if (active.size === 0) {
        clientsByUserId.delete(userId);
      }
    }
  };

  return cleanup;
}

/**
 * Pushes a JSON event payload immediately to all active tabs/connections for a user.
 */
export function emitRealtimeEvent(userId: number, payload: RealtimePayload): void {
  const clients = clientsByUserId.get(userId);
  if (!clients || clients.size === 0) return;

  const serialized = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of Array.from(clients)) {
    try {
      res.write(serialized);
    } catch {
      clients.delete(res);
    }
  }
}

/**
 * Broadcasts a public JSON event (e.g., updated shop operating hours) to every connected client.
 */
export function broadcastRealtimeEvent(payload: RealtimePayload): void {
  const serialized = `data: ${JSON.stringify(payload)}\n\n`;
  for (const [, clients] of clientsByUserId) {
    for (const res of Array.from(clients)) {
      try {
        res.write(serialized);
      } catch {
        clients.delete(res);
      }
    }
  }
}
