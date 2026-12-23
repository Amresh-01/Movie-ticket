import { ipKeyGenerator } from 'express-rate-limit';
import type { RequestHandler, Response } from 'express';
import db from '../utils/db';
import { availability } from './availability';

interface Channel {
  clients: Set<Response>;
  snapshot?: string;
  timer?: NodeJS.Timeout;
  heartbeat: number;
}

const channels = new Map<string, Channel>();
let connections = 0;
const byAddress = new Map<string, number>();

function send(client: Response, message: 'ready' | 'changed' | 'ping') {
  if (!client.destroyed && !client.writableEnded && !client.write('data: ' + message + '\n\n')) {
    client.destroy();
  }
}

// One read loop per watched show per process, including changes made by other workers.
async function observe(id: string, channel: Channel) {
  try {
    const seats = await db.showSeat.findMany({
      where: { showId: id }, orderBy: { id: 'asc' },
      select: { id: true, bookingId: true, heldBookingId: true, heldUntil: true },
    });
    if (channels.get(id) !== channel) return;
    if (!seats.length) {
      for (const client of channel.clients) {
        if (channel.snapshot) send(client, 'changed');
        else client.status(404);
        client.end();
      }
      return;
    }
    const now = new Date();
    const snapshot = JSON.stringify(seats.map(seat => {
      const state = availability(seat, now);
      return [seat.id, state, state === 'HELD' ? seat.heldBookingId : null];
    }));
    const event = !channel.snapshot ? 'ready' : snapshot !== channel.snapshot ? 'changed' : 'ping';
    channel.snapshot = snapshot;
    if (event !== 'ping' || Date.now() >= channel.heartbeat) {
      for (const client of channel.clients) send(client, event);
      channel.heartbeat = Date.now() + 12000;
    }
    if (channel.clients.size) channel.timer = setTimeout(() => void observe(id, channel), 1500);
  } catch {
    for (const client of channel.clients) client.end();
  }
}

export const streamSeats: RequestHandler = (req, res) => {
  const id = req.params.id;
  const address = ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? '0.0.0.0');
  const active = byAddress.get(address) ?? 0;
  if (active >= 8) {
    res.status(429).end();
    return;
  }
  const existing = channels.get(id);
  if (connections >= 1000 || (!existing && channels.size >= 64)) {
    res.status(503).end();
    return;
  }
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });
  const channel: Channel = existing ?? { clients: new Set<Response>(), heartbeat: 0 };
  channels.set(id, channel);
  channel.clients.add(res);
  connections++;
  byAddress.set(address, active + 1);
  res.once('close', () => {
    connections--;
    const remaining = (byAddress.get(address) ?? 1) - 1;
    if (remaining) byAddress.set(address, remaining);
    else byAddress.delete(address);
    channel.clients.delete(res);
    if (!channel.clients.size) {
      clearTimeout(channel.timer);
      channels.delete(id);
    }
  });
  if (!existing) void observe(id, channel);
  else if (existing.snapshot) send(res, 'ready');
};
