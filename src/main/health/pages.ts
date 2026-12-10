// The page Google sends the browser to after connecting Google Health. Served
// by KRNL0 itself on 127.0.0.1: fully self-contained (no fonts, images or
// scripts from anywhere). Same look as the calendar sign-in page. Placeholder
// copy until the Health window's design is picked.

const CSS = `
*{box-sizing:border-box}html,body{margin:0;height:100%}
body{background:#131210;color:#f4efe2;font-family:"Segoe UI Variable Display","Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;display:grid;place-items:center;min-height:100vh;padding:48px 24px}
.text{max-width:560px;display:flex;flex-direction:column;gap:22px}
.brand{display:flex;align-items:center;gap:12px}
.logo{width:40px;height:40px;border-radius:11px;background:#0a0908;display:grid;place-items:center}
.logo span{width:13px;height:13px;border-radius:3px;background:#c9f158;box-shadow:0 0 12px rgba(201,241,88,.5)}
.word{font:500 15px ui-monospace,"Cascadia Mono",Consolas,monospace;letter-spacing:.08em}.word b{font-weight:500;color:#8f8572}
.badge{align-self:flex-start;height:30px;padding:0 12px;border-radius:99px;display:inline-flex;align-items:center;gap:8px;font:500 12px ui-monospace,"Cascadia Mono",Consolas,monospace;letter-spacing:.08em}
.ok{background:rgba(201,241,88,.14);color:#c9f158}.bad{background:rgba(238,132,102,.14);color:#ee8466}
h1{margin:0;font-size:clamp(32px,4.6vw,44px);line-height:1.05;font-weight:700;letter-spacing:-.03em}
p{margin:0;font-size:17px;line-height:1.6;color:#ddd6c6}
`;

function page(title: string, badge: string, ok: boolean, h1: string, p: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${title}</title><style>${CSS}</style></head>`
    + `<body><main class="text"><div class="brand"><div class="logo" aria-hidden="true"><span></span></div><span class="word">KRNL<b>0</b></span></div>`
    + `<span class="badge ${ok ? 'ok' : 'bad'}">${badge}</span><h1>${h1}</h1><p>${p}</p></main></body></html>`;
}

export const HEALTH_SIGNED_IN_PAGE = page('KRNL0 · Google Health connected', 'GOOGLE HEALTH CONNECTED', true,
  'Your watch now sits next to your study.',
  'Go back to KRNL0: it is reading the last two weeks of heart rate, sleep and steps. They are stored on your computer only; when you ask the assistant about them, it reads a summary. You can close this tab.');

export const HEALTH_FAILED_PAGE = page('KRNL0 · Not connected', 'NOT CONNECTED', false,
  "Connecting didn't finish.",
  'Nothing was changed. Go back to KRNL0 and connect again. You can close this tab.');
