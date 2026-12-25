// One message at a time, shown 2.2 s (6 s when it has an action). Lives outside the lazy editor (the exit toast shows in view mode).
import { useEffect, useState } from 'react';
import { useEngine } from './engineContext';
import { useUi } from './store';

export function Toasts() {
  const engine = useEngine(), [msg, setMsg] = useState<{ text: string; action?: 'quality'; show: boolean; n: number }>({ text: '', show: false, n: 0 });
  useEffect(() => engine.on('toast', t => setMsg(m => ({ ...t, show: true, n: m.n + 1 }))), [engine]);
  useEffect(() => { if (!msg.show) return; const t = setTimeout(() => setMsg(m => ({ ...m, show: false })), msg.action ? 6000 : 2200); return () => clearTimeout(t); }, [msg.n, msg.show, msg.action]);
  return (
    <div className={'toast' + (msg.show ? ' show' : '') + (msg.action ? ' act' : '')} id="toast" role="status">
      {msg.action ? <button onClick={() => { useUi.setState({ qualityOpen: true }); setMsg(m => ({ ...m, show: false })); }}>{msg.text}</button> : msg.text}
    </div>
  );
}
