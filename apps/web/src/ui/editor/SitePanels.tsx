// 🌐 Website & chủ đề tab panels: themes, cover colours, data; hero, CTA and chat.
import { CHAT_PLACEHOLDER, type ChatIcon } from '@bs/shared';
import { Fragment, useEffect, useState } from 'react';
import { THEMES } from '../../themes';
import { api } from '../../store/api';
import { CloudDocStore } from '../../store/CloudDocStore';
import { switchTheme } from '../auth';
import { errText } from '../Letters';
import { CHAT_ICON_LABELS, ICONS } from '../ChatWidget';
import { useDoc, useEngine } from '../engineContext';
import { bind, clickable, ColorField, SelectField, TextField, ToggleField, useCtl, type Binding } from './fields';

export function SiteToolbox() {
  const engine = useEngine(), ctl = useCtl(), d = useDoc(), sw = engine.theme.swatches.slice(0, 8);
  const onBook = (_k: string, live: boolean) => { ctl.rebuildBookSoon(); if (!live) engine.commit(); };
  const variants = engine.theme.variants, variant: Binding<string> = { get: () => d.scene.variant ?? variants?.[0]?.key ?? '',
    set: (v, live) => bind(d.scene, 'variant', (_k, l) => { engine.applyScene(); if (!l) engine.commit(); }).set(v, live) };
  return (
    <aside className="panel left" id="left">
      <div className="sec"><h3>Chủ đề · bối cảnh</h3>
        {Object.values(THEMES).map(x => <Fragment key={x.key}><div className={'theme-card' + (x.key === d.theme ? ' on' : '') + (x.comingSoon ? ' soon' : '')} {...clickable(() => x.comingSoon ? engine.toast(`Chủ đề “${x.name}” đang được vẽ — sắp có! 🎨`) : x.key !== d.theme && void switchTheme(engine, x.key).catch(() => engine.toast('Không tải được chủ đề, thử lại nhé')))}>
          <div className="pv">{x.preview.map(c => <i key={c} style={{ background: c }} />)}</div>
          <div><b>{x.name}</b><small>{x.tagline}</small></div>
          <span className="tag">{x.key === d.theme ? 'Đang dùng' : x.comingSoon ? 'Sắp có' : 'Chọn'}</span>
        </div>
        {x.key === d.theme && variants && <SelectField label="Phiên bản" seg opts={variants.map(v => [v.key, v.label] as const)} b={variant} />}</Fragment>)}
        <p className="note">Mỗi chủ đề mang theo sàn/nền 3D, ánh sáng, bộ đồ chơi, nền trang, tranh động và hình dán riêng — sách của chủ đề cũ được tự lưu, quay lại chủ đề đó sẽ mở lại đúng sách ấy.</p>
      </div>
      <div className="sec"><h3>Bìa sách 3D</h3>
        <ColorField label="Vải bìa" b={bind(d.book, 'cloth', onBook)} sw={sw} />
        <ColorField label="Gáy sách" b={bind(d.book, 'spine', onBook)} sw={sw} />
      </div>
      <div className="sec"><h3>Dữ liệu</h3>
        <div className="btns"><button className="btn" onClick={() => ctl.exportJSON()}>⬇ Xuất JSON</button><button className="btn" onClick={() => ctl.importJSON()}>⬆ Nhập JSON</button></div>
        <div className="btns" style={{ marginTop: 6 }}><button className="btn warn" onClick={() => ctl.resetTemplate()}>↺ Khôi phục mẫu</button></div>
        <p className="note">Mọi thay đổi tự lưu trong trình duyệt (IndexedDB). Xuất JSON để sao lưu hoặc chuyển máy.</p>
      </div>
    </aside>
  );
}

export function SiteInspector() {
  const engine = useEngine(), ctl = useCtl(), d = useDoc(), s = d.site, c = d.chat, sw = engine.theme.swatches;
  // hero / nav / chat follow every keystroke (applySite); a commit makes the undo point
  const onSet = (_k: string, live: boolean) => { engine.applySite(); if (!live) engine.commit(); };
  const replies: Binding<string> = { get: () => c.replies.join(', '), set: (v, live) => bind(c, 'replies', onSet).set(v.split(',').map(x => x.trim()).filter(Boolean), live) };
  const icon = (k: ChatIcon) => { if (k === 'image' && !c.iconImage) { ctl.chatIcon(); return; } bind(c, 'icon', onSet).set(k, false); };
  const iconImg = c.iconImage && engine.store.assetUrl(c.iconImage, 'thumb');
  return (
    <aside className="panel right" id="right">
      <div className="sec"><h3>🏠 Trang chủ</h3>
        <TextField label="Tiêu đề" b={bind(s, 'title', onSet)} />
        <TextField label="Chữ nghiêng" b={bind(s, 'accent', onSet)} />
        <TextField label="Dòng phụ" b={bind(s, 'sub', onSet)} />
      </div>
      <div className="sec"><h3>✉ Hộp thư & lời nhắn</h3>
        <ToggleField label="Hiện nút gửi lời nhắn" b={bind(c, 'enabled', onSet)} />
        {c.enabled && <>
          <div className="row col"><label>Biểu tượng</label><div className="ico-pick">
            {(Object.keys(ICONS) as Exclude<ChatIcon, 'image'>[]).map(k => <button key={k} className={c.icon === k ? 'on' : ''} title={CHAT_ICON_LABELS[k]} aria-label={CHAT_ICON_LABELS[k]}
              style={{ background: c.color, color: '#2a1606' }} onClick={() => icon(k)}>{ICONS[k]}</button>)}
            <button className={c.icon === 'image' ? 'on' : ''} title={CHAT_ICON_LABELS.image} aria-label={CHAT_ICON_LABELS.image} style={{ background: c.color }} onClick={() => icon('image')}>
              {iconImg ? <img src={iconImg} alt="" crossOrigin="anonymous" /> : '⬆'}</button>
          </div></div>
          {c.icon === 'image' && <div className="btns" style={{ marginTop: 6 }}><button className="btn" onClick={() => ctl.chatIcon()}>⬆ Đổi ảnh biểu tượng</button></div>}
          <ColorField label="Màu nút" b={bind(c, 'color', onSet)} sw={sw} />
          <SelectField label="Vị trí" b={bind(c, 'side', onSet)} opts={[['left', '◧ Trái'], ['right', 'Phải ◨']]} seg />
          <TextField label="Tiêu đề khung thư" b={bind(c, 'title', onSet)} />
          <TextField label="Lời mời viết" b={bind(c, 'greeting', onSet)} rows={3} />
          <TextField label="Gợi ý điền sẵn" b={replies} ph="cách nhau bằng dấu phẩy" />
          <TextField label="Gợi ý trong ô viết" b={bind(c, 'placeholder', onSet)} ph={CHAT_PLACEHOLDER} />
          <TextField label="Lời cảm ơn sau khi gửi" b={bind(c, 'autoReply', onSet)} rows={2} />
          <div className="btns" style={{ marginTop: 10 }}><button className="btn pri" onClick={() => engine.followHref('#chat')}>💬 Mở thử khung chat</button></div>
        </>}
        <GuestbookFields />
      </div>
    </aside>
  );
}

interface Guestbook { guestbookEnabled: boolean; guestbookAutoApprove: boolean }
/** Server-side mailbox settings of the open cloud book (they live on its share, not in the doc). */
function GuestbookFields() {
  const engine = useEngine(), store = engine.store, cloud = store instanceof CloudDocStore ? store : null;
  const [g, setG] = useState<Guestbook | null>(null), [busy, setBusy] = useState(false);
  const url = cloud && `/api/books/${cloud.bookId}/share`;
  useEffect(() => { if (url) void api<Guestbook>(url).then(setG, () => undefined); }, [url]);
  const put = async (body: Partial<Guestbook>) => {
    setBusy(true);
    try { setG(await api<Guestbook>(url!, { method: 'PUT', body })); } catch (e) { engine.toast(errText(e, {})); } finally { setBusy(false); }
  };
  const off = !g || busy;
  return <>
    <label className="check"><input type="checkbox" checked={!!g?.guestbookEnabled} disabled={off} onChange={e => void put({ guestbookEnabled: e.target.checked })} /> Sổ lưu bút công khai</label>
    <label className="check"><input type="checkbox" checked={!!g?.guestbookAutoApprove} disabled={off || !g.guestbookEnabled} onChange={e => void put({ guestbookAutoApprove: e.target.checked })} /> Tự động hiện, không cần duyệt</label>
    {!cloud && <p className="muted">Cần đăng nhập và chia sẻ sách</p>}
  </>;
}
