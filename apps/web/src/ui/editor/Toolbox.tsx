// Left panel of the Pages tab: element tiles, uploads, arts, stickers, page templates.
import { useReducer, useState, type ReactNode } from 'react';
import { PX, PY } from '@bs/shared';
import type { AddSpec } from '../../core/editing/controller';
import { mkCanvas, type Ctx2D } from '../../core/canvas';
import { renderPage } from '../../core/render';
import { ELEMENT_TYPES, newPage, themeTemplates, type ElementKind } from '../../core/templates';
import type { Theme } from '../../themes/types';
import { useDoc, useEngine } from '../engineContext';
import { clickable, useCtl } from './fields';
import { useUi } from '../store';
import { MyVideos } from './VideoPanel';

/* thumbnails as data URLs, cached per theme */
const thumbs = new Map<string, string>();
export function thumb(key: string, w: number, h: number, draw: (x: Ctx2D, w: number, h: number) => void) {
  let u = thumbs.get(key);
  if (!u) { const [c, x] = mkCanvas(w, h); try { draw(x, w, h); } catch (e) { console.warn(e); } u = c.toDataURL(); thumbs.set(key, u); }
  return u;
}
export function stickerThumb(th: Theme, k: string) {
  const v = th.stickers[k]!, keys = Object.keys(th.stickers), pal = th.palette;
  return thumb(th.key + ':st:' + k, 80, 80, x => { x.fillStyle = '#fdf3e1'; x.fillRect(0, 0, 80, 80); v.draw(x, 80, 80, k === 'cloud' ? '#ffffff' : pal.dots[keys.indexOf(k) % pal.dots.length]!, pal.yellow, 0); });
}

export function Tile({ spec, label, extra = '', children }: { spec: AddSpec; label: string; extra?: string; children: ReactNode }) {
  const ctl = useCtl();
  return (
    <div className={'tile ' + extra} draggable title={`${label} — bấm để thêm hoặc kéo vào trang`} {...clickable(() => ctl.add(spec))}
      onDragStart={e => { e.dataTransfer.setData('application/x-pb', JSON.stringify(spec)); e.dataTransfer.setData('text/plain', 'pinwheel'); e.dataTransfer.effectAllowed = 'copy'; }}>
      {children}<span>{label}</span>
    </div>
  );
}

export function Toolbox() {
  const engine = useEngine(), ctl = useCtl(), doc = useDoc(), th = engine.theme, pal = th.palette, store = engine.store;
  const [, bump] = useReducer((n: number) => n + 1, 0), [over, setOver] = useState(false), uploads = useUi(s => s.uploads);
  const assets = store.listAssets().reverse();
  const tplThumb = (key: string) => thumb(th.key + ':tpl:' + key, 160, 100, x => {
    const p = newPage(th, key), [c, cx] = mkCanvas(PX, PY);
    renderPage(cx, p, { theme: th, doc, assetUrl: (r, z) => store.assetUrl(r, z), t: 1.4, playing: false, hint: false, surfId: p.id });
    x.drawImage(c, 0, 0, 160, 100);
  });
  const done = (n: number, msg: string) => { bump(); if (n) engine.toast(msg); };
  return (
    <aside className="panel left" id="left">
      <div className="sec"><h3>Thành phần <small>kéo vào trang</small></h3><div className="grid">
        {(Object.entries(ELEMENT_TYPES) as [ElementKind, { icon: string; label: string }][]).map(([k, v]) => <Tile key={k} spec={{ kind: k }} label={v.label}><div className="ic">{v.icon}</div></Tile>)}
      </div></div>
      <div className="sec"><h3>Ảnh của bạn <small>{assets.length} ảnh</small></h3>
        <div className={'upload' + (over ? ' over' : '')} {...clickable(() => ctl.pickImages(ups => done(ups.length, `Đã thêm ${ups.length} ảnh — kéo thả vào trang nhé ✨`)))}
          onDragOver={e => { e.preventDefault(); e.stopPropagation(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); e.stopPropagation(); setOver(false); void ctl.upload([...e.dataTransfer.files]).then(ups => done(ups.length, `Đã thêm ${ups.length} ảnh ✨`)); }}>
          ⬆ Tải ảnh lên<small>JPG, PNG, WebP, GIF ≤ 15 MB, hoặc kéo ảnh thả thẳng lên trang. Ảnh được tối ưu thành WebP; thông tin máy chụp, vị trí GPS bị xoá.</small>
        </div>
        {uploads.length > 0 && <div className="pagelist" aria-live="polite" style={{ marginTop: 8 }}>{uploads.map(j => <div key={j.id} className="pg trk"><span>{j.name}<progress max={1} value={j.p} aria-label={'Đang tải ' + j.name} style={{ width: '100%' }} /></span>
          <i title="Huỷ" aria-label={'Huỷ tải lên: ' + j.name} {...clickable(j.cancel)}>✕</i></div>)}</div>}
        {assets.length > 0 && <div className="grid" style={{ marginTop: 8 }}>{assets.map(ref => <Tile key={ref} spec={{ kind: 'image', o: { src: ref } }} label="Ảnh" extra="mini">
          <img src={store.assetUrl(ref, 'thumb')} alt="" crossOrigin="anonymous" />
          <button className="del" title="Xoá ảnh" aria-label="Xoá ảnh" draggable={false} onKeyDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); void ctl.removeAsset(ref).then(ok => { if (ok) done(1, 'Đã xoá ảnh 🗑'); }); }}>✕</button>
        </Tile>)}</div>}
      </div>
      <MyVideos />
      <div className="sec"><h3>Tranh động <small>chạy khi di chuột</small></h3><div className="grid g2">
        {Object.entries(th.arts).map(([k, v]) => <Tile key={k} spec={{ kind: 'art', o: { src: 'art:' + k } }} label={v.label} extra="mini">
          <img src={thumb(th.key + ':art:' + k, 160, 97, x => { x.scale(160 / 980, 97 / 596); v.draw(x, 980, 596, 1.4); })} alt="" /></Tile>)}
      </div></div>
      <div className="sec"><h3>Hình dán</h3><div className="grid g4">
        {Object.entries(th.stickers).map(([k, v], i) => <Tile key={k} spec={{ kind: 'sticker', o: { shape: k, color: k === 'cloud' ? '#ffffff' : pal.dots[i % pal.dots.length], color2: pal.yellow } }} label={v.label} extra="mini">
          <img src={stickerThumb(th, k)} alt="" style={{ height: 40, objectFit: 'contain' }} /></Tile>)}
      </div></div>
      <div className="sec"><h3>Thêm trang theo mẫu</h3><div className="grid g2">
        {themeTemplates(th).map(tp => <div key={tp.key} className="tile mini" style={{ cursor: 'pointer' }} {...clickable(() => ctl.addPage(tp.key))}><img src={tplThumb(tp.key)} alt="" /><span>{tp.label}</span></div>)}
      </div><p className="note">Trang mới được chèn ngay sau trang đang mở.</p></div>
    </aside>
  );
}
