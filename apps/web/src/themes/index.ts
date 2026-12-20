// THEME REGISTRY — every scene ("bối cảnh") plugs in here. Contract: ./types.ts (Theme).
// Only playroom (the fallback) is bundled eagerly; the others are their own chunks, fetched by loadTheme when a doc or
// the picker needs them. THEMES holds what pickers and the music library need for all of them (./info).
import playroom from './playroom';
import { INFO } from './info';
import type { ComingSoonTheme, Theme, ThemeInfo } from './types';

export const THEMES: Record<string, ThemeInfo | ComingSoonTheme> = INFO;
const LOAD: Record<string, () => Promise<{ default: Theme }>> = {
  sea: () => import('./sea'), nature: () => import('./nature'), wedding: () => import('./wedding'),
  love: () => import('./love'), winter: () => import('./winter'), tet: () => import('./tet'),
};
const loaded = new Map<string, Theme>([['playroom', playroom]]);
/** A theme already fetched by loadTheme; unknown keys → playroom. */
export const getTheme = (k: string): Theme => {
  const t = loaded.get(k);
  if (!t && import.meta.env.DEV && LOAD[k]) console.warn(`[book-studio] getTheme('${k}') before loadTheme — playroom shown instead`);
  return t ?? playroom;
};
export const loadTheme = async (k: string): Promise<Theme> => { const f = LOAD[k]; if (f && !loaded.has(k)) loaded.set(k, (await f()).default); return getTheme(k); };
export const loadAllThemes = () => Promise.all(Object.values(THEMES).filter(t => !t.comingSoon).map(t => loadTheme(t.key)));
