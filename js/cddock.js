/* The countdown docks in the top bar. On the Dashboard the big countdown and the top bar's "N days to P1" pill are
   one thing: while the countdown is on screen the pill keeps out of the way; scroll it up under the top bar and its
   number flies up into the pill, which springs into place (on a phone, where the pill is otherwise hidden, the VAYU
   wordmark folds away to make room). Scroll back down and the pill tucks itself away again. Coming back to a page
   already scrolled (Back) docks it without the flight. Every other page keeps the pill as it always was.
   The big number also fades and lifts as it slides under the bar, where the browser has scroll-driven animations. */
import { reducedMotion } from './util.js';
import { SPRING, EASE, EASE_IN, DUR } from './motion.js';

let io = null, docked = false, first = true, cdEl = null;

// how far down the window the bars reach: the top bar, and the jump bar when it sticks under it
function cover() {
  let y = 64;
  const bar = document.getElementById('topbar');
  if (bar) y = bar.getBoundingClientRect().bottom;
  const jb = document.querySelector('.jump');
  if (jb) { const t = parseFloat(getComputedStyle(jb).top); if (t) y = Math.max(y, t + jb.offsetHeight); }
  return Math.round(y);
}

export function watch(cd) {
  if (io) { io.disconnect(); io = null; }
  cdEl = cd || null;
  document.body.classList.toggle('cd-watch', !!cd);
  if (!cd || !('IntersectionObserver' in window)) { set(false, true); document.body.classList.remove('cd-watch'); return; }
  const top = cover(), num = cd.querySelector('.ds-cd-main') || cd;
  document.documentElement.style.setProperty('--cd-inset', top + 'px');
  first = true;
  io = new IntersectionObserver(([en]) => {
    // docked once the number has gone up under the bars (not when it's below the bottom of the window)
    set(!en.isIntersecting && en.boundingClientRect.top < top, first);
    first = false;
  }, { rootMargin: '-' + top + 'px 0px 0px 0px', threshold: 0 });
  io.observe(num);
}
export const leave = () => { if (cdEl || docked || document.body.classList.contains('cd-watch')) watch(null); };

function set(on, instant) {
  if (on === docked) return;
  docked = on;
  document.body.classList.toggle('cd-docked', on);
  const pill = document.getElementById('live');
  if (instant || !pill || reducedMotion() || !pill.animate) return;
  if (on) {
    pill.animate([{ opacity: 0, scale: '.5' }, { opacity: 1, scale: '1' }], { duration: DUR.base, delay: 140, easing: SPRING, fill: 'backwards' });
    fly(pill);
  } else {
    // a quick shrink on its way out, where it stays in the bar (a computer); a phone just lets it go
    if (getComputedStyle(pill).display !== 'none') pill.animate([{ opacity: 1, scale: '1', visibility: 'visible' }, { opacity: 0, scale: '.6', visibility: 'visible' }], { duration: DUR.quick, easing: EASE_IN });
  }
}

// the number itself: a copy lifts off the countdown and lands on the pill's number
function fly(pill) {
  const n = pill.querySelector('.lv-n'), big = cdEl && cdEl.isConnected ? cdEl.querySelector('.ds-cd-main .value') : null;
  if (!n || !big) return;
  const a = big.getBoundingClientRect(), b = n.getBoundingClientRect();
  if (!a.width || !b.width) return;
  const fs = parseFloat(getComputedStyle(big).fontSize) || 38, g = document.createElement('span');
  g.className = 'cd-ghost'; g.textContent = n.textContent; g.setAttribute('aria-hidden', 'true');
  g.style.cssText = 'left:' + a.left + 'px;top:' + (a.top + a.height - fs * 1.05) + 'px;font-size:' + fs + 'px';
  document.body.append(g);
  const k = b.height / (fs * 1.05), dx = b.left - a.left, dy = b.top - (a.top + a.height - fs * 1.05);
  const an = g.animate([
    { transform: 'none', opacity: 0.9 },
    { transform: 'translate(' + dx * 0.55 + 'px,' + (dy * 0.55 - 18) + 'px) scale(' + (1 + (k - 1) * 0.55) + ')', opacity: 1, offset: 0.55 },
    { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + k + ')', opacity: 0 }
  ], { duration: 560, easing: EASE });
  an.onfinish = an.oncancel = () => g.remove();
  setTimeout(() => g.remove(), 900);
}
