import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { chromium, type Page } from 'playwright';
import { createApp } from '../server/index';
import { choosePlayback, closeInvitation } from './room-ui';

type IterableDirectory = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };

const fixture = process.argv[2] ?? '.local/cache-window-fixture.mp4';
const original = await readFile(fixture);
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const app = createApp();
app.server.listen(0, '127.0.0.1');
await once(app.server, 'listening');
const origin =
  process.env.VS_PUBLIC_URL || `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
const browser = await chromium.launch({
  ...(process.platform === 'win32' ? { channel: 'msedge' } : {}),
  args: ['--mute-audio'],
});
const cacheHashes = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    let jobs: FileSystemDirectoryHandle;
    try {
      jobs = await root.getDirectoryHandle('videosreeeen-disk');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return [];
      throw error;
    }
    const hashes: string[] = [];
    for await (const entry of (jobs as IterableDirectory).values()) {
      if (entry.kind !== 'directory') continue;
      const file = await (
        await (entry as FileSystemDirectoryHandle).getFileHandle('video.mp4')
      ).getFile();
      const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      hashes.push(
        Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(''),
      );
    }
    return hashes;
  });
try {
  const host = await browser.newPage();
  const guest = await browser.newPage();
  const closeChannel = process.env.VS_TEST_PEER_CHANNEL_CLOSE === '1';
  await host.addInitScript(`
    window.__welcomes = 0;
    WebSocket = new Proxy(WebSocket, { construct(target, args) {
      const socket = Reflect.construct(target, args);
      if (new URL(args[0], location.href).pathname === '/ws') {
        window.__roomSocket = socket;
        socket.addEventListener('message', (event) => {
          if (JSON.parse(event.data).type === 'welcome') window.__welcomes++;
        });
      }
      return socket;
    }});
  `);
  await guest.addInitScript(`
    const originalSend = RTCDataChannel.prototype.send;
    window.__offsets = [];
    window.__allowOtherBlocks = false;
    RTCDataChannel.prototype.send = function (data) {
      if (this.label === 'cache' && typeof data === 'string') {
        const message = JSON.parse(data);
        if (message.type === 'get') {
          window.__cacheChannel = this;
          window.__offsets.push(message.offset);
          if (!window.__allowOtherBlocks && message.offset !== window.__offsets[0]) return;
        }
      }
      return originalSend.call(this, data);
    };
  `);
  const videoRequests: string[] = [];
  for (const page of [host, guest]) {
    page.on('request', (request) => {
      if (
        /^https?:/.test(request.url()) &&
        (request.resourceType() === 'media' || /\/cache-plan\//.test(request.url()))
      )
        videoRequests.push(request.url());
    });
  }
  await host.goto(origin);
  await host.locator('#hero-create').click();
  await host.locator('#name-input').fill('提供者');
  await host.locator('#create-button').click();
  await host.locator('#invite-dialog').waitFor();
  const invite = await host.locator('#invite-link').inputValue();
  await closeInvitation(host);
  await guest.goto(invite);
  await guest.locator('#name-input').fill('观众');
  await guest.locator('#join-button').click();
  await host.locator('#member-count').filter({ hasText: '2' }).waitFor();
  await choosePlayback(host, 'file');
  await host.locator('#peer-movie-input').setInputFiles(fixture);
  await host.locator('#cache-title').filter({ hasText: '本机已准备好' }).waitFor();
  assert.equal(await host.locator('#cache-overlay').isVisible(), true);
  await host.locator('#cache-stream').click();
  await host.locator('#welcome').waitFor();
  await guest.locator('#welcome').waitFor();
  await host.waitForFunction(async () => {
    const root = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle('videosreeeen-disk');
    for await (const entry of (root as IterableDirectory).values())
      if (entry.kind === 'directory') return false;
    return true;
  });
  await host.locator('#peer-movie-input').setInputFiles(fixture);
  await host.locator('#cache-title').filter({ hasText: '本机已准备好' }).waitFor();
  await host.evaluate('window.__roomSocket.close()');
  await host.waitForFunction('window.__welcomes === 2');
  await host.locator('#cache-title').filter({ hasText: '本机已准备好' }).waitFor();
  await guest.locator('#cache-button').click();
  await guest.locator('#cache-title').filter({ hasText: '下载已暂停' }).waitFor({ timeout: 35000 });
  assert.ok(
    parseFloat(await guest.locator('#cache-progress').evaluate((el) => el.style.width)) > 0,
  );
  if (closeChannel) await guest.evaluate('window.__cacheChannel.close()');
  await guest.evaluate('window.__allowOtherBlocks = true');
  await guest.locator('#cache-button').click();
  for (const page of [host, guest]) {
    await page.locator('#cache-overlay').waitFor({ state: 'hidden', timeout: 45000 });
    assert.deepEqual(await cacheHashes(page), [hash(original)]);
  }
  const requestedOffsets = await guest.evaluate<number[]>('window.__offsets');
  assert.equal(requestedOffsets.filter((offset) => offset === requestedOffsets[0]).length, 1);
  assert.deepEqual(videoRequests, []);
  await host.locator('#play-button').click();
  await guest.waitForFunction(() => {
    const video = document.querySelector<HTMLVideoElement>('#video')!;
    return !video.paused && video.videoWidth > 0 && video.currentTime > 0.3;
  });
  await host.locator('#leave-button').click();
  const position = await guest
    .locator('#video')
    .evaluate((video: HTMLVideoElement) => video.currentTime);
  await guest.waitForFunction((position) => {
    const video = document.querySelector<HTMLVideoElement>('#video')!;
    return !video.paused && video.currentTime > position + 0.5;
  }, position);
  const duration = await guest
    .locator('#video')
    .evaluate((video: HTMLVideoElement) => video.duration);
  await guest.locator('#seek').fill(String(duration - 0.7));
  await guest.locator('#seek').dispatchEvent('change');
  await guest.locator('#cache-title').filter({ hasText: '缓存已清理' }).waitFor();
  assert.deepEqual(await cacheHashes(guest), []);
  assert.deepEqual(await cacheHashes(host), []);
  assert.equal(hash(await readFile(fixture)), hash(original));
  console.log(
    JSON.stringify({
      directBytes: original.length,
      cacheSha256: hash(original),
      hostLeft: true,
      cacheDeleted: true,
      resumedAfterBlockTimeout: true,
      senderReconnected: true,
      channelClosedBeforeRetry: closeChannel,
    }),
  );
} finally {
  await browser.close();
  await app.close();
}
