// `npm run music:build`: CC0 music from assets-src/music/<theme>/* → apps/web/public/music/<theme>/<id>.<hash>.m4a
// (two-pass loudnorm to −16 LUFS / −1.5 dBTP, AAC 96 kbps) + apps/web/src/themes/music.manifest.ts.
// The sources are git-ignored and kept in the bucket: `npm run music:pull` first. Needs ffmpeg + ffprobe on PATH. Every file needs a complete row in assets-src/music/CREDITS.md, or nothing is built.
// Runs on Node's type stripping (no build step): erasable TypeScript only.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export interface Credit { file: string; title: string; artist: string; license: string; sourceUrl: string }
const THEMES = ['playroom', 'sea', 'nature', 'wedding', 'love', 'winter', 'tet'];
const AUDIO = /\.(mp3|wav|flac|ogg|oga|m4a|aac|opus)$/i;

/** Rows of the markdown table `| file | title | artist | license | source |` (header and separator skipped). */
export function parseCredits(md: string): Map<string, Credit> {
  const out = new Map<string, Credit>();
  for (const line of md.split(/\r?\n/)) {
    const l = line.trim(); if (!l.startsWith('|')) continue;
    const c = l.replace(/^\||\|$/g, '').split('|').map(s => s.trim());
    if (c.length < 5 || c[0] === 'file' || /^:?-+:?$/.test(c[0] ?? '')) continue;
    out.set(c[0]!, { file: c[0]!, title: c[1]!, artist: c[2]!, license: c[3]!, sourceUrl: c[4]! });
  }
  return out;
}
/** One message per file (`<theme>/<name>`) without a complete credit row. */
export function missingCredits(files: string[], credits: Map<string, Credit>): string[] {
  return files.flatMap(f => {
    const c = credits.get(f);
    if (!c) return [`${f}: no row in CREDITS.md`];
    return c.title && c.license && /^https?:\/\//.test(c.sourceUrl) ? [] : [`${f}: CREDITS.md row needs title, license and an http(s) source`];
  });
}
/** Credited files that are not on disk: building without them would delete their shipped songs. */
export const missingFiles = (files: string[], credits: Map<string, Credit>) => [...credits.keys()].filter(f => !files.includes(f));
/** TrackRef-safe id from a file name ('Bé Ngủ Ngon.mp3' → 'be-ngu-ngon'). */
export const slug = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|-+$/g, '') || 'track';

const fail = (msg: string): never => { console.error('music:build failed:\n  ' + msg.split('\n').join('\n  ')); process.exit(1); };
const has = (cmd: string) => spawnSync(cmd, ['-version'], { stdio: 'ignore' }).status === 0;

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url)), src = join(root, 'assets-src/music'), outRoot = join(root, 'apps/web/public/music');
  const files: string[] = [];
  for (const d of existsSync(src) ? readdirSync(src, { withFileTypes: true }) : []) if (d.isDirectory()) {
    if (!THEMES.includes(d.name)) fail(`assets-src/music/${d.name}/ is not a theme folder (${THEMES.join(', ')})`);
    for (const f of readdirSync(join(src, d.name))) if (AUDIO.test(f)) files.push(`${d.name}/${f}`);
  }
  const creditsPath = join(src, 'CREDITS.md'), credits = parseCredits(existsSync(creditsPath) ? readFileSync(creditsPath, 'utf8') : '');
  const bad = missingCredits(files, credits); if (bad.length) fail(bad.join('\n'));
  const gone = missingFiles(files, credits); if (gone.length) fail(`not in assets-src/music (run \`npm run music:pull\`, or remove the CREDITS.md row): ${gone.join(', ')}`);
  if (!has('ffmpeg') || !has('ffprobe')) { console.log('music:build skipped: ffmpeg / ffprobe not found on PATH — install ffmpeg and rerun. Nothing was changed.'); return; }

  const manifest: Record<string, object[]> = {};
  for (const theme of THEMES) {
    const dir = join(outRoot, theme), mine = files.filter(f => f.startsWith(theme + '/'));
    rmSync(dir, { recursive: true, force: true }); if (!mine.length) continue; // stale outputs go with their sources
    const list: object[] = manifest[theme] = []; mkdirSync(dir, { recursive: true });
    const ids = new Set<string>();
    for (const f of mine) {
      const inp = join(src, f), c = credits.get(f)!, id = slug(basename(f, extname(f)));
      if (ids.has(id)) fail(`${f}: two files of "${theme}" make the same id "${id}" — rename one`); ids.add(id);
      console.log(`· ${f}`);
      const probe = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', inp, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' });
      if (probe.status !== 0) fail(`${f}: ffmpeg could not read it\n${probe.stderr.slice(-400)}`);
      const js = /\{[^{}]*"input_i"[^{}]*\}/.exec(probe.stderr)?.[0] ?? fail(`${f}: no loudnorm measurement in ffmpeg's output`);
      const m = JSON.parse(js) as Record<string, string>;
      const af = `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
      const tmp = join(dir, '.tmp.m4a');
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', inp, '-vn', '-map_metadata', '-1', '-af', af, '-ar', '44100', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', tmp], { stdio: 'inherit' });
      const name = `${id}.${createHash('sha256').update(readFileSync(tmp)).digest('hex').slice(0, 8)}.m4a`, out = join(dir, name);
      renameSync(tmp, out);
      const sec = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], { encoding: 'utf8' }));
      // already at −16 LUFS: the player needs no measuring (gainDb 0)
      list.push({ id, title: c.title, artist: c.artist, durationMs: Math.round(sec * 1000), src: `/music/${theme}/${name}`, license: c.license, sourceUrl: c.sourceUrl, gainDb: 0 });
    }
  }
  writeFileSync(join(root, 'apps/web/src/themes/music.manifest.ts'),
    `// GENERATED by \`npm run music:build\` from assets-src/music — do not edit by hand.\nimport type { ThemeTrack } from './types';\n\nexport const MUSIC_MANIFEST: Record<string, ThemeTrack[]> = ${JSON.stringify(manifest, null, 2)};\n`);
  console.log(`music:build: ${files.length} file(s) → apps/web/public/music, manifest written.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
