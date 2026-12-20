// Playroom 'musicbox': a music-box melody (random walk on C pentatonic, pulled to chord tones) over soft triangle pads.
import { clamp } from '@bs/shared';
import { genTrack, mtof, note, pick, themeMusic, wave } from '../../core/audio/synth';
import { MUSIC_MANIFEST } from '../music.manifest';

const PROGS = [[[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]]]; // C Am F G · C G Am F
const SCALE = [72, 74, 76, 79, 81, 84, 86, 88, 91];

const musicbox = () => {
  let prog = PROGS[0]!, i = 4;
  return genTrack({ reverb: .35, step: .25, play({ ctx, out, r, v }, t, n) {
    if (n % 64 === 0) prog = pick(r, PROGS); // a new 16 s cycle
    const ch = prog[Math.floor(n / 16) % 4]!, s = n % 16;
    if (s === 0) for (const m of [ch[0]! - 12, ch[2]! - 12]) if (v.take(t, 4.2)) note(ctx, out, { t, f: mtof(m), dur: 4.2, gain: .035, wave: 'triangle', attack: 1.2, lp: 900, pad: true });
    if (r() > (s % 4 === 0 ? .8 : s % 2 === 0 ? .45 : .12)) return;
    i = clamp(i + pick(r, [-2, -1, -1, 1, 1, 2]), 0, SCALE.length - 1);
    if (s % 4 === 0) { const j = SCALE.findIndex((m, k) => k >= i - 1 && ch.some(c => (m - c) % 12 === 0)); if (j >= 0) i = j; }
    if (v.take(t, 1.4)) note(ctx, out, { t, f: mtof(SCALE[i]!), dur: 1.4, gain: .09, wave: wave(ctx, [1, 0, 0, .35, 0, .12]), attack: .003 });
  } });
};

export const music = themeMusic('playroom', { musicbox }, MUSIC_MANIFEST.playroom);

