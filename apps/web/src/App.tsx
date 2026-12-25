import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { SceneCanvas } from './ui/SceneCanvas';
import { FloatingActions } from './ui/ChatWidget';
import { Hero, Hud, Loader, EditPill, SiteNav } from './ui/Chrome';
import { useUi } from './ui/store';
import { Toasts } from './ui/Toasts';
import { AskHost } from './ui/Dialog';
import { RotateGate } from './ui/RotateGate';
import { SlideshowOverlay } from './ui/Slideshow';
import { Lightbox } from './ui/Lightbox';
import { AccountLayer } from './ui/Account';
import { unlockShared, useAccount } from './ui/auth';
import { ApiError } from './store/api';
import { SharedDocStore } from './store/SharedDocStore';

const EditorShell = lazy(() => import('./ui/editor/EditorShell'));

const isLocalHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '[::1]' ||
    window.location.hostname.endsWith('.local'));
const enableAnalytics = import.meta.env.PROD && !isLocalHost;

/** Password-protected share link: site styling only, nothing about the book (title, theme) before the password. */
function LockScreen({ token }: { token: string }) {
  const [pw, setPw] = useState(''), [show, setShow] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!pw) { setErr('Hãy nhập mật khẩu.'); return; }
    setBusy(true); setErr('');
    unlockShared(token, pw).catch((x: unknown) => setErr(x instanceof ApiError ? x.message : 'Không kết nối được máy chủ, thử lại nhé')).finally(() => setBusy(false));
  };
  return (
    <form className="shared-gone shared-lock" onSubmit={submit}>
      <span className="shared-lock-ic" aria-hidden>🔒</span>
      <h1>Cuốn sách này được bảo vệ</h1>
      <p className="muted">Nhập mật khẩu người chia sẻ đã gửi cho bạn.</p>
      <div className="pw-field">
        <input type={show ? 'text' : 'password'} value={pw} onChange={e => setPw(e.target.value)} maxLength={128} autoComplete="current-password" autoFocus aria-label="Mật khẩu" aria-invalid={!!err} aria-describedby="lock-err" />
        <button type="button" className="btn" onClick={() => setShow(!show)} aria-pressed={show} aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>{show ? 'Ẩn' : 'Hiện'}</button>
      </div>
      <p id="lock-err" className="err" role="alert">{err}</p>
      <button className="btn pri" disabled={busy}>{busy ? 'Đang mở…' : 'Mở sách'}</button>
    </form>
  );
}

export function App() {
  const mode = useUi(s => s.mode), tab = useUi(s => s.tab), store = useAccount(s => s.store), sharedError = useAccount(s => s.sharedError), sharedLock = useAccount(s => s.sharedLock);
  const shared = store instanceof SharedDocStore;
  // app.css switches the chrome on body.edit / body.tab-*
  useEffect(() => { document.body.className = (mode === 'edit' ? 'edit ' : '') + 'tab-' + tab; }, [mode, tab]);
  return (
    <>
      {store && <SceneCanvas store={store}>
        <SiteNav />
        <Hero />
        <Hud />
        <EditPill />
        <FloatingActions />
        <Toasts />
        <SlideshowOverlay />
        <Lightbox />
        {mode === 'edit' && <Suspense><EditorShell /></Suspense>}
        {shared ? <footer className="shared-foot">Được chia sẻ bằng <b>Xưởng sách</b></footer> : <AccountLayer />}
      </SceneCanvas>}
      <AskHost />
      <RotateGate />
      {sharedError ? <div className="shared-gone"><p>{sharedError}</p>{sharedError === 'Link đã hết hạn' && <p className="muted">Hãy xin người chia sẻ một link mới.</p>}<a className="btn pri" href="/">Về Xưởng sách</a></div>
        : sharedLock ? <LockScreen token={sharedLock} /> : <Loader />}
      {enableAnalytics && <Analytics />}
    </>
  );
}
