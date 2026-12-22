import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startFonts } from './core/render';
import { initAccount, initShared } from './ui/auth';
import './styles/app.css';

startFonts();

// dev-only route; the import is dead code in production builds
const DebugPages = import.meta.env.DEV && location.hash === '#debug-pages' ? lazy(() => Promise.all([import('./debug/DebugPages'), import('./themes').then(m => m.loadAllThemes())]).then(([m]) => m)) : null;

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');
const shared = /^\/s\/([^/]+)/.exec(location.pathname)?.[1];
// once per page load, outside React (StrictMode would run an effect twice)
if (!DebugPages) void (shared ? initShared(decodeURIComponent(shared)) : initAccount());
createRoot(root).render(<StrictMode>{DebugPages ? <Suspense><DebugPages /></Suspense> : <App />}</StrictMode>);
