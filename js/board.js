/* Exam hall board (Settings → Colour theme): the Paper 1 countdown as split-flap cells, like a departures board.
   - flaps(v) writes the cells (amber figures on graphite, a hairline across the middle).
   - flipTo() flips them from one number to another, through every number between when it's close (the day turn,
     hours left going down as you log). Only the cells whose figure changes flip.
   - settle() flips the cells in one by one when you open the page; tickCell() flips a clock figure as it changes.
   With "reduce motion" the figures simply change. */
import { reducedMotion } from './util.js';
import { SPRING, DUR } from './motion.js';

export const boardOn = () => document.documentElement.getAttribute('data-palette') === 'hall';
const moving = () => !reducedMotion() && !!Element.prototype.animate;
const pad = (v, n) => String(v).padStart(n, '0');
const cellsOf = (s) => [...s].map((c) => '<span class="flap">' + c + '</span>').join('');

// the cells for a number (two at least: 9 shows as 09); screen readers get the number from the text next to it
export function flaps(v) {
  return '<span class="flaps" data-flap="' + v + '" aria-hidden="true">' + cellsOf(pad(v, 2)) + '</span>';
}

// one cell: the top half falls away, the new figure drops in
function flip(cell, ch) {
  if (cell.textContent === ch) return Promise.resolve();
  const swap = () => { cell.textContent = ch; };
  try {
    return cell.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(-90deg)' }], { duration: 70, easing: 'ease-in' }).finished
      .then(() => { swap(); return cell.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0deg)' }], { duration: 100, easing: 'ease-out' }).finished; })
      .catch(swap);
  } catch (e) { swap(); return Promise.resolve(); }
}

// from → to, a step at a time when they're within a dozen, else straight there
export async function flipTo(box, from, to, delay = 0) {
  if (!box || from === to) return;
  const token = {}; box._flip = token;
  const n = Math.max(String(from).length, String(to).length, 2);
  const fin = () => { if (box._flip === token && box.isConnected) { box.innerHTML = cellsOf(pad(to, 2)); box.dataset.flap = to; } };
  if (!moving()) { fin(); return; }
  box.innerHTML = cellsOf(pad(from, n));
  const seq = [], d = to > from ? 1 : -1;
  if (Math.abs(to - from) <= 12) for (let v = from + d; v !== to + d; v += d) seq.push(v); else seq.push(to);
  if (delay) await new Promise((r) => setTimeout(r, delay));
  for (const v of seq) {
    if (box._flip !== token || !box.isConnected) return;
    const s = pad(v, n), cells = box.children;
    await Promise.all([...s].map((ch, i) => (cells[i] ? flip(cells[i], ch) : null)));
  }
  fin();
}

// opening the page: the cells turn over into place, left to right
export function settle(root) {
  if (!root || !moving()) return;
  root.querySelectorAll('.flaps .flap').forEach((c, i) => {
    try { c.animate([{ transform: 'rotateX(90deg)', opacity: 0.3 }, { transform: 'rotateX(0deg)', opacity: 1 }], { duration: DUR.short, delay: 120 + i * 70, easing: SPRING, fill: 'backwards' }); } catch (e) { /* no animations */ }
  });
}

// a clock figure that just changed (the seconds, then minutes and hours) drops in like a flap
export function tickCell(el) {
  if (!moving() || !boardOn() || !el.closest('.ds-cd, .hy-cd-main')) return;
  try { el.animate([{ transform: 'perspective(160px) rotateX(75deg)', opacity: 0.35 }, { transform: 'perspective(160px) rotateX(0deg)', opacity: 1 }], { duration: 240, easing: 'ease-out' }); } catch (e) { /* no animations */ }
}
