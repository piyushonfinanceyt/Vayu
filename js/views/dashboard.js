/* Dashboard, the Today cockpit. It answers "what do I do right now?"
   On top, four key numbers: the countdown (hero), R1 chapters against the plan (a column per paper), the pass outlook
   (each paper's likely score and its range, against 40 and 60), this week (a bar per day). Small graphics: graphics.js.
   The countdown: days to the next paper (Paper 1, then each paper in turn) in large light figures that roll, a clock
   beside them rolling on the second, a ruler with one hairline a day to the last paper (past days stand as tall as
   the share of their hours target met), and the plan's hours against your 7-day pace.
   The first time the dashboard opens on a new day, the days count down from yesterday's number to today's (day turn).
   The final month (from the 1st of the month before Paper 1, so 1 Dec): a red rule tops the countdown, and the Final
   month card comes first: the road to the papers (December's full papers at the height of their marks, then the six
   papers, each ringed by its R3), today's revision and the next full paper.
   Then three bands, each a jump-bar section:
   Now: What now? and Next up, beside today's timetable: the plan and, under it, the focus sessions you ran, with a live
   "now" line.
   Today: today's study (the day's goal and its to-do list, block by block), the four target meters, the 10 PM log,
   today's run.
   Progress: Can I finish?, the next milestones, level, streak and badges (and Piyush on Finance from 13 Jan).
   Customise hides cards and changes their order within a band (dashlayout.js, saved on this device).
   On a phone the day comes first: the countdown, then What now? and Today's study straight under it, then the other
   three numbers, Final month and the bands without those two. */
import { html, raw, esc, fmt1, fmtN, fmtD, fmtDS, fmtDL, fmtLong, plural, mmss, pct, diff, addDays, mondayOf, DOW, nowMin, fmtClock, now, parse, typeName, clamp01, todayStr, sortBy, sum, reducedMotion } from '../util.js';
import { pref, setPref } from '../prefs.js';
import * as board from '../board.js';
import { EXAM, nextPaper } from '../drill.js';
import { icon } from '../icons.js';
import { card, chip, status, ring, meter, empty, linkBtn, toast } from '../components.js';
import { spot, bullet } from '../charts.js';
import { columns, rangePlot, examRoad, runCurve, dayDots, medals } from '../graphics.js';
import { recSeg, numField, hoursStepper, bind, dayStatusChip } from './parts.js';
import * as store from '../store.js';
import * as pwa from '../pwa.js';
import { promptWeek } from '../weekly.js';
import { whatNow } from '../whatnow.js';
import { hoursCheck } from '../hours.js';
import * as sync from '../sync.js';
import { contentCard } from './insights.js';
import { BANDS, bandCells, isShown } from '../dashlayout.js';
import { replan, PACES, paceNow } from '../replan.js';
import { currentView, renderSoon } from '../router.js';
import { SPRING_POP, EASE, EASE_IN } from '../motion.js';
import { rollHTML, roll, rollIn } from '../roll.js';
import * as cddock from '../cddock.js';
import * as livedays from '../livedays.js';
import { blockState, studyPlan, noHrs, dur, shortGoal, midSentence } from '../studyday.js';

// ---------- the final month: from the 1st of the month before Paper 1 to the last paper ----------
export function finalFrom(st) {
  const e = st.examDate; if (!e) return null;
  const y = +e.slice(0, 4), mo = +e.slice(5, 7);
  return mo === 1 ? (y - 1) + '-12-01' : y + '-' + String(mo - 1).padStart(2, '0') + '-01';
}
const lastPaper = () => Object.values(EXAM).sort().pop();
const finalOn = (M) => { const f = finalFrom(M.st); return !!f && isShown('final') && M.t >= f && M.t <= lastPaper(); };
// study hours the plan still gives before Paper 1: what's left of today's target, then every day's target to the eve
function hoursLeft(M) {
  const td = M.todayDay, e = M.st.examDate;
  let h = td ? Math.max(0, (+td.target || 0) - (+td.rec.hrs || 0)) : 0;
  M.days.forEach((x) => { if (x.date > M.t && x.date < e) h += +x.target || 0; });
  return Math.round(h);
}

// ---------- day turn: the countdown rolls from the number you last saw to today's, once a day on this device ----------
const TURN_MS = 2100;
let turn = null;
function dayTurn(M, d) {
  if (turn && turn.t === M.t && performance.now() - turn.t0 < TURN_MS) return turn;   // a redraw mid-roll keeps rolling
  turn = null;
  const seen = pref('cdSeen');
  if (seen && seen.date === M.t) return null;
  setPref('cdSeen', { date: M.t, d });
  if (seen && seen.date < M.t && seen.d > d && !reducedMotion()) turn = { t: M.t, from: seen.d, to: d, t0: performance.now() };
  return turn;
}
// the days count down from the number last seen, a day at a time (up to 9 days; further, in one roll), each day's
// figures rolling away (roll.js); on the Exam hall board the flaps flip. The clock's ticker (main.js) leaves the days
// alone while they turn (data-hold). A redraw mid-turn shows today's number.
function playTurn(page) {
  if (!turn || !page || performance.now() - turn.t0 >= 300) return;
  const flap = page.querySelector('[data-flap-turn]');
  if (flap) { board.flipTo(flap, turn.from, turn.to, 380); return; }
  const el = page.querySelector('.cd-d.rl');
  if (!el) return;
  const seq = [];
  if (turn.from - turn.to <= 9) for (let v = turn.from - 1; v >= turn.to; v--) seq.push(v); else seq.push(turn.to);
  const step = Math.min(240, 1400 / seq.length);
  el.dataset.hold = '1';
  seq.forEach((v, i) => setTimeout(() => {
    if (el.isConnected) roll(el, String(v), { dir: -1, stagger: 70 });
    if (i === seq.length - 1) delete el.dataset.hold;
  }, 420 + i * step));
}

// ---------- paper written: the countdown's paper folds away and the next one slides in ----------
// This device remembers which paper the countdown last showed. When it has moved on because that paper has been
// written, a card for the written paper sits on the countdown for a beat with its tick, then folds up and away like
// a page, and the next paper's countdown slides up into its place. Once per paper, forwards only, not with
// "reduce motion"; going back (a date set back for testing) just updates the memory.
function paperTurn(page, M) {
  const cd = page && page.querySelector('.ds-cd');
  if (!cd) return;
  const P = nextPaper(M), key = P.next ? P.num : P.list.length + 1, was = pref('cdPaper', null);
  if (was === key) return;
  setPref('cdPaper', key);
  const prev = was ? P.list[was - 1] : null;
  if (!prev || key < was || reducedMotion() || !cd.animate) return;
  const g = document.createElement('div');
  g.className = 'cd-fold';
  g.setAttribute('aria-hidden', 'true');
  g.innerHTML = '<span class="lbl">' + String(icon('cap')) + 'Paper ' + was + ' · ' + esc(prev.w.short) + '</span><span class="value">Written<small> ' + esc(fmtD(prev.date)) + '</small></span><span class="cd-fold-tick">' + String(icon('check')) + '</span>';
  cd.append(g);
  const D = 320, HOLD = 650, FOLD = 760;
  g.querySelector('.cd-fold-tick').animate([{ scale: '.3', opacity: 0 }, { scale: '1', opacity: 1 }], { duration: 480, delay: D, easing: SPRING_POP, fill: 'backwards' });
  const f = g.animate([
    { transform: 'perspective(900px) rotateX(0deg)', filter: 'brightness(1)', opacity: 1 },
    { transform: 'perspective(900px) rotateX(0deg)', filter: 'brightness(1)', opacity: 1, offset: (D + HOLD) / (D + HOLD + FOLD), easing: EASE_IN },
    { transform: 'perspective(900px) rotateX(-98deg)', filter: 'brightness(.55)', opacity: 0 }
  ], { duration: D + HOLD + FOLD, fill: 'forwards' });
  f.onfinish = f.oncancel = () => g.remove();
  setTimeout(() => g.remove(), D + HOLD + FOLD + 400);
  // the next paper's countdown comes up from underneath as the page lifts
  [...cd.children].filter((c) => c !== g).forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: D + HOLD + FOLD * 0.45 + i * 70, easing: EASE, fill: 'backwards' }));
}

// ---------- the countdown hero: days to the next paper, a live clock, the road there, and three figures ----------
// The paper it counts to: Paper 1 until it starts, then each paper in turn (nextPaper, drill.js).
// The road is a strip of equal day cells, from the 1st of the final month (a week back before that) to the last paper.
// Days behind you are filled by how they went: solid when the hours target was met, half-tone when short, red when
// under 60% of it, faint when the day had no target. Today is outlined and fills from the bottom as you log. Days
// ahead are faint, the finish line has a green outline and the six papers are hatched (planned, not yet). Each cell's
// tooltip has its hours and its full paper, if any (they fall on most days of the final month, so they aren't marked).
// R collects what the figures under it need: the days on target and the strip's first day.
function ruler(M, P, R = {}) {
  const t = M.t, ff = finalFrom(M.st), last = P.list.length ? P.list[P.list.length - 1].date : M.st.examDate;
  const from = ff && t >= ff ? ff : addDays(t, -7), n = Math.max(1, diff(from, last) + 1);
  const exam = {}; P.list.forEach((x) => { exam[x.date] = x.w; });
  const mock = {}; M.mocks.forEach((x) => { if (x.date && x.status !== 'skipped') mock[x.date] = x; });
  const fin = M.journey.finish, pos = (x) => ((diff(from, x) + 0.5) / n) * 100, inside = (x) => x >= from && x <= last;
  let ticks = '', hit = 0, set = 0;
  for (let i = 0; i < n; i++) {
    const x = addDays(from, i), day = M.dayByDate[x], tg = day ? +day.target || 0 : 0, h = x <= t ? M.hoursOn(x) : 0, w = exam[x], mk = mock[x];
    const tip = [(x === t ? 'Today · ' : '') + fmtD(x)];
    let cls = '', fill = '';
    if (w) { cls = 'ex'; tip.push(w.code + ' ' + w.short + ' paper'); }
    else if (x < t) {
      if (!tg) { cls = 'off'; tip.push(h ? fmt1(h) + ' h studied' : 'No study target'); }
      else { const p = h / tg; set++; if (p >= 1) hit++; cls = p >= 1 ? 'ok' : p >= 0.6 ? 'part' : 'miss'; tip.push(fmt1(h) + ' of ' + fmt1(tg) + ' h' + (p >= 1 ? ', target met' : '')); }
    } else if (x === t) { cls = 'now'; fill = '<b style="height:' + Math.round((tg ? clamp01(h / tg) : 0) * 100) + '%"></b>'; tip.push(fmt1(h) + (tg ? ' of ' + fmt1(tg) : '') + ' h so far'); }
    else { cls = tg ? 'up' : 'up off'; tip.push(tg ? fmt1(tg) + ' h planned' : 'No study target'); }
    if (x === fin) { cls += ' fin'; tip.push('Finish line: R1, R2, R3 and every full paper done'); }
    if (mk && !w) { const mw = M.WMAP[mk.subject] || {}; tip.push('Full paper: ' + (mw.code || '') + ' ' + (mw.short || '') + (mk.score != null ? ' · ' + Math.round(mk.score * 100) : '')); }
    ticks += '<i class="hit ' + cls + '" style="--i:' + i + '" data-tt="' + esc(tip.join('|')) + '">' + fill + '</i>';
  }
  R.hit = hit; R.set = set; R.from = from;
  // labels: Today above the strip; under it, where the strip starts, the finish line when there's room for it, and
  // the papers at the end
  const at = (p, txt, cls) => '<span class="cd-l' + (cls ? ' ' + cls : '') + '" style="' + (p < 7 ? 'left:0' : p > 93 ? 'right:0' : 'left:' + p.toFixed(1) + '%;transform:translateX(-50%)') + '">' + txt + '</span>';
  const p0 = P.list.length ? pos(P.list[0].date) : 100, first = P.list.length ? P.list[0].date : last;
  const papers = (first.slice(5, 7) === last.slice(5, 7) ? +first.slice(8) : fmtDS(first)) + '–' + fmtDS(last);
  const above = inside(t) ? at(pos(t), 'Today', 'cd-now') : '';
  const below = (pos(t) > 22 || !inside(t) ? '<span class="cd-l" style="left:0">' + fmtDS(from) + '</span>' : '')
    + (inside(fin) && pos(fin) > 46 && pos(fin) < p0 - 26 ? at(pos(fin), 'Finish · ' + fmtDS(fin), 'cd-fin') : '')
    + '<span class="cd-l" style="right:0">Papers · ' + papers + '</span>';
  const label = (set ? hit + ' of ' + plural(set, 'day') + ' on target so far. ' : '') + (inside(fin) ? 'Finish line ' + fmtD(fin) + '. ' : '') + 'Papers ' + fmtD(first) + ' to ' + fmtD(last) + '.';
  return raw('<div class="cd-ruler"><div class="cd-lbls up" aria-hidden="true">' + above + '</div><div class="cd-ticks" role="img" aria-label="' + esc(label) + '" style="--n:' + n + '">' + ticks + '</div><div class="cd-lbls" aria-hidden="true">' + below + '</div></div>');
}
// three figures along the foot of the countdown, each a label, a value and one line of context: the days on target,
// the hours the plan still asks before Paper 1, and what the last 7 days' pace would give. Once the papers start:
// papers written, the next paper and the last one.
function cdStats(M, P, R) {
  const t = M.t, e = M.st.examDate;
  const cell = (k, v, sub) => html`<div class="cd-s"><span class="cd-s-k">${k}</span><span class="cd-s-v">${v}</span><span class="cd-s-sub">${sub}</span></div>`;
  if (t >= e) {
    const done = P.list.filter((x) => x.at <= now()).length, last = P.list[P.list.length - 1], X = P.next;
    return html`<div class="cd-stats">${cell('Papers written', raw(done + '<small> / ' + P.list.length + '</small>'), done === P.list.length ? 'all done' : 'so far')}
      ${cell('Next paper', X ? fmtDS(X.date) : '–', X ? X.w.code + ' ' + X.w.short : 'none left')}
      ${cell('Last paper', last ? fmtDS(last.date) : '–', last ? last.w.code + ' ' + last.w.short : '')}</div>`;
  }
  const plan = hoursLeft(M);
  let s7 = 0; for (let i = 1; i <= 7; i++) s7 += M.hoursOn(addDays(t, -i));
  const pace = s7 / 7, can = Math.round(Math.max(0, pace - M.hoursOn(t)) + pace * Math.max(0, diff(t, e) - 1)), gap = plan - can;
  const paceSub = !s7 ? 'log hours to see it' : gap > 0
    ? html`<span class="rw-bad" title="${'You average ' + fmt1(pace) + ' h a day; the plan needs ' + fmt1(plan / Math.max(1, diff(t, e))) + ' h a day from now'}">${icon('alert')}short ${fmtN(gap)} h</span>`
    : html`<span class="rw-good">${icon('check')}on course</span>`;
  return html`<div class="cd-stats">${cell('On target', R.set ? raw(R.hit + '<small> / ' + R.set + '</small>') : '–', R.set ? 'days since ' + fmtDS(R.from) : 'no days logged yet')}
    ${cell('Plan asks', fmtN(plan) + ' h', 'before Paper 1')}
    ${cell('7-day pace', s7 ? fmtN(can) + ' h' : '–', paceSub)}</div>`;
}

// ---------- the four key numbers ----------
function summary(M, split) {
  const P = nextPaper(M), X = P.next, at = X ? X.at : M.examAt, ms = Math.max(0, at - now()), s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const two = (v) => String(v).padStart(2, '0');
  const T = X ? dayTurn(M, d) : null, B = board.boardOn();
  // the days in large light figures that roll (or on the Exam hall board, flaps), the clock beside them rolling on
  // the second (main.js tickCountdowns); on the paper's own day the hours take the big figures. During a day turn the
  // days start from the number last seen (playTurn).
  const unit = (k, v, w) => html`<span class="cd-unit"><b class="rl" data-cd="${k}" data-roll="${v}">${raw(rollHTML(v))}</b><small>${w}</small></span>`;
  const sep = raw('<i class="cd-sep">:</i>');
  let big, clock = '', say;
  if (!X) { big = html`<span class="value cd-big" aria-hidden="true"><b class="cd-d">6</b><span class="cd-u">papers<br>written</span></span>`; say = 'All six papers written'; }
  else if (d === 0) {
    big = html`<span class="value cd-big" aria-hidden="true"><b class="cd-d rl" data-cd="h" data-roll="${two(h)}">${raw(rollHTML(two(h)))}</b><span class="cd-u">${h === 1 ? 'hour' : 'hours'}<br>to go</span></span>`;
    clock = html`<span class="cd-clock" aria-hidden="true">${unit('m', two(m), 'min')}${sep}${unit('s', two(sec), 'sec')}</span>`;
    say = plural(h, 'hour') + ' and ' + plural(m, 'minute') + ' to Paper ' + P.num;
  } else {
    const shown = T && performance.now() - T.t0 < 300 ? T.from : d;
    const fig = B ? html`<b class="cd-d">${raw(board.flaps(shown).replace('<span class="flaps"', T ? '<span class="flaps" data-flap-turn' : '<span class="flaps"'))}</b>`
      : html`<b class="cd-d rl" data-cd="d" data-roll="${shown}">${raw(rollHTML(shown))}</b>`;
    big = html`<span class="value cd-big" aria-hidden="true">${fig}<span class="cd-u">${d === 1 ? 'day' : 'days'}<br>to go</span></span>`;
    clock = html`<span class="cd-clock" aria-hidden="true">${unit('h', two(h), 'hrs')}${sep}${unit('m', two(m), 'min')}${sep}${unit('s', two(sec), 'sec')}</span>`;
    say = plural(d, 'day') + ', ' + plural(h, 'hour') + ' and ' + plural(m, 'minute') + ' to Paper ' + P.num;
  }
  const when = X ? fmtD(X.date) + ' · ' + fmtClock(at.getHours() * 60 + at.getMinutes()) : '';
  // on the board, a thin amber line sweeps along the bottom of the card once a minute, in step with the seconds;
  // --cd-p is how far through the journey you are (0–1), for Winter Arc's arc (views.css)
  const cdP = M.journey ? clamp01(M.journey.elapsed || 0) : 0, R = {}, road = ruler(M, P, R);
  const cd = html`<div class="tile hero ds-cd ${finalOn(M) ? 'final' : ''}" role="group" aria-label="${(X ? 'Countdown to Paper ' + P.num : 'The six papers') + (finalOn(M) ? ', final month' : '')}" style="${'--cd-p:' + cdP.toFixed(3) + (B ? ';--sweep:-' + (59 - sec) + 's' : '')}">
    <span class="lbl ds-cd-top"><span class="cd-k">${icon('cap')}${X ? 'Paper ' + P.num + ' · ' + X.w.short : 'The six papers'}</span><span class="cd-when">${when}</span></span>
    <div class="cd-in">
      <span class="ds-cd-main" role="timer" aria-live="off" aria-label="${say}" ${raw(X ? 'data-cd-at="' + at.getTime() + '"' : '')}>${big}${clock}</span>
      ${road}
    </div>
    ${cdStats(M, P, R)}</div>`;
  const K = M.kpi, sylExp = M.EXP.syllabus(M.t) / 100, gap = K.syllabus.pct - sylExp, behind = Math.max(1, Math.round(-gap * K.syllabus.total));
  const tone = gap >= 0 ? 'good' : gap >= -0.08 ? 'warn' : 'bad';
  const r1 = html`<a class="tile" href="#/subjects"><span class="lbl">${icon('book')}R1 chapters</span><span class="value"><span data-count="${K.syllabus.done}">${K.syllabus.done}</span><small> / ${K.syllabus.total}</small></span>
    <span class="ds-g">${columns(M.worlds.map((w) => ({ v: w.pct, c: w.c, l: w.code, tip: [w.code + ' ' + w.short, w.done + ' of ' + w.chapters + ' chapters', w.overdue ? w.overdue + ' overdue' : ''] })), { line: sylExp < 0.995 ? sylExp : null })}</span>
    <span class="tile-foot"><span class="tone ${tone}">${icon(gap >= 0 ? 'check' : 'alert')}${gap >= 0 ? 'On pace' : behind + ' behind plan'}</span></span></a>`;
  const O = M.outlook, known = O.papers.filter((p) => p.seen), at40 = known.filter((p) => p.likely >= 40).length, w = O.weakest;
  const pass = html`<a class="tile" href="#/mocks"><span class="lbl">${icon('gauge')}Will I pass?</span>
    ${known.length ? html`<span class="value"><span data-count="${at40}">${at40}</span><small> / ${O.papers.length} at 40+</small></span>` : html`<span class="value">–</span>`}
    <span class="ds-g">${rangePlot(O.papers)}</span>
    <span class="tile-foot">${w ? html`<span class="tone ${w.low < 40 ? 'warn' : ''}">${icon(w.low < 40 ? 'alert' : 'info')}Weakest: ${w.code} · likely ${w.likely}</span>` : known.length ? html`<span class="tone good">${icon('check')}No paper below 40</span>` : html`<span>Enter mock marks to see it</span>`}</span></a>`;
  const ws = mondayOf(M.t), wd = []; for (let i = 0; i < 7; i++) wd.push(addDays(ws, i));
  const vals = wd.map((x) => (x <= M.t ? M.hoursOn(x) : null)), tgts = wd.map((x) => (M.dayByDate[x] ? M.dayByDate[x].target : 0));
  const top = Math.max(1, ...vals.map((v) => +v || 0), ...tgts), bars = wd.map((x, i) => ({ v: (vals[i] || 0) / top, g: tgts[i] / top, c: vals[i] >= tgts[i] ? 'var(--ink)' : 'var(--ink-4)', l: DOW[(i + 1) % 7].charAt(0), on: x === M.t, tip: [fmtD(x), x <= M.t ? fmt1(vals[i]) + ' of ' + fmt1(tgts[i]) + ' h' : fmt1(tgts[i]) + ' h planned'] }));
  const week = html`<a class="tile" href="#/analytics"><span class="lbl">${icon('clock')}This week</span><span class="value"><span data-count="${Math.round(K.week.hrs * 10) / 10}" data-dec="1">${fmt1(K.week.hrs)}</span><small> / ${fmt1(K.week.target)} h</small></span>
    <span class="ds-g">${columns(bars)}</span>
    <span class="tile-foot"><span>${K.week.delta >= 0 ? '+' : '−'}${fmt1(Math.abs(K.week.delta))} h vs last week</span></span></a>`;
  // split: the countdown on its own, and the other three numbers for further down (a phone's order)
  if (split) return [html`<div class="dsum dsum-cd">${cd}</div>`, html`<div class="dsum">${r1}${pass}${week}</div>`];
  return html`<div class="dsum">${cd}${r1}${pass}${week}</div>`;
}

// ---------- days to 1 Jan: one quiet line under the key numbers, running down every moment (livedays.js) ----------
// Until 1 Jan of the exam year: the last day of the final look, the eve of Paper 1. The count has six decimals, the
// whole days in ink and the moving decimals lighter; the hairline fills from Day 1 of the journey towards 1 Jan.
function jan1(M) {
  const y = String(M.st.examDate || '').slice(0, 4);
  if (!y || !isShown('jan1')) return '';
  const to = parse(y + '-01-01').getTime(), t = now().getTime();
  if (t >= to) return '';
  const from = Math.min(t, parse(M.journey.start).getTime()), ms = to - t, s = (ms / 864e5).toFixed(6), k = s.indexOf('.');
  const p = clamp01((t - from) / (to - from)), d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5);
  const tip = 'Day 1, ' + fmtD(M.journey.start) + ' → 1 Jan|' + Math.round(p * 100) + '% of the way there';
  return html`<section class="tile j1" role="timer" aria-live="off" aria-label="${plural(d, 'day') + ' and ' + plural(h, 'hour') + ' left to 1 Jan'}" data-j1-to="${to}" data-j1-from="${from}">
    <div class="j1-in">
      <span class="j1-k" aria-hidden="true">Days left <i>·</i> <b>1 Jan</b></span>
      <span class="j1-line" data-tt="${tip}" aria-hidden="true"><span class="j1-fill" style="transform:scaleX(${p.toFixed(6)})"></span><span class="j1-run" style="transform:translateX(${(p * 100).toFixed(4)}%)"><i></i></span></span>
      <span class="j1-n num" aria-hidden="true"><b>${s.slice(0, k)}</b><span>${s.slice(k)}</span><small>days</small></span>
    </div>
  </section>`;
}

function timetableCard(M, B) {
  const d = M.todayDay;
  if (!d) return card({ cls: 'span-8 tt-card', title: 'Today’s timetable', icon: 'clock', body: empty(M.t < M.FIRST ? 'The plan starts on ' + fmtDL(M.FIRST) + '.' : 'The plan is complete. Every block is behind you.', '', 'calendar') });
  const agenda = html`<ol class="agenda">${B.blocks.map((b) => { const st = B.n >= b.end ? 'done' : B.n >= b.from ? 'cur' : ''; return html`<li class="${st}"><span class="ag-t num">${fmtClock(b.from)}</span><span class="ag-dot" aria-hidden="true"></span><span class="li-main"><b>${b.label}</b><small>${b.title}</small></span>${st === 'cur' ? chip('Now', 'ink') : ''}</li>`; })}</ol>`;
  // what you actually did: today's focus sessions, in their paper's colour, under the plan
  const mins = (iso) => { const x = new Date(iso); return x.getHours() * 60 + x.getMinutes(); };
  const done = sortBy(store.list('sessions').filter((x) => x.date === M.t && x.startedAt && (+x.credited || +x.minutes)), (x) => x.startedAt).map((x) => {
    const w = M.WMAP[x.subject], from = mins(x.startedAt), m = +x.credited || +x.minutes, end = Math.min(1440, Math.max(from + m, x.endedAt ? mins(x.endedAt) : 0));
    return { from, end, c: w ? w.c : 'var(--ink)', m, title: w ? w.code + ' ' + w.short : 'Focus session', note: m + ' min of focus' };
  });
  return card({
    cls: 'span-8 tt-card', title: 'Today’s timetable', icon: 'clock', morph: 'day-' + M.t,
    sub: typeName(d.type) + ' day · ' + (d.ramp ? d.ramp.name + ' · ' + fmt1(d.target) + ' h target' : fmt1(d.target) + ' h target'),
    actions: html`<a class="btn sm ghost" href="#/study-plan">Mission briefing${icon('arrowR')}</a>`,
    body: html`<div class="tt-wide">${spot('timetable', 'timeline', { blocks: B.blocks, done, now: B.n, fmtClock, height: 156, ariaLabel: 'Today’s timetable, the focus sessions you ran, and the current time' })}</div>${agenda}
      <div class="tt-now">${B.cur ? html`<span><span class="lbl">Now</span><b>${B.cur.label}</b> · ${B.cur.title} <span class="muted">until ${fmtClock(B.cur.end)}</span></span>` : html`<span><span class="lbl">Now</span><b>${B.next ? 'Free until ' + fmtClock(B.next.from) : 'Day done'}</b></span>`}${B.next ? html`<span><span class="lbl">Next</span><b>${B.next.label}</b> at ${fmtClock(B.next.from)}</span>` : ''}${done.length ? html`<span><span class="lbl">Focus so far</span><b>${fmt1(sum(done, (x) => x.m) / 60)} h</b> in ${plural(done.length, 'session')}</span>` : ''}</div>`
  });
}

// ---------- row 2 ----------
function targetMeters(M) {
  const d = M.todayDay, r = d ? d.rec : store.dayRec(M.t);
  const items = [
    ['Study', r.hrs, d ? d.target : 0, 'h', 'book', (v) => fmt1(v)],
    ['Pages', r.pages, d ? d.pagesT : +M.st.pages, '', 'reading', (v) => fmtN(v)],
    ['Steps', r.steps, +M.st.steps, '', 'steps', (v) => fmtN(v)],
    ['Push-ups', r.pushups, d ? d.pushT : M.pushToday, '', 'strength', (v) => fmtN(v)]
  ];
  // the last 7 days against each day's target, today last
  const days = []; for (let i = 6; i >= 0; i--) days.push(addDays(M.t, -i));
  const past = {
    Study: (x) => [M.hoursOn(x), M.dayByDate[x] ? M.dayByDate[x].target : 0], Pages: (x) => [store.dayRec(x).pages, M.dayByDate[x] ? M.dayByDate[x].pagesT : +M.st.pages],
    Steps: (x) => [store.dayRec(x).steps, +M.st.steps], 'Push-ups': (x) => [store.dayRec(x).pushups, M.dayByDate[x] ? M.dayByDate[x].pushT : M.pushToday]
  };
  const week = (label, f, u) => {
    const vt = days.map(past[label]), top = Math.max(1e-6, ...vt.map((x) => Math.max(+x[0] || 0, +x[1] || 0)));
    return columns(vt.map(([a, b], i) => ({ v: (+a || 0) / top, g: (+b || 0) / top, c: (+a || 0) >= b && b ? 'var(--good-mark)' : 'var(--ink-4)', l: DOW[parse(days[i]).getDay()].charAt(0), on: i === 6, tip: [i === 6 ? 'Today' : fmtD(days[i]), f(+a || 0) + ' of ' + f(+b || 0) + (u ? ' ' + u : '')] })), { cls: 'mt-week' });
  };
  return items.map(([label, v, t, u, ic, f]) => {
    const p = t ? (+v || 0) / t : 0, hit = v != null && p >= 1;
    return html`<button type="button" class="tile meter-tile" data-act="quicklog" aria-label="${label}: ${v == null ? 'not logged' : f(v) + u} of ${f(t)}${u}. Open the quick log">
      <span class="lbl">${icon(ic)}${label}</span>
      <span class="mt-g"><span class="mt-ring">${ring(p, { size: 64, stroke: 6, text: v == null ? '–' : Math.round(p * 100) + '%', color: hit ? 'var(--good-mark)' : 'var(--ink)' })}</span>${week(label, f, u)}</span>
      <span class="mt-val"><b>${v == null ? '–' : f(v)}</b> / ${f(t)}${u ? ' ' + u : ''}</span>
      ${hit ? html`<span class="chip good">${icon('check')}Target hit</span>` : html`<span class="chip">${v == null ? 'Not logged' : f(Math.max(0, t - (+v || 0))) + (u ? ' ' + u : '') + ' to go'}</span>`}
    </button>`;
  });
}
// "Can I finish?": hours needed against hours left, from your real pace (hours.js)
function hoursCard(M) {
  const H = hoursCheck(M, store.list('sessions'));
  if (!H) return '';
  const h = (x) => Math.round(x), late = H.finish ? (H.afterExam ? 'after the exam' : fmtDS(H.finish)) : '';
  const tag = H.verdict === 'short' ? status('Not enough hours', 'bad') : H.verdict === 'core' ? status('Core only', 'warn') : H.onPace ? status('On pace', 'good') : status('Pace too low', 'warn');
  const say = H.verdict === 'fits' ? 'Everything fits the plan’s hours.' : H.verdict === 'core' ? 'All of it doesn’t fit, but the core does: ' + plural(H.core, 'chapter') + ', ' + h(H.coreNeed) + ' h. That’s the HIGH chapters, plus enough of each paper to reach 40% of its hours.' : 'Even the core of ' + plural(H.core, 'chapter') + ' needs ' + h(H.coreNeed) + ' h, more than the ' + h(H.available) + ' h the plan gives.';
  const rate = H.recent > 0 ? 'At your last 7 days’ rate, it ends ' + late + '.' : 'No hours logged in the last 7 days.';
  const paceTxt = H.source === 'plan' ? 'plan estimates' : (H.pace >= 1 ? 'you run ' + H.pace.toFixed(1) + '× estimates' : 'you take ' + (1 / H.pace).toFixed(1) + '× estimates');
  return card({
    cls: 'hours-card', id: 'hours-check', title: 'Can I finish?', icon: 'gauge', sub: (H.isR1 ? 'R1 by ' : 'R1 by the end of revision, ') + fmtDS(H.until) + ' · ' + plural(H.days, 'day') + ' left', actions: tag,
    body: html`<div class="hc-nums">
        <div><span class="lbl">Hours needed</span><b>${h(H.need)}</b><small>${plural(H.open, 'chapter')} · ${paceTxt}</small></div>
        <div><span class="lbl">Hours available</span><b>${h(H.available)}</b><small>your targets${H.papers ? ', less ' + plural(H.papers, 'full paper') : ''}</small></div>
        <div><span class="lbl">Needed a day</span><b>${fmt1(H.perDay)}</b><small>you’re averaging ${fmt1(H.recent)}</small></div></div>
      <div class="hbar" role="img" aria-label="${'Hours available cover ' + Math.min(100, Math.round((H.available / H.need) * 100)) + '% of the hours needed'}"><i class="on" style="width:${Math.min(100, (H.available / H.need) * 100).toFixed(1)}%"></i></div>
      <p class="hc-say">${say} ${rate}</p>
      ${H.sepOpen ? html`<p class="hint">${plural(H.sepOpen, 'chapter')} you covered in September count in full. Mark one done if it doesn’t need R1 again.</p>` : ''}
      ${H.verdict !== 'fits' ? html`<a class="btn sm ghost" href="#/study-plan">Open Catch up${icon('arrowR')}</a>` : ''}
      ${syncLine()}`
  });
}
// whether this device is up to date with the others: these numbers come from what's saved here
function syncLine() {
  if (!sync.connected()) return html`<p class="hc-sync off">${icon('cloudOff')}<span>Sync is off on this device, so these numbers use only what’s saved here. <a href="#/settings">Turn it on</a></span></p>`;
  const bad = sync.needsYou();
  return html`<p class="hc-sync ${bad ? 'bad' : ''}">${icon(bad ? 'alert' : 'sync')}<span data-sync-ago>${sync.statusText()}</span>${bad ? html`<a href="#/settings">Fix it</a>` : html`<button type="button" class="btn link" data-act="sync-refresh">Sync now</button>`}</p>`;
}
function whatNowCard(M, W) {
  const T = W.top;
  return html`<section class="wn" aria-label="What now?"><span class="wn-ic">${icon(T.icon)}</span>
    <div class="wn-main"><span class="lbl">What now?</span><b>${T.title}</b><small>${T.why}</small></div>
    ${T.start ? html`<button type="button" class="btn wn-go" data-act="now-go" data-id="${T.id}">${icon(T.focus ? 'play' : 'arrowR')}${T.start}</button>` : ''}
    ${W.also.length ? html`<div class="wn-alt"><span>Or</span>${W.also.map((x) => html`<button type="button" class="btn link" data-act="now-go" data-id="${x.id}">${x.title}</button>`)}</div>` : ''}</section>`;
}
// `same`: What now?'s title; Next up stays out of the way when it would only repeat it
function nextUp(M, B, same) {
  const t = M.t, n = B.n, d = M.todayDay;
  const mk = M.mocks.find((x) => x.date === t && x.status !== 'skipped');
  let lbl = 'Next up', title, sub, act, mm = 0;
  if (mk && mk.marks == null && n >= 17 * 60) { title = 'Enter the marks for mock #' + mk.id; sub = 'P' + M.WMAP[mk.subject].paper + ' ' + mk.subject + ' · ' + mk.bossName + ' · target ' + Math.round(mk.target * 100); act = html`<a class="btn primary" href="#/mocks?id=${mk.id}">${icon('edit')}Enter marks</a>`; mm = mk.id; }
  else if (d && !d.logged && n >= 21 * 60) { title = 'Fill in tonight’s 10 PM log'; sub = 'Hours, pages, steps, push-ups, workout and meals'; act = html`<button type="button" class="btn primary" data-act="quicklog">${icon('logbook')}Open the 10 PM log</button>`; }
  else if (B.cur && (B.cur.kind === 'study' || B.cur.kind === 'mock' || B.cur.kind === 'revision')) { lbl = 'Now · until ' + fmtClock(B.cur.end); title = B.cur.label + ' · ' + B.cur.title; sub = B.next ? 'Then ' + B.next.label + ' at ' + fmtClock(B.next.from) : 'Last block of the day'; act = html`<button type="button" class="btn primary" data-act="timer">${icon('timer')}Start the focus timer</button>`; }
  else if (B.next) { lbl = 'Next · ' + fmtClock(B.next.from); title = B.next.label + ' · ' + B.next.title; sub = 'In ' + fmtMinsLeft(B.next.from - n); act = B.next.kind === 'workout' ? html`<a class="btn primary" href="#/run-5k">${icon('activity')}Open the run plan</a>` : html`<button type="button" class="btn primary" data-act="timer">${icon('timer')}Focus timer</button>`; }
  else if (mk && mk.marks == null) { title = 'Enter the marks for mock #' + mk.id; sub = mk.subject + ' · ' + mk.bossName; act = html`<a class="btn primary" href="#/mocks?id=${mk.id}">${icon('edit')}Enter marks</a>`; mm = mk.id; }
  else { title = d && d.logged ? 'Day logged. Rest well.' : 'Log today before you sleep'; sub = M.quote; act = d && d.logged ? html`<a class="btn primary" href="#/study-plan?date=${addDays(t, 1)}">${icon('calcheck')}See tomorrow</a>` : html`<button type="button" class="btn primary" data-act="quicklog">${icon('logbook')}Open the 10 PM log</button>`; }
  if (same && String(title).trim().toLowerCase() === String(same).trim().toLowerCase()) return '';
  return html`<section class="card hero next-card span-4" aria-label="Next up" ${raw(mm ? 'data-morph="mock-' + mm + '"' : '')}><span class="lbl">${icon('zap')} ${lbl}</span><p class="nu-title">${title}</p><p class="nu-sub">${sub}</p><div class="row wrap" style="margin-top:auto">${act}</div></section>`;
}
const fmtMinsLeft = (m) => (m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60 ? (m % 60) + ' min' : '') : m + ' min');

// ---------- Today's study: the day's goal, then the to-do list block by block (grouping in studyday.js) ----------
function checkRow(M, it, opts = {}) {
  const t = M.t, lbl = (it.done ? 'Mark not done: ' : 'Mark done: ') + it.title;
  let ctl;
  if (it.kind === 'chapter') ctl = html`<button type="button" class="cbx" role="checkbox" aria-checked="${String(it.done)}" data-act="chapter-toggle" data-id="${it.chapterId}" aria-label="${lbl}">${icon('check')}</button>`;
  else if (it.kind === 'plan') ctl = html`<button type="button" class="cbx" role="checkbox" aria-checked="${String(it.done)}" data-act="plan-toggle" data-id="${it.taskId}" data-date="${t}" data-title="${it.title}" aria-label="${lbl}">${icon('check')}</button>`;
  else if (it.kind === 'workout') ctl = html`<button type="button" class="cbx" role="checkbox" aria-checked="${String(it.done)}" data-act="workout-toggle" data-date="${t}" aria-label="${lbl}">${icon('check')}</button>`;
  else if (it.kind === 'task') ctl = html`<button type="button" class="cbx" role="checkbox" aria-checked="${String(it.done)}" data-act="task-toggle" data-id="${it.taskId}" aria-label="${lbl}">${icon('check')}</button>`;
  else ctl = html`<a class="cbx" href="#/mocks?id=${it.mockId}" role="checkbox" aria-checked="${String(it.done)}" aria-label="${it.title}: ${it.done ? 'marks entered' : 'enter marks'}">${icon('check')}</a>`;
  // the revision dose reads as two lines: the timed sets, then the marking
  let parts = it.kind === 'plan' && it.cat === 'Revision' ? String(it.title).split(' · ') : [it.title];
  let small = opts.brief ? '' : it.kind === 'task' ? [it.cat, it.est ? dur(it.est) : ''].filter(Boolean).join(' · ') : it.kind === 'plan' ? [parts.slice(1).join(' · '), it.sub].filter(Boolean).join(' · ') : it.kind === 'mock' ? it.sub : it.status === 'progress' ? 'In progress' : '';
  // a quest whose first line is already the group's heading shows what's under it instead
  if (it.kind === 'plan' && opts.head && noHrs(parts[0]).replace(/:$/, '').endsWith(opts.head)) { parts = [it.sub || 'Done with this block']; small = ''; }
  return html`<li class="check ${it.done ? 'done' : ''}" ${raw(it.kind === 'mock' && it.mockId ? 'data-morph="mock-' + it.mockId + '"' : '')}>${ctl}<span class="li-main"><b>${parts[0]}</b>${small ? html`<small>${small}</small>` : ''}</span>${it.priority === 'high' ? html`<span class="prio p-high">HIGH</span>` : ''}</li>`;
}
// Overdue rescue: the catch-up planner's answer where the day's study is (replan.js, at the pace picked in Catch up).
// Shows while any chapter is overdue: how many and how much plan time, where they'd go, and one tap to use the dates.
function rescue(M) {
  if (!M.overdueCount) return '';
  const pace = paceNow(), R = replan(M, pace), dl = fmtDS(R.deadline);
  const hrs = M.chapters.filter((c) => c.flag === 'overdue').reduce((a, c) => a + (+c.hrs || 0), 0);
  const late = R.pastDeadline && R.finish ? diff(R.deadline, R.finish) : 0;
  const at = pace === 1 ? '' : ' at ' + (PACES.find((p) => p[0] === pace) || [0, ''])[1] + ' pace';
  const say = !R.moves.length ? 'No better dates at this pace. Catch up has slower paces to try.'
    : R.mode === 'fold' ? 'They fit into the room left on lighter days and the buffer day. Nothing else moves, and R1 still ends by ' + fmtDS(R.finish) + ' (deadline ' + dl + ').'
    : R.fits ? 'New dates' + at + ' for ' + plural(R.moves.length, 'chapter') + ', and R1 still ends by ' + fmtDS(R.finish) + ' (deadline ' + dl + ').'
    : 'New dates' + at + ' for ' + plural(R.moves.length, 'chapter') + ', but R1 ends ' + (R.finish ? fmtDS(R.finish) + ', ' + plural(late, 'day') + ' after the ' + dl + ' deadline' : 'after the exam') + ': ' + R.pastDeadline + ' of them land in the revision days after it.' + (R.nowhere.length ? ' ' + plural(R.nowhere.length, 'chapter') + (R.nowhere.length === 1 ? ' doesn’t' : ' don’t') + ' fit before the exam at all.' : '');
  // where the moved chapters land: the first four days
  const ids = new Set(R.moves.map((m) => String(m.id)));
  const land = R.days.map((x) => [x.date, x.ids.filter((id) => ids.has(String(id))).length]).filter((x) => x[1]);
  return html`<div class="notice sd-rescue ${R.fits ? '' : 'warn'}" role="region" aria-label="Overdue chapters">${icon('alert')}
    <div class="grow"><p><b>${plural(M.overdueCount, 'chapter')} overdue</b> · ${fmt1(hrs)} h of plan time</p><p class="sd-say">${say}</p>
      ${land.length ? html`<p class="sd-land"><span class="lbl">Where they go</span>${land.slice(0, 4).map(([dt, n]) => html`<span><b>${dt === M.t ? 'Today' : fmtDS(dt)}</b> +${n}</span>`)}${land.length > 4 ? html`<span>+ ${plural(land.length - 4, 'more day')}</span>` : ''}</p>` : ''}</div>
    <div class="sd-rescue-act">${R.moves.length ? html`<button type="button" class="btn primary sm" data-act="replan-apply">${icon('calcheck')}Use these dates</button>` : ''}<a class="btn ghost sm" href="#/study-plan?catchup=1">Details${icon('arrowR')}</a></div></div>`;
}
function studyCard(M, S) {
  const d = M.todayDay, r = d ? d.rec : store.dayRec(M.t), hrs = +r.hrs || 0, tgt = d ? d.target : 0;
  const chOf = (it) => (it.kind === 'chapter' ? M.chapters.find((c) => c.id === it.chapterId) : null);
  const grp = (g) => {
    const n = g.items.filter((i) => i.done).length, next = g.items.map(chOf).find((c, i) => c && !g.items[i].done);
    return html`<div class="sd-grp${n === g.items.length ? ' all' : ''}"><div class="sd-grp-h"><span class="li-main">${g.tag ? html`<span class="lbl">${g.tag}</span>` : ''}<b>${g.title}</b></span>
      <span class="sd-n">${n === g.items.length ? html`<span class="tone good">${icon('check')}Done</span>` : n + ' / ' + g.items.length}</span>
      ${next ? html`<button type="button" class="icon-btn sm" data-act="focus" data-subject="${next.subject}" data-chapter="${next.id}" aria-label="Deep focus on ${next.name}" title="Deep focus on ${next.name}">${icon('play')}</button>` : ''}</div>
      <ul>${g.items.map((it) => checkRow(M, it, { head: g.title }))}</ul></div>`;
  };
  // the goal in one line, from each block's short name: "Audit R1, Accounts R1, then timed writing and marking"
  const names = [...new Set(S.groups.map((g) => shortGoal(g.title)))].map((s, i) => (i ? midSentence(s) : s));
  const say = names.length > 1 ? names.slice(0, -1).join(', ') + ', then ' + names[names.length - 1] : names[0] || 'Study ' + fmt1(tgt) + ' h';
  const goal = d ? html`<div class="sd-goal"><div class="sd-goal-t"><span class="lbl">Today’s goal · ${fmt1(tgt)} h${S.total ? ' · ' + plural(S.total, 'task') : ''}</span><b>${say}</b></div>
      <span class="sd-goal-n small">${r.hrs == null && !hrs ? 'No hours logged yet' : hrs >= tgt ? html`<span class="tone good">${icon('check')}${fmt1(hrs)} h studied</span>` : html`<b>${fmt1(hrs)} h</b> studied · ${fmt1(tgt - hrs)} h to go`}</span>
      ${meter(tgt ? hrs / tgt : 0, { tone: hrs >= tgt && tgt ? 'good' : '', label: fmt1(hrs) + ' of ' + fmt1(tgt) + ' hours studied today' })}</div>` : '';
  return card({
    cls: 'study-card', id: 'today-study', title: 'Today’s study', icon: 'book', sub: d ? d.label + ' · ' + (d.ramp ? d.ramp.name : d.phase) : 'Outside the plan',
    actions: S.total ? html`<span class="row" style="gap:8px">${ring(S.done / S.total, { size: 36, stroke: 4, label: S.done + ' of ' + S.total + ' study tasks done' })}<span class="small"><b>${S.done}</b> / ${S.total}</span></span>` : '',
    body: S.total || S.also.length ? html`${rescue(M)}${goal}${S.groups.length ? html`<div class="sd-groups">${S.groups.map(grp)}</div>` : empty('No study planned for today.', html`<a class="btn sm" href="#/study-plan">Open the plan</a>`, 'book')}
      ${S.also.length ? html`<div class="sd-also"><span class="lbl">Also today</span><ul>${S.also.map((it) => checkRow(M, it, { brief: true }))}</ul></div>` : ''}` : html`${rescue(M)}${empty('Nothing planned for today.', html`<a class="btn sm" href="#/study-plan">Open the plan</a>`, 'calcheck')}`,
    foot: html`${M.overdueCount ? html`<a class="chip bad" href="#/subjects?flag=overdue">${icon('alert')}See the ${plural(M.overdueCount, 'overdue chapter')}</a>` : ''}<span class="grow"></span><button type="button" class="btn sm ghost" data-act="hyper" title="Hyper study mode · P" aria-keyshortcuts="P">${icon('maximize')}Hyper mode<span class="kbd kbd-hint" aria-hidden="true">P</span></button>${'speechSynthesis' in window ? html`<button type="button" class="btn sm ghost" data-act="brief" title="Read today out loud · V" aria-keyshortcuts="V">${icon('volume')}Brief me<span class="kbd kbd-hint" aria-hidden="true">V</span></button><button type="button" class="btn sm ghost" data-act="ask" title="Ask Vayu · A" aria-keyshortcuts="A">${icon('message')}Ask<span class="kbd kbd-hint" aria-hidden="true">A</span></button>` : ''}<a class="btn sm ghost" href="#/study-plan">Mission briefing${icon('arrowR')}</a>`
  });
}
function logCard(M) {
  const t = M.t, d = M.todayDay;
  if (!d) return card({ cls: 'span-4', title: '10 PM log', icon: 'logbook', body: empty('The 10 PM log covers the plan days, ' + fmtDS(M.FIRST) + ' to ' + fmtDS(M.LAST) + '.', '', 'logbook') });
  const r = d.rec, hp = d.target ? (+r.hrs || 0) / d.target : 0, late = nowMin() >= 21 * 60;
  return card({
    cls: 'span-4 log-card ' + (late && !d.logged ? 'due' : ''), title: '10 PM log', icon: 'logbook',
    sub: d.logged ? 'Logged · +' + fmtN(d.xp) + ' XP so far' : late ? 'It’s time: log today before you sleep' : 'Fill it in as the day goes, finish at 10 PM',
    actions: html`<a class="btn sm ghost" href="#/log">Full log${icon('arrowR')}</a>`,
    body: html`<div class="between wrap" style="gap:12px"><div><span class="lbl">Study hours · target ${fmt1(d.target)} h</span>${meter(hp, { tone: hp >= 0.9 ? 'good' : '', label: 'Hours against target' })}</div>${hoursStepper(t, r.hrs, 'dl-hrs')}</div>
      <div class="field" style="margin-top:14px"><span>Day status</span>${recSeg('days', t, 'status', r.status, [['done', 'Done', 'good'], ['partial', 'Partial', 'warn'], ['missed', 'Missed', 'bad']], 'Day status')}</div>
      <div class="fields" style="margin-top:12px">${numField('days', t, 'pages', r.pages, 'Pages · ' + d.pagesT, { pre: 'dl' })}${numField('days', t, 'steps', r.steps, 'Steps', { pre: 'dl', step: 100 })}</div>
      ${!d.isRest ? html`<div class="field" style="margin-top:12px"><span>Workout · ${d.workout}</span>${recSeg('days', t, 'workoutDone', r.workoutDone, [['Yes', 'Done', 'good'], ['No', 'Skipped', 'bad']], 'Workout done')}</div>` : ''}
      <p class="hint">${icon('flame')} No-zero streak <b>${M.noZero.streak}</b>${M.noZero.best > M.noZero.streak ? ' (best ' + M.noZero.best + ')' : ''} · minimum ${d.minHrs} h. Push-ups, meals and notes are in the <button type="button" class="btn link" data-act="quicklog">quick log</button>.${pwa.reminder().on ? '' : html` <a href="#/settings" class="btn link">Turn on the 10 PM reminder</a>`}</p>`
  });
}
function runCard(M) {
  const R = M.run5k, t = M.t, rt = M.runs.find((r) => r.date === t && r.session !== 'Extra');
  const r = rt || M.run.next;
  if (!r) return card({ cls: 'span-3 soft', title: 'Running', icon: 'activity', body: empty('The run plan is complete.', '', 'activity') });
  const today = r.date === t, in5 = r.date >= R.R.start && r.date <= R.R.last;
  const ni = (f, label, step, max) => html`<label class="field"><span>${label}</span><input class="in sm" id="${'dr-' + f}" type="number" inputmode="decimal" min="0" ${raw(max ? 'max="' + max + '"' : '')} step="${step}" ${bind('runs', r.date, f, 'num')} value="${r[f] == null ? '' : r[f]}"></label>`;
  const daysTo = diff(t, R.R.race);
  // the last runs of 2 km or more without walk breaks, each as the 5 km time it predicts
  const curve = runCurve(sortBy(M.runs.filter((x) => x.total != null && x.km >= 2 && x.walked !== 'Yes'), (x) => x.date).slice(-10).map((x) => ({ date: x.date, sec: R.pred5Of(x), tip: [fmtD(x.date), fmt1(x.km) + ' km in ' + mmss(x.total), 'Predicts ' + mmss(R.pred5Of(x)) + ' for 5 km'] })), R.R.sec);
  return card({
    cls: 'span-3 run-card', title: today ? 'Today’s run' : 'Next run', icon: 'activity',
    sub: (today ? 'Today' : fmtD(r.date)) + ' · ' + r.session,
    actions: linkBtn(in5 ? '#/run-5k' : '#/health', in5 ? '5K plan' : 'Run plan'),
    body: html`<p class="small" style="margin-bottom:12px">${r.workout}</p>
      ${today ? html`<div class="run-in">${ni('km', 'km', '0.01')}${ni('min', 'min', '1')}${ni('sec', 'sec', '1', 59)}</div>
        <div class="row wrap" style="margin-top:10px"><button type="button" class="tog" ${bind('runs', r.date, 'walked', 'sel')} data-v="Yes" aria-pressed="${String(r.walked === 'Yes')}">Walk breaks</button>${r.total != null ? html`<span class="chip good">${icon('check')}${mmss(r.total)} · ${mmss(r.pace)} /km</span>` : ''}</div>` : ''}
      <div class="run-goal"><div class="between small"><span class="muted">5 km in 30:00${curve ? ' · predicted from each run' : ''}</span><b>${pct(R.progress)}</b></div>${curve || meter(R.progress, { thin: true, label: 'Progress to 5 km in 30:00' })}${daysTo < 0 && t > R.R.last && !R.achieved ? '' : html`<p class="small muted" style="margin-top:6px">${daysTo > 0 ? 'Race on ' + fmtD(R.R.race) + ' · ' + plural(daysTo, 'day') : daysTo === 0 ? 'Race day · 8 AM' : R.achieved ? 'Goal reached' : 'Backup race ' + fmtD(R.R.last)}</p>`}</div>`
  });
}

// ---------- Progress: level, streak and badges ----------
function rankTiles(M) {
  const K = M.kpi, rankName = String(M.rank ? M.rank.name : '').replace(/^\S+\s/, ''), nextName = M.nextRank ? String(M.nextRank.name).replace(/^\S+\s/, '') : '';
  const nb = M.badges.length, left = nb - M.badgeCount;
  const last14 = M.days.filter((d) => d.date <= M.t).slice(-14).map((d) => { const h = M.hoursOn(d.date); return { s: d.hit ? 'met' : d.date === M.t ? 'now' : h > 0 ? 'part' : d.target ? 'miss' : 'off', tip: [d.date === M.t ? 'Today' : fmtD(d.date), fmt1(h) + ' of ' + fmt1(d.target) + ' h', d.hit ? 'Counts for the streak' : ''] }; });
  return html`<div class="tiles rank-tiles">
    <a class="tile hero" href="#/level"><span class="lbl">${icon('award')}Level and rank</span><span class="value">Level ${M.level}<small> · ${rankName}</small></span>
      ${meter(M.lvProg, { label: 'XP to the next level' })}
      <span class="tile-foot"><span>${fmtN(M.xp)} XP · ${fmtN(M.lvNext - M.xp)} to level ${M.level + 1}</span>${nextName ? html`<span>· ${nextName} at level ${M.nextRank.level}</span>` : ''}</span></a>
    <a class="tile" href="#/level"><span class="lbl">${icon('flame')}Study streak</span><span class="value"><span data-count="${K.streak.cur}">${K.streak.cur}</span><small> ${K.streak.cur === 1 ? 'day' : 'days'}</small></span>
      ${dayDots(last14)}
      <span class="tile-foot"><span>Best ${K.streak.best} · next milestone ${K.streak.next} days</span></span></a>
    <a class="tile" href="#/level"><span class="lbl">${icon('trophy')}Badges</span><span class="value"><span data-count="${M.badgeCount}">${M.badgeCount}</span><small> / ${nb}</small></span>
      ${medals(M.badges)}
      <span class="tile-foot"><span>${left ? plural(left, 'badge') + ' still to unlock' : 'Every badge unlocked'}</span></span></a>
  </div>`;
}
function milestonesCard(M) {
  const up = M.milestones.filter((m) => !m.hidden && m.date >= M.t).slice(0, 5);
  return card({
    cls: 'span-6 coming-card', title: 'Coming up', icon: 'flag', actions: linkBtn('#/calendar', 'Calendar'),
    body: up.length ? html`<ol class="timeline">${up.map((m) => html`<li class="${m.status}"><span class="tl-date">${m.date === M.t ? 'Today' : fmtDS(m.date)}<br><small>${diff(M.t, m.date) > 0 ? 'in ' + diff(M.t, m.date) + ' d' : ''}</small></span><span class="tl-body"><b>${m.title}</b><small>${m.desc}</small></span></li>`)}</ol>` : empty('No milestones ahead.', '', 'flag')
  });
}
// ---------- Final month: the road to the six papers, today's revision and the full papers ----------
function finalCard(M) {
  const t = M.t, st = M.st, Q = M.revq, W = (k) => M.WMAP[k] || {}, d1 = diff(t, st.examDate);
  const pass = st.passLine, ff = finalFrom(st), papers = M.mocks.map((m) => ({ id: m.id, date: m.date, w: W(m.subject), score: m.score, target: m.target, skipped: m.status === 'skipped' }));
  const likely = {}; M.outlook.papers.forEach((p) => { if (p.seen) likely[p.key] = p.likely; });
  const stations = M.worlds.map((w) => ({ w, date: EXAM[w.key], r3: w.chapters ? w.rev2 / w.chapters : 0, likely: likely[w.key] == null ? null : likely[w.key], href: '#/subjects?world=' + w.key })).filter((x) => x.date).sort((a, b) => (a.date < b.date ? -1 : 1));
  const road = examRoad({ t, from: ff, exam: st.examDate, papers, pass, stations, phases: M.phases.filter((p) => p.to >= ff && p.from < st.examDate).map((p) => ({ name: String(p.name).replace(/^.*? · /, ''), from: p.from, to: p.to })) });
  const head = (ic, lbl, big, sub, btn) => html`<div class="fm-h"><span class="grow"><span class="lbl">${icon(ic)}${lbl}</span><p class="fm-big">${big}<small>${sub}</small></p></span>${btn}</div>`;
  const rows = Q.today.slice(0, 3).map((x) => html`<li><i class="dot" style="--c:${W(x.c.subject).c}"></i><span class="li-main"><b>#${x.c.id} ${x.c.name}</b><small>${x.round} · ${W(x.c.subject).code} ${W(x.c.subject).short}${x.late > 0 ? ' · ' + plural(x.late, 'day') + ' late' : ''}</small></span><button type="button" class="icon-btn sm" data-act="rev-focus" data-id="${x.c.id}" aria-label="Deep focus on ${x.round} of ${x.c.name}" title="Deep focus">${icon('play')}</button></li>`);
  const rev = html`<div class="fm-col">${head('revision', 'Revise today', html`<b data-count="${Q.today.length}">${Q.today.length}</b>`, (Q.today.length === 1 ? 'chapter' : 'chapters') + ' due' + (Q.waiting ? ' · ' + Q.waiting + ' waiting' : ''), html`<a class="btn sm" href="#/revision">Open Revision${icon('arrowR')}</a>`)}
    ${rows.length ? html`<ul class="fm-list">${rows}</ul>` : html`<p class="small muted">${Q.upcoming.length ? 'Nothing due today. Next on ' + fmtDS(Q.upcoming[0].due) + '.' : 'Nothing due.'}</p>`}</div>`;
  // the full papers: the next one planned, or once they're all behind you, the ones still without marks
  const open = M.mocks.filter((x) => x.status !== 'skipped' && x.score == null), nx = sortBy(open.filter((x) => x.date >= t), (x) => x.date)[0];
  const gaps = sortBy(open.filter((x) => x.date < t), (x) => x.date), taken = sortBy(M.mocks.filter((x) => x.score != null), (x) => x.takenAt || x.date);
  const row = (x, say) => html`<li ${raw('data-morph="mock-' + x.id + '"')}><i class="dot" style="--c:${W(x.subject).c}"></i><span class="li-main"><b>${W(x.subject).code} ${W(x.subject).short}</b><small>${say}</small></span>${x.score != null ? html`<span class="fm-mk">${bullet(x.score * 100, { pass: Math.round(pass * 100), target: Math.round(x.target * 100) })}<b class="num">${Math.round(x.score * 100)}</b></span>` : html`<a class="btn sm ghost" href="#/mocks?id=${x.id}">Enter marks</a>`}</li>`;
  const recent = taken.slice(-3).reverse().map((x) => row(x, fmtD(x.takenAt || x.date) + (x.score < pass ? ' · below pass' : '')));
  const mock = html`<div class="fm-col">${nx
    ? head('mocks', 'Next full paper', html`<b>${W(nx.subject).code} ${W(nx.subject).short}</b>`, (nx.date === t ? 'today' : fmtD(nx.date) + ' · in ' + plural(diff(t, nx.date), 'day')) + ' · target ' + Math.round(nx.target * 100), html`<a class="btn sm" href="#/mocks?id=${nx.id}">${nx.date <= t ? 'Enter marks' : 'Mock Tests'}${icon('arrowR')}</a>`)
    : gaps.length ? head('mocks', 'Full papers', html`<b>${gaps.length}</b>`, 'without marks · write or enter them', html`<a class="btn sm" href="#/mocks">Mock Tests${icon('arrowR')}</a>`)
      : head('mocks', 'Full papers', html`<b>${taken.length}</b>`, 'written · the last three', html`<a class="btn sm" href="#/mocks">Mock Tests${icon('arrowR')}</a>`)}
    ${!nx && gaps.length ? html`<ul class="fm-list">${gaps.slice(-3).reverse().map((x) => row(x, 'planned for ' + fmtD(x.date)))}</ul>` : recent.length ? html`<ul class="fm-list">${recent}</ul>` : html`<p class="small muted">No marks entered yet.</p>`}</div>`;
  return card({
    cls: 'final-card', id: 'final-month', title: 'Final month', icon: 'flag',
    sub: (d1 > 0 ? plural(d1, 'day') + ' to Paper 1' : d1 === 0 ? 'Paper 1 today' : 'The exams are on') + ' · full papers by their marks, then the six papers ringed by how much of each has had R3',
    body: html`${road}<div class="fm-grid">${rev}${mock}</div>`
  });
}

function welcome(M) {
  if (store.S.meta.welcomeDismissed) return '';
  return html`<section class="notice welcome" role="region" aria-label="Getting started">${icon('info')}<div class="grow"><p><b>Your plan is loaded:</b> 110 days, 105 chapters, 27 full papers and 43 runs.</p><p class="muted">Logged progress from the original GOD’S PLAN app isn’t in the plan file. Download a backup there (Tools → Download backup) and import it here to bring it across.</p></div>
    <div class="row wrap"><label class="btn sm">${icon('upload')}Import a backup<input type="file" accept=".json,application/json" data-change="import" class="sr-only"></label><button type="button" class="btn sm ghost" data-act="welcome">Got it</button></div></section>`;
}

// a phone: the width where the bottom bar takes over (shell.js); crossing it (a rotate, a resized window) redraws
const PHONE = '(max-width: 767px)', LEAD = ['whatnow', 'plan'];
const phone = () => { try { return matchMedia(PHONE).matches; } catch (e) { return false; } };
try { matchMedia(PHONE).addEventListener('change', () => { if (currentView() === view) renderSoon(); }); } catch (e) { /* an old browser keeps the order it opened with */ }

const view = {
  head(M) {
    // the day of the journey is the title (unslop: the period, not a greeting); the date sits above it
    return {
      eyebrow: esc(fmtLong(M.t)),
      title: esc(M.journey.num ? 'Day ' + M.journey.num + ' of ' + M.journey.days : 'Dashboard'),
      sub: raw(esc(M.act) + ' · <span class="quote">“' + esc(M.quote) + '”</span>'),
      actions: raw('<a class="btn" href="#/study-plan">' + icon('calcheck') + 'Today’s plan</a><button type="button" class="btn" data-act="focus">' + icon('target') + 'Deep focus</button><button type="button" class="btn primary" data-act="quicklog">' + icon('logbook') + '10 PM log</button>')
    };
  },
  render(M) {
    const B = blockState(M);
    const wk = promptWeek(M.t);
    const review = wk ? html`<section class="notice review-prompt" role="region" aria-label="Week in review">${icon('analytics')}<div class="grow"><p><b>Your week in review is ready</b> · ${fmtDS(wk)} – ${fmtDS(addDays(wk, 6))}</p><p class="muted">Hours, chapters, papers and mistakes against last week, with one focus for next week.</p></div><div class="row wrap"><button type="button" class="btn sm primary" data-act="review">Open the review</button><button type="button" class="btn sm ghost" data-act="review-later">Not now</button></div></section>` : '';
    const W = whatNow(M, nowMin()), wnOn = isShown('whatnow'), S = studyPlan(M, B);
    const parts = {
      whatnow: whatNowCard(M, W), next: nextUp(M, B, wnOn ? W.top.title : ''), timetable: timetableCard(M, B),
      meters: html`<div class="meters">${targetMeters(M)}</div>`, plan: studyCard(M, S), log: logCard(M), run: runCard(M),
      finish: hoursCard(M), coming: milestonesCard(M), rank: rankTiles(M), content: contentCard(M)
    };
    const meta = {
      now: esc(fmtClock(B.n) + ' · ' + (B.cur ? B.cur.label + ' until ' + fmtClock(B.cur.end) : B.next ? 'free until ' + fmtClock(B.next.from) : 'day done')),
      today: S.total ? esc(S.done + ' of ' + S.total + ' study tasks done') : '',
      progress: '<a href="#/analytics">Analytics' + icon('arrowR') + '</a>'
    };
    // on a phone the day starts at the top: the countdown, then What now? and Today's study, then everything else
    const lead = phone() ? LEAD.filter((id) => isShown(id) && String(parts[id] || '').trim()) : [];
    const inBands = Object.assign({}, parts); lead.forEach((id) => { inBands[id] = ''; });
    const bands = BANDS.map(([b, name]) => {
      const cells = bandCells(b, inBands);
      return cells ? '<section class="band" data-jump="' + name + '" aria-labelledby="band-' + b + '"><div class="band-h"><h2 id="band-' + b + '">' + name + '</h2>' + (meta[b] ? '<span class="band-meta">' + meta[b] + '</span>' : '') + '</div><div class="grid band-g">' + cells + '</div></section>' : '';
    }).join('');
    const sum = isShown('summary') ? summary(M, lead.length > 0) : '', [cd, tiles] = Array.isArray(sum) ? sum : [sum, ''];
    const first = lead.length ? '<div class="dash-lead">' + lead.map((id) => String(parts[id])).join('') + '</div>' : '';
    return html`${welcome(M)}${review}${cd}${jan1(M)}${raw(first)}${tiles}${finalOn(M) ? finalCard(M) : ''}${raw(bands)}
      <div class="dash-foot"><button type="button" class="btn ghost sm" data-act="dash-customise">${icon('grid')}Customise the dashboard</button></div>`;
  },
  after(page, M, q, enter) {
    livedays.watch(page);   // the days to 1 Jan run down every moment
    playTurn(page);
    paperTurn(page, M);
    // the countdown docks in the top bar as it scrolls away (once the jump bar is in place, so it knows where the bars end)
    setTimeout(() => cddock.watch(page && page.isConnected ? page.querySelector('.ds-cd') : null), 0);
    // coming to the page: the figures arrive, the days first, then the clock (on the board, the flaps settle)
    const cd = page && page.querySelector('.ds-cd');
    if (!enter || !cd) return;
    if (board.boardOn()) { if (!cd.querySelector('[data-flap-turn]')) board.settle(cd); return; }
    const big = cd.querySelector('.cd-d.rl');
    if (big && !big.dataset.hold) rollIn(big, { delay: 120, stagger: 80 });
    cd.querySelectorAll('.cd-clock .rl').forEach((el, i) => rollIn(el, { delay: 300 + i * 90, stagger: 45 }));
  },
  changes: {
    import: async (el) => {
      const f = el.files && el.files[0]; if (!f) return;
      try {
        const o = JSON.parse(await f.text());
        const res = await store.importBackup(o, f.name);
        store.setMeta('welcomeDismissed', true);
        toast(res.full ? 'Backup restored · everything replaced' : 'Original tracker progress imported', { icon: 'checkCircle', ms: 4000 });
      } catch (e) { toast(e.message || 'That file couldn’t be read.', { tone: 'bad', ms: 5000 }); }
      el.value = '';
    }
  }
};
export default view;
