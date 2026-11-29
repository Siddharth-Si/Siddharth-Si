// Renders all brand images. Run: node instagram/01-brand/src/render.js
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const FONT_DIR = path.resolve(__dirname, '../../03-design/fonts');
// Inline the fonts as data URIs (file:// fonts are blocked on about:blank pages).
const FONT_CSS_INLINE = fs.readFileSync(path.join(FONT_DIR, 'poppins.css'), 'utf8')
  .replace(/url\(([^)]+\.woff2)\)/g, (m, f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(FONT_DIR, f)).toString('base64')})`);
const OUT = path.resolve(__dirname, '../assets');
const C = { indigo: '#1B1F3B', lime: '#C6F432', white: '#FFFFFF', coral: '#FF6B6B', green: '#22C55E' };

const base = (w, h, body, extra = '') => `<!doctype html><html><head><meta charset="utf-8">
<style>${FONT_CSS_INLINE}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${w}px;height:${h}px;overflow:hidden}
body{font-family:'Poppins',sans-serif;background:${C.indigo};color:${C.white};position:relative}
${extra}</style></head><body>${body}</body></html>`;

// ---------- Profile picture ----------
const profile = base(1080, 1080, `
<div class="ring"></div>
<div class="mark">
  <div class="fsc">FSC</div>
  <div class="bar"><span class="rupee">₹</span><svg viewBox="0 0 100 100" width="120" height="120"><path d="M15 80 L45 50 L60 65 L88 30" stroke="${C.indigo}" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M66 26 L90 26 L90 50" stroke="${C.indigo}" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
</div>`, `
.ring{position:absolute;left:90px;top:90px;width:900px;height:900px;border-radius:50%;border:14px solid rgba(198,244,50,.18)}
.mark{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
.fsc{font-weight:900;font-size:330px;line-height:1;letter-spacing:-12px;color:${C.lime};margin-top:-40px}
.bar{margin-top:10px;background:${C.coral};border-radius:999px;height:150px;padding:0 50px;display:flex;align-items:center;gap:24px}
.rupee{font-weight:800;font-size:120px;color:${C.indigo};line-height:1;margin-top:8px}
`);

// ---------- Highlight icons ----------
const S = (d) => `<svg viewBox="0 0 100 100" width="420" height="420" fill="none" stroke="${C.indigo}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const highlights = [
  { file: '01-start-here', label: 'START HERE', bg: C.lime, icon: S(`<path d="M50 12 C66 24 72 44 66 66 L34 66 C28 44 34 24 50 12Z"/><circle cx="50" cy="38" r="8"/><path d="M34 54 L22 70 L34 70"/><path d="M66 54 L78 70 L66 70"/><path d="M42 76 L42 88 M50 76 L50 92 M58 76 L58 88" stroke="${C.coral}"/>`) },
  { file: '02-salary', label: 'SALARY 101', bg: C.lime, icon: `<div class="glyph">₹</div>` },
  { file: '03-interviews', label: 'INTERVIEWS', bg: C.lime, icon: S(`<path d="M14 22 H66 V58 H36 L22 70 V58 H14Z"/><path d="M48 66 V74 H70 L82 84 V74 H88 V40 H74"/><path d="M28 36 H52 M28 46 H44"/>`) },
  { file: '04-freebies', label: 'FREEBIES', bg: C.lime, icon: S(`<rect x="16" y="40" width="68" height="16" rx="3"/><path d="M22 56 V86 H78 V56"/><path d="M50 40 V86"/><path d="M50 40 C40 22 24 26 30 36 C34 42 50 40 50 40Z"/><path d="M50 40 C60 22 76 26 70 36 C66 42 50 40 50 40Z"/>`) },
  { file: '05-memes', label: 'MEMES', bg: C.lime, icon: S(`<circle cx="50" cy="50" r="36"/><path d="M34 40 Q38 34 42 40 M58 40 Q62 34 66 40"/><path d="M30 54 H70 Q68 74 50 74 Q32 74 30 54Z" fill="${C.coral}" stroke="${C.indigo}"/>`) },
];
const hl = (h) => base(1080, 1920, `
<div class="disc">${h.icon}</div>
<div class="label">${h.label}</div>`, `
.disc{position:absolute;left:140px;top:560px;width:800px;height:800px;border-radius:50%;background:${h.bg};display:flex;align-items:center;justify-content:center}
.glyph{font-weight:800;font-size:520px;line-height:1;color:${C.indigo};margin-top:60px}
.label{position:absolute;left:0;right:0;top:1440px;text-align:center;font-weight:800;font-size:72px;letter-spacing:8px;color:${C.white};opacity:.9}
`);

// ---------- Wide banners ----------
const banner = (w, h, opts) => base(w, h, `
<div class="blob b1"></div><div class="blob b2"></div>
<div class="wrap">
  <div class="logo"><span>FSC</span></div>
  <div class="txt">
    <div class="title">First Salary <em>Club</em></div>
    <div class="sub">${opts.sub}</div>
    <div class="chips">${opts.chips.map(c => `<span>${c}</span>`).join('')}</div>
  </div>
</div>`, `
.blob{position:absolute;border-radius:50%}
.b1{width:${h*1.1}px;height:${h*1.1}px;right:-${h*0.3}px;top:-${h*0.45}px;background:${C.lime};opacity:.12}
.b2{width:${h*0.5}px;height:${h*0.5}px;right:${h*0.35}px;bottom:-${h*0.2}px;background:${C.coral};opacity:.25}
.wrap{position:absolute;inset:0;display:flex;align-items:center;justify-content:${opts.center?'center':'flex-start'};gap:${h*0.08}px;padding:0 ${opts.padX}px}
.logo{width:${h*0.42}px;height:${h*0.42}px;border-radius:50%;background:${C.lime};display:flex;align-items:center;justify-content:center;flex:none}
.logo span{font-weight:900;font-size:${h*0.15}px;color:${C.indigo};letter-spacing:-${h*0.006}px}
.title{font-weight:800;font-size:${h*(opts.titleK||0.15)}px;line-height:1.05}
.title em{font-style:normal;color:${C.lime}}
.sub{font-weight:500;font-size:${h*(opts.subK||0.055)}px;opacity:.85;margin-top:${h*0.02}px}
.chips{display:flex;gap:${h*0.025}px;margin-top:${h*0.05}px;flex-wrap:wrap}
.chips span{font-weight:700;font-size:${h*0.04}px;padding:${h*0.012}px ${h*0.035}px;border-radius:999px;background:rgba(255,255,255,.1);border:2px solid rgba(198,244,50,.6);color:${C.lime}}
`);

(async () => {
  const browser = await chromium.launch();
  const shot = async (html, w, h, file) => {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, file) });
    await page.close();
    console.log('wrote', file);
  };
  await shot(profile, 1080, 1080, 'profile-picture.png');
  for (const h of highlights) await shot(hl(h), 1080, 1920, `highlight-covers/${h.file}.png`);
  // FB cover: mobile crops sides to ~1040px centre; keep content centred.
  await shot(banner(1640, 624, { center: true, padX: 0, titleK: 0.125, subK: 0.048, sub: 'Salary, interviews & office life for Indian freshers', chips: ['CTC vs In-hand', 'Tax regime', 'Resume', 'Memes'] }), 1640, 624, 'fb-cover.png');
  // Telegram: pinned welcome / invite image (16:9; Telegram channels have no cover slot).
  await shot(banner(1280, 720, { center: true, padX: 0, titleK: 0.12, subK: 0.045, sub: 'Daily money + job tips. Free CTC calculator inside.', chips: ['Join the channel', 'Free tools', 'No spam'] }), 1280, 720, 'telegram-channel-banner.png');
  await browser.close();
})();
