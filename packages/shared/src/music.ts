// Pure rules behind the music player (phase 14a): which track a spread plays, playlist order, theme switches.
import type { AudioKind, Doc, MusicMode, MusicSettings, PageMusic, Surface, TrackRef } from './types';

const NAME = '[a-z0-9][a-z0-9_-]*', UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const TRACK = new RegExp(`^(gen:${NAME}|theme:${NAME}/${NAME}|(audio|local):${UUID})$`, 'i');
export const isTrackRef = (v: unknown): v is TrackRef => typeof v === 'string' && TRACK.test(v);

export const defaultMusic = (playlist: readonly TrackRef[], style: 'thin' | 'thick' = 'thin'): MusicSettings =>
  ({ enabled: true, playlist: [...playlist], mode: 'loop', volume: .5, startOnOpen: true, pageTurn: { enabled: true, style, volume: .6 } });

/** Track of an open spread: right page's own music, else the left page's, else the playlist item; 'silence' / nothing → null. */
export function resolveTrack(left: { music?: PageMusic } | undefined, right: { music?: PageMusic } | undefined, item: TrackRef | undefined): TrackRef | null {
  const r = right?.music ?? left?.music ?? item;
  return !r || r === 'silence' ? null : r;
}

/** Next playlist index (`step` −1 = previous). Shuffle never picks the current one again when there is another. */
export function nextIndex(mode: MusicMode, i: number, n: number, step = 1, rnd = Math.random): number {
  if (n < 2) return 0;
  if (mode === 'shuffle') { const j = Math.floor(rnd() * (n - 1)); return j >= i ? j + 1 : j; }
  return (((i + step) % n) + n) % n;
}

/* ---------- uploads (phase 14b) ---------- */
export const isUpload = (r: string) => r.startsWith('audio:') || r.startsWith('local:');
const MB = 1024 * 1024;
export interface AudioUsage { count: number; bytes: number }
export const AUDIO_LIMITS = { trackBytes: 15 * MB, trackMs: 10 * 60_000, account: { count: 10, bytes: 100 * MB }, guest: { count: 3, bytes: 50 * MB } } as const;
/** Voice notes (phase 20a) have their own quota, separate from music. */
/** A visitor's voice wish (phase 20b): its own clip limit and rate, on top of the sender's voice quota. */
export const VOICE_WISH = { ms: 60_000, perHour: 3 } as const;
export const VOICE_LIMITS = { trackBytes: 2 * MB, trackMs: 120_000, account: { count: 50, bytes: 30 * MB }, guest: { count: 10, bytes: 20 * MB } } as const;
export const limitsOf = (kind: AudioKind = 'music') => (kind === 'voice' ? VOICE_LIMITS : AUDIO_LIMITS);
export const AUDIO_EXT = { 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/webm': 'webm' } as const;
export type AudioMime = keyof typeof AUDIO_EXT;
export const CONVERT_MSG = 'Hãy đổi sang mp3 trước khi tải lên';
export const RIGHTS_LABEL = 'Tôi có quyền sử dụng và chia sẻ bản nhạc này';
export const VOICE_RIGHTS_LABEL = 'Đây là giọng của tôi, hoặc tôi có quyền dùng bản ghi này';
export const mb = (bytes: number) => Math.round(bytes / MB * 10) / 10;

/** Container from the first bytes, never from the name or Content-Type: ID3 / MPEG frame, ftyp, OggS, EBML. WAV and FLAC
 *  are recognised only so they get CONVERT_MSG. The MPEG check needs layer ≠ 0, which keeps raw AAC (ADTS) out. */
export function sniffAudio(b: Uint8Array): AudioMime | 'wav' | 'flac' | null {
  const at = (i: number, t: string) => [...t].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (at(0, 'ID3') || (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0 && ((b[1] ?? 0) & 0x06) !== 0)) return 'audio/mpeg';
  if (at(4, 'ftyp')) return 'audio/mp4';
  if (at(0, 'OggS')) return 'audio/ogg';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm';
  if (at(0, 'RIFF') && at(8, 'WAVE')) return 'wav';
  return at(0, 'fLaC') ? 'flac' : null;
}
/** Per-track limits; null = fine. */
export const trackLimitError = (bytes: number, durationMs: number, kind: AudioKind = 'music') =>
  kind === 'voice' ? (bytes > VOICE_LIMITS.trackBytes ? 'Lời nhắn lớn hơn 2 MB.' : durationMs > VOICE_LIMITS.trackMs ? 'Lời nhắn dài hơn 2 phút.' : null)
    : bytes > AUDIO_LIMITS.trackBytes ? 'Bài lớn hơn 15 MB.' : durationMs > AUDIO_LIMITS.trackMs ? 'Bài dài hơn 10 phút.' : null;
/** Why one more track of `bytes` does not fit in `lim`; null = it fits. */
export const quotaError = (used: AudioUsage, bytes: number, lim: AudioUsage, unit = 'bài') =>
  used.count + 1 > lim.count ? `Đã đủ ${lim.count} ${unit} – hãy xoá bớt ${unit} cũ.` : used.bytes + bytes > lim.bytes ? `Vượt quá ${mb(lim.bytes)} MB – hãy xoá bớt ${unit} cũ.` : null;

/** Uploaded clips used by voice elements on a surface. */
const voiceRefs = (s: Surface) => s.elements.flatMap(e => (e.type === 'voice' && isUpload(e.src) ? [e.src as TrackRef] : []));
/** Every track the doc plays: playlist, pages' own music and voice notes (cover included). */
export const trackRefs = (doc: Doc) => new Set<TrackRef>([...(doc.music?.playlist ?? []), ...doc.pages.flatMap(p => (p.music && p.music !== 'silence' ? [p.music] : [])), ...[doc.cover, ...doc.pages].flatMap(voiceRefs)]);
/** The doc with its track refs mapped; null removes one (the playlist loses it, its page falls back to the playlist, a voice
 *  element using it is deleted). Returns the same object when nothing changes. */
export function mapTracks(doc: Doc, f: (r: TrackRef) => TrackRef | null): Doc {
  let changed = false;
  const g = (r: TrackRef) => { const x = f(r); if (x !== r) changed = true; return x; };
  const voices = <S extends Surface>(s: S): S => {
    if (!voiceRefs(s).length) return s;
    const elements = s.elements.flatMap(e => { if (e.type !== 'voice' || !isUpload(e.src)) return [e]; const x = g(e.src as TrackRef); return x === e.src ? [e] : x ? [{ ...e, src: x }] : []; });
    return elements.every((e, i) => e === s.elements[i]) && elements.length === s.elements.length ? s : { ...s, elements };
  };
  const playlist = doc.music && [...new Set(doc.music.playlist.map(g).filter(r => r !== null))];
  const pages = doc.pages.map(p0 => {
    const p = voices(p0);
    if (!p.music || p.music === 'silence') return p;
    const x = g(p.music); if (x === p.music) return p;
    const q = { ...p }; if (x) q.music = x; else delete q.music; return q;
  });
  const cover = voices(doc.cover);
  return !changed ? doc : { ...doc, cover, pages, ...(doc.music && playlist ? { music: { ...doc.music, playlist } } : {}) };
}
/** Where a doc plays a track, for the delete confirmation ("danh sách phát", "trang 3", "bìa"). */
export const trackUsage = (doc: Doc, ref: TrackRef) =>
  [...(doc.music?.playlist.includes(ref) ? ['danh sách phát'] : []), ...(voiceRefs(doc.cover).includes(ref) ? ['bìa'] : []),
    ...doc.pages.flatMap((p, i) => (p.music === ref || voiceRefs(p).includes(ref) ? [`trang ${i + 1}`] : []))];
