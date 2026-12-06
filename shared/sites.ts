import type { MediaInput } from './protocol';

export const DILIDILI_ORIGIN = 'https://dilidili51.com';
export function dilidiliEpisode(url: URL) {
  if (url.origin !== DILIDILI_ORIGIN || url.username || url.password) return null;
  return /^\/index\.php\/vod\/play\/id\/(\d+)\/sid\/(\d+)\/nid\/(\d+)\.html$/.exec(url.pathname);
}

export function describeUrl(raw: string): MediaInput {
  const url = new URL(raw.trim());
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    throw new Error('请输入 HTTP/HTTPS 视频地址');
  const host = url.hostname.toLowerCase();
  if (host === 'www.bilibili.com' || host === 'bilibili.com' || host === 'm.bilibili.com') {
    const match = /^\/video\/(BV[A-Za-z0-9]+)\/?$/.exec(url.pathname);
    if (!match) throw new Error('当前 B 站入口支持 /video/BV… 页面');
    const part = url.searchParams.get('p');
    return {
      url: `https://www.bilibili.com/video/${match[1]}/${part && /^\d+$/.test(part) ? '?p=' + part : ''}`,
      title: match[1] + (part ? ` · P${part}` : ''),
      provider: 'bilibili',
    };
  }
  if (host === 'next.xifanacg.com')
    return { url: url.href, title: '喜番 · 待识别片名', provider: 'xifan' };
  if (host === 'www.mgnacg.com' || host === 'mgnacg.com')
    return { url: url.href, title: '蜜柑 · 待识别片名', provider: 'mgn' };
  if (host === 'dilidili51.com') {
    if (!dilidiliEpisode(url)) throw new Error('请粘贴嘀哩嘀哩的 HTTPS 剧集播放页链接');
    return {
      url: DILIDILI_ORIGIN + url.pathname,
      title: '嘀哩嘀哩 · 待识别片名',
      provider: 'dilidili',
    };
  }
  if (/\.(mp4|webm|m4v|m3u8)(\?|$)/i.test(url.href))
    return {
      url: url.href,
      title: decodeURIComponent(url.pathname.split('/').at(-1) || '共享视频'),
      provider: 'direct',
      source: { kind: /\.m3u8/i.test(url.pathname) ? 'hls' : 'file', video: url.href },
    };
  return { url: url.href, title: host, provider: 'other' };
}
