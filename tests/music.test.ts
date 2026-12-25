// Phase 14a music rules: TrackRef schema + migration, spread → track, playlist order, theme switch, scheduler, credits check.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUDIO_LIMITS, CONVERT_MSG, defaultMusic, mapTracks, nextIndex, parseDoc, quotaError, resolveTrack, sniffAudio, trackLimitError, trackRefs, trackUsage, type PageMusic, type TrackRef } from '@bs/shared';
import { Scheduler } from '../apps/web/src/core/audio/synth';
import { learnTrack, setUserTracks, trackInfo } from '../apps/web/src/core/audio/tracks';
import { THEMES } from '../apps/web/src/themes';
import { missingCredits, missingFiles, parseCredits, slug } from '../scripts/music-build';

const fixture = () => JSON.parse(readFileSync(new URL('../fixtures/playroom-default.json', import.meta.url), 'utf8')) as { music?: unknown; pages: { music?: unknown }[] };
const UUID = '0b8f3c1e-4a2d-4f6b-9c3e-1d2f3a4b5c6d';

describe('TrackRef schema + migration', () => {
  it('older docs parse without music (the engine fills theme defaults)', () => expect(parseDoc(fixture()).music).toBeUndefined());
  it('fills defaults inside a partial music block', () => {
    const d = fixture(); d.music = { playlist: ['gen:musicbox'] };
    expect(parseDoc(d).music).toEqual({ enabled: true, playlist: ['gen:musicbox'], mode: 'loop', volume: .5, startOnOpen: true, pageTurn: { enabled: true, style: 'thin', volume: .6 } });
  });
  it('accepts every ref kind and page silence', () => {
    const d = fixture(); d.music = { playlist: ['gen:waves', 'theme:sea/sea', `audio:${UUID}`, `local:${UUID}`] }; d.pages[0]!.music = 'silence'; d.pages[1]!.music = 'gen:lofi';
    const doc = parseDoc(d); expect(doc.music?.playlist).toHaveLength(4); expect(doc.pages[0]!.music).toBe('silence');
  });
  for (const bad of ['waves', 'gen:', 'theme:sea', 'audio:not-a-uuid', 'http://x.mp3', 'gen:Bad Name']) it(`rejects "${bad}"`, () => {
    const d = fixture(); d.music = { playlist: [bad] }; expect(() => parseDoc(d)).toThrow();
  });
});

describe('spread → track', () => {
  const p = (music?: PageMusic) => (music ? { music } : {});
  it('right page beats left page beats playlist', () => {
    expect(resolveTrack(p('gen:a'), p('gen:b'), 'gen:c')).toBe('gen:b');
    expect(resolveTrack(p('gen:a'), p(), 'gen:c')).toBe('gen:a');
    expect(resolveTrack(p(), undefined, 'gen:c')).toBe('gen:c');
  });
  it('silence wins on its side; nothing → silence', () => {
    expect(resolveTrack(p('gen:a'), p('silence'), 'gen:c')).toBeNull();
    expect(resolveTrack(undefined, undefined, undefined)).toBeNull();
  });
  it('pages without own music keep the same track (no restart)', () => expect(resolveTrack(p(), p(), 'gen:c')).toBe(resolveTrack(undefined, undefined, 'gen:c')));
});

describe('playlist order', () => {
  it('loop wraps both ways', () => { expect(nextIndex('loop', 2, 3)).toBe(0); expect(nextIndex('loop', 0, 3, -1)).toBe(2); });
  it('shuffle never repeats the current track', () => {
    for (let i = 0; i < 4; i++) for (const r of [0, .3, .6, .999]) { const j = nextIndex('shuffle', i, 4, 1, () => r); expect(j).not.toBe(i); expect(j).toBeGreaterThanOrEqual(0); expect(j).toBeLessThan(4); }
    expect(nextIndex('shuffle', 0, 1)).toBe(0);
  });
});

describe('themes', () => {
  for (const t of Object.values(THEMES)) if (!t.comingSoon) it(`${t.key}: default playlist resolves to a generated track`, () => {
    expect(t.music.defaultPlaylist.length).toBeGreaterThan(0);
    for (const r of t.music.defaultPlaylist) expect(trackInfo(r)?.theme?.key, r).toBe(t.key);
    expect(t.music.defaultPlaylist.some(r => trackInfo(r)?.kind === 'gen')).toBe(true);
  });
});

describe('Scheduler', () => {
  it('emits no notes while the context is suspended, then fills the 100 ms horizon', () => {
    const ctx = { state: 'suspended' as AudioContextState, currentTime: 0 }, hits: number[] = [];
    const s = new Scheduler(ctx, .05, t => hits.push(t));
    s.start(0); s.tick(); s.stop();
    expect(hits).toEqual([]);
    ctx.state = 'running'; s.tick();
    expect(hits).toEqual([0, .05]);
    ctx.currentTime = 10; s.tick();
    expect(hits.length).toBe(4); // after a long throttle: only the next 100 ms, not 200 late notes
  });
});

describe('music:build credits', () => {
  const md = '| file | title | artist | license | source |\n|---|---|---|---|---|\n| sea/a.mp3 | Sóng | Ai | CC0 | https://x.org/a |\n| sea/b.mp3 | B | | CC0 | |\n';
  it('parses the table', () => expect(parseCredits(md).get('sea/a.mp3')).toEqual({ file: 'sea/a.mp3', title: 'Sóng', artist: 'Ai', license: 'CC0', sourceUrl: 'https://x.org/a' }));
  it('rejects files without (complete) credits', () => {
    expect(missingCredits(['sea/a.mp3'], parseCredits(md))).toEqual([]);
    expect(missingCredits(['sea/a.mp3', 'sea/b.mp3', 'love/c.mp3'], parseCredits(md))).toHaveLength(2);
  });
  it('names credited files that are not on disk', () => expect(missingFiles(['sea/a.mp3'], parseCredits(md))).toEqual(['sea/b.mp3']));
  it('makes TrackRef-safe ids', () => expect(slug('Bé Ngủ Ngon Đêm')).toBe('be-ngu-ngon-dem'));
});

describe('uploads (14b)', () => {
  const bytes = (...xs: (number | string)[]) => new Uint8Array(xs.flatMap(x => (typeof x === 'string' ? [...x].map(c => c.charCodeAt(0)) : [x])));
  it('sniffs the container from magic bytes', () => {
    expect(sniffAudio(bytes('ID3', 4, 0))).toBe('audio/mpeg');
    expect(sniffAudio(bytes(0xff, 0xfb, 0x90))).toBe('audio/mpeg'); // MPEG-1 layer III frame
    expect(sniffAudio(bytes(0xff, 0xf1, 0x50))).toBeNull(); // raw AAC (ADTS) is not mp3
    expect(sniffAudio(bytes(0, 0, 0, 0x20, 'ftypM4A '))).toBe('audio/mp4');
    expect(sniffAudio(bytes('OggS', 0))).toBe('audio/ogg');
    expect(sniffAudio(bytes(0x1a, 0x45, 0xdf, 0xa3))).toBe('audio/webm');
    expect(sniffAudio(bytes('RIFF', 0, 0, 0, 0, 'WAVE'))).toBe('wav');
    expect(sniffAudio(bytes('fLaC'))).toBe('flac');
    expect(sniffAudio(bytes('<html>'))).toBeNull();
    expect(CONVERT_MSG).toBe('Hãy đổi sang mp3 trước khi tải lên');
  });
  it('per-track limits: 15 MB, 10 min', () => {
    expect(trackLimitError(15 * 2 ** 20, 600_000)).toBeNull();
    expect(trackLimitError(15 * 2 ** 20 + 1, 1000)).toMatch(/15 MB/);
    expect(trackLimitError(1000, 600_001)).toMatch(/10 phút/);
  });
  it('guest quota: 3 tracks, 50 MB', () => {
    const g = AUDIO_LIMITS.guest, MB = 2 ** 20;
    expect(quotaError({ count: 2, bytes: 30 * MB }, 20 * MB, g)).toBeNull();
    expect(quotaError({ count: 3, bytes: 1 }, 1, g)).toMatch(/3 bài/);
    expect(quotaError({ count: 1, bytes: 40 * MB }, 11 * MB, g)).toMatch(/50 MB/);
  });
  const L = `local:${UUID}` as TrackRef, A = 'audio:6f1c1f00-0000-4000-8000-000000000000' as TrackRef;
  const doc = () => { const d = parseDoc(fixture()); d.music = defaultMusic(['gen:musicbox', L]); d.pages[2]!.music = L; d.pages[3]!.music = 'silence'; return d; };
  it('guest → account rewrites local: refs to the uploaded audio: ones, everywhere', () => {
    const d = doc(), m = mapTracks(d, r => (r === L ? A : r));
    expect(m.music!.playlist).toEqual(['gen:musicbox', A]);
    expect(m.pages[2]!.music).toBe(A); expect(m.pages[3]!.music).toBe('silence');
    expect([...trackRefs(m)]).toEqual(['gen:musicbox', A]);
    expect(d.music!.playlist).toContain(L); // the source doc is not touched
    expect(mapTracks(d, r => r)).toBe(d);
  });
  it('removing a ref drops it from the playlist and the page (which falls back to the playlist)', () => {
    const m = mapTracks(doc(), r => (r === L ? null : r));
    expect(m.music!.playlist).toEqual(['gen:musicbox']); expect('music' in m.pages[2]!).toBe(false);
    expect(trackUsage(doc(), L)).toEqual(['danh sách phát', 'trang 3']);
  });
  it('labels uploads from the library, a learnt source, or a placeholder', () => {
    expect(trackInfo(A)).toMatchObject({ kind: 'user', title: 'Bài nhạc đã tải lên', user: null });
    learnTrack(A, { url: 'x', title: 'Ru con', artist: null, gainDb: null });
    expect(trackInfo(A)?.title).toBe('Ru con');
    setUserTracks([{ ref: A, title: 'Ru con (bản mới)', artist: 'Mẹ', durationMs: 1, bytes: 1, gainDb: -2, rightsConfirmed: true }]);
    expect(trackInfo(A)).toMatchObject({ title: 'Ru con (bản mới)', artist: 'Mẹ', kind: 'user' });
    setUserTracks([]);
  });
});
