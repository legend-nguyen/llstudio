// Phase 9d: link sharing of a published snapshot (book_shares). Viewers only ever get published_doc, never books.doc.
// Phase 16: optional password and expiry, checked for every /api/s/:token/* route by one preHandler; a view counter.
import { randomBytes } from 'node:crypto';
import { keepVideos, publishedDoc, videoIds, type Doc } from '@bs/shared';
import { and, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { FastifyReply } from 'fastify';
import type { App } from './app';
import { assetIds, assetUrls, sendAsset, SizeQuery } from './assets';
import { audioIds, keepTracks, readyTracks, shareable, wishClips } from './audio';
import { meta, notFound, owned, Params, UUID } from './books';
import type { Tx } from './db';
import { assets, audioTracks, bookShares, bookStats, books, shareUnlockFails } from './db/schema';
import { loadSessionUser } from './auth/sessions';
import { httpError } from './errors';
import { letterRoutes } from './letters';
import { likeRoutes } from './likes/likes';
import { preview, previewRoutes } from './sharePreview';
import { readyVideos, videoUrls } from './videos';
import { decodeViewed, encodeUnlock, encodeViewed, hashPassword, takeView, tokenHash, unlockCookie, unlockValid, verifyPassword, VIEW_COOKIE } from './shareCookies';

declare module 'fastify' {
  /** Set by the share gate on every /api/s/:token/* route (except /unlock). */
  interface FastifyRequest { share: { bookId: string; ownerId: string; guestbook: boolean; autoApprove: boolean } | null }
}

const TOKEN = /^[\w-]{16,64}$/;
const newToken = () => randomBytes(16).toString('base64url');
const publicLimit = (max: number) => ({ rateLimit: { max, timeWindow: '1 minute' } });
const DAY = 86_400_000, UNLOCK_DAYS = 7, MAX_FAILS = 5, FAIL_WINDOW = 10 * 60_000;
const GATED = /^\/api\/s\/:token(?:\/|$)/;
const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|python|curl|wget|httpclient|axios|node-fetch|go-http/i;

/** Copies `doc` into the share: hidden pages removed, and uploaded songs whose rights the owner has not confirmed (and
 *  device-local guest songs) left out — those pages fall back to the playlist / theme music; video clips without the rights
 *  checkbox are left out with their element. `auto`: only when the share auto-updates (after a save). */
export async function publish(t: Tx, bookId: string, doc: Doc, version: number, auto = false) {
  if (auto) {
    const [s] = await t.select({ on: bookShares.autoUpdate }).from(bookShares).where(eq(bookShares.bookId, bookId));
    if (!s?.on) return;
  }
  const pub = publishedDoc(doc), owner = sql`(select ${books.ownerId} from ${books} where ${books.id} = ${bookId})`;
  const [tracks, videos] = await Promise.all([readyTracks(t, owner, audioIds(pub), true, bookId), readyVideos(t, owner, videoIds(pub), true)]);
  const shared = keepVideos(keepTracks(pub, tracks, true), id => videos.has(id));
  return t.update(bookShares).set({ publishedDoc: shared, publishedVersion: version, publishedAt: sql`now()`, updatedAt: sql`now()` })
    .where(eq(bookShares.bookId, bookId));
}

export function shareRoutes(app: App, site: { indexHtml?: string; ogDefault?: Uint8Array } = {}) {
  const { db, tx, config } = app;
  const auth = { onRequest: app.requireUser };

  /** The owner's view of a share; a book never shared reads as disabled with no link. */
  async function state(userId: string, id: string) {
    const [r] = await db.select({ version: books.version, s: bookShares, views: bookStats.viewCount, lastViewedAt: bookStats.lastViewedAt }).from(books)
      .leftJoin(bookShares, eq(bookShares.bookId, books.id)).leftJoin(bookStats, eq(bookStats.bookId, books.id)).where(owned(userId, id));
    if (!r) throw notFound();
    const s = r.s;
    return {
      enabled: !!s?.enabled, url: s ? `${config.APP_ORIGIN}/s/${s.token}` : null, autoUpdate: !!s?.autoUpdate,
      publishedVersion: s?.publishedVersion ?? null, publishedAt: s?.publishedAt ?? null,
      hasUnpublishedChanges: !!s && r.version > (s.publishedVersion ?? 0),
      guestbookEnabled: !!s?.guestbookEnabled, guestbookAutoApprove: !!s?.guestbookAutoApprove,
      hasPassword: !!s?.passwordHash, expiresAt: s?.expiresAt ?? null, viewCount: r.views ?? 0, lastViewedAt: r.lastViewedAt ?? null,
      // what chat apps show for the link (phase 17); ogHash: the cover+title of the current preview image
      og: s && preview(config.APP_ORIGIN, s.token, s.enabled && s.publishedDoc && !s.passwordHash && !(s.expiresAt && +s.expiresAt <= Date.now()) ? { doc: s.publishedDoc, ogVersion: s.ogVersion } : null),
      ogHash: s?.ogHash ?? null, ogUpload: !!app.storage,
    };
  }
  /** Locks the owned book; the share row may not exist yet. */
  async function lock(t: Tx, userId: string, id: string) {
    const [b] = await t.select({ id: books.id, doc: books.doc, version: books.version }).from(books).where(owned(userId, id)).for('update');
    if (!b) throw notFound();
    const [s] = await t.select().from(bookShares).where(eq(bookShares.bookId, b.id));
    return { b, s };
  }

  app.get('/api/books/:id/share', { ...auth, schema: { params: Params } }, req => state(req.user!.id, req.params.id));

  app.put('/api/books/:id/share', {
    ...auth, schema: {
      params: Params,
      body: z.object({
        enabled: z.boolean().optional(), autoUpdate: z.boolean().optional(), guestbookEnabled: z.boolean().optional(), guestbookAutoApprove: z.boolean().optional(),
        password: z.string().min(4).max(128).nullable().optional(), // null removes it
        expiresAt: z.iso.datetime({ offset: true }).nullable().optional(), // an instant; a past one is allowed (the link reads as expired)
      }),
    },
  }, async req => {
    const { enabled, autoUpdate, guestbookEnabled, guestbookAutoApprove, password, expiresAt } = req.body;
    const passwordHash = password === undefined ? undefined : password && await hashPassword(password); // outside the transaction: argon2 takes a while
    await tx(async t => {
      const { b, s } = await lock(t, req.user!.id, req.params.id);
      const flags = { autoUpdate, guestbookEnabled, guestbookAutoApprove, passwordHash, expiresAt: expiresAt === undefined ? undefined : expiresAt === null ? null : new Date(expiresAt) };
      // any password change (set, change, remove) voids every unlock cookie
      if (!s) await t.insert(bookShares).values({ bookId: b.id, token: newToken(), enabled: !!enabled, ...flags, passwordVersion: passwordHash ? 1 : 0 });
      else await t.update(bookShares).set({ enabled, ...flags, passwordVersion: passwordHash === undefined ? undefined : sql`${bookShares.passwordVersion} + 1`, updatedAt: sql`now()` }).where(eq(bookShares.bookId, b.id));
      // first enable publishes; so does switching auto-update on (the share is then current)
      if ((enabled && !s?.publishedDoc) || (autoUpdate && !s?.autoUpdate)) await publish(t, b.id, b.doc, b.version);
    });
    return state(req.user!.id, req.params.id);
  });

  app.post('/api/books/:id/share/publish', { ...auth, schema: { params: Params } }, async req => {
    await tx(async t => {
      const { b, s } = await lock(t, req.user!.id, req.params.id);
      if (!s) throw notFound();
      await publish(t, b.id, b.doc, b.version);
    });
    return state(req.user!.id, req.params.id);
  });

  app.post('/api/books/:id/share/rotate', { ...auth, schema: { params: Params } }, async req => {
    await tx(async t => {
      const { b, s } = await lock(t, req.user!.id, req.params.id);
      if (!s) throw notFound();
      await t.update(bookShares).set({ token: newToken(), updatedAt: sql`now()` }).where(eq(bookShares.bookId, b.id));
    });
    return state(req.user!.id, req.params.id);
  });

  /* ---------- public: no login; unknown, disabled and deleted all read as the same 404 ---------- */
  const live = (token: string) => {
    if (!TOKEN.test(token)) throw notFound();
    return and(eq(bookShares.token, token), eq(bookShares.enabled, true), isNotNull(bookShares.publishedDoc), isNull(books.deletedAt));
  };
  const TokenParams = z.object({ token: z.string() });
  const secret = config.LIKE_COOKIE_SECRET;

  /** enabled → not expired (410) → unlocked or the owner (401). The errors say nothing about the book. */
  async function gate(reply: FastifyReply, token: string) {
    reply.header('X-Robots-Tag', 'noindex').header('Cache-Control', 'no-store');
    const [s] = await db.select({
      bookId: books.id, ownerId: books.ownerId, hash: bookShares.passwordHash, version: bookShares.passwordVersion, guestbook: bookShares.guestbookEnabled, autoApprove: bookShares.guestbookAutoApprove,
      expired: sql<boolean>`coalesce(${bookShares.expiresAt} <= now(), false)`,
    }).from(bookShares).innerJoin(books, eq(books.id, bookShares.bookId)).where(live(token));
    if (!s) throw notFound();
    if (s.expired) throw httpError(410, 'expired', 'Link đã hết hạn.');
    return s;
  }
  app.decorateRequest('share', null);
  app.addHook('preHandler', async (req, reply) => {
    const route = req.routeOptions.url;
    if (!route || !GATED.test(route) || route === '/api/s/:token/unlock') return;
    const token = (req.params as { token: string }).token, s = await gate(reply, token);
    if (s.hash && !unlockValid(req.cookies[unlockCookie(token)], secret, token, s.version)
      && (await loadSessionUser(db, req, reply, config.COOKIE_SECURE))?.id !== s.ownerId) throw httpError(401, 'password_required', 'Cần mật khẩu để mở link này.');
    req.share = { bookId: s.bookId, ownerId: s.ownerId, guestbook: s.guestbook, autoApprove: s.autoApprove }; // routes reuse it instead of looking the token up again
  });

  // wrong tries per (book, IP) in Postgres, so every serverless instance shares the count; the book, not the token: rotating the link must not reset it
  // shortcut: a guesser rotating IPs gets 5 tries per IP per window; add a per-book ceiling if that is ever seen.
  const recent = sql`now() - make_interval(secs => ${FAIL_WINDOW / 1000})`;
  const failKey = (bookId: string, ip: string) => and(eq(shareUnlockFails.bookId, bookId), eq(shareUnlockFails.ip, ip));
  app.post('/api/s/:token/unlock', { config: publicLimit(30), schema: { params: TokenParams, body: z.object({ password: z.string().max(128) }) } }, async (req, reply) => {
    const { token } = req.params, s = await gate(reply, token);
    if (!s.hash) return reply.code(204).send();
    // counted before the (slow) check, atomically: parallel tries each see their own number, so only 5 ever reach verifyPassword.
    // A row older than the window starts over.
    const [f] = await db.insert(shareUnlockFails).values({ bookId: s.bookId, ip: req.ip, fails: 1 }).onConflictDoUpdate({ target: [shareUnlockFails.bookId, shareUnlockFails.ip],
      set: { fails: sql`case when ${shareUnlockFails.since} > ${recent} then ${shareUnlockFails.fails} + 1 else 1 end`, since: sql`case when ${shareUnlockFails.since} > ${recent} then ${shareUnlockFails.since} else now() end` } })
      .returning({ n: shareUnlockFails.fails });
    if (f!.n > MAX_FAILS) throw httpError(429, 'too_many_attempts', 'Bạn đã nhập sai quá nhiều lần. Hãy thử lại sau 10 phút.');
    if (!await verifyPassword(s.hash, req.body.password)) throw httpError(401, 'wrong_password', 'Mật khẩu chưa đúng.');
    await db.delete(shareUnlockFails).where(failKey(s.bookId, req.ip));
    reply.setCookie(unlockCookie(token), encodeUnlock({ tokenHash: tokenHash(token), passwordVersion: s.version, exp: Date.now() + UNLOCK_DAYS * DAY }, secret),
      { path: '/', httpOnly: true, sameSite: 'lax', secure: config.COOKIE_SECURE, maxAge: UNLOCK_DAYS * 86_400 });
    return reply.code(204).send();
  });

  // the shared viewer calls this once the page has been visible for 3 s; one count per browser per book per 24 h (bs_viewed)
  app.post('/api/s/:token/view', { config: publicLimit(30), schema: { params: TokenParams } }, async (req, reply) => {
    const { bookId, ownerId } = req.share!, ua = req.headers['user-agent'] ?? '';
    if (!ua || BOT_UA.test(ua) || (await loadSessionUser(db, req, reply, config.COOKIE_SECURE))?.id === ownerId) return reply.code(204).send();
    const jar = decodeViewed(req.cookies[VIEW_COOKIE], secret);
    if (!takeView(jar, bookId)) return reply.code(204).send();
    // shortcut: a script without cookies counts every call (30/min/IP); add a per-IP cap if views ever rank books.
    await db.insert(bookStats).values({ bookId, viewCount: 1, lastViewedAt: sql`now()` })
      .onConflictDoUpdate({ target: bookStats.bookId, set: { viewCount: sql`${bookStats.viewCount} + 1`, lastViewedAt: sql`now()` } });
    reply.setCookie(VIEW_COOKIE, encodeViewed(jar, secret), { path: '/api/s', httpOnly: true, sameSite: 'lax', secure: config.COOKIE_SECURE, maxAge: 86_400 });
    return reply.code(204).send();
  });

  previewRoutes(app, state, site);
  const likes = likeRoutes(app);
  letterRoutes(app);

  app.get('/api/s/:token', { config: publicLimit(60), schema: { params: TokenParams } }, async (req, reply) => {
    reply.header('X-Robots-Tag', 'noindex').header('Cache-Control', 'no-store');
    const sh = req.share!, { user, jar } = await likes.visitor(req, reply);
    const [s] = await db.select({
      doc: bookShares.publishedDoc, publishedAt: bookShares.publishedAt, ...likes.columns(user),
      publicCount: sql<number>`coalesce(${bookStats.publicCount}, 0)`.mapWith(Number),
    })
      .from(bookShares).leftJoin(bookStats, eq(bookStats.bookId, bookShares.bookId)).where(eq(bookShares.bookId, sh.bookId));
    if (!s?.doc) throw notFound();
    const [assets, videos] = await Promise.all([
      assetUrls(db, app.storage, sh.ownerId, assetIds(s.doc)), // published_doc's images only
      videoUrls(db, app.storage, sh.ownerId, videoIds(s.doc), true), // and its clips whose rights are (still) confirmed
    ]);
    return { ...meta(s.doc), doc: s.doc, publishedAt: s.publishedAt, like: likes.view(user, jar, { ...sh, ...s }), mailbox: { guestbookEnabled: sh.guestbook, publicCount: s.publicCount },
      assetUrls: assets, videoUrls: videos };
  });

  // a song of the published copy: ready, rights confirmed (or a voice note), owned by the book's owner or a voice wish to this book; anything else is the same 404
  app.get('/api/s/:token/audio/:trackId/url', { config: publicLimit(120), schema: { params: TokenParams.extend({ trackId: z.string() }) } }, async (req, reply) => {
    reply.header('X-Robots-Tag', 'noindex').header('Cache-Control', 'no-store');
    const { trackId } = req.params;
    if (!app.storage || !UUID.test(trackId)) throw notFound();
    const [a] = await db.select({ key: audioTracks.storageKey, title: audioTracks.title, artist: audioTracks.artist, gainDb: audioTracks.gainDb }).from(bookShares)
      .innerJoin(books, eq(books.id, bookShares.bookId))
      .innerJoin(audioTracks, and(eq(audioTracks.id, trackId), or(eq(audioTracks.ownerId, books.ownerId), wishClips(books.id)), eq(audioTracks.status, 'ready'), shareable()))
      .where(and(live(req.params.token), sql`strpos(${bookShares.publishedDoc}::text, ${`"audio:${trackId}"`}) > 0`));
    if (!a) throw notFound();
    return { ...(await app.storage.presignGet(a.key)), title: a.title, artist: a.artist, gainDb: a.gainDb };
  });

  app.get('/api/s/:token/assets/:assetId', { config: publicLimit(600), schema: { params: TokenParams.extend({ assetId: z.string() }), querystring: SizeQuery } }, async (req, reply) => {
    reply.header('X-Robots-Tag', 'noindex');
    const { assetId } = req.params;
    if (!UUID.test(assetId)) throw notFound();
    // only images the published copy uses (hidden pages are gone from it), owned by the book's owner
    const [a] = await db.select({ a: assets }).from(bookShares)
      .innerJoin(books, eq(books.id, bookShares.bookId))
      .innerJoin(assets, and(eq(assets.id, assetId), eq(assets.ownerId, books.ownerId)))
      .where(and(live(req.params.token), sql`strpos(${bookShares.publishedDoc}::text, ${`"asset:${assetId}"`}) > 0`));
    if (!a) throw notFound();
    return sendAsset(app, reply, a.a, req.query.size);
  });
}
