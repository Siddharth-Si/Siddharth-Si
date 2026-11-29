#!/usr/bin/env node
/*
 * First Salary Club render engine.
 *   node render.js <post.json|dir> [more...] [--out out/] [--only <id>] [--keep-html] [--crf 20]
 * Carousel -> out/<id>/slide-01.png ... (1080x1350)
 * Reel     -> out/<id>/reel.mp4 (1080x1920, H.264 yuv420p, 30fps, silent AAC) + out/<id>/cover.jpg
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFileSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = __dirname;
const FPS = 30;
const MAX_REEL_S = 59.5;
const DEFAULT_SCENE_S = 3;

/* ---------- args ---------- */
function parseArgs(argv) {
  const o = { inputs: [], out: path.join(ROOT, 'out'), keepHtml: false, crf: 20, only: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') o.out = path.resolve(argv[++i]);
    else if (a === '--keep-html') o.keepHtml = true;
    else if (a === '--crf') o.crf = +argv[++i];
    else if (a === '--only') o.only = argv[++i];
    else if (a === '-h' || a === '--help') o.help = true;
    else o.inputs.push(path.resolve(a));
  }
  return o;
}

function collect(inputs) {
  const files = [];
  for (const p of inputs) {
    if (!fs.existsSync(p)) { console.warn(`! not found: ${p}`); continue; }
    if (fs.statSync(p).isDirectory()) fs.readdirSync(p).filter((f) => f.endsWith('.json')).sort().forEach((f) => files.push(path.join(p, f)));
    else files.push(p);
  }
  return files;
}

/* ---------- ffmpeg ---------- */
function findFfmpeg() {
  const cands = [process.env.FFMPEG_PATH, 'ffmpeg'];
  try { cands.push(require('ffmpeg-static')); } catch (_) {}
  for (const c of cands.filter(Boolean)) {
    try { execFileSync(c, ['-version'], { stdio: 'ignore' }); return c; } catch (_) {}
  }
  try { return execFileSync('python3', ['-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())']).toString().trim(); } catch (_) {}
  return null;
}

/* ---------- normalise (tolerant of schema drift) ---------- */
function normalise(raw, file) {
  const notes = [];
  const post = { ...raw };
  post.id = String(raw.id || path.basename(file, '.json')).replace(/[^\w.-]+/g, '-');
  if (!raw.id) notes.push('missing id -> used filename');
  let items = raw.slides || raw.scenes || raw.frames || raw.pages || [];
  if (!Array.isArray(items)) { items = Object.values(items); notes.push('slides/scenes was an object -> used its values'); }
  let kind = String(raw.kind || raw.type || raw.format || '').toLowerCase();
  if (/reel|video|short/.test(kind)) kind = 'reel';
  else if (/carousel|slides|post|image/.test(kind)) kind = 'carousel';
  else { kind = raw.scenes ? 'reel' : 'carousel'; notes.push(`kind missing/unknown -> inferred "${kind}"`); }
  if (kind === 'reel' && !raw.scenes && items.length) notes.push('reel without "scenes" -> used slides');
  if (kind === 'carousel' && !raw.slides && items.length) notes.push('carousel without "slides" -> used scenes');
  post.kind = kind;
  post.theme = String(raw.theme || 'value').toLowerCase() === 'humor' || String(raw.theme).toLowerCase() === 'humour' ? 'humor' : 'value';
  items = items.filter((x) => x && typeof x === 'object');
  if (kind === 'carousel' && items.length > 20) { notes.push('more than 20 slides -> truncated to 20 (Instagram limit)'); items = items.slice(0, 20); }
  if (kind === 'reel') {
    items = items.map((s) => {
      let d = Number(s.duration_s ?? s.duration ?? s.seconds);
      if (!isFinite(d) || d <= 0) { d = DEFAULT_SCENE_S; notes.push(`scene without duration_s -> ${DEFAULT_SCENE_S}s`); }
      return { ...s, __dur: Math.max(0.8, d) };
    });
    const total = items.reduce((a, s) => a + s.__dur, 0);
    if (total > MAX_REEL_S) {
      const k = MAX_REEL_S / total;
      items.forEach((s) => (s.__dur *= k));
      notes.push(`total ${total.toFixed(1)}s > ${MAX_REEL_S}s -> scenes scaled by ${k.toFixed(2)}`);
    }
  }
  post.items = items;
  return { post, notes: [...new Set(notes)] };
}

/* ---------- html ---------- */
const CSS = fs.readFileSync(path.join(ROOT, 'lib/styles.css'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'lib/runtime.js'), 'utf8');
function html(post) {
  const fontCss = 'file://' + path.join(ROOT, 'fonts/poppins.css');
  const data = JSON.stringify(post).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const pre = [400, 500, 600, 700, 800, 900].map((w) => `<span style="font-weight:${w}">Aa₹1 😀</span>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${fontCss}"><style>${CSS}</style></head>
<body><div class="preload">${pre}</div><script>window.__POST__=${data};</script><script>${JS}</script></body></html>`;
}

async function preparePage(page, post, tmpDir, keepHtml, outDir) {
  const W = 1080, H = post.kind === 'reel' ? 1920 : 1350;
  await page.setViewportSize({ width: W, height: H });
  const file = path.join(keepHtml ? outDir : tmpDir, `${keepHtml ? 'page' : post.id}.html`);
  fs.writeFileSync(file, html(post));
  await page.goto('file://' + file, { waitUntil: 'load' });
  await page.evaluate(async () => {
    await Promise.all([400, 500, 600, 700, 800, 900].map((w) => document.fonts.load(`${w} 40px Poppins`, 'Aa₹')));
    await document.fonts.ready;
  });
  const info = await page.evaluate(() => window.__build());
  const warns = await page.evaluate(() => window.__WARN__);
  return { info, warns, W, H };
}

/* ---------- carousel ---------- */
async function renderCarousel(page, post, outDir, opts) {
  const { info, warns } = await preparePage(page, post, opts.tmp, opts.keepHtml, outDir);
  for (const f of fs.readdirSync(outDir)) if (/^slide-\d+\.png$/.test(f)) fs.unlinkSync(path.join(outDir, f));
  for (let i = 0; i < info.count; i++) {
    await page.evaluate((k) => window.__show(k), i);
    await page.screenshot({ path: path.join(outDir, `slide-${String(i + 1).padStart(2, '0')}.png`), type: 'png' });
  }
  return { warns, summary: `${info.count} slides` };
}

/* ---------- reel ---------- */
async function renderReel(page, post, outDir, opts) {
  const { info, warns, W, H } = await preparePage(page, post, opts.tmp, opts.keepHtml, outDir);
  const total = info.total;
  const frames = Math.max(1, Math.round(total * FPS));
  const dur = frames / FPS;
  const outFile = path.join(outDir, 'reel.mp4');
  const ff = spawn(opts.ffmpeg, [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-map', '0:v:0', '-map', '1:a:0', '-t', dur.toFixed(3),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', String(opts.crf), '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.1',
    '-r', String(FPS), '-g', String(FPS * 2), '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
    '-shortest', '-movflags', '+faststart', outFile,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error('ffmpeg exited ' + c)))));
  ff.stdin.on('error', () => {});
  const cdp = await page.context().newCDPSession(page);
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => window.seek(t), i / FPS);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, clip: { x: 0, y: 0, width: W, height: H, scale: 1 }, optimizeForSpeed: true });
    if (!ff.stdin.write(Buffer.from(data, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await done;
  await page.evaluate((t) => window.seek(t), info.cover);
  await page.screenshot({ path: path.join(outDir, 'cover.jpg'), type: 'jpeg', quality: 92 });
  await cdp.detach();
  return { warns, summary: `${dur.toFixed(1)}s, ${frames} frames, cover @${info.cover.toFixed(2)}s` };
}

/* ---------- main ---------- */
async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.inputs.length) {
    console.log('usage: node render.js <post.json|dir> [more...] [--out out/] [--only <id>] [--keep-html] [--crf 20]');
    process.exit(opts.help ? 0 : 1);
  }
  const files = collect(opts.inputs);
  if (!files.length) { console.error('no post JSON files found'); process.exit(1); }
  opts.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fsc-render-'));
  opts.ffmpeg = findFfmpeg();
  fs.mkdirSync(opts.out, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('  page error:', e.message));
  let failed = 0;
  const report = [];
  for (const file of files) {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(`✗ ${path.basename(file)}: invalid JSON (${e.message})`); failed++; continue; }
    const { post, notes } = normalise(raw, file);
    if (opts.only && post.id !== opts.only) continue;
    if (!post.items.length) { console.error(`✗ ${post.id}: no slides/scenes`); failed++; continue; }
    const outDir = path.join(opts.out, post.id);
    fs.mkdirSync(outDir, { recursive: true });
    const t0 = Date.now();
    try {
      if (post.kind === 'reel' && !opts.ffmpeg) throw new Error('ffmpeg not found (install ffmpeg, or npm i ffmpeg-static, or pip install imageio-ffmpeg)');
      const r = post.kind === 'reel' ? await renderReel(page, post, outDir, opts) : await renderCarousel(page, post, outDir, opts);
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`✓ ${post.id} [${post.kind}/${post.theme}] ${r.summary} -> ${path.relative(process.cwd(), outDir)} (${secs}s)`);
      [...notes, ...r.warns].forEach((n) => console.log(`    note: ${n}`));
      report.push({ id: post.id, kind: post.kind, seconds: +secs, notes: [...notes, ...r.warns] });
    } catch (e) {
      failed++;
      console.error(`✗ ${post.id}: ${e.message}`);
    }
  }
  await browser.close();
  fs.rmSync(opts.tmp, { recursive: true, force: true });
  const repFile = path.join(opts.out, 'render-report.json');
  let prev = [];
  try { prev = JSON.parse(fs.readFileSync(repFile, 'utf8')); } catch (_) {}
  const ids = new Set(report.map((r) => r.id));
  fs.writeFileSync(repFile, JSON.stringify([...prev.filter((r) => !ids.has(r.id)), ...report], null, 2));
  process.exit(failed ? 2 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
