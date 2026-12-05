export const FILM_SAMPLES = 12;
export const FILM_LENGTH_MARGIN = 0.8;
export interface FilmEdition {
  duration: number;
  frames: string[];
}

const bits = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

export function sameFilmEdition(reference: FilmEdition, candidate: FilmEdition) {
  if (Math.abs(reference.duration - candidate.duration) > FILM_LENGTH_MARGIN) return false;
  let matches = 0;
  for (let frame = 0; frame < FILM_SAMPLES; frame++) {
    const a = reference.frames[frame]!,
      b = candidate.frames[frame]!;
    if (Math.abs(parseInt(a.slice(0, 2), 16) - parseInt(b.slice(0, 2), 16)) > 36) continue;
    let delta = 0;
    for (let i = 2; i < a.length; i++) delta += bits[parseInt(a[i]!, 16) ^ parseInt(b[i]!, 16)]!;
    if (delta <= 26) matches++;
  }
  return matches >= FILM_SAMPLES - 2;
}
