/* Motion: the app's durations and curves in one place, the same values css/tokens.css gives CSS (--dur-*, --ease,
   --ease-in, --spring, --spring-pop). The springs are real damped springs drawn with CSS linear() where the browser
   has it (about 4% overshoot, and 16% for wins), and a close cubic-bezier where it doesn't.
   Press: anything you tap sinks a little while your finger is down and springs back when you let go. How far it sinks
   follows its size, so a small icon and a wide card feel equally deep (about 2–3px a side). It uses the separate
   `scale` property, so it adds to whatever transform an element already has.
   All of it stays still with "reduce motion". */
import { reducedMotion } from './util.js';

const LIN = (() => { try { return CSS.supports('transition-timing-function', 'linear(0, 1)'); } catch (e) { return false; } })();

export const DUR = { tap: 120, quick: 180, short: 300, base: 450, roll: 700, long: 1200 };
export const EASE = 'cubic-bezier(.2,.8,.2,1)';      // arriving and settling: most things
export const EASE_IN = 'cubic-bezier(.55,0,.8,.2)';  // leaving: gathers speed as it goes
export const EASE_IO = 'cubic-bezier(.6,0,.25,1)';   // a journey across the screen: lifts off, travels, settles
export const SPRING = LIN
  ? 'linear(0, 0.054, 0.18, 0.337, 0.497, 0.642, 0.764, 0.861, 0.932, 0.981, 1.013, 1.03, 1.037, 1.038, 1.035, 1.029, 1.023, 1.017, 1.012, 1.008, 1.004, 1.002, 1, 0.999, 1)'
  : 'cubic-bezier(.3,1.25,.5,1)';
export const SPRING_POP = LIN
  ? 'linear(0, 0.084, 0.28, 0.519, 0.747, 0.933, 1.063, 1.136, 1.162, 1.154, 1.124, 1.086, 1.048, 1.016, 0.993, 0.979, 0.974, 0.974, 0.979, 0.985, 0.991, 0.996, 1.001, 1.003, 1.004, 1.004, 1.004, 1.003, 1)'
  : 'cubic-bezier(.3,1.5,.5,1)';

// ---------- press ----------
const PRESS = 'button, a.btn, a.tile, a.pip, a.drow, a.chip, a.icon-btn, a.fm-x, label.btn, summary, [role="button"], [role="tab"]';
const SKIP = '[data-nopress], .drill-card, .kcard, input, select, textarea, [contenteditable="true"]';
let held = null;   // { el, a }
const on = () => !reducedMotion() && !!Element.prototype.animate;
const mark = () => document.documentElement.classList.toggle('press-js', on());
mark();
try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', mark); } catch (e) { /* old browsers */ }

function release() {
  if (!held) return;
  const { el, a } = held; held = null;
  if (!el.isConnected) return;
  let from = '1';
  try { from = getComputedStyle(el).scale; } catch (e) { /* no scale property */ }
  a.cancel();
  if (!from || from === 'none' || from === '1') return;
  el.animate([{ scale: from }, { scale: '1' }], { duration: DUR.base, easing: SPRING });
}
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !on()) return;
  const el = e.target && e.target.closest ? e.target.closest(PRESS) : null;
  if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest(SKIP) || e.target.closest(SKIP)) return;
  release();
  const r = el.getBoundingClientRect(), big = Math.max(r.width, r.height);
  if (!big) return;
  const s = Math.max(0.92, Math.min(0.99, 1 - 5 / big)).toFixed(3);
  try { held = { el, a: el.animate([{ scale: '1' }, { scale: s }], { duration: DUR.tap, easing: 'ease-out', fill: 'forwards' }) }; } catch (x) { held = null; }
}, { capture: true, passive: true });
['pointerup', 'pointercancel', 'dragstart'].forEach((ev) => document.addEventListener(ev, release, { capture: true, passive: true }));
window.addEventListener('blur', release);
