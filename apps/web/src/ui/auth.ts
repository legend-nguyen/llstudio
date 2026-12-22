// Who is signed in and which DocStore the engine uses: guest = IndexedDbDocStore, user = CloudDocStore(bookId).
import { mapTracks, parseDoc, type DocStore, type LikeState, type TrackRef } from '@bs/shared';
import { create } from 'zustand';
import type { Engine } from '../core/engine';
import { loadFonts } from '../core/render';
import { loadTheme } from '../themes';
import { ApiError, api } from '../store/api';
import { cloudAudio, forgetLocal, localAudio, moveLocalToCloud } from '../store/audioLibrary';
import { CloudDocStore, clearGuest, guestForImport, wipeUserCache, type ConflictChoice } from '../store/CloudDocStore';
import { hasGuestDoc, IndexedDbDocStore } from '../store/IndexedDbDocStore';
import type { UrlMap, VideoUrlMap } from '../store/assetUrls';
import { SharedDocStore, type MailboxInfo } from '../store/SharedDocStore';
import { ask } from './ask';

export interface User { id: string; email: string; name: string | null; avatarUrl: string | null }
export interface BookMeta { id: string; title: string; themeKey: string; version: number; updatedAt: string; shared: boolean; likeCount: number; unreadCount: number; pendingCount: number; viewCount: number; lastViewedAt: string | null; hasPassword: boolean; expiresAt: string | null }

interface AccountState {
  user: User | null;
  /** null until /api/me has answered (and after logout, until the reload). */
  store: DocStore | null;
  bookId: string | null;
  panel: 'shelf' | 'history' | 'mailbox' | 'templates' | null;
  /** Set while the 409 dialog is open: call with the user's choice. */
  conflict: ((c: ConflictChoice) => void) | null;
  /** This device has a guest book that can still be uploaded. */
  hasGuest: boolean;
  /** Ask once per user whether to upload it. */
  guestOffer: boolean;
  /** Book whose "Chia sẻ" dialog is open ('' = guest: the sign-in prompt). */
  sharing: string | null;
  /** Share-link viewer: why the book could not be shown. */
  sharedError: string | null;
  /** Share-link viewer: the token of a password-protected link not yet unlocked (the lock screen). */
  sharedLock: string | null;
}
export const useAccount = create<AccountState>(() => ({ user: null, store: null, bookId: null, panel: null, conflict: null, hasGuest: false, guestOffer: false, sharing: null, sharedError: null, sharedLock: null }));

const LAST = (u: User) => `bs:lastBook:${u.id}`, ASKED = (u: User) => `bs:guestAsked:${u.id}`;
const askConflict = () => new Promise<ConflictChoice>(res => useAccount.setState({ conflict: c => { useAccount.setState({ conflict: null }); res(c); } }));
const me = () => useAccount.getState().user!;
/** GET /api/me answers 204 (no body) when signed out. */
const getMe = async () => await api<User | undefined>('/api/me').catch(() => null) ?? null;

export async function initAccount() {
  const list = api<BookMeta[]>('/api/books'); list.catch(() => undefined); // together with /api/me, not after it; a guest's 401 is ignored
  const user = await getMe(); // signed out, offline or no API: guest
  // the user's own songs (titles for the player, the editor's library, the share dialog): loaded once, refreshed by the editor
  if (!user) { useAccount.setState({ store: new IndexedDbDocStore() }); void localAudio.list(); return; }
  useAccount.setState({ user }); void cloudAudio.list().catch(() => undefined);
  try {
    const last = localStorage.getItem(LAST(user));
    const books = await list;
    openBook(books.find(b => b.id === last)?.id ?? books[0]?.id ?? await createBook('playroom'));
  } catch (e) {
    console.error('[book-studio] Không mở được sách trên máy chủ — dùng sách trên máy này.', e);
    useAccount.setState({ user: null, store: new IndexedDbDocStore() }); void localAudio.list();
    return;
  }
  // the guest book exists only once it has been edited (the engine saves on commit)
  const hasGuest = await hasGuestDoc().catch(() => false);
  useAccount.setState({ hasGuest, guestOffer: hasGuest && !localStorage.getItem(ASKED(user)) });
}

/** Google sign-in in a popup so the open page survives; the callback page answers on this channel (window.opener is cut by Google's COOP). */
let authChannel: BroadcastChannel | undefined;
export function signIn() {
  if (!authChannel) { authChannel = new BroadcastChannel('bs-auth'); authChannel.onmessage = () => { if (!useAccount.getState().user) void initAccount(); }; }
  const w = 480, h = 640;
  const p = window.open('/api/auth/google', 'bs-login', `popup,width=${w},height=${h},left=${screenX + (outerWidth - w) / 2},top=${screenY + (outerHeight - h) / 2}`);
  if (!p) location.href = '/api/auth/google'; // popup blocked: full-page redirect as before
}

/** /s/<token>: the published copy, no account, no login prompt. Gated links answer 401 (lock screen) or 410 (expired). */
export async function initShared(token: string) {
  if (!document.querySelector('meta[name=robots]')) { const meta = document.createElement('meta'); meta.name = 'robots'; meta.content = 'noindex'; document.head.append(meta); }
  try {
    // who is reading decides the letters panel (write / "Thư của tôi" vs. the Google sign-in link); a failure = logged out
    const [r, user] = await Promise.all([api<{ doc: unknown; like: LikeState; mailbox: MailboxInfo; assetUrls?: UrlMap; videoUrls?: VideoUrlMap }>(`/api/s/${encodeURIComponent(token)}`), getMe()]);
    useAccount.setState({ user, sharedLock: null, store: new SharedDocStore(token, parseDoc(r.doc), r.like, r.mailbox, r.assetUrls, r.videoUrls) });
    countView(token);
  } catch (e) {
    if (e instanceof ApiError && e.code === 'password_required') useAccount.setState({ sharedLock: token });
    else useAccount.setState({ sharedLock: null, sharedError: e instanceof ApiError && e.status === 404 ? 'Link này không còn được chia sẻ' : e instanceof ApiError && e.status === 410 ? 'Link đã hết hạn' : 'Không tải được sách, thử lại sau nhé' });
  }
}

/** Lock screen → POST unlock (sets the 7-day cookie) → load the book. Errors are the server's Vietnamese messages. */
export async function unlockShared(token: string, password: string) {
  await api(`/api/s/${encodeURIComponent(token)}/unlock`, { method: 'POST', body: { password } });
  await initShared(token);
  // the password was right but the cookie did not stick (in-app browsers often block it): say so instead of the same lock screen
  if (useAccount.getState().sharedLock === token) throw new ApiError(0, 'cookie_blocked', 'Trình duyệt này đang chặn cookie nên chưa mở được sách. Hãy mở link bằng Chrome hoặc Safari.');
}

/** One view once the page has been visible for 3 s in a row; automation is not counted (the server drops bots, owners and repeats). */
function countView(token: string) {
  if (navigator.webdriver) return;
  let t = 0;
  const send = () => { document.removeEventListener('visibilitychange', arm); void api(`/api/s/${encodeURIComponent(token)}/view`, { method: 'POST' }).catch(() => undefined); };
  const arm = () => { clearTimeout(t); if (document.visibilityState === 'visible') t = window.setTimeout(send, 3000); };
  document.addEventListener('visibilitychange', arm); arm();
}

export function openBook(id: string) {
  const user = me(), prev = useAccount.getState().store;
  if (prev instanceof CloudDocStore && prev.bookId === id) { useAccount.setState({ panel: null }); return; }
  localStorage.setItem(LAST(user), id); // the last book per device
  useAccount.setState({ bookId: id, store: new CloudDocStore(user.id, id, askConflict), panel: null });
}

export async function createBook(themeKey: string) {
  const th = await loadTheme(themeKey);
  return (await api<{ id: string }>('/api/books', { method: 'POST', body: { doc: parseDoc(th.defaultDoc(th)) } })).id;
}

/** Changing theme = changing book. The one being left is kept (guest: a draft per theme; account: it stays on the shelf);
 *  the new theme brings back its own book, or starts one from a random template of that theme. */
export async function switchTheme(engine: Engine, key: string) {
  const fresh = async () => { const t = (await import('../core/bookTemplates')).randomTemplate(key); return parseDoc(t.build(await loadTheme(key), {})); };
  const { user, store } = useAccount.getState();
  if (user) {
    await engine.saveNow();
    const b = (await api<BookMeta[]>('/api/books')).find(b => b.themeKey === key); // newest first
    openBook(b?.id ?? (await api<{ id: string }>('/api/books', { method: 'POST', body: { doc: await fresh() } })).id);
    return;
  }
  if (!(store instanceof IndexedDbDocStore)) return;
  await store.saveDraft(engine.doc);
  const doc = await store.draft(key) ?? await fresh();
  await loadFonts(doc, await loadTheme(key));
  engine.applyDoc(doc); engine.commit(); engine.saveSoon();
}

/** Guest book → account (POST /api/import); the local copy is cleared only once the server has it. The guest's songs
 *  go up first if wanted ('local:' → 'audio:', rights unconfirmed); their blobs are removed only after the import. */
export async function uploadGuest() {
  // the quota can stop it at an image upload or at the import itself; either way the book stays on this device
  const full = (e: unknown): never => {
    throw e instanceof ApiError && e.code === 'image_quota'
      ? new ApiError(e.status, e.code, `Tài khoản của bạn đã hết dung lượng để đưa sách lên. ${e.message} Sách vẫn được giữ trên máy này.`) : e;
  };
  let docs = await guestForImport().catch(full);
  if (!docs.length) return;
  const n = (await localAudio.list().catch(() => ({ count: 0 }))).count, v = (await localAudio.voices().catch(() => ({ used: { count: 0 } }))).used.count;
  const what = [n ? `${n} bài nhạc` : '', v ? `${v} lời nhắn` : ''].filter(Boolean).join(' và ');
  const moved = what && await ask(`Đưa cả ${what} lên tài khoản?`, 'Đưa lên') ? await moveLocalToCloud() : new Map<TrackRef, TrackRef>();
  if (moved.size) docs = docs.map(d => mapTracks(d, r => moved.get(r) ?? r));
  // shortcut: a failure after the first import leaves the guest copy, so a retry re-imports the earlier ones; fine while uploads are rare
  const ids: string[] = [];
  for (const doc of docs) ids.push((await api<{ id: string }>('/api/import', { method: 'POST', body: { doc } }).catch(full)).id);
  await clearGuest(); await forgetLocal([...moved.keys()]).catch(() => undefined);
  if (moved.size) void cloudAudio.list().catch(() => undefined);
  useAccount.setState({ hasGuest: false });
  openBook(ids[0]!);
}
export function dismissGuestOffer() { localStorage.setItem(ASKED(me()), '1'); useAccount.setState({ guestOffer: false }); }

/** Drops every trace of the user on this device, then reloads into guest mode. */
async function leave(user: User) {
  const s = useAccount.getState().store;
  if (s instanceof CloudDocStore) s.close();
  await wipeUserCache(user.id).catch(() => undefined);
  localStorage.removeItem(LAST(user)); localStorage.removeItem(ASKED(user));
  location.reload();
}
export async function logout() {
  const s = useAccount.getState().store;
  if (s instanceof CloudDocStore && s.dirty && !await ask('Còn thay đổi chưa lưu lên máy chủ — đăng xuất bây giờ sẽ mất chúng. Vẫn đăng xuất?', 'Đăng xuất')) return;
  await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
  await leave(me());
}
export async function deleteAccount() {
  if (!await ask('Xoá tài khoản sẽ xoá VĨNH VIỄN tất cả sách, ảnh và lịch sử phiên bản của bạn trên máy chủ. Tiếp tục?', 'Tiếp tục')) return;
  if (!await ask('Chắc chắn chưa? Không thể khôi phục sau khi xoá.', 'Xoá tài khoản')) return;
  await api('/api/me', { method: 'DELETE' });
  await leave(me());
}
