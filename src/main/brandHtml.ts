// The mark and wordmark for the pages KRNL0 serves to the browser (sign-in
// results). The mark is the official SVG file, inlined; the pages stay
// self-contained, with the wordmark's font inside them.

import mark from '../renderer/assets/brand/core-four.svg?raw';
import { GEIST_WOFF2_BASE64 } from './brandFont';

export const BRAND_CSS = `
@font-face{font-family:'Geist Brand';font-weight:100 900;src:url(data:font/woff2;base64,${GEIST_WOFF2_BASE64}) format('woff2')}
.brand{display:flex;align-items:center;gap:12px}
.brand svg{width:38px;height:38px;display:block}
.word{font:760 24px/1 'Geist Brand',Geist,system-ui,sans-serif;letter-spacing:-.06em;color:#fff}
`;

export const BRAND_HTML = `<div class="brand">${mark.replace(/ xmlns="[^"]*"/, '').replace('<svg ', '<svg aria-hidden="true" ')}<span class="word">KRNL0</span></div>`;
