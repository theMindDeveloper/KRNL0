// DEV ONLY (`npm run dev:web`): the web app without a server. The same page the
// KRNL0 server ships (phone, iPad and desktop layouts by screen width), on a
// sample board from the preview bridge, so a change can be tried in a browser
// and on a phone over the local network. Never part of `build:web`, whose only
// page is src/web/index.html.
//
// What you change is kept in this browser (localStorage); `?reset=1` starts
// over, `?fixture=<name>` picks another sample board (previewBridge.ts).

import '../ids';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import '../../renderer/styles/tokens.css';
import '../../renderer/styles/reactflow-theme.css';
import '../../renderer/styles/chassis.css';
import '../../renderer/styles/window-frame.css';
import '../../renderer/styles/arrange.css';
import '../../renderer/styles/themes-2026.css';
import '../../renderer/styles/launch.css';
import '../../renderer/styles/popups.css';
import '../fonts';
import '../web.css';
import { installPreviewBridge } from '../../renderer/dev/previewBridge';
import { installTouchGuard } from '../../renderer/components/ui/touchGesture';
import { installLongPressMenu } from '../touch';
import { installKeyboardLift } from '../keyboard';

const params = new URLSearchParams(location.search);
// No board named: the one with a bit of everything on it.
if (!params.get('fixture')) {
  params.set('fixture', 'notes');
  history.replaceState(null, '', `?${params.toString()}`);
}
const KEY = `krnl0-dev-board:${params.get('fixture')}`;

async function boot(): Promise<void> {
  const el = document.getElementById('root');
  if (!el) throw new Error('Missing #root element');
  if (window.matchMedia('(pointer: coarse)').matches) installLongPressMenu();
  installTouchGuard();
  installKeyboardLift();
  // The UI rule guard: warns when words are cut; `__krnlCuts()` lists them.
  void import('../../renderer/dev/overflowGuard').then((m) => m.startOverflowGuard());

  installPreviewBridge();
  if (params.get('reset') === '1') {
    localStorage.removeItem(KEY);
    // Once: the next reload keeps what you changed.
    params.delete('reset');
    history.replaceState(null, '', `?${params.toString()}`);
  }
  const api = window.krnl!;
  const { boardLoad, boardSave } = api;
  api.boardLoad = async () => {
    try {
      const kept = localStorage.getItem(KEY);
      if (kept) { const b: unknown = JSON.parse(kept); await boardSave(b as never); }
    } catch { /* unreadable copy: the sample board */ }
    return boardLoad();
  };
  api.boardSave = async (data) => {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* full or private: memory only */ }
    return boardSave(data);
  };

  const [{ App }, themes, colors, budget, font, accent] = await Promise.all([
    import('../../renderer/App'),
    import('../../renderer/styles/dock-themes'),
    import('../../renderer/store/taskColors'),
    import('../../renderer/utils/frameBudget'),
    import('../../renderer/themes/appFont'),
    import('../../renderer/themes/accent'),
  ]);
  themes.installDockThemes();
  accent.installAccentSync();
  font.installAppFont();
  colors.installTaskColors();
  budget.installFrameBudget();
  createRoot(el).render(<StrictMode><App /></StrictMode>);
}

void boot();
