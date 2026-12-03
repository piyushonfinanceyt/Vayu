/* The forecast moves. "Will I pass?" remembers, on this device, where each paper's likely score stood the last time
   you saw it. When new marks move it, the row shows the move: the dot swings from the old score to the new one (a
   little past it, then back), the likely range stretches or narrows with it, the number counts across with a +6 or −4
   beside it, and a 40 or 60 line the dot crosses lights up as it goes over, with the status chip popping in after.
   A paper's first marks swing in from zero. If the card is off screen when the marks change (you typed them in
   further down the page), the move waits until it scrolls into view. Nothing moves with "reduce motion". */
import { pref, setPref } from './prefs.js';
import { reducedMotion } from './util.js';
import { EASE, SPRING, SPRING_POP, DUR } from './motion.js';

const SWING = 950, STAGGER = 140;
let pending = {}, io = null;

const snap = (M) => { const o = {}; M.outlook.papers.forEach((p) => { if (p.seen) o[p.key] = [p.likely, p.low, p.high]; }); return o; };

// after the outlook card is drawn (Mock Tests, Analytics): note what moved, and play it once the card is on screen
export function watch(root, M) {
  const was = pref('olSeen', null), now = snap(M);
  const moved = Object.keys(now).filter((k) => !was || !was[k] || was[k].join() !== now[k].join());
  if (moved.length || !was) setPref('olSeen', now);
  // the very first look on a device has nothing to compare against: it just becomes the baseline
  if (was) moved.forEach((k) => { if (!pending[k]) pending[k] = was[k] || [0, 0, 0]; });
  Object.keys(pending).forEach((k) => { if (!now[k]) delete pending[k]; });
  if (io) { io.disconnect(); io = null; }
  const card = root && root.querySelector('#pass-outlook');
  if (!card || !Object.keys(pending).length) return;
  if (reducedMotion() || !Element.prototype.animate || !('IntersectionObserver' in window)) { pending = {}; return; }
  io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect(); io = null;
    const todo = pending; pending = {};
    let n = 0;
    Object.keys(todo).forEach((k) => { const row = card.querySelector('.ol-row[data-k="' + CSS.escape(k) + '"]'); if (row && now[k]) swing(row, todo[k], now[k], n++ * STAGGER + 200); });
  }, { threshold: 0.35 });
  card.querySelectorAll('.ol-row[data-k]').forEach((r) => { if (pending[r.dataset.k]) io.observe(r); });
}

function swing(row, from, to, delay) {
  const [a, aLo, aHi] = from, [b, lo, hi] = to;
  const dot = row.querySelector('.ol-dot'), band = row.querySelector('.ol-band'), num = row.querySelector('.ol-num b');
  if (dot) dot.animate([{ left: a + '%' }, { left: b + '%' }], { duration: SWING, delay, easing: SPRING, fill: 'backwards' });
  if (band) band.animate([{ left: aLo + '%', width: Math.max(1, aHi - aLo) + '%' }, { left: lo + '%', width: Math.max(1, hi - lo) + '%' }], { duration: SWING, delay, easing: EASE, fill: 'backwards' });
  if (num) count(num, a, b, delay);
  // the pass line (40) and the exemption line (60) light up as the dot goes over them, either way
  let crossed = false;
  row.querySelectorAll('.ol-bar .ol-tick').forEach((t) => {
    const at = t.classList.contains('ex') ? 60 : 40;
    if ((a < at) === (b < at)) return;
    crossed = true;
    const f = Math.min(1, Math.max(0, (at - a) / (b - a))), up = b > a;
    t.animate([{ scale: '1 1', opacity: 1 }, { scale: '1.6 1.9', opacity: 1, background: up ? 'var(--good-mark)' : 'var(--bad-mark)', borderColor: up ? 'var(--good-mark)' : 'var(--bad-mark)' }, { scale: '1 1', opacity: 1 }],
      { duration: 700, delay: delay + Math.round(f * SWING * 0.45), easing: EASE });
  });
  const chip = row.querySelector('.ol-st > :first-child');
  if (crossed && chip) chip.animate([{ scale: '.6', opacity: 0 }, { scale: '1', opacity: 1 }], { duration: DUR.base, delay: delay + SWING * 0.6, easing: SPRING_POP, fill: 'backwards' });
}

// the likely score counts from the old number to the new one, and the difference floats up beside it
function count(el, a, b, delay) {
  if (a === b) return;
  const d = b - a, tag = document.createElement('span');
  tag.className = 'ol-delta ' + (d > 0 ? 'up' : 'down');
  tag.textContent = (d > 0 ? '+' : '−') + Math.abs(d);
  tag.setAttribute('aria-hidden', 'true');
  el.parentNode.append(tag);
  tag.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0', offset: 0.2 }, { opacity: 1, translate: '0 -4px', offset: 0.75 }, { opacity: 0, translate: '0 -10px' }], { duration: 2200, delay, easing: 'linear', fill: 'both' }).onfinish = () => tag.remove();
  setTimeout(() => tag.remove(), delay + 2600);
  el.textContent = String(a);
  const t0 = performance.now() + delay;
  const step = (t) => {
    if (!el.isConnected) return;
    const k = Math.min(1, Math.max(0, (t - t0) / (SWING * 0.8)));
    el.textContent = String(Math.round(a + d * (1 - Math.pow(1 - k, 3))));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  // a hidden tab doesn't draw frames: make sure the right number is there whatever happens
  setTimeout(() => { if (el.isConnected) el.textContent = String(b); }, delay + SWING + 400);
}
