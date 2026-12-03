/* Days left, moving: the Dashboard's count of the days to 1 Jan. It has six decimals, so it runs down on every frame
   (a millionth of a day is 86 ms), and a hairline under it fills towards 1 Jan with a dot at its head.
   It paints only while the strip is on screen and the page is in view; with "reduce motion" it steps once a second.
   Markup (dashboard.js): [data-j1-to][data-j1-from] (times in ms) holding .j1-n b (whole days), .j1-n span (the
   decimals), .j1-fill and .j1-run. watch(page) after every redraw; leaving the page stops it. */
import { now, reducedMotion } from './util.js';

const DAY = 864e5;
let items = [], raf = 0, tmr = 0, io = null, off = 0;

export function watch(root) {
  stop();
  if (io) { io.disconnect(); io = null; }
  items = [...(root ? root.querySelectorAll('[data-j1-to]') : [])].map((el) => ({
    el, to: +el.dataset.j1To, from: +el.dataset.j1From, on: true, done: false,
    i: el.querySelector('.j1-n b'), f: el.querySelector('.j1-n span'), fill: el.querySelector('.j1-fill'), run: el.querySelector('.j1-run')
  })).filter((x) => x.i && x.f && x.fill && x.run && x.to > x.from);
  if (!items.length) return;
  off = now().getTime() - Date.now();   // the app's clock (a test date, ?asof=) against the real one
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver((es) => { es.forEach((e) => { const x = items.find((y) => y.el === e.target); if (x) x.on = e.isIntersecting; }); go(); });
    items.forEach((x) => io.observe(x.el));
  }
  go();
}

function stop() { cancelAnimationFrame(raf); clearTimeout(tmr); raf = tmr = 0; }
function go() { if (!raf && !tmr) tick(); }

function tick() {
  raf = tmr = 0;
  items = items.filter((x) => x.el.isConnected);
  if (!items.length) { if (io) { io.disconnect(); io = null; } return; }
  const t = Date.now() + off;
  let any = false;
  items.forEach((x) => { if (x.on && !x.done) { paint(x, t); any = any || !x.done; } });
  if (!any || document.hidden) return;   // picks up again when it scrolls back into view or the page comes back
  if (reducedMotion()) tmr = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
  else raf = requestAnimationFrame(tick);
}

function paint(x, t) {
  const left = Math.max(0, x.to - t), s = (left / DAY).toFixed(6), k = s.indexOf('.');
  const whole = s.slice(0, k), dec = s.slice(k);
  if (x.i.textContent !== whole) x.i.textContent = whole;
  if (x.f.textContent !== dec) x.f.textContent = dec;
  const p = Math.min(1, Math.max(0, (t - x.from) / (x.to - x.from)));
  x.fill.style.transform = 'scaleX(' + p.toFixed(6) + ')';
  x.run.style.transform = 'translateX(' + (p * 100).toFixed(4) + '%)';
  if (!left) { x.done = true; x.el.classList.add('j1-done'); }
}

document.addEventListener('visibilitychange', () => { if (!document.hidden && items.length) go(); });
