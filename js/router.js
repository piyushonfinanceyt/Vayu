/* Hash router: #/route?key=value. Views are ES modules loaded on first visit (and prefetched when idle).
   Rendering keeps the field you are typing in, its caret, the scroll position and open <details>;
   entering a tab slides it in from the side you're moving towards in your tab order (View Transitions where
   supported), plays the enter animations once, and eases in the cards below the fold as they scroll into view.
   A redraw of the same page keeps things moving rather than jumping (fx.js): a selected pill slides to its new
   option, list items glide to their new places, chart bars ease to their new values, scrolled boxes stay put.
   Long pages get the jump bar (jump.js). */
import { $, $$, esc, raw, reducedMotion, fmtLong, todayStr, asOf } from './util.js';
import { icon } from './icons.js';
import { model } from './model.js';
import { closeMenu, countUp } from './components.js';
import { resetSpecs, drawAll } from './charts.js';
import { ROUTES, routeById, updateShell, navOrder } from './shell.js';
import { setPref } from './prefs.js';
import * as jump from './jump.js';
import * as live from './live.js';
import * as fx from './fx.js';

const VIEWS = {
  dashboard: () => import('./views/dashboard.js'),
  'study-plan': () => import('./views/study-plan.js'),
  log: () => import('./views/daily-log.js'),
  mocks: () => import('./views/mocks.js'),
  checker: () => import('./views/checker.js'),
  subjects: () => import('./views/subjects.js'),
  revision: () => import('./views/revision.js'),
  errors: () => import('./views/errors.js'),
  goals: () => import('./views/goals.js'),
  habits: () => import('./views/habits.js'),
  level: () => import('./views/level.js'),
  'run-5k': () => import('./views/run-5k.js'),
  analytics: () => import('./views/analytics.js'),
  notes: () => import('./views/notes.js'),
  journal: () => import('./views/journal.js'),
  finance: () => import('./views/finance.js'),
  health: () => import('./views/health.js'),
  resources: () => import('./views/resources.js'),
  calendar: () => import('./views/calendar.js'),
  tools: () => import('./views/tools.js'),
  settings: () => import('./views/settings.js')
};
const NEXT = {};
const cache = {};
let cur = { id: null, q: {} }, view = null, rendered = false, renderSeq = 0, dir = '', navTr = null;
export const current = () => cur;
export const currentView = () => view;

// ---------- morph: one element travels to the page a link opens (View Transitions) ----------
// A link inside an element marked data-morph="key" carries that element across: it grows or shrinks into the element
// with the same data-morph on the new page (a paper's row into its tile on Subjects, a full paper into its card on
// Mock Tests, a day into that day's header). A link can name what travels with data-morph-from="key" instead, for a
// link that sits outside it (the page's own buttons). With nothing to land on, it fades with the page.
let morph = null;
document.addEventListener('click', (e) => {
  const a = e.target && e.target.closest ? e.target.closest('a[href^="#/"]') : null;
  let src = null;
  if (a) { try { src = a.dataset.morphFrom ? document.querySelector('[data-morph="' + CSS.escape(a.dataset.morphFrom) + '"]') : a.closest('[data-morph]'); } catch (x) { src = null; } }
  morph = src ? { key: src.dataset.morph, el: src, t: Date.now() } : null;
}, true);
// the landing element in view: just under the top bar when it's down the page
function land(to) {
  const r = to.getBoundingClientRect();
  if (r.top >= 70 && r.bottom <= innerHeight) return;
  window.scrollTo(0, Math.max(0, r.top + window.scrollY - Math.max(96, (innerHeight - r.height) / 3)));
}

export function parseHash() {
  const h = (location.hash || '').replace(/^#\/?/, '');
  const qi = h.indexOf('?'), qs = qi >= 0 ? h.slice(qi + 1) : '';
  let path = qi >= 0 ? h.slice(0, qi) : h;
  if (path === 'winter-arc') path = 'level';   // old links and bookmarks: the Winter Arc tab became Level & Badges
  const q = {};
  qs.split('&').forEach((p) => { if (!p) return; const i = p.indexOf('='); q[decodeURIComponent(i >= 0 ? p.slice(0, i) : p)] = decodeURIComponent(i >= 0 ? p.slice(i + 1) : ''); });
  return { id: ROUTES.some((r) => r.id === path) ? path : 'dashboard', q };
}
export const go = (hash) => { if (location.hash === hash) onRoute(); else location.hash = hash; };

function placeholder(id) {
  const r = routeById(id), n = NEXT[id] || 3;
  return {
    render: () => raw('<section class="card coming">' + icon(r.icon) + '<div><h2 style="font-size:18px">' + esc(r.title) + ' arrives in build ' + n + ' of 3</h2><p class="muted" style="margin-top:6px;max-width:52ch">Everything you log today is already saved on this device and will appear here when this tab is built.</p></div><div class="row wrap" style="justify-content:center"><a class="btn primary" href="#/dashboard">' + icon('dashboard') + 'Dashboard</a><a class="btn" href="#/log">' + icon('logbook') + 'Daily Log</a></div></section>')
  };
}
async function load(id) {
  if (!VIEWS[id]) return placeholder(id);
  if (!cache[id]) cache[id] = (await VIEWS[id]()).default;
  return cache[id];
}
export function prefetch() { Object.keys(VIEWS).forEach((k) => { if (!cache[k]) VIEWS[k]().then((m) => { cache[k] = m.default; }).catch(() => {}); }); }

export async function onRoute() {
  const r = parseHash(), changed = r.id !== cur.id;
  if (changed && cur.id) { const o = navOrder(), a = o.indexOf(cur.id), b = o.indexOf(r.id); dir = b > a ? 'fwd' : 'back'; } else dir = '';
  // Back (or Forward, or a reload) to a page you've been on: back to where you were on it, not the top
  const st = history.state, back = changed && st && typeof st.y === 'number' && st.h === location.hash ? st.y : null;
  restoreY = back;
  cur = r;
  closeMenu();
  view = await load(r.id);
  if (view.enter) view.enter(r.q);
  render(changed ? 'enter' : 'query');
  // (a new page starts at the top: render does that once the old page has been captured for its exit)
  if (changed) { const m = $('#main'); try { m.focus({ preventScroll: true }); } catch (e) { m.focus(); } }
  setPref('lastRoute', r.id);
}

// ---------- where you were on each page: kept in that page's history entry, saved once scrolling stops ----------
let restoreY = null, saveT = 0;
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.addEventListener('scroll', () => {
  const h = location.hash;
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    if (location.hash !== h) return;   // already on another page
    try { history.replaceState(Object.assign({}, history.state, { y: Math.round(window.scrollY), h }), ''); } catch (e) { /* too many calls in a row */ }
  }, 250);
}, { passive: true });

// a day-by-day page stepping (swipe, [ or ]): the next draw slides in from that side
let slideNext = '', slideT = 0;
export function nudge(d) { slideNext = d > 0 ? 'fwd' : 'back'; clearTimeout(slideT); slideT = setTimeout(() => { slideNext = ''; }, 800); }

// keep the field being typed in: the live element is moved into the new markup
function withFocus(fn) {
  const a = document.activeElement, main = $('#main');
  const id = a && a !== document.body && main.contains(a) ? a.id : '';
  const isField = !!(id && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'file');
  let s = null, e = null;
  if (isField) { try { if (typeof a.selectionStart === 'number') { s = a.selectionStart; e = a.selectionEnd; } } catch (x) { /* not a text field */ } }
  fn();
  if (!id) return;
  const n = document.getElementById(id);
  if (!n) return;
  if (isField && n !== a) {
    n.replaceWith(a);
    try { a.focus({ preventScroll: true }); } catch (x) { a.focus(); }
    try { if (s != null) a.setSelectionRange(s, e); } catch (x) { /* number inputs */ }
  } else if (n !== document.activeElement) { try { n.focus({ preventScroll: true }); } catch (x) { /* gone */ } }
}

function head(M, r, h) {
  const asof = asOf() ? '<p class="asof">' + icon('clock') + '<span>Viewing as ' + esc(fmtLong(todayStr())) + '</span><a href="' + esc(location.pathname) + location.hash + '">Back to today</a></p>' : '';
  return asof + '<div class="page-head"><div class="grow">' + (h.eyebrow ? '<p class="eyebrow">' + String(h.eyebrow) + '</p>' : '') +
    '<h1>' + String(h.title || esc(r.title)) + '</h1>' + (h.sub !== undefined ? (h.sub ? '<p class="page-sub">' + String(h.sub) + '</p>' : '') : r.sub ? '<p class="page-sub">' + esc(r.sub) + '</p>' : '') + '</div>' +
    (h.actions ? '<div class="page-actions">' + String(h.actions) + '</div>' : '') + '</div>';
}

// cards below the fold ease in as they scroll into view (page entry only; never with reduced motion)
let reveal = null;
function revealBelowFold(page) {
  if (reveal) { reveal.disconnect(); reveal = null; }
  if (reducedMotion() || !('IntersectionObserver' in window)) return;
  const sel = '.card, .tiles, .meters, .dsum, .band-h, .notice';
  // positions from the top of the page: entering a tab always starts at the top
  const els = $$(sel, page).filter((el) => !el.parentElement.closest(sel) && el.getBoundingClientRect().top + window.scrollY > innerHeight - 24);
  if (!els.length) return;
  els.forEach((el) => el.classList.add('rv'));
  let batch = 0, batchT = 0;
  reveal = new IntersectionObserver((ents) => {
    ents.forEach((en) => {
      if (!en.isIntersecting) return;
      reveal.unobserve(en.target);
      en.target.style.transitionDelay = Math.min(batch++, 4) * 60 + 'ms';
      en.target.classList.add('rv-in');
    });
    clearTimeout(batchT); batchT = setTimeout(() => { batch = 0; }, 120);
  }, { rootMargin: '0px 0px -6% 0px' });
  els.forEach((el) => reveal.observe(el));
}

export function render(mode) {
  if (!view) return;
  const M = model(), r = routeById(cur.id), enter = mode === 'enter';
  // (not while a theme change is revealing itself: that one is a whole-page picture of its own, fx.js)
  const vt = enter && rendered && !!document.startViewTransition && !reducedMotion() && !document.hidden && !document.documentElement.classList.contains('vt-theme');
  resetSpecs();
  const body = String(view.render(M, cur.q));
  // without View Transitions the page itself slides in from the side you're moving towards
  let slide = enter && !vt && dir && rendered && !reducedMotion() ? ' slide-' + dir : '';
  if (!enter && slideNext) { if (!reducedMotion()) slide = ' slide-' + slideNext; slideNext = ''; }
  const ry = enter ? restoreY : null; if (enter) restoreY = null;
  // numbers and bars move from old to new only when something changed on this page (live.js), never on a slide
  const liveOn = mode === 'update' && !slide;
  const markup = head(M, r, view.head ? view.head(M, cur.q) : {}) + '<div class="page' + (enter ? ' anim' : '') + slide + '" data-view="' + r.id + '">' + body + '</div>';
  const main = $('#main'), y = window.scrollY, token = ++renderSeq;
  // the element travelling to this page, when a link carried one (only with a View Transition)
  const mv = vt && morph && Date.now() - morph.t < 1500 && morph.el.isConnected ? morph : null;
  if (enter) morph = null;
  let applied = false, landed = null;
  const apply = () => {
    if (applied || token !== renderSeq) return;
    applied = true;
    const before = liveOn ? live.snap(main) : null;
    // a redraw of the same page (fx.js): selected pills slide, list items glide, chart bars settle, scrolled boxes keep their place
    const kept = !enter && !slide ? fx.snapshot(main) : null;
    withFocus(() => { main.innerHTML = markup; });
    if (enter && ry == null) window.scrollTo(0, 0);
    const page = $('.page', main);
    if (enter) countUp(main);
    drawAll(main, enter);
    if (enter) fx.entrance(main);
    if (before) live.play(main, before); else live.reset();
    if (view.after) { try { view.after(page, M, cur.q, enter); } catch (e) { console.error(e); } }
    try { jump.build(main, r.id); } catch (e) { console.error(e); }
    if (enter && ry == null) revealBelowFold(page);   // coming back mid-page, everything is already in place
    updateShell(M, r.id);
    document.title = (r.id === 'dashboard' ? '' : r.title + ' · ') + 'Vayu';
    if (!enter && window.scrollY !== y) window.scrollTo(0, y);
    if (ry != null) window.scrollTo(0, Math.min(ry, document.documentElement.scrollHeight - innerHeight));   // last, once the page is complete
    if (kept) fx.settle(main, kept);   // measured once the page is complete and back where it was
    if (mv) {
      let to = null;
      try { to = main.querySelector('[data-morph="' + CSS.escape(mv.key) + '"]'); } catch (e) { to = null; }
      if (to) { land(to); to.style.viewTransitionName = 'morph'; landed = to; }
    }
  };
  if (vt) {
    try {
      const html = document.documentElement;
      html.dataset.nav = dir || 'none';
      if (mv) mv.el.style.viewTransitionName = 'morph';
      const tr = document.startViewTransition(apply);
      // a skipped or aborted transition (newer navigation, hidden window) must never leave the old page on screen
      [tr.ready, tr.finished].forEach((p) => p && p.catch(() => {}));
      // while the page slides in, a theme change is instant (fx.themeSwap)
      html.classList.add('vt-nav');
      const navOff = () => { if (tr === navTr) { navTr = null; html.classList.remove('vt-nav'); } };
      navTr = tr;
      tr.finished.catch(() => {}).then(navOff);
      setTimeout(navOff, 1500);
      if (mv) {
        // names come off when it ends, and in any case soon after: a name left behind would stop the next transition
        const off = () => { mv.el.style.viewTransitionName = ''; if (landed) landed.style.viewTransitionName = ''; };
        tr.finished.catch(() => {}).then(off);
        setTimeout(off, 1400);
      }
      if (tr.updateCallbackDone) tr.updateCallbackDone.catch(() => apply());
      setTimeout(apply, 400);
    } catch (e) { apply(); }
  } else apply();
  rendered = true;
}
let rq = 0, rqT = 0;
export function renderSoon() {
  if (rq) return;
  const run = () => { if (!rq) return; cancelAnimationFrame(rq); clearTimeout(rqT); rq = 0; render('update'); };
  rq = requestAnimationFrame(run) || 1;
  rqT = setTimeout(run, 120);
}
