import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { FileRelay } from '../server/file-relay';
import { Rooms } from '../server/rooms';
import { fileRelayPacket } from '../shared/file-relay';

class Socket {
  readyState = 1;
  messages: Array<string | Uint8Array> = [];
  send(data: string | Uint8Array) {
    this.messages.push(data);
  }
  close() {
    this.readyState = 3;
  }
}

test('file relay accepts only the authorized provider and drops pending blocks on a media change', () => {
  const rooms = new Rooms();
  const { room, seat: host } = rooms.create('Host', new Socket());
  const guest = rooms.join(`${room.code}:${room.token}`, 'Guest', new Socket()).seat;
  host.peerFileSupported = guest.peerFileSupported = true;
  const fingerprint = 'a'.repeat(64),
    bytes = new Uint8Array([1, 2, 3]);
  const share = () =>
    rooms.act(room, host, {
      type: 'media',
      op: randomUUID(),
      base: room.revision,
      media: {
        title: 'Fixture',
        provider: 'local',
        url: `https://videosreeeen.local/file/${randomUUID()}`,
        duration: 10,
        peerFile: { size: bytes.length, fingerprint },
      },
    });
  share();
  rooms.act(room, host, {
    type: 'cache',
    epoch: room.epoch,
    mediaId: room.media!.id,
    state: 'ready',
    bytes: bytes.length,
    progress: 1,
    fingerprint,
  });
  const relay = new FileRelay(rooms);
  const source = new Socket(),
    viewer = new Socket(),
    rejected = new Socket();
  const auth = (socket: Socket, member: typeof host, epoch = room.epoch) => {
    relay.connect(socket);
    relay.message(
      socket,
      JSON.stringify({
        type: 'hello',
        code: room.code,
        media: room.media!.id,
        epoch,
        member: member.id,
        secret: member.resume,
      }),
    );
  };
  auth(source, host);
  auth(viewer, guest);
  auth(rejected, guest, room.epoch + 1);
  assert.equal(rejected.readyState, 3);
  const request = () => {
    const id = randomUUID();
    relay.message(viewer, JSON.stringify({ type: 'get', id, offset: 0 }));
    assert.deepEqual(JSON.parse(String(source.messages.at(-1))), { type: 'read', id, offset: 0 });
    return fileRelayPacket(id, fingerprint, bytes);
  };
  const valid = request();
  relay.message(viewer, valid);
  assert.equal(viewer.messages.length, 1);
  relay.message(source, valid);
  assert.equal(viewer.messages.at(-1), valid);
  const old = request();
  share();
  relay.message(source, old);
  assert.notEqual(viewer.messages.at(-1), old);
  assert.equal(source.readyState, 3);
});
