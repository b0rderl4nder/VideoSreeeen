import {
  FILE_REQUEST_ID,
  fileRelayPacket,
  readFileRelayPacket,
  type FileRelayAuth,
} from '../shared/file-relay';
import { hexDigest, type RoomPeers } from './peers';

export class FileRelayClient {
  private socket?: WebSocket;
  private heartbeat?: ReturnType<typeof setInterval>;
  private scope = '';
  private auth?: FileRelayAuth;
  private server = '';
  private ready?: Promise<boolean>;
  private finishReady?: (ready: boolean) => void;
  private pending?: { id: string; finish: (data: Uint8Array | null) => void };
  private reconnectAt = 0;
  receivedBytes = 0;
  trying = false;
  constructor(private peers: RoomPeers) {}

  configure(auth: FileRelayAuth | undefined, server: string) {
    const scope = auth ? `${server}:${auth.code}:${auth.media}:${auth.epoch}:${auth.member}` : '';
    if (scope !== this.scope) {
      this.close();
      this.scope = scope;
      this.receivedBytes = 0;
      this.reconnectAt = 0;
    }
    this.auth = auth;
    this.server = server;
    if (auth) this.open();
  }
  get enabled() {
    return !!this.auth;
  }
  private open() {
    const auth = this.auth;
    if (!auth || this.socket || Date.now() < this.reconnectAt) return;
    const socket = new WebSocket(
      this.server.replace(/^http/, 'ws') + '/file-relay?room=' + auth.code,
    );
    this.socket = socket;
    socket.binaryType = 'arraybuffer';
    this.ready = new Promise((resolve) => (this.finishReady = resolve));
    socket.onopen = () => {
      socket.send(JSON.stringify(auth));
      this.heartbeat = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send('{"type":"ping"}');
      }, 10000);
    };
    socket.onmessage = (event) => {
      if (socket !== this.socket) return;
      if (event.data instanceof ArrayBuffer) {
        const packet = readFileRelayPacket(new Uint8Array(event.data));
        const pending = this.pending;
        if (packet && pending && packet.id === pending.id)
          void hexDigest(packet.data)
            .then((hash) => {
              if (pending === this.pending)
                pending.finish(hash === packet.hash ? packet.data : null);
            })
            .catch(() => pending.finish(null));
        return;
      }
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type === 'ready') this.finishReady?.(true);
      else if (message.type === 'miss' && this.pending?.id === message.id)
        this.pending?.finish(null);
      else if (
        message.type === 'read' &&
        FILE_REQUEST_ID.test(message.id) &&
        Number.isSafeInteger(message.offset)
      ) {
        void this.peers
          .readVerifiedBlock(message.offset)
          .then((block) => {
            if (socket !== this.socket || socket.readyState !== WebSocket.OPEN) return;
            if (block && socket.bufferedAmount < 512 * 1024)
              socket.send(fileRelayPacket(message.id, block.hash, block.data));
            else socket.send(JSON.stringify({ type: 'miss', id: message.id }));
          })
          .catch(() => {
            if (socket.readyState === WebSocket.OPEN)
              socket.send(JSON.stringify({ type: 'miss', id: message.id }));
          });
      }
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.reconnectAt = Date.now() + 1000;
      this.close();
    };
  }
  async get(offset: number, signal: AbortSignal) {
    if (!this.auth || this.pending || this.trying) return null;
    this.trying = true;
    try {
      this.open();
      const socket = this.socket,
        ready = this.ready;
      if (!socket || !ready) return null;
      const timeout = AbortSignal.any([signal, AbortSignal.timeout(10000)]);
      return await new Promise<Uint8Array | null>((resolve) => {
        const id = crypto.randomUUID();
        const finish = (data: Uint8Array | null) => {
          timeout.removeEventListener('abort', abort);
          if (this.pending?.id === id) this.pending = undefined;
          if (data) this.receivedBytes += data.length;
          resolve(data);
        };
        const abort = () => finish(null);
        timeout.addEventListener('abort', abort, { once: true });
        void ready
          .then((authenticated) => {
            if (
              !authenticated ||
              timeout.aborted ||
              socket !== this.socket ||
              socket.readyState !== WebSocket.OPEN
            )
              return finish(null);
            this.pending = { id, finish };
            socket.send(JSON.stringify({ type: 'get', id, offset }));
          })
          .catch(() => finish(null));
      });
    } finally {
      this.trying = false;
    }
  }
  private close() {
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
    clearInterval(this.heartbeat);
    this.finishReady?.(false);
    this.finishReady = undefined;
    this.ready = undefined;
    this.pending?.finish(null);
  }
}
