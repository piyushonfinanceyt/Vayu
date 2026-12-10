/* Closing the day. When you give today's 10 PM log its Day status (Done, Partial or Missed), a small card rises over
   the page and closes the day in four beats: today's cell on the runway fills with the hours you studied (in the
   status's colour), those hours lift off and land in the week's total, which counts up, the strip moves along a day
   so tomorrow is next, and tomorrow's first block fades in underneath. It goes by itself after a few seconds, or on
   a tap or Escape. Once a day, only for a status you just set on this device (not a sync or an import), and only on
   the Daily Log. With "reduce motion" the card shows the closed day as it ends up, without the movement. */
import { esc, fmt1, fmtClock, addDays, reducedMotion, todayStr } from './util.js';
import { model } from './model.js';
import { pref, setPref } from './prefs.js';
import { shortGoal } from './studyday.js';
import * as store from './store.js';
import { EASE, EASE_IN, EASE_IO, SPRING, SPRING_POP, DUR } from './motion.js';

const SAY = { done: 'Day done', partial: 'Partial day', missed: 'Missed day' };
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
let act = 0, last, quiet = true, el = null, timers = [];

document.addEventListener('pointerdown', () => { act = Date.now(); }, true);
document.addEventListener('keydown', (e) => { if (!e.repeat) act = Date.now(); }, true);

// after every change to your data (main.js), like wins.js: `coll: '*'` that isn't one tap's batch is a sync, an
// import or a reset, which never closes the day; the first call is the starting point
export function check(info) {
  if (info && info.coll === '*' && info.id !== 'batch') quiet = true;
  const t = todayStr(), now = { t, st: store.dayRec(t).status || null }, was = last;
  last = now;
  if (!was || quiet || was.t !== t) { quiet = false; return; }
  // a day with no status getting one; changing it afterwards isn't closing the day again
  if (was.st || !now.st) return;
  if (Date.now() - act > 2500 || !/^#\/log\b/.test(location.hash) || pref('closedOn') === t) return;
  setPref('closedOn', t);
  setTimeout(() => show(t, now.st), 120);
}

function cellFill(M, date) {
  const d = M.dayByDate[date];
  if (!d || !d.target) return 0;
  return Math.max(0, Math.min(1, (+d.rec.hrs || 0) / d.target));
}
function cell(M, date, t) {
  const d = M.dayByDate[date], wd = DOW[new Date(date + 'T00:00:00').getDay()];
  const st = d && d.rec.status, k = date === t ? 'today' : date > t ? 'later' : 'past';
  return '<span class="dc-cell ' + k + (st ? ' s-' + st : '') + '" data-date="' + date + '"><i style="--f:' + (k === 'later' ? 0 : cellFill(M, date)).toFixed(3) + '"></i><b>' + wd + '</b></span>';
}

function show(t, st) {
  close(true);
  const M = model(), d = M.dayByDate[t];
  if (!d) return;
  const hrs = +d.rec.hrs || 0, week = M.kpi.week.hrs, from = Math.max(0, week - hrs), tm = addDays(t, 1);
  const blocks = M.timetable ? M.timetable(tm) : [], first = blocks.find((b) => b.kind === 'study' || b.kind === 'mock' || b.kind === 'revision') || blocks[0];
  const next = M.dayByDate[tm] ? (first ? fmtClock(first.from) + ' · ' + shortGoal(first.title) : 'A plan day') : 'No plan day tomorrow';
  const cells = []; for (let i = -3; i <= 4; i++) cells.push(cell(M, addDays(t, i), t));
  el = document.createElement('div');
  el.className = 'dayclose s-' + st;
  el.setAttribute('role', 'status');
  el.innerHTML = '<div class="dc-card hero"><div class="dc-head"><span class="dc-t">' + esc(SAY[st] || 'Day closed') + '</span><span class="dc-day">Day ' + d.dayNum + ' closed</span></div>' +
    '<div class="dc-strip" aria-hidden="true"><div class="dc-run">' + cells.join('') + '</div></div>' +
    '<div class="dc-hrs"><span class="dc-chip">+' + fmt1(hrs) + ' h</span><span class="dc-week"><b>' + fmt1(reducedMotion() ? week : from) + '</b> h this week</span></div>' +
    '<p class="dc-next"><span>Tomorrow</span> ' + esc(next) + '</p></div>';
  document.body.append(el);
  el.addEventListener('click', () => close());
  document.addEventListener('keydown', onKey, true);
  if (reducedMotion() || !el.animate) { settle(); later(4200, () => close()); return; }
  play(hrs, from, week);
  later(5600, () => close());
}
const later = (ms, fn) => timers.push(setTimeout(fn, ms));
const onKey = (e) => { if (e.key === 'Escape' && el) { e.stopPropagation(); close(); } };

// the end state without the movement: today filled, the strip moved on, tomorrow showing
function settle() {
  const run = el.querySelector('.dc-run'), cw = run.firstElementChild.getBoundingClientRect().width + 8;
  run.style.transform = 'translateX(' + -cw + 'px)';
  run.firstElementChild.style.opacity = '0';
  const n = run.querySelector('.today').nextElementSibling;
  if (n) n.classList.add('next');
  el.querySelector('.dc-chip').style.opacity = '0';
}

function play(hrs, from, week) {
  const card = el.querySelector('.dc-card'), run = el.querySelector('.dc-run'), today = run.querySelector('.today'), fill = today.querySelector('i');
  const chip = el.querySelector('.dc-chip'), wk = el.querySelector('.dc-week b'), nx = el.querySelector('.dc-next');
  const cw = today.getBoundingClientRect().width + 8;
  card.animate([{ opacity: 0, transform: 'translateY(18px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: DUR.short, easing: EASE });
  // 1. today's cell fills
  fill.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: DUR.roll, delay: 280, easing: SPRING, fill: 'backwards' });
  today.animate([{ scale: '1' }, { scale: '1.05' }, { scale: '1' }], { duration: 520, delay: 820, easing: EASE });
  // 2. the hours lift off the cell and land in the week's total, which counts up
  const a = today.getBoundingClientRect(), b = wk.getBoundingClientRect(), c0 = chip.getBoundingClientRect();
  const dx0 = a.left + a.width / 2 - (c0.left + c0.width / 2), dy0 = a.top - (c0.top + c0.height / 2);
  const dx1 = b.left + b.width / 2 - (c0.left + c0.width / 2), dy1 = b.top + b.height / 2 - (c0.top + c0.height / 2);
  chip.animate([
    { opacity: 0, transform: 'translate(' + dx0 + 'px,' + dy0 + 'px) scale(.6)' },
    { opacity: 1, transform: 'translate(' + dx0 + 'px,' + (dy0 - 10) + 'px) scale(1)', offset: 0.25 },
    { opacity: 1, transform: 'translate(' + (dx0 + dx1) / 2 + 'px,' + (Math.min(dy0, dy1) - 22) + 'px) scale(1)', offset: 0.6 },
    { opacity: 0, transform: 'translate(' + dx1 + 'px,' + dy1 + 'px) scale(.7)' }
  ], { duration: 1000, delay: 1000, easing: EASE_IO, fill: 'both' });
  later(1850, () => {
    count(wk, from, week, 650);
    wk.parentNode.animate([{ scale: '1' }, { scale: '1.04' }, { scale: '1' }], { duration: DUR.base, easing: SPRING_POP });
  });
  // 3. the strip moves along a day: the oldest day leaves on the left, tomorrow becomes the one that's next
  run.animate([{ transform: 'none' }, { transform: 'translateX(' + -cw + 'px)' }], { duration: 650, delay: 2500, easing: EASE_IO, fill: 'forwards' });
  run.firstElementChild.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, delay: 2500, easing: EASE_IN, fill: 'forwards' });
  run.lastElementChild.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 2700, easing: EASE, fill: 'backwards' });
  later(2950, () => { const n = today.nextElementSibling; if (n) n.classList.add('next'); });
  // 4. tomorrow's first block
  nx.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: DUR.base, delay: 3200, easing: EASE, fill: 'backwards' });
}

function count(n, a, b, ms) {
  const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / ms); if (n.isConnected) n.textContent = fmt1(a + (b - a) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
  setTimeout(() => { if (n.isConnected) n.textContent = fmt1(b); }, ms + 200);
}

export function close(now) {
  timers.forEach(clearTimeout); timers = [];
  document.removeEventListener('keydown', onKey, true);
  const e = el; el = null;
  if (!e) return;
  if (now || reducedMotion() || !e.animate) { e.remove(); return; }
  const an = e.querySelector('.dc-card').animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-8px) scale(.98)' }], { duration: DUR.quick, easing: EASE_IN, fill: 'forwards' });
  an.onfinish = () => e.remove();
  setTimeout(() => e.remove(), 400);
}
