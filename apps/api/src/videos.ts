// Phase 21a: the account's video clips. The browser trims and converts (WebCodecs) and PUTs the MP4 straight to the bucket
// through a presigned URL; this server only signs, checks the first 512 KB (ftyp + mvhd duration) and deletes.
import { randomUUID } from 'node:crypto';
import { isMp4, keepVideos, mp4DurationMs, quotaError, VIDEO_LIMITS, type Doc } from '@bs/shared';
import { and, desc, eq, inArray, isNotNull, lt, ne, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { App } from './app';
import { deleteImages, lockOwner } from './assets';
import { notFound, Params, UUID } from './books';
import type { Db, Tx } from './db';
import { assets, books, bookShares, videoClips } from './db/schema';
import { httpError } from './errors';
import { AUDIO_CACHE as IMMUTABLE, sweepOrphans, type BucketStorage } from './storage';

const SNIFF = 512 * 1024, MP4 = 'video/mp4';
type Row = typeof videoClips.$inferSelect;
const view = (v: Row) => ({ ref: `video:${v.id}`, id: v.id, bytes: v.bytes, durationMs: v.durationMs, width: v.width, height: v.height, hasAudio: v.hasAudio,
  poster: v.posterAssetId && `asset:${v.posterAssetId}`, rightsConfirmed: !!v.rightsConfirmedAt });

/** Which of `ids` are ready clips of `owner` (may be a subquery); with `confirmed` only those the owner may share. */
export async function readyVideos(db: Db | Tx, owner: string | SQL, ids: string[], confirmed = false) {
  const valid = ids.filter(i => UUID.test(i));
  if (!valid.length) return new Set<string>();
  const rows = await db.select({ id: videoClips.id }).from(videoClips)
    .where(and(eq(videoClips.ownerId, owner), inArray(videoClips.id, valid), eq(videoClips.status, 'ready'), confirmed ? isNotNull(videoClips.rightsConfirmedAt) : undefined));
  return new Set(rows.map(r => r.id));
}
export type VideoUrls = Record<string, { url: string; expiresAt: Date }>;
/** Signed GET URLs (same hour-bucket signing as images) of `owner`'s ready clips among `ids`; `confirmed` for share links. */
export async function videoUrls(db: Db | Tx, storage: BucketStorage | null, owner: string, ids: string[], confirmed = false): Promise<VideoUrls> {
  const out: VideoUrls = {}, valid = storage ? ids.filter(i => UUID.test(i)) : [];
  if (!valid.length) return out;
  const rows = await db.select({ id: videoClips.id, key: videoClips.storageKey }).from(videoClips)
    .where(and(eq(videoClips.ownerId, owner), inArray(videoClips.id, valid), eq(videoClips.status, 'ready'), confirmed ? isNotNull(videoClips.rightsConfirmedAt) : undefined));
  await Promise.all(rows.map(async r => { out[r.id] = await storage!.presignGet(r.key); }));
  return out;
}

const usage = (t: Db | Tx, where: SQL | undefined) => t.select({ count: sql<number>`count(*)`.mapWith(Number), bytes: sql<number>`coalesce(sum(${videoClips.bytes}), 0)`.mapWith(Number) })
  .from(videoClips).where(where).then(r => r[0]!);

/** Daily gc (with audio:gc): 'pending' rows older than 1 h and objects under video/ that no row names. */
export async function gcVideos(db: Db, storage: BucketStorage) {
  const stale = await db.delete(videoClips).where(and(eq(videoClips.status, 'pending'), lt(videoClips.createdAt, sql`now() - interval '1 hour'`))).returning({ key: videoClips.storageKey });
  await storage.delete(stale.map(r => r.key));
  const orphans = await sweepOrphans(storage, 'video/', async b => (await db.select({ k: videoClips.storageKey }).from(videoClips).where(inArray(videoClips.storageKey, b))).map(r => r.k), Date.now() - 3_600_000);
  return { pending: stale.length, orphans };
}

const hex64 = z.string().regex(/^[0-9a-f]{64}$/), L = VIDEO_LIMITS;
const UploadBody = z.object({
  sha256: hex64, sourceSha256: hex64, bytes: z.number().int().positive(), durationMs: z.number().int().min(L.minMs - 100), hasAudio: z.boolean(), posterAssetId: z.uuid(),
  width: z.number().int().positive(), height: z.number().int().positive(),
});

export function videoRoutes(app: App) {
  const { db, tx, storage } = app;
  const auth = { onRequest: app.requireUser };
  const bucket = () => { if (!storage) throw httpError(503, 'storage_off', 'Máy chủ chưa được cấu hình kho lưu video.'); return storage; };
  const mine = (userId: string, id: string) => { if (!UUID.test(id)) throw notFound(); return and(eq(videoClips.id, id), eq(videoClips.ownerId, userId)); };
  const one = async (userId: string, id: string) => { const [v] = await db.select().from(videoClips).where(mine(userId, id)); if (!v) throw notFound(); return v; };

  app.get('/api/videos', auth, async req => {
    const owner = eq(videoClips.ownerId, req.user!.id);
    return {
      clips: (await db.select().from(videoClips).where(and(owner, eq(videoClips.status, 'ready'))).orderBy(desc(videoClips.createdAt))).map(view),
      used: await usage(db, owner), // pending uploads count too
      limits: L.account,
    };
  });

  app.post('/api/videos/uploads', { ...auth, config: { rateLimit: { max: 30, timeWindow: '1 minute' } }, schema: { body: UploadBody } }, async (req, reply) => {
    const b = req.body, userId = req.user!.id, s = bucket();
    if (b.bytes > L.clipBytes) throw httpError(413, 'video_too_large', `Video lớn hơn ${L.clipBytes / 1024 / 1024} MB.`);
    if (b.durationMs > L.maxMs) throw httpError(413, 'video_too_long', 'Video dài hơn 30 giây.');
    if (Math.max(b.width, b.height) > L.longEdge || Math.min(b.width, b.height) > L.shortEdge) throw httpError(400, 'video_too_big', 'Video lớn hơn 720p.');
    const r = await tx(async t => {
      await lockOwner(t, userId);
      const [poster] = await t.select({ id: assets.id }).from(assets).where(and(eq(assets.id, b.posterAssetId), eq(assets.ownerId, userId), eq(assets.status, 'ready')));
      if (!poster) throw httpError(400, 'bad_poster', 'Ảnh đại diện của video không hợp lệ.');
      const [dup] = await t.select().from(videoClips).where(and(eq(videoClips.ownerId, userId), eq(videoClips.sha256, b.sha256)));
      if (dup?.status === 'ready') return { id: dup.id, existing: true as const };
      const quota = quotaError(await usage(t, and(eq(videoClips.ownerId, userId), dup ? ne(videoClips.id, dup.id) : undefined)), b.bytes, L.account, 'video');
      if (quota) throw httpError(413, 'video_quota', quota);
      const id = dup?.id ?? randomUUID();
      const row = { sourceSha256: b.sourceSha256, bytes: b.bytes, durationMs: b.durationMs, width: b.width, height: b.height, hasAudio: b.hasAudio, posterAssetId: b.posterAssetId, storageKey: `video/${userId}/${id}.mp4` };
      if (dup) await t.update(videoClips).set(row).where(eq(videoClips.id, id)); // an unfinished earlier try
      else await t.insert(videoClips).values({ id, ownerId: userId, sha256: b.sha256, ...row });
      return { id, key: row.storageKey };
    });
    if ('existing' in r) return r;
    // the browser must send exactly these headers (Content-Length is set from the blob): they are in the signature
    return reply.code(201).send({ id: r.id, uploadUrl: await s.presignPut(r.key, { type: MP4, bytes: b.bytes }), headers: { 'Content-Type': MP4, 'Cache-Control': IMMUTABLE } });
  });

  // the bucket is the only witness: size and type from HEAD; 'ftyp' and the mvhd duration (fast-start: moov up front) from the first 512 KB
  app.post('/api/videos/:id/complete', { ...auth, schema: { params: Params } }, async req => {
    const v = await one(req.user!.id, req.params.id), s = bucket();
    if (v.status === 'ready') return view(v);
    const h = await s.head(v.storageKey), head = h?.bytes === v.bytes && h.type === MP4 ? await s.read(v.storageKey, SNIFF) : null;
    const ms = head && isMp4(head) ? mp4DurationMs(head) : null;
    const err = !h ? 'Máy chủ chưa nhận được video, hãy thử lại.' : !head || !isMp4(head) ? 'Tệp đã tải lên không phải video MP4 như đã khai báo.'
      : ms === null ? 'Video MP4 chưa được tối ưu để phát ngay (thiếu moov ở đầu tệp).' : ms > L.maxMs ? 'Video dài hơn 30 giây.' : null;
    if (err) {
      await db.delete(videoClips).where(eq(videoClips.id, v.id));
      if (h) await s.delete([v.storageKey]);
      throw httpError(422, 'bad_upload', err);
    }
    const [r] = await db.update(videoClips).set({ status: 'ready', durationMs: ms! }).where(eq(videoClips.id, v.id)).returning();
    return { ...view(r!), ...(await s.presignGet(r!.storageKey)) };
  });

  app.patch('/api/videos/:id', { ...auth, schema: { params: Params, body: z.object({ rightsConfirmed: z.boolean() }) } }, async req => {
    const [v] = await db.update(videoClips).set({ rightsConfirmedAt: req.body.rightsConfirmed ? sql`coalesce(${videoClips.rightsConfirmedAt}, now())` : null })
      .where(mine(req.user!.id, req.params.id)).returning();
    if (!v) throw notFound();
    return view(v);
  });

  // the clip leaves every book of the owner (draft and published copy) in one transaction; the object and the poster go after it
  app.delete('/api/videos/:id', { ...auth, schema: { params: Params } }, async (req, reply) => {
    const userId = req.user!.id;
    const v = await tx(async t => {
      const [v] = await t.select().from(videoClips).where(mine(userId, req.params.id)).for('update');
      if (!v) throw notFound();
      const needle = `"video:${v.id}"`, drop = (d: Doc) => keepVideos(d, id => id !== v.id);
      const hit = await t.select({ id: books.id, doc: books.doc, version: books.version, pub: bookShares.publishedDoc }).from(books)
        .leftJoin(bookShares, eq(bookShares.bookId, books.id))
        .where(and(eq(books.ownerId, userId), sql`(strpos(${books.doc}::text, ${needle}) > 0 or strpos(coalesce(${bookShares.publishedDoc}::text, ''), ${needle}) > 0)`))
        .for('update', { of: books });
      for (const b of hit) {
        const doc = drop(b.doc), pub = b.pub && drop(b.pub);
        if (doc !== b.doc) await t.update(books).set({ doc, version: b.version + 1, updatedAt: sql`now()` }).where(eq(books.id, b.id));
        if (pub !== b.pub) await t.update(bookShares).set({ publishedDoc: pub, updatedAt: sql`now()` }).where(eq(bookShares.bookId, b.id));
      }
      await t.delete(videoClips).where(eq(videoClips.id, v.id));
      return v;
    });
    const warn = (e: unknown) => req.log.warn({ err: e }, 'video object / poster left for gc');
    await storage?.delete([v.storageKey]).catch(warn);
    if (v.posterAssetId) await deleteImages(db, storage, userId, [v.posterAssetId]).catch(warn); // unless a book or revision still shows it
    return reply.code(204).send();
  });
}
