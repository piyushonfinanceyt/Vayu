/* Per-device conveniences (theme, colour theme, filters, folded groups, last tab) in localStorage.
   Every access is wrapped: in a private window or with storage blocked it quietly falls back to memory. */
const KEY = 'fc.prefs';
let P = {};
try { P = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { P = {}; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* memory only */ } };

export const prefs = () => P;
export const pref = (k, d) => (P[k] === undefined ? d : P[k]);
export function setPref(k, v) { P[k] = v; save(); }
export function setPrefs(o) { Object.assign(P, o); save(); }
export function isOpen(key, dflt) { const o = P.open || {}; return o[key] === undefined ? !!dflt : !!o[key]; }
export function setOpen(key, v) { P.open = Object.assign({}, P.open, { [key]: v }); save(); }

// ---------- theme: 'system' | 'light' | 'dark' ----------
const mq = (() => { try { return matchMedia('(prefers-color-scheme: dark)'); } catch (e) { return null; } })();
export const themePref = () => (P.theme === 'light' || P.theme === 'dark' ? P.theme : 'system');
// Dawn to night: the phase of the day (keep in step with the boot script in index.html)
export const phaseAt = (h) => (h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'evening' : 'night');
const phaseNow = () => phaseAt(new Date().getHours());
// with Dawn to night and the theme on System, the clock decides: dark from 8 PM to 5 AM
export const resolvedTheme = () => {
  const t = themePref();
  if (t !== 'system') return t;
  if (palettePref() === 'dawn') return phaseNow() === 'night' ? 'dark' : 'light';
  return mq && mq.matches ? 'dark' : 'light';
};
// colour themes: tokens.css holds each one's light and dark colours; these are the browser-bar colours and the swatches
export const PALETTES = [
  { id: 'vayu', name: 'Vayu', sub: 'Sea-teal and ink', light: '#edece6', dark: '#0c0c0b', swatch: ['#14393a', '#edece6', '#121211'] },
  { id: 'summer', name: 'Summer', sub: 'Aqua, peach and coral', light: '#ffe2af', dark: '#0e1f20', swatch: ['#79c9c5', '#ffe2af', '#f96e5b'] },
  { id: 'orchid', name: 'Orchid', sub: 'Wine, vanilla and coral', light: '#fffbe3', dark: '#1b1017', swatch: ['#6a425c', '#fffbe3', '#ffa9a9'] },
  { id: 'granite', name: 'Granite', sub: 'Pink, buttercream and blue', light: '#fff1db', dark: '#13172a', swatch: ['#ef5a6f', '#fff1db', '#536493'] },
  { id: 'hall', name: 'Exam hall board', sub: 'Graphite and amber, flip-board countdown', light: '#e9e7e2', dark: '#0f1113', swatch: ['#17191c', '#e9e7e2', '#f2a33a'] },
  { id: 'dawn', name: 'Dawn to night', sub: 'Follows the clock: sand, white, dusk, night', light: '#f6ebdd', dark: '#12152a', swatch: ['#f6ebdd', '#ebe8f4', '#232a4a'] },
  // themes with motion of their own (views.css): the red pen, the journey arc and snow, the wind
  { id: 'ledger', name: 'Ledger', sub: 'Account-book paper, green ink, red pen', light: '#f3efe2', dark: '#0f1612', swatch: ['#1f4d3a', '#f3efe2', '#b3261e'] },
  { id: 'winter', name: 'Winter Arc', sub: 'Ice and navy, snow and a journey arc', light: '#e9eff5', dark: '#0a1019', swatch: ['#0f2440', '#e9eff5', '#2b6cb0'] },
  { id: 'monsoon', name: 'Monsoon', sub: 'Rain slate and wet leaf, with flowing wind', light: '#e6e9e7', dark: '#0d1112', swatch: ['#3a4a55', '#e6e9e7', '#2f6b4f'] }
];
// the browser bar under Dawn to night: the page colour of the phase
const DAWN_BAR = { morning: ['#f6ebdd', '#1a140f'], day: ['#f4f4f0', '#0e1413'], evening: ['#ebe8f4', '#12152a'], night: ['#dfe1ea', '#08090f'] };
export const palettePref = () => (PALETTES.some((p) => p.id === P.palette) ? P.palette : 'vayu');
// the board's figures (IBM Plex Mono) load only when that theme is on; the service worker keeps them for offline
const HALL_FONT = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&display=swap';
function needFont(id) {
  if (id !== 'hall' || document.getElementById('font-hall')) return;
  const l = document.createElement('link');
  l.id = 'font-hall'; l.rel = 'stylesheet'; l.href = HALL_FONT;
  document.head.appendChild(l);
}
let phase = '';
export function applyTheme() {
  const t = resolvedTheme(), id = palettePref(), root = document.documentElement;
  phase = phaseNow();
  root.setAttribute('data-theme', t);
  if (id === 'vayu') root.removeAttribute('data-palette'); else root.setAttribute('data-palette', id);
  if (id === 'dawn') root.setAttribute('data-phase', phase); else root.removeAttribute('data-phase');
  needFont(id);
  const meta = document.querySelector('meta[name="theme-color"]'), p = PALETTES.find((x) => x.id === id);
  if (meta) meta.setAttribute('content', id === 'dawn' ? DAWN_BAR[phase][t === 'dark' ? 1 : 0] : t === 'dark' ? p.dark : p.light);
}
// called every second: under Dawn to night, a new phase repaints (true when it did, so charts can redraw)
export function tickPhase() {
  if (palettePref() !== 'dawn' || phaseNow() === phase) return false;
  applyTheme();
  return true;
}
export function setTheme(t) { setPref('theme', t); applyTheme(); }
export function setPalette(id) { setPref('palette', id); applyTheme(); }
export function onSystemTheme(fn) { if (mq && mq.addEventListener) mq.addEventListener('change', () => { if (themePref() === 'system') { applyTheme(); fn(); } }); }
