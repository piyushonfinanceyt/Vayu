/* Ink stamps for the big wins. A stamp lands just above where you tapped, with a small jolt, holds a moment and lifts:
   - Chapter done (its R1), Chapter closed (its last revision, R3)
   - Paper covered (every chapter of a paper through R1), Paper revised (every chapter through R3)
   - Passed (a full paper's marks at or above the pass line)
   - Day done (every study task of the day ticked)
   One stamp at a time, the biggest win first. Only for what you just did on this device: a sync, an import or a
   restore never stamps. With "reduce motion" the stamp simply appears and fades. */
import { esc, clamp, reducedMotion } from './util.js';
import { model } from './model.js';
import { blockState, studyPlan } from './studyday.js';
import { EASE_IN, DUR } from './motion.js';

let last = null, quiet = true, timer = 0, act = { t: 0, x: 0, y: 0 }, cur = null;

// what you just did: where the tap or the key was, and when
document.addEventListener('pointerdown', (e) => { act = { t: Date.now(), x: e.clientX, y: e.clientY }; }, true);
document.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const a = document.activeElement, r = a && a !== document.body && a.getBoundingClientRect ? a.getBoundingClientRect() : null;
  act = { t: Date.now(), x: r ? r.left + r.width / 2 : innerWidth / 2, y: r ? r.top + r.height / 2 : innerHeight / 2 };
}, true);

function facts(M) {
  let day = false;
  try { const S = studyPlan(M, blockState(M)); day = S.total > 0 && S.done >= S.total; } catch (e) { day = false; }
  return {
    t: M.t, day,
    r1: new Set(M.chapters.filter((c) => c.status === 'done').map((c) => String(c.id))),
    r3: new Set(M.chapters.filter((c) => c.rev2).map((c) => String(c.id))),
    p1: new Set(M.worlds.filter((w) => w.chapters && w.done === w.chapters).map((w) => w.key)),
    p3: new Set(M.worlds.filter((w) => w.chapters && w.rev2 === w.chapters).map((w) => w.key)),
    mocks: new Map(M.mocks.filter((m) => m.score != null).map((m) => [String(m.id), m.score]))
  };
}
const added = (a, b) => [...b].filter((x) => !a.has(x));

function pick(was, now, M) {
  const paper = (k) => { const w = M.WMAP[k] || {}; return (w.code ? w.code + ' ' : '') + (w.short || k); };
  const chapter = (id) => { const c = M.chapters.find((x) => String(x.id) === id); return c ? '#' + c.id + ' ' + c.name : ''; };
  let x = added(was.p3, now.p3);
  if (x.length) return { text: 'Paper revised', sub: paper(x[0]), tone: 'good' };
  x = added(was.p1, now.p1);
  if (x.length) return { text: 'Paper covered', sub: paper(x[0]) };
  for (const [id, sc] of now.mocks) {
    const before = was.mocks.get(id), pass = M.st.passLine;
    if (sc >= pass && (before == null || before < pass)) { const m = M.mocks.find((y) => String(y.id) === id); return { text: 'Passed', sub: Math.round(sc * 100) + ' marks' + (m ? ' · ' + paper(m.subject) : ''), tone: 'good' }; }
  }
  if (now.day && !was.day) return { text: 'Day done', sub: 'Every study task ticked', tone: 'good' };
  x = added(was.r3, now.r3);
  if (x.length) return { text: 'Chapter closed', sub: chapter(x[0]) };
  x = added(was.r1, now.r1);
  if (x.length) return { text: 'Chapter done', sub: chapter(x[0]) };
  return null;
}

// after every change to your data (main.js); `coll: '*'` is a sync, an import or a reset (or one tap's batch of changes)
export function check(info) {
  if (info && info.coll === '*' && info.id !== 'batch') quiet = true;
  clearTimeout(timer);
  timer = setTimeout(run, 40);
}
function run() {
  let M;
  try { M = model(); } catch (e) { return; }
  const now = facts(M), was = last;
  last = now;
  if (!was || quiet || was.t !== now.t) { quiet = false; return; }
  if (Date.now() - act.t > 2500) return;   // nothing you just did
  const w = pick(was, now, M);
  if (w) stamp(w);
}

export function stamp(w) {
  if (cur) cur.remove();
  const el = document.createElement('div');
  el.className = 'stamp' + (w.tone ? ' ' + w.tone : '');
  el.setAttribute('role', 'status');
  el.innerHTML = '<b>' + esc(w.text) + '</b>' + (w.sub ? '<small>' + esc(w.sub) + '</small>' : '');
  document.body.appendChild(el);
  cur = el;
  const r = el.getBoundingClientRect();
  const x = clamp(act.x - r.width / 2, 12, Math.max(12, innerWidth - r.width - 12));
  const y = clamp(act.y - r.height - 30, 72, Math.max(72, innerHeight - r.height - 96));
  el.style.left = x + 'px'; el.style.top = y + 'px';
  const done = () => { el.remove(); if (cur === el) cur = null; };
  if (reducedMotion() || !el.animate) {
    el.style.transform = 'rotate(-6deg)';
    el.animate ? el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: 2000, fill: 'both' }).onfinish = done : setTimeout(done, 2000);
    return;
  }
  const rot = 'rotate(' + (-3 - Math.random() * 6).toFixed(1) + 'deg)';
  el.animate([
    { opacity: 0, transform: rot + ' scale(2.3)' },
    { opacity: 1, transform: rot + ' scale(.93)', offset: 0.72 },
    { opacity: 1, transform: rot + ' scale(1)' }
  ], { duration: 360, delay: 140, easing: EASE_IN, fill: 'both' }).onfinish = () => {
    jolt(x + r.width / 2, y + r.height / 2);
    el.animate([{ opacity: 1, transform: rot }, { opacity: 0, transform: rot + ' translateY(-8px) scale(1.03)' }], { duration: 450, delay: 1300, easing: 'ease-in', fill: 'both' }).onfinish = done;
  };
}
// the card under the stamp takes the hit
function jolt(x, y) {
  const under = (document.elementsFromPoint ? document.elementsFromPoint(x, y) : []).map((n) => n.closest && n.closest('.card, .tile, .paper, .modal, .hy-panel')).find(Boolean);
  if (under) under.animate([{ translate: '0 0' }, { translate: '1px 2px' }, { translate: '-1px -1px' }, { translate: '0 0' }], { duration: DUR.quick, easing: 'ease-out' });
}
