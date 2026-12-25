// Pure helpers (canvas helpers mkCanvas/rrect live in apps/web/src/core/canvas.ts).
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const uid = (p = 'e') => p + Math.random().toString(36).slice(2, 9);
export const seeded = (s: number) => () => (s = (s * 16807) % 2147483647, (s - 1) / 2147483646);
export const deepClone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
export const debounce = <A extends unknown[]>(fn: (...a: A) => void, ms: number) => { let t: ReturnType<typeof setTimeout> | undefined; return (...a: A) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
/** Applies fn to every string inside a JSON value; returns the rewritten copy. */
export const mapStrings = (v: unknown, fn: (s: string) => string): unknown =>
  typeof v === 'string' ? fn(v)
  : Array.isArray(v) ? v.map(x => mapStrings(x, fn))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapStrings(x, fn)]))
  : v;
export const DATA_URL = /^data:[a-z]+\/[\w.+-]+[;,]/i, ASSET_REF = /^asset:\S+$/;
