// The app object of legacy main.js: renderer, scene, camera choreography, view-mode interaction, loop, commit/save.
// React owns the DOM chrome; it talks to the engine through methods and the typed events below.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CAMERA_FAR, CAMERA_FOV, CAMERA_NEAR, CAMERA_UP, CH, COVER_H, CW, PH, PW, QUALITY_LEVELS, PX, parseQuality, type Quality, PY, TONE_MAPPING_EXPOSURE, judgeQuality, type QualityProbe,
  History, clamp, defaultMusic, hasTokens, hitTest, parseDoc, slideshowSettings, spreadSeconds, videoTarget, voiceTarget, zoomTarget, type Doc, type DocSnapshot, type DocStore, type FontKey, type MusicSettings, type Page, type Surface, type VoiceElement,
} from '@bs/shared';
import { Book, type PickResult, type Turn } from './book';
import { ToyManager } from './toys';
import { AudioManager, type AudioState } from './audio/AudioManager';
import { clearImages, earlyFontWait, fontsReady, hasFont, isAnimated, loadFonts, onImageLoaded, tocLayout, usedFonts } from './render';
import { VideoPlayer } from './video/player';
import { ANIM_LOOP_S, Slideshow, cameraMotion, drift, type SlideState } from './slideshow';
import { getTheme, loadTheme } from '../themes';
import type { Environment, Theme } from '../themes/types';

export type Mode = 'view' | 'edit';
export type Tab = 'page' | 'scene' | 'site' | 'sound';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'offline';
/** Editor selection: the active surface (page id | 'cover') and the selected element on it. */
export interface Sel { surf: string | null; id: string | null }
export interface EngineEvents {
  spread: number; docVersion: number; saveStatus: SaveStatus; mode: Mode; tab: Tab; selection: Sel;
  /** `#chat` link followed: open the chat panel. */
  chat: boolean;
  /** Id of the selected element being edited in place (textarea over the page), or null. */
  inline: string | null;
  /** Id of the photo being reframed (crop mode over the selection box), or null. */
  cropping: string | null;
  /** `action: 'quality'` = clicking it opens the quality picker. */
  toast: { text: string; action?: 'quality' };
  /** Render quality: the QUALITY_LEVELS index in use and whether the loop picks it. */
  quality: { level: number; auto: boolean };
  /** Selected toy in the scene tab (ring on the floor), or null. */
  toy: string | null;
  /** Live edit of site / chat fields (no commit yet): the hero, nav and chat re-read the doc. */
  site: number;
  /** Music player (throttled). */
  audio: AudioState;
  /** Images being optimized / uploaded (progress 0..1, cancel). */
  uploads: UploadJob[];
  /** Hands-free playback (view mode). */
  slideshow: SlideState;
  /** Id of the photo open large (view mode), or null. */
  lightbox: string | null;
}
export interface UploadJob { id: string; name: string; p: number; cancel: () => void }
type Listener = (v: never) => void;

declare global { interface Window { __app?: Engine } }

const QUALITY_KEY = 'bs:quality';
/** The slideshow's first voice note on a spread starts once the turn has settled. */
const VOICE_DELAY_MS = 1000;
const cssVar = (n: string) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n)) || 0;
/** Editor panel sizes (only media queries change them): read on resize / entering edit, not per frame — getComputedStyle after placeStages' writes forces a style recalc. */
const panelVars = () => ({ L: cssVar('--L'), R: cssVar('--R'), T: cssVar('--T') });

export class Engine {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera: THREE.PerspectiveCamera;
  readonly book: Book; readonly toys: ToyManager; readonly audio: AudioManager; readonly history = new History(); readonly slides: Slideshow; readonly video: VideoPlayer;
  doc!: Doc; theme!: Theme; env: Environment | null = null;
  mode: Mode = 'view'; tab: Tab = 'page'; paused = false; sel: Sel = { surf: null, id: null }; inline: string | null = null; cropping: string | null = null; toySel: string | null = null;
  /** The saved doc failed validation: never overwrite it with what is shown instead. */
  readOnly = false;
  lightbox: string | null = null; private lbResume = false;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');

  private pmrem: THREE.PMREMGenerator; private envRT: THREE.WebGLRenderTarget;
  private listeners = new Map<keyof EngineEvents, Set<Listener>>();
  private saveTimer: ReturnType<typeof setTimeout> | undefined; private midnight: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;
  private camPos = new THREE.Vector3(); private camLook = new THREE.Vector3();
  private tPos = new THREE.Vector3(); private tLook = new THREE.Vector3();
  private mouse = new THREE.Vector2(); private ndc = new THREE.Vector2();
  readonly ray = new THREE.Raycaster();
  private drag: { t: Turn; idx: number; x: number; th0: number; moved: boolean } | null = null;
  private down: [number, number] | null = null; private hoverToy: string | null = null;
  private hoverDirty = false; private hoverPt = { clientX: 0, clientY: 0 };
  private zoom = 1; private pts = new Map<number, [number, number]>(); private pinch = 0; // overview zoom: wheel / pinch / + − 0 in view mode
  private siteBack = 0; private siteRev = 0;
  private q = 0; // QUALITY_LEVELS index, raised by the loop on slow GPUs (phones, integrated graphics) unless the visitor picked one
  private autoQ = true; private shadowTick = 0; private motes = true; private qProbe: QualityProbe = null; private qStop = false;
  private coarse = matchMedia('(pointer: coarse)').matches; // phone / tablet
  private compiled: Promise<unknown> = Promise.resolve();
  private needRender = true; private stagesDirty = true; private wasTurning = false;
  private projScreen = new THREE.Matrix4(); private frustum = new THREE.Frustum();
  private stages = new Map<string, { el: HTMLElement; surf: HTMLElement }>();

  constructor(readonly canvas: HTMLCanvasElement, readonly store: DocStore) {
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: devicePixelRatio < 1.5 }); // MSAA on a hi-DPI screen costs a lot (phones, integrated GPUs) for edges already fine; shortcut: a manual 'Mượt' there gets jaggies, recreate the renderer if that matters
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; // re-rendered only when something moves (see the loop)
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = TONE_MAPPING_EXPOSURE;

    let saved: string | null = null; try { saved = localStorage.getItem(QUALITY_KEY); } catch { /* storage off: auto */ }
    this.setQuality(parseQuality(saved));
    if (this.autoQ) { // start where auto ended earlier in this tab (F5, sign-in), else one step down on a low-memory phone, instead of lagging until the first verdict
      let q: string | null = null; try { q = sessionStorage.getItem(QUALITY_KEY); } catch { /* storage off */ }
      const lvl = parseQuality(q), weak = this.coarse && ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
      if (lvl !== 'auto' || weak) this.applyQuality(lvl === 'auto' ? 1 : lvl, true);
    }
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = this.bakeEnv();
    this.scene.environmentIntensity = 0.35;

    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, innerWidth / innerHeight, CAMERA_NEAR, CAMERA_FAR);
    this.camera.up.set(...CAMERA_UP); // keeps "screen up" = −z in every view, incl. straight top-down

    this.book = new Book(this.scene, renderer, (r, s) => store.assetUrl(r, s));
    this.toys = new ToyManager(this.scene);
    this.video = new VideoPlayer({ book: this.book, url: r => store.videoUrl?.(r) ?? '', active: () => this.mode === 'view' && !this.paused && !this.lightbox });
    this.audio = new AudioManager({ music: () => this.music, pages: () => this.spreadPages(), viewing: () => this.mode === 'view', trackSource: r => store.trackSource(r), saveGain: (r, db) => store.saveGain(r, db) }, s => this.emit('audio', s));
    this.slides = new Slideshow({
      spread: () => this.book.spread, maxSpread: () => this.book.MAXS, goTo: s => this.goTo(s), settings: () => slideshowSettings(this.doc), busy: () => this.audio.voiceBusy || this.voiceQueue.length > 0 || this.video.busy,
      dwell: s => { const p = this.doc.pages, pages = [p[2 * s - 3], p[2 * s - 2]]; return Math.max(spreadSeconds(this.doc, pages), pages.some(isAnimated) ? ANIM_LOOP_S : 0); },
    }, st => {
      // the open spread plays its animations (no "di chuột để xem" hint) while the show runs
      const b = this.book; if (b.playAll !== st.on) { b.playAll = st.on; b.opts.hint = !st.on; b.markAll(); }
      this.emit('slideshow', st);
    });
  }

  private bakeEnv() {
    const room = new RoomEnvironment(), rt = this.pmrem.fromScene(room, 0.04); room.dispose();
    this.scene.environment = rt.texture; return rt;
  }
  // three re-uploads canvas/image textures after a restore, but render-target contents (the PMREM env map) are gone; the old target's GL objects died with the context
  private onRestored = () => { this.envRT = this.bakeEnv(); this.renderer.shadowMap.needsUpdate = true; this.needRender = true; };
  private onVis = () => { if (!document.hidden) this.needRender = true; };

  /** Load (or default) doc → fonts → build → first frame. Resolves after the first frame is rendered. */
  async boot(): Promise<void> {
    let doc: Doc | null = null;
    try { doc = await this.store.load(); } catch (e) {
      console.error('[book-studio] Dữ liệu đã lưu không hợp lệ — mở sách mặc định và KHÔNG ghi đè dữ liệu cũ.', e);
      this.readOnly = true;
    }
    if (!doc) { const t = (await import('./bookTemplates')).randomTemplate(); doc = parseDoc(t.build(await loadTheme(t.themeKey), {})); }
    // themes other than playroom are lazy chunks; their mailbox / 3D-scene fonts (e.g. Tết porch plaque & couplets) should be there before building the room (syncDoc rebuilds it if they come later)
    const loading = loadTheme(doc.theme), fonts = Promise.all([fontsReady(), loadFonts(doc), loading.then(t => loadFonts(doc, t))]);
    await Promise.race([fonts, earlyFontWait()]); const theme = await loading;
    if (this.disposed) return;
    this.doc = doc;
    this.switchTheme(theme);
    this.applyScene();
    void this.music; // older docs: fill the theme's music defaults before the undo baseline
    this.history.reset(this.doc);
    this.on('spread', () => this.audio.sync()); this.on('docVersion', this.syncDoc);

    onImageLoaded(this.repaintImage);
    document.fonts.addEventListener('loadingdone', this.repaintAll);
    document.addEventListener('visibilitychange', this.onVis);
    const c = this.canvas;
    c.addEventListener('pointerdown', this.onDown); c.addEventListener('pointermove', this.onMove);
    c.addEventListener('pointerleave', this.onLeave); c.addEventListener('pointerup', this.onUp); c.addEventListener('wheel', this.onWheel, { passive: false });
    c.addEventListener('webglcontextrestored', this.onRestored); c.addEventListener('pointercancel', this.onCancel);
    addEventListener('keydown', this.onKey); addEventListener('resize', this.onResize);
    addEventListener('dragover', this.onWinDragOver); addEventListener('drop', this.onWinDrop);
    if (import.meta.env.DEV) window.__app = this; // handy for debugging in the console

    this.onResize(); // the phone may have been turned while the book was loading
    this.cameraTarget(); this.camPos.copy(this.tPos).add(new THREE.Vector3(0, 1.2, 1)); this.camLook.copy(this.tLook);
    this.emit('docVersion', this.doc.version); this.emit('spread', this.book.spread);
    this.emit('quality', { level: this.q, auto: this.autoQ });
    if (this.readOnly) this.emit('saveStatus', 'error');
    this.armMidnight();
    // build the scene's shader programs in parallel (KHR_parallel_shader_compile) instead of stalling the main thread inside the first render
    // three never settles this promise if a material is disposed meanwhile: start anyway after 5 s
    await (this.compiled = Promise.race([this.renderer.compileAsync(this.scene, this.camera).catch(() => {}), new Promise(r => setTimeout(r, 5000))]));
    if (this.disposed) return;
    return new Promise(res => this.startLoop(res));
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.saveTimer !== undefined) { clearTimeout(this.saveTimer); this.save(); } // don't drop a pending save (HMR / unmount)
    this.renderer.setAnimationLoop(null); clearTimeout(this.midnight); this.slides.stop();
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onDown); c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerleave', this.onLeave); c.removeEventListener('pointerup', this.onUp); c.removeEventListener('wheel', this.onWheel);
    c.removeEventListener('webglcontextrestored', this.onRestored); c.removeEventListener('pointercancel', this.onCancel);
    removeEventListener('keydown', this.onKey); removeEventListener('resize', this.onResize);
    removeEventListener('dragover', this.onWinDragOver); removeEventListener('drop', this.onWinDrop);
    document.fonts.removeEventListener('loadingdone', this.repaintAll);
    document.removeEventListener('visibilitychange', this.onVis);
    onImageLoaded(() => {}); clearImages(); // decoded images of this book would otherwise outlive it (next book, next store)
    this.video.dispose(); this.audio.dispose(); this.book.dispose(); this.toys.dispose(); this.env?.dispose(); this.env = null;
    // StrictMode/HMR reuse this canvas's GL context: leftover UNPACK_FLIP_Y makes the next renderer's empty 3D textures fail (texImage3D INVALID_OPERATION)
    const gl = this.renderer.getContext(); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.envRT.dispose(); this.pmrem.dispose(); this.renderer.dispose();
    this.listeners.clear();
    if (window.__app === this) delete window.__app;
  }

  /* ---------- events ---------- */
  on<K extends keyof EngineEvents>(k: K, f: (v: EngineEvents[K]) => void): () => void {
    let s = this.listeners.get(k); if (!s) this.listeners.set(k, s = new Set());
    const set = s; set.add(f); return () => { set.delete(f); };
  }
  private emit<K extends keyof EngineEvents>(k: K, v: EngineEvents[K]) { this.listeners.get(k)?.forEach(f => (f as (v: EngineEvents[K]) => void)(v)); }

  /* ---------- document ---------- */
  // persist + undo point
  commit() {
    if (!this.history.commit(this.doc)) return;
    this.emit('docVersion', ++this.doc.version);
    this.saveSoon();
  }
  saveSoon() {
    if (this.readOnly) { this.emit('saveStatus', 'error'); return; }
    this.emit('saveStatus', 'saving');
    clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.save(), 600);
  }
  /** Status reported by the store outside a save() call (cloud retries, offline). */
  setSaveStatus(s: SaveStatus) { this.emit('saveStatus', s); }
  private lastSave: Promise<void> = Promise.resolve();
  private save() {
    this.saveTimer = undefined;
    (this.lastSave = this.store.save(this.doc)).then(() => this.emit('saveStatus', 'saved'), () => this.emit('saveStatus', 'error'));
  }
  /** Resolves once every edit so far is saved, rejects if that save failed: before deleting a book, whose images the server
   *  frees only when no other saved book of the user uses them. */
  saveNow() { if (this.saveTimer !== undefined) { clearTimeout(this.saveTimer); this.save(); } return this.lastSave; }
  // repaint page(s) after data change; per-frame safe (no React update)
  markDirty(id?: string | null) { if (id) this.book.markDirty(id); else this.book.markAll(); }
  private panels = panelVars();
  private repaintAll = () => { this.book.markAll(); };
  private syncDoc = () => {
    this.audio.sync();
    const needPage = [...usedFonts(this.doc)].some(k => !hasFont(k as Parameters<typeof hasFont>[0]));
    if (!this.roomLacks.length && !needPage) return;
    void loadFonts(this.doc, this.theme, 60_000).then(() => this.compiled).then(() => { // rebuilding disposes materials: never while they compile
      if (this.disposed) return;
      if (this.roomLacks.some(k => hasFont(k))) this.rebuildEnv();
      if (needPage) this.book.markAll();
    });
  };
  /** Only the surfaces showing this image: a 40-image book would otherwise repaint + re-upload every page 40 times while loading. */
  private repaintImage = (src: string) => {
    const uses = (s: Surface) => (s.bg.type === 'image' && s.bg.src === src) || s.elements.some(e => (e.type === 'image' && e.src === src) || (e.type === 'video' && e.poster === src));
    if (uses(this.doc.cover)) this.book.markDirty('cover');
    for (const p of this.doc.pages) if (uses(p)) this.book.markDirty(p.id);
  };
  /** Day-counter tokens ({ngày:…}) change at local midnight: repaint only the surfaces holding one, then re-arm. */
  private armMidnight() {
    const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    this.midnight = setTimeout(() => {
      for (const s of [this.doc.cover, ...this.doc.pages])
        if (s.elements.some(e => hasTokens(e.type === 'button' ? e.label : e.type === 'text' || e.type === 'bubble' ? e.text : ''))) this.book.markDirty(s.id);
      this.armMidnight();
    }, next.getTime() - now.getTime() + 500);
  }
  rebuildBook() { this.book.build(this.doc, this.theme); this.stagesDirty = true; this.needRender = true; this.emit('spread', this.book.spread); }
  applyScene() { const s = this.doc.scene; this.env?.setVariant?.(s.variant); this.env?.setSun(s.sunAzimuth, s.sunElevation, s.sunIntensity); this.renderer.shadowMap.needsUpdate = true; this.needRender = true; }
  applySite() { this.emit('site', ++this.siteRev); }
  // swap in a whole document (undo / import / reset); uploaded assets stay with the store
  applyDoc(d: DocSnapshot) {
    this.doc = { ...d, version: this.doc.version + 1, assets: this.doc.assets };
    if (d.theme !== this.theme.key) this.switchTheme(getTheme(d.theme));
    else { this.book.build(this.doc, this.theme); this.toys.build(this.doc.toys, this.theme); }
    this.stagesDirty = true; this.applyScene();
    this.emit('docVersion', this.doc.version); this.emit('spread', this.book.spread);
  }
  /** doc.music, filled with the theme's defaults when the doc predates it. */
  get music(): MusicSettings { return this.doc.music ??= defaultMusic(this.theme.music.defaultPlaylist, this.theme.music.pageTurnStyle); }
  private spreadPages(): [Page | undefined, Page | undefined] { const s = this.book.spread, p = this.doc.pages; return s ? [p[2 * s - 3], p[2 * s - 2]] : [undefined, undefined]; }
  private switchTheme(th: Theme) {
    this.theme = th; this.zoom = 1; this.stagesDirty = true; this.needRender = true;
    this.buildRoom();
    const ui = th.ui, r = document.documentElement.style;
    r.setProperty('--accent', ui.accent); r.setProperty('--accent-ink', ui.accentInk); r.setProperty('--glass', ui.glass); r.setProperty('--ink', ui.ink);
    r.setProperty('--wood', ui.bg);
    try { localStorage.setItem('bs:themeVars', r.cssText); } catch { /* storage off: F5 shows the default colours */ } // index.html re-applies these before first paint
    this.book.build(this.doc, th); this.toys.build(this.doc.toys, th);
  }

  /* ---------- UI state ---------- */
  goTo(s: number) { const from = this.book.spread, r = this.book.goTo(s); if (r) this.turned(from); this.emit('spread', this.book.spread); return r; }
  // view mode: paper sound per leaf (the cover board sounds thick); the first opening of the cover may start the music
  private turned(from: number) {
    const to = this.book.spread; if (this.mode !== 'view') return;
    this.audio.turn(Math.abs(to - from), !from || !to); if (!from) this.audio.openCover();
    // a note stops with its page; in the slideshow the new spread's notes play once, in order, and hold the turn
    this.audio.stopVoice();
    this.voiceQueue = this.slides.state.on && !this.audio.prefs.muted ? this.spreadPages().flatMap(p => (p?.elements ?? []).filter((e): e is VoiceElement => e.type === 'voice' && !!e.src && !e.hidden)) : [];
    this.voiceAt = performance.now() + VOICE_DELAY_MS;
  }
  private voiceQueue: VoiceElement[] = []; private voiceAt = 0; private voiceSurf: [string, string] | null = null;
  /** Per frame: the slideshow's next queued note, and the playing note's progress to the page that shows it. */
  private voiceFrame() {
    if (this.voiceQueue.length && !this.audio.voiceBusy && performance.now() >= this.voiceAt) {
      if (this.slides.state.on && this.slides.state.playing) { this.audio.toggleVoice(this.voiceQueue.shift()!); this.voiceAt = performance.now() + 400; }
      else if (!this.slides.state.on) this.voiceQueue = [];
    }
    const v = this.audio.voiceProgress();
    if (v && this.voiceSurf?.[0] !== v.id) { const s = [this.doc.cover, ...this.doc.pages].find(x => x.elements.some(e => e.id === v.id)); this.voiceSurf = [v.id, s === this.doc.cover ? 'cover' : s?.id ?? '']; }
    this.book.setVoice(v && this.voiceSurf ? { id: v.id, p: v.p, surf: this.voiceSurf[1] } : null);
  }
  setPaused(v: boolean) {
    if (this.paused === v) return;
    this.paused = v;
    if (v) this.video.sync(); else this.needRender = true;
  }
  // legacy Editor.enter() / exit()
  setMode(m: Mode) {
    if (m === this.mode) return;
    this.slides.stop(); this.closeLightbox(); this.setLift(null); this.setCropping(null); this.audio.stopVoice();
    const b = this.book; this.mode = m; this.audio.setPreview(null); this.stagesDirty = true;
    b.opts.hint = m === 'view'; b.hovered = null; b.playAll = false; b.markAll();
    if (m === 'edit') { this.panels = panelVars(); this.emit('chat', false); this.emit('mode', m); this.setTab(this.tab); return; }
    this.toys.showRing(null); this.siteBack = 0; this.setSelection(this.sel.surf, null);
    this.emit('mode', m); this.toast('Chế độ xem — bấm “✎ Chỉnh sửa sách” để sửa tiếp');
  }
  setTab(t: Tab) {
    this.tab = t; this.stagesDirty = true; this.toys.showRing(t === 'scene' ? this.toySel : null);
    if (t !== 'page') { this.setSelection(this.sel.surf, null); this.book.playAll = false; }
    // the website tab previews the landing view (closed book + hero); come back to the same page afterwards
    const closed = t === 'site' || t === 'sound';
    if (closed && this.book.spread > 0) { this.siteBack = this.book.spread; this.goTo(0); }
    else if (!closed && this.siteBack) { const s = this.siteBack; this.siteBack = 0; if (this.book.spread === 0) this.goTo(s); }
    this.emit('tab', t);
  }
  setSelection(surf: string | null, id: string | null) {
    if (surf === this.sel.surf && id === this.sel.id) return;
    if (this.cropping && id !== this.cropping) this.setCropping(null);
    this.sel = { surf, id }; this.emit('selection', this.sel);
  }
  selectToy(id: string | null) {
    this.toys.showRing(this.tab === 'scene' ? id : null);
    if (id !== this.toySel) { this.toySel = id; this.emit('toy', id); }
  }
  setInline(id: string | null) { this.inline = id; this.emit('inline', id); }
  setCropping(id: string | null) { if (id !== this.cropping) { this.cropping = id; this.emit('cropping', id); } }
  toast(text: string, action?: 'quality') { this.emit('toast', { text, action }); }
  /** The visitor's pick ('auto' = the loop lowers it on slow devices); kept per device. */
  setQuality(v: Quality) {
    this.qProbe = null; this.qStop = false;
    this.applyQuality(v === 'auto' ? 0 : v, v === 'auto');
    try { localStorage.setItem(QUALITY_KEY, String(v)); } catch { /* storage off: this session only */ }
  }
  private applyQuality(level: number, auto: boolean) {
    const was = QUALITY_LEVELS[this.q]!, now = QUALITY_LEVELS[level]!;
    this.autoQ = auto; this.q = level; this.needRender = true;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, now.dpr)); this.applyShadows();
    if (this.env && (was.tex !== now.tex || was.fx !== now.fx)) this.rebuildEnv(); // floor texture size + mote count are baked in at build time
    this.emit('quality', { level: this.q, auto: this.autoQ });
  }
  /** Rebuild the current theme's room (fonts arrived / quality tier changed). */
  private roomLacks: FontKey[] = []; // fonts the room was built without (still downloading): syncDoc rebuilds it when they come
  private buildRoom() {
    const m = this.theme.ui.mailbox; this.roomLacks = m ? [m.nameFont, m.bodyFont].filter(k => !hasFont(k)) : [];
    this.env?.dispose(); this.env = this.theme.buildEnvironment(this.scene, this.renderer, QUALITY_LEVELS[this.q]!); this.applyShadows();
  }
  private rebuildEnv() {
    this.buildRoom(); this.applyScene(); this.toys.build(this.doc.toys, this.theme);
  }
  /** Shadow map size of the current tier on every shadow-casting light; a resized map is freed so three reallocates it. */
  private applyShadows() {
    const n = QUALITY_LEVELS[this.q]!.shadow;
    this.scene.traverse(o => { if (o instanceof THREE.Light && o.castShadow && o.shadow && o.shadow.mapSize.x !== n) { o.shadow.mapSize.set(n, n); o.shadow.map?.dispose(); o.shadow.map = null; } });
    this.renderer.shadowMap.needsUpdate = true;
  }
  setUploads(jobs: UploadJob[]) { this.emit('uploads', jobs); }
  /** View mode: show photo or clip `id` large; a running slideshow waits until the lightbox closes. */
  openLightbox(id: string) {
    if (!this.lightbox) { this.lbResume = this.slides.state.playing; this.slides.pause(); }
    this.lightbox = id; this.emit('lightbox', id);
  }
  closeLightbox() {
    if (!this.lightbox) return;
    this.lightbox = null; this.emit('lightbox', null);
    if (this.lbResume) this.slides.resume();
  }
  /** Hover lift of the photo under the pointer: repaints only the pages it leaves / enters (skipped on touch devices). */
  private setLift(v: { surf: string; id: string } | null) {
    if (this.coarse && v) return; // touch: no hover cursor, skip extra page repaint
    const o = this.book.opts, cur = o.liftId; if ((v?.id ?? null) === cur) return;
    for (const s of [this.doc.cover, ...this.doc.pages]) if (s.elements.some(e => e.id === cur)) this.book.markDirty(s.id);
    o.liftId = v?.id ?? null; if (v) this.book.markDirty(v.surf);
  }

  /* ---------- editor stages: one overlay div per visible surface, glued to the 3D page every frame ---------- */
  registerStage(id: string, el: HTMLElement) {
    const st = { el, surf: el.querySelector<HTMLElement>('.surf')! };
    this.stages.set(id, st); this.stagesDirty = true; this.placeStages();
    return () => { if (this.stages.get(id) === st) this.stages.delete(id); };
  }
  private placeStages() {
    if (!this.stages.size) return;
    this.stagesDirty = false;
    const vis = this.book.visibleSurfaces(), turning = this.book.isTurning();
    this.wasTurning = turning;
    for (const [id, { el, surf }] of this.stages) {
      const side = vis.find(v => v.id === id)?.side; if (!side) continue;
      const pts = this.book.corners(side).map(p => p.project(this.camera));
      const xs = pts.map(p => (p.x + 1) / 2 * innerWidth), ys = pts.map(p => (1 - p.y) / 2 * innerHeight);
      const l = Math.min(...xs), t = Math.min(...ys), w = Math.max(...xs) - l, h = Math.max(...ys) - t;
      const s = el.style; s.left = l + 'px'; s.top = t + 'px'; s.width = w + 'px'; s.height = h + 'px';
      const sx = w / PX, sy = h / (id === 'cover' ? COVER_H : PY);
      surf.style.transform = `scale(${sx},${sy})`; surf.style.setProperty('--s', String(sx));
      el.classList.toggle('turning', turning);
    }
  }
  spreadOfToc() { const i = this.doc.pages.findIndex(p => p.elements.some(e => e.type === 'toc')); return i >= 0 ? this.book.spreadOfPage(i) : 1; }

  followHref(href: string | null | undefined): boolean {
    if (!href) return false;
    const book = this.book;
    if (href === '#next') return this.goTo(book.spread + 1), true;
    if (href === '#prev') return this.goTo(book.spread - 1), true;
    if (href === '#cover') return this.goTo(0), true;
    if (href === '#chat') return this.emit('chat', true), true;
    if (href.startsWith('#page:')) {
      const k = href.slice(6); let i = this.doc.pages.findIndex(p => p.id === k);
      if (i < 0 && /^\d+$/.test(k)) i = clamp(+k, 0, this.doc.pages.length - 1);
      if (i >= 0) this.goTo(book.spreadOfPage(i));
      return true;
    }
    if (/^mailto:|^tel:/.test(href)) { location.href = href; return true; }
    if (/^https?:/.test(href)) { this.audio.setPlaying(false); open(href, '_blank', 'noopener'); return true; } // song card: the visitor's player takes over
    return false;
  }

  /* ---------- camera choreography ---------- */
  cameraTarget() {
    const { camera, book, tPos, tLook } = this;
    const tanY = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanX = tanY * camera.aspect, cam = this.theme.camera;
    const editing = this.mode === 'edit';
    if (editing && this.tab === 'page') {
      // straight top-down, page canvases map 1:1 onto screen rectangles between the panels
      const { L, R, T } = this.panels, B = 70;
      const availW = Math.max(200, innerWidth - L - R - 60), availH = Math.max(200, innerHeight - T - B - 50);
      let cx = 0, cz = 0, w = 2 * PW, h = PH;
      if (book.spread === 0) { const c = book.corners('cover'); cx = (c[0]!.x + c[2]!.x) / 2; cz = (c[0]!.z + c[2]!.z) / 2; w = CW; h = CH; }
      const wpp = Math.max(w * 1.04 / availW, h * 1.08 / availH);
      const d = wpp * innerHeight / (2 * tanY);
      const ox = (L + innerWidth - R) / 2 - innerWidth / 2, oy = (T + 10 + innerHeight - B) / 2 - innerHeight / 2;
      tLook.set(cx - ox * wpp, 0.04, cz - oy * wpp); tPos.set(tLook.x, 0.04 + d, tLook.z + 1e-4);
      return;
    }
    if (editing && this.tab === 'scene') {
      const { L, R } = this.panels;
      const frac = (innerWidth - L - R) / innerWidth, d = Math.max(9.5 / (2 * tanX * frac), 6.4 / (2 * tanY)), el = THREE.MathUtils.degToRad(60);
      const shift = ((L - R) / 2) / innerWidth * 2 * tanX * d;
      tLook.set(.1 - shift, 0, -.1); tPos.set(tLook.x, Math.sin(el) * d, tLook.z + Math.cos(el) * d);
      return;
    }
    if (book.spread <= 0) {
      const d = Math.max(7.2, 3.9 / tanX * .78) / (editing ? 1 : this.zoom), el = THREE.MathUtils.degToRad(cam.overviewEl || 56);
      tLook.set(.25, 0, -.45); tPos.set(tLook.x + .2, Math.sin(el) * d, tLook.z + Math.cos(el) * d);
    } else {
      const el = THREE.MathUtils.degToRad(cam.openEl || 70);
      let d = Math.max(3.5 / (2 * tanX), 1.3 / (2 * tanY)) * (camera.aspect < 1 ? 1.03 : 1.16); // portrait (tablets) is width-bound: spend the side margin on a bigger book
      const show = this.slides.state.on && cameraMotion(slideshowSettings(this.doc), this.reduced.matches) === 'gentle' ? drift(performance.now() / 1000) : null;
      if (show) d *= show.k;
      tLook.set(show?.dx ?? 0, .04, .02 + (show?.dz ?? 0)); tPos.set(tLook.x, Math.sin(el) * d, tLook.z + Math.cos(el) * d);
    }
    if (editing) { const { L, R } = this.panels; const sh = (R - L) / innerWidth * 2 * tanX * tPos.distanceTo(tLook) * .5; tLook.x += sh; tPos.x += sh; }
    else if (!this.slides.state.on) { tPos.x += this.mouse.x * .12; tPos.z += this.mouse.y * .08; } // no parallax while the show frames the book
  }
  snapCamera() {
    this.cameraTarget(); this.camPos.copy(this.tPos); this.camLook.copy(this.tLook);
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook); this.camera.updateMatrixWorld();
    this.stagesDirty = true; this.needRender = true;
  }

  /* ---------- picking (view mode) ---------- */
  setNdc(e: { clientX: number; clientY: number }) { this.ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); this.ray.setFromCamera(this.ndc, this.camera); return this.ray; }
  private pagePx() {
    const m = this.book.group.matrixWorld, a = new THREE.Vector3(0, .05, 0).applyMatrix4(m).project(this.camera), b = new THREE.Vector3(PW, .05, 0).applyMatrix4(m).project(this.camera);
    return Math.abs(b.x - a.x) * innerWidth / 2;
  }
  // what's under the pointer on a page: element link / toc row
  private linkAt(p: PickResult | null): string | null {
    if (!p?.surfId) return null;
    const data = this.book.data(p.surfId); if (!data) return null;
    const h = hitTest(data, p.x, p.y);
    if (!h) return null;
    if (h.el.href) return h.el.href;
    if (h.el.type === 'toc') { const r = (tocLayout.get(h.el.id) || []).find(r => h.ly >= r.y0 && h.ly < r.y1); if (r) return '#page:' + this.doc.pages[r.pageIndex]!.id; }
    return null;
  }
  private onDown = (e: PointerEvent) => {
    // edit mode: a click on the canvas (outside the page stages) deselects
    if (this.mode !== 'view') { if (this.tab === 'page' && this.sel.id) this.setSelection(this.sel.surf, null); return; }
    const book = this.book;
    this.pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.pts.size === 2 && this.canZoom()) { this.pinch = this.pinchDist(); this.down = null; this.drag = null; return; } // second finger: pinch, no click
    this.setNdc(e); this.down = [e.clientX, e.clientY];
    const p = book.pick(this.ray);
    if (p && p.surfId && p.surfId !== 'cover' && book.spread > 0) {
      if (p.right && p.u > .8 && book.spread < book.MAXS) this.drag = { t: book.turns[book.spread]!, idx: book.spread, x: e.clientX, th0: 0, moved: false };
      else if (!p.right && p.u < .2) this.drag = { t: book.turns[book.spread - 1]!, idx: book.spread - 1, x: e.clientX, th0: Math.PI, moved: false };
    }
    this.canvas.setPointerCapture(e.pointerId);
  };
  private onMove = (e: PointerEvent) => {
    if (this.mode !== 'view') return;
    if (this.pts.has(e.pointerId)) this.pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.pinch) { const d = this.pinchDist(); this.zoomBy(d / this.pinch); this.pinch = d; return; }
    this.setNdc(e); this.mouse.set(this.ndc.x, -this.ndc.y);
    const drag = this.drag;
    if (drag) {
      const dx = e.clientX - drag.x; if (Math.abs(dx) > 6) drag.moved = true;
      if (drag.moved) { drag.t.tw = null; drag.t.theta = clamp(drag.th0 - dx / (this.pagePx() * 1.6) * Math.PI, 0, Math.PI); drag.t.dirty = true; }
      return;
    }
    this.hoverPt = { clientX: e.clientX, clientY: e.clientY }; this.hoverDirty = true;
  };
  private updateHover() {
    this.setNdc(this.hoverPt);
    const p = this.book.pick(this.ray);
    this.book.hovered = p?.surfId ?? null;
    const toy = this.toys.pick(this.ray);
    if (toy && toy !== this.hoverToy) this.toys.hop(toy);
    this.hoverToy = toy;
    const data = p?.surfId && this.book.spread > 0 ? this.book.data(p.surfId) : undefined, z = data && p ? zoomTarget(data, p.x, p.y) : null;
    this.setLift(z && data ? { surf: data.id, id: z.id } : null);
    this.canvas.style.cursor = this.linkAt(p) || p || toy ? 'pointer' : 'default';
  }
  private onLeave = () => { this.hoverDirty = false; this.book.hovered = null; if (this.mode === 'view') this.setLift(null); this.mouse.set(0, 0); this.pts.clear(); this.pinch = 0; };
  private onUp = (e: PointerEvent) => {
    this.pts.delete(e.pointerId); if (this.pts.size < 2) this.pinch = 0;
    if (this.mode !== 'view') return;
    const { book, drag, down } = this;
    if (drag && drag.moved) {
      const t = drag.t, done = t.theta > Math.PI / 2;
      t.tw = { from: t.theta, to: done ? Math.PI : 0, start: performance.now() / 1000, dur: .45 };
      const from = book.spread; book.spread = done ? drag.idx + 1 : drag.idx; if (book.spread !== from) this.turned(from); this.emit('spread', book.spread); this.drag = null; return;
    }
    this.drag = null;
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    this.setNdc(e);
    const p = book.pick(this.ray); if (!p) return;
    if (book.spread === 0) { if (this.slides.state.on) this.slides.nudge(1); else this.goTo(1); return; }
    const data = p.surfId ? book.data(p.surfId) : undefined, z = data && zoomTarget(data, p.x, p.y), v = data && voiceTarget(data, p.x, p.y), clip = data && videoTarget(data, p.x, p.y);
    if (clip) { this.openLightbox(clip.id); return; } // with sound, in the lightbox
    if (v) { this.voiceQueue = []; this.audio.toggleVoice(v); return; } // a click on a voice note plays / pauses it, never turns the page
    if (z) { this.openLightbox(z.id); return; }
    if (this.followHref(this.linkAt(p))) return;
    if (this.slides.state.on) this.slides.nudge(p.right ? 1 : -1); else this.goTo(book.spread + (p.right ? 1 : -1));
  };
  // OS gesture / palm rejection cancels without pointerup: settle a half-turned page and forget the pointer, but never treat it as a click
  private onCancel = (e: PointerEvent) => { this.down = null; this.onUp(e); };
  private onKey = (e: KeyboardEvent) => {
    // the slideshow controls and the lightbox handle their own keys (ui/Slideshow.tsx, ui/Lightbox.tsx)
    if (this.mode !== 'view' || this.slides.state.on || this.lightbox || (e.target as Element | null)?.closest?.('input,textarea')) return;
    if (e.key === 'ArrowRight') this.goTo(this.book.spread + 1);
    if (e.key === 'ArrowLeft') this.goTo(this.book.spread - 1);
    if (e.key === 'Escape') this.goTo(0);
    if (e.key === '+' || e.key === '=') this.zoomBy(1.15);
    if (e.key === '-') this.zoomBy(1 / 1.15);
    if (e.key === '0') this.zoomBy(1 / this.zoom);
  };
  private onWheel = (e: WheelEvent) => {
    if (this.mode !== 'view' || !this.canZoom()) return;
    e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 33 : 1) * .0015));
  };
  private canZoom() { return this.book.spread <= 0; }
  private zoomBy(f: number) { if (this.canZoom()) this.zoom = clamp(this.zoom * f, .7, 2.5); }
  private pinchDist() { const [a, b] = [...this.pts.values()]; return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 : 1; }
  // never let the browser navigate away when a file misses the drop zone
  private onWinDragOver = (e: DragEvent) => { e.preventDefault(); };
  private onWinDrop = (e: DragEvent) => {
    e.preventDefault();
    if (this.mode === 'edit' && e.dataTransfer?.files.length && !(e.target as Element | null)?.closest?.('.stage,.upload')) this.toast('Thả ảnh lên một trang sách để chèn ảnh nhé 📖');
  };
  private onResize = () => {
    this.panels = panelVars();
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY_LEVELS[this.q]!.dpr)); // browser zoom / another monitor changes DPR and fires resize
    this.renderer.setSize(innerWidth, innerHeight);
    this.stagesDirty = true; this.needRender = true;
  };

  /* ---------- loop ---------- */
  private startLoop(onFirstFrame: () => void) {
    const clock = new THREE.Clock(), t0 = performance.now(), fr: number[] = []; let elapsed = 0, first = true, frSum = 0, last = 0, ambient = false, capped = false;
    this.renderer.setAnimationLoop(now => {
      // only background motion (motes, ticks): 60 fps is enough on a 120–240 Hz screen; turns, camera moves and toy taps keep the full rate
      if (ambient && now - last < 12.5) { capped = true; return; }
      const delta = clock.getDelta(), raw = capped ? Math.min(delta, 1 / 60) : delta, dt = Math.min(delta, .05), { book, camera } = this;
      last = now; capped = false; // a capped wait must not look like a slow machine to judgeQuality (raw)
      const sleep = document.hidden || (this.paused && !this.needRender && !book.dirty.size);
      if (sleep && !first) { this.video.sync(); return; }
      const needDraw = first || this.needRender;
      this.needRender = false;
      if (!this.paused) elapsed += dt;
      const moved = book.update(dt, this.mode === 'edit' && this.tab === 'page');
      this.cameraTarget();
      const camMoved = first || this.camPos.distanceToSquared(this.tPos) > 1e-8 || this.camLook.distanceToSquared(this.tLook) > 1e-8;
      if (camMoved) {
        const k = 1 - Math.exp(-dt * (this.mode === 'edit' ? 4.5 : 2.4));
        this.camPos.lerp(this.tPos, k); this.camLook.lerp(this.tLook, k);
        if (!first && this.camPos.distanceToSquared(this.tPos) <= 1e-8 && this.camLook.distanceToSquared(this.tLook) <= 1e-8) {
          this.camPos.copy(this.tPos); this.camLook.copy(this.tLook);
        }
        camera.position.copy(this.camPos); camera.lookAt(this.camLook); camera.updateMatrixWorld();
      }
      if (this.mode === 'edit' && this.tab === 'page' && (moved || camMoved || this.stagesDirty || book.isTurning() !== this.wasTurning)) this.placeStages();
      if (this.hoverDirty) {
        this.hoverDirty = false;
        if (this.mode === 'view' && !this.drag && !this.pinch && !this.paused) this.updateHover();
      }
      this.voiceFrame(); this.video.sync();
      const painted = book.tick(dt, this.paused);
      const toys = this.toys.update(dt, this.paused, this.audio.isPlaying), motes = this.doc.scene.motes !== false;
      this.frustum.setFromProjectionMatrix(this.projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const envChanged = this.env?.update(dt, elapsed, this.paused, motes, this.frustum);
      // shortcut: steady animation (spinners, ticks, gulls) re-renders shadows every 3rd frame only; make it every frame if the lag shows
      const motesChanged = motes !== this.motes;
      if (motesChanged) { this.motes = motes; this.renderer.shadowMap.needsUpdate = true; } // gulls appear / vanish
      if (moved || toys === 'now' || ((toys === 'anim' || (this.env?.shadowsMove && motes && !this.paused)) && ++this.shadowTick % 3 === 0)) this.renderer.shadowMap.needsUpdate = true;
      ambient = !moved && !camMoved && toys !== 'now';
      const shouldRender = needDraw || moved || camMoved || painted || !!book.videoSurf || toys !== null || !!this.toys.ringFor || motesChanged || envChanged !== false || this.renderer.shadowMap.needsUpdate;
      if (!shouldRender) return;
      // skip the first 3 s (shader compile / texture uploads), paused frames and tab-switch gaps; judge every 120 rendered frames, sooner (≥ 12 frames, 3 s) when they crawl
      if (!this.paused && raw < 1 && performance.now() - t0 > 3000) { fr.push(raw); frSum += raw; }
      if (fr.length === 120 || (fr.length >= 12 && frSum > 3)) {
        const med = fr.sort((a, b) => a - b)[fr.length >> 1]!, was = this.qProbe; fr.length = 0; frSum = 0;
        if (this.autoQ && !this.qStop) {
          const r = judgeQuality(this.q, med, was, devicePixelRatio); this.qProbe = r.probe; this.qStop = !!r.stop;
          if (was?.from === 0 && !r.stop) this.toast('Đã tối ưu hiển thị để lật sách mượt hơn — bấm để chọn chất lượng ⚙', this.mode === 'view' ? 'quality' : undefined);
          if (r.q !== this.q) { this.applyQuality(r.q, true); try { sessionStorage.setItem(QUALITY_KEY, String(r.q)); } catch { /* storage off */ } }
        }
      }
      this.renderer.render(this.scene, camera);
      if (first) { first = false; onFirstFrame(); }
    });
  }
}
