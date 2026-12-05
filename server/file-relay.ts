import { z } from 'zod';
import { BLOCK_SIZE } from '../shared/cache-plan';
import { FILE_REQUEST_ID, readFileRelayPacket, type FileRelayAuth } from '../shared/file-relay';
import type { RelaySocket } from './broadcast-relay';
import type { Rooms } from './rooms';

const hello = z.object({
  type: z.literal('hello'),
  code: z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/),
  member: z.string().uuid(),
  secret: z.string().min(1).max(100),
  media: z.string().max(100),
  epoch: z.number().int().nonnegative(),
});
const action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ping') }),
  z.object({
    type: z.literal('get'),
    id: z.string().regex(FILE_REQUEST_ID),
    offset: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal('miss'), id: z.string().regex(FILE_REQUEST_ID) }),
]);

interface Connection {
  auth?: FileRelayAuth;
  tokens: number;
  tick: number;
}
interface Pending {
  from: RelaySocket;
  to: RelaySocket;
  length: number;
  expires: number;
}

/** One bounded request per recipient. Only authenticated live sockets see bytes. */
export class FileRelay {
  private connections = new Map<RelaySocket, Connection>();
  private pending = new Map<string, Pending>();
  private waiting = new Map<RelaySocket, string>();
  constructor(
    private rooms: Rooms,
    private now = () => Date.now(),
  ) {}
  connect(socket: RelaySocket, auth?: FileRelayAuth) {
    if (!this.connections.has(socket))
      this.connections.set(socket, { auth, tokens: 40, tick: this.now() });
  }
  private access(auth?: FileRelayAuth) {
    if (!auth) return null;
    const access = this.rooms.memberAccess(auth.code, auth.member, auth.secret);
    const media = access?.room.media;
    if (
      !access ||
      access.room.cleaned ||
      access.room.mode !== 'cache' ||
      access.room.epoch !== auth.epoch ||
      media?.id !== auth.media ||
      !media.peerFile ||
      media.peerFile.localOnly
    )
      return null;
    return { ...access, file: media.peerFile };
  }
  private send(socket: RelaySocket, message: object | Uint8Array) {
    if (socket.readyState === 1 && (socket.bufferedAmount ?? 0) <= 512 * 1024)
      socket.send(message instanceof Uint8Array ? message : JSON.stringify(message));
  }
  private finish(id: string, packet?: Uint8Array) {
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    this.waiting.delete(pending.to);
    this.send(pending.to, packet ?? { type: 'miss', id });
  }
  message(socket: RelaySocket, raw: string | Uint8Array) {
    const connection = this.connections.get(socket);
    if (!connection) return;
    const now = this.now();
    connection.tokens = Math.min(40, connection.tokens + (now - connection.tick) * 0.032);
    connection.tick = now;
    try {
      if (--connection.tokens < 0) throw Error('file relay rate limit');
      if (!connection.auth) {
        if (typeof raw !== 'string' || raw.length > 1000) throw Error('file relay authentication');
        const auth = hello.parse(JSON.parse(raw));
        if (!this.access(auth)) throw Error('file relay authentication');
        for (const [previous, value] of this.connections)
          if (value.auth?.code === auth.code && value.auth.member === auth.member) {
            this.close(previous);
            previous.close(4001, 'file connection replaced');
          }
        connection.auth = auth;
        this.send(socket, { type: 'ready' });
        return auth;
      }
      const access = this.access(connection.auth);
      if (!access) throw Error('file relay scope expired');
      for (const [id, pending] of this.pending) if (pending.expires < now) this.finish(id);
      if (typeof raw !== 'string') {
        const packet = readFileRelayPacket(raw);
        const pending = packet && this.pending.get(packet.id);
        if (!packet || !pending || pending.from !== socket) return connection.auth;
        const viewer = this.connections.get(pending.to)?.auth;
        this.finish(
          packet.id,
          packet.data.length === pending.length && this.access(viewer)?.room === access.room
            ? raw
            : undefined,
        );
        return connection.auth;
      }
      if (raw.length > 1000) throw Error('file relay control length');
      const msg = action.parse(JSON.parse(raw));
      if (msg.type === 'ping') return connection.auth;
      if (msg.type === 'miss') {
        if (this.pending.get(msg.id)?.from === socket) this.finish(msg.id);
        return connection.auth;
      }
      if (
        msg.offset % BLOCK_SIZE ||
        msg.offset >= access.file.size ||
        this.waiting.has(socket) ||
        this.pending.has(msg.id)
      ) {
        this.send(socket, { type: 'miss', id: msg.id });
        return connection.auth;
      }
      const loads = new Map<RelaySocket, number>();
      for (const p of this.pending.values()) loads.set(p.from, (loads.get(p.from) ?? 0) + 1);
      const providers = [...this.connections]
        .filter(([candidate, value]) => {
          if (
            candidate === socket ||
            candidate.readyState !== 1 ||
            (loads.get(candidate) ?? 0) >= 4
          )
            return false;
          const other = this.access(value.auth);
          return (
            other?.room === access.room &&
            other.seat.cache.state === 'ready' &&
            other.seat.cache.fingerprint === access.file.fingerprint
          );
        })
        .sort(([a], [b]) => (loads.get(a) ?? 0) - (loads.get(b) ?? 0));
      const provider = providers[0]?.[0];
      if (!provider) this.send(socket, { type: 'miss', id: msg.id });
      else {
        this.pending.set(msg.id, {
          from: provider,
          to: socket,
          length: Math.min(BLOCK_SIZE, access.file.size - msg.offset),
          expires: now + 12000,
        });
        this.waiting.set(socket, msg.id);
        this.send(provider, { type: 'read', id: msg.id, offset: msg.offset });
      }
    } catch {
      this.close(socket);
      socket.close(4003, 'file relay unavailable');
    }
    return connection.auth;
  }
  close(socket: RelaySocket) {
    this.connections.delete(socket);
    for (const [id, p] of this.pending) if (p.from === socket || p.to === socket) this.finish(id);
  }
}
