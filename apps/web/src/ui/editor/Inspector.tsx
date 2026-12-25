// Right panel of the Pages tab: the selected element, or the page.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DAY_TOKEN, PX, PY, expandTokens, type Element, type FilterPreset, type ImageElement, type Page, type PageMusic, type Surface, type VoiceElement } from '@bs/shared';
import { allTracks } from '../../core/audio/tracks';
import { ANIMS, FONT_OPTIONS } from '../../core/render';
import { useDoc, useEngine } from '../engineContext';
import { useUi } from '../store';
import { surfH } from '../../core/editing/controller';
import { placement } from '../../core/images/crop';
import { FILTER_LABELS, filterPixels } from '../../core/images/filters';
import { bind, clickable, ColorField, CropField, NumberField, SelectField, TextField, ToggleField, useCtl, type Binding } from './fields';
import { useUserTracks } from './SoundPanels';
import { stickerThumb, thumb } from './Toolbox';

const GEO = new Set(['x', 'y', 'w', 'h', 'rot']);
const TYPE_INFO: Record<Element['type'], [string, string]> = { text: ['Chữ', 'T'], button: ['Nút bấm', '◉'], image: ['Ảnh', '🖼'], sticker: ['Hình dán', '★'], bubble: ['Bong bóng chat', '💬'], shape: ['Khối hình', '▢'], toc: ['Mục lục', '☰'], voice: ['Giọng nói', '🎤'], video: ['Video', '🎬'] };
const elName = (el: Element) => el.type === 'text' ? (el.text || '').split('\n')[0]!.slice(0, 26) || 'Chữ' : el.type === 'button' ? 'Nút: ' + el.label : el.type === 'bubble' ? '💬 ' + (el.text || '').slice(0, 22)
  : el.type === 'voice' ? '🎤 ' + (el.label || 'Lời nhắn') : el.type === 'image' ? (el.src?.startsWith('art:') ? 'Tranh động · ' + el.src.slice(4) : el.src ? 'Ảnh' : 'Khung ảnh trống') : el.type === 'sticker' ? 'Hình dán · ' + el.shape : TYPE_INFO[el.type][0];
const W = [[400, 'Thường'], [600, 'Vừa'], [800, 'Đậm']] as const;
const pageMusic = (p: Page, done: () => void): Binding<PageMusic | ''> => ({ get: () => p.music ?? '', set: v => { if (v) p.music = v; else delete p.music; done(); } });
// optional fields stay absent at their default (old docs and exports unchanged)
const slideSecs = (p: Page, done: (live: boolean) => void): Binding<number> => ({ get: () => p.slideSeconds ?? 0, set: (v, live) => { if (v >= 2) p.slideSeconds = v; else delete p.slideSeconds; done(live); } });
const caption = (el: { caption?: string }, done: (k: string, live: boolean) => void): Binding<string> => ({ get: () => el.caption ?? '', set: (v, live) => { if (v) el.caption = v.slice(0, 200); else delete el.caption; done('caption', live); } });
// crop zoom from the inspector: a photo without crop starts from its old posX/posY (close to, not exactly, the same view)
const cropZoom = (el: ImageElement, done: (k: string, live: boolean) => void): Binding<number> => ({ get: () => el.crop?.zoom ?? 1, set: (v, live) => {
  el.crop = { ...el.crop ?? { cx: el.posX ?? .5, cy: el.posY ?? .5 }, zoom: v }; delete el.posX; delete el.posY; el.fit = 'cover'; done('crop', live); } });
const strength = (el: ImageElement, done: (k: string, live: boolean) => void): Binding<number> => ({ get: () => Math.round((el.filter?.intensity ?? 1) * 100), set: (v, live) => { if (el.filter) el.filter.intensity = v / 100; done('filter', live); } });
const setFilter = (el: ImageElement, p: FilterPreset, done: (k: string, live: boolean) => void) => { if (p === 'none') delete el.filter; else el.filter = { preset: p, intensity: el.filter?.intensity ?? 1 }; done('filter', false); };
const voiceLabel = (el: VoiceElement, done: (k: string, live: boolean) => void): Binding<string> => ({ get: () => el.label ?? '', set: (v, live) => { if (v) el.label = v.slice(0, 60); else delete el.label; done('label', live); } });
const zoomable = (el: ImageElement, done: (k: string, live: boolean) => void): Binding<boolean> => ({ get: () => el.zoomable !== false, set: (v, live) => { if (v) delete el.zoomable; else el.zoomable = false; done('zoomable', live); } });

export function Inspector() {
  useDoc(); useUi(s => s.selection);
  const ctl = useCtl(), el = ctl.selEl();
  return <aside className="panel right" id="right">{el ? <ElementPanel key={el.id} el={el} /> : <PagePanel />}</aside>;
}

function ElementPanel({ el }: { el: Element }) {
  const engine = useEngine(), ctl = useCtl(), th = engine.theme, sw = th.swatches, d = engine.doc, sel = ctl.sel;
  const onSet = (k: string, live: boolean) => { ctl.changed(); if (GEO.has(k)) ctl.syncBox(); if (!live) engine.commit(); };
  // typed per element variant: `f(el)('size')` is a Binding of that field's type
  const f = <T extends Element>(o: T) => <P extends keyof T & string>(p: P): Binding<T[P]> => ({ get: () => o[p], set: (v, live) => { o[p] = v; onSet(p, live); } });
  const [lab, ic] = TYPE_INFO[el.type];
  const txt = (o: Extract<Element, { type: 'text' | 'button' | 'bubble' | 'toc' }>, min = 8, max = 180) => <>
    <SelectField label="Phông chữ" b={f(o)('font')} opts={FONT_OPTIONS} />
    <NumberField label="Cỡ chữ" b={f(o)('size')} min={min} max={max} />
    {o.type !== 'toc' && <SelectField label="Độ đậm" b={f(o)('weight')} opts={W} seg />}
  </>;
  let body: React.ReactNode = null;
  if (el.type === 'text') body = <>
    <TokenText label={<>Nội dung <small>(nhấp đúp lên trang để sửa trực tiếp)</small></>} b={f(el)('text')} rows={3} />{txt(el)}
    <ColorField label="Màu chữ" b={f(el)('color')} sw={sw} />
    <SelectField label="Căn lề" b={f(el)('align')} opts={[['left', '⇤'], ['center', '↔'], ['right', '⇥']]} seg />
    <NumberField label="Giãn dòng" b={f(el)('lh')} min={.8} max={2.2} step={.05} def={1.15} />
    <ToggleField label="Chữ nghiêng" b={f(el)('italic')} />
  </>;
  if (el.type === 'button') {
    const opts: [string, string][] = [['#next', 'Lật sang trang sau'], ['#prev', 'Lật về trang trước'], ['#cover', 'Gấp về bìa'], ['#chat', 'Mở khung chat'],
      ...d.pages.map((p, i): [string, string] => ['#page:' + p.id, `→ Trang ${i + 1}: ${p.title}`]), ['custom', '🔗 Liên kết ngoài / email…']];
    const cur = opts.some(o => o[0] === el.href) ? el.href : 'custom';
    const href: Binding<string> = { get: () => cur, set: (v, live) => f(el)('href').set(v === 'custom' ? (el.href?.startsWith('#') ? 'https://' : el.href) : v, live) };
    body = <>
      <TokenText label="Chữ trên nút" b={f(el)('label')} />
      <SelectField label="Khi bấm" b={href} opts={opts} />
      {cur === 'custom' && <TextField label="Địa chỉ" b={f(el)('href')} ph="https://… hoặc mailto:…" />}
      {txt(el)}
      <ColorField label="Màu nền" b={f(el)('bg')} sw={sw} /><ColorField label="Màu chữ" b={f(el)('fg')} sw={sw} />
      <NumberField label="Bo góc" b={{ get: () => Math.min(el.radius ?? 999, 100), set: f(el)('radius').set }} min={0} max={100} />
      <NumberField label="Viền" b={f(el)('borderW')} min={0} max={12} />
      {!!el.borderW && <ColorField label="Màu viền" b={{ get: () => el.borderC || el.fg, set: f(el)('borderC').set }} sw={sw} />}
    </>;
  }
  if (el.type === 'image') {
    const isArt = el.src?.startsWith('art:'), real = isArt || !el.src ? '' : engine.store.assetUrl(el.src, 'thumb'); // previews ≤ 232 px
    const art: Binding<string> = { get: () => isArt ? el.src.slice(4) : '', set: (v, live) => f(el)('src').set(v ? 'art:' + v : '', live) };
    body = <>
      <div className="row">{real && <img src={real} crossOrigin="anonymous" style={{ width: 72, height: 52, objectFit: 'cover', borderRadius: 8 }} />}
        <div className="btns" style={{ flex: 1 }}><button className="btn pri" onClick={() => ctl.act('img')}>⬆ {el.src && !isArt ? 'Thay ảnh' : 'Tải ảnh lên'}</button></div></div>
      <SelectField label="Tranh động" b={art} opts={[['', isArt ? '— bỏ tranh —' : '— (đang dùng ảnh) —'], ...Object.entries(th.arts).map(([k, v]): [string, string] => [k, v.label])]} />
      <SelectField label="Cách vừa khung" b={f(el)('fit')} opts={[['cover', 'Lấp đầy'], ['contain', 'Vừa khít']]} seg />
      {real && <>
        <TextField label="Chú thích" ph="Hiện dưới ảnh khi khách phóng to" b={caption(el, onSet)} />
        <ToggleField label="Cho phép phóng to" b={zoomable(el, onSet)} />
      </>}
      {real && <>
        <div className="row"><button className="btn" onClick={() => ctl.act('crop')}>✂ Căn khung</button></div>
        {el.fit !== 'contain' && <NumberField label="Phóng to" b={cropZoom(el, onSet)} min={1} max={5} step={.05} def={1} unit="×" />}
        <FilterStrip el={el} src={real} pick={p => setFilter(el, p, onSet)} />
        {el.filter && el.filter.preset !== 'none' && <NumberField label="Cường độ" b={strength(el, onSet)} min={0} max={100} step={5} def={100} unit="%" />}
      </>}
      <NumberField label="Bo góc" b={f(el)('radius')} min={0} max={160} />
      <NumberField label="Viền" b={f(el)('borderW')} min={0} max={30} />
      {!!el.borderW && <ColorField label="Màu viền" b={{ get: () => el.borderC || '#ffffff', set: f(el)('borderC').set }} sw={sw} />}
      <p className="note">Mẹo: nhấp đúp vào ảnh để căn khung (kéo để dời, lăn chuột để phóng to); thay ảnh bằng nút 🖼 trên thanh nổi, hoặc kéo ảnh từ máy (hay từ “Ảnh của bạn”) thả thẳng lên khung.</p>
    </>;
  }
  if (el.type === 'sticker') body = <>
    <div className="row col"><label>Hình</label><div className="grid g4">{Object.entries(th.stickers).map(([k, v]) =>
      <div key={k} className={'tile mini' + (k === el.shape ? ' sel' : '')} title={v.label} {...clickable(() => f(el)('shape').set(k, false))}><img src={stickerThumb(th, k)} style={{ height: 34, objectFit: 'contain' }} /></div>)}</div></div>
    <ColorField label="Màu chính" b={f(el)('color')} sw={sw} />
    <ColorField label="Màu phụ" b={{ get: () => el.color2 || th.palette.yellow, set: f(el)('color2').set }} sw={sw} />
  </>;
  if (el.type === 'bubble') body = <>
    <TokenText label="Lời thoại" b={f(el)('text')} rows={3} />{txt(el)}
    <ColorField label="Màu bong bóng" b={f(el)('bg')} sw={sw} /><ColorField label="Màu chữ" b={f(el)('fg')} sw={sw} />
    <SelectField label="Đuôi" b={f(el)('tail')} opts={[['left', '◣ Trái'], ['none', 'Không'], ['right', 'Phải ◢']]} seg />
    <ToggleField label="Chữ nghiêng" b={f(el)('italic')} />
  </>;
  if (el.type === 'shape') body = <>
    <SelectField label="Dạng" b={f(el)('kind')} opts={[['rect', '▢ Chữ nhật'], ['circle', '◯ Tròn'], ['blob', '☁ Mềm']]} seg />
    <ColorField label="Màu nền" b={f(el)('fill')} sw={['transparent', ...sw]} />
    {el.kind === 'rect' && <NumberField label="Bo góc" b={f(el)('radius')} min={0} max={200} />}
    <NumberField label="Viền" b={f(el)('strokeW')} min={0} max={20} />
    {!!el.strokeW && <ColorField label="Màu viền" b={f(el)('stroke')} sw={sw} />}
  </>;
  // titles show on every TOC and in button labels, so a row edit repaints all pages (as PagePanel does)
  const onPage = (_: string, live: boolean) => { engine.book.markAll(); if (!live) engine.commit(); };
  if (el.type === 'toc') body = <>
    <p className="note">Tick trang nào thì trang đó hiện trong mục lục; sửa chữ ở ô bên cạnh (đó là tên trang). Khách bấm vào dòng nào sẽ lật tới trang đó.</p>
    {d.pages.map((p, i) => <TextField key={p.id} ph="Tên trang" b={bind(p, 'title', onPage)}
      label={<><input type="checkbox" checked={!!p.inToc} onChange={e => bind(p, 'inToc', onPage).set(e.target.checked, false)} /> tr.{String(i + 1).padStart(2, '0')}</>} />)}
    {txt(el, 14, 44)}
    <ColorField label="Màu chữ" b={f(el)('color')} sw={sw} /><ColorField label="Màu số trang" b={f(el)('accent')} sw={sw} />
  </>;
  if (el.type === 'voice') body = <>
    <div className="btns">
      <button className="btn pri" onClick={() => ctl.act('rec')}>🎙 {el.src ? 'Ghi lại' : 'Ghi âm'}</button>
      {el.src && <button className="btn" onClick={() => engine.audio.toggleVoice(el)}>▶ Nghe thử</button>}
    </div>
    <TextField label="Nhãn" ph="Ví dụ: Lời chúc của bố" b={voiceLabel(el, onSet)} />
    <SelectField label="Kiểu" b={f(el)('style')} opts={[['bubble', 'Bong bóng'], ['cassette', 'Băng cát-xét'], ['minimal', 'Tối giản']]} seg />
    <ColorField label="Màu" b={f(el)('color')} sw={sw} />
    <p className="note">Khách bấm vào thẻ để nghe (bấm lần nữa để tạm dừng); nhạc nền nhỏ lại trong lúc phát. Nhấp đúp để ghi lại.</p>
  </>;
  if (el.type === 'video') body = <>
    {/* the original is not kept (21a converts in the browser): "trim again" = upload it again */}
    <div className="btns"><button className="btn pri" onClick={() => { const z = document.querySelector<HTMLElement>('#my-videos .upload'); z?.scrollIntoView({ block: 'center', behavior: 'smooth' }); z?.focus({ preventScroll: true }); }}>🎬 Thay video</button></div>
    <p className="note">{el.src ? 'Bấm hoặc kéo một video trong “Video của bạn” (hộp công cụ) để thay; muốn cắt lại thì tải video gốc lên lần nữa.' : 'Thêm video ở mục “Video của bạn” bên hộp công cụ rồi bấm hoặc kéo thả lên khung này.'}</p>
    <SelectField label="Khi mở trang" b={f(el)('autoplay')} opts={[['visible', 'Tự phát (tắt tiếng)'], ['click', 'Chờ bấm']]} seg />
    <ToggleField label="Phát lặp lại" b={f(el)('loop')} />
    <TextField label="Chú thích" ph="Hiện dưới video khi khách bấm xem" b={caption(el, onSet)} />
    <SelectField label="Cách vừa khung" b={f(el)('fit')} opts={[['cover', 'Lấp đầy'], ['contain', 'Vừa khít']]} seg />
    <NumberField label="Bo góc" b={f(el)('radius')} min={0} max={200} />
    <NumberField label="Viền" b={f(el)('borderW')} min={0} max={30} />
    {el.borderW > 0 && <ColorField label="Màu viền" b={f(el)('borderC')} sw={sw} />}
    <p className="note">Khi xem: chỉ video đầu tiên của trang đang mở tự phát, không tiếng; khách bấm vào để xem có tiếng.</p>
  </>;
  const g = f<Element>(el);
  return <>
    <div className="sec"><h3>{ic} {lab} <button className="back" title="Về cài đặt trang (Esc)" onClick={() => ctl.select(sel.surf, null)}>← {sel.surf === 'cover' ? 'Bìa sách' : 'Trang ' + (engine.book.pageIndex(sel.surf!) + 1)}</button></h3>{body}</div>
    <div className="sec"><h3>Vị trí & chuyển động</h3>
      <div className="xy">{([['x', 'X'], ['y', 'Y'], ['w', 'Rộng'], ['h', 'Cao']] as const).map(([k, l]) => <NumberField key={k} kind="number" label={l} b={g(k)} />)}</div>
      <NumberField label="Xoay" b={g('rot')} min={-180} max={180} />
      <NumberField label="Độ rõ" b={g('opacity')} min={.05} max={1} step={.05} def={1} />
      <SelectField label="Hiệu ứng" b={g('anim')} opts={ANIMS} />
      <ToggleField label="Khoá (không kéo nhầm)" b={g('locked')} /><ToggleField label="Ẩn tạm thời" b={g('hidden')} />
      <div className="btns" style={{ marginTop: 10 }}><button className="btn" onClick={() => ctl.act('dup')}>⧉ Nhân bản</button><button className="btn" onClick={() => ctl.act('up')}>⬆ Lên</button><button className="btn" onClick={() => ctl.act('down')}>⬇ Xuống</button></div>
      <div className="btns" style={{ marginTop: 6 }}><button className="btn warn full" onClick={() => ctl.act('del')}>🗑 Xoá thành phần</button></div>
    </div>
    <div className="sec"><p className="note">⌨ Mũi tên: dịch 1px (Shift: 10px) · Ctrl+D: nhân bản · Enter: sửa chữ · Esc: bỏ chọn</p></div>
  </>;
}

/** Content field + day counter: inserts {ngày:<date>} at the field's caret and previews the token values ("→ 1.395"). */
function TokenText({ label, b, rows }: { label: React.ReactNode; b: Binding<string>; rows?: number }) {
  const ctl = useCtl(), box = useRef<HTMLDivElement>(null), out = useRef<HTMLElement>(null), date = useRef<HTMLInputElement>(null), [pick, setPick] = useState(false);
  const show = () => { if (out.current) out.current.textContent = (b.get().match(DAY_TOKEN) ?? []).map(t => '→ ' + expandTokens(t, new Date())).join('  '); };
  useLayoutEffect(show); useEffect(() => ctl.onLive(show));
  const insert = () => {
    const d = date.current?.value; if (!d) return;
    const f = box.current!.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea,input'), v = b.get(), a = f?.selectionStart ?? v.length;
    b.set(v.slice(0, a) + `{ngày:${d}}` + v.slice(f?.selectionEnd ?? a), false); setPick(false);
  };
  return <div ref={box} onInput={show}>
    <TextField label={label} b={b} rows={rows} />
    <div className="btns" style={{ marginTop: 4, alignItems: 'center' }}>
      {pick ? <><input ref={date} type="date" defaultValue={new Date().toLocaleDateString('sv')} aria-label="Ngày bắt đầu đếm" />
        <button className="btn pri" onClick={insert}>Chèn</button><button className="btn" onClick={() => setPick(false)}>Huỷ</button></>
        : <button className="btn" onClick={() => setPick(true)} title="Đếm số ngày kể từ (hoặc còn tới) một ngày">＋ Bộ đếm ngày</button>}
      <small ref={out} />
    </div>
  </div>;
}

function PagePanel() {
  const engine = useEngine(), ctl = useCtl(), th = engine.theme, d = engine.doc, id = ctl.sel.surf, data = ctl.data();
  useUserTracks(); // the page-music list offers the user's own songs
  if (!data || !id) return <div className="empty"><span className="big">📖</span>Mở sách tới một trang để chỉnh sửa.<br />Dùng thanh ← → ở dưới.</div>;
  const isCover = id === 'cover', idx = engine.book.pageIndex(id), bg = data.bg;
  const onSet = (k: string, live: boolean) => { if (k === 'title' || k === 'inToc') engine.book.markAll(); else ctl.changed(); if (!live) engine.commit(); };
  const bgType: Binding<Surface['bg']['type']> = {
    get: () => bg.type,
    set: v => {
      const cur = data.bg, color = 'color' in cur ? cur.color : th.palette.cream, src = 'src' in cur ? cur.src : '';
      data.bg = v === 'preset' ? { type: 'preset', name: 'paper' } : v === 'color' ? { type: 'color', color } : v === 'gradient' ? { type: 'gradient', from: th.palette.yellow, to: th.palette.red, angle: 90 } : { type: 'image', src, dim: 0 };
      onSet('bg', false); if (v === 'image' && !src) ctl.bgImage();
    },
  };
  const p = d.pages[idx], els = [...data.elements].reverse();
  return <>
    <div className="sec"><h3>{isCover ? '📕 Bìa sách' : `📄 Trang ${idx + 1}`} <small>bấm vào thành phần để sửa</small></h3>
      {p && <><TextField label="Tên trang" b={bind(p, 'title', onSet)} /><ToggleField label="Hiện trong mục lục" b={bind(p, 'inToc', onSet)} /><ToggleField label="Ẩn trang này khi chia sẻ" b={bind(p, 'shareHidden', onSet)} />
        <NumberField label="Thời gian trình chiếu (0 = theo sách)" unit=" s" min={0} max={60}
          b={slideSecs(p, live => { if (!live) engine.commit(); })} />
        <SelectField label="Nhạc của trang này" b={pageMusic(p, () => engine.commit())} opts={[['', 'Theo danh sách chung'], ['silence', 'Im lặng'], ...allTracks().map(t => [t.ref, t.title + (t.artist ? ' — ' + t.artist : '')] as const)]} /></>}
      <SelectField label="Nền trang" b={bgType} opts={[['preset', 'Mẫu'], ['color', 'Màu'], ['gradient', 'Chuyển'], ['image', 'Ảnh']]} seg />
      {bg.type === 'preset' && <div className="grid" style={{ marginTop: 8 }}>{Object.entries(th.backgrounds).filter(([k]) => k !== 'endpaper').map(([k, v]) =>
        <div key={k} className={'tile mini' + (k === bg.name ? ' sel' : '')} title={v.label} {...clickable(() => bind(bg, 'name', onSet).set(k, false))}>
          <img src={thumb(th.key + ':bg:' + k, 120, 75, x => { x.scale(120 / PX, 75 / PY); v.draw(x, PX, PY, 1); })} alt="" /><span>{v.label}</span></div>)}</div>}
      {bg.type === 'color' && <ColorField label="Màu nền" b={bind(bg, 'color', onSet)} sw={th.swatches} />}
      {bg.type === 'gradient' && <>
        <ColorField label="Từ màu" b={bind(bg, 'from', onSet)} sw={th.swatches} /><ColorField label="Đến màu" b={bind(bg, 'to', onSet)} sw={th.swatches} />
        <NumberField label="Hướng" b={bind(bg, 'angle', onSet)} min={0} max={360} step={5} def={90} />
      </>}
      {bg.type === 'image' && <>
        <div className="btns" style={{ marginTop: 8 }}><button className="btn pri" onClick={() => ctl.bgImage()}>⬆ {bg.src ? 'Đổi ảnh nền' : 'Chọn ảnh nền'}</button></div>
        {bg.src && <CropField src={engine.store.assetUrl(bg.src, 'thumb')} ar={PX / surfH(id)} bx={bind(bg, 'posX', onSet)} by={bind(bg, 'posY', onSet)} />}
        <NumberField label="Làm tối" b={bind(bg, 'dim', onSet)} min={0} max={.8} step={.05} />
      </>}
    </div>
    <div className="sec"><h3>Các lớp <small>{els.length} thành phần · trên cùng ở đầu</small></h3><div className="layers">
      {els.map(e => <div key={e.id} className="layer" {...clickable(() => ctl.select(id, e.id))}><b className="t">{TYPE_INFO[e.type][1]}</b>
        <span style={e.hidden ? { opacity: .4 } : undefined}>{elName(e)}</span>
        <i title="Ẩn/hiện" aria-label="Ẩn/hiện" role="button" onClick={ev => { ev.stopPropagation(); ctl.toggleLayer(e.id, 'hidden'); }}>{e.hidden ? '◌' : '👁'}</i>
        <i title="Khoá" aria-label="Khoá" role="button" onClick={ev => { ev.stopPropagation(); ctl.toggleLayer(e.id, 'locked'); }}>{e.locked ? '🔒' : '·'}</i></div>)}
      {!els.length && <div className="empty">Trang trống — kéo thành phần từ bên trái vào.</div>}
    </div></div>
    {!isCover && <div className="sec"><h3>Thao tác trang</h3>
      <div className="btns"><button className="btn" onClick={() => ctl.pageOp('left')}>← Dời</button><button className="btn" onClick={() => ctl.pageOp('dup')}>⧉ Nhân đôi</button><button className="btn" onClick={() => ctl.pageOp('right')}>Dời →</button></div>
      <div className="btns" style={{ marginTop: 6 }}><button className="btn warn full" onClick={() => ctl.pageOp('del')}>🗑 Xoá trang này</button></div></div>}
    <div className="sec"><h3>Mục lục sách <small>{d.pages.length} trang</small></h3><div className="pagelist">
      <div className={'pg' + (isCover ? ' on' : '')} {...clickable(() => ctl.gotoPage(-1))}><b>bìa</b><span>Bìa sách</span></div>
      {d.pages.map((pg, i) => <div key={pg.id} className={'pg' + (pg.id === id ? ' on' : '')} {...clickable(() => ctl.gotoPage(i))}><b>tr.{String(i + 1).padStart(2, '0')}</b><span>{pg.title}</span>{!pg.inToc && <small title="không hiện trong mục lục">◌</small>}{pg.shareHidden && <small title="ẩn khi chia sẻ">🔒</small>}{pg.music && <small title={pg.music === 'silence' ? 'trang im lặng' : 'có nhạc riêng'}>♪</small>}</div>)}
    </div></div>
  </>;
}

/** "Bộ lọc": one live tile per preset, drawn from the photo's thumb with its current crop (pure filterPixels, same as the page). */
function FilterStrip({ el, src, pick }: { el: ImageElement; src: string; pick: (p: FilterPreset) => void }) {
  const box = useRef<HTMLDivElement>(null), cur = el.filter?.preset ?? 'none', crop = JSON.stringify(el.crop ?? null);
  useEffect(() => {
    const im = new Image(); im.crossOrigin = 'anonymous'; im.src = src;
    let live = true;
    im.onload = () => {
      if (!live) return;
      const k = 2, w = 56 * k, h = Math.round(w * Math.min(1.5, Math.max(.5, el.h / el.w)));
      const r = placement(im.naturalWidth, im.naturalHeight, w, h, el.fit, el.fit === 'contain' ? undefined : el.crop, el.posX, el.posY);
      box.current?.querySelectorAll('canvas').forEach((cv, i) => {
        const c = cv.getContext('2d', { willReadFrequently: true }); if (!c) return;
        cv.width = w; cv.height = h; c.clearRect(0, 0, w, h); c.drawImage(im, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
        const p = FILTER_LABELS[i]![0]; if (p === 'none') return;
        try { const d = c.getImageData(0, 0, w, h); filterPixels(d.data, w, h, { preset: p, intensity: 1 }); c.putImageData(d, 0, 0); } catch { /* tainted (no CORS): tile stays unfiltered */ }
      });
    };
    return () => { live = false; };
  }, [src, crop, el]); // el is mutated in place: crop is the fingerprint that re-runs this
  return (
    <div className="row col"><label>Bộ lọc</label>
      <div ref={box} className="grid g4 filters">{FILTER_LABELS.map(([p, l]) =>
        <div key={p} className={'tile mini' + (p === cur ? ' sel' : '')} title={l} aria-pressed={p === cur} {...clickable(() => pick(p))}><canvas /><span>{l}</span></div>)}</div>
    </div>
  );
}
