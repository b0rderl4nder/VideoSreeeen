import { BLOCK_SIZE } from './cache-plan';

export interface FileRelayAuth {
  type: 'hello';
  code: string;
  member: string;
  secret: string;
  media: string;
  epoch: number;
}

export const FILE_REQUEST_ID = /^[0-9a-f-]{36}$/;
const HEADER = 36 + 64;

export function fileRelayPacket(id: string, hash: string, data: Uint8Array) {
  const packet = new Uint8Array(HEADER + data.length);
  packet.set(new TextEncoder().encode(id + hash));
  packet.set(data, HEADER);
  return packet;
}

export function readFileRelayPacket(packet: Uint8Array) {
  if (packet.length <= HEADER || packet.length > HEADER + BLOCK_SIZE) return null;
  const header = new TextDecoder().decode(packet.subarray(0, HEADER));
  const id = header.slice(0, 36),
    hash = header.slice(36);
  if (!FILE_REQUEST_ID.test(id) || !/^[0-9a-f]{64}$/.test(hash)) return null;
  return { id, hash, data: packet.subarray(HEADER) };
}
