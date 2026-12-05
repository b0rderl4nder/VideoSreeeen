import { FILM_LENGTH_MARGIN, FILM_SAMPLES, type FilmEdition } from '../shared/film-edition';

function seek(video: HTMLVideoElement, time: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - time) < 0.001)
    return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener('seeked', complete);
      video.removeEventListener('error', failed);
      signal.removeEventListener('abort', aborted);
    };
    const complete = () => {
      cleanup();
      resolve();
    };
    const failed = () => {
      cleanup();
      reject(new Error('无法读取影片画面，请选择本机能播放的文件'));
    };
    const aborted = () => {
      cleanup();
      reject(signal.reason);
    };
    video.addEventListener('seeked', complete, { once: true });
    video.addEventListener('error', failed, { once: true });
    signal.addEventListener('abort', aborted, { once: true });
    try {
      video.currentTime = time;
    } catch {
      failed();
    }
  });
}

export async function inspectFilmEdition(
  video: HTMLVideoElement,
  signal: AbortSignal,
  reference?: FilmEdition,
) {
  if (reference && Math.abs(video.duration - reference.duration) > FILM_LENGTH_MARGIN)
    throw new Error('影片片长与房间版本不同，请选择同一剪辑版本。');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 9;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('当前浏览器无法核对本机影片画面');
  const frames: string[] = [];
  const anchor = reference?.duration ?? video.duration;
  for (let i = 0; i < FILM_SAMPLES; i++) {
    const time = Math.min(video.duration - 0.001, (anchor * (i + 0.5)) / FILM_SAMPLES);
    await seek(video, Math.max(0, time), AbortSignal.any([signal, AbortSignal.timeout(8000)]));
    signal.throwIfAborted();
    if (video.readyState < 2) throw new Error('影片在采样位置暂不可播放');
    const inset = Math.floor(video.videoHeight * 0.1);
    context.drawImage(video, 0, inset, video.videoWidth, video.videoHeight - 2 * inset, 0, 0, 9, 9);
    const pixels = context.getImageData(0, 0, 9, 9).data;
    const luma = Array.from(
      { length: 81 },
      (_, p) => (54 * pixels[p * 4]! + 183 * pixels[p * 4 + 1]! + 19 * pixels[p * 4 + 2]!) / 256,
    );
    let signature = Math.round(luma.reduce((sum, v) => sum + v, 0) / 81)
      .toString(16)
      .padStart(2, '0');
    // Encode horizontal and vertical brightness changes, independent of resolution.
    let nibble = 0,
      count = 0;
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const p = row * 9 + col,
          value = luma[p]!;
        nibble =
          (nibble << 2) | (value + 2 < luma[p + 1]! ? 2 : 0) | (value + 2 < luma[p + 9]! ? 1 : 0);
        if (++count % 2 === 0) {
          signature += nibble.toString(16);
          nibble = 0;
        }
      }
    }
    frames.push(signature);
  }
  return { duration: video.duration, frames } satisfies FilmEdition;
}
