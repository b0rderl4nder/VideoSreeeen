import { icon } from './icons';

export type PlaybackChoice = 'screen' | 'link' | 'file';
export type LocalFilmChoice = 'match' | 'transfer' | 'live';

export const playbackPickerMarkup = `
<section id="playback-picker" class="source-card">
  <div class="section-heading"><span>${icon('film', 18)} 播放方式</span><span id="current-playback" class="current-playback" role="status">尚未选择视频</span></div>
  <div class="playback-tabs" role="tablist" aria-label="选择或更换视频的方式">
    <button id="choose-link" role="tab" aria-selected="true" aria-controls="link-choice" tabindex="0">${icon('link', 18)}<span>共同播放<small>各自加载，同步进度</small></span></button>
    <button id="choose-screen" role="tab" aria-selected="false" aria-controls="screen-choice" tabindex="-1">${icon('expand', 18)}<span>共享画面<small>一人播放，全员观看</small></span></button>
    <button id="choose-file" role="tab" aria-selected="false" aria-controls="file-choice" tabindex="-1">${icon('film', 18)}<span>本地影片<small>各自选片、传文件或实时提供</small></span></button>
  </div>
  <section id="screen-choice" class="playback-choice" role="tabpanel" aria-labelledby="choose-screen" hidden>
    <p class="playback-copy">也可由一人提供原站画面；观众接收音视频，进度在提供者的原站操作。</p>
    <div class="choice-actions"><button id="broadcast-screen" class="button accent" type="button" title="选择正在播放视频的标签页，并勾选共享音频">选择标签页 / 屏幕</button><button id="broadcast-site" class="button accent" type="button" hidden>共享客户端原站画面</button></div>
    <p id="screen-unavailable" class="dialog-note" hidden>此设备不能提供屏幕画面，可以接收电脑成员的共享，或选择本地视频。</p>
    <details id="screen-open-details" class="advanced"><summary>还没打开原站？</summary><form id="screen-page-form" class="source-form"><span class="input-icon">${icon('link', 18)}</span><input id="screen-page-url" type="url" aria-label="原站页面地址" placeholder="粘贴 B 站、喜番或蜜柑页面地址" required><button class="button soft" type="submit">打开原站</button></form><p id="screen-open-note" class="dialog-note">原站播放后，回到这里选择该标签页。仅打开原站不会开始共享。</p></details>
  </section>
  <section id="link-choice" class="playback-choice" role="tabpanel" aria-labelledby="choose-link">
    <p id="link-capability" class="playback-copy"></p>
    <form id="source-form" class="source-form"><span class="input-icon">${icon('link', 18)}</span><input id="source-url" type="url" aria-label="视频页面或视频文件地址" placeholder="粘贴 MP4、WebM 或 HLS 视频直链" required><button class="button accent" type="submit">同步此链接</button></form>
    <div id="link-unavailable" class="link-unavailable" hidden><p id="link-error" role="alert"></p><button id="link-use-screen" class="button soft" type="button">改用共享画面</button></div>
    <details id="site-source-options" class="advanced" hidden><summary>原站与视频源</summary><div class="site-chips"><button data-site="bilibili">哔哩哔哩</button><button data-site="xifan">喜番</button><button data-site="mgn">蜜柑</button></div><button id="extract-button" class="text-button" hidden title="仅适用于房间成员均可直接访问的视频源">识别并共享原站视频源</button></details>
  </section>
  <section id="file-choice" class="playback-choice" role="tabpanel" aria-labelledby="choose-file" hidden>
    <div class="playback-tabs local-film-tabs" role="group" aria-label="本地影片播放方式">
      <button id="local-mode-match" aria-pressed="true" aria-controls="local-film-match" type="button"><span>各自选片<small>大家已有同一剪辑</small></span></button>
      <button id="local-mode-transfer" aria-pressed="false" aria-controls="local-film-transfer" type="button"><span>传文件<small>收齐原片后开播</small></span></button>
      <button id="local-mode-live" aria-pressed="false" aria-controls="local-film-live" type="button"><span>实时提供<small>边缓冲边看</small></span></button>
    </div>
    <div id="local-film-match" class="local-film-panel"><p class="playback-copy">每人选择同一剪辑的本机影片，清晰度和文件格式可以不同。</p><div class="choice-actions"><button id="local-sync-button" class="button accent" type="button">选择本机影片</button><button id="local-sync-replace" class="text-button" type="button" hidden>更换房间影片</button></div><p id="local-sync-status" class="dialog-note" role="status"></p></div>
    <div id="local-film-transfer" class="local-film-panel" hidden><p class="playback-copy">提供者发送原文件，观众完整写入磁盘并校验后开播。需要成员直连。</p><div class="choice-actions"><button id="peer-movie-button" class="button accent" type="button">选择要发送的影片</button></div></div>
    <div id="local-film-live" class="local-film-panel" hidden><p class="playback-copy">由一位成员提供正在播放的音视频，观众缓冲后观看。</p><div class="choice-actions"><button id="local-video-button" class="button accent" type="button">选择要实时提供的影片</button></div></div>
    <input id="peer-movie-input" type="file" accept="video/mp4,.mp4" hidden><input id="local-sync-input" type="file" accept="video/*,.mkv,.mp4,.webm,.mov,.m4v" hidden><input id="local-video-input" type="file" accept="video/*,.mkv,.mp4,.webm,.mov" hidden>
  </section>
  <div id="active-source" class="source-actions active-source" hidden><span id="provider" class="subtle"></span><span id="broadcast-status" class="subtle" role="status"></span><button id="next-episode" class="button soft small" type="button" title="读取原站剧集列表，让整个房间切换到下一集；B站支持同一视频的分P" hidden>下一集 →</button><button id="stop-broadcast" class="text-button" type="button" hidden>停止共享</button></div>
</section>`;

// This selection only changes the input panel. The room's playback mode remains
// authoritative and changes only when a video is actually submitted or shared.
export class PlaybackPicker {
  private selected: PlaybackChoice = 'link';
  private observedMedia = '';
  localChoice: LocalFilmChoice = 'match';
  constructor(private changed?: (choice: PlaybackChoice) => void) {
    for (const choice of ['match', 'transfer', 'live'] as const)
      document.getElementById('local-mode-' + choice)!.onclick = () => this.selectLocal(choice);
    const choices: PlaybackChoice[] = ['link', 'screen', 'file'];
    for (const choice of choices) {
      const tab = document.getElementById('choose-' + choice)!;
      tab.onclick = () => this.select(choice);
      tab.onkeydown = (event) => {
        const index = choices.indexOf(this.selected);
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? 2
              : event.key === 'ArrowRight'
                ? (index + 1) % 3
                : event.key === 'ArrowLeft'
                  ? (index + 2) % 3
                  : -1;
        if (next < 0) return;
        event.preventDefault();
        this.select(choices[next]!);
        document.getElementById('choose-' + this.selected)!.focus();
      };
    }
  }
  selectLocal(choice: LocalFilmChoice) {
    this.localChoice = choice;
    for (const mode of ['match', 'transfer', 'live']) {
      document
        .getElementById('local-mode-' + mode)!
        .setAttribute('aria-pressed', String(mode === choice));
      document.getElementById('local-film-' + mode)!.hidden = mode !== choice;
    }
  }
  select(choice: PlaybackChoice) {
    this.selected = choice;
    this.changed?.(choice);
    for (const mode of ['screen', 'link', 'file']) {
      const tab = document.getElementById('choose-' + mode)!;
      tab.setAttribute('aria-selected', String(mode === choice));
      tab.tabIndex = mode === choice ? 0 : -1;
      document.getElementById(mode + '-choice')!.hidden = mode !== choice;
    }
  }
  observe(mediaId: string, actual: PlaybackChoice) {
    if (mediaId === this.observedMedia) return;
    this.observedMedia = mediaId;
    if (mediaId) this.select(actual);
  }
}
