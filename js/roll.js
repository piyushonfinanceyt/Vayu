/* Rolling figures: a number whose figures change one by one, each on its own. The old figure slips away and the new
   one arrives from the other side, softly blurred and faded, so a ticking clock reads as motion rather than flicker.
   A falling count (a countdown) brings the new figure down from above; a rising one brings it up from below.
   When several figures change at once (9:59 → 10:00) they go from the right, a beat apart, like carries.
   - rollHTML(text) writes the cells; roll(el, text) moves an element that holds them to a new value.
   - rollIn(el) brings every figure in from below, left to right (a number appearing for the first time).
   Separators (":", " ") stay still. Screen readers get the value from a label or a hidden twin, so the cells are
   aria-hidden by whoever uses them. On the Exam hall board a changed figure drops in like a flap instead.
   With "reduce motion" the figures simply change. */
import { reducedMotion } from './util.js';
import { SPRING, EASE_IN } from './motion.js';
import { boardOn } from './board.js';

const isD = (c) => c >= '0' && c <= '9';
const cell = (c) => (isD(c) ? '<span class="rl-c"><span>' + c + '</span></span>' : '<span class="rl-x">' + c + '</span>');
export const rollHTML = (text) => [...String(text)].map(cell).join('');
const moving = (el) => !reducedMotion() && !!el.animate && !document.hidden;
const numOf = (s) => +String(s).replace(/\D/g, '') || 0;

// the same shape: as many characters, the figures and separators in the same places
const same = (a, b) => a.length === b.length && [...a].every((c, i) => isD(c) === isD(b[i]) && (isD(c) || c === b[i]));

function swap(c, ch, dir, delay, flap) {
  const old = c.lastElementChild, nu = document.createElement('span');
  nu.textContent = ch;
  [...c.children].forEach((x) => { if (x !== old) x.remove(); });   // a figure still leaving from the last change
  c.append(nu);
  if (flap) {
    if (old) old.remove();
    nu.animate([{ transform: 'perspective(160px) rotateX(80deg)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 260, delay, easing: 'ease-out', fill: 'backwards' });
    return;
  }
  const away = dir < 0 ? '.45em' : '-.45em', from = dir < 0 ? '-.45em' : '.45em';
  if (old) {
    const a = old.animate([{ transform: 'none', opacity: 1, filter: 'blur(0)' }, { transform: 'translateY(' + away + ') scale(.86)', opacity: 0, filter: 'blur(3px)' }], { duration: 340, delay, easing: EASE_IN, fill: 'forwards' });
    a.onfinish = () => old.remove();
  }
  nu.animate([{ transform: 'translateY(' + from + ') scale(.86)', opacity: 0, filter: 'blur(3px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)' }], { duration: 560, delay: delay + 60, easing: SPRING, fill: 'backwards' });
}

// move el (holding rollHTML cells) to `text`; dir -1 falls (new figures from above), 1 rises; default: by value
export function roll(el, text, opts = {}) {
  if (!el) return;
  text = String(text);
  const prev = el.dataset.roll;
  if (prev === text) return;
  el.dataset.roll = text;
  if (prev == null || !same(prev, text) || el.children.length !== text.length) { el.innerHTML = rollHTML(text); return; }
  const go = moving(el), flap = boardOn(), dir = opts.dir || (numOf(text) < numOf(prev) ? -1 : 1), gap = opts.stagger == null ? 45 : opts.stagger;
  let k = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    const ch = text[i], c = el.children[i];
    if (ch === prev[i] || !c || !c.classList.contains('rl-c')) continue;
    if (!go) { c.innerHTML = '<span>' + ch + '</span>'; continue; }
    try { swap(c, ch, dir, (opts.delay || 0) + gap * k++, flap); } catch (e) { c.innerHTML = '<span>' + ch + '</span>'; }
  }
}

// every figure in from below, left to right (and the separators fade in with them)
export function rollIn(el, opts = {}) {
  if (!el || !moving(el)) return;
  const gap = opts.stagger == null ? 70 : opts.stagger, d0 = opts.delay || 0;
  [...el.children].forEach((c, i) => {
    const n = c.classList.contains('rl-c') ? c.lastElementChild : c;
    if (!n) return;
    try {
      n.animate([{ transform: 'translateY(.5em) scale(.86)', opacity: 0, filter: 'blur(4px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)' }], { duration: 700, delay: d0 + i * gap, easing: SPRING, fill: 'backwards' });
    } catch (e) { /* no animations */ }
  });
}
