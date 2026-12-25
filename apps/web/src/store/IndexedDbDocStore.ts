// Persistence (IndexedDB — images can be several MB, too big for localStorage). The DB/store/key names
// are fixed: guest books saved by the first version of the app must still open.
// The only module that touches IndexedDB or doc.assets.
import { DATA_URL, mapStrings, parseDoc, uid, type Doc, type DocStore, type ImageSize, type NormalizedImage, type TrackRef } from '@bs/shared';
import { normalizeImage } from '../core/images/normalize';
import { loadTheme } from '../themes';
import { localSource, saveLocalGain } from './audioLibrary';

// v2 (phase 14b) adds the 'audio' store (guest songs, see audioLibrary), v3 (15a) 'assets' (guest images as WebP blobs);
// 'kv' and its 'doc' key are untouched
const DB = 'pinwheel-book-editor', STORE = 'kv', KEY = 'doc', IMAGES = 'assets';
// phase 24b: the book each theme left behind on a theme switch, `theme:<key>` in 'kv' (images stay in the shared 'assets' store)
const DRAFT = (k: string) => 'theme:' + k, DRAFTS = () => IDBKeyRange.bound('theme:', 'theme;', false, true);
let dbp: Promise<IDBDatabase> | null = null;
const open = () => dbp ??= new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open(DB, 3);
  r.onupgradeneeded = () => { for (const s of [STORE, 'audio', IMAGES]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
  r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); dbp = null; }; res(db); };
  r.onerror = () => { dbp = null; rej(r.error ?? new Error('IndexedDB')); };
});
export async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode), req = fn(t.objectStore(store));
    t.oncomplete = () => res(req.result); t.onerror = t.onabort = () => rej(t.error ?? new Error('IndexedDB')); // quota errors at commit only fire 'abort'
  });
}
export const hasGuestDoc = () => tx<number>('readonly', s => s.count(KEY)).then(n => n > 0);
export const blobToDataUrl = (b: Blob) => new Promise<string>((res, rej) => {
  const fr = new FileReader(); fr.onload = () => res(fr.result as string); fr.onerror = () => rej(fr.error ?? new Error('FileReader')); fr.readAsDataURL(b);
});

/** A guest image (the 'assets' store, key = id); `at` keeps "Ảnh của bạn" oldest first. */
interface ImageRec extends NormalizedImage { id: string; at: number }

export class IndexedDbDocStore implements DocStore {
  // shortcut: data URLs normalize can't read (old SVGs, broken files) stay in doc.assets as before; drop once no guest doc has them
  private assets: Record<string, string> = {};
  private images = new Map<string, ImageRec>();
  private urls = new Map<string, string>(); // object URLs, `<id>|<size>`, revoked by close()
  /** Data-URL images the last load() moved into the 'assets' store (the one-time "Đã tối ưu N ảnh" toast). */
  migrated = 0;

  /** null = nothing saved or storage unavailable. Throws ZodError if the saved doc is invalid,
   *  so the caller never silently saves a default doc over it. */
  async load(): Promise<Doc | null> {
    const raw = await tx<unknown>('readonly', s => s.get(KEY)).catch(() => null);
    if (raw == null) return null;
    const doc = parseDoc(raw);
    const recs = await tx<ImageRec[]>('readonly', s => s.getAll(), IMAGES).catch(() => []);
    recs.sort((a, b) => a.at - b.at).forEach(r => this.images.set(r.id, r));
    // pre-15a docs: every data URL becomes a WebP record (doc.assets ids kept), then the doc is saved without them
    this.assets = {};
    const r = await this.absorb(doc); this.migrated = r.n;
    if (r.n || r.inline) await this.save(r.doc);
    return r.doc;
  }
  /** Every data URL of `src` into the 'assets' store: doc.assets under the SAME ids, inline ones under new ids. */
  private async absorb(src: Doc) {
    let n = 0; const inline = new Map<string, string>(), urls: string[] = [];
    for (const [id, u] of Object.entries(src.assets)) if (await this.adopt(id, u)) n++;
    mapStrings({ ...src, assets: {} }, s => (DATA_URL.test(s) && urls.push(s), s));
    for (const u of urls) if (!inline.has(u)) { const id = uid('a'); if (await this.adopt(id, u)) n++; inline.set(u, 'asset:' + id); }
    return { n, inline: urls.length, doc: { ...parseDoc(mapStrings({ ...src, assets: {} }, s => inline.get(s) ?? s)), assets: { ...this.assets } } };
  }
  /** A data URL into the 'assets' store under `id`; false (kept as a data URL) when it is not a JPG/PNG/WebP/GIF. */
  private async adopt(id: string, src: string) {
    try { await this.keep(id, await normalizeImage(await (await fetch(src)).blob())); return true; }
    catch { this.assets[id] = src; return false; }
  }
  private async keep(id: string, img: NormalizedImage) {
    const r: ImageRec = { ...img, id, at: Date.now() };
    await tx('readwrite', s => s.put(r, id), IMAGES); this.revoke(id); this.images.set(id, r); delete this.assets[id];
  }
  private revoke(id: string) { for (const z of ['full', 'thumb']) { const u = this.urls.get(`${id}|${z}`); if (u) URL.revokeObjectURL(u); this.urls.delete(`${id}|${z}`); } }
  /** The book is closed (new store / unmount): its object URLs go. assetUrl() makes new ones if asked again. */
  close() { this.urls.forEach(u => URL.revokeObjectURL(u)); this.urls.clear(); }

  // this.assets holds only unconverted legacy images, so a removed image stays removed
  async save(doc: Doc) { await tx('readwrite', s => s.put({ ...doc, assets: this.assets }, KEY)); }
  async clear() { this.assets = {}; this.close(); this.images.clear(); await tx('readwrite', s => s.clear(), IMAGES); await tx('readwrite', s => s.delete(KEY)); await tx('readwrite', s => s.delete(DRAFTS())); }
  /** Theme switch: keep the book being left (overwrites that theme's older draft). */
  async saveDraft(doc: Doc) { await tx('readwrite', s => s.put({ ...doc, assets: this.assets }, DRAFT(doc.theme))); }
  /** The book a theme was left with, null = none. Throws on an invalid one (never replaced silently). */
  async draft(key: string): Promise<Doc | null> { const raw = await tx<unknown>('readonly', s => s.get(DRAFT(key))); return raw == null ? null : parseDoc(raw); }
  /** Every draft except the open book's theme (that one is stale: the open book replaced it). */
  async drafts(except: string): Promise<Doc[]> { return (await tx<unknown[]>('readonly', s => s.getAll(DRAFTS()))).map(r => parseDoc(r)).filter(d => d.theme !== except); }
  async putAsset(img: NormalizedImage) {
    for (const r of this.images.values()) if (r.sourceSha256 === img.sourceSha256) return 'asset:' + r.id;
    const id = uid('a'); await this.keep(id, img); return 'asset:' + id;
  }
  assetUrl(ref: string, size: ImageSize = 'full') {
    if (!ref.startsWith('asset:')) return ref;
    const id = ref.slice(6), r = this.images.get(id), k = `${id}|${size}`;
    if (!r) return this.assets[id] ?? '';
    let u = this.urls.get(k); if (!u) this.urls.set(k, u = URL.createObjectURL(r[size]));
    return u;
  }
  listAssets() { return [...this.images.keys(), ...Object.keys(this.assets)].map(id => 'asset:' + id); }
  removeAsset(ref: string) { const id = ref.slice(6); delete this.assets[id]; this.revoke(id); if (this.images.delete(id)) void tx('readwrite', s => s.delete(id), IMAGES).catch(() => undefined); }
  /** The normalized image behind a ref (guest → account upload reuses it), if it has one. */
  image(ref: string): NormalizedImage | undefined { return this.images.get(ref.slice(6)); }
  /** Legacy export format: every image embedded as a (WebP) data URL in `assets`. */
  async exportDoc(doc: Doc): Promise<Doc> {
    const assets = { ...this.assets };
    for (const r of this.images.values()) assets[r.id] = await blobToDataUrl(r.full);
    return { ...doc, assets };
  }
  // merged, not replaced: keeps images the current doc still points to
  async importDoc(json: unknown) { const { doc } = await this.absorb(parseDoc(json)); await loadTheme(doc.theme); return doc; } // the editor applies it at once (Engine.applyDoc is sync)
  // guest songs only: an account's 'audio:' refs need the account
  async trackSource(ref: TrackRef) { return ref.startsWith('local:') ? localSource(ref) : null; }
  saveGain(ref: TrackRef, db: number) { if (ref.startsWith('local:')) void saveLocalGain(ref, db).catch(() => undefined); }
}

export function downloadJSON(obj: unknown, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: 'application/json' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
