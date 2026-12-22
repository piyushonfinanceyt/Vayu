/* Hand-built inline-SVG charts and one shared tooltip.
   Rules (ARCHITECTURE.md §6): thin marks (bars ≤ 24px, 4px rounded data end, 2px lines, ≥ 8px markers with a 2px surface ring),
   solid hairline grid, dashed only for thresholds / projections, hatching = planned / not yet, emphasis = ink on the item that
   matters and grey for the rest, every chart has a visually hidden data table and keyboard-reachable tooltips.

   Measured charts (bars, line) are placed with spot(id, type, opts) and drawn after the view is in the DOM, at the real pixel
   width, so text never scales down on a phone. Small fixed-size marks (spark, gauge, bullet) render inline.
   The newer graphics at the end of the file (waffle, radar, donut, slopes, rank road, day clock) render inline too,
   sized by viewBox, with each viewBox chosen so its text stays at 11px or more on a 390px phone. */
import { html, raw, esc, $$, clamp, clamp01, reducedMotion, parse, diff, addDays, fmtDS, fmtN } from './util.js';

// ---------- placement + drawing ----------
const specs = new Map();
export function resetSpecs() { specs.clear(); }
export function spot(id, type, opts) {
  specs.set(id, { type, opts });
  return html`<div class="chart" data-chart="${id}" style="min-height:${(opts.height || 200) + 4}px"></div>`;
}
export function drawAll(root, animate) {
  $$('[data-chart]', root).forEach((el) => {
    const s = specs.get(el.dataset.chart);
    if (!s) return;
    const w = Math.max(220, Math.floor(el.clientWidth || el.getBoundingClientRect().width));
    el.innerHTML = String(TYPES[s.type](s.opts, w));
    el.classList.toggle('anim', !!animate && !reducedMotion());
  });
}

// ---------- scales ----------
const ticksFor = (min, max, n) => { const out = [], step = (max - min) / n; for (let i = 0; i <= n; i++) out.push(min + step * i); return out; };
// a round step (1, 2, 2.5, 5 × 10^k) and the range snapped to it, so ticks read 0 · 200 · 400, never 33.3 or −87
function niceStep(raw) { const p = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
function niceScale(lo, hi, want) {
  if (!(hi > lo)) { hi = lo + 1; }
  const step = niceStep((hi - lo) / (want || 4)), a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step, ticks = [];
  for (let v = a; v <= b + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { min: a, max: b, ticks };
}
const fmtTick = (v) => (Math.abs(v) >= 1000 ? (Math.round(v / 100) / 10) + 'k' : String(Math.round(v * 10) / 10));
const tt = (lines) => esc(lines.filter((x) => x != null && x !== '').join('|'));
const roundTop = (x, y, w, h, r) => { if (h <= 0) return ''; r = Math.min(r, w / 2, h); return 'M' + x + ' ' + (y + h) + 'V' + (y + r) + 'Q' + x + ' ' + y + ' ' + (x + r) + ' ' + y + 'H' + (x + w - r) + 'Q' + (x + w) + ' ' + y + ' ' + (x + w) + ' ' + (y + r) + 'V' + (y + h) + 'Z'; };
let hatchSeq = 0;
const hatchDef = (id) => '<defs><pattern id="' + id + '" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(135)"><rect width="6" height="6" fill="var(--soft-2)"/><line x1="0" y1="0" x2="0" y2="6" stroke="var(--hatch)" stroke-width="2.2"/></pattern></defs>';
const srTable = (caption, head, rows) => '<div class="sr-only"><table><caption>' + esc(caption) + '</caption><thead><tr>' + head.map((h) => '<th scope="col">' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + rows.map((r) => '<tr>' + r.map((c, i) => (i ? '<td>' : '<th scope="row">') + esc(c) + (i ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</tbody></table></div>';

// ---------- bars: logged (solid) over planned (hatched) ----------
// opts: labels[], values[] (null = not yet), targets[]?, highlight (index), fmt(v), tips[] (title per bar), unit, height, ariaLabel, caption
function bars(o, W) {
  const H = o.height || 200, n = o.labels.length, padL = 34, padR = 6, padT = 14, padB = 24;
  const vals = o.values.map((v) => (v == null ? null : +v)), tg = (o.targets || []).map((v) => (v == null ? null : +v));
  const sc = niceScale(0, Math.max(1, ...vals.filter((v) => v != null), ...tg.filter((v) => v != null)), 4), mx = sc.max;
  const ih = H - padT - padB, iw = W - padL - padR, band = iw / n, bw = Math.max(4, Math.min(24, band * 0.6));
  const y = (v) => padT + ih - (v / mx) * ih, fmt = o.fmt || fmtTick;
  const hid = 'h' + (++hatchSeq);
  let g = '';
  sc.ticks.forEach((t) => { g += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '" class="grid-l"/><text x="' + (padL - 8) + '" y="' + (y(t) + 4).toFixed(1) + '" text-anchor="end" class="tick">' + fmtTick(t) + '</text>'; });
  const every = Math.max(1, Math.ceil((n * 34) / iw));
  let marks = '', hits = '', labels = '';
  for (let i = 0; i < n; i++) {
    const cx = padL + band * i + band / 2, x = cx - bw / 2, v = vals[i], t = tg[i], on = i === o.highlight;
    if (t != null && t > 0) marks += '<path d="' + roundTop(x, y(t), bw, ih + padT - y(t), 4) + '" fill="url(#' + hid + ')" class="bar-plan"/>';
    if (v != null && v > 0) marks += '<path d="' + roundTop(x, y(v), bw, ih + padT - y(v), 4) + '" class="bar ' + (on ? 'on' : '') + '" style="animation-delay:' + (i * 18) + 'ms"/>';
    // every n-th date, plus the highlighted one, which pushes out a neighbour too close to it
    if (on || (i % every === 0 && !(o.highlight >= 0 && Math.abs(i - o.highlight) < every))) labels +='<text x="' + cx.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" class="tick ' + (on ? 'on' : '') + '">' + esc(o.labels[i]) + '</text>';
    const tip = tt([(o.tips && o.tips[i]) || o.labels[i], v == null ? 'Not logged yet' : 'Logged ' + fmt(v), t != null ? 'Planned ' + fmt(t) : null, v != null && t ? Math.round((v / t) * 100) + '% of plan' : null]);
    hits += '<rect class="hit" x="' + (padL + band * i).toFixed(1) + '" y="' + padT + '" width="' + band.toFixed(1) + '" height="' + ih + '" tabindex="0" role="img" data-tt="' + tip + '" aria-label="' + tip.replace(/\|/g, ', ') + '"/>';
  }
  const table = srTable(o.caption || o.ariaLabel || 'Chart data', ['', 'Logged', 'Planned'], o.labels.map((l, i) => [(o.tips && o.tips[i]) || l, vals[i] == null ? '—' : fmt(vals[i]), tg[i] == null ? '—' : fmt(tg[i])]));
  return raw('<svg class="cv" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + esc(o.ariaLabel || '') + '">' + hatchDef(hid) + g +
    '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + ih) + '" y2="' + (padT + ih) + '" class="base-l"/>' + marks + labels + hits + '</svg>' + table);
}

// ---------- line: series over dates or categories, with reference lines ----------
// opts: x {type:'date', from, to} | {type:'cat', labels}; y {min, max, ticks} | {auto:true}; series [{id, name, color, points:[{x, y, note}], dash, dots, area, faint}]
//       refs [{y, label, color}], fmtY, height, ariaLabel, empty, lowerIsBetter, compact
function line(o, W) {
  const H = o.height || 220, compact = !!o.compact, padL = compact ? 28 : 36, padR = compact ? 8 : 14, padT = compact ? 10 : 16, padB = compact ? 20 : 26;
  const series = o.series.filter((s) => s.points && s.points.length);
  const isDate = o.x.type === 'date';
  const x0 = isDate ? 0 : 0, x1 = isDate ? Math.max(1, diff(o.x.from, o.x.to)) : Math.max(1, o.x.labels.length - 1);
  const xv = (p) => (isDate ? diff(o.x.from, p.x) : p.x);
  let ymin, ymax, yticks;
  if (o.y && !o.y.auto) { ymin = o.y.min; ymax = o.y.max; yticks = o.y.ticks || ticksFor(ymin, ymax, 4); }
  else {
    const all = series.flatMap((s) => s.points.map((p) => p.y)).concat((o.refs || []).map((r) => r.y));
    let lo = Math.min(...all), hi = Math.max(...all);
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    const pad = (hi - lo) * 0.08 || Math.max(0.5, Math.abs(hi) * 0.1), dataMin = lo;
    lo -= pad; hi += pad;
    if (dataMin >= 0 && lo < 0) lo = 0;
    const sc = niceScale(lo, hi, compact ? 3 : 4);
    ymin = sc.min; ymax = sc.max; yticks = sc.ticks;
  }
  const iw = W - padL - padR, ih = H - padT - padB;
  const X = (v) => padL + ((v - x0) / (x1 - x0)) * iw, Y = (v) => padT + ih - ((v - ymin) / (ymax - ymin || 1)) * ih;
  const fmtY = o.fmtY || fmtTick;
  let g = '';
  yticks.forEach((t) => { g += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(t).toFixed(1) + '" y2="' + Y(t).toFixed(1) + '" class="grid-l"/><text x="' + (padL - 7) + '" y="' + (Y(t) + 4).toFixed(1) + '" text-anchor="end" class="tick">' + esc(fmtY(t)) + '</text>'; });
  // x labels
  let xl = '';
  if (isDate) {
    const span = x1, want = Math.max(2, Math.floor(iw / (compact ? 70 : 90)));
    const step = Math.max(1, Math.ceil(span / want));
    for (let d = 0; d <= span; d += step) xl += '<text x="' + X(d).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (d === 0 ? 'start' : 'middle') + '" class="tick">' + esc(fmtDS(addDays(o.x.from, d))) + '</text>';
  } else {
    const every = Math.max(1, Math.ceil((o.x.labels.length * 32) / iw));
    o.x.labels.forEach((l, i) => { if (i % every === 0) xl += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" class="tick">' + esc(l) + '</text>'; });
  }
  let refs = '';
  (o.refs || []).forEach((r) => {
    if (r.y < ymin || r.y > ymax) return;
    refs += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(r.y).toFixed(1) + '" y2="' + Y(r.y).toFixed(1) + '" class="ref" style="stroke:' + (r.color || 'var(--ink-3)') + '"/>' +
      (r.label && !compact ? '<text x="' + (W - padR) + '" y="' + (Y(r.y) - 5).toFixed(1) + '" text-anchor="end" class="ref-t">' + esc(r.label) + '</text>' : '');
  });
  if (!series.length) {
    return raw('<svg class="cv" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + g + refs + xl + '</svg><div class="chart-empty"><p>' + esc((o.empty && o.empty.text) || 'No data yet') + '</p>' + (o.empty && o.empty.action ? String(o.empty.action) : '') + '</div>');
  }
  let paths = '', dots = '';
  series.forEach((s) => {
    const pts = s.points.slice().sort((a, b) => xv(a) - xv(b));
    const d = pts.map((p, i) => (i ? 'L' : 'M') + X(xv(p)).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join('');
    if (s.area && pts.length > 1) paths += '<path d="' + d + 'L' + X(xv(pts[pts.length - 1])).toFixed(1) + ' ' + (padT + ih) + 'L' + X(xv(pts[0])).toFixed(1) + ' ' + (padT + ih) + 'Z" fill="' + s.color + '" opacity=".1"/>';
    if (pts.length > 1) paths += '<path d="' + d + '" class="ln ' + (s.dash ? 'dash' : '') + '" style="stroke:' + s.color + (s.faint ? ';opacity:.5' : '') + '" pathLength="1000"/>';
    if (s.dots !== false) pts.forEach((p) => { dots += '<circle cx="' + X(xv(p)).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="' + (compact ? 3.5 : 4.5) + '" class="pt" style="fill:' + s.color + '"/>'; });
  });
  // crosshair hit bands: one per x that has data
  const xs = Array.from(new Set(series.flatMap((s) => s.points.map((p) => xv(p))))).sort((a, b) => a - b);
  let hits = '';
  xs.forEach((v, i) => {
    const left = i ? (X(xs[i - 1]) + X(v)) / 2 : padL, right = i < xs.length - 1 ? (X(xs[i + 1]) + X(v)) / 2 : W - padR;
    const rows = series.map((s) => { const p = s.points.find((q) => xv(q) === v); return p ? s.name + ': ' + fmtY(p.y) + (p.note ? ' · ' + p.note : '') : null; });
    const title = o.tipTitle ? o.tipTitle(v) : isDate ? fmtDS(addDays(o.x.from, v)) : o.x.labels[v];
    const tip = tt([title].concat(rows));
    hits += '<g class="hit" tabindex="0" role="img" data-tt="' + tip + '" aria-label="' + tip.replace(/\|/g, ', ') + '"><rect x="' + left.toFixed(1) + '" y="' + padT + '" width="' + Math.max(6, right - left).toFixed(1) + '" height="' + ih + '" fill="transparent"/><line class="xh" x1="' + X(v).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" y1="' + padT + '" y2="' + (padT + ih) + '"/></g>';
  });
  const table = srTable(o.ariaLabel || 'Chart data', ['Date'].concat(series.map((s) => s.name)), xs.map((v) => [isDate ? fmtDS(addDays(o.x.from, v)) : o.x.labels[v]].concat(series.map((s) => { const p = s.points.find((q) => xv(q) === v); return p ? fmtY(p.y) : '—'; }))));
  return raw('<svg class="cv" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + esc(o.ariaLabel || '') + '">' + g + refs + xl +
    '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + ih) + '" y2="' + (padT + ih) + '" class="base-l"/>' + paths + dots + hits + '</svg>' + table);
}

// ---------- timeline: today's blocks on an hour axis, with a live "now" line ----------
// opts: blocks [{from, end (minutes), label, title, kind}], now (minutes), fmtClock(min), height
// done [{from, end, c, title, note}]: what you actually did, on a second lane under the plan ("Plan" and "You")
function timeline(o, W) {
  const two = !!o.done, did = o.done || [], H = o.height || 118, padX = 8, padL = two ? 44 : padX, top = 30, bh = 36, y2 = top + bh + 14, b2 = 30, bot = two ? y2 + b2 : top + bh, blocks = o.blocks || [];
  if (!blocks.length) return raw('<div class="chart-empty" style="position:static;min-height:' + H + 'px"><p>No timetable for this day.</p></div>');
  const t0 = Math.floor((Math.min(...blocks.concat(did).map((b) => b.from)) - 20) / 60) * 60, t1 = Math.min(1440, Math.ceil((Math.max(...blocks.concat(did).map((b) => b.end)) + 10) / 60) * 60);
  const X = (m) => padL + ((m - t0) / (t1 - t0)) * (W - padL - padX), hid = 'h' + (++hatchSeq), fc = o.fmtClock;
  let g = '', marks = '', labels = '', hits = '';
  const stepH = W < 520 ? 180 : 120;
  for (let m = t0; m <= t1; m += 60) {
    if ((m - t0) % stepH === 0) g += '<line x1="' + X(m).toFixed(1) + '" x2="' + X(m).toFixed(1) + '" y1="' + (top - 6) + '" y2="' + (bot + 8) + '" class="grid-l"/><text x="' + X(m).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" class="tick">' + esc(fc(m).replace(':00', '')) + '</text>';
  }
  blocks.forEach((b, i) => {
    const x = X(b.from) + 1, w = Math.max(3, X(b.end) - X(b.from) - 2), done = o.now >= b.end, cur = o.now >= b.from && o.now < b.end;
    const cls = done ? 'tl-done' : cur ? 'tl-cur' : 'tl-next';
    marks += '<rect x="' + x.toFixed(1) + '" y="' + top + '" width="' + w.toFixed(1) + '" height="' + bh + '" rx="8" class="' + cls + '"' + (!done && !cur ? ' fill="url(#' + hid + ')"' : '') + '/>';
    if (cur) marks += '<rect x="' + x.toFixed(1) + '" y="' + top + '" width="' + Math.max(3, X(o.now) - x).toFixed(1) + '" height="' + bh + '" rx="8" class="tl-prog"/>';
    const short = b.label.replace(/^Block /, ''), lab = w >= b.label.length * 6.4 + 6 || cur ? b.label : w >= short.length * 6.4 + 4 ? short : '';
    if (lab) labels += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (top - 8) + '" text-anchor="middle" class="tl-l' + (cur ? ' on' : '') + '">' + esc(lab) + '</text>';
    const tip = tt([b.label + ' · ' + fc(b.from) + '–' + fc(b.end), b.title, done ? 'Done' : cur ? 'Now' : 'Coming up']);
    hits += '<rect class="hit" x="' + x.toFixed(1) + '" y="' + (top - 4) + '" width="' + w.toFixed(1) + '" height="' + (bh + 8) + '" tabindex="0" role="img" data-tt="' + tip + '" aria-label="' + tip.replace(/\|/g, ', ') + '"/>';
  });
  // the second lane: a hairline to stand on, then each session in its paper's colour
  if (two) {
    g += '<text x="0" y="' + (top + bh / 2 + 4) + '" class="tl-lane">Plan</text><text x="0" y="' + (y2 + b2 / 2 + 4) + '" class="tl-lane">You</text><rect x="' + padL + '" y="' + y2 + '" width="' + (W - padL - padX).toFixed(1) + '" height="' + b2 + '" rx="8" class="tl-bed"/>';
    did.forEach((b, i) => {
      const x = X(b.from) + 0.5, w = Math.max(4, X(b.end) - X(b.from) - 1), tip = tt([b.title, fc(b.from) + '–' + fc(b.end), b.note]);
      marks += '<rect x="' + x.toFixed(1) + '" y="' + y2 + '" width="' + w.toFixed(1) + '" height="' + b2 + '" rx="' + Math.min(6, w / 2).toFixed(1) + '" class="tl-did" style="fill:' + b.c + ';--i:' + i + '"/>';
      hits += '<rect class="hit" x="' + x.toFixed(1) + '" y="' + (y2 - 4) + '" width="' + w.toFixed(1) + '" height="' + (b2 + 8) + '" tabindex="0" role="img" data-tt="' + tip + '" aria-label="' + tip.replace(/\|/g, ', ') + '"/>';
    });
    if (!did.length) {   // the hint sits on the wider side of the now line
      const L = padL, R = W - padX, nx = o.now >= t0 && o.now <= t1 ? X(o.now) : L, left = nx - L > R - nx, room = left ? nx - L : R - nx, mid = left ? (L + nx) / 2 : (nx + R) / 2;
      labels += '<text x="' + mid.toFixed(1) + '" y="' + (y2 + b2 / 2 + 4) + '" text-anchor="middle" class="tl-l">' + (room < 380 ? 'No focus sessions yet' : 'No focus sessions yet. Each one you run shows here in its paper’s colour.') + '</text>';
    }
  }
  let now = '';
  if (o.now >= t0 && o.now <= t1) {
    const nx = X(o.now), anchor = nx > W - 60 ? 'end' : nx < 60 ? 'start' : 'middle';
    now = '<g class="tl-needle"><line x1="' + nx.toFixed(1) + '" x2="' + nx.toFixed(1) + '" y1="' + (top - 4) + '" y2="' + (bot + 8) + '" class="tl-now"/><circle cx="' + nx.toFixed(1) + '" cy="' + (bot + 8) + '" r="3.5" class="tl-now-d"/><text x="' + nx.toFixed(1) + '" y="' + (bot + 24) + '" text-anchor="' + anchor + '" class="tl-now-t">now ' + esc(fc(o.now)) + '</text></g>';
  }
  const table = srTable('Today’s timetable', ['Block', 'Time', 'What'], blocks.map((b) => [b.label, fc(b.from) + '–' + fc(b.end), b.title]).concat(did.map((b) => ['You', fc(b.from) + '–' + fc(b.end), b.title + ', ' + b.note])));
  return raw('<svg class="cv" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + esc(o.ariaLabel || 'Today’s timetable') + '">' + hatchDef(hid) + g + marks + labels + now + hits + '</svg>' + table);
}

// ---------- heatmap: every plan day (weeks × weekdays), one-hue ramp by share of the hours target ----------
// opts: days [{date, score (0..1 | -1 not logged | -2 future), tip}], today, phases [{name, from, to}], height
function heatmap(o, W) {
  const days = o.days, first = days[0].date, ws = mondayOfStr(first), nW = Math.floor(diff(ws, days[days.length - 1].date) / 7) + 1;
  const padL = 26, top = o.phases ? 34 : 6, gap = 3, cw = Math.max(10, (W - padL) / nW - gap), ch = Math.max(10, Math.min(24, cw * 0.62));
  const H = top + 7 * (ch + gap) + 4, hid = 'h' + (++hatchSeq), byDate = {};
  days.forEach((d) => { byDate[d.date] = d; });
  let g = '', cells = '';
  ['M', '', 'W', '', 'F', '', 'S'].forEach((l, k) => { if (l) g += '<text x="' + (padL - 8) + '" y="' + (top + k * (ch + gap) + ch * 0.75).toFixed(1) + '" text-anchor="end" class="tick">' + l + '</text>'; });
  if (o.phases) {
    // bands sit end to end (two phases can share a week); a label shows only when it fits without touching the last one
    let bandEnd = -Infinity, labelEnd = -Infinity;
    o.phases.forEach((p) => {
      const a = Math.max(0, Math.floor(diff(ws, p.from) / 7)), b = Math.min(nW - 1, Math.floor(diff(ws, p.to) / 7));
      const x1 = Math.max(padL + a * (cw + gap), bandEnd + 4), x2 = padL + (b + 1) * (cw + gap) - gap, on = o.today >= p.from && o.today <= p.to;
      if (x2 <= x1) return;
      g += '<line x1="' + x1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y1="' + (top - 10) + '" y2="' + (top - 10) + '" class="hm-band' + (on ? ' on' : '') + '"/>';
      bandEnd = x2;
      const label = p.short || p.name, lw = label.length * 6.1;
      if ((x2 - x1 >= lw || on) && x1 >= labelEnd + 8 && x1 + lw <= W) { g += '<text x="' + x1.toFixed(1) + '" y="' + (top - 16) + '" class="hm-band-t' + (on ? ' on' : '') + '">' + esc(label) + '</text>'; labelEnd = x1 + lw; }
    });
  }
  for (let w = 0; w < nW; w++) for (let k = 0; k < 7; k++) {
    const date = addDays(ws, w * 7 + k), d = byDate[date];
    if (!d) continue;
    const x = padL + w * (cw + gap), y = top + k * (ch + gap);
    const lvl = d.score === -2 ? 'f' : d.score === -1 ? '0' : d.score >= 0.9 ? '4' : d.score >= 0.6 ? '3' : d.score >= 0.3 ? '2' : '1';
    cells += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + cw.toFixed(1) + '" height="' + ch.toFixed(1) + '" rx="4" class="hm l' + lvl + (date === o.today ? ' today' : '') + '"' + (lvl === 'f' ? ' fill="url(#' + hid + ')"' : '') + ' tabindex="0" role="img" data-tt="' + esc(d.tip) + '" aria-label="' + esc(d.tip.replace(/\|/g, ', ')) + '"/>';
    if (d.mark) cells += '<circle cx="' + (x + cw - 5).toFixed(1) + '" cy="' + (y + 5).toFixed(1) + '" r="2" class="hm-mark" pointer-events="none"/>';
  }
  const table = srTable(o.ariaLabel || 'Heatmap', ['Day', 'Detail'], days.filter((d) => d.score !== -2).map((d) => [d.date, d.tip.replace(/\|/g, ', ')]));
  return raw('<svg class="cv tt-group" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + esc(o.ariaLabel || '') + '">' + hatchDef(hid) + g + cells + '</svg>' + table);
}
const mondayOfStr = (s) => { const d = parse(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

// ---------- burn-up: actual vs plan, the gap shaded, today's pace projected to the deadline ----------
// opts: from, to, total, plan(date) -> 0..total, actual [{x, y}] (cumulative, up to today), today, unit, height
function burnup(o, W) {
  const H = o.height || 220, padL = 34, padR = 16, padT = 16, padB = 26, iw = W - padL - padR, ih = H - padT - padB, span = Math.max(1, diff(o.from, o.to));
  const X = (d) => padL + (clamp(diff(o.from, d), 0, span) / span) * iw, Y = (v) => padT + ih - (v / o.total) * ih;
  let g = '';
  niceScale(0, o.total, 3).ticks.filter((t) => t <= o.total).forEach((t) => { g += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(t).toFixed(1) + '" y2="' + Y(t).toFixed(1) + '" class="grid-l"/><text x="' + (padL - 7) + '" y="' + (Y(t) + 4).toFixed(1) + '" text-anchor="end" class="tick">' + Math.round(t) + '</text>'; });
  const xl = [o.from, addDays(o.from, Math.round(span / 2)), o.to].map((d, i) => '<text x="' + X(d).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (i === 0 ? 'start' : i === 2 ? 'end' : 'middle') + '" class="tick">' + esc(fmtDS(d)) + '</text>').join('');
  const act = o.actual.filter((p) => p.x >= o.from && p.x <= o.to);
  const planPath = 'M' + X(o.from).toFixed(1) + ' ' + Y(o.plan(o.from)).toFixed(1) + 'L' + X(o.to).toFixed(1) + ' ' + Y(o.plan(o.to)).toFixed(1);
  let gapPoly = '', actPath = '', proj = '', dot = '', labels = '', hits = '';
  if (act.length) {
    actPath = act.map((p, i) => (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join('');
    const last = act[act.length - 1], behind = last.y < o.plan(last.x);
    gapPoly = '<path d="' + act.map((p, i) => (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join('') + act.slice().reverse().map((p) => 'L' + X(p.x).toFixed(1) + ' ' + Y(o.plan(p.x)).toFixed(1)).join('') + 'Z" class="gap ' + (behind ? 'behind' : 'ahead') + '"/>';
    // project today's pace (work done since the start, not the head start) once there are a few days to go on
    const elapsed = diff(o.from, last.x), rate = elapsed > 0 ? (last.y - act[0].y) / elapsed : 0, projEnd = Math.min(o.total, last.y + rate * diff(last.x, o.to));
    if (last.x < o.to && elapsed >= 3) {
      const py = Y(projEnd), planY = Y(o.plan(o.to)), ly = Math.abs(py - planY) < 16 ? planY + 30 : py + 14;
      proj = '<line x1="' + X(last.x).toFixed(1) + '" y1="' + Y(last.y).toFixed(1) + '" x2="' + X(o.to).toFixed(1) + '" y2="' + py.toFixed(1) + '" class="proj"/><text x="' + (W - padR) + '" y="' + ly.toFixed(1) + '" text-anchor="end" class="ref-t">at this pace → ' + Math.round(projEnd) + '</text>';
    }
    dot = '<circle cx="' + X(last.x).toFixed(1) + '" cy="' + Y(last.y).toFixed(1) + '" r="5" class="pt" style="fill:var(--ink)"/>';
    const diffN = Math.round(last.y - o.plan(last.x));
    // below-right of the dot when it fits; near the right edge or the baseline, above-left (the line you drew comes from below-left)
    const lt = 'You ' + Math.round(last.y) + ' · ' + (diffN >= 0 ? diffN + ' ahead' : -diffN + ' behind'), lx = X(last.x), ly = Y(last.y);
    const toRight = lx + 8 + lt.length * 5.8 <= W - 2, below = toRight && ly + 18 <= padT + ih - 4, up = ly - 10 >= padT + 8;
    labels = '<text x="' + (toRight ? lx + 8 : lx - 8).toFixed(1) + '" y="' + (below || !up ? ly + 18 : ly - 10).toFixed(1) + '"' + (toRight ? '' : ' text-anchor="end"') + ' class="bu-l">' + lt + '</text>';
    act.forEach((p, i) => {
      const left = i ? (X(act[i - 1].x) + X(p.x)) / 2 : padL, right = i < act.length - 1 ? (X(act[i + 1].x) + X(p.x)) / 2 : X(p.x) + 6;
      const tip = tt([fmtDS(p.x), 'Done ' + Math.round(p.y) + ' ' + (o.unit || ''), 'Plan ' + Math.round(o.plan(p.x))]);
      hits += '<g class="hit" tabindex="0" role="img" data-tt="' + tip + '" aria-label="' + tip.replace(/\|/g, ', ') + '"><rect x="' + left.toFixed(1) + '" y="' + padT + '" width="' + Math.max(4, right - left).toFixed(1) + '" height="' + ih + '" fill="transparent"/><line class="xh" x1="' + X(p.x).toFixed(1) + '" x2="' + X(p.x).toFixed(1) + '" y1="' + padT + '" y2="' + (padT + ih) + '"/></g>';
    });
  }
  const table = srTable(o.ariaLabel || 'Burn-up', ['Date', 'Done', 'Plan'], act.map((p) => [fmtDS(p.x), String(Math.round(p.y)), String(Math.round(o.plan(p.x)))]));
  return raw('<svg class="cv" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + esc(o.ariaLabel || '') + '">' + g + xl + '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (padT + ih) + '" y2="' + (padT + ih) + '" class="base-l"/>' + gapPoly +
    '<path d="' + planPath + '" class="ln dash" style="stroke:var(--ink-3)"/><text x="' + (W - padR) + '" y="' + (Y(o.plan(o.to)) - 6).toFixed(1) + '" text-anchor="end" class="ref-t">plan ' + Math.round(o.plan(o.to)) + '</text>' +
    (actPath ? '<path d="' + actPath + '" class="ln" style="stroke:var(--ink)" pathLength="1000"/>' : '') + proj + dot + labels + hits + '</svg>' + table);
}

const TYPES = { bars, line, timeline, heatmap, burnup };

// ---------- inline marks ----------
// bullet: marks bar vs below-pass band vs checkpoint target tick (0-100 scale)
export function bullet(value, o = {}) {
  const pass = o.pass != null ? o.pass : 40, tgt = o.target, v = value == null ? null : clamp(value, 0, 100);
  const label = o.label || (v == null ? 'Not taken yet' : Math.round(v) + ' marks') + (tgt != null ? ', target ' + Math.round(tgt) : '') + ', pass ' + pass;
  return html`<div class="bullet ${o.thick ? 'thick' : ''}" role="img" aria-label="${label}"><span class="b-pass" style="width:${pass}%"></span>${v != null ? html`<span class="b-val ${v >= (tgt || 101) ? 'met' : v < pass ? 'low' : ''}" style="width:${v}%"></span>` : ''}${tgt != null ? html`<span class="b-tgt" style="left:calc(${tgt}% - 1px)"></span>` : ''}</div>`;
}
// sparkline (no text, fixed size): last point in ink, the rest grey
export function spark(values, o = {}) {
  const w = o.w || 96, h = o.h || 30, v = values.map((x) => (x == null ? null : +x));
  const real = v.filter((x) => x != null);
  if (real.length < 2) return html`<svg width="${w}" height="${h}" aria-hidden="true"></svg>`;
  const mx = Math.max(...real, o.target || 0) || 1, mn = Math.min(0, ...real);
  const X = (i) => 2 + (i * (w - 4)) / (v.length - 1), Y = (x) => h - 3 - ((x - mn) / (mx - mn || 1)) * (h - 8);
  let d = '', started = false;
  v.forEach((x, i) => { if (x == null) return; d += (started ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(x).toFixed(1); started = true; });
  const li = v.length - 1 - v.slice().reverse().findIndex((x) => x != null);
  return html`<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${o.target ? raw('<line x1="2" x2="' + (w - 2) + '" y1="' + Y(o.target).toFixed(1) + '" y2="' + Y(o.target).toFixed(1) + '" class="ref" />') : ''}<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".45"/><circle cx="${X(li).toFixed(1)}" cy="${Y(v[li]).toFixed(1)}" r="3.5" fill="currentColor"/></svg>`;
}
// trend line (no text, stretches to its box): a running total over the days, the last point marked; flat = nothing done.
// It draws itself in from the left on page entry (.anim, CSS).
export function trendLine(values, o = {}) {
  const n = values.length, mx = Math.max(1, ...values), W = 100, H = 30;
  const X = (i) => (n > 1 ? (i * W) / (n - 1) : W), Y = (v) => H - 3 - (v / mx) * (H - 7);
  const d = values.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(2) + ' ' + Y(v).toFixed(2)).join('');
  return html`<span class="trend ${o.tone || ''}" aria-hidden="true"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" focusable="false"><path d="${d}" vector-effect="non-scaling-stroke"/></svg><i style="top:${((Y(values[n - 1]) / H) * 100).toFixed(1)}%"></i></span>`;
}
// semicircle gauge with tick marks, knob, value and an optional "expected" tick
export function gauge(value, o = {}) {
  const max = o.max || 100, p = clamp01(value / max), R = 84, cx = 110, cy = 112, L = Math.PI * R;
  let ticks = '';
  for (let i = 0; i <= 40; i++) {
    const a = Math.PI * (1 - i / 40), r1 = R + 12, r2 = R + (i % 5 ? 17 : 22);
    ticks += '<line x1="' + (cx + r1 * Math.cos(a)).toFixed(1) + '" y1="' + (cy - r1 * Math.sin(a)).toFixed(1) + '" x2="' + (cx + r2 * Math.cos(a)).toFixed(1) + '" y2="' + (cy - r2 * Math.sin(a)).toFixed(1) + '" stroke="currentColor" stroke-width="1.5" opacity="' + (i / 40 <= p + 1e-9 ? 0.95 : 0.25) + '"/>';
  }
  const a = Math.PI * (1 - p), d = 'M' + (cx - R) + ' ' + cy + 'A' + R + ' ' + R + ' 0 0 1 ' + (cx + R) + ' ' + cy;
  let exp = '';
  if (o.expected != null) { const e = Math.PI * (1 - clamp01(o.expected / max)); exp = '<line x1="' + (cx + (R - 9) * Math.cos(e)).toFixed(1) + '" y1="' + (cy - (R - 9) * Math.sin(e)).toFixed(1) + '" x2="' + (cx + (R + 9) * Math.cos(e)).toFixed(1) + '" y2="' + (cy - (R + 9) * Math.sin(e)).toFixed(1) + '" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".55"><title>Expected by today</title></line>'; }
  return html`<svg class="gauge" viewBox="0 0 220 128" role="img" aria-label="${o.label || Math.round(value) + ' of ' + max}">${raw(ticks)}<path d="${d}" fill="none" stroke="currentColor" stroke-opacity=".18" stroke-width="10" stroke-linecap="round"/><path class="g-val" d="${d}" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round" stroke-dasharray="${L.toFixed(1)}" stroke-dashoffset="${(L * (1 - p)).toFixed(1)}" style="--len:${L.toFixed(1)}"/>${raw(exp)}<circle cx="${(cx + R * Math.cos(a)).toFixed(1)}" cy="${(cy - R * Math.sin(a)).toFixed(1)}" r="8" class="g-knob" stroke="currentColor" stroke-width="3"/></svg>`;
}

// ---------- shared tooltip ----------
let tipEl = null, pinned = null;
function ensureTip() { if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tt'; tipEl.setAttribute('role', 'tooltip'); tipEl.hidden = true; document.body.appendChild(tipEl); } return tipEl; }
function showTip(el) {
  const t = ensureTip(), lines = String(el.dataset.tt || '').split('|');
  t.innerHTML = '<b>' + esc(lines[0]) + '</b>' + lines.slice(1).map((l) => '<span>' + esc(l) + '</span>').join('');
  t.hidden = false;
  const r = el.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
  let left = r.left + r.width / 2 - w / 2; left = clamp(left, 8, innerWidth - w - 8);
  let top = r.top - h - 10; if (top < 8) top = r.bottom + 10;
  t.style.left = left + 'px'; t.style.top = top + 'px';
  $$('.hit.on').forEach((x) => x.classList.remove('on')); el.classList.add('on');
}
function hideTip() { if (tipEl) tipEl.hidden = true; $$('.hit.on').forEach((x) => x.classList.remove('on')); pinned = null; }
document.addEventListener('pointerover', (e) => { const h = e.target.closest && e.target.closest('[data-tt]'); if (h && e.pointerType === 'mouse') showTip(h); else if (!pinned && e.pointerType === 'mouse' && tipEl && !tipEl.hidden) hideTip(); });
document.addEventListener('pointerdown', (e) => { const h = e.target.closest && e.target.closest('[data-tt]'); if (h && e.pointerType !== 'mouse' && !h.closest('a, button')) { if (pinned === h) hideTip(); else { showTip(h); pinned = h; } } else if (!h) hideTip(); });
document.addEventListener('focusin', (e) => { const h = e.target.closest && e.target.closest('[data-tt]'); if (h) showTip(h); else if (tipEl && !tipEl.hidden) hideTip(); });
document.addEventListener('keydown', (e) => {
  const h = document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-tt]');
  if (!h) return;
  if (e.key === 'Escape') { hideTip(); return; }
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const all = $$('[data-tt]', h.closest('svg, .chart, .tt-group') || document), i = all.indexOf(h), n = all[i + (e.key === 'ArrowRight' ? 1 : -1)];
  if (n) { e.preventDefault(); n.focus(); }
});
window.addEventListener('scroll', () => { if (tipEl && !tipEl.hidden && !pinned) hideTip(); }, { passive: true });

// =====================================================================================
// New graphics: syllabus waffle, radar, donut, then-and-now slopes, rank road, day clock.
// Pure SVG strings from data, sized by viewBox (nothing is measured). Each viewBox is sized so text, drawn at 12 user
// units or more, never renders under 11px at 390px wide. Colours come only from CSS variables. Every mark that carries
// data is focusable with the shared tooltip ([data-tt], arrow keys step), and each graphic has a hidden table.
// Entrance motion (fill, grow, sweep, draw) runs under .anim only; charts.css "New graphics" stops it for reduce motion
// and data-motion="still".
// =====================================================================================
const f1 = (n) => String(Math.round(n * 10) / 10);
const PT = (p) => f1(p[0]) + ' ' + f1(p[1]);
// degrees clockwise from 12 o'clock
const polar = (cx, cy, r, deg) => { const a = (deg * Math.PI) / 180; return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; };
const tipAttrs = (lines, tab) => { const t = tt(lines); return ' tabindex="' + (tab == null ? 0 : tab) + '" role="img" data-tt="' + t + '" aria-label="' + t.replace(/\|/g, ', ') + '"'; };
// an annular sector from a0 to a1 (degrees, a1 may pass 360); a full turn becomes two circles (fill-rule evenodd)
function arcBand(cx, cy, r0, r1, a0, a1) {
  if (a1 - a0 >= 359.99) {
    const c = (r) => 'M' + f1(cx - r) + ' ' + cy + 'a' + r + ' ' + r + ' 0 1 0 ' + 2 * r + ' 0a' + r + ' ' + r + ' 0 1 0 ' + -2 * r + ' 0Z';
    return c(r1) + c(r0);
  }
  const L = a1 - a0 > 180 ? 1 : 0;
  return 'M' + PT(polar(cx, cy, r1, a0)) + 'A' + r1 + ' ' + r1 + ' 0 ' + L + ' 1 ' + PT(polar(cx, cy, r1, a1)) + 'L' + PT(polar(cx, cy, r0, a1)) + 'A' + r0 + ' ' + r0 + ' 0 ' + L + ' 0 ' + PT(polar(cx, cy, r0, a0)) + 'Z';
}
// a mask that uncovers a ring clockwise from 12 o'clock (charts.css animates .gx-sweep; at rest it uncovers everything)
const sweepMask = (id, cx, cy, r, w) => '<mask id="' + id + '" maskUnits="userSpaceOnUse"><circle class="gx-sweep" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#fff" stroke-width="' + w + '" pathLength="1" stroke-dasharray="1 1" transform="rotate(-90 ' + cx + ' ' + cy + ')"/></mask>';

// ---------- waffle: one rounded square per item, one block per group, filled from the bottom row up ----------
// groups [{code, short, c, done, total, say, items:[{id, lv 0..4, tip:[lines]}]}]; items come sorted (most done first).
// lv: 0 not started (hatched = not yet) · 1 in progress (ink-3) · 2 done (ink) · 3 done + R2 (a dot) · 4 done + R3 (dot + frame)
export function waffle(groups, o = {}) {
  const COLS = 6, CELL = 20, S = 17, W = COLS * CELL - (CELL - S);
  let gi = 0;
  const blocks = groups.map((g) => {
    const nr = Math.max(1, Math.ceil(g.items.length / COLS)), H = nr * CELL - (CELL - S), hid = 'h' + (++hatchSeq);
    let s = '';
    g.items.forEach((it, k) => {
      const x = (k % COLS) * CELL, y = H - S - Math.floor(k / COLS) * CELL, lv = it.lv;
      const mark = lv >= 3 ? '<circle class="wf-dot" cx="' + (x + S / 2) + '" cy="' + (y + S / 2) + '" r="2.4"/>' + (lv === 4 ? '<rect class="wf-frame" x="' + (x + 3) + '" y="' + (y + 3) + '" width="' + (S - 6) + '" height="' + (S - 6) + '" rx="2"/>' : '') : '';
      s += '<g class="hit wf-s l' + lv + '" style="--i:' + (gi++) + '" data-ch="' + esc(it.id) + '"' + tipAttrs(it.tip, k ? -1 : 0) + '>' +
        '<rect class="wf-ring" x="' + (x - 2.5) + '" y="' + (y - 2.5) + '" width="' + (S + 5) + '" height="' + (S + 5) + '" rx="6"/>' +
        '<rect class="sq" x="' + x + '" y="' + y + '" width="' + S + '" height="' + S + '" rx="4"' + (lv === 0 ? ' style="fill:url(#' + hid + ')"' : '') + '/>' + mark + '</g>';
    });
    return '<div class="wf-b"><svg class="gx wf-svg" viewBox="-3 -3 ' + (W + 6) + ' ' + (H + 6) + '" role="group" aria-label="' + esc(g.say) + '">' + hatchDef(hid) + s + '</svg>' +
      '<div class="wf-l"><span><i class="dot" style="--c:' + g.c + '"></i><b>' + esc(g.code) + '</b> ' + esc(g.short) + '</span><small>' + g.done + ' / ' + g.total + ' done</small></div></div>';
  });
  const table = srTable(o.caption || 'Chapters', ['Chapter', 'Paper', 'Status', 'Planned'], o.rows || []);
  return raw('<div class="wf" role="group" aria-label="' + esc(o.ariaLabel || '') + '">' + blocks.join('') + '</div>' + table);
}

// ---------- radar: one 0-100 value per axis as a filled shape; the expected shape dashed ----------
// axes [{code, short, c, value, expected, tip:[lines]}]
export function radar(axes, o = {}) {
  const W = 340, H = 292, cx = 170, cy = 148, R = 100, n = axes.length, A = (i) => (360 / n) * i, hw = 180 / n;
  const at = (i, v) => polar(cx, cy, (R * clamp(v, 0, 100)) / 100, A(i));
  const ring = (fn) => axes.map((a, i) => PT(fn(a, i))).join(' ');
  let g = '';
  [25, 50, 75, 100].forEach((lv) => { g += '<polygon class="rd-grid' + (lv === 100 ? ' out' : '') + '" points="' + ring((a, i) => polar(cx, cy, (R * lv) / 100, A(i))) + '"/>'; });
  axes.forEach((a, i) => { const p = polar(cx, cy, R, A(i)); g += '<line class="rd-axis" x1="' + cx + '" y1="' + cy + '" x2="' + f1(p[0]) + '" y2="' + f1(p[1]) + '"/>'; });
  // the 50 and 100 rings are named between the first two axes (no dot sits there), on a surface halo over the shape
  const sc = [50, 100].map((lv) => { const p = polar(cx, cy, ((R * lv) / 100) * Math.cos(Math.PI / n), hw); return '<text class="tick rd-sc" x="' + f1(p[0]) + '" y="' + f1(p[1] + 4) + '" text-anchor="middle">' + lv + '</text>'; }).join('');
  let lab = '';
  axes.forEach((a, i) => {
    const p = polar(cx, cy, R + 14, A(i)), s = Math.sin((A(i) * Math.PI) / 180), c = Math.cos((A(i) * Math.PI) / 180);
    const anchor = Math.abs(s) < 0.2 ? 'middle' : s > 0 ? 'start' : 'end', dy = c > 0.8 ? -2 : c < -0.8 ? 12 : 4;
    lab += '<text class="rd-l" x="' + f1(p[0]) + '" y="' + f1(p[1] + dy) + '" text-anchor="' + anchor + '"><tspan class="rd-code">' + esc(a.code) + '</tspan> ' + esc(a.short) + '</text>';
  });
  const exp = '<polygon class="rd-exp" points="' + ring((a, i) => at(i, a.expected)) + '"/>';
  const val = '<g class="rd-grow" style="transform-origin:' + cx + 'px ' + cy + 'px"><polygon class="rd-val" points="' + ring((a, i) => at(i, a.value)) + '"/>' +
    axes.map((a, i) => { const p = at(i, a.value); return '<circle class="rd-dot" cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="4.5" style="fill:' + a.c + '"/>'; }).join('') + '</g>';
  const hits = axes.map((a, i) => '<path class="hit rd-hit" d="M' + cx + ' ' + cy + 'L' + PT(polar(cx, cy, R + 28, A(i) - hw)) + 'L' + PT(polar(cx, cy, R + 28, A(i) + hw)) + 'Z"' + tipAttrs(a.tip) + '/>').join('');
  const table = srTable(o.caption || o.ariaLabel || 'Radar', ['', 'Value', 'Expected today'], axes.map((a) => [a.code + ' ' + a.short, String(Math.round(a.value)), String(Math.round(a.expected))]));
  return raw('<svg class="gx rd" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + esc(o.ariaLabel || '') + '">' + g + exp + val + sc + hits + lab + '</svg>' + table);
}

// ---------- donut: parts of one whole, largest first from 12 o'clock, the total in the middle ----------
// segs [{label, value, tip:[lines]}] (sorted, at most 6; steps s0..s5 in charts.css); o: total, sub (centre text)
export function donut(segs, o = {}) {
  const c = 90, r0 = 57, r1 = 81, rm = 69, tot = segs.reduce((a, s) => a + s.value, 0), mid = 'dm' + (++hatchSeq);
  const gap = (2 / rm) * (180 / Math.PI);   // 2px of surface between segments, measured at the middle of the ring
  let a = 0, segP = '';
  if (tot > 0) segs.forEach((s, i) => {
    const sw = (s.value / tot) * 360, a0 = a, a1 = a + sw, g = segs.length > 1 ? Math.min(gap / 2, sw / 4) : 0;
    a = a1;
    segP += '<path class="hit dn-seg s' + i + '" fill-rule="evenodd" d="' + arcBand(c, c, r0, r1, a0 + g, a1 - g) + '"' + tipAttrs(s.tip) + '/>';
  });
  const body = tot > 0 ? '<defs>' + sweepMask(mid, c, c, rm, 34) + '</defs><g mask="url(#' + mid + ')">' + segP + '</g>' : '<path class="dn-track" fill-rule="evenodd" d="' + arcBand(c, c, r0, r1, 0, 360) + '"/>';
  const table = srTable(o.caption || o.ariaLabel || 'Parts', ['Part', 'Amount', 'Share'], segs.map((s) => [s.label, s.amount || String(s.value), tot ? Math.round((s.value / tot) * 100) + '%' : '—']));
  return raw('<svg class="gx dn" viewBox="0 0 180 180" role="group" aria-label="' + esc(o.ariaLabel || '') + '">' + body +
    '<text class="dn-t" x="90" y="92" text-anchor="middle">' + esc(o.total || '') + '</text><text class="dn-s" x="90" y="111" text-anchor="middle">' + esc(o.sub || '') + '</text></svg>' + table);
}

// ---------- then and now: one small panel per group, a slope from the first value to the latest ----------
// panels [{code, short, c, first:{v, date, tip}, last:{v, date, tip}, target, change:{text, tone}, meta, note}] on 0-100
export function slopes(panels, o = {}) {
  const W = 160, H = 122, top = 12, bot = 96, xa = 46, xb = 114, L = 14, Rt = 146, pass = o.pass != null ? o.pass : 40;
  const Y = (v) => bot - (clamp(v, 0, 100) / 100) * (bot - top);
  const out = panels.map((p, i) => {
    let s = '<rect class="sl-band" x="' + L + '" y="' + f1(Y(pass)) + '" width="' + (Rt - L) + '" height="' + f1(bot - Y(pass)) + '" rx="3"/>' +
      '<line class="base-l" x1="' + L + '" x2="' + Rt + '" y1="' + bot + '" y2="' + bot + '"/>' +
      (p.target != null ? '<line class="sl-tgt" x1="' + L + '" x2="' + Rt + '" y1="' + f1(Y(p.target)) + '" y2="' + f1(Y(p.target)) + '"/>' : '');
    if (p.first && p.last) {
      const y0 = Y(p.first.v), y1 = Y(p.last.v);
      s += '<path class="sl-ln" pathLength="1" style="--d:' + i * 90 + 'ms" d="M' + xa + ' ' + f1(y0) + 'L' + xb + ' ' + f1(y1) + '"/>' +
        '<circle class="sl-d0" cx="' + xa + '" cy="' + f1(y0) + '" r="4"/><circle class="sl-d1" style="--d:' + i * 90 + 'ms" cx="' + xb + '" cy="' + f1(y1) + '" r="5"/>' +
        '<text class="sl-v" x="' + (xa - 9) + '" y="' + f1(y0 + 4) + '" text-anchor="end">' + Math.round(p.first.v) + '</text>' +
        '<text class="sl-v on" x="' + (xb + 9) + '" y="' + f1(y1 + 4) + '">' + Math.round(p.last.v) + '</text>' +
        '<text class="tick" x="' + xa + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(fmtDS(p.first.date)) + '</text>' +
        '<text class="tick on" x="' + xb + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(fmtDS(p.last.date)) + '</text>' +
        '<circle class="hit sl-hit" cx="' + xa + '" cy="' + f1(y0) + '" r="12"' + tipAttrs(p.first.tip) + '/><circle class="hit sl-hit" cx="' + xb + '" cy="' + f1(y1) + '" r="12"' + tipAttrs(p.last.tip) + '/>';
    } else s += '<text class="sl-note" x="' + W / 2 + '" y="' + (top + 30) + '" text-anchor="middle">' + esc(p.note || '') + '</text>';
    return '<div class="sl-p"><div class="sl-h"><span class="sl-n"><i class="dot" style="--c:' + p.c + '"></i><b>' + esc(p.code) + '</b> ' + esc(p.short) + '</span>' +
      (p.change ? '<span class="sl-chg ' + (p.change.tone || '') + '">' + esc(p.change.text) + '</span>' : '') + '</div>' +
      '<small class="sl-m">' + esc(p.meta || '') + '</small>' +
      '<svg class="gx sl" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + esc(p.say || '') + '">' + s + '</svg></div>';
  });
  const table = srTable(o.caption || 'Then and now', ['Paper', 'First', 'Latest', 'Change', 'Target'], panels.map((p) => [p.code + ' ' + p.short, p.first ? Math.round(p.first.v) + ' · ' + fmtDS(p.first.date) : '—', p.last ? Math.round(p.last.v) + ' · ' + fmtDS(p.last.date) : '—', p.change ? p.change.text : '—', p.target != null ? String(Math.round(p.target)) : '—']));
  return raw('<div class="sl-grid">' + out.join('') + '</div>' + table);
}

// ---------- rank road: stations along a winding road, you part-way to the next one ----------
// o: stations [{name, level, xp}], idx (the rank you hold), frac (0..1 of the way to the next), you:{tip}, youLabel, ariaLabel
// Two drawings: a horizontal road for wide cards and a vertical one for narrow ones (charts.css swaps them).
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function splitBez(s, t) { const a = lerp(s[0], s[1], t), b = lerp(s[1], s[2], t), c = lerp(s[2], s[3], t), d = lerp(a, b, t), e = lerp(b, c, t), f = lerp(d, e, t); return [[s[0], a, d, f], [f, e, c, s[3]]]; }
const bezPath = (list) => (list.length ? 'M' + PT(list[0][0]) + list.map((s) => 'C' + PT(s[1]) + ' ' + PT(s[2]) + ' ' + PT(s[3])).join('') : '');
function road(o, vert) {
  const st = o.stations, n = st.length, W = vert ? 320 : 880, H = vert ? 34 * 2 + 64 * (n - 1) : 164;
  const pts = st.map((s, i) => (vert ? [i % 2 ? 94 : 58, 34 + i * 64] : [56 + (i * (W - 112)) / (n - 1), i % 2 ? 108 : 66]));
  // a smooth road through every station (Catmull-Rom as cubic Béziers)
  const segs = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    segs.push([p1, [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6], p2]);
  }
  // The road is a schematic (stations evenly spaced, not by XP), so your marker keeps a quarter of a stretch clear of
  // either station and never hides under one; the chip, tooltip and table carry the exact XP.
  const idx = clamp(o.idx, 0, n - 1), top = idx >= n - 1, fr = clamp(+o.frac || 0, 0.25, 0.75);
  let done = segs, ahead = [], you = pts[n - 1];
  if (!top) { const [a, b] = splitBez(segs[idx], fr); done = segs.slice(0, idx).concat([a]); ahead = [b].concat(segs.slice(idx + 1)); you = a[3]; }
  let stn = '', lab = '', hits = '';
  st.forEach((s, i) => {
    const p = pts[i], cls = i < idx ? 'past' : i === idx ? 'cur' : 'next', r = i === idx ? 9 : 6;
    stn += '<circle class="rr-st ' + cls + '" style="--i:' + i + '" cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="' + r + '"/>';
    const lv = 'Level ' + s.level + ' · ' + fmtN(s.xp) + ' XP';
    if (vert) lab += '<text class="rr-n ' + cls + '" x="128" y="' + f1(p[1] + 2) + '">' + esc(s.name) + '</text><text class="rr-lv" x="128" y="' + f1(p[1] + 18) + '">' + esc(lv) + '</text>';
    else { const up = i % 2 === 0; lab += '<text class="rr-n ' + cls + '" x="' + f1(p[0]) + '" y="' + f1(up ? p[1] - 30 : p[1] + 26) + '" text-anchor="middle">' + esc(s.name) + '</text><text class="rr-lv" x="' + f1(p[0]) + '" y="' + f1(up ? p[1] - 16 : p[1] + 41) + '" text-anchor="middle">' + esc(lv) + '</text>'; }
    hits += '<circle class="hit rr-hit" cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="15"' + tipAttrs(s.tip) + '/>';
  });
  // wide road: "You" goes on the side away from the nearer station's name (even stations are named above the road)
  const below = (fr < 0.5 ? idx : idx + 1) % 2 === 0;
  const youLab = vert ? '<text class="rr-you-t" x="' + f1(you[0] - 16) + '" y="' + f1(you[1] + 4) + '" text-anchor="end">' + esc(o.youLabel || 'You') + '</text>'
    : !top ? '<text class="rr-you-t" x="' + f1(you[0]) + '" y="' + f1(below ? you[1] + 25 : you[1] - 17) + '" text-anchor="middle">' + esc(o.youLabel || 'You') + '</text>' : '';
  const youM = '<g class="rr-you"><circle class="rr-halo" cx="' + f1(you[0]) + '" cy="' + f1(you[1]) + '" r="13"/><circle class="rr-me" cx="' + f1(you[0]) + '" cy="' + f1(you[1]) + '" r="6.5"/>' + youLab + '</g>' +
    '<circle class="hit rr-hit" cx="' + f1(you[0]) + '" cy="' + f1(you[1]) + '" r="13"' + tipAttrs(o.you.tip) + '/>';
  const all = bezPath(segs);
  return '<svg class="gx rr-svg ' + (vert ? 'rr-v' : 'rr-h') + '" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + esc(o.ariaLabel || '') + '">' +
    '<path class="rr-bed" d="' + all + '"/>' + (ahead.length ? '<path class="rr-ahead" d="' + bezPath(ahead) + '"/>' : '') + '<path class="rr-done" pathLength="1" d="' + bezPath(done) + '"/>' +
    stn + lab + youM + hits + '</svg>';
}
export function rankRoad(o) {
  const table = srTable(o.caption || 'Ranks', ['Rank', 'Level', 'XP', 'Status'], o.stations.map((s, i) => [s.name, String(s.level), fmtN(s.xp), i < o.idx ? 'Reached' : i === o.idx ? 'Your rank' : 'Ahead']));
  return raw('<div class="rr">' + road(o, false) + road(o, true) + '</div>' + table);
}

// ---------- day clock: a 24-hour ring of one day's timetable, midnight at the top, an optional hand at now ----------
// o: arcs [{from, end (minutes, end may pass 1440), label, short, kind, tip:[lines]}], now (minutes | null), center [big, small]
export function dayClock(o) {
  // ring 68-88; names inside it at 57; hour ticks 91-98; 12 AM / 12 PM above and below, 6 AM / 6 PM beside the ticks
  const S = 260, c = 130, r0 = 68, r1 = 88, rl = 57, deg = (m) => (m / 1440) * 360, mid = 'dm' + (++hatchSeq);
  let g = '';
  for (let h = 0; h < 24; h++) { const a = (h / 24) * 360, p1 = polar(c, c, r1 + 3, a), p2 = polar(c, c, r1 + (h % 6 ? 6 : 10), a); g += '<line class="dc-tick' + (h % 6 ? '' : ' main') + '" x1="' + f1(p1[0]) + '" y1="' + f1(p1[1]) + '" x2="' + f1(p2[0]) + '" y2="' + f1(p2[1]) + '"/>'; }
  [[0, '12 AM', 108, 'middle'], [6, '6 AM', 102, 'start'], [12, '12 PM', 112, 'middle'], [18, '6 PM', 102, 'end']].forEach(([h, t, r, an]) => { const p = polar(c, c, r, (h / 24) * 360); g += '<text class="tick" x="' + f1(p[0]) + '" y="' + f1(p[1] + 4) + '" text-anchor="' + an + '">' + t + '</text>'; });
  let arcs = '', labs = '';
  (o.arcs || []).forEach((b) => {
    const a0 = deg(b.from), a1 = deg(b.end), sw = a1 - a0, gp = sw > 2 ? 0.6 : 0;
    arcs += '<path class="hit dc-arc k-' + b.kind + '" fill-rule="evenodd" d="' + arcBand(c, c, r0, r1, a0 + gp, a1 - gp) + '"' + tipAttrs(b.tip) + '/>';
    // a short name inside the ring when the arc has room for it: moved in until its box clears the ring, and left out
    // if it would then touch the time in the middle (84 wide, from 13 above the centre to 22 below)
    const t = b.short || '', w = t.length * 6.8 + 2;
    if (t && (b.end - b.from) >= 45 && (sw * Math.PI * rl) / 180 >= t.length * 7 + 6) {
      let r = rl, p = polar(c, c, r, (a0 + a1) / 2);
      while (r > 36 && Math.hypot(Math.abs(p[0] - c) + w / 2, Math.abs(p[1] - c) + 5) > r0 - 4) p = polar(c, c, --r, (a0 + a1) / 2);
      const clear = Math.abs(p[0] - c) - w / 2 > 42 || p[1] - 5 >= c + 22 || p[1] + 5 <= c - 13;
      if (clear) labs += '<text class="dc-l" x="' + f1(p[0]) + '" y="' + f1(p[1] + 4) + '" text-anchor="middle">' + esc(t) + '</text>';
    }
  });
  const body = o.arcs && o.arcs.length ? '<defs>' + sweepMask(mid, c, c, (r0 + r1) / 2, r1 - r0 + 8) + '</defs><g mask="url(#' + mid + ')">' + arcs + '</g>' : '<path class="dn-track" fill-rule="evenodd" d="' + arcBand(c, c, r0, r1, 0, 360) + '"/>';
  // the hand crosses the ring only, so it never runs through the names inside it or the time in the middle
  const hand = o.now == null ? '' : '<g class="dc-hand" transform="rotate(' + f1(deg(o.now)) + ' ' + c + ' ' + c + ')"><line x1="' + c + '" y1="' + (c - r0 + 4) + '" x2="' + c + '" y2="' + (c - r1 - 8) + '"/><circle cx="' + c + '" cy="' + (c - (r0 + r1) / 2) + '" r="4.5"/></g>';
  const ce = o.center || [];
  const table = srTable(o.caption || 'Timetable', ['Block', 'Time', 'What'], (o.arcs || []).map((b) => [b.label, o.fmtClock(b.from) + '–' + o.fmtClock(b.end), b.title || '']));
  return raw('<svg class="gx dc" viewBox="0 0 ' + S + ' ' + S + '"' + (o.live ? ' data-live="1"' : '') + ' role="group" aria-label="' + esc(o.ariaLabel || '') + '">' + g + body + labs + hand +
    '<text class="dc-big" x="' + c + '" y="' + (c + 2) + '" text-anchor="middle">' + esc(ce[0] || '') + '</text><text class="dc-small" x="' + c + '" y="' + (c + 20) + '" text-anchor="middle">' + esc(ce[1] || '') + '</text></svg>' + table);
}
