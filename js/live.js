/* Live change: a number or a bar that changes while you're on a page moves from its old value to the new one
   instead of jumping. Numbers roll, bars and rings grow (or shrink), and the slice a bar just gained shows in green
   for a moment before it settles into ink, so you see what your tick or your log did.
   Only redraws that follow a change do this (a tick, a log, a sync bringing news): entering a page keeps its count-up,
   and a day-by-day step slides in instead. A redraw half-way through picks the movement up where it was.
   Nothing moves with "reduce motion". */
import { $$, reducedMotion } from './util.js';
import { flipTo } from './board.js';
import { EASE, DUR } from './motion.js';

const NUMS = '[data-count], .tile .value, .hc-nums b, .mt-val b, .ct-tile b, .sd-n, .ring-t, .paper-num .value';
const BARS = '.meter > i, .hbar > i';
const RINGS = '.ring-v';
// "62", "16.9", "1,240", "62%", "2 / 5": the leading number rolls, the rest stays as it is
const NUM = /^(\s*)(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?(\D[\s\S]*)?$/;
const ROLL = DUR.roll, LIFE = 1900;
const active = new Map();   // key → { from, to, t0 }

// the label a value sits under: a tile's or a group's label, else its card's title
function label(el) {
  const box = el.closest('.tile, .meter-tile, .sd-grp, .hc-nums > div, .paper, li, .card');
  if (!box) return '';
  const l = box.querySelector('.lbl, h2, b');
  return l && l !== el && !l.contains(el) && !el.contains(l) ? l.textContent.trim().slice(0, 48) : '';
}
function numOf(el) {
  if (el.dataset.liveTo != null) return +el.dataset.liveTo;   // half-way through a roll: where it's going
  if (el.hasAttribute('data-count')) return +el.dataset.count;
  const n = el.firstChild, m = n && n.nodeType === 3 ? NUM.exec(n.nodeValue) : null;
  return m ? parseFloat((m[2] + (m[3] || '')).replace(/,/g, '')) : null;
}
const ringOf = (el) => { const c = parseFloat(el.getAttribute('stroke-dasharray')), o = parseFloat(el.getAttribute('stroke-dashoffset')); return c > 0 ? 1 - o / c : null; };

function collect(root) {
  const out = new Map(), seen = {};
  const add = (kind, el, v) => {
    if (v == null || !isFinite(v)) return;
    const base = kind + '|' + label(el), k = base + '|' + (seen[base] = (seen[base] || 0) + 1);
    out.set(k, { kind, el, v });
  };
  $$(NUMS, root).forEach((el) => { if (!el.closest('[data-turn]')) add('n', el, numOf(el)); });
  $$(BARS, root).forEach((el) => add('b', el, parseFloat(el.style.width)));
  $$(RINGS, root).forEach((el) => add('r', el, ringOf(el)));
  $$('[data-flap]', root).forEach((el) => { if (!el.hasAttribute('data-flap-turn')) add('f', el, +el.dataset.flap); });   // the Exam hall board's cells
  return out;
}

export function snap(root) { return reducedMotion() || document.hidden || !root ? null : collect(root); }
export function reset() { active.clear(); }

// after the redraw: start what changed, carry on what was already moving
export function play(root, before) {
  if (!before) return;
  const now = performance.now();
  collect(root).forEach((a, key) => {
    const b = before.get(key);
    if (b && Math.abs(b.v - a.v) > 1e-6) active.set(key, { from: b.v, to: a.v, t0: now });
    const x = active.get(key);
    if (!x) return;
    const at = now - x.t0;
    if (at >= LIFE || Math.abs(x.to - a.v) > 1e-6) { active.delete(key); return; }
    try { run(a, x, at); } catch (e) { /* an element without animations: it simply shows the new value */ }
  });
  active.forEach((x, k) => { if (now - x.t0 >= LIFE) active.delete(k); });
}

function run(a, x, at) {
  const el = a.el;
  if (a.kind === 'n') return roll(el, x, at);
  if (a.kind === 'f') { if (at < 150) flipTo(el, x.from, x.to); return; }   // a redraw mid-flip just shows the number
  if (a.kind === 'r') {
    const c = parseFloat(el.getAttribute('stroke-dasharray'));
    el.animate([{ strokeDashoffset: c * (1 - x.from) }, { strokeDashoffset: c * (1 - x.to) }], { duration: ROLL, easing: EASE }).currentTime = at;
    return;
  }
  // a bar: grow from the old width, and light up the slice it gained
  el.animate([{ width: x.from + '%' }, { width: x.to + '%' }], { duration: ROLL, easing: EASE }).currentTime = at;
  const bar = el.parentElement;
  if (x.to <= x.from || !bar || bar.classList.contains('good') || el.classList.contains('hy-pend')) return;
  const s = document.createElement('span');
  s.className = 'live-slice'; s.setAttribute('aria-hidden', 'true');
  s.style.left = x.from + '%'; s.style.width = (x.to - x.from) + '%';
  bar.appendChild(s);
  const an = s.animate([
    { transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(1)', opacity: 1, offset: 0.37 },
    { transform: 'scaleX(1)', opacity: 1, offset: 0.6 }, { transform: 'scaleX(1)', opacity: 0 }
  ], { duration: LIFE, easing: 'linear', fill: 'forwards' });
  an.currentTime = at;
  an.onfinish = () => s.remove();
}

function roll(el, x, at) {
  const data = el.hasAttribute('data-count'), text = el.firstChild;
  let fmt, final;
  if (data) {
    const dec = +(el.dataset.dec || 0), suffix = el.dataset.suffix || '';
    final = el.textContent;
    fmt = (v) => (dec ? v.toFixed(dec) : Math.round(v).toLocaleString('en-IN')) + suffix;
  } else {
    const m = text && text.nodeType === 3 ? NUM.exec(text.nodeValue) : null;
    if (!m) return;
    const dec = m[3] ? m[3].length - 1 : 0, comma = m[2].indexOf(',') >= 0;
    final = text.nodeValue;
    fmt = (v) => m[1] + (dec ? v.toFixed(dec) : comma ? Math.round(v).toLocaleString('en-IN') : String(Math.round(v))) + (m[4] || '');
  }
  const set = (s) => { if (data) el.textContent = s; else text.nodeValue = s; };
  el.dataset.liveTo = x.to;
  const t0 = performance.now() - at;
  const step = (t) => {
    if (!el.isConnected) return;
    const k = Math.min(1, (t - t0) / ROLL), e = 1 - Math.pow(1 - k, 3);
    if (k < 1) { set(fmt(x.from + (x.to - x.from) * e)); requestAnimationFrame(step); }
    else { set(final); delete el.dataset.liveTo; }
  };
  step(performance.now());
}
