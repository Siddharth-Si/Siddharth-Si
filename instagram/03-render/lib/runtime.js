/* First Salary Club browser runtime.
 * Builds slides/scenes from window.__POST__ (already normalised by render.js),
 * auto-fits text, and for reels exposes window.seek(t) which sets every
 * animated property as a pure function of t (deterministic, no CSS animations).
 */
(function () {
  'use strict';
  const P = window.__POST__;
  const KIND = P.kind;
  const THEME = P.theme === 'humor' ? 'humor' : 'value';
  const WARN = (window.__WARN__ = []);
  const PALETTE = ['#C6F432', '#FF6B6B', '#22C55E', '#7C83FD', '#FFB547', '#38BDF8', '#FFFFFF', '#A0A3BD'];

  /* ---------------- helpers ---------------- */
  const str = (x) => (x == null ? '' : typeof x === 'object' ? String(x.text ?? x.label ?? x.value ?? x.title ?? '') : String(x));
  const arr = (x) => (Array.isArray(x) ? x : x == null || x === '' ? [] : [x]);
  const num = (x) => {
    if (typeof x === 'number') return x;
    const n = parseFloat(String(x ?? '').replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  };
  const pick = (o, ...keys) => { for (const k of keys) if (o[k] != null && o[k] !== '') return o[k]; return undefined; };
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rich = (x) => esc(str(x)).replace(/\*\*?([^*]+?)\*\*?/g, '<span class="hl">$1</span>').replace(/\n/g, '<br>');
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function add(p, ...cs) { for (const c of cs) if (c) p.appendChild(c); return p; }
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const eo = (x) => 1 - Math.pow(1 - clamp(x), 3);
  const eback = (x) => { x = clamp(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const pr = (lt, start, len) => clamp((lt - start) / Math.max(len, 1e-6));
  function rise(e, p, dy = 50) { if (!e) return; e.style.opacity = clamp(p * 1.3); e.style.transform = `translateY(${((1 - eo(p)) * dy).toFixed(2)}px)`; }
  function slideX(e, p, dx) { if (!e) return; e.style.opacity = clamp(p * 1.6); e.style.transform = `translateX(${((1 - eo(p)) * dx).toFixed(2)}px)`; }
  function pop(e, p, from = 0.5) { if (!e) return; e.style.opacity = clamp(p * 2.2); e.style.transform = `scale(${(from + (1 - from) * eback(p)).toFixed(4)})`; }
  const decs = (...xs) => Math.max(0, ...xs.map((x) => { const s = String(x ?? ''); const m = s.match(/\.(\d+)/); return m ? Math.min(2, m[1].length) : 0; }));
  const fmtNum = (v, d = 0) => Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  function withUnit(v, unit, d, prefix, suffix) {
    const n = fmtNum(v, d);
    if (prefix != null || suffix != null) return str(prefix) + n + str(suffix);
    const u = str(unit).trim();
    if (!u) return n;
    const cm = u.match(/^(₹|\$|€|£|rs\.?|inr)\s*(.*)$/i);
    if (cm) return cm[1] + (cm[1].length > 1 ? ' ' : '') + n + (cm[2] ? (/^[A-Za-z]/.test(cm[2]) ? ' ' : '') + cm[2] : '');
    if (/^[A-Za-z]{2,}/.test(u)) return n + ' ' + u;
    return n + u;
  }
  function initials(name) {
    const w = str(name).replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).filter(Boolean);
    return ((w[0] || '?')[0] + (w[1] ? w[1][0] : '')).toUpperCase();
  }
  function wordsRich(text) {
    const out = []; let hl = false;
    str(text).split(/(\*\*?)/).forEach((seg) => {
      if (/^\*\*?$/.test(seg)) { hl = !hl; return; }
      seg.split(/(\n)/).forEach((part) => {
        if (part === '\n') { out.push({ br: true }); return; }
        part.split(/\s+/).filter(Boolean).forEach((w) => out.push({ html: hl ? `<span class="hl">${esc(w)}</span>` : esc(w) }));
      });
    });
    return out;
  }

  /* ---------------- auto-fit ----------------
   * 1) any .fit element that overflows horizontally (long word) is shrunk on its own;
   * 2) the whole .content base font-size is binary-searched down until nothing overflows.
   * Never clips: overflow is only ever solved by shrinking. */
  function fitContent(content) {
    const inner = content.firstElementChild;
    const base = parseFloat(getComputedStyle(content).fontSize);
    const fits = [...content.querySelectorAll('.fit')];
    const hOver = (e) => e.scrollWidth > e.clientWidth + 1;
    fits.forEach((e) => {
      if (!hOver(e)) return;
      const em0 = parseFloat(getComputedStyle(e).fontSize) / parseFloat(getComputedStyle(e.parentNode).fontSize);
      let s = 1;
      for (let i = 0; i < 14 && hOver(e) && s > 0.4; i++) { s *= Math.max(0.8, Math.min(0.97, e.clientWidth / e.scrollWidth)); e.style.fontSize = (em0 * s).toFixed(4) + 'em'; }
    });
    const over = () => inner.offsetHeight > content.clientHeight + 1 || inner.scrollWidth > content.clientWidth + 1 || fits.some(hOver) ||
      [...inner.querySelectorAll('.tx,.bub,.vs-text,.lt,td,th')].some(hOver);
    if (!over()) return 1;
    let lo = 0.3, hi = 1;
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; content.style.fontSize = base * m + 'px'; if (over()) hi = m; else lo = m; }
    content.style.fontSize = base * lo + 'px';
    if (lo < 0.55) WARN.push(`${content.dataset.where}: text shrunk to ${(lo * 100).toFixed(0)}% to fit — consider shortening`);
    return lo;
  }

  /* ---------------- shared builders ---------------- */
  function chatCard(s, mode) {
    const msgs = arr(pick(s, 'messages', 'chat', 'lines')).map((m) => (typeof m === 'string' ? { from: 'them', text: m } : m));
    const themNames = [...new Set(msgs.filter((m) => m.from !== 'me').map((m) => str(m.name)).filter(Boolean))];
    const title = str(pick(s, 'title', 'name', 'heading')) || themNames[0] || 'Chat';
    const card = el('div', 'chat');
    const head = add(el('div', 'chat-h'), el('div', 'back', '‹'), el('div', 'av', esc(initials(title))));
    const who = add(el('div', 'who'), el('div', 'nm fit', rich(title)));
    const st = el('div', 'st', esc(str(pick(s, 'status')) || (themNames.length > 1 ? themNames.join(', ') : 'online')));
    add(who, st); add(head, who); add(card, head);
    const body = el('div', 'chat-b');
    if (s.day || s.date) add(body, el('div', 'daypill', esc(str(s.day || s.date))));
    const slots = msgs.map((m) => {
      const me = m.from === 'me' || m.from === 'you' || m.me === true;
      const slot = el('div', 'slot ' + (me ? 'me' : 'them'));
      const bub = el('div', 'bub');
      let html = '';
      if (!me && themNames.length > 1 && m.name) html += `<span class="sn">${esc(str(m.name))}</span>`;
      html += rich(pick(m, 'text', 'message', 'msg') ?? '');
      if (m.time) html += `<span class="mt">${esc(str(m.time))}</span>`;
      bub.innerHTML = html;
      add(slot, bub);
      let typing = null;
      if (!me && mode === 'reel') { typing = add(el('div', 'typingb'), el('i'), el('i'), el('i')); add(slot, typing); }
      add(body, slot);
      return { me, slot, bub, typing };
    });
    if (!msgs.length) WARN.push('chat: no messages');
    add(card, body);
    return { card, slots, st, baseStatus: st.textContent };
  }

  function barsBlock(s) {
    const labels = arr(s.labels).map(str), values = arr(s.values).map(num);
    const n = Math.max(labels.length, values.length);
    const max = Math.max(1e-9, ...values.map(Math.abs));
    let hi = s.highlight_index ?? s.highlight;
    if (hi == null) hi = values.indexOf(Math.max(...values));
    const d = decs(...arr(s.values));
    const wrap = el('div', 'bars');
    const rows = [];
    for (let i = 0; i < n; i++) {
      const v = values[i] ?? 0, frac = Math.abs(v) / max;
      const row = el('div', 'brow' + (i === +hi ? ' hi' : ''));
      const track = el('div', 'btrack'), fill = el('div', 'bfill'), val = el('div', 'bval');
      const inside = frac > 0.62;
      val.className = 'bval' + (inside ? ' in' : '');
      add(fill, val); add(track, fill);
      add(row, el('div', 'blabel fit', rich(labels[i] ?? '')), track);
      add(wrap, row);
      const text = (x) => withUnit(x, s.unit, d, s.prefix, s.suffix);
      const r = { fill, val, frac, v, inside, text, row };
      r.set = (p) => { fill.style.width = (frac * 100 * p).toFixed(3) + '%'; val.textContent = text(v * p); val.style.opacity = inside ? clamp((p * frac - 0.25) * 6) : clamp(p * 3); };
      r.set(1);
      rows.push(r);
    }
    if (!n) WARN.push('bars: no labels/values');
    return { wrap, rows };
  }

  function pieBlock(s) {
    const labels = arr(s.labels).map(str), values = arr(s.values).map((v) => Math.max(0, num(v)));
    const total = values.reduce((a, b) => a + b, 0) || 1;
    const wrap = el('div', 'pie');
    const donut = el('div', 'donut');
    const R = 40, SW = 17, Cc = 2 * Math.PI * R;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 100 100');
    const track = document.createElementNS(NS, 'circle');
    Object.entries({ cx: 50, cy: 50, r: R, fill: 'none', stroke: 'rgba(255,255,255,.07)', 'stroke-width': SW }).forEach(([k, v]) => track.setAttribute(k, v));
    svg.appendChild(track);
    let cum = 0; const slices = [];
    values.forEach((v, i) => {
      const c = document.createElementNS(NS, 'circle');
      Object.entries({ cx: 50, cy: 50, r: R, fill: 'none', stroke: PALETTE[i % PALETTE.length], 'stroke-width': SW }).forEach(([k, vv]) => c.setAttribute(k, vv));
      svg.appendChild(c);
      const len = (v / total) * Cc;
      slices.push({ c, start: cum, len, frac: v / total });
      cum += len;
    });
    const gap = values.length > 1 ? 0.6 : 0;
    const setSweep = (p) => {
      const sweep = p * Cc;
      slices.forEach((sl) => {
        const shown = clamp(sweep - sl.start, 0, sl.len);
        const L = Math.max(0, shown - gap);
        sl.c.setAttribute('stroke-dasharray', `${L.toFixed(3)} ${Cc.toFixed(3)}`);
        sl.c.setAttribute('stroke-dashoffset', (-sl.start).toFixed(3));
        sl.c.style.opacity = L > 0 ? 1 : 0;
      });
    };
    setSweep(1);
    donut.appendChild(svg);
    const maxI = values.indexOf(Math.max(...values));
    const ctr = add(el('div', 'ctr'), el('b', '', esc(Math.round((values[maxI] / total) * 100) + '%')), el('span', '', rich(labels[maxI] ?? '')));
    add(donut, ctr);
    const legend = el('div', 'legend' + (labels.some((l) => l.length > 16) ? ' one' : ''));
    const lgs = labels.map((l, i) => {
      const lg = add(el('div', 'lg'), (() => { const sw = el('div', 'sw'); sw.style.background = PALETTE[i % PALETTE.length]; return sw; })(),
        el('div', 'lt', `${rich(l)} · <b>${Math.round(((values[i] || 0) / total) * 100)}%</b>`));
      add(legend, lg); return lg;
    });
    add(wrap, donut, legend);
    return { wrap, setSweep, slices, lgs, ctr, Cc };
  }

  function vsSide(x, fallbackLabel) {
    if (x == null) return { label: fallbackLabel, text: '' };
    if (typeof x === 'string') return { label: fallbackLabel, text: x };
    return { label: str(pick(x, 'label', 'title', 'heading')) || fallbackLabel, text: str(pick(x, 'text', 'body', 'value')) };
  }
  function vsBlock(s) {
    const L = vsSide(s.left, str(s.left_label) || str(arr(s.labels)[0]) || '');
    const R = vsSide(s.right, str(s.right_label) || str(arr(s.labels)[1]) || '');
    const wrap = el('div', 'vs-wrap');
    const card = (side, cls) => { const c = el('div', 'vs-card ' + cls); if (side.label) add(c, el('div', 'vs-label', rich(side.label))); add(c, el('div', 'vs-text', rich(side.text))); return c; };
    const lc = card(L, 'l'), badge = el('div', 'vs-badge', 'VS'), rc = card(R, 'r');
    add(wrap, lc, badge, rc);
    return { wrap, lc, rc, badge };
  }

  function tableBlock(s) {
    let rows = arr(s.rows).map((r) => (Array.isArray(r) ? r : typeof r === 'object' ? Object.values(r) : [r]));
    let header = s.header || s.headers || s.columns;
    if (!header && rows.length > 1) header = rows.shift();
    const t = el('table', 'tbl');
    if (header) { const tr = el('tr'); arr(header).forEach((h) => add(tr, el('th', '', rich(h)))); add(t, add(el('thead'), tr)); }
    const tb = el('tbody');
    rows.forEach((r) => { const tr = el('tr'); r.forEach((c) => add(tr, el('td', '', rich(c)))); add(tb, tr); });
    add(t, tb);
    return t;
  }

  /* ---------------- carousel layouts ----------------
   * Each: (slide, inner, frame, content) => void. Append into `inner`. */
  const CL = {
    cover(s, x, f) {
      f.classList.add('cover');
      add(f.querySelector('.bg'), el('div', 'cover-deco', THEME === 'humor' ? '?!' : '₹'));
      if (s.kicker || s.eyebrow) add(x, el('div', 'kicker', rich(s.kicker || s.eyebrow)));
      else add(x, el('div', 'bar-accent'));
      add(x, el('div', 'h1 fit', rich(pick(s, 'heading', 'title', 'text') ?? '')));
      const sub = pick(s, 'sub', 'subheading', 'body');
      if (sub) add(x, el('div', 'sub', rich(sub)));
    },
    list(s, x) {
      add(x, el('div', 'h2 fit', rich(pick(s, 'heading', 'title') ?? '')));
      const ul = el('ul', 'list');
      const items = arr(pick(s, 'bullets', 'items', 'points'));
      items.forEach((b, i) => add(ul, add(el('li'), el('div', 'mk', s.numbered === false ? '✓' : String(i + 1)), el('div', 'tx', rich(b)))));
      add(x, ul);
    },
    tip(s, x, f) {
      f.classList.add('tip');
      const n = pick(s, 'number', 'n');
      const numeric = n != null && /^\d{1,3}$/.test(String(n).trim());
      add(x, el('div', numeric ? 'tipnum' : 'tipnum emo emoji', esc(numeric ? String(n).trim().padStart(2, '0') : str(n) || '💡')));
      const tl = s.label != null ? str(s.label) : THEME === 'humor' ? '' : 'Tip';
      if (tl) add(x, el('div', 'tiplabel', esc(tl)));
      add(x, el('div', 'h2 fit', rich(pick(s, 'heading', 'title') ?? '')));
      add(x, el('div', 'body', rich(pick(s, 'body', 'text', 'sub') ?? '')));
    },
    vs(s, x) {
      if (pick(s, 'heading', 'title')) add(x, el('div', 'h2 fit', rich(pick(s, 'heading', 'title'))));
      add(x, vsBlock(s).wrap);
    },
    bars(s, x) {
      add(x, el('div', 'h2 fit', rich(pick(s, 'heading', 'title') ?? '')));
      add(x, barsBlock(s).wrap);
      if (s.note) add(x, el('div', 'note', rich(s.note)));
    },
    pie(s, x) {
      add(x, el('div', 'h2 fit center', rich(pick(s, 'heading', 'title') ?? '')));
      add(x, pieBlock(s).wrap);
      if (s.note) add(x, el('div', 'note center', rich(s.note)));
    },
    table(s, x) {
      add(x, el('div', 'h2 fit', rich(pick(s, 'heading', 'title') ?? '')));
      add(x, tableBlock(s));
      if (s.note) add(x, el('div', 'note', rich(s.note)));
    },
    chat(s, x) {
      if (s.heading) add(x, el('div', 'h2 fit', rich(s.heading)));
      add(x, chatCard(s, 'carousel').card);
      if (s.caption || s.note) add(x, el('div', 'sub center', rich(s.caption || s.note)));
    },
    meme(s, x, f, content) {
      content.classList.add('full');
      const m = el('div', 'meme');
      add(m, el('div', 'memet', rich(pick(s, 'top', 'heading', 'text') ?? '')));
      add(m, add(el('div', 'meme-box'), el('div', 'meme-emoji emoji fit', esc(str(s.emoji) || '😭'))));
      add(m, el('div', 'memet', rich(pick(s, 'bottom', 'sub') ?? '')));
      add(x, m);
    },
    cta(s, x, f) {
      f.classList.add('cta');
      add(x, el('div', 'bar-accent'));
      add(x, el('div', 'h1 fit', rich(pick(s, 'heading', 'title', 'text') ?? 'Follow for more')));
      const body = pick(s, 'body', 'sub');
      if (body) add(x, el('div', 'sub', rich(body)));
      if (s.keyword) add(x, el('div', 'kw', `Comment <span class="k">${esc(str(s.keyword).toUpperCase())}</span> 👇`));
      add(x, add(el('div', 'actions'), el('div', 'act', '🔖 Save'), el('div', 'act', '📤 Send to a friend'), el('div', 'act', '➕ Follow @firstsalary.club')));
    },
  };

  /* ---------------- reel layouts ----------------
   * Each: (scene, inner, content) => { settle?: seconds, anim(lt, dur) } */
  const RL = {
    hook(s, x) {
      const words = wordsRich(pick(s, 'text', 'heading', 'title') ?? '');
      const h = el('div', 'hook fit');
      const spans = [];
      words.forEach((w, i) => {
        if (w.br) { h.appendChild(el('br')); return; }
        const sp = el('span', 'w', w.html); spans.push(sp); h.appendChild(sp);
        if (i < words.length - 1) h.appendChild(document.createTextNode(' '));
      });
      add(x, h);
      let sub = null; if (s.sub) add(x, (sub = el('div', 'rsub', rich(s.sub))));
      const st = 0.07;
      return {
        settle: spans.length * st + 0.35,
        anim(lt) { spans.forEach((sp, i) => pop(sp, pr(lt, i * st, 0.32), 0.4)); rise(sub, pr(lt, spans.length * st + 0.1, 0.4)); },
      };
    },
    text(s, x) {
      const t = el('div', 'rtext fit', rich(pick(s, 'text', 'heading', 'title') ?? '')); add(x, t);
      let sub = null; if (s.sub) add(x, (sub = el('div', 'rsub', rich(s.sub))));
      return { settle: 0.8, anim(lt) { rise(t, pr(lt, 0, 0.5)); rise(sub, pr(lt, 0.3, 0.5)); } };
    },
    counter(s, x) {
      const from = num(s.from ?? 0), to = num(s.to ?? s.value ?? 0);
      const d = decs(s.from, s.to);
      const label = el('div', 'ctr-label', rich(pick(s, 'label', 'heading', 'title') ?? ''));
      const n = el('div', 'ctr-num fit');
      const fmt = (v) => str(s.prefix) + fmtNum(v, d) + str(s.suffix);
      n.textContent = fmt(to);
      add(x, label, n);
      const meta = el('div', 'ctr-meta');
      let sub = null, tag = null, note = null;
      if (s.sub) add(meta, (sub = el('div', 'rsub', rich(s.sub))));
      if (s.tag || s.illustrative) add(meta, add(el('div', '', ''), (tag = el('div', 'tag', esc(str(s.tag) || 'illustrative')))));
      if (s.note) add(meta, (note = el('div', 'note', rich(s.note))));
      if (tag) tag.parentNode.style.marginTop = '.9em';
      add(x, meta);
      return {
        settle: 2.2,
        anim(lt, dur) {
          const cd = clamp(dur * 0.45, 0.8, 2.2);
          rise(label, pr(lt, 0, 0.45));
          const p = eo(pr(lt, 0.35, cd));
          n.textContent = fmt(from + (to - from) * p);
          n.style.opacity = clamp(pr(lt, 0.25, 0.25));
          const done = lt - 0.35 - cd;
          n.style.transform = done > 0 && done < 0.35 ? `scale(${1 + 0.06 * Math.sin((done / 0.35) * Math.PI)})` : 'scale(1)';
          rise(sub, pr(lt, 0.35 + cd * 0.6, 0.45)); rise(tag && tag.parentNode, pr(lt, 0.35 + cd * 0.8, 0.45)); rise(note, pr(lt, 0.35 + cd, 0.45));
        },
      };
    },
    lines(s, x) {
      const head = pick(s, 'heading', 'title');
      let h = null; if (head) add(x, (h = el('div', 'h2 fit', rich(head))));
      const items = arr(pick(s, 'items', 'bullets', 'lines', 'points'));
      const wrap = el('div', 'lines');
      const els = items.map((it) => { const l = add(el('div', 'line'), el('div', 'tx', rich(it))); add(wrap, l); return l; });
      add(x, wrap);
      let note = null; if (s.note) add(x, (note = el('div', 'note', rich(s.note))));
      return {
        settle: 99,
        anim(lt, dur) {
          rise(h, pr(lt, 0, 0.45));
          const n = Math.max(1, els.length), start = head ? 0.45 : 0.15;
          const gap = clamp((dur * 0.72 - start) / n, 0.25, 1.1);
          els.forEach((e, i) => slideX(e, pr(lt, start + i * gap, 0.45), -80));
          rise(note, pr(lt, start + n * gap, 0.45));
        },
      };
    },
    bars(s, x) {
      let h = null; if (pick(s, 'heading', 'title')) add(x, (h = el('div', 'h2 fit', rich(pick(s, 'heading', 'title')))));
      const b = barsBlock(s); add(x, b.wrap);
      let note = null; if (s.note) add(x, (note = el('div', 'note', rich(s.note))));
      return {
        settle: 99,
        anim(lt, dur) {
          rise(h, pr(lt, 0, 0.45));
          const n = b.rows.length, st = clamp((dur * 0.45) / Math.max(n, 1), 0.1, 0.3);
          b.rows.forEach((r, i) => { const p = pr(lt, 0.4 + i * st, 1.0); r.row.style.opacity = clamp(p * 4); r.set(eo(p)); });
          rise(note, pr(lt, 0.6 + n * st, 0.5));
        },
      };
    },
    pie(s, x) {
      let h = null; if (pick(s, 'heading', 'title')) add(x, (h = el('div', 'h2 fit center', rich(pick(s, 'heading', 'title')))));
      const p = pieBlock(s); add(x, p.wrap);
      let note = null; if (s.note) add(x, (note = el('div', 'note center', rich(s.note))));
      return {
        settle: 99,
        anim(lt, dur) {
          rise(h, pr(lt, 0, 0.45));
          const sd = clamp(dur * 0.45, 0.9, 2.0);
          const g = eo(pr(lt, 0.35, sd));
          p.setSweep(g);
          p.lgs.forEach((lg, i) => rise(lg, clamp((g * p.Cc - p.slices[i].start) / Math.max(p.slices[i].len, 1) * 1.5), 25));
          pop(p.ctr, pr(lt, 0.35 + sd * 0.85, 0.4), 0.6);
          rise(note, pr(lt, 0.4 + sd, 0.5));
        },
      };
    },
    vs(s, x) {
      let h = null; if (pick(s, 'heading', 'title')) add(x, (h = el('div', 'h2 fit center', rich(pick(s, 'heading', 'title')))));
      const v = vsBlock(s); add(x, v.wrap);
      return {
        settle: 99,
        anim(lt, dur) {
          rise(h, pr(lt, 0, 0.4));
          const t2 = clamp(dur * 0.38, 0.9, 2.2);
          slideX(v.lc, pr(lt, 0.1, 0.55), -1100);
          pop(v.badge, pr(lt, t2 - 0.25, 0.35), 0.2);
          slideX(v.rc, pr(lt, t2, 0.55), 1100);
        },
      };
    },
    chat(s, x, content) {
      content.classList.add('top');
      if (s.heading) add(x, el('div', 'h2 fit', rich(s.heading)));
      const c = chatCard(s, 'reel'); add(x, c.card);
      const cardEl = c.card;
      return {
        settle: 99,
        anim(lt, dur) {
          rise(cardEl, pr(lt, 0, 0.4), 60);
          // schedule: them => typing 0.8s then bubble; me => 0.45s then bubble; 0.55s read gap.
          let t = 0.55; const sched = [];
          c.slots.forEach((sl) => { const ty = sl.me ? 0 : 0.8; sched.push({ typeAt: t, at: t + ty + (sl.me ? 0.35 : 0) }); t += ty + (sl.me ? 0.35 : 0) + 0.75; });
          const scale = t > dur * 0.92 ? (dur * 0.92) / t : 1;
          let typing = false;
          c.slots.forEach((sl, i) => {
            const typeAt = sched[i].typeAt * scale, at = sched[i].at * scale;
            const shown = lt >= at;
            const p = pr(lt, at, 0.28);
            sl.bub.style.opacity = shown ? clamp(p * 3) : 0;
            sl.bub.style.transform = `scale(${shown ? (0.6 + 0.4 * eback(p)).toFixed(4) : 0.6})`;
            sl.bub.style.transformOrigin = sl.me ? '100% 100%' : '0% 100%';
            if (sl.typing) {
              const on = lt >= typeAt && lt < at;
              sl.typing.style.opacity = on ? 1 : 0;
              if (on) { typing = true; [...sl.typing.children].forEach((d, k) => { const ph = Math.sin((lt * 9) - k * 0.9); d.style.transform = `translateY(${(-Math.max(0, ph) * 0.22).toFixed(3)}em)`; d.style.opacity = 0.5 + 0.5 * Math.max(0, ph); }); }
            }
          });
          c.st.textContent = typing ? 'typing…' : c.baseStatus;
          c.st.classList.toggle('typing', typing);
        },
      };
    },
    pov(s, x) {
      const lab = el('div', 'pov-l', esc(str(s.label) || 'POV:'));
      const wrapL = add(el('div', 'center'), lab);
      const t = el('div', 'pov-t fit', rich(pick(s, 'text', 'heading') ?? ''));
      const e = el('div', 'pov-e emoji', esc(str(s.emoji) || '😶'));
      add(x, wrapL, t, e);
      return {
        settle: 1.0,
        anim(lt) {
          pop(wrapL, pr(lt, 0, 0.3), 0.3); rise(t, pr(lt, 0.15, 0.5));
          const p = pr(lt, 0.45, 0.45);
          e.style.opacity = clamp(p * 2.5);
          e.style.transform = `scale(${(0.3 + 0.7 * eback(p)).toFixed(4)}) rotate(${(p >= 1 ? Math.sin((lt - 0.9) * 3.2) * 8 : 0).toFixed(2)}deg)`;
        },
      };
    },
    cta(s, x, content, frame) {
      const t = el('div', 'rtext fit', rich(pick(s, 'text', 'heading', 'title') ?? 'Follow for more'));
      add(x, t);
      let sub = null; if (s.sub || s.body) add(x, (sub = el('div', 'rsub', rich(s.sub || s.body))));
      let kw = null;
      const kwWrap = el('div', 'center');
      if (s.keyword) { kw = el('div', 'kw', `Comment <span class="k">${esc(str(s.keyword).toUpperCase())}</span> 👇`); add(kwWrap, kw); add(x, kwWrap); }
      const fol = el('div', 'follow center', 'Follow <b>@firstsalary.club</b> for more');
      add(x, fol);
      return {
        settle: 1.2,
        anim(lt) {
          rise(t, pr(lt, 0, 0.5)); rise(sub, pr(lt, 0.25, 0.5));
          if (kw) { const p = pr(lt, 0.45, 0.4); kw.style.opacity = clamp(p * 2.5); const pulse = p >= 1 ? 1 + 0.035 * Math.sin((lt - 0.85) * 5) : 0.5 + 0.5 * eback(p); kw.style.transform = `scale(${pulse.toFixed(4)})`; }
          rise(fol, pr(lt, 0.8, 0.5));
        },
      };
    },
  };

  /* layout aliases + guessing, so slightly different schemas still render */
  const ALIAS = {
    title: 'cover', intro: 'cover', hero: 'cover', bullets: 'list', checklist: 'list', steps: 'list', compare: 'vs', comparison: 'vs', versus: 'vs',
    chart: 'bars', bar: 'bars', barchart: 'bars', donut: 'pie', piechart: 'pie', outro: 'cta', end: 'cta', closing: 'cta', quote: 'text', statement: 'text',
    stat: 'counter', number: 'counter', count: 'counter', items: 'lines', conversation: 'chat', messages: 'chat', joke: 'pov', grid: 'table',
  };
  function layoutOf(s, kind) {
    let l = str(pick(s, 'layout', 'type', 'kind', 'template')).toLowerCase().trim();
    if (ALIAS[l]) l = ALIAS[l];
    if (kind === 'reel' && l === 'list') l = 'lines';
    if (kind === 'carousel' && l === 'lines') l = 'list';
    if (kind === 'carousel' && l === 'hook') l = 'cover';
    if (l) return l;
    if (s.messages) return 'chat';
    if (s.bullets) return kind === 'reel' ? 'lines' : 'list';
    if (s.items) return kind === 'reel' ? 'lines' : 'list';
    if (s.rows) return 'table';
    if (s.labels && s.values) return 'bars';
    if (s.left && s.right) return 'vs';
    if (s.keyword) return 'cta';
    if (s.from != null && s.to != null) return 'counter';
    if (s.top || s.bottom) return 'meme';
    if (s.number != null) return 'tip';
    return kind === 'reel' ? 'text' : 'cover';
  }

  function makeBg(frame) {
    const bg = el('div', 'bg');
    add(bg, el('div', 'grid'), el('div', 'glow g1'), el('div', 'glow g2'));
    frame.appendChild(bg);
    return bg;
  }

  /* static rendering of a reel layout inside a carousel (or vice-versa) */
  function staticFromReel(name, s, x, content, frame) { const r = RL[name](s, x, content, frame); r.anim(60, 60); }

  /* ---------------- carousel ---------------- */
  function buildCarousel() {
    const slides = P.items; const N = slides.length;
    const frames = slides.map((s, i) => {
      const name = layoutOf(s, 'carousel');
      const f = el('div', `frame carousel theme-${THEME} layout-${name}`);
      makeBg(f);
      add(f, add(el('div', 'topbar'),
        add(el('div', 'brand'), el('div', 'logo', '₹1'), el('div', '', '@firstsalary.club')),
        N > 1 ? el('div', 'slidecount', `${i + 1}/${N}`) : null));
      const content = el('main', 'content'); content.dataset.where = `slide ${i + 1} (${name})`;
      const inner = el('div', 'inner'); content.appendChild(inner); f.appendChild(content);
      if (CL[name]) CL[name](s, inner, f, content);
      else if (RL[name]) staticFromReel(name, s, inner, content, f);
      else { WARN.push(`slide ${i + 1}: unknown layout "${name}", rendered as cover`); CL.cover(s, inner, f); }
      const foot = el('div', 'foot');
      const src = pick(s, 'source', 'sources');
      if (src) add(foot, el('div', 'source', 'Source: ' + rich(arr(src).map(str).join('; ').replace(/^\s*sources?\s*:\s*/i, ''))));
      if (i === 0 && N > 1) add(foot, el('div', 'swipe', 'swipe →'));
      f.appendChild(foot);
      document.body.appendChild(f);
      return { f, content };
    });
    frames.forEach(({ content }) => fitContent(content));
    window.__show = (i) => frames.forEach(({ f }, k) => (f.style.display = k === i ? 'block' : 'none'));
    window.__show(0);
    return { count: N };
  }

  /* ---------------- reel ---------------- */
  function buildReel() {
    const frame = el('div', `frame reel theme-${THEME}`);
    const bg = makeBg(frame);
    document.body.appendChild(frame);
    let t0 = 0;
    const scenes = P.items.map((s, i) => {
      const name = layoutOf(s, 'reel');
      const sc = el('div', 'scene layout-' + name);
      const content = el('div', 'content'); content.dataset.where = `scene ${i + 1} (${name})`;
      const inner = el('div', 'inner'); content.appendChild(inner); sc.appendChild(content);
      frame.appendChild(sc);
      let r;
      if (RL[name]) r = RL[name](s, inner, content, frame);
      else if (CL[name]) {
        CL[name](s, inner, sc, content);
        content.style.justifyContent = 'center';
        r = { settle: 0.8, anim(lt) { [...inner.children].forEach((c, k) => rise(c, pr(lt, k * 0.15, 0.5))); } };
      } else { WARN.push(`scene ${i + 1}: unknown layout "${name}", rendered as text`); r = RL.text(s, inner, content, frame); }
      const src = pick(s, 'source', 'sources');
      if (src && !inner.querySelector('.note')) {
        const se = el('div', 'note src', 'Source: ' + rich(arr(src).map(str).join('; ').replace(/^\s*sources?\s*:\s*/i, '')));
        inner.appendChild(se);
        const a0 = r.anim;
        r = { ...r, anim(lt, d) { a0(lt, d); rise(se, pr(lt, Math.min(1.2, d * 0.4), 0.5), 20); } };
      }
      const dur = s.__dur;
      const o = { sc, content, r, start: t0, dur, name };
      t0 += dur;
      return o;
    });
    const wm = el('div', 'wm', '<b>@</b>firstsalary.club'); frame.appendChild(wm);
    scenes.forEach((o) => fitContent(o.content));
    const total = t0;
    const g1 = bg.querySelector('.g1'), g2 = bg.querySelector('.g2');
    const FADE = 0.22;
    window.seek = function (t) {
      g1.style.transform = `translate(${(Math.sin(t * 0.5) * 90).toFixed(1)}px, ${(Math.cos(t * 0.4) * 70).toFixed(1)}px)`;
      g2.style.transform = `translate(${(Math.cos(t * 0.35) * 110).toFixed(1)}px, ${(Math.sin(t * 0.45) * 80).toFixed(1)}px)`;
      scenes.forEach((o, i) => {
        const lt = t - o.start;
        const last = i === scenes.length - 1;
        const vis = lt >= 0 && (lt < o.dur || last);
        o.sc.style.display = vis ? 'block' : 'none';
        if (!vis) return;
        const fin = i === 0 ? 1 : clamp(lt / FADE);
        const fout = last ? 1 : clamp((o.dur - lt) / FADE);
        o.sc.style.opacity = Math.min(fin, fout);
        o.r.anim(lt, o.dur);
      });
    };
    const s0 = scenes[0];
    const cover = P.cover_t != null ? +P.cover_t : s0 ? s0.start + Math.min(s0.dur - 0.1, Math.max(0.8, Math.min(s0.r.settle ?? 1.5, 2.5))) : 0;
    window.seek(0);
    return { total, cover: Math.max(0, Math.min(cover, total - 0.05)) };
  }

  window.__build = () => (KIND === 'reel' ? buildReel() : buildCarousel());
})();
