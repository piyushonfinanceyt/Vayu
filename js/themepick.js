/* Theme gallery: how Vayu looks, in one place.
   - gallery(o): Light / Dark / System, the motion level (fx.js: Full · Calm · Still) and every colour theme, grouped as
     prefs.js PALETTE_GROUPS files them, each with a small live preview drawn from PALETTES[].preview in the current mode
     (the page, a card, the hero card with three bars and the brand dot; plain HTML and CSS). Settings → Appearance
     shows it in a card; o.idp keeps its ids apart from the picker's, o.focus puts the focus on the theme in use.
   - openThemePicker(origin): the gallery in a panel that stays open while you try themes, so you can compare: at the
     side on a computer with the page in view, a bottom sheet on a phone. Esc or the close button closes it; the focus
     stays inside and goes back to where it was (or to origin).
   Clicks and arrow keys are handled here (data-tp), so the gallery works on any page and inside the panel. */
import { html, raw, $$ } from './util.js';
import { icon } from './icons.js';
import { modal, toast } from './components.js';
import { PALETTES, PALETTE_GROUPS, palettePref, setPalette, themePref, setTheme, resolvedTheme, phaseAt } from './prefs.js';
import * as fx from './fx.js';
import { renderSoon } from './router.js';

const NOTE = { calm: 'Colour only', motion: 'A look and motion of their own · follows your motion setting', special: 'Work differently' };
const MODES = [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'System', 'monitor']];
const SAY = { full: 'everything moves.', calm: 'pages and charts still settle in; theme effects stay still.', still: 'nothing moves, like your device’s reduce motion.' };
const deviceStill = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
const motionName = (v) => (fx.MOTION_LEVELS.find((m) => m[0] === v) || [v, v])[1];

const modeHint = () => (palettePref() === 'dawn' ? 'With Dawn to night, System follows the clock: dark from 8 PM to 5 AM.' : 'System follows your device’s light or dark setting.');
const motionSay = (cur) => html`${fx.MOTION_LEVELS.map(([v, l]) => html`<li class="${v === cur ? 'on' : ''}"><b>${l}:</b> ${SAY[v] || ''}</li>`)}${deviceStill() ? html`<li class="pal-mo-dev">${icon('info')}<span>Your device has reduce motion on, so Full and Calm behave as Still.</span></li>` : ''}`;

// a theme's preview colours as inline custom properties, light (--l-*) and dark (--d-*); CSS picks the current mode
const PV = [['bg', 'bg'], ['surface', 'sf'], ['ink', 'ink'], ['hero', 'hero'], ['onHero', 'oh'], ['brand', 'br']];
const COLOUR = /^[#\w(),.%\s-]+$/;
function pvStyle(p) {
  const out = [];
  [['light', 'l'], ['dark', 'd']].forEach(([m, k]) => { const s = p.preview[m] || {}; PV.forEach(([key, n]) => { if (s[key] && COLOUR.test(s[key])) out.push('--' + k + '-' + n + ':' + s[key]); }); });
  return out.join(';');
}
const tick = () => html`<span class="pal-tick">${icon('check')}</span>`;
const preview = (p) => (p.preview && p.preview.light
  ? html`<span class="pal-pv" style="${pvStyle(p)}" aria-hidden="true"><i class="pal-pv-top"><i class="pal-pv-dot"></i><i class="pal-pv-ttl"></i></i><i class="pal-pv-row"><i class="pal-pv-card"><i></i><i></i></i><i class="pal-pv-hero"><i></i><i></i><i></i></i></i>${tick()}</span>`
  : html`<span class="pal-sw" aria-hidden="true">${(p.swatch || []).filter((c) => COLOUR.test(c)).map((c) => html`<i style="background:${c}"></i>`)}${tick()}</span>`);

// themes grouped in PALETTE_GROUPS order; one in a group the picker doesn't know sits with the calm colours
function groups() {
  const known = PALETTE_GROUPS.map((g) => g[0]);
  return PALETTE_GROUPS.map(([g, label]) => [g, label, PALETTES.filter((p) => (known.includes(p.group) ? p.group : 'calm') === g)]).filter((x) => x[2].length);
}

export function gallery(o = {}) {
  const idp = o.idp || 'tp', cur = palettePref(), mode = themePref(), mo = fx.motionPref();
  const btn = (kind, v, on, inner, extra) => html`<button type="button" id="${idp}-${kind}-${v}" data-tp="${kind}" data-v="${v}" aria-pressed="${String(on)}"${raw(extra || '')}>${inner}</button>`;
  const theme = (p) => html`<button type="button" class="pal" id="${idp}-palette-${p.id}" data-tp="palette" data-v="${p.id}" aria-pressed="${String(p.id === cur)}"${raw(o.focus && p.id === cur ? ' autofocus' : '')}>${preview(p)}
    <span class="pal-name"><b>${p.name}</b>${p.group === 'motion' ? html`<span class="pal-moves">${icon('sparkles')}Moves</span>` : ''}</span><small>${p.sub}</small></button>`;
  return html`<div class="pal-gal">
    <div class="pal-top">
      <div class="field"><span id="${idp}-mode-l">Light or dark</span><div class="seg ink" role="group" aria-labelledby="${idp}-mode-l">${MODES.map(([v, l, ic]) => btn('mode', v, v === mode, html`${icon(ic)}${l}`))}</div><p class="hint" data-tp-hint="mode">${modeHint()}</p></div>
      <div class="field"><span id="${idp}-motion-l">Motion</span><div class="seg ink" role="group" aria-labelledby="${idp}-motion-l">${fx.MOTION_LEVELS.map(([v, l]) => btn('motion', v, v === mo, l))}</div><ul class="pal-mo-say" data-tp-hint="motion">${motionSay(mo)}</ul></div>
    </div>
    ${groups().map(([g, label, list]) => html`<section class="pal-grp" aria-labelledby="${idp}-g-${g}"><div class="pal-grp-h"><h3 id="${idp}-g-${g}">${label}</h3>${NOTE[g] ? html`<p>${NOTE[g]}</p>` : ''}</div>
      <div class="pal-picks" role="group" aria-labelledby="${idp}-g-${g}">${list.map(theme)}</div></section>`)}
    <p class="hint pal-foot">Each colour theme has a light and a dark version. Everything here is saved on this device.</p>
  </div>`;
}

// every gallery on screen (Settings and the panel) shows the current choice without being redrawn, so the focus stays put
function refresh() {
  const cur = { palette: palettePref(), mode: themePref(), motion: fx.motionPref() };
  $$('[data-tp]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === cur[b.dataset.tp])));
  $$('[data-tp-hint="mode"]').forEach((el) => { el.textContent = modeHint(); });
  $$('[data-tp-hint="motion"]').forEach((el) => { el.innerHTML = String(motionSay(cur.motion)); });
}
// the light or dark a mode would show right now
const resolves = (v) => (v !== 'system' ? v : palettePref() === 'dawn' ? (phaseAt(new Date().getHours()) === 'night' ? 'dark' : 'light') : (deviceDark() ? 'dark' : 'light'));
const deviceDark = () => { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; } };

function pick(b) {
  const kind = b.dataset.tp, v = b.dataset.v;
  if (kind === 'palette') {
    const p = PALETTES.find((x) => x.id === v);
    if (!p || v === palettePref()) return;
    fx.themeSwap(() => { setPalette(v); refresh(); renderSoon(); }, b);
    toast(p.name + ' theme', { icon: 'palette', ms: 1400 });
  } else if (kind === 'mode') {
    if (v === themePref()) return;
    const apply = () => { setTheme(v); refresh(); renderSoon(); };
    if (resolves(v) === resolvedTheme()) apply(); else fx.themeSwap(apply, b);   // nothing changes on screen: no reveal
    toast(v === 'system' ? 'System · ' + (palettePref() === 'dawn' ? 'follows the clock' : 'follows your device') : (v === 'dark' ? 'Dark' : 'Light') + ' theme', { icon: v === 'dark' ? 'moon' : v === 'light' ? 'sun' : 'monitor', ms: 1400 });
  } else if (kind === 'motion') {
    if (v === fx.motionPref()) return;
    fx.setMotion(v); refresh();
    toast(motionName(v) + ' motion' + (v === 'still' ? ' · nothing moves' : v === 'calm' ? ' · theme effects stay still' : ''), { icon: 'sparkles', ms: 1600 });
  }
}
document.addEventListener('click', (e) => {
  const b = e.target && e.target.closest ? e.target.closest('[data-tp]') : null;
  if (b && b.tagName === 'BUTTON') pick(b);
});
// the motion level changed somewhere else (fx.js tells everyone): the galleries on screen follow
window.addEventListener('vayu:motion', refresh);

// arrow keys move between the themes: left and right in order, up and down to the nearest one in the row above or below
document.addEventListener('keydown', (e) => {
  const b = e.target;
  if (!b || !b.dataset || b.dataset.tp !== 'palette' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const list = $$('[data-tp="palette"]', b.closest('.pal-gal') || document), i = list.indexOf(b);
  let n = null;
  if (e.key === 'ArrowRight') n = list[i + 1];
  else if (e.key === 'ArrowLeft') n = list[i - 1];
  else if (e.key === 'Home') n = list[0];
  else if (e.key === 'End') n = list[list.length - 1];
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const down = e.key === 'ArrowDown', r = b.getBoundingClientRect(), cx = r.left + r.width / 2;
    const top = (x) => x.getBoundingClientRect().top;
    const cand = list.filter((x) => (down ? top(x) > r.top + 4 : top(x) < r.top - 4));
    if (cand.length) {
      const row = down ? Math.min(...cand.map(top)) : Math.max(...cand.map(top));
      n = cand.filter((x) => Math.abs(top(x) - row) < 4).sort((a, c) => { const ra = a.getBoundingClientRect(), rc = c.getBoundingClientRect(); return Math.abs(ra.left + ra.width / 2 - cx) - Math.abs(rc.left + rc.width / 2 - cx); })[0];
    }
  } else return;
  e.preventDefault();
  if (n) n.focus();
});

// ---------- the picker ----------
let open = null;
export function openThemePicker(origin) {
  if (open) { const f = open.el.querySelector('[data-tp="palette"][aria-pressed="true"]'); if (f) f.focus(); return open; }
  const back = origin && origin.nodeType === 1 ? origin : null;
  let m = null;
  m = modal({
    title: 'Colour theme',
    body: gallery({ idp: 'tpm', focus: true }),
    onClose: () => {
      open = null;
      // opened from a menu or sheet that has gone: the focus goes back to the button that opened it (the panel may
      // still be on screen for a moment while it leaves, so a focus still inside it counts as lost too)
      const a = document.activeElement;
      if (back && back.isConnected && (!a || a === document.body || !a.isConnected || (m && m.scrim.contains(a)))) { try { back.focus({ preventScroll: true }); } catch (x) { /* gone */ } }
    }
  });
  m.el.classList.add('pal-modal');
  m.scrim.classList.add('pal-scrim');
  open = m;
  return m;
}
export const pickerOpen = () => !!open;
