// 🧸 Cảnh 3D tab panels: toy library + room list, toy inspector or sun settings.
import type { Toy } from '@bs/shared';
import { useDoc, useEngine } from '../engineContext';
import { useUi } from '../store';
import { useReducer } from 'react';
import type { EditorController } from '../../core/editing/controller';
import { bind, clickable, ColorField, NumberField, SelectField, TextField, ToggleField, useCtl, type Binding } from './fields';

export function SceneToolbox() {
  const engine = useEngine(), ctl = useCtl(), d = useDoc(), th = engine.theme, sel = useUi(s => s.toySel);
  return (
    <aside className="panel left" id="left">
      <div className="sec"><h3>Đồ chơi 3D <small>bấm để thả vào phòng</small></h3><div className="grid">
        {Object.entries(th.toys).map(([k, v]) => <div key={k} className="tile" style={{ cursor: 'pointer' }} {...clickable(() => ctl.addToy(k))}><div className="ic">{v.icon}</div><span>{v.label}</span></div>)}
      </div><p className="note">Mỗi đồ chơi đổi được màu, chữ, kích thước. Kéo trên sàn để di chuyển (chọn <b>Kéo theo</b> ở bảng phải để khoá hướng), <b>Shift + lăn chuột</b> để xoay.</p></div>
      <div className="sec"><h3>Trong phòng <small>{d.toys.length} món</small></h3><div className="layers">
        {d.toys.map(q => <div key={q.id} className={'layer' + (q.id === sel ? ' on' : '')} {...clickable(() => ctl.pickToy(q.id))}>
          <b className="t">{th.toys[q.type]?.icon || '?'}</b><span>{th.toys[q.type]?.label || q.type}</span></div>)}
      </div></div>
    </aside>
  );
}

export function SceneInspector() {
  useDoc(); useUi(s => s.toySel);
  const ctl = useCtl(), t = ctl.selToy();
  return <aside className="panel right" id="right">{t ? <ToyPanel key={t.id} t={t} /> : <SunPanel />}</aside>;
}

function ToyPanel({ t }: { t: Toy }) {
  const engine = useEngine(), ctl = useCtl(), th = engine.theme, def = th.toys[t.type], [, bump] = useReducer((n: number) => n + 1, 0);
  if (!def) return null;
  const axis: Binding<EditorController['dragAxis']> = { get: () => ctl.dragAxis, set: v => { ctl.setDragAxis(v); bump(); } };
  // props → rebuild the mesh; placement → just move it
  const prop = <V extends string | number>(k: string, cast: (v: unknown) => V): Binding<V> => ({
    get: () => cast(t.props[k]), set: (v, live) => { t.props[k] = v; engine.toys.rebuild(t); if (!live) engine.commit(); },
  });
  const onSync = (_k: string, live: boolean) => { engine.toys.sync(t); if (!live) engine.commit(); };
  const deg: Binding<number> = { get: () => Math.round((t.ry || 0) * 180 / Math.PI), set: (v, live) => bind(t, 'ry', onSync).set(v * Math.PI / 180, live) };
  return <>
    <div className="sec"><h3>{def.icon} {def.label} <small>tuỳ biến</small></h3>
      {def.fields.map(f => f[2] === 'color' ? <ColorField key={f[0]} label={f[1]} b={prop(f[0], String)} sw={th.swatches} />
        : f[2] === 'range' ? <NumberField key={f[0]} label={f[1]} b={prop(f[0], Number)} min={f[3]} max={f[4]} step={f[5]} />
          : <TextField key={f[0]} label={f[1]} b={prop(f[0], v => String(v ?? ''))} />)}
    </div>
    <div className="sec"><h3>Vị trí trong phòng</h3>
      <SelectField label="Kéo theo" b={axis} seg opts={[['free', 'Tự do'], ['x', '↔ Ngang'], ['z', '↕ Xa gần'], ['y', '⇡ Cao']]} />
      <NumberField label="Trái ↔ phải" b={bind(t, 'x', onSync)} min={-7.5} max={7.5} step={.05} />
      <NumberField label="Xa ↕ gần" b={bind(t, 'z', onSync)} min={-6} max={6} step={.05} />
      <NumberField label="Độ cao" b={bind(t, 'y', onSync)} min={0} max={1.5} step={.01} />
      <NumberField label="Xoay" b={deg} min={0} max={360} unit="°" />
      <NumberField label="Kích thước" b={bind(t, 's', onSync)} min={.3} max={3} step={.05} def={1} />
      <div className="btns" style={{ marginTop: 10 }}><button className="btn" onClick={() => ctl.toyOp('hop')}>🦘 Nhảy thử</button><button className="btn" onClick={() => ctl.toyOp('dup')}>⧉ Nhân bản</button></div>
      <div className="btns" style={{ marginTop: 6 }}><button className="btn warn full" onClick={() => ctl.toyOp('del')}>🗑 Cất đồ chơi đi</button></div>
    </div>
  </>;
}

function SunPanel() {
  const engine = useEngine(), sc = engine.doc.scene;
  const onSet = (_k: string, live: boolean) => { engine.applyScene(); if (!live) engine.commit(); };
  return <>
    <div className="sec"><h3>☀ Nắng chiều qua cửa sổ</h3>
      <NumberField label="Hướng nắng" b={bind(sc, 'sunAzimuth', onSet)} min={0} max={360} />
      <NumberField label="Độ cao" b={bind(sc, 'sunElevation', onSet)} min={12} max={80} />
      <NumberField label="Độ sáng" b={bind(sc, 'sunIntensity', onSet)} min={.2} max={2} step={.05} />
      <ToggleField label="Bụi nắng lấp lánh" b={bind(sc, 'motes', onSet)} />
    </div>
    <div className="empty"><span className="big">🧸</span>Bấm vào một đồ chơi trong phòng để đổi màu, kích thước, xoay — hoặc thêm đồ chơi mới từ bên trái.</div>
  </>;
}
