/* Hyper study mode (H, or P): one full screen for the study day, with the rest of the app out of the way.
   - Timer: a session on the paper and chapter picked in Subjects (or general study) for 25, 50 or 90 minutes
     (your timer lengths), then pause, "Lost focus", end early or a 5-minute break. It is the same deep focus
     timer as everywhere else (timer.js): the minutes go to today's study hours, and a finished session opens
     the usual completion screen on top (focus.js). The dial is one quiet instrument: a hairline ring whose glowing
     head (in the paper's colour) moves on a frame at a time, a dot that circles once a minute, light figures that
     roll as they change, round controls and a length picker whose thumb slides. Today's sessions sit underneath as
     coloured blocks.
   - Subjects: the six papers, each with a ring of R1 chapters done and this week's focus time; the chosen
     paper's chapters (today's first, then in progress, overdue and next) to tick off, tap to pick for the next
     session, or ▶ to start one on right away.
   - Today's goal: the day's hours as one block per target hour (the running session's minutes shown lighter as
     they build), today's timetable as a strip with a needle at the time now, and the study to-do list
     (studyday.js); today's run when one is planned (log the km and time here); push-ups as a ring with
     +5 / +10 / +20.
   - Days left: a live countdown to the next paper (Paper 1 until it starts) in large light figures, the clock
     rolling over on the second, and the road there as a ruler, one hairline a day to the last paper, with today,
     the full papers, the R1 deadline and the finish line marked (split-flap days on the Exam hall board).
   While a session is on, a hairline along the top bar fills with it, the top bar carries a small timer on
   narrower screens and the browser tab shows the time left. H, P, Esc or Exit leaves; Space starts or pauses
   the timer; F full screen; B a 5-minute break;
   following a link leaves too. It stays open through a
   reload (pref 'hyper') and keeps the screen awake where the browser allows it. Menus, dialogs, toasts, the
   voice caption and the deep focus screens sit above it; the app underneath is inert while it is open. */
import { html, raw, esc, fmt1, fmtN, fmtD, fmtDS, fmtMins, fmtClock, plural, mmss, diff, addDays, nowMin, now, clamp01, sortBy, reducedMotion } from './util.js';
import { icon } from './icons.js';
import * as board from './board.js';
import { confirm, toast } from './components.js';
import { pref, setPref } from './prefs.js';
import * as store from './store.js';
import * as timer from './timer.js';
import { model } from './model.js';
import { weekBySubject } from './focus.js';
import { EASE, EASE_IN, SPRING, SPRING_POP } from './motion.js';
import { blockState, studyPlan, noHrs, shortGoal, midSentence } from './studyday.js';
import { rollHTML, roll, rollIn } from './roll.js';
import { nextPaper } from './drill.js';

// the dial (a 300 × 300 face): the session ring and the outer orbit the minute dot travels
const RA = 128, CA = 2 * Math.PI * RA, RO = 144, CI = 2 * Math.PI * 115;
let el = null, unsub = null, clockT = 0, soonT = 0, lock = null, pending = false, prevFocus = null, blockKey = '';
let curName = '', baseTitle = '', shownTitle = '', askedTitle = '', popped = null, fsMine = false, titleObs = null;
// motion: when the session on now started (the wind-up), whether one was on at the last redraw, the last-minute
// stage the dial was drawn in, and hours waiting to land in Today's goal
let windAt = 0, prevLive = null, lastK = '', landQ = null, floodUntil = 0, duskC = '';
// the dial's frame loop: the parts it moves, when the ring last swept round (opening, a start, the last minute),
// and whether the last frame was in the last minute; the countdown's second-aligned tick
let D = null, raf = 0, sweepAt = 0, wasLast = false, cdT = 0;
const SWEEP = 900;

export const isOpen = () => !!el;

// ---------- what the next session is on: today's pick, else the first open chapter planned for today ----------
function pick(M) {
  const p = pref('hyperPick');
  if (p && p.date === M.t && (p.kind === 'general' || M.WMAP[p.subject])) return p;
  const it = M.focus.items.find((i) => i.kind === 'chapter' && !i.done), ch = it ? M.chapters.find((c) => c.id === it.chapterId) : null;
  const fs = pref('focusSubject');
  return { date: M.t, kind: 'subject', subject: ch ? ch.subject : M.WMAP[fs] ? fs : 'Accounts', chapterId: ch ? ch.id : '' };
}
const setPick = (M, o) => { setPref('hyperPick', Object.assign({}, pick(M), o, { date: M.t })); render(); };
const lengths = (M) => { const st = M.st.timer || {}; return [...new Set([+st.pomodoro || 25, +st.deep || 50, 90])].sort((a, b) => a - b); };
const minutes = (M) => { const L = lengths(M), m = +pref('hyperMinutes', pref('focusMinutes', 50)); return L.includes(m) ? m : L[Math.min(1, L.length - 1)]; };
const label = (M, f) => {
  if (!f || f.kind !== 'subject') return { name: 'General study', sub: 'Any paper', c: 'var(--ink-3)' };
  const w = M.WMAP[f.subject] || {}, ch = f.chapterId ? M.chapters.find((c) => String(c.id) === String(f.chapterId)) : null;
  return { name: (w.code ? w.code + ' ' : '') + (w.short || f.subject), sub: ch ? '#' + ch.id + ' ' + ch.name : 'Any chapter', c: w.c || 'var(--ink)' };
};
const live = () => timer.running() || timer.state().remaining != null;
const endsAt = (s) => { const e = new Date(s.endsAt); return fmtClock(e.getHours() * 60 + e.getMinutes()); };
// minutes of the focus session on now (they reach today's hours when it ends)
const sessionMins = () => { const s = timer.state(); return live() && timer.MODES[s.mode].focus ? Math.max(0, Math.floor((s.dur - timer.remaining()) / 60)) : 0; };

// ---------- 1. timer ----------
// One quiet instrument. The dial is a hairline ring: the arc still to go runs from a glowing head, in the paper's
// colour, clockwise round to twelve o'clock, and the head moves on a frame at a time as the session goes (paint).
// A small dot circles the outer orbit once a minute, so the dial is alive between minutes. Sixty hairline marks sit
// inside, every fifth a little stronger. In the last minute the ring becomes that minute: it sweeps back round to
// full and the arc is the seconds left. The figures are light and roll as they change (roll.js).
const arcAttrs = (f) => 'stroke-dasharray="' + (CA * f).toFixed(2) + ' ' + CA.toFixed(2) + '" stroke-dashoffset="' + (-CA * (1 - f)).toFixed(2) + '"';
function dial(f) {
  const mi = CI / 60, ma = CI / 12, y = 150 - RA;
  return raw('<svg viewBox="0 0 300 300" aria-hidden="true"><defs><filter id="ht-blur" x="-2" y="-2" width="5" height="5"><feGaussianBlur stdDeviation="5"/></filter></defs>' +
    '<g fill="none" transform="rotate(-90 150 150)">' +
    '<circle class="ht-tk" cx="150" cy="150" r="115" stroke-width="5" stroke-dasharray="0.8 ' + (mi - 0.8).toFixed(3) + '" stroke-dashoffset="0.4"/>' +
    '<circle class="ht-tk ht-tk-m" cx="150" cy="150" r="115" stroke-width="9" stroke-dasharray="1.2 ' + (ma - 1.2).toFixed(3) + '" stroke-dashoffset="0.6"/>' +
    '<circle class="ht-orbit" cx="150" cy="150" r="' + RO + '" stroke-width="1"/>' +
    '<circle class="ht-track" cx="150" cy="150" r="' + RA + '" stroke-width="2"/>' +
    '<circle class="ht-arc" data-ht="arc" cx="150" cy="150" r="' + RA + '" stroke-width="3.5" stroke-linecap="round" ' + arcAttrs(f) + '/></g>' +
    '<g class="ht-head" data-ht="head" style="transform:rotate(' + (360 * (1 - f)).toFixed(2) + 'deg)"><circle class="ht-halo" cx="150" cy="' + y + '" r="9" filter="url(#ht-blur)"/><circle class="ht-dot" cx="150" cy="' + y + '" r="5.5"/></g>' +
    '<g class="ht-sec" data-ht="sec"><circle cx="150" cy="' + (150 - RO) + '" r="2.6"/></g></svg>');
}
// today's focus sessions as blocks, each as wide as its minutes, in its paper's colour
function sessionStrip(M, today) {
  if (!today.length) return '';
  const name = (x) => { const w = M.WMAP[x.subject]; return w ? w.code + ' ' + w.short : 'General study'; };
  return html`<div class="hy-strip" role="img" aria-label="${'Today’s sessions: ' + today.map((x) => name(x) + ' ' + fmtMins(x.minutes)).join(', ')}">${today.slice(-16).map((x) => { const w = M.WMAP[x.subject]; return html`<i style="${'flex-grow:' + Math.max(1, +x.minutes || 0) + ';--c:' + (w ? w.c : 'var(--on-hero-2)')}" title="${name(x) + ' · ' + fmtMins(x.minutes)}"></i>`; })}</div>`;
}
// a round control with its word under it; the middle one is the big one
const tBtn = (id, act, ic, word, aria, main, badge) => html`<button type="button" class="${'ht-btn' + (main ? ' main' : '')}" id="${id}" data-hy="${act}" aria-label="${aria}"><span class="ht-ic">${icon(ic)}${badge ? html`<em>${badge}</em>` : ''}</span><small aria-hidden="true">${word}</small></button>`;
const tGap = raw('<span class="ht-btn ht-gap" aria-hidden="true"></span>');
function timerPanel(M, P) {
  const s = timer.state(), on = live(), run = timer.running(), isBreak = on && !timer.MODES[s.mode].focus;
  const L = on ? (s.deep ? label(M, s.focus) : { name: timer.MODES[s.mode].label, sub: isBreak ? 'Stand up, drink water, rest your eyes' : 'Counts towards today’s study hours', c: 'var(--on-hero-2)' }) : label(M, P);
  const N = label(M, P), next = on && (N.name + N.sub !== L.name + L.sub) ? N : null;   // picked in Subjects for after this one
  const mins = minutes(M), r = on ? timer.remaining() : mins * 60, dur = on ? s.dur : mins * 60;
  const last = on && !isBreak && r <= 60, ten = last && run && r <= 10, f = clamp01(r / (last ? 60 : dur));
  const pc = isBreak ? 'var(--good-mark)' : L.c.indexOf('--ink') >= 0 || L.c.indexOf('--on-hero') >= 0 ? 'var(--on-hero)' : L.c;
  const cls = (on ? ' is-on' : '') + (run ? ' is-run' : '') + (on && !run ? ' is-paused' : '') + (isBreak ? ' is-break' : '') + (last ? ' is-last' : '') + (ten ? ' is-ten' : '');
  const say = on ? (run ? (isBreak ? 'On a break' : last ? 'Last minute' : 'In focus') : 'Paused') : 'Ready';
  const today = store.list('sessions').filter((x) => x.date === M.t && timer.MODES[x.mode] && timer.MODES[x.mode].focus), fm = today.reduce((a, x) => a + (+x.minutes || 0), 0);
  const LS = lengths(M), li = Math.max(0, LS.indexOf(mins));
  // the lengths, with a thumb that slides to the one chosen (render moves it)
  const len = on ? '' : html`<div class="ht-len" role="group" aria-label="Session length" style="${'--n:' + LS.length + ';--i:' + li}"><i class="ht-thumb" aria-hidden="true"></i>${LS.map((n) => html`<button type="button" id="${'hy-len-' + n}" data-hy="len" data-v="${n}" aria-pressed="${String(n === mins)}" aria-label="${n + ' minutes'}">${n}<small aria-hidden="true">min</small></button>`)}</div>`;
  const nd = +s.distractions || 0;
  const ctl = !on ? [tBtn('hy-break', 'break', 'leaf', 'Break', 'Take a 5-minute break'), tBtn('hy-go', 'go', 'play', 'Start', 'Start a ' + mins + '-minute session', true), tGap]
    : isBreak ? [tBtn('hy-skip', 'skip', 'skipF', 'Skip', 'Skip the break'), tBtn('hy-toggle', 'toggle', run ? 'pause' : 'play', run ? 'Pause' : 'Resume', run ? 'Pause the break' : 'Resume the break', true), tGap]
      : [s.deep ? tBtn('hy-lost', 'lost', 'wave', 'Lost focus', 'Lost focus' + (nd ? ', ' + nd + ' so far' : ''), false, nd || '') : tGap,
        tBtn('hy-toggle', 'toggle', run ? 'pause' : 'play', run ? 'Pause' : 'Resume', (run ? 'Pause' : 'Resume') + ' the session', true),
        tBtn('hy-end', 'end', 'stop', 'End', 'End this session')];
  const cap = on ? (run ? (last ? 'last minute' : (isBreak ? 'break · ends ' : 'ends ') + endsAt(s)) : 'paused') : 'minutes';
  return html`<section class="${'hy-panel hy-timer' + cls}" aria-labelledby="hy-h-timer" style="${'--pc:' + pc}" data-mins="${mins}">
    <div class="ht-top"><h2 id="hy-h-timer" class="sr-only">Timer</h2><span class="ht-state"><i aria-hidden="true"></i>${say}</span><span class="ht-tot">${fm ? fmtMins(fm) + ' today' : ''}</span></div>
    <div class="hy-tbody">
      <div class="ht-what"><b><i class="dot" style="${'--c:' + L.c}"></i>${L.name}</b><span>${L.sub}</span></div>
      <div class="${'hy-ring' + (run ? ' on' : '')}">${dial(f)}
        <div class="hy-time"><span class="ht-digits rl" aria-hidden="true" data-roll="${mmss(r)}">${raw(rollHTML(mmss(r)))}</span><span class="sr-only" ${raw(on ? 'data-timer-text' : '')} role="timer" aria-live="off">${mmss(r)}</span><small>${cap}</small></div></div>
      ${len}
      <div class="ht-ctl">${ctl}</div>
      ${next ? html`<p class="hy-next"><span>Next</span> ${next.name}${next.sub !== 'Any chapter' && next.sub !== 'Any paper' ? ' · ' + next.sub : ''}</p>` : ''}
      <div class="hy-sess">${sessionStrip(M, today)}<p>${today.length ? plural(today.length, 'session') + ' · ' + fmtMins(fm) + ' focused today' : 'No focus sessions yet today'}<span class="kbd-hint" aria-hidden="true"> · <kbd class="kbd">Space</kbd> ${!on ? 'starts' : run ? 'pauses' : 'resumes'}</span></p></div>
    </div></section>`;
}
// the frame loop: the arc, the head and the minute dot move every frame while a session runs; the figures roll on
// each new second. A sweep (opening, a start, the last minute) winds the ring round to where it should be.
function paint() {
  raf = 0;
  if (!el || !D || !D.arc.isConnected) return;
  const s = timer.state(), on = live(), run = timer.running(), focus = on && timer.MODES[s.mode].focus;
  const r = on ? timer.remaining() : D.mins * 60, last = focus && r <= 60;
  if (last && !wasLast && on && !reducedMotion()) sweepAt = performance.now();   // into the last minute: the ring winds back to full
  wasLast = last;
  let f = clamp01(r / (on ? (last ? 60 : s.dur) : D.mins * 60));
  const k = sweepAt ? (performance.now() - sweepAt) / SWEEP : 1;
  if (k < 1) f *= 1 - Math.pow(1 - Math.max(0, k), 3); else sweepAt = 0;
  D.arc.setAttribute('stroke-dasharray', (CA * f).toFixed(2) + ' ' + CA.toFixed(2));
  D.arc.setAttribute('stroke-dashoffset', (-CA * (1 - f)).toFixed(2));
  D.arc.style.opacity = f < 0.003 ? '0' : '';
  D.head.style.transform = 'rotate(' + (360 * (1 - f)).toFixed(2) + 'deg)';
  if (on) D.sec.style.transform = 'rotate(' + ((((s.dur - r) % 60) + 60) % 60 * 6).toFixed(2) + 'deg)';
  if (on && Date.now() - windAt > 800) roll(D.digits, mmss(r), { dir: -1 });
  if ((on && run) || k < 1) raf = requestAnimationFrame(paint);
}
const kick = () => { if (!raf && el && !document.hidden) raf = requestAnimationFrame(paint); };

// ---------- 2. subjects ----------
// a paper's R1 chapters done, as a small ring in the paper's colour
function donut(pct, c) {
  const k = 2 * Math.PI * 14, p = clamp01(pct);
  return raw('<svg class="hy-donut" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="14" fill="none" stroke="var(--track)" stroke-width="4.5"/>' +
    (p > 0 ? '<circle class="hy-donut-v" cx="18" cy="18" r="14" fill="none" stroke="' + esc(c) + '" stroke-width="4.5" stroke-linecap="' + (p > 0.03 ? 'round' : 'butt') + '" stroke-dasharray="' + (k * p).toFixed(2) + ' ' + k.toFixed(2) + '" transform="rotate(-90 18 18)" style="--len:' + (k * p).toFixed(2) + '"/>' : '') +
    '<text x="18" y="18" dy=".35em" text-anchor="middle">' + Math.round(p * 100) + '</text></svg>');
}
function chapterList(M, subject) {
  const t = M.t, ch = M.chapters.filter((c) => c.subject === subject);
  const todays = ch.filter((c) => c.planned === t), rank = (c) => (c.status === 'progress' ? 0 : c.flag === 'overdue' ? 1 : 2);
  const rest = sortBy(ch.filter((c) => c.status !== 'done' && c.planned !== t), (c) => rank(c) + '|' + c.planned);
  // what's still to do first (today's, in progress, overdue, next), then today's finished ones to untick if needed
  return todays.filter((c) => c.status !== 'done').concat(rest).slice(0, 10).concat(todays.filter((c) => c.status === 'done'));
}
function subjectsPanel(M, P) {
  const wk = weekBySubject(M.t), list = chapterList(M, P.subject), w0 = M.worlds.find((w) => w.key === P.subject) || M.worlds[0];
  const on = live(), mins = minutes(M);
  const paper = (w) => {
    const sel = P.subject === w.key, fm = wk[w.key] || 0;
    const say = w.code + ' ' + w.short + ': ' + w.done + ' of ' + w.chapters + ' R1 chapters done' + (w.overdue ? ', ' + w.overdue + ' overdue' : '') + ', ' + (fm ? fmtMins(fm) : 'no') + ' focus this week';
    return html`<button type="button" class="hy-paper${w.overdue ? ' late' : ''}" id="${'hy-p-' + w.paper}" data-hy="paper" data-k="${w.key}" aria-pressed="${String(sel)}" aria-label="${say}" title="${say}">
      ${donut(w.pct, w.c)}
      <span class="hy-paper-h"><b>${w.code}</b><span>${w.short}</span></span>${w.overdue ? html`<span class="hy-late" aria-hidden="true"></span>` : ''}</button>`;
  };
  // tap a chapter's name to make it the next session; ▶ starts a session on it straight away
  const row = (c) => {
    const done = c.status === 'done', picked = !done && P.kind === 'subject' && String(P.chapterId) === String(c.id);
    const when = c.planned === M.t ? 'Today' : c.flag === 'overdue' ? 'Overdue · ' + fmtDS(c.planned) : fmtDS(c.planned);
    const meta = html`<b>${c.name}</b><small>${when}${c.status === 'progress' ? ' · in progress' : ''}${c.hrs ? ' · ' + fmt1(c.hrs) + ' h' : ''}</small>`;
    return html`<li class="check${done ? ' done' : ''}${picked ? ' aim' : ''}"><button type="button" class="cbx" role="checkbox" id="${'hy-cbx-' + c.id}" aria-checked="${String(done)}" data-act="chapter-toggle" data-id="${c.id}" aria-label="${(done ? 'Mark not done: ' : 'Mark done: ') + c.name}">${icon('check')}</button>
      ${done ? html`<span class="li-main">${meta}</span>` : html`<button type="button" class="li-main hy-pick" id="${'hy-pick-' + c.id}" data-hy="pick" data-id="${c.id}" aria-pressed="${String(picked)}" title="${picked ? 'Up next' : 'Make this the next session'}">${meta}</button>`}
      ${picked ? html`<span class="chip ink hy-nx">Next</span>` : ''}
      ${!done && !on ? html`<button type="button" class="icon-btn sm hy-play" id="${'hy-go-' + c.id}" data-hy="go-ch" data-id="${c.id}" aria-label="${'Start ' + mins + ' minutes on ' + c.name}" title="${'Start ' + mins + ' min on this'}">${icon('play')}</button>` : ''}</li>`;
  };
  return html`<section class="hy-panel hy-subj" aria-labelledby="hy-h-subj">
    <div class="hy-ph"><h2 id="hy-h-subj">${icon('book')}Subjects</h2><button type="button" class="tog hy-gen" id="hy-gen" data-hy="general" aria-pressed="${String(P.kind === 'general')}">General study</button></div>
    <div class="hy-papers" role="group" aria-label="Papers">${M.worlds.map(paper)}</div>
    <div class="hy-sub-h"><b>${w0.code} ${w0.short}</b><span>${w0.done} of ${w0.chapters} done${w0.overdue ? html` · <em>${w0.overdue} overdue</em>` : ''}${wk[w0.key] ? ' · ' + fmtMins(wk[w0.key]) + ' this week' : ''}</span></div>
    <div class="hy-scroll" data-scroll="subj">${list.length ? html`<ul class="hy-list">${list.map(row)}</ul>` : html`<p class="hy-empty">${icon('checkCircle')}Every ${w0.short} chapter is done.</p>`}</div>
  </section>`;
}

// ---------- 3. today: goal, run, push-ups ----------
function itemRow(M, it, head) {
  const t = M.t, lbl = (it.done ? 'Mark not done: ' : 'Mark done: ') + it.title, id = 'hy-it-' + it.kind + '-' + String(it.taskId || it.chapterId || it.mockId || it.title).replace(/[^\w-]/g, '').slice(0, 40);
  let ctl;
  if (it.kind === 'chapter') ctl = html`<button type="button" class="cbx" role="checkbox" id="${id}" aria-checked="${String(it.done)}" data-act="chapter-toggle" data-id="${it.chapterId}" aria-label="${lbl}">${icon('check')}</button>`;
  else if (it.kind === 'plan') ctl = html`<button type="button" class="cbx" role="checkbox" id="${id}" aria-checked="${String(it.done)}" data-act="plan-toggle" data-id="${it.taskId}" data-date="${t}" data-title="${it.title}" aria-label="${lbl}">${icon('check')}</button>`;
  else if (it.kind === 'task') ctl = html`<button type="button" class="cbx" role="checkbox" id="${id}" aria-checked="${String(it.done)}" data-act="task-toggle" data-id="${it.taskId}" aria-label="${lbl}">${icon('check')}</button>`;
  else ctl = html`<a class="cbx" id="${id}" href="#/mocks?id=${it.mockId}" role="checkbox" aria-checked="${String(it.done)}" aria-label="${it.title}: ${it.done ? 'marks entered' : 'enter marks'}">${icon('check')}</a>`;
  let parts = it.kind === 'plan' && it.cat === 'Revision' ? String(it.title).split(' · ') : [it.title], small = it.kind === 'plan' ? parts.slice(1).join(' · ') : it.kind === 'mock' ? it.sub : it.status === 'progress' ? 'In progress' : '';
  if (it.kind === 'plan' && head && noHrs(parts[0]).replace(/:$/, '').endsWith(head)) { parts = [it.sub || 'Done with this block']; small = ''; }
  return html`<li class="check${it.done ? ' done' : ''}">${ctl}<span class="li-main"><b>${parts[0]}</b>${small ? html`<small>${small}</small>` : ''}</span>${it.priority === 'high' ? html`<span class="prio p-high">HIGH</span>` : ''}</li>`;
}
// the day's target as one block per hour: studied hours fill in, the running session's minutes show lighter ahead of them
function hourBlocks(hrs, sess, tgt, hit, say) {
  const n = Math.max(1, Math.ceil(tgt - 1e-9)), live = hrs + sess / 60, out = [];
  for (let i = 0; i < n; i++) {
    const sz = Math.min(1, tgt - i), a = clamp01((hrs - i) / sz), b = clamp01((live - i) / sz) - a;
    out.push(html`<i style="${'flex-grow:' + sz.toFixed(2)}">${a > 0 ? html`<b style="${'width:' + (a * 100).toFixed(1) + '%'}"></b>` : ''}${b > 0 ? html`<s style="${'left:' + (a * 100).toFixed(1) + '%;width:' + (b * 100).toFixed(1) + '%'}"></s>` : ''}</i>`);
  }
  return html`<div class="hy-hours${hit ? ' hit' : ''}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(clamp01(tgt ? hrs / tgt : 0) * 100)}" aria-label="${say}">${out}</div>`;
}
// today's timetable as one strip: blocks behind you filled, the one you're in filling up, a needle at the time now
const LIGHT_KINDS = ['other', 'log', 'workout'];
function dayStrip(B) {
  const bl = B.blocks || [];
  if (!bl.length) return '';
  const a = bl[0].from, z = Math.max(...bl.map((b) => b.end)), span = Math.max(1, z - a), P = (m) => (((m - a) / span) * 100).toFixed(2);
  const say = 'Today’s blocks, ' + fmtClock(a) + ' to ' + fmtClock(z) + (B.cur ? '; now ' + B.cur.label + ' until ' + fmtClock(B.cur.end) : B.next ? '; next ' + B.next.label + ' at ' + fmtClock(B.next.from) : '; day done');
  const blk = (b) => {
    const st = B.n >= b.end ? 'done' : B.n >= b.from ? 'cur' : '', lt = LIGHT_KINDS.includes(b.kind) ? ' lt' : '';
    return html`<i class="${st + lt}" style="${'left:' + P(b.from) + '%;width:calc(' + (((b.end - b.from) / span) * 100).toFixed(2) + '% - 2px)'}" title="${b.label + ' · ' + b.title + ' · ' + fmtClock(b.from) + '–' + fmtClock(b.end)}">${st === 'cur' ? html`<b style="${'width:' + (((B.n - b.from) / Math.max(1, b.end - b.from)) * 100).toFixed(1) + '%'}"></b>` : ''}</i>`;
  };
  return html`<div class="hy-day" role="img" aria-label="${say}"><div class="hy-day-t">${bl.map(blk)}${B.n >= a && B.n <= z ? html`<span class="hy-day-now" style="${'left:' + P(B.n) + '%'}"></span>` : ''}</div>
    <div class="hy-day-f" aria-hidden="true"><span>${fmtClock(a)}</span><span class="hy-day-c">${B.cur ? html`<b>${B.cur.label}</b> until ${fmtClock(B.cur.end)}` : B.next ? html`Next <b>${B.next.label}</b> at ${fmtClock(B.next.from)}` : 'Day done'}</span><span>${fmtClock(z)}</span></div></div>`;
}
function goalPanel(M, S) {
  const d = M.todayDay, r = d ? d.rec : store.dayRec(M.t), hrs = +r.hrs || 0, tgt = d ? d.target : 0, B = blockState(M);
  const names = [...new Set(S.groups.map((g) => shortGoal(g.title)))].map((x, i) => (i ? midSentence(x) : x));
  const say = names.length > 1 ? names.slice(0, -1).join(', ') + ', then ' + names[names.length - 1] : names[0] || (d ? 'Study ' + fmt1(tgt) + ' h' : 'Nothing planned today');
  const hit = tgt && hrs >= tgt, sess = sessionMins();
  const togo = Math.max(0, tgt - hrs - sess / 60);
  return html`<section class="hy-panel hy-goal" aria-labelledby="hy-h-goal">
    <div class="hy-ph"><h2 id="hy-h-goal">${icon('target')}Today’s goal</h2><span class="lbl">${d ? d.label : 'Outside the plan'}${S.total ? ' · ' + S.done + ' / ' + S.total + ' done' : ''}</span></div>
    <div class="hy-hrs"><b data-pop="hrs" data-v="${fmt1(hrs)}">${fmt1(hrs)}</b><span>/ ${fmt1(tgt)} h studied</span><span class="grow"></span>${sess ? html`<span class="chip ink" data-sess-chip title="Added to today’s hours when the session ends">+${fmtMins(sess)} now</span>` : ''}${hit ? html`<span class="chip good">${icon('check')}Target hit</span>` : tgt ? html`<span class="chip">${togo ? fmt1(togo) + ' h to go' : 'Target in reach'}</span>` : ''}</div>
    ${tgt ? hourBlocks(hrs, sess, tgt, hit, fmt1(hrs) + ' of ' + fmt1(tgt) + ' hours studied today' + (sess ? ', plus ' + plural(sess, 'minute') + ' in this session' : '')) : html`<div class="meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="No study target today"><i style="width:0%"></i></div>`}
    <p class="hy-say">${say}</p>
    ${d ? dayStrip(B) : ''}
    <div class="hy-scroll" data-scroll="goal">${S.groups.length ? S.groups.map((g) => html`<div class="hy-grp"><p class="hy-gh">${g.tag ? html`<span class="lbl">${g.tag}</span>` : ''}<b>${g.title}</b></p><ul class="hy-list">${g.items.map((it) => itemRow(M, it, g.title))}</ul></div>`) : html`<p class="hy-empty">${icon('calcheck')}No study tasks planned for today.</p>`}</div>
  </section>`;
}
// a run is planned today: the run plan's session, or a "Run –" workout on a day the plan has no session for
function todayRun(M) {
  const t = M.t, d = M.todayDay, rt = M.runs.find((r) => r.date === t && r.session !== 'Extra');
  if (rt) return rt;
  return d && !d.isRest && /^Run\b/i.test(d.workout || '') ? Object.assign({ date: t, session: 'Run', workout: d.workout }, store.runRec({ date: t })) : null;
}
function runPanel(M, R) {
  const t = M.t, d = M.todayDay, blk = M.timetable(t).find((b) => b.kind === 'workout'), done = !!(d && d.rec.workoutDone === 'Yes');
  const total = R.km != null && R.min != null ? R.min * 60 + (+R.sec || 0) : null, pace = total != null && R.km > 0 ? total / R.km : null;
  const ni = (f, lbl, name, step, max) => html`<label class="hy-u"><input class="in sm" id="${'hy-run-' + f}" type="number" inputmode="decimal" min="0" ${raw(max ? 'max="' + max + '"' : '')} step="${step}" data-bind="${'runs|' + t + '|' + f + '|num'}" value="${R[f] == null ? '' : R[f]}" aria-label="${name}"><span aria-hidden="true">${lbl}</span></label>`;
  return html`<section class="hy-panel hy-run" aria-labelledby="hy-h-run">
    <div class="hy-ph"><h2 id="hy-h-run">${icon('activity')}Today’s run</h2><span class="lbl">${R.session}${blk ? ' · ' + fmtClock(blk.from) : ''}</span></div>
    <p class="hy-run-w" title="${R.workout}">${R.workout}</p>
    <div class="hy-run-in">${ni('km', 'km', 'Distance in km', '0.01')}${ni('min', 'min', 'Time, minutes', '1')}${ni('sec', 'sec', 'Time, seconds', '1', 59)}</div>
    <div class="hy-run-f"><span class="hy-chk"><button type="button" class="cbx" role="checkbox" id="hy-run-done" aria-checked="${String(done)}" data-act="workout-toggle" data-date="${t}" aria-label="${done ? 'Mark the run not done' : 'Mark the run done'}">${icon('check')}</button><span>${done ? 'Run done' : 'Mark it done'}</span></span>${total != null ? html`<span class="chip good">${icon('check')}${mmss(total)} · ${mmss(pace)} /km</span>` : ''}<a class="btn sm ghost" href="#/run-5k">5K plan${icon('arrowR')}</a></div>
  </section>`;
}
// push-ups against today's target as a ring, with the share done in the middle
function pushRing(n, T, hit) {
  const k = 2 * Math.PI * 26, p = clamp01(T ? n / T : 0);
  return html`<span class="hy-pring${hit ? ' hit' : ''}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}" aria-label="${fmtN(n) + ' of ' + fmtN(T) + ' push-ups'}">${raw('<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" fill="none" stroke="var(--track)" stroke-width="6"/>' +
    (p > 0 ? '<circle class="hy-pring-v" cx="32" cy="32" r="26" fill="none" stroke-width="6" stroke-linecap="round" stroke-dasharray="' + (k * p).toFixed(2) + ' ' + k.toFixed(2) + '" transform="rotate(-90 32 32)" style="--len:' + (k * p).toFixed(2) + '"/>' : '') + '</svg>')}<em aria-hidden="true">${hit ? icon('check') : Math.round(p * 100) + '%'}</em></span>`;
}
function pushPanel(M) {
  const d = M.todayDay, r = d ? d.rec : store.dayRec(M.t), n = +r.pushups || 0, T = d ? d.pushT : M.pushToday, hit = T && n >= T;
  return html`<section class="hy-panel hy-push" aria-labelledby="hy-h-push">
    <div class="hy-ph"><h2 id="hy-h-push">${icon('strength')}Push-ups</h2>${hit ? html`<span class="chip good">${icon('check')}Target hit</span>` : html`<span class="lbl">${fmtN(Math.max(0, T - n))} to go</span>`}</div>
    <div class="hy-push-row">${pushRing(n, T, hit)}<div class="hy-big"><b data-pop="push" data-v="${n}">${fmtN(n)}</b><span>/ ${fmtN(T)} today</span></div></div>
    <div class="hy-push-b" role="group" aria-label="Add push-ups">${[5, 10, 20].map((k) => html`<button type="button" class="btn sm" id="${'hy-push-' + k}" data-hy="push" data-v="${k}" aria-label="${'Add ' + k + ' push-ups'}">+${k}</button>`)}<button type="button" class="btn sm" id="hy-push-undo" data-hy="push" data-v="-5" aria-label="Take away 5 push-ups" ${raw(n ? '' : 'disabled')}>−5</button>${hit ? '' : html`<button type="button" class="btn sm primary" id="hy-push-all" data-hy="push" data-v="all">${icon('check')}All ${fmtN(T)}</button>`}</div>
  </section>`;
}

// ---------- 4. days left ----------
// The countdown to the next paper (Paper 1 until it starts, then each paper in turn): the days in large light
// figures, and the hours, minutes and seconds beside them rolling over on the second (cdTick). Under it the road
// there as a ruler, one hairline a day from Day 1 of the journey to the last paper: the days behind you in ink and
// a line filled up to today, today a tall rule with a dot that breathes, each Monday a little taller, the full papers
// in their paper's colour, the R1 deadline and the finish line marked, the days after the journey fainter, and the
// six papers as tall rules at the end. (Split-flap days on the Exam hall board.)
const two = (v) => String(v).padStart(2, '0');
function cdParts(at) { const s = Math.floor(Math.max(0, at - now()) / 1000); return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 }; }
const cdSay = (p, P) => plural(p.d, 'day') + ', ' + plural(p.h, 'hour') + ' and ' + plural(p.m, 'minute') + ' to Paper ' + P.num;
function ruler(M, P) {
  const J = M.journey, st = M.st, t = M.t, first = P.list.length ? P.list[0].date : st.examDate, last = P.list.length ? P.list[P.list.length - 1].date : st.examDate;
  const from = J.start, n = Math.max(1, diff(from, last) + 1), pos = (x) => ((diff(from, x) + 0.5) / n) * 100, inside = (x) => x >= from && x <= last;
  const exam = {}; P.list.forEach((x) => { exam[x.date] = x; });
  const mk = {}; M.mocks.forEach((m) => { if (m.date && m.status !== 'skipped') mk[m.date] = m; });
  let ticks = '';
  for (let i = 0; i < n; i++) {
    const x = addDays(from, i), e = exam[x], m = mk[x], w = m && M.WMAP[m.subject], tip = [fmtDS(x) + (x === t ? ' · today' : '')];
    let cls = x < t ? 'gone' : x === t ? 'now' : '';
    if (e) { cls += ' ex'; tip.push('Paper ' + (P.list.indexOf(e) + 1) + ' · ' + e.w.short); }
    else if (x === J.finish) { cls += ' fin'; tip.push('Finish line'); }
    else if (x === st.syllabusDeadline) { cls += ' r1'; tip.push('R1 deadline'); }
    else if (w) { cls += ' mk'; tip.push('Full paper · ' + w.code + ' ' + w.short); }
    if (x > J.end && !e) cls += ' after';
    if (new Date(x + 'T00:00').getDay() === 1) cls += ' wk';
    ticks += '<i class="' + cls.trim() + '" style="--i:' + i + (w && !e ? ';--c:' + w.c : '') + '" title="' + esc(tip.join(' · ')) + '"></i>';
  }
  // labels: today above the ruler; the start, the finish line and the papers under it, each kept inside the card
  const at = (p, txt, cls) => '<span class="hc-l' + (cls ? ' ' + cls : '') + '" style="' + (p < 8 ? 'left:0' : p > 92 ? 'right:0' : 'left:' + p.toFixed(1) + '%;transform:translateX(-50%)') + '">' + txt + '</span>';
  const papers = (first.slice(5, 7) === last.slice(5, 7) ? +first.slice(8) : fmtDS(first)) + '–' + fmtDS(last), pf = pos(J.finish), pt = pos(t);
  const up = inside(t) ? at(pt, J.num ? 'Today · <b>Day ' + J.num + '</b>' : '<b>Today</b>') : '';
  const down = at(0, fmtDS(from)) + (inside(J.finish) && pf > 18 && pf < 74 ? at(pf, 'Finish · ' + fmtDS(J.finish), 'hc-fin') : '') + at(100, 'Papers · ' + papers);
  const say = (J.num ? 'Day ' + J.num + ' of the ' + J.days + '-day journey. ' : '') + (inside(J.finish) ? 'Finish line ' + fmtD(J.finish) + '. ' : '') + 'Papers ' + fmtD(first) + ' to ' + fmtD(last) + '.';
  return raw('<div class="hc-ruler" role="img" aria-label="' + esc(say) + '"><div class="hc-lbls up" aria-hidden="true">' + up + '</div>' +
    '<div class="hc-ticks" style="--n:' + n + '">' + ticks + '</div><div class="hc-base"><b style="width:' + clamp01((diff(from, t) + 0.5) / n) * 100 + '%"></b></div>' +
    '<div class="hc-lbls" aria-hidden="true">' + down + '</div></div>');
}
function countdownPanel(M) {
  const P = nextPaper(M), X = P.next, at = X ? X.at : M.examAt, p = cdParts(at), fl = board.boardOn();
  const to = X ? 'Paper ' + P.num + ' · ' + X.w.short : 'All six papers written', when = X ? fmtD(X.date) + ' · ' + fmtClock(at.getHours() * 60 + at.getMinutes()) : '';
  const unit = (k, w) => html`<span class="hc-unit"><b class="rl" data-hc="${k}" data-roll="${two(p[k])}">${raw(rollHTML(two(p[k])))}</b><small>${w}</small></span>`;
  return html`<section class="hy-panel hy-cd" aria-labelledby="hy-h-cd" ${raw(X ? 'data-cd-to="' + at.getTime() + '" data-cd-num="' + P.num + '"' : '')}>
    <h2 id="hy-h-cd" class="sr-only">Days left</h2>
    <div class="hc-in">
      <div class="hc-main" role="timer" aria-live="off" aria-label="${X ? cdSay(p, P) : to}">
        <span class="hc-k" aria-hidden="true">Days left</span>
        <span class="hc-big" aria-hidden="true">${X ? (fl ? html`<b class="hc-d">${raw(board.flaps(p.d))}</b>` : html`<b class="hc-d rl" data-hc="d" data-roll="${p.d}">${raw(rollHTML(p.d))}</b>`) : html`<b class="hc-d">6</b>`}<span class="hc-u">${X ? (p.d === 1 ? 'day' : 'days') : 'papers written'}</span></span>
        ${X ? html`<span class="hc-clock" aria-hidden="true">${unit('h', 'hrs')}<i class="hc-sep">:</i>${unit('m', 'min')}<i class="hc-sep">:</i>${unit('s', 'sec')}</span>` : ''}
        <p class="hc-to"><b>${to}</b>${when ? html`<span>${when}</span>` : ''}</p>
      </div>
      ${M.journey.days ? ruler(M, P) : ''}
    </div>
  </section>`;
}
// on the second: the clock rolls over (and the days, at midnight); at zero the next paper takes over
function cdTick() {
  clearTimeout(cdT); cdT = 0;
  if (!el) return;
  const box = el.querySelector('.hy-cd[data-cd-to]');
  if (box) {
    const p = cdParts(+box.dataset.cdTo);
    ['s', 'm', 'h'].forEach((k) => roll(box.querySelector('[data-hc="' + k + '"]'), two(p[k]), { dir: -1 }));
    roll(box.querySelector('[data-hc="d"]'), String(p.d), { dir: -1, stagger: 90 });
    const mn = box.querySelector('.hc-main'), say = cdSay(p, { num: box.dataset.cdNum });
    if (mn && mn.getAttribute('aria-label') !== say) mn.setAttribute('aria-label', say);
    if (!(p.d || p.h || p.m || p.s)) soon();
  }
  cdT = setTimeout(cdTick, 1000 - (Date.now() % 1000) + 10);
}

// ---------- the screen ----------
function nowLine(B) {
  if (B.cur) return html`<b>${B.cur.label}</b> until ${fmtClock(B.cur.end)}`;
  return B.next ? html`Free until <b>${B.next.label}</b> at ${fmtClock(B.next.from)}` : 'Day done';
}
function screen() {
  const M = model(), P = pick(M), B = blockState(M), S = studyPlan(M, B), R = todayRun(M), run = timer.running(), on = live(), s = timer.state(), fs = !!document.fullscreenElement;
  blockKey = (B.cur ? B.cur.label : '') + '|' + (B.next ? B.next.label : '');
  // the paper's colour tints the dusk that gathers at the edges during a session (timer.js sets how deep)
  duskC = on && s.deep && s.focus && s.focus.kind === 'subject' ? label(M, s.focus).c : '';
  curName = on ? (s.deep ? label(M, s.focus).name : timer.MODES[s.mode].label) : '';
  // while a session is on, a hairline along the bottom of the top bar fills up with it (timer.js moves it each second)
  const lc = on && !timer.MODES[s.mode].focus ? 'var(--good-mark)' : on && s.deep ? label(M, s.focus).c : 'var(--ink)', bar = on ? html`<span class="hy-prog${run ? '' : ' paused'}" aria-hidden="true"><b data-timer-bar style="${'transform:scaleX(' + (1 - timer.remaining() / s.dur).toFixed(4) + ');--c:' + (lc.indexOf('--ink') >= 0 ? 'var(--ink)' : lc)}"></b></span>` : '';
  return html`<header class="hy-top${on ? ' live' : ''}">${bar}
      <span class="hy-tag"><i class="hy-pulse${run ? ' on' : ''}" aria-hidden="true"></i><span>Hyper<span class="hy-tw"> study</span></span></span>
      <span class="hy-now"><span class="hy-date">${fmtD(M.t)} · </span><span data-hy-clock>${fmtClock(nowMin())}</span>${M.todayDay ? html`<span class="hy-blk"> · ${nowLine(B)}</span>` : ''}</span>
      <span class="grow"></span>
      ${on ? html`<button type="button" class="hy-mini" id="hy-mini" data-hy="toggle" aria-label="${(run ? 'Pause' : 'Resume') + ' the timer, ' + curName}" title="${run ? 'Pause' : 'Resume'}"><span data-timer-text>${mmss(timer.remaining())}</span>${icon(run ? 'pause' : 'play')}</button>` : ''}
      ${fsOK() ? html`<button type="button" class="btn sm ghost" id="hy-fs" data-hy="fs" aria-pressed="${String(fs)}" aria-label="Full screen" aria-keyshortcuts="F" title="${fs ? 'Leave full screen · F' : 'Full screen, nothing else on the screen · F'}">${icon(fs ? 'minimize' : 'maximize')}<span class="hy-bl">Full screen</span><kbd class="kbd kbd-hint" aria-hidden="true">F</kbd></button>` : ''}
      ${'speechSynthesis' in window ? html`<button type="button" class="btn sm ghost hy-brief" id="hy-brief" data-act="brief" aria-label="Brief me" aria-keyshortcuts="V" title="Read today out loud · V">${icon('volume')}<span class="hy-bl">Brief me</span><kbd class="kbd kbd-hint" aria-hidden="true">V</kbd></button>` : ''}
      <button type="button" class="btn sm" id="hy-exit" data-hy="exit" aria-label="Exit Hyper study" aria-keyshortcuts="H P Escape" title="Leave Hyper study · H, P or Esc">${icon('x')}<span class="hy-bl">Exit</span><kbd class="kbd kbd-hint" aria-hidden="true">H</kbd></button>
    </header>
    <div class="hy-grid${R ? '' : ' no-run'}">${timerPanel(M, P)}${subjectsPanel(M, P)}${goalPanel(M, S)}${R ? runPanel(M, R) : ''}${pushPanel(M)}${countdownPanel(M)}</div>`;
}
function render() {
  clearTimeout(soonT); soonT = 0;
  if (!el) return;
  const a = document.activeElement, mine = a && el.contains(a);
  if (mine && a.matches('input, select, textarea')) { pending = true; return; }   // never redraw under typing: on blur
  pending = false;
  const fid = mine ? a.id : '', top = el.scrollTop, sc = {};
  el.querySelectorAll('[data-scroll]').forEach((n) => { sc[n.dataset.scroll] = n.scrollTop; });
  // a session that has just started winds up; the "+Xm now" chip is where finished minutes fly from
  const nl = live(), st = timer.state();
  if (prevLive === false && nl && timer.running() && st.startedAt && Date.now() - Date.parse(st.startedAt) < 5000 && !reducedMotion()) windAt = Date.now();
  prevLive = nl;
  const chip = el.querySelector('[data-sess-chip]'), chipAt = chip ? chip.getBoundingClientRect() : null, chipTxt = chip ? chip.textContent : '';
  lastK = lastKey();
  const tw = timerWas();
  el.innerHTML = String(screen());
  if (duskC) el.style.setProperty('--dusk-c', duskC); else el.style.removeProperty('--dusk-c');
  el.scrollTop = top;
  el.querySelectorAll('[data-scroll]').forEach((n) => { if (sc[n.dataset.scroll]) n.scrollTop = sc[n.dataset.scroll]; });
  // focus stays on the same control; when it's gone (Start became Pause), on the one that took its place
  if (fid) {
    const alt = SWAP[fid] || (/^hy-go-/.test(fid) ? 'hy-toggle' : '');
    const n = document.getElementById(fid) || (alt && (document.getElementById(alt) || document.getElementById('hy-go')));
    (n || el).focus({ preventScroll: true });
  } else if (mine) el.focus({ preventScroll: true });
  // a number that just changed (push-ups, hours) gives a small bounce
  const was = popped; popped = {};
  el.querySelectorAll('[data-pop]').forEach((n) => { const k = n.dataset.pop; popped[k] = n.dataset.v; if (was && was[k] != null && was[k] !== n.dataset.v) n.classList.add('hy-bump'); });
  // today's hours went up (a session ended): they land once the completion screen is out of the way
  if (was && was.hrs != null && +popped.hrs > +was.hrs) {
    landQ = { from: landQ ? landQ.from : +was.hrs, to: +popped.hrs, at: chipAt || (landQ && landQ.at), txt: chipTxt || (landQ && landQ.txt) };
    const n = el.querySelector('[data-pop="hrs"]'); if (n) { n.classList.remove('hy-bump'); n.textContent = fmt1(landQ.from); }
  }
  timerMoves(tw);
  tryLand();
  title();
}

// ---------- motion ----------
// 1. the timer across a redraw: what it showed before (the figures, where the length thumb sat, its state)…
function timerWas() {
  const t = el && el.querySelector('.hy-timer');
  if (!t) return null;
  const d = t.querySelector('.ht-digits'), th = t.querySelector('.ht-thumb');
  return { digits: d ? d.dataset.roll : null, thumb: th ? th.getBoundingClientRect().left : null, state: ['is-on', 'is-run', 'is-break'].map((c) => +t.classList.contains(c)).join('') };
}
// … so that afterwards a session that has just started winds up (the ring sweeps round, the figures come up), the
// figures otherwise roll from what they showed (a new length, a session ended), the thumb slides to the new length,
// the big button gives a small spring as Start becomes Pause, and the light behind the dial comes up as it starts
function timerMoves(was) {
  const t = el.querySelector('.hy-timer');
  D = t ? { arc: t.querySelector('[data-ht="arc"]'), head: t.querySelector('[data-ht="head"]'), sec: t.querySelector('[data-ht="sec"]'), digits: t.querySelector('.ht-digits'), mins: +t.dataset.mins || 50 } : null;
  if (!D || !D.arc || !D.digits) { D = null; return; }
  const moving = !reducedMotion() && !!t.animate, state = ['is-on', 'is-run', 'is-break'].map((c) => +t.classList.contains(c)).join('');
  if (windAt && Date.now() - windAt < 80) {
    if (moving) { sweepAt = performance.now(); rollIn(D.digits, { stagger: 60 }); }
  } else if (was && was.digits && was.digits !== D.digits.dataset.roll) {
    const to = D.digits.dataset.roll;
    D.digits.dataset.roll = was.digits; D.digits.innerHTML = rollHTML(was.digits);
    roll(D.digits, to);
  }
  if (moving && was) {
    const th = t.querySelector('.ht-thumb');
    if (th && was.thumb != null) { const dx = was.thumb - th.getBoundingClientRect().left; if (Math.abs(dx) > 1) th.animate([{ translate: dx + 'px 0' }, { translate: '0 0' }], { duration: 520, easing: SPRING }); }
    if (was.state !== state) {
      const ic = t.querySelector('.ht-btn.main .ht-ic');
      if (ic) ic.animate([{ scale: '.8', rotate: '-12deg' }, { scale: '1', rotate: '0deg' }], { duration: 560, easing: SPRING_POP });
      if (t.classList.contains('is-run')) t.classList.add('ht-lit');
    }
  }
  kick();
}
// 2. the last minute: the dial redraws as seconds at 60 s left, and the time beats in the last 10
function lastKey() {
  const s = timer.state();
  if (!live() || !timer.MODES[s.mode].focus) return '';
  const r = timer.remaining();
  return r <= 10 && timer.running() ? 'T' : r <= 60 ? 'L' : '';
}
// … and at zero the ring floods the card with the paper's colour before the completion screen comes up (timer.js waits)
timer.onFinale((s) => {
  if (!el || reducedMotion()) return 0;
  const card = el.querySelector('.hy-timer'), ring = el.querySelector('.hy-ring');
  if (!card || !ring) return 0;
  const c = card.getBoundingClientRect(), r = ring.getBoundingClientRect(), L = s.deep ? label(model(), s.focus) : null;
  const col = !L || L.c.indexOf('--ink') >= 0 ? 'var(--on-hero)' : L.c;
  const box = document.createElement('div');
  box.className = 'hy-flood'; box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'left:' + c.left + 'px;top:' + c.top + 'px;width:' + c.width + 'px;height:' + c.height + 'px';
  box.innerHTML = '<i style="left:' + (r.left - c.left) + 'px;top:' + (r.top - c.top) + 'px;width:' + r.width + 'px;height:' + r.height + 'px;--c:' + col + '"></i>';
  document.body.append(box);
  setTimeout(() => box.remove(), 1300);
  floodUntil = Date.now() + 1400;   // the hours land after the flood and the completion screen, not under them
  return 950;
});
// 3. hours land: the "+Xm now" chip flies into today's hours, which count up, while the stretch it adds on the
// hour blocks turns from hatched to solid
function tryLand() {
  if (!landQ || !el || Date.now() < floodUntil || document.querySelector('.focus-mode')) return;
  const q = landQ; landQ = null;
  const num = el.querySelector('[data-pop="hrs"]');
  if (!num) return;
  if (reducedMotion()) { num.textContent = fmt1(q.to); return; }
  num.textContent = fmt1(q.from);
  const bar = el.querySelector('.hy-hours');
  let delay = 120;
  if (q.at && q.txt && q.at.width) {
    const to = num.getBoundingClientRect(), g = document.createElement('span');
    g.className = 'chip ink hy-ghost'; g.textContent = q.txt; g.setAttribute('aria-hidden', 'true');
    g.style.cssText = 'left:' + q.at.left + 'px;top:' + q.at.top + 'px';
    document.body.append(g);
    try { g.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + (to.left - q.at.left) + 'px,' + (to.top + to.height / 2 - q.at.top - q.at.height / 2) + 'px) scale(.5)', opacity: 0 }], { duration: 560, easing: EASE_IN, fill: 'forwards' }); } catch (e) { /* no animations */ }
    setTimeout(() => g.remove(), 620);
    delay = 520;
  }
  if (bar) landBlocks(bar, q.from, q.to, delay);
  setTimeout(() => countUp(num, q.from, q.to), delay);
}
function countUp(n, a, b) {
  const t0 = Date.now(), D = 700;
  const step = () => {
    if (!n.isConnected) return;
    const k = Math.min(1, (Date.now() - t0) / D);
    n.textContent = fmt1(a + (b - a) * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step); else { n.classList.remove('hy-bump'); void n.offsetWidth; n.classList.add('hy-bump'); }
  };
  requestAnimationFrame(step);
  setTimeout(() => { if (n.isConnected && n.textContent !== fmt1(b)) { n.textContent = fmt1(b); n.classList.add('hy-bump'); } }, D + 80);
}
function landBlocks(bar, a, b, delay) {
  let k = 0;
  [...bar.children].forEach((blk, i) => {
    const sz = parseFloat(blk.style.flexGrow) || 1, w0 = clamp01((a - i) / sz) * 100, w1 = clamp01((b - i) / sz) * 100, fill = blk.querySelector('b');
    if (w1 <= w0 || !fill) return;
    const s = document.createElement('s');
    s.className = 'hy-land'; s.style.cssText = 'left:' + w0.toFixed(1) + '%;width:' + (w1 - w0).toFixed(1) + '%';
    blk.append(s);
    fill.style.width = w0.toFixed(1) + '%';
    const d = delay + k++ * 140;
    setTimeout(() => { if (fill.isConnected) { fill.style.transition = 'width .6s ' + EASE; fill.style.width = w1.toFixed(1) + '%'; } }, d);
    setTimeout(() => s.remove(), d + 700);
  });
}
const SWAP = { 'hy-go': 'hy-toggle', 'hy-break': 'hy-toggle', 'hy-toggle': 'hy-go', 'hy-end': 'hy-go', 'hy-skip': 'hy-go', 'hy-lost': 'hy-toggle', 'hy-push-all': 'hy-push-5', 'hy-push-undo': 'hy-push-5', 'hy-gen': 'hy-gen', 'hy-mini': 'hy-go' };
const soon = () => { if (!soonT) soonT = setTimeout(render, 40); };
// Today's goal alone, each minute of a session (a full redraw would restart the ring's breathing)
function patchGoal() {
  const g = el && el.querySelector('.hy-goal'); if (!g) return;
  const a = document.activeElement; if (a && g.contains(a)) { soon(); return; }
  const sc = g.querySelector('[data-scroll]'), top = sc ? sc.scrollTop : 0, M = model();
  g.outerHTML = String(goalPanel(M, studyPlan(M, blockState(M))));
  const n = el.querySelector('.hy-goal [data-scroll]'); if (n) n.scrollTop = top;
}
function clock() {
  if (!el) return;
  if (lastKey() !== lastK) soon();   // into the last minute, or the last ten seconds
  tryLand();                         // the completion screen has closed
  // the figures keep time even where the browser holds back animation frames (the ring catches up on the next one)
  if (D && live() && D.digits.isConnected && Date.now() - windAt > 800) roll(D.digits, mmss(timer.remaining()), { dir: -1 });
  const c = el.querySelector('[data-hy-clock]'), t = fmtClock(nowMin());
  if (c && c.textContent !== t) {
    c.textContent = t;
    const B = blockState(model());
    if ((B.cur ? B.cur.label : '') + '|' + (B.next ? B.next.label : '') !== blockKey) soon();   // a block started or ended
    else if (timer.running() && sessionMins()) patchGoal();
  }
  title();
}
// the browser tab shows the time left while a session is on: "23:41 · P1 Accounts"
function title() {
  if (el && live()) {
    // the browser trims and collapses spaces in a title, so build it the same way or it never matches (and loops)
    const s = timer.state(), name = curName || (s.deep ? 'Focus' : timer.MODES[s.mode].label);
    const t = (mmss(timer.remaining()) + (timer.running() ? '' : ' paused') + ' · ' + name).replace(/\s+/g, ' ').trim();
    if (document.title !== shownTitle) baseTitle = document.title;   // the page changed it
    if (t !== askedTitle || document.title !== shownTitle) { askedTitle = t; document.title = t; }
    shownTitle = document.title;   // as the browser keeps it: the next call (and the title watcher) then leaves it alone
  } else if (shownTitle) { if (document.title === shownTitle) document.title = baseTitle; shownTitle = ''; askedTitle = ''; }
}
// real full screen (the browser's own bars go too); the whole page, so dialogs and toasts still show
const fsOK = () => !!(document.fullscreenEnabled && document.documentElement.requestFullscreen);
function fullscreen() {
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
  // some hosts (embedded views) neither grant nor refuse: say so after a moment rather than nothing at all
  let settled = false;
  const no = () => { if (settled) return; settled = true; toast('This browser won’t go full screen here', { tone: 'warn' }); };
  fsMine = true;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { settled = true; }, no);
  setTimeout(() => { if (!document.fullscreenElement) no(); }, 2000);
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) fsMine = false; if (el) soon(); });
async function wake(on) {
  try {
    if (on && navigator.wakeLock && !lock && !document.hidden) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
    if (!on && lock) { const l = lock; lock = null; await l.release(); }
  } catch (e) { lock = null; }
}
const setInert = (on) => ['.skip', '.app', '#dock', '#bottombar'].forEach((s) => { const n = document.querySelector(s); if (n) n.inert = on; });

export function open() {
  if (el) { render(); return; }
  prevFocus = document.activeElement;
  el = document.createElement('div');
  el.className = 'hyper intro'; el.id = 'hyper'; el.tabIndex = -1;
  el.setAttribute('data-timer-dusk', '');
  popped = null; prevLive = null; landQ = null; windAt = 0; wasLast = false;
  sweepAt = reducedMotion() ? 0 : performance.now();   // the ring winds round into place as it opens
  setTimeout(() => { if (el) el.classList.remove('intro'); }, 1500);   // the cards rise in once, on opening (and the rings draw, the ruler rises)
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Hyper study mode');
  el.addEventListener('click', onClick);
  el.addEventListener('focusout', () => { if (pending) setTimeout(() => { if (pending) render(); }, 0); });
  document.body.append(el);
  document.body.classList.add('hyper-on');
  setInert(true);
  setPref('hyper', 1);
  unsub = store.subscribe(soon);
  clockT = setInterval(clock, 1000);
  // the page sets its own title on every redraw; put the time left straight back
  const tt = document.querySelector('title');
  if (tt && window.MutationObserver) { titleObs = new MutationObserver(title); titleObs.observe(tt, { childList: true, characterData: true, subtree: true }); }
  wake(true);
  render();
  // the timer's figures and the days come up into place; on the Exam hall board the days turn over instead
  rollIn(el.querySelector('.ht-digits'), { delay: 120, stagger: 60 });
  if (board.boardOn()) board.settle(el.querySelector('.hy-cd'));
  else rollIn(el.querySelector('.hc-d.rl'), { delay: 260, stagger: 90 });
  cdTick();
  setTimeout(() => { const b = el && (el.querySelector('#hy-toggle') || el.querySelector('#hy-go')); if (b) b.focus({ preventScroll: true }); }, 30);
}
export function close() {
  if (!el) return;
  const going = live();
  if (titleObs) { titleObs.disconnect(); titleObs = null; }
  el.remove(); el = null;
  title();
  if (fsMine && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (going) toast('Hyper study closed · the timer keeps running. H brings it back', { icon: 'timer', ms: 3500 });
  clearTimeout(soonT); soonT = 0; pending = false;
  document.body.classList.remove('hyper-on');
  setInert(false);
  setPref('hyper', 0);
  if (unsub) unsub(); unsub = null;
  clearInterval(clockT);
  if (raf) cancelAnimationFrame(raf);
  raf = 0; D = null; sweepAt = 0;
  clearTimeout(cdT); cdT = 0;
  wake(false);
  if (prevFocus && prevFocus !== document.body && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true });
  prevFocus = null;
}
export const toggle = () => (el ? close() : open());
// keys while it's open (main.js): F full screen, B a 5-minute break
export function onKey(k) {
  if (!el) return false;
  if (k === 'f' && fsOK()) { fullscreen(); return true; }
  if (k === 'b' && !live()) { timer.reset('short'); timer.start(); return true; }
  return false;
}
// Space: start the picked session, or pause / resume the one that's on
export function toggleTimer() {
  if (!el) return;
  if (!live()) { start(model()); return; }
  if (timer.running()) timer.pause(); else timer.start();
}
function start(M) {
  if (live()) return;
  const P = pick(M), mins = minutes(M);
  setPref('focusKind', P.kind); setPref('focusSubject', P.subject); setPref('focusMinutes', mins);
  timer.startFocus(mins, P.kind === 'subject' ? { kind: 'subject', subject: P.subject, chapterId: P.chapterId || null } : { kind: 'general' });
}

async function onClick(e) {
  const b = e.target.closest('[data-hy]'); if (!b || b.disabled) return;
  const a = b.dataset.hy, M = model();
  if (a === 'exit') { close(); return; }
  if (a === 'go') { start(M); return; }
  if (a === 'toggle') { if (timer.running()) timer.pause(); else timer.start(); return; }
  if (a === 'lost') { timer.distracted(); return; }
  if (a === 'skip') { timer.reset('pomodoro'); return; }
  if (a === 'break') { timer.reset('short'); timer.start(); return; }
  if (a === 'len') { setPref('hyperMinutes', +b.dataset.v); render(); return; }
  if (a === 'end') {
    const s = timer.state(), done = Math.floor((s.dur - timer.remaining()) / 60);
    if (!(await confirm({ title: 'End this session?', body: done >= 1 ? plural(done, 'minute') + ' of ' + Math.round(s.dur / 60) + ' will count towards today’s study hours.' : 'Less than a minute has passed, so nothing will be added.', ok: 'End session' }))) return;
    if (live()) timer.endEarly();
    return;
  }
  if (a === 'paper') { const k = b.dataset.k, P = pick(M); setPick(M, { kind: 'subject', subject: k, chapterId: P.subject === k ? P.chapterId : '' }); return; }
  if (a === 'general') { const P = pick(M); setPick(M, { kind: P.kind === 'general' ? 'subject' : 'general' }); return; }
  if (a === 'pick') { const P = pick(M), id = b.dataset.id, on = P.kind === 'subject' && String(P.chapterId) === id; setPick(M, { kind: 'subject', chapterId: on ? '' : +id || id }); return; }
  if (a === 'go-ch') { const id = b.dataset.id; setPref('hyperPick', Object.assign({}, pick(M), { kind: 'subject', chapterId: +id || id, date: M.t })); start(M); return; }
  if (a === 'fs') { fullscreen(); return; }
  if (a === 'push') {
    const d = M.todayDay, r = d ? d.rec : store.dayRec(M.t), n = +r.pushups || 0, T = d ? d.pushT : M.pushToday;
    const v = b.dataset.v === 'all' ? Math.max(n, T) : Math.max(0, n + +b.dataset.v);
    store.setRec('days', M.t, 'pushups', v > 0 ? v : null);
  }
}
// following a link (a mock's marks, the 5K plan) or a G shortcut leaves Hyper study for that page
window.addEventListener('hashchange', () => { if (el) close(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && el) { wake(true); kick(); cdTick(); } });
