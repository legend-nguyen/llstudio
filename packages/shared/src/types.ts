// Document model — the saved and exported JSON.
// Optional = read with a fallback; the default document may omit it.

export type Anim = 'none' | 'float' | 'wiggle' | 'spin' | 'pulse' | 'bounce';
export type FontKey = 'display' | 'body' | 'serif' | 'mono' | 'fun' | 'script' | 'hand' | 'brush';
export type Align = 'left' | 'center' | 'right';

/** Fields every element has. `x/y` = top-left before rotation (canvas px), `rot` degrees around the centre. */
export interface ElementBase {
  id: string; x: number; y: number; w: number; h: number; rot: number; opacity: number; anim: Anim;
  locked?: boolean; hidden?: boolean;
  /** Any element may carry a link (main.js linkAt); the editor only exposes it on buttons. */
  href?: string;
}
export interface TextElement extends ElementBase {
  type: 'text'; text: string; font: FontKey; size: number; weight: number; color: string; align: Align; italic: boolean; lh: number;
}
export interface ButtonElement extends ElementBase {
  type: 'button'; label: string; font: FontKey; size: number; weight: number; bg: string; fg: string; radius: number; borderW: number; href: string;
  borderC?: string; italic?: boolean;
}
export interface ImageElement extends ElementBase {
  /** `asset:<id>` | `art:<name>` | URL | '' (empty frame). */
  type: 'image'; src: string; fit: 'cover' | 'contain'; radius: number; borderW: number; borderC: string;
  /** Which part of a cover-fit image shows: 0 = left/top edge, 1 = right/bottom, missing = .5 (centre). */
  posX?: number; posY?: number;
  /** Shown under the photo in the view-mode lightbox (≤ 200 chars). */
  caption?: string;
  /** false = a click turns the page instead of opening the lightbox; absent = true. */
  zoomable?: boolean;
  /** Reframing on top of cover fit (contain ignores it); overrides posX/posY. */
  crop?: ImageCrop;
  /** Colour look applied when the page is drawn; the stored image is never changed. */
  filter?: ImageFilter;
}
/** zoom 1–5 × cover fit; cx, cy = centre of the visible part in image coordinates 0–1 (clamped so the frame is always full). */
export interface ImageCrop { zoom: number; cx: number; cy: number }
export type FilterPreset = 'none' | 'film' | 'vintage' | 'bw' | 'warm' | 'cool' | 'fade' | 'vivid';
export interface ImageFilter { preset: FilterPreset; /** 0–1 */ intensity: number }
export interface StickerElement extends ElementBase { type: 'sticker'; shape: string; color: string; color2?: string }
export interface BubbleElement extends ElementBase {
  type: 'bubble'; text: string; font: FontKey; size: number; weight: number; bg: string; fg: string; tail: 'left' | 'right' | 'none';
  italic?: boolean; lh?: number;
  /** Id of the letter (book_messages) this bubble shows, put in by "Đưa vào sách"; the server removes the bubble when the letter is deleted. */
  msgRef?: string;
}
export interface ShapeElement extends ElementBase {
  type: 'shape'; kind: 'rect' | 'circle' | 'blob'; fill: string; radius: number; stroke: string; strokeW: number;
}
export interface TocElement extends ElementBase { type: 'toc'; font: FontKey; size: number; color: string; accent: string }
export type VoiceStyle = 'bubble' | 'cassette' | 'minimal';
/** A recorded voice note (phase 20a): 'audio:' (account) / 'local:' (guest device) clip, '' = not recorded yet. Plays on click in view mode. */
export interface VoiceElement extends ElementBase {
  type: 'voice'; src: string; style: VoiceStyle; color: string;
  /** ≤ 60 chars, drawn on the card. */
  label?: string;
  /** Silence trimmed off without re-encoding: playback starts / stops at these offsets of the clip. */
  startMs?: number; endMs?: number;
  /** Copied from the clip so every page (also a share viewer's) draws without fetching it: 64 values 0–1000 and the played length. */
  peaks?: number[]; durationMs?: number;
  /** A visitor's voice wish put in by "Đưa vào sách" (phase 20b): id of the letter; the server removes the element with it. */
  msgRef?: string;
}
/** A short clip (phase 21a): 'video:<uuid>' of the account ('' = no clip chosen yet), its poster an 'asset:' image drawn on the page.
 *  21b: framed like a photo (fit / crop / border); 'visible' plays muted while its page is open, a click opens it with sound. */
export interface VideoElement extends ElementBase {
  type: 'video'; src: string; poster: string; fit: 'cover' | 'contain'; radius: number; borderW: number; borderC: string; crop?: ImageCrop;
  autoplay: 'visible' | 'click'; loop: boolean; /** Shown in the lightbox (≤ 200 chars). */ caption?: string; /** From the library, for the badge and the slideshow wait. */ durationMs?: number;
}
export type Element = TextElement | ButtonElement | ImageElement | StickerElement | BubbleElement | ShapeElement | TocElement | VoiceElement | VideoElement;

export type Background =
  | { type: 'preset'; name: string }
  | { type: 'color'; color: string }
  | { type: 'gradient'; from: string; to: string; angle: number }
  | { type: 'image'; src: string; dim: number; posX?: number; posY?: number };

/** Anything renderPage can paint: the cover or an inner page. */
export interface Surface { id: string; title: string; bg: Background; elements: Element[] }
export type Cover = Surface;
export interface Page extends Surface {
  inToc: boolean; /** "Ẩn trang này khi chia sẻ": left out of the published copy. */ shareHidden?: boolean;
  /** Own music while this page is open; absent = follow the book playlist. */
  music?: PageMusic;
  /** Slideshow seconds for this page (2–60); the spread waits for the longer of its pages and doc.slideshow.seconds. */
  slideSeconds?: number;
}

/** 'gen:<name>' generated in code · 'theme:<themeKey>/<id>' CC0 file shipped with the app · 'audio:<uuid>' / 'local:<uuid>' uploads (phase 14b). */
export type TrackRef = `gen:${string}` | `theme:${string}/${string}` | `audio:${string}` | `local:${string}`;
export type PageMusic = TrackRef | 'silence';
export type MusicMode = 'one' | 'loop' | 'shuffle';
export interface PageTurnSettings { enabled: boolean; style: 'thin' | 'thick'; volume: number }
/** Visitor mute / personal volume are per device (localStorage), never here. */
export interface MusicSettings { enabled: boolean; playlist: TrackRef[]; mode: MusicMode; volume: number; startOnOpen: boolean; pageTurn: PageTurnSettings }

/** An uploaded song (phase 14b): 'audio:<uuid>' in the account's bucket, 'local:<uuid>' in a guest's IndexedDB. */
export interface UserTrack { ref: TrackRef; title: string; artist: string | null; durationMs: number; bytes: number; gainDb: number | null; rightsConfirmed: boolean; kind?: AudioKind; peaks?: number[] | null }
/** 'voice' = a recorded message (phase 20a): own quota, no rights checkbox. */
export type AudioKind = 'music' | 'voice';
/** Something an <audio> element can play now; `release` frees it (object URLs). */
export interface TrackSource { url: string; title: string; artist: string | null; gainDb: number | null; release?: () => void }

/** Hands-free playback (phase 18). Numbers are clamped where they are used. */
export interface SlideshowSettings { seconds: number; cameraMotion: 'gentle' | 'none'; loop: boolean; startFromCover: boolean }

export interface SiteInfo { brand: string; title: string; accent: string; sub: string; cta: string; ctaHref: string }
export interface BookStyle { cloth: string; spine: string }
/** `variant`: key of one of the theme's variants (Theme.variants); absent = its first. */
export interface SceneSettings { sunAzimuth: number; sunElevation: number; sunIntensity: number; motes: boolean; variant?: string }
export type ChatIcon = 'bubble' | 'smile' | 'pinwheel' | 'heart' | 'wave' | 'image';
export interface ChatConfig {
  enabled: boolean; icon: ChatIcon; iconImage: string; color: string; title: string; greeting: string;
  replies: string[]; autoReply: string; side: 'left' | 'right';
  /** Hint inside the empty letter box; CHAT_PLACEHOLDER when missing. */
  placeholder?: string;
}
export type ToyProps = Record<string, string | number>;
/** `ry` in radians; `y` height above the floor; `s` uniform scale. */
export interface Toy { id: string; type: string; x: number; z: number; y: number; ry: number; s: number; props: ToyProps }

export interface Doc {
  /** Incremented on every change (always 1 in the oldest exports). */
  version: number;
  theme: string;
  site: SiteInfo; book: BookStyle; scene: SceneSettings; chat: ChatConfig;
  cover: Cover; pages: Page[]; toys: Toy[];
  /** Absent in older docs: the engine fills the theme's defaults (defaultMusic). */
  music?: MusicSettings;
  /** Absent in older docs: SLIDESHOW_DEFAULTS. */
  slideshow?: SlideshowSettings;
  /** Exported files and pre-15a guest docs only: images as data URLs keyed by asset id. Only the DocStore touches this. */
  assets: Record<string, string>;
}

/** An image as every store takes it (apps/web core/images/normalize.ts): WebP ≤1600 px + ≤320 px thumb, metadata stripped. */
export interface NormalizedImage { full: Blob; thumb: Blob; width: number; height: number; /** of the original file */ sourceSha256: string; bytes: number }
export type ImageSize = 'full' | 'thumb';
/** Upload progress (0..1) and cancel, for stores that send the bytes somewhere. */
export interface PutOptions { progress?: (f: number) => void; signal?: AbortSignal }

export interface DocStore {
  load(): Promise<Doc | null>;
  save(doc: Doc): Promise<void>;
  clear(): Promise<void>;
  /** Stores a normalized image, returns `asset:<id>` (the same id again for an image already stored). */
  putAsset(img: NormalizedImage, o?: PutOptions): Promise<string>;
  /** Sync, usable by the canvas renderer ('thumb' for small frames and lists). Non-asset refs are returned unchanged. */
  assetUrl(ref: string, size?: ImageSize): string;
  /** `asset:<id>` refs of every stored image, oldest first (the editor's "Ảnh của bạn" list). */
  listAssets(): string[];
  /** Drops an image from that list (the caller checks the doc no longer uses it). Persisted with the next save(). */
  removeAsset(ref: string): void;
  /** The doc as a self-contained JSON file (legacy format: every image inlined in `assets`). */
  exportDoc(doc: Doc): Promise<Doc>;
  /** Validates an imported file (throws on a bad one) and adds its images to the store. */
  importDoc(json: unknown): Promise<Doc>;  /** Playable source of an uploaded track ('audio:' / 'local:'); null when this store cannot play it. */
  trackSource(ref: TrackRef): Promise<TrackSource | null>;
  /** Loudness measured by the player for a track that has none stored; kept by the owner's stores, ignored elsewhere. */
  saveGain(ref: TrackRef, db: number): void;
  /** Signed URL of a 'video:<id>' clip ('' = cannot play it here: guest, not shared, expired). Stores without clips leave it out. */
  videoUrl?(ref: string): string;
}
