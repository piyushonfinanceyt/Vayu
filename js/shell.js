/* App chrome: the route table (single source for nav, More menu, bottom bar, palette and titles), the floating pill nav
   with priority+ overflow, the icon dock, the phone bottom bar, the live countdown pill, notifications and the profile menu. */
import { html, raw, esc, $, $$, plural, fmtDS, todayStr, diff, now, reducedMotion } from './util.js';
import { icon } from './icons.js';
import { menu, modal } from './components.js';
import { resolvedTheme, pref, setPrefs, PALETTES, palettePref } from './prefs.js';
import * as store from './store.js';
import * as sync from './sync.js';
import { errDue } from './drill.js';
import * as cddock from './cddock.js';

export const ROUTES = [
  { id: 'dashboard', title: 'Dashboard', short: 'Home', icon: 'dashboard', bb: 'home', group: 1 },
  { id: 'goals', title: 'Goals', short: 'Goals', icon: 'target', group: 1, sub: 'Goals, milestones and tasks' },
  { id: 'study-plan', title: 'Study Plan', short: 'Plan', icon: 'calcheck', group: 1, sub: 'All 110 days of the plan, one at a time' },
  { id: 'log', title: 'Daily Log', short: 'Log', icon: 'logbook', group: 1, sub: 'Your 10 PM log, quick entries through the day and recent history' },
  { id: 'subjects', title: 'Subjects', short: 'Subjects', icon: 'book', group: 1, sub: '105 chapters across the six papers' },
  { id: 'revision', title: 'Revision', short: 'Revision', icon: 'revision', group: 1, sub: 'R2 and R3 coverage and what to revise next' },
  { id: 'mocks', title: 'Mock Tests', short: 'Mocks', icon: 'mocks', group: 1, sub: '27 full papers, written by hand · all done by 19 Dec' },
  { id: 'checker', title: 'Paper Checker', short: 'Checker', icon: 'edit', group: 1, sub: 'Claude marks your written papers against the ICAI answers · the marks come back to Vayu and the Error Book' },
  { id: 'errors', title: 'Error Book', short: 'Errors', icon: 'alert', group: 1, sub: 'Every lost mark by paper and error type · review 20 minutes a day' },
  { id: 'notes', title: 'Notes', short: 'Notes', icon: 'notes', group: 1, examHide: true, sub: 'Notes and your formula sheet' },
  { id: 'habits', title: 'Habit Tracker', short: 'Habits', icon: 'habits', group: 1, examHide: true, sub: 'Daily habits, streaks and completion' },
  { id: 'journal', title: 'Journal', short: 'Journal', icon: 'journal', group: 2, sub: 'Mood, reflections and voice notes · one page a day' },
  { id: 'finance', title: 'Finance', short: 'Finance', icon: 'finance', group: 2, sub: 'Income, spending and savings' },
  { id: 'health', title: 'Health & Lifestyle', short: 'Health', icon: 'health', group: 2, sub: 'Running, workouts, steps, push-ups and meals' },
  { id: 'run-5k', title: '5K Run', short: '5K', icon: 'activity', group: 2, sub: '5 km in 30:00 on 28 Nov · plan, run log and progress' },
  { id: 'level', title: 'Level & Badges', short: 'Level', icon: 'award', group: 2, sub: 'Study streak, level, XP, badges and boss defeats' },
  { id: 'resources', title: 'Resources', short: 'Library', icon: 'folder', group: 2, sub: 'Links, books and study material' },
  { id: 'calendar', title: 'Calendar', short: 'Calendar', icon: 'calendar', group: 2, sub: 'Everything on your timeline' },
  { id: 'analytics', title: 'Analytics', short: 'Analytics', icon: 'analytics', group: 3, sub: 'Readiness, trends and consistency' },
  { id: 'tools', title: 'Tools', short: 'Tools', icon: 'tools', group: 3, sub: 'Focus timer, backup and restore' },
  { id: 'settings', title: 'Settings', short: 'Settings', icon: 'settings', group: 3, sub: 'Appearance, profile, devices, plan targets and your data' }
];
export const routeById = (id) => ROUTES.find((r) => r.id === id) || ROUTES[0];
const examOn = () => { const st = store.settings(); return !!st.examMode && todayStr() <= (st.examModeEnd || '2027-01-12'); };
export { errDue };

// ---------- your navigation (Settings → Navigation, saved on this device) ----------
// the computer's top tabs, in order (the rest are in More), and the phone's four bottom-bar shortcuts
const VALID = (id) => ROUTES.some((r) => r.id === id);
export const DEFAULT_TABS = ROUTES.filter((r) => r.group === 1).map((r) => r.id);
export const DEFAULT_BAR = ['dashboard', 'study-plan', 'mocks', 'revision'];
// a page added after you arranged your tabs joins them once, after the page it follows in ROUTES; then it's yours to move or drop
const NEW_TABS = ['checker'];
export function navTabs() {
  const t = (pref('navTabs') || []).filter((id, i, a) => VALID(id) && a.indexOf(id) === i), seen = pref('navSeen') || [], add = NEW_TABS.filter((id) => !seen.includes(id));
  if (add.length) {
    if (t.length) add.forEach((id) => { if (t.includes(id)) return; const k = ROUTES.findIndex((r) => r.id === id), j = k > 0 ? t.indexOf(ROUTES[k - 1].id) : -1; t.splice(j >= 0 ? j + 1 : t.length, 0, id); });
    setPrefs(t.length ? { navTabs: t, navSeen: seen.concat(add) } : { navSeen: seen.concat(add) });
  }
  return t.length ? t : DEFAULT_TABS.slice();
}
export function navBar() {
  const b = (pref('navBar') || []).filter((id, i, a) => VALID(id) && a.indexOf(id) === i);
  return b.length === 4 ? b : DEFAULT_BAR.slice();
}
const pillRoutes = () => navTabs().map(routeById).filter((r) => !(examOn() && r.examHide));
// the order pages slide in: the phone's bar or the computer's tabs first, then everything else
export function navOrder() {
  const first = matchMedia('(max-width: 767px)').matches ? navBar() : navTabs();
  return first.concat(ROUTES.map((r) => r.id).filter((id) => !first.includes(id)));
}

// Vayu: a V with arms raised in flight and a dot riding the wind above its right arm
const BRAND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 6l5.6 12 5.6-12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="19.7" cy="4.9" r="1.8" fill="currentColor"/></svg>';

let builtExam = null;
export function buildShell() {
  builtExam = examOn();
  $('#brand-mark').innerHTML = BRAND;
  const tabs = $('#tabs');
  tabs.innerHTML = '<span class="tab-ind" aria-hidden="true"></span>' +
    pillRoutes().map((r) => '<a class="tab" href="#/' + r.id + '" data-route="' + r.id + '">' + esc(r.title) + '<span class="count" data-count-for="' + r.id + '" hidden></span></a>').join('') +
    '<button type="button" class="tab more" data-act="more" aria-haspopup="menu" aria-expanded="false">More' + icon('chevD') + '</button>';
  $('#dock').innerHTML =
    '<button type="button" data-act="palette" data-tip="Search · Ctrl K" aria-label="Search and commands (Ctrl K)">' + icon('search') + '</button>' +
    '<button type="button" data-act="quicklog" data-hold="quick" data-tip="Quick log · L · right-click for more" aria-label="Quick log (L). Right-click or hold for more quick actions">' + icon('plus') + '</button>' +
    '<button type="button" data-act="timer" data-tip="Focus timer" aria-label="Focus timer" id="dock-timer">' + icon('timer') + '</button>' +
    '<button type="button" data-act="hyper" data-tip="Hyper study · H" aria-label="Hyper study mode (H)" aria-keyshortcuts="H P">' + icon('maximize') + '</button>' +
    '<button type="button" data-act="go-errors" data-tip="Error Book" aria-label="Error Book" id="dock-errors">' + icon('alert') + '</button>' +
    '<hr>' +
    '<button type="button" data-act="theme" data-tip="Theme · T" aria-label="Switch theme (T)" id="dock-theme"></button>';
  const B = navBar();
  $('#bottombar').innerHTML = bb(B[0]) + bb(B[1]) +
    '<button type="button" class="bb-add" data-act="quicklog" data-hold="quick" aria-label="Quick log. Press and hold for more quick actions">' + icon('plus') + '</button>' +
    bb(B[2]) + bb(B[3]) +
    '<button type="button" class="bb-item" data-act="more-sheet" aria-label="All sections">' + icon('menu') + '<span>More</span></button>';
}
const bb = (id) => { const r = routeById(id); return '<a class="bb-item" href="#/' + r.id + '" data-route="' + r.id + '"><span class="bb-ic">' + icon(r.bb || r.icon) + '<span class="bb-n" data-count-for="' + r.id + '" hidden></span></span><span>' + esc(r.short || r.title) + '</span></a>'; };

let lastRoute = 'dashboard';
export function updateShell(M, routeId) {
  lastRoute = routeId;
  if (routeId !== 'dashboard') cddock.leave();   // the countdown docks in the top bar only on the Dashboard
  if (examOn() !== builtExam) buildShell();   // exam mode moved tabs between the bar and More
  $$('[data-route]').forEach((a) => { const on = a.dataset.route === routeId; if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const more = $('#tabs .more');
  const inMore = !pillRoutes().some((r) => r.id === routeId) || ($('#tabs [data-route="' + routeId + '"]') || {}).classList?.contains('is-overflow');
  if (more) { if (inMore) more.setAttribute('aria-current', 'page'); else more.removeAttribute('aria-current'); }
  const bm = $('#bottombar [data-act="more-sheet"]');
  if (bm) { if (navBar().includes(routeId)) bm.removeAttribute('aria-current'); else bm.setAttribute('aria-current', 'page'); }
  // counts on tabs and bottom-bar shortcuts: overdue chapters, mocks waiting for marks, mistakes due
  const setCount = (id, n) => $$('[data-count-for="' + id + '"]').forEach((el) => { el.hidden = !n; el.textContent = n || ''; });
  setCount('subjects', M.overdueCount);
  setCount('mocks', M.mocks.filter((m) => m.status === 'missed' || (m.status === 'today')).length);
  const due = store.list('errors').filter((e) => errDue(e, M.t)).length;
  setCount('errors', due);
  const db = $('#dock-errors');
  if (db) db.innerHTML = String(icon('alert')) + (due ? '<span class="badge">' + due + '</span>' : '');
  // live countdown pill
  const live = $('#live'), ms = M.examAt - now(), d = M.daysToExam();
  // the number on its own (the Dashboard's countdown lands on it, cddock.js) and a short form for a phone's top bar
  const hrs = Math.ceil(ms / 36e5), part = (n, rest, s) => '<b class="lv-n">' + n + '</b><span class="lv-t">' + esc(rest) + '</span><span class="lv-s" aria-hidden="true">' + s + '</span>';
  live.innerHTML = '<i aria-hidden="true"></i>' + (d >= 1 ? part(d, ' ' + (d === 1 ? 'day' : 'days') + ' to P1', 'd') : ms > 0 ? part(hrs, ' h to P1', 'h') : '<span class="lv-t">' + (M.t <= '2027-01-12' ? 'Exams under way' : 'Exams done') + '</span><span class="lv-s" aria-hidden="true">Exams</span>');
  live.setAttribute('aria-label', d > 0 ? d + ' days to Paper 1 on ' + fmtDS(M.st.examDate) : 'Exam window');
  // bell + avatar + theme
  const n = M.notifications.length, bell = $('#bell');
  bell.innerHTML = String(icon('bell')) + (n ? '<span class="dot" aria-hidden="true"></span>' : '');
  bell.setAttribute('aria-label', 'Notifications' + (n ? ' (' + n + ')' : ''));
  $('#avatar').textContent = (M.st.player || 'P').trim().charAt(0).toUpperCase();
  const th = $('#dock-theme');
  if (th) { th.innerHTML = String(icon(resolvedTheme() === 'dark' ? 'sun' : 'moon')); th.dataset.tip = (resolvedTheme() === 'dark' ? 'Light' : 'Dark') + ' theme · T'; }
  layoutTabs();
}

// priority+: Group 1 tabs that don't fit at this width move into More
export function layoutTabs() {
  const tabs = $('#tabs'); if (!tabs || getComputedStyle(tabs).display === 'none') return;
  const items = $$('.tab[data-route]', tabs), more = $('.tab.more', tabs), bar = $('#topbar');
  items.forEach((t) => t.classList.remove('is-overflow'));
  const avail = bar.clientWidth - $('.brand', bar).offsetWidth - $('.top-right', bar).offsetWidth - 20 - 10 - more.offsetWidth;
  let used = 0;
  items.forEach((t) => { used += t.offsetWidth; if (used > avail) t.classList.add('is-overflow'); });
  // keep the active tab visible when it fits by giving up an earlier one
  const active = items.find((t) => t.dataset.route === lastRoute);
  if (active && active.classList.contains('is-overflow')) { const vis = items.filter((t) => !t.classList.contains('is-overflow')); if (vis.length > 1) { vis[vis.length - 1].classList.add('is-overflow'); active.classList.remove('is-overflow'); } }
  placeIndicator();
}
export function placeIndicator() {
  const tabs = $('#tabs'), ind = $('.tab-ind', tabs); if (!ind) return;
  const target = $('.tab[aria-current="page"]:not(.is-overflow)', tabs);
  if (!target) { ind.classList.remove('on'); return; }
  ind.style.width = target.offsetWidth + 'px';
  ind.style.transform = 'translateX(' + target.offsetLeft + 'px)';
  ind.classList.add('on');
}

// ---------- menus ----------
// everything not showing in the top bar: tabs you left out, tabs that don't fit at this width, exam-mode tabs
export function moreMenu(anchor) {
  const shown = $$('#tabs .tab[data-route]:not(.is-overflow)').map((t) => t.dataset.route);
  const rest = ROUTES.filter((r) => !shown.includes(r.id));
  const sec = (title, list) => list.length ? '<section><h4>' + esc(title) + '</h4>' + list.map((r) => '<a class="mi" href="#/' + r.id + '"' + (r.id === lastRoute ? ' aria-current="page"' : '') + '>' + icon(r.icon) + '<span class="grow">' + esc(r.title) + '</span></a>').join('') + '</section>' : '';
  menu(anchor, [], { cls: 'more-pop', align: 'end', html: '<div class="more-grid">' + sec('Study', rest.filter((r) => r.group === 1)) + sec('Life', rest.filter((r) => r.group === 2)) + sec('Insight and system', rest.filter((r) => r.group === 3)) + '</div>' });
}
// hold the + (or right-click it): the quick actions
export function quickMenu(anchor, acts) {
  menu(anchor, [
    { heading: 'Quick actions' },
    { label: 'What now?', hint: 'The best thing to do right now', icon: 'zap', fn: acts.now },
    { label: 'Fill in the 10 PM log', hint: 'Quick log', icon: 'logbook', fn: acts.log },
    { label: 'Start deep focus', hint: 'One paper, one chapter or general', icon: 'target', fn: acts.focus },
    { label: 'Enter mock marks', hint: 'Mock Tests', icon: 'mocks', fn: acts.marks },
    { label: 'Log a lost mark', hint: 'Error Book', icon: 'alert', fn: acts.mistake },
    { label: 'Make a flashcard', hint: 'Revision', icon: 'bookmark', fn: acts.card },
    acts.hyper ? { label: 'Hyper study mode', hint: 'Timer, subjects, today, days left', icon: 'maximize', kbd: 'H', fn: acts.hyper } : null,
    acts.brief ? { label: 'Brief me', hint: 'Today, read out loud', icon: 'volume', kbd: 'V', fn: acts.brief } : null,
    acts.ask ? { label: 'Ask Vayu', hint: 'Ask, quiz me, start a session', icon: 'message', kbd: 'A', fn: acts.ask } : null
  ].filter(Boolean), { cls: 'quick-pop', align: 'end' });
}
export function moreSheet(actions) {
  const sheet = document.createElement('div');
  const scrim = document.createElement('div');
  scrim.className = 'scrim'; scrim.style.background = 'rgba(12,12,11,.42)';
  const grp = (title, list) => '<h4>' + esc(title) + '</h4><div class="sheet-grid">' + list.map((r) => '<a href="#/' + r.id + '"' + (r.id === lastRoute ? ' aria-current="page"' : '') + '>' + icon(r.icon) + '<span>' + esc(r.title) + '</span></a>').join('') + '</div>';
  sheet.className = 'sheet';
  sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', 'All sections');
  sheet.innerHTML = grp('Study', ROUTES.filter((r) => r.group === 1)) + grp('Life', ROUTES.filter((r) => r.group === 2)) + grp('Insight and system', ROUTES.filter((r) => r.group === 3)) +
    '<h4>Tools</h4><div class="sheet-grid"><button type="button" data-sheet="palette">' + icon('search') + '<span>Search</span></button><button type="button" data-sheet="timer">' + icon('timer') + '<span>Focus timer</span></button><button type="button" data-sheet="hyper">' + icon('maximize') + '<span>Hyper study</span></button><button type="button" data-sheet="theme">' + icon(resolvedTheme() === 'dark' ? 'sun' : 'moon') + '<span>' + (resolvedTheme() === 'dark' ? 'Light' : 'Dark') + ' theme</span></button>' +
    (actions.colours ? '<button type="button" data-sheet="colours">' + icon('palette') + '<span>Colour theme</span></button>' : '') + '</div>';
  // it slides back down the way it came (css/shell.css .sheet.out) while the dimming fades; at once with reduce motion
  const back = document.activeElement;
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    document.body.classList.remove('modal-open');
    const gone = () => { sheet.remove(); scrim.remove(); };
    if (reducedMotion()) gone();
    else { [sheet, scrim].forEach((el) => { el.classList.add('out'); el.style.pointerEvents = 'none'; el.setAttribute('aria-hidden', 'true'); }); setTimeout(gone, 220); }
    const a = document.activeElement;   // focus goes back to the More button unless something else already took it
    if (back && back.isConnected && (!a || a === document.body || sheet.contains(a))) { try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
  };
  scrim.addEventListener('click', close);
  sheet.addEventListener('click', (e) => { if (e.target.closest('a')) close(); const b = e.target.closest('[data-sheet]'); if (b && actions[b.dataset.sheet]) { close(); actions[b.dataset.sheet](); } });
  sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.body.append(scrim, sheet);
  document.body.classList.add('modal-open');
  const f = $('[aria-current="page"], a', sheet); if (f) f.focus();
}
export function notifications(anchor, M) {
  const items = M.notifications.map((x) => ({ label: x.title, hint: x.body, icon: x.icon, href: x.href }));
  const st = store.saveStatus();
  if (st.kind === 'memory') items.push({ label: 'Storage is blocked', hint: 'Changes won’t survive a reload · download a backup', icon: 'alert', href: '#/tools' });
  if (sync.connected() && sync.state.error && sync.state.kind !== 'offline') items.push({ label: 'Sync needs attention', hint: sync.state.error, icon: 'alert', href: '#/settings' });
  if (!items.length) items.push({ label: 'You’re all caught up', hint: 'Nothing needs your attention right now', icon: 'checkCircle', fn: () => {} });
  menu(anchor, [{ heading: 'Notifications' }].concat(items), { align: 'end', cls: 'notif-pop' });
}
export function profileMenu(anchor, M, actions) {
  menu(anchor, [
    { heading: (M.st.player || 'You') + ' · ' + (M.st.subtitle || '') },
    { label: 'Level ' + M.level + ' · ' + String(M.rank ? M.rank.name : '').replace(/^\S+\s/, ''), hint: M.xp.toLocaleString('en-IN') + ' XP · ' + M.badgeCount + ' of ' + M.badges.length + ' badges', icon: 'award', href: '#/level' },
    '-',
    { label: 'Settings', icon: 'settings', href: '#/settings' },
    { label: 'Backup and restore', icon: 'database', href: '#/tools' },
    actions.install ? { label: 'Install the app', hint: 'Opens offline, from your home screen', icon: 'install', fn: actions.install } : null,
    { label: 'Keyboard shortcuts', icon: 'keyboard', kbd: '?', fn: actions.shortcuts },
    '-',
    { label: (resolvedTheme() === 'dark' ? 'Light' : 'Dark') + ' theme', icon: resolvedTheme() === 'dark' ? 'sun' : 'moon', kbd: 'T', fn: actions.theme },
    actions.colours ? { label: 'Colour theme', hint: ((PALETTES.find((p) => p.id === palettePref()) || {}).name || 'Vayu') + ' · ' + PALETTES.length + ' to choose from', icon: 'palette', fn: actions.colours } : null,
    actions.voice ? { label: actions.voice.on ? 'Turn the voice off' : 'Turn the voice on', hint: 'Greeting, praise and the daily briefing', icon: actions.voice.on ? 'volumeX' : 'volume', fn: actions.voice.fn } : null
  ].filter(Boolean), { align: 'end' });
}
export function shortcutsHelp() {
  const row = (k, t) => '<li class="between" style="padding:8px 0;border-top:1px solid var(--line)"><span>' + esc(t) + '</span><span class="row" style="gap:4px">' + k.map((x) => '<span class="kbd">' + esc(x) + '</span>').join('') + '</span></li>';
  modal({ title: 'Keyboard shortcuts', body: raw('<ul>' + [
    [['Ctrl', 'K'], 'Search and commands'], [['/'], 'Search'], [['L'], 'Quick log for today'], [['T'], 'Switch light / dark theme'],
    [['H'], 'Hyper study mode (P works too; again or Esc to leave)'], [['Space'], 'Start or pause the timer in Hyper study'], [['F'], 'Full screen in Hyper study'], [['B'], '5-minute break in Hyper study'],[['V'], 'Brief me about today (again to stop)'], [['A'], 'Ask Vayu: ask, quiz me, start a session'],
    [['G', 'D'], 'Go to Dashboard'], [['G', 'P'], 'Go to Study Plan'], [['G', 'L'], 'Go to Daily Log'], [['G', 'M'], 'Go to Mock Tests'], [['G', 'S'], 'Go to Subjects'],
    [['['], 'Previous day (Plan, Log)'], [[']'], 'Next day (Plan, Log)'], [['←', '→'], 'Step through chart points'], [['Esc'], 'Close'], [['?'], 'This list']
  ].map((x) => row(x[0], x[1])).join('') + '</ul>') });
}
export { html };
