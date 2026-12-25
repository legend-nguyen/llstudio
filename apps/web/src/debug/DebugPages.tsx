// Dev-only `/#debug-pages`: the cover + every page of the default doc painted by renderPage on plain 2D canvases
// (no 3D), with a static paint context (t = 1.4, hint on pages).
// A theme selector switches the doc; below the pages, galleries of the theme's backgrounds, arts and stickers.
import { useEffect, useMemo, useRef, useState } from 'react';
import { COVER_H, PX, PY } from '@bs/shared';
import { fontsReady, onImageLoaded, renderPage } from '../core/render';
import { getTheme, THEMES } from '../themes';
import type { Ctx2D } from '../core/canvas';
import { IndexedDbDocStore } from '../store/IndexedDbDocStore';

export default function DebugPages() {
  const [store] = useState(() => new IndexedDbDocStore());
  const [key, setKey] = useState('playroom');
  const { theme, doc } = useMemo(() => { const theme = getTheme(key); return { theme, doc: theme.defaultDoc(theme) }; }, [key]);
  const surfaces = [doc.cover, ...doc.pages];
  const pal = theme.palette;
  const gallery: { id: string; label: string; w: number; h: number; draw(c: Ctx2D, t: number): void }[] = [
    ...Object.entries(theme.backgrounds).map(([k, d]) => ({ id: 'bg:' + k, label: `nền · ${k} · ${d.label}`, w: PX, h: PY, draw: (c: Ctx2D, t: number) => d.draw(c, PX, PY, t) })),
    ...Object.entries(theme.arts).map(([k, d]) => ({ id: 'art:' + k, label: `tranh · ${k} · ${d.label}`, w: 980, h: 596, draw: (c: Ctx2D, t: number) => d.draw(c, 980, 596, t) })),
    ...Object.entries(theme.stickers).map(([k, d], i) => ({ id: 'st:' + k, label: `nhãn · ${k} · ${d.label}`, w: 200, h: 200,
      draw: (c: Ctx2D, t: number) => { c.fillStyle = pal.cream; c.fillRect(0, 0, 200, 200); c.save(); c.translate(20, 20); d.draw(c, 160, 160, pal.dots[i % pal.dots.length]!, pal.yellow, t); c.restore(); } })),
  ];
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let t = 1.4, raf = 0, last = performance.now(), acc = 0, alive = true;
    const paintAll = () => {
      surfaces.forEach((s, i) => {
        const c = canvases.current[i]?.getContext('2d');
        if (c) renderPage(c, s, { theme, doc, assetUrl: (r, z) => store.assetUrl(r, z), t, playing, hint: s.id !== 'cover', surfId: s.id, skipId: null });
      });
      gallery.forEach((g, i) => {
        const c = canvases.current[surfaces.length + i]?.getContext('2d');
        if (c) { c.save(); c.clearRect(0, 0, g.w, g.h); g.draw(c, t); c.restore(); }
      });
    };
    void fontsReady().then(() => { if (alive) paintAll(); });
    onImageLoaded(paintAll);
    document.fonts.addEventListener('loadingdone', paintAll);
    if (playing) {
      const loop = (now: number) => {
        const dt = Math.min(.1, (now - last) / 1000); last = now; t += dt; acc += dt;
        if (acc >= 1 / 30) { acc = 0; paintAll(); }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }
    return () => { alive = false; cancelAnimationFrame(raf); onImageLoaded(() => {}); document.fonts.removeEventListener('loadingdone', paintAll); };
  }, [playing, key]); // eslint-disable-line react-hooks/exhaustive-deps -- theme/doc/gallery follow `key`, store is created once

  return (
    <div style={{ padding: 16, background: '#5a3213', minHeight: '100vh', font: '500 14px Inter, system-ui', color: '#FFF5E0' }}>
      <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <input type="checkbox" checked={playing} onChange={e => setPlaying(e.target.checked)} /> Chạy hoạt ảnh
      </label>
      <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', margin: '0 0 12px 24px' }}>
        Bối cảnh
        <select value={key} onChange={e => setKey(e.target.value)}>
          {Object.values(THEMES).filter(t => !t.comingSoon).map(t => <option key={t.key} value={t.key}>{t.name}</option>)}
        </select>
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))', gap: 16 }}>
        {surfaces.map((s, i) => (
          <figure key={s.id} style={{ margin: 0 }}>
            <canvas ref={el => { canvases.current[i] = el; }} width={PX} height={s.id === 'cover' ? COVER_H : PY} style={{ width: '100%', display: 'block', borderRadius: 4 }} />
            <figcaption style={{ marginTop: 4, opacity: .8 }}>{i === 0 ? 'Bìa' : `tr.${String(i).padStart(2, '0')}`} · {s.title}</figcaption>
          </figure>
        ))}
        {gallery.map((g, i) => (
          <figure key={key + g.id} style={{ margin: 0 }}>
            <canvas ref={el => { canvases.current[surfaces.length + i] = el; }} width={g.w} height={g.h} style={{ width: g.w > 300 ? '100%' : 200, display: 'block', borderRadius: 4 }} />
            <figcaption style={{ marginTop: 4, opacity: .8 }}>{g.label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
