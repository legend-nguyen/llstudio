// npm run music:push | music:pull — the theme songs' source files (assets-src/music/<theme>/*, git-ignored) ↔ the bucket under music-src/.
// push uploads every local file; pull downloads the ones missing here. No gc sweeps this prefix.
import { mkdirSync, readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { loadConfig, loadEnv } from '../src/config';
import { s3Client, s3Config, s3Storage } from '../src/storage';

loadEnv();
const PREFIX = 'music-src/', dir = fileURLToPath(new URL('../../../assets-src/music', import.meta.url)), mode = process.argv[2], c = s3Config(loadConfig());
if (!c) throw new Error('S3_* is not set (see .env.example)');
const client = s3Client(c), Bucket = c.S3_BUCKET;
if (mode === 'push') {
  const files = readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).flatMap(d => readdirSync(join(dir, d.name)).map(f => `${d.name}/${f}`));
  await Promise.all(files.map(f => client.send(new PutObjectCommand({ Bucket, Key: PREFIX + f, Body: readFileSync(join(dir, f)) }))));
  console.log(`music:push — ${files.length} file(s) uploaded`);
} else if (mode === 'pull') {
  const files: string[] = [];
  for await (const k of s3Storage(c).list(PREFIX)) if (!existsSync(join(dir, k.slice(PREFIX.length)))) files.push(k.slice(PREFIX.length));
  await Promise.all(files.map(async f => {
    const bytes = await (await client.send(new GetObjectCommand({ Bucket, Key: PREFIX + f }))).Body!.transformToByteArray();
    mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), bytes);
  }));
  console.log(`music:pull — ${files.length} missing file(s) downloaded`);
} else throw new Error('usage: music-src.ts push | pull');
