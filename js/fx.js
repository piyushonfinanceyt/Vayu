/* Motion level, the theme change reveal, and the movement that keeps a redraw readable.
   - Motion level (Settings → Appearance, saved on this device): 'full' | 'calm' | 'still'. Calm keeps transitions and
     stops the colour themes' ambient loops; Still stops everything, like the device's "reduce motion".
     Applied as data-motion on <html> (absent for full); index.html applies it before first paint. A change is
     announced as the window event 'vayu:motion' (motion.js re-checks the press effect).
   - themeSwap(apply, origin): changes the theme (apply() does the change) with the new look spreading from the
     tapped control as a growing circle (View Transitions). Instant with Still or "reduce motion", without the API,
     and while a page change is sliding in.
   - Sliding selection: when a segmented control or a row of tabs picks another option, the selected pill slides
     across to it, whether the page redraws (router.js) or the control changes in place (a modal).
   - Lists that glide: after a redraw that filtered, sorted, ticked or moved something, items that stayed glide from
     their old place to the new one, new ones fade in and removed ones simply go (router.js calls snapshot / settle).
     Never on page entry, never while you type.
   - Marks that settle: chart bars, the small bar charts and bullet marks ease from the old value to the new one when
     a value changes on the page (live.js does the same for numbers, meters and rings). entrance(root) times the
     heatmap's cells along the dates and the timetable's blocks on page entry.
   All of it stays still with "reduce motion" or Still. */
import { pref, setPref } from './prefs.js';
import { reducedMotion } from './util.js';
import { DUR, EASE, EASE_IO } from './motion.js';

const root = document.documentElement;
const canAnimate = () => !reducedMotion() && !!Element.prototype.animate && !document.hidden;
const now = () => performance.now();

// ---------- motion level ----------
export const MOTION_LEVELS = [['full', 'Full'], ['calm', 'Calm'], ['still', 'Still']];
export const motionPref = () => { const v = pref('motion', 'full'); return v === 'calm' || v === 'still' ? v : 'full'; };
export function applyMotion() {
  const v = motionPref();
  if (v === 'full') root.removeAttribute('data-motion'); else root.setAttribute('data-motion', v);
}
export function setMotion(v) {
  setPref('motion', v === 'calm' || v === 'still' ? v : 'full');
  applyMotion();
  try { window.dispatchEvent(new CustomEvent('vayu:motion', { detail: motionPref() })); } catch (e) { /* old browsers */ }
}

// ---------- theme change reveal ----------
// origin: the element tapped (a swatch, the dock's theme button) or a {x, y} point; optional (the middle of the screen)
let swap = null;
function originXY(o) {
  if (o && typeof o.getBoundingClientRect === 'function' && o.isConnected) {
    const r = o.getBoundingClientRect();
    if (r.width || r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  if (o && isFinite(o.x) && isFinite(o.y) && typeof o.getBoundingClientRect !== 'function') return { x: +o.x, y: +o.y };
  return { x: innerWidth / 2, y: innerHeight / 2 };
}
export function themeSwap(apply, origin) {
  const run = () => { try { apply(); } catch (e) { console.error(e); } };
  if (!document.startViewTransition || !canAnimate() || root.classList.contains('vt-nav')) { run(); return; }
  const { x, y } = originXY(origin);
  const R = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))) + 2;
  // the whole page becomes one picture for the reveal (no page or morph names), and nothing eases its colours
  // underneath it (the circle shows the new theme as it is, not half-way)
  root.classList.add('vt-theme');
  let tr;
  try { tr = document.startViewTransition(run); } catch (e) { root.classList.remove('vt-theme'); run(); return; }
  swap = tr;   // a new swap skips a running one (the browser does that) and starts from what's on screen
  const done = () => { if (swap !== tr) return; swap = null; root.classList.remove('vt-theme'); };
  tr.finished.then(done, done);
  tr.ready.then(() => {
    const at = x.toFixed(1) + 'px ' + y.toFixed(1) + 'px';
    root.animate({ clipPath: ['circle(0px at ' + at + ')', 'circle(' + R + 'px at ' + at + ')'] },
      { duration: 550, easing: EASE_IO, pseudoElement: '::view-transition-new(root)' });
  }).catch(() => { /* skipped: the theme is already applied */ });
}

// ---------- typing: a redraw while you type moves nothing ----------
let typedAt = -1e9;
const TYPED = /^(checkbox|radio|date|month|week|time|color|file|button|submit)$/;
document.addEventListener('input', (e) => {
  const t = e.target;
  if (!t || !t.tagName) return;
  if (t.tagName === 'TEXTAREA' || t.isContentEditable || (t.tagName === 'INPUT' && !TYPED.test(t.type))) typedAt = now();
}, true);
export const typing = () => now() - typedAt < 600;

// ---------- sliding selection: segmented controls and tabs ----------
const ON = '[aria-pressed="true"], [aria-selected="true"]';
const SEG_MS = 320;
const glides = new Map();   // key → { from, to, t0 }: a slide under way, picked up again if the page redraws mid-way
let pend = null;            // the control just tapped, as it was before the tap
const options = (seg) => Array.prototype.filter.call(seg.children, (c) => c.tagName === 'BUTTON' || c.tagName === 'A');
function segBase(seg) {
  const l = options(seg);
  return (seg.getAttribute('aria-label') || seg.getAttribute('aria-labelledby') || '') + '|' + l.map((b) => b.getAttribute('data-v') || b.id || '').join(',') + '|' + l.length;
}
function segKeys(box) {   // seg → key, the same on both sides of a redraw
  const seen = {}, out = new Map();
  box.querySelectorAll('.seg').forEach((s) => { const b = segBase(s); seen[b] = (seen[b] || 0) + 1; out.set(s, b + '#' + seen[b]); });
  return out;
}
function segState(seg) {
  const l = options(seg), i = l.findIndex((b) => b.matches(ON));
  if (i < 0) return null;
  const b = l[i];
  if (b.offsetParent !== seg || !b.offsetWidth) return null;
  const cs = getComputedStyle(b), st = { i, x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight, bg: cs.backgroundColor, fg: cs.color };
  // a pill still on its way here (a quick second tap): the next slide starts from where it is on screen, in its
  // colour of the moment, so it turns round instead of jumping to the end first
  const gl = b.classList.contains('seg-to') && seg.querySelector('.seg-glide');
  if (gl) {
    const gr = gl.getBoundingClientRect(), sr = seg.getBoundingClientRect();
    if (gr.width && gr.height) Object.assign(st, { x: gr.left - sr.left - seg.clientLeft + seg.scrollLeft, y: gr.top - sr.top - seg.clientTop + seg.scrollTop, w: gr.width, h: gr.height, bg: getComputedStyle(gl).backgroundColor });
  }
  return st;
}
// the pill: one span under the options, sliding from where the old one was to the new one
function slide(seg, from, at) {
  const to = segState(seg);
  if (!to || !from || to.i === from.i || !from.w) return null;
  const l = options(seg), b = l[to.i], old = l[from.i], cs = getComputedStyle(b);
  seg.querySelectorAll('.seg-glide').forEach((x) => x.remove());
  const g = document.createElement('span');
  g.className = 'seg-glide'; g.setAttribute('aria-hidden', 'true');
  const r = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, to.h / 2, to.w / 2), sx = from.w / to.w, sy = from.h / to.h;
  const img = cs.backgroundImage && cs.backgroundImage !== 'none';
  Object.assign(g.style, { left: to.x + 'px', top: to.y + 'px', width: to.w + 'px', height: to.h + 'px', borderRadius: r + 'px', backgroundColor: cs.backgroundColor, boxShadow: cs.boxShadow, border: cs.border });
  if (img) g.style.backgroundImage = cs.backgroundImage;
  seg.appendChild(g);
  l.forEach((o) => { if (o !== b) o.classList.remove('seg-to'); });
  b.classList.add('seg-to');
  const opt = { duration: SEG_MS, easing: EASE };
  const k0 = { transform: 'translate(' + (from.x - to.x).toFixed(1) + 'px, ' + (from.y - to.y).toFixed(1) + 'px) scale(' + sx.toFixed(4) + ', ' + sy.toFixed(4) + ')', borderRadius: (r / sx).toFixed(2) + 'px / ' + (r / sy).toFixed(2) + 'px' };
  const k1 = { transform: 'none', borderRadius: r + 'px' };
  if (!img && from.bg !== cs.backgroundColor) { k0.backgroundColor = from.bg; k1.backgroundColor = cs.backgroundColor; }
  const a = g.animate([k0, k1], opt);
  // the labels' colours cross over with it
  const anims = [a];
  if (old && old !== b) {
    const off = getComputedStyle(old).color;
    if (off !== to.fg) { anims.push(b.animate([{ color: off }, { color: to.fg }], opt), old.animate([{ color: from.fg }, { color: off }], opt)); }
  }
  anims.forEach((x) => { x.currentTime = at; });
  // the newest slide owns the control: an older one finishing late leaves the option it was heading for alone
  seg.__glide = g;
  let ended = false;
  const end = () => { if (ended) return; ended = true; g.remove(); if (seg.__glide === g) { seg.__glide = null; b.classList.remove('seg-to'); } };
  a.onfinish = end; a.oncancel = end;
  return to.i;
}
function startSlide(key, seg, from) {
  const x = { from, to: -1, t0: now() };
  glides.set(key, x);
  x.to = slide(seg, from, 0);
  if (x.to == null) glides.delete(key);
}
// a tap on an option: remember the control as it was, then (for a control that changes in place, or redraws only
// itself, like the timer's) slide once it has changed; a page redraw is handled by snapshot / settle below
document.addEventListener('click', (e) => {
  const t = e.target && e.target.closest ? e.target.closest('button, a') : null, seg = t && t.parentElement;
  if (!seg || !seg.classList || !seg.classList.contains('seg') || t.matches(ON) || !canAnimate()) return;
  const box = seg.closest('#main, .modal, .sheet, .pop, .palette') || document.body, key = segKeys(box).get(seg), st = segState(seg);
  if (!key || !st) return;
  const p = pend = { key, box, st, t: now() };
  const check = () => {
    if (pend !== p || !p.box.isConnected) return;
    const g = glides.get(p.key);
    if (g && g.t0 >= p.t) { pend = null; return; }   // a page redraw got there first
    let s = null;
    segKeys(p.box).forEach((k, el) => { if (k === p.key) s = el; });
    const cur = s && segState(s);
    if (!cur || cur.i === p.st.i) return;
    pend = null;
    startSlide(p.key, s, p.st);
  };
  setTimeout(check, 0);
  setTimeout(check, 60);
}, true);

// ---------- lists that glide ----------
const ITEM = 'li, article, tr, .kcard, .ch[id], .tile, .paper, .card[id], [data-flip]';
const FLIP_MS = 380, FLIP_MAX = 120;
function itemKey(el) {
  const d = el.dataset;
  let k = d.flip || el.id || d.id || d.ch || el.getAttribute('href') || '';
  if (!k) { const c = el.querySelector('[data-id]'); if (c) k = 'i:' + c.getAttribute('data-id'); }
  if (!k) { const a = el.querySelector('a[href^="#/"]'); if (a) k = 'h:' + a.getAttribute('href'); }
  return k ? el.tagName + '|' + k : '';
}
function items(box) {   // key → element, leaving out any key used twice (it can't say which is which)
  const out = new Map(), dup = new Set();
  box.querySelectorAll(ITEM).forEach((el) => { const k = itemKey(el); if (!k) return; if (out.has(k)) dup.add(k); else out.set(k, el); });
  dup.forEach((k) => out.delete(k));
  return out;
}
function snapItems(box) {
  const m = items(box);
  if (m.size > 1500) return null;
  const out = new Map(), sx = scrollX, sy = scrollY;
  m.forEach((el, k) => { const r = el.getBoundingClientRect(); if (r.width || r.height) out.set(k, { x: r.left + sx, y: r.top + sy }); });
  return out;
}
const inView = (top, h) => top + h > -120 && top < innerHeight + 120;
function playItems(box, before) {
  if (!before || !before.size) return;
  const after = items(box), sx = scrollX, sy = scrollY, moved = new Map(), kept = new Set(), adds = [];
  let n = 0;
  after.forEach((el, k) => {
    if (n >= FLIP_MAX) return;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return;
    const b = before.get(k);
    if (!b) { if (inView(r.top, r.height)) adds.push(el); return; }
    kept.add(el.parentElement);
    let dx = b.x - (r.left + sx), dy = b.y - (r.top + sy);
    // inside something that glides too: only its own move, the parent carries the rest
    for (let p = el.parentElement; p && p !== box; p = p.parentElement) { const m = moved.get(p); if (m) { dx -= m.dx; dy -= m.dy; break; } }
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    if (!inView(r.top, r.height) && !inView(b.y - sy, r.height)) return;
    moved.set(el, { dx, dy });
    n++;
    try { el.animate([{ translate: dx.toFixed(1) + 'px ' + dy.toFixed(1) + 'px' }, { translate: '0 0' }], { duration: FLIP_MS, easing: EASE }); } catch (e) { /* no animations */ }
  });
  // new items fade in, but only beside ones that stayed (a list that grew, not a whole new section)
  adds.forEach((el) => {
    if (n++ >= FLIP_MAX || !kept.has(el.parentElement)) return;
    try { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 80, easing: EASE, fill: 'backwards' }); } catch (e) { /* no animations */ }
  });
}
// scrolled boxes inside the page (a board on a phone, a wide table) stay where they were across a redraw
function snapScroll(box) {
  const out = [], seen = {};
  for (const el of box.getElementsByTagName('*')) {
    const sig = el.tagName + '.' + (typeof el.className === 'string' ? el.className : ''), i = (seen[sig] = (seen[sig] || 0) + 1);
    if (el.scrollLeft || el.scrollTop) out.push({ k: sig + '#' + i, l: el.scrollLeft, t: el.scrollTop });
  }
  return out;
}
function keepScroll(box, list) {
  if (!list || !list.length) return;
  const want = new Map(list.map((x) => [x.k, x])), seen = {};
  for (const el of box.getElementsByTagName('*')) {
    const sig = el.tagName + '.' + (typeof el.className === 'string' ? el.className : ''), i = (seen[sig] = (seen[sig] || 0) + 1), w = want.get(sig + '#' + i);
    if (w) { if (w.l) el.scrollLeft = w.l; if (w.t) el.scrollTop = w.t; }
  }
}

// ---------- marks that settle: chart bars, small bar charts, bullets ----------
const ITEM_OR_CARD = ITEM + ', .card';
function owner(el, box) {
  const p = el.parentElement && el.parentElement.closest(ITEM_OR_CARD);
  if (!p || !box.contains(p)) return '';
  const k = p.matches(ITEM) ? itemKey(p) : '';
  if (k) return k;
  const h = p.querySelector('h2');
  return 'card|' + (p.id || (h ? h.textContent.trim().slice(0, 40) : ''));
}
// what's on screen: a mark still growing (its entrance, or an earlier change) counts at the size it has right now, so a
// redraw mid-way carries on from there instead of snapping to the end first
function shown(el, v, kind) {
  try {
    if (!el.getAnimations().length) return v;
    const t = getComputedStyle(el).transform;
    if (!t || t === 'none') return v;
    const m = new DOMMatrixReadOnly(t), s = kind === 'y' ? m.d : m.a;
    return isFinite(s) && s >= 0 ? v * s : v;
  } catch (e) { return v; }
}
function marks(box) {   // key → { el, v, kind }
  const out = new Map(), seen = {};
  const add = (k, el, v, kind) => { if (!out.has(k)) out.set(k, { el, v: shown(el, v, kind), kind }); };
  box.querySelectorAll('[data-chart]').forEach((c) => {
    out.set('chart|' + c.dataset.chart, { v: 1 });
    c.querySelectorAll('.bar').forEach((b) => { try { const bb = b.getBBox(); add('c|' + c.dataset.chart + '|' + Math.round(bb.x), b, bb.height, 'y'); } catch (e) { /* not drawn */ } });
  });
  box.querySelectorAll('.gcols').forEach((s) => {   // the small column charts (graphics.js)
    const o = 'm|' + owner(s, box), i = (seen[o] = (seen[o] || 0) + 1);
    out.set(o + '#' + i, { v: 1 });
    s.querySelectorAll('.gcol').forEach((g, j) => { const b = g.querySelector('i'); if (b) add(o + '#' + i + '|' + j, b, parseFloat(b.style.height) || 0, 'y'); });
  });
  box.querySelectorAll('.bullet').forEach((bl) => {
    const o = 'b|' + owner(bl, box), i = (seen[o] = (seen[o] || 0) + 1), v = bl.querySelector('.b-val');
    out.set(o + '#' + i, { v: 1 });
    if (v) add(o + '#' + i + '|v', v, parseFloat(v.style.width) || 0, 'x');
  });
  return out;
}
function playMarks(box, before) {
  if (!before || !before.size) return;
  marks(box).forEach((a, k) => {
    if (!a.el || !(a.v > 0)) return;
    const b = before.get(k), parent = k.slice(0, k.lastIndexOf('|'));
    let s;
    if (b) { if (Math.abs(b.v - a.v) < 0.5) return; s = b.v / a.v; }
    else if (before.has(parent) || before.has('chart|' + parent.split('|')[1])) s = 0;   // a new bar in a chart that was there
    else return;
    const f = a.kind === 'y' ? 'scaleY(' : 'scaleX(';
    try { a.el.animate([{ transform: f + s.toFixed(4) + ')' }, { transform: f + '1)' }], { duration: DUR.roll, easing: EASE }); } catch (e) { /* no animations */ }
  });
}

// ---------- the router's redraw: before and after ----------
// snapshot(box) just before the page's markup is replaced (not on page entry); settle(box, snap) once the new page is
// complete and scrolled back to where it was
export function snapshot(box) {
  if (!box || !canAnimate()) return { scroll: box ? snapScroll(box) : null };
  const segs = new Map(), fresh = pend && now() - pend.t < 800 ? pend : null;
  segKeys(box).forEach((k, s) => {
    const st = segState(s);
    // a control that already changed in place (its tap is still fresh): it slides from where it was before the tap
    segs.set(k, fresh && fresh.key === k && fresh.box === box && st && st.i !== fresh.st.i ? fresh.st : st);
  });
  if (fresh && fresh.box === box) pend = null;
  return { scroll: snapScroll(box), segs, items: typing() ? null : snapItems(box), marks: marks(box) };
}
export function settle(box, snap) {
  if (!box || !snap) return;
  keepScroll(box, snap.scroll);
  if (!snap.segs || !canAnimate()) return;
  const t = now();
  segKeys(box).forEach((k, s) => {
    const g = glides.get(k), st = segState(s);
    if (g && st && st.i === g.to && t - g.t0 < SEG_MS) { slide(s, g.from, t - g.t0); return; }   // mid-slide: carry on
    const b = snap.segs.get(k);
    if (b && st && b.i !== st.i) startSlide(k, s, b);
  });
  glides.forEach((g, k) => { if (t - g.t0 >= SEG_MS) glides.delete(k); });
  playItems(box, snap.items);
  playMarks(box, snap.marks);
}

// ---------- page entry: the heatmap's days and the timetable's blocks arrive in order ----------
export function entrance(box) {
  if (!box || !canAnimate()) return;
  box.querySelectorAll('.chart.anim').forEach((c) => {
    const cells = c.querySelectorAll('.hm, .hm-mark');
    if (cells.length) { const step = Math.min(6, 560 / cells.length); cells.forEach((el, i) => { el.style.animationDelay = Math.round(80 + i * step) + 'ms'; }); }
    c.querySelectorAll('.tl-done, .tl-cur, .tl-next').forEach((el, i) => { el.style.animationDelay = (80 + i * 45) + 'ms'; });
  });
}

applyMotion();
