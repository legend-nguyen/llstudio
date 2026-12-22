// After `npm run build`: writes .vercel/output (Vercel Build Output API v3) = static web from apps/web/dist + the Fastify API as one
// Node function at /api, so `/api/*` works on Vercel (vercel.json alone only served the static site → 404 on Google login).
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// inputs from the repo root, output in the cwd: Vercel runs the build (and reads .vercel/output) in the project's Root Directory
const root = fileURLToPath(new URL('..', import.meta.url)), out = '.vercel/output', fn = out + '/functions/api.func';
rmSync(out, { recursive: true, force: true });
cpSync(root + 'apps/web/dist', out + '/static', { recursive: true });
mkdirSync(fn, { recursive: true });
await build({
  entryPoints: [root + 'apps/api/src/vercel.ts'], outfile: fn + '/index.mjs', bundle: true, platform: 'node', format: 'esm', target: 'node24',
  external: ['pg-native'], // optional native driver pg only requires for `pg.native`
  // bundled CJS deps call require() for node builtins
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
// the SPA shell and the generic preview image, read by the function for /s/:token and /og/:token.jpg (phase 17 link previews)
cpSync(root + 'apps/web/dist/index.html', fn + '/index.html');
cpSync(root + 'apps/web/dist/og-default.jpg', fn + '/og-default.jpg');
writeFileSync(fn + '/.vc-config.json', JSON.stringify({ runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false }));
writeFileSync(fn + '/package.json', '{"type":"module"}');
writeFileSync(out + '/config.json', JSON.stringify({
  version: 3,
  crons: [{ path: '/api/cron/gc', schedule: '0 3 * * *' }], // daily 03:00 UTC; needs CRON_SECRET in the Vercel env (else the route is 404)
  // /s/<token> and /og/<token>.jpg go to the function (the path reaches Fastify unchanged): crawlers get the book's Open Graph meta
  routes: [
    { handle: 'filesystem' }, { src: '/api(/.*)?', dest: '/api' }, { src: '/s/[^/]+/?', dest: '/api' }, { src: '/og/[^/]+\\.jpg', dest: '/api' },
    { src: '/(assets|music)/.*', status: 404 }, // a chunk of an older deploy: not the SPA shell
    { src: '/(.*)', dest: '/index.html' }, // SPA fallback (deep links)
    // hashed file names never change; 'hit' = the file exists, so a 404 is not kept for a year
    { handle: 'hit' }, { src: '/(assets|music)/.*', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
  ],
}, null, 1));
console.log('vercel output ready:', out);
