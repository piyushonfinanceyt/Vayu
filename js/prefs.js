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
// colour themes: tokens.css holds each one's light and dark colours; these are the browser-bar colours, the swatches,
// the group the theme picker files it under ('calm': colour only · 'motion': a look and motion of its own · 'special':
// works differently) and the six colours the picker draws its small preview from, in light and in dark.
const pv = (bg, surface, ink, hero, onHero, brand) => ({ bg, surface, ink, hero, onHero, brand });
export const PALETTE_GROUPS = [['calm', 'Calm colours'], ['motion', 'With motion'], ['special', 'Special']];
export const PALETTES = [
  { id: 'vayu', group: 'calm', name: 'Vayu', sub: 'Sea-teal and ink', light: '#edece6', dark: '#0c0c0b', swatch: ['#14393a', '#edece6', '#121211'],
    preview: { light: pv('#edece6', '#ffffff', '#111110', '#121211', '#f4f3ee', '#14393a'), dark: pv('#0c0c0b', '#171716', '#f1f0eb', '#f1f0eb', '#121211', '#1f5052') } },
  { id: 'summer', group: 'calm', name: 'Summer', sub: 'Aqua, peach and coral', light: '#ffe2af', dark: '#0e1f20', swatch: ['#79c9c5', '#ffe2af', '#f96e5b'],
    preview: { light: pv('#ffe2af', '#fff9ec', '#2a1a10', '#79c9c5', '#0c3331', '#f96e5b'), dark: pv('#0e1f20', '#152b2c', '#fff1d9', '#ffe2af', '#2a1a10', '#f96e5b') } },
  { id: 'orchid', group: 'calm', name: 'Orchid', sub: 'Wine, vanilla and coral', light: '#fffbe3', dark: '#1b1017', swatch: ['#6a425c', '#fffbe3', '#ffa9a9'],
    preview: { light: pv('#fffbe3', '#ffffff', '#2c1a26', '#6a425c', '#fffbe3', '#ffa9a9'), dark: pv('#1b1017', '#281923', '#fffbe3', '#fffbe3', '#3a2232', '#ffa9a9') } },
  { id: 'granite', group: 'calm', name: 'Granite', sub: 'Pink, buttercream and blue', light: '#fff1db', dark: '#13172a', swatch: ['#ef5a6f', '#fff1db', '#536493'],
    preview: { light: pv('#fff1db', '#fffbf3', '#1d2338', '#536493', '#fffcf5', '#ef5a6f'), dark: pv('#13172a', '#1d2237', '#fff1db', '#fff1db', '#1c2238', '#ef5a6f') } },
  { id: 'hall', group: 'special', name: 'Exam hall board', sub: 'Graphite and amber, flip-board countdown', light: '#e9e7e2', dark: '#0f1113', swatch: ['#17191c', '#e9e7e2', '#f2a33a'],
    preview: { light: pv('#e9e7e2', '#f7f6f3', '#16181b', '#17191c', '#f5f1e8', '#f2a33a'), dark: pv('#0f1113', '#181b1e', '#ece8df', '#f2a33a', '#1a1203', '#23262b') } },
  { id: 'dawn', group: 'special', name: 'Dawn to night', sub: 'Follows the clock: sand, white, dusk, night', light: '#f6ebdd', dark: '#12152a', swatch: ['#f6ebdd', '#ebe8f4', '#232a4a'],
    preview: { light: pv('#f6ebdd', '#fffaf3', '#2b2118', '#3a2a1c', '#fbf1e4', '#d98a33'), dark: pv('#08090f', '#10121c', '#d9d7e6', '#d9d7e6', '#151726', '#8e81e8') } },
  // themes with motion of their own (themes.css): the red pen, the journey arc and snow, the wind
  { id: 'ledger', group: 'motion', name: 'Ledger', sub: 'Account-book paper, green ink, red pen', light: '#f3efe2', dark: '#0f1612', swatch: ['#1f4d3a', '#f3efe2', '#b3261e'],
    preview: { light: pv('#f3efe2', '#fffdf6', '#1a2a22', '#1f4d3a', '#f3efe2', '#b3261e'), dark: pv('#0f1612', '#17211b', '#f1ecdc', '#f1ecdc', '#1a2a22', '#e8675c') } },
  { id: 'winter', group: 'motion', name: 'Winter Arc', sub: 'Ice and navy, snow and a journey arc', light: '#e9eff5', dark: '#0a1019', swatch: ['#0f2440', '#e9eff5', '#2b6cb0'],
    preview: { light: pv('#e9eff5', '#ffffff', '#0f1a2a', '#0f2440', '#eef4fb', '#2b6cb0'), dark: pv('#0a1019', '#111a26', '#eaf1f8', '#eaf1f8', '#0f1a2a', '#7fb8ec') } },
  { id: 'monsoon', group: 'motion', name: 'Monsoon', sub: 'Rain slate and wet leaf, with flowing wind', light: '#e6e9e7', dark: '#0d1112', swatch: ['#3a4a55', '#e6e9e7', '#2f6b4f'],
    preview: { light: pv('#e6e9e7', '#fbfcfb', '#141b19', '#3a4a55', '#eef2f4', '#2f6b4f'), dark: pv('#0d1112', '#151b1d', '#e8eeec', '#e8eeec', '#141b19', '#5fae86') } },
  // eight more (tokens.css for the colours, themes.css for the decor and motion)
  { id: 'chai', group: 'calm', name: 'Chai', sub: 'Milky tea, cinnamon and cardamom', light: '#efe4d2', dark: '#17100b', swatch: ['#4a2a1a', '#efe4d2', '#4f6b30'],
    preview: { light: pv('#efe4d2', '#fffaf1', '#2a1d14', '#4a2a1a', '#fbf1e2', '#4f6b30'), dark: pv('#17100b', '#21170f', '#f5e9d8', '#f5e9d8', '#2a1d14', '#9cbf6e') } },
  { id: 'blueprint', group: 'motion', name: 'Blueprint', sub: 'Drafting grid and blueprint blue; cards are drawn in', light: '#eceff0', dark: '#0e2a4f', swatch: ['#1d4f91', '#eceff0', '#e0752d'],
    preview: { light: pv('#eceff0', '#fbfcfc', '#0d1f3c', '#1d4f91', '#f2f7fd', '#e0752d'), dark: pv('#0e2a4f', '#133461', '#eef4fc', '#e9f1fb', '#0d1f3c', '#f39a52') } },
  { id: 'aurora', group: 'motion', name: 'Aurora', sub: 'Night navy with drifting northern lights', light: '#edf2f5', dark: '#070d1c', swatch: ['#0f1d3a', '#edf2f5', '#2fbf86'],
    preview: { light: pv('#edf2f5', '#fbfdfe', '#0c1729', '#0f1d3a', '#eaf3f7', '#2fbf86'), dark: pv('#070d1c', '#0f1729', '#e8f0f7', '#e6f2f4', '#0a1424', '#4fe0a0') } },
  { id: 'sakura', group: 'motion', name: 'Sakura', sub: 'Blossom pink and plum, with falling petals', light: '#f8e6ea', dark: '#1a0f17', swatch: ['#4a1d3a', '#f8e6ea', '#f4a7bb'],
    preview: { light: pv('#f8e6ea', '#fffbfc', '#2b1420', '#4a1d3a', '#fdeef3', '#f4a7bb'), dark: pv('#1a0f17', '#261621', '#fbe9ef', '#f9dde5', '#3a1530', '#f4a7bb') } },
  { id: 'broadsheet', group: 'motion', name: 'Broadsheet', sub: 'Newsprint, serif headlines and a masthead rule', light: '#eeebe3', dark: '#0e0e0d', swatch: ['#141414', '#eeebe3', '#b3121b'],
    preview: { light: pv('#eeebe3', '#fbfaf6', '#111111', '#141414', '#efebe2', '#b3121b'), dark: pv('#0e0e0d', '#181817', '#ece8df', '#ebe6da', '#121212', '#c4242c') } },
  { id: 'drive', group: 'motion', name: 'Night drive', sub: 'Indigo and lilac; a grid road runs to a striped sun', light: '#ebe5f5', dark: '#0d0b22', swatch: ['#1b1645', '#ebe5f5', '#ff4fa3'],
    preview: { light: pv('#ebe5f5', '#fbf9ff', '#17123a', '#1b1645', '#f1ecff', '#c41d6f'), dark: pv('#0d0b22', '#161334', '#ece8ff', '#e7defc', '#1a1240', '#ff4fa3') } },
  { id: 'contrast', group: 'special', name: 'High contrast', sub: 'Black and white with bold borders, for bright light', light: '#ffffff', dark: '#000000', swatch: ['#000000', '#ffffff', '#0b3a82'],
    preview: { light: pv('#ffffff', '#ffffff', '#000000', '#000000', '#ffffff', '#0b3a82'), dark: pv('#000000', '#000000', '#ffffff', '#ffffff', '#000000', '#9cc3ff') } },
  { id: 'oled', group: 'special', name: 'True black', sub: 'Vayu by day, pure black at night for OLED screens', light: '#edece6', dark: '#000000', swatch: ['#000000', '#edece6', '#14393a'],
    preview: { light: pv('#edece6', '#ffffff', '#111110', '#121211', '#f4f3ee', '#14393a'), dark: pv('#000000', '#0e0e0e', '#f1f0eb', '#f3ecdc', '#121211', '#1f5052') } }
];
// the browser bar under Dawn to night: the page colour of the phase
const DAWN_BAR = { morning: ['#f6ebdd', '#1a140f'], day: ['#f4f4f0', '#0e1413'], evening: ['#ebe8f4', '#12152a'], night: ['#dfe1ea', '#08090f'] };
export const palettePref = () => (PALETTES.some((p) => p.id === P.palette) ? P.palette : 'vayu');
// a theme's own font loads only when that theme is on (the board's IBM Plex Mono figures, Broadsheet's Newsreader);
// the service worker keeps them for offline. Keep in step with the boot script in index.html.
const FONTS = { hall: 'family=IBM+Plex+Mono:wght@400;500', broadsheet: 'family=Newsreader:opsz,wght@6..72,300..600' };
function needFont(id) {
  if (!FONTS[id] || document.getElementById('font-' + id)) return;
  const l = document.createElement('link');
  l.id = 'font-' + id; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?' + FONTS[id] + '&display=swap';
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
