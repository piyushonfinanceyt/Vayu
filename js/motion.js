/* Motion: the app's durations and curves in one place, the same values css/tokens.css gives CSS (--dur-*, --ease,
   --ease-in, --spring, --spring-pop).
   Press: anything you tap sinks a little while your finger is down and eases back when you let go. How far it sinks
   follows its size, so a small icon and a wide card feel equally deep (about 2–3px a side). It uses the separate
   `scale` property, so it adds to whatever transform an element already has.
   All of it stays still with "reduce motion" or the motion level Still (fx.js). */
import { reducedMotion } from './util.js';

export const DUR = { tap: 120, quick: 180, short: 300, base: 450, roll: 700, long: 1200 };
export const EASE = 'cubic-bezier(.2,.8,.2,1)';      // arriving and settling: most things
export const EASE_IN = 'cubic-bezier(.55,0,.8,.2)';  // leaving: gathers speed as it goes
export const EASE_IO = 'cubic-bezier(.6,0,.25,1)';   // a journey across the screen: lifts off, travels, settles
// The two "springs" keep their names (dozens of callers), but since the unslop pass they are one smooth ease-out
// with no overshoot: things arrive and settle, nothing bounces.
export const SPRING = 'cubic-bezier(.22,1,.36,1)';
export const SPRING_POP = SPRING;

// ---------- press ----------
const PRESS = 'button, a.btn, a.tile, a.pip, a.drow, a.chip, a.icon-btn, a.fm-x, label.btn, summary, [role="button"], [role="tab"]';
const SKIP = '[data-nopress], .drill-card, .kcard, input, select, textarea, [contenteditable="true"]';
let held = null;   // { el, a }
const on = () => !reducedMotion() && !!Element.prototype.animate;
const mark = () => document.documentElement.classList.toggle('press-js', on());
mark();
try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', mark); } catch (e) { /* old browsers */ }
window.addEventListener('vayu:motion', mark);   // the motion level changed (fx.js setMotion)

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
