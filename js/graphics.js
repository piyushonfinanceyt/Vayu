/* Card graphics: small charts built from HTML boxes placed in per cents, so they stretch to any card and their text keeps
   its real size (11px or more) on a phone.
   - columns: one bar per item, solid over a pale track or a dashed target (R1 by paper, the week, the last 7 days)
   - rangePlot: each paper's likely score with its good-day / bad-day range, against 40 and 60
   - examRoad: the final month as a road. The full papers stand on December at the height of their marks, then the six
     papers are stations, each ringed by how much of it has had R3. On a phone the road turns and runs down the page
   - runCurve: predicted 5K from each run, falling towards the goal line
   - dayDots, medals: the streak and the badges
   - phaseRoad: the plan's phases at their real dates, with today's line across them
   - passStack: one block per chapter pass, day by day to the last paper (revisionForecast, revise.js)
   Marks take their colour from CSS variables, carry a tooltip (data-tt, class hit) and, where the words around them don't
   already say it, a hidden table. Entrance motion is in graphics.css: it runs under .anim, waits until the graphic is on
   screen, settles without a bounce, and stops with "reduce motion" and the Still setting (class gx). */
import { html, raw, esc, clamp, clamp01, fmt1, fmtD, fmtDS, diff, addDays, mmss, plural, pct } from './util.js';
import { icon } from './icons.js';

const tt = (lines) => raw('data-tt="' + esc(lines.filter((x) => x != null && x !== '').join('|')) + '"');
const p1 = (v) => (Math.round(v * 1000) / 10) + '%';   // a share as a CSS per cent
const table = (caption, head, rows) => html`<div class="sr-only"><table><caption>${caption}</caption><thead><tr>${head.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead><tbody>${rows.map((r) => html`<tr>${r.map((c, i) => (i ? html`<td>${c}</td>` : html`<th scope="row">${c}</th>`))}</tr>`)}</tbody></table></div>`;

// ---------- columns ----------
// items [{v: 0..1 the bar, g: 0..1 a dashed target behind it (else a pale track), c: colour, l: label, on, tip: [lines]}]
// line: a level across all of them (0..1), e.g. "expected by today"
export function columns(items, o = {}) {
  return html`<span class="gcols gx ${o.cls || ''}" aria-hidden="true" style="--n:${items.length}">
    <span class="gc-plot">${items.map((x, i) => html`<span class="gcol hit ${x.on ? 'on' : ''}${x.g != null ? ' tg' : ''}" style="--i:${i};--c:${x.c || 'var(--ink)'}" ${tt(x.tip || [])}>${x.g ? html`<em style="height:${p1(clamp01(x.g))}"></em>` : ''}<i style="height:${p1(clamp01(x.v || 0))}"></i></span>`)}${o.line != null ? html`<b class="gc-line" style="bottom:${p1(clamp01(o.line))}"></b>` : ''}</span>
    ${items.some((x) => x.l) ? html`<span class="gc-lbl">${items.map((x) => html`<small class="${x.on ? 'on' : ''}">${x.l || ''}</small>`)}</span>` : ''}</span>`;
}

// ---------- likely scores ----------
// papers: model outlook.papers [{code, short, c, seen, likely, low, high}]
export function rangePlot(papers) {
  return html`<span class="grange gx" aria-hidden="true">
    <span class="gr-rows"><span class="gr-g"><b style="left:40%"></b><b style="left:60%"></b></span>${papers.map((p, i) => html`<span class="gr-row hit" style="--i:${i};--c:${p.c}" ${tt(p.seen ? [p.code + ' ' + p.short + ' · likely ' + p.likely, 'Range ' + p.low + '–' + p.high, p.low >= 40 ? 'Above 40 even on a bad day' : p.likely >= 40 ? 'Passes, but a bad day falls below 40' : 'Below the pass mark'] : [p.code + ' ' + p.short, 'No marks yet'])}><small>${p.code}</small><span class="gr-t">${p.seen ? html`<em style="left:${p.low}%;width:${Math.max(1, p.high - p.low)}%"></em><i class="${p.likely < 40 ? 'low' : ''}" style="left:${clamp(p.likely, 1, 99)}%"></i>` : ''}</span></span>`)}</span>
    <span class="gr-ax"><u style="left:40%">40</u><u style="left:60%">60</u></span></span>`;
}

// ---------- the road to the papers ----------
// ring in the paper's own colour, its code in the middle
function stationRing(p, code, c) {
  const S = 52, sw = 5, r = (S - sw) / 2, L = 2 * Math.PI * r, v = clamp01(p);
  return html`<svg class="ring xr-ring" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" aria-hidden="true"><circle class="xr-face" cx="26" cy="26" r="${r + sw / 2}"/><circle cx="26" cy="26" r="${r}" fill="none" stroke="var(--track)" stroke-width="${sw}"/>${v > 0 ? html`<circle class="ring-v" cx="26" cy="26" r="${r}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${L.toFixed(2)}" stroke-dashoffset="${(L * (1 - v)).toFixed(2)}" style="--len:${L.toFixed(2)}" transform="rotate(-90 26 26)"/>` : ''}<text x="50%" y="50%" dy=".35em" text-anchor="middle" class="ring-t">${code}</text></svg>`;
}
// t today · from, exam: the first day and Paper 1's · papers: full papers [{date, w, score, target, skipped}]
// phases [{name, from, to}] · stations [{w, date, r3, likely, href}] · pass 0..1
export function examRoad({ t, from, exam, papers, phases, stations, pass }) {
  const n = Math.max(1, diff(from, exam)), at = (d) => (diff(from, d) + 0.5) / n, inPrep = t < exam;
  const TOP = 0.85;   // the plot's height in marks: few full papers go past 85
  const marks = papers.filter((m) => m.date >= from && m.date < exam).map((m, i) => {
    const taken = m.score != null, st = taken ? 'taken' : m.skipped ? 'skip' : m.date < t ? 'gap' : 'plan', h = (taken ? m.score : m.target || pass) / TOP;
    const say = taken ? Math.round(m.score * 100) + ' marks' : m.skipped ? 'Skipped' : m.date < t ? 'Not written' : 'Planned · target ' + Math.round((m.target || 0) * 100);
    return html`<a class="xm hit ${st}" href="#/mocks?id=${m.id}" tabindex="-1" style="--i:${i};--c:${m.w.c};left:${p1(at(m.date))};height:${p1(clamp(h, 0.06, 1))}" ${tt([m.w.code + ' ' + m.w.short + ' · full paper', fmtD(m.date), say])}></a>`;
  });
  // a date under the road every week, clear of both ends
  const dates = [];
  for (let i = 0; i < n; i += 7) if (n - i > 3) dates.push(addDays(from, i));
  const bits = phases.map((p) => ({ name: p.name, a: p.from < from ? from : p.from, b: p.to >= exam ? addDays(exam, -1) : p.to })).filter((p) => p.a <= p.b);
  const taken = papers.filter((m) => m.score != null && m.date >= from).length, total = papers.filter((m) => m.date >= from && m.date < exam).length;
  const next = stations.findIndex((s) => s.date >= t);
  // how far along the stations you are: 0 before the first, then between the last one written and the next
  const run = inPrep ? 0 : next < 0 ? 1 : (next + (stations[next].date === t ? 0.5 : 0)) / stations.length;
  return html`<div class="xroad gx">
    <div class="xr-prep" role="group" aria-label="${'Full papers since ' + fmtDS(from) + ': ' + taken + ' of ' + total + ' written'}">
      <div class="xr-plot"><span class="xr-pass" style="bottom:${p1(pass / TOP)}"><small>${Math.round(pass * 100)}</small></span>${marks}${inPrep ? html`<span class="xr-now" style="left:${p1(at(t))}"><small>Today</small></span>` : ''}</div>
      <div class="xr-line"><i style="width:${inPrep ? p1(at(t)) : '100%'}"></i></div>
      <div class="xr-dates" aria-hidden="true">${dates.map((d) => html`<small style="left:${p1(at(d))}">${fmtDS(d)}</small>`)}</div>
      <div class="xr-phases">${bits.map((p, i) => html`<span class="${t > p.b ? 'past' : t >= p.a ? 'now' : ''}" style="--i:${i};left:${p1(diff(from, p.a) / n)};width:${p1((diff(p.a, p.b) + 1) / n)}" title="${p.name + ', ' + fmtDS(p.a) + ' to ' + fmtDS(p.b)}"><b>${p.name}</b></span>`)}</div>
    </div>
    <ol class="xr-stops" aria-label="The six papers" style="--run:${run.toFixed(4)}">${stations.map((s, i) => {
      const d = diff(t, s.date);
      return html`<li class="${d < 0 ? 'past' : d === 0 ? 'now' : ''}" style="--i:${i};--c:${s.w.c}"><a class="xs" href="${s.href}" data-morph="paper-${s.w.key}"><span class="xs-d num">${d < 0 ? html`${icon('check')}<span class="sr-only">Written</span>` : d === 0 ? 'Today' : d + ' d'}</span>${stationRing(s.r3, s.w.code, s.w.c)}<span class="xs-t"><b>${s.w.short}</b><small>${fmtDS(s.date)}</small><small>R3 ${pct(s.r3)}</small></span><span class="xs-l">${s.likely != null ? html`<small>likely</small><b>${s.likely}</b>` : html`<small>no marks yet</small>`}</span></a></li>`;
    })}</ol></div>`;
}

// ---------- predicted 5K ----------
// points [{date, sec, tip: [lines]}] oldest first; goal in seconds. Lower is faster, so the line heads down to the goal.
export function runCurve(points, goal) {
  if (points.length < 2) return '';
  const last = points[points.length - 1], hi = Math.max(...points.map((p) => p.sec), goal), lo = Math.min(...points.map((p) => p.sec), goal), span = Math.max(60, hi - lo);
  const X = (i) => 2 + (i * 96) / (points.length - 1), Y = (s) => 8 + ((hi - s) / span) * 80;
  const d = points.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(2) + ' ' + Y(p.sec).toFixed(2)).join('');
  return html`<div class="gcurve gx"><div class="gk-plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="gk-area" d="${d}L98 100L2 100Z"/><path class="gk-l" pathLength="1" d="${d}" vector-effect="non-scaling-stroke"/></svg>
      <span class="gk-goal" style="top:${Y(goal).toFixed(1)}%"></span>${points.map((p, i) => html`<i class="hit ${i === points.length - 1 ? 'on' : ''}" style="--i:${i};left:${X(i).toFixed(2)}%;top:${Y(p.sec).toFixed(1)}%" ${tt(p.tip)}></i>`)}</div>
    <div class="gk-foot"><span><small>First</small><b>${mmss(points[0].sec)}</b></span><span><small>Now</small><b>${mmss(last.sec)}</b></span><span><small>Goal</small><b>${mmss(goal)}</b></span></div>${table('Predicted 5 km time from each run', ['Run', 'Predicted 5 km'], points.map((p) => [fmtD(p.date), mmss(p.sec)]))}</div>`;
}

// ---------- streak and badges ----------
// days [{s: 'met' | 'part' | 'miss' | 'now' | 'off', tip}] oldest first
export const dayDots = (days) => html`<span class="gdots gx" aria-hidden="true">${days.map((d, i) => html`<i class="hit ${d.s}" style="--i:${i}" ${tt(d.tip)}></i>`)}</span>`;
export const medals = (badges) => html`<span class="gmedals gx" aria-hidden="true">${badges.slice().sort((a, b) => b.on - a.on).map((b, i) => html`<i class="hit ${b.on ? 'on' : ''}" style="--i:${i}" ${tt([b.name, b.desc, b.on ? 'Unlocked' : 'Still to unlock'])}>${b.on ? b.icon : ''}</i>`)}</span>`;

// ---------- the plan's phases ----------
// phases [{name, from, to, hrs, avg (hours a day so far), k: 'done' | 'now' | 'next', p: 0..1 through it}]
export function phaseRoad(phases, t) {
  const from = phases[0].from, to = phases[phases.length - 1].to, n = diff(from, to) + 1, X = (d) => diff(from, d) / n;
  const inside = t >= from && t <= to, now = (diff(from, t) + 0.5) / n, months = [];
  for (let d = addDays(from, 1); d <= to; d = addDays(d, 1)) if (d.slice(8) === '01') months.push(d);
  return html`<div class="gphase gx" style="--now:${now.toFixed(4)}"><div class="gp-ax" aria-hidden="true">${months.map((d) => html`<small style="left:${p1(X(d))}">${fmtDS(d).split(' ')[1]}</small>`)}</div>
    <ol>${phases.map((p, i) => html`<li class="${p.k}" style="--i:${i}"><span class="gp-h"><b>${p.name}</b><small>${fmtDS(p.from)} – ${fmtDS(p.to)}${p.k === 'now' ? html` · <b>${plural(diff(t, p.to), 'day')} left</b>` : p.k === 'next' ? ' · in ' + plural(diff(t, p.from), 'day') : ''}</small></span>
      <span class="gp-t hit" ${tt([p.name, fmtDS(p.from) + ' – ' + fmtDS(p.to) + ' · ' + plural(diff(p.from, p.to) + 1, 'day'), p.avg != null ? fmt1(p.avg) + ' h a day logged, target ' + p.hrs : p.hrs + ' h a day', p.k === 'done' ? 'Done' : p.k === 'now' ? plural(diff(t, p.to), 'day') + ' left' : 'In ' + plural(diff(t, p.from), 'day')])}><span class="gp-b" style="left:${p1(X(p.from))};width:${p1((diff(p.from, p.to) + 1) / n)}"><i style="width:${p1(p.p)}"></i></span></span>
      <small class="gp-d">${p.avg != null ? html`<b class="${p.avg >= p.hrs * 0.9 ? 'tone good' : ''}">${fmt1(p.avg)}</b> of ${p.hrs} h` : p.hrs + ' h'}</small></li>`)}</ol>
    ${inside ? html`<span class="gp-now" aria-hidden="true"><small>Today</small></span>` : ''}</div>`;
}

// ---------- revision ahead ----------
// days [{date, items: [{c, round, w}], exam: a paper or null}]; cap: passes a day
export function passStack(days, cap, t) {
  const top = Math.max(cap, ...days.map((d) => d.items.length));
  return html`<div class="gstack gx" style="--n:${days.length};--cap:${top}" role="group" aria-label="Chapter passes a day until the last paper">
    ${days.map((d, i) => {
      const by = {}; d.items.forEach((x) => { const k = x.w.code + ' ' + x.w.short; by[k] = (by[k] || 0) + 1; });
      return html`<span class="gs-day hit ${d.date === t ? 'on' : ''}${d.exam ? ' ex' : ''}" style="--i:${i}" ${tt([(d.date === t ? 'Today · ' : '') + fmtD(d.date), d.exam ? d.exam.code + ' ' + d.exam.short + ' paper' : '', d.items.length ? plural(d.items.length, 'pass', 'passes') : 'Nothing due', Object.keys(by).map((k) => k + ' ' + by[k]).join(' · ')])}>
        <span class="gs-col">${d.items.map((x, j) => html`<i class="${x.round === 'R3' ? 'r3' : 'r2'}" style="--j:${j};--c:${x.w.c}"></i>`)}${d.exam ? html`<b style="--c:${d.exam.c}">${d.exam.code}</b>` : ''}</span><small>${+d.date.slice(8)}</small></span>`;
    })}</div>${table('Chapter passes a day', ['Day', 'Passes', 'Paper'], days.map((d) => [fmtD(d.date), d.items.length, d.exam ? d.exam.code + ' ' + d.exam.short : '']))}`;
}
