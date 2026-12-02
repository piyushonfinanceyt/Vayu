/* Ask Vayu: talk to the voice. A panel (A, hold +, the command palette, Settings → Voice, Today's study) where you tap a
   question, type one, or say it, and she answers out loud with the answer written in a short chat.
   - Answers come from the same model as the rest of the app: what now, how today is going, days left, what's
     overdue, revision due, the next mock, the pass forecast, weak spots, streak and level, the timetable.
   - She can also act: start a focus session ("start 50 minutes", "focus on tax"), take a 5-minute break, pause or
     resume the timer, read the briefing, open a page ("open revision"), the 10 PM log or Hyper study, and speak
     slower or faster.
   - Quiz me: she reads the flashcards and Error Book mistakes due today, one at a time. Say your answer (or tap Show),
     hear the answer, then say or tap Got it / Missed it. The same spaced schedule as the drill (drill.js). With the
     mic on, it's hands-free: she listens after each question and each answer.
   - The mic is off until you turn it on here or in Settings: the browser turns speech into text with its own speech
     service (Google's in Chrome, Microsoft's in Edge), so those words leave the device. Typing and the buttons don't.
   - The speaker in the panel's corner mutes her answers (the chat still shows them). The chat lasts until a reload. */
import * as store from './store.js';
import { model } from './model.js';
import { pref, setPref } from './prefs.js';
import { html, raw, plural, todayStr, nowMin, fmtClock, diff, sortBy } from './util.js';
import { icon } from './icons.js';
import { modal } from './components.js';
import * as voice from './voice.js';
import { whatNow, revisionItem } from './whatnow.js';
import { blockState, studyPlan, shortGoal, midSentence } from './studyday.js';
import * as timer from './timer.js';
import * as focus from './focus.js';
import * as hyper from './hyper.js';
import { open as openQuickLog } from './quicklog.js';
import { go } from './router.js';
import { errDue, grade, EXAM } from './drill.js';
import { cardsDue } from './cards.js';
import { ROUTES } from './shell.js';

const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const canHear = () => !!SR;
export const micOn = () => !!SR && pref('voiceMic', false) === true;
export const setMic = (v) => setPref('voiceMic', !!v);
const muted = () => pref('voiceTalkMute', false) === true;
// the caption changes height when the panel opens or closes: tell the page (toasts, back to top) its new height
const refit = () => { const c = document.getElementById('voicecap'); if (c && !c.hidden) document.body.style.setProperty('--vc-h', c.offsetHeight + 'px'); };

const CHIPS = ['What now?', 'How’s today going?', 'Days left', 'What’s overdue?', 'Revision due', 'Next mock', 'Will I pass?', 'My streak', 'Quiz me', 'Start 25 minutes', 'Take a break', 'Brief me', 'What can you do?'];
const log = [];          // the chat: { who: 'me' | 'her', text, acts: [{ label, run }] }
let ui = null, quiz = null, rec = null, hearing = false;

// ---------- the panel ----------
export function openTalk(o = {}) {
  if (ui) { ui.input.focus(); if (o.quiz) startQuiz(o.quiz === true ? '' : o.quiz, 'tap'); return; }
  const m = modal({
    title: 'Ask Vayu',
    body: raw(`<div class="talk">
      <div class="talk-log" role="log" aria-live="polite" aria-label="Your chat with Vayu"></div>
      <div class="talk-stage"></div>
      <div class="talk-consent" hidden></div>
      <form class="talk-form" autocomplete="off">
        ${SR ? `<button type="button" class="talk-mic" aria-pressed="false" aria-label="Talk to Vayu" title="Talk to Vayu">${icon('mic')}</button>` : ''}
        <input class="in talk-in" type="text" enterkeyhint="send" maxlength="200" placeholder="${SR ? 'Ask, or tap the mic and say it' : 'Ask her something'}" aria-label="Ask Vayu">
        <button type="submit" class="icon-btn talk-send" aria-label="Send" title="Send">${icon('send')}</button>
      </form>
      <p class="talk-note" aria-live="polite"></p>
    </div>`),
    onClose: () => { hush(); quiz = null; ui = null; document.body.classList.remove('talk-open'); refit(); }
  });
  const el = m.el, head = el.querySelector('.modal-head');
  el.classList.add('talk-modal'); m.scrim.classList.add('talk-scrim'); document.body.classList.add('talk-open'); refit();
  // the speaker: mute her answers (the chat still shows them)
  const spk = document.createElement('button');
  spk.type = 'button'; spk.className = 'icon-btn talk-spk';
  head.insertBefore(spk, head.querySelector('[data-close]'));
  ui = { m, el, spk, logEl: el.querySelector('.talk-log'), stage: el.querySelector('.talk-stage'), consent: el.querySelector('.talk-consent'), input: el.querySelector('.talk-in'), mic: el.querySelector('.talk-mic'), note: el.querySelector('.talk-note') };
  paintSpk();
  spk.addEventListener('click', () => { setPref('voiceTalkMute', !muted()); if (muted()) voice.stop(); paintSpk(); });
  el.querySelector('.talk-form').addEventListener('submit', (e) => { e.preventDefault(); const v = ui.input.value; ui.input.value = ''; handle(v, 'typed'); });
  if (ui.mic) ui.mic.addEventListener('click', () => (hearing ? hush() : listen(true)));
  el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-chip]'); if (c) { handle(c.dataset.chip, 'tap'); return; }
    const a = e.target.closest('[data-ta]'); if (a) { const [i, j] = a.dataset.ta.split('-').map(Number), act = log[i] && log[i].acts && log[i].acts[j]; if (act) act.run(); return; }
    const q = e.target.closest('[data-quiz]'); if (q) quizAct(q.dataset.quiz, 'tap');
  });
  if (!log.length) log.push({ who: 'her', text: 'Hi ' + voice.firstName(model()) + '! Ask me about your day, tell me to start a session, or say “quiz me” to revise out loud.' });
  paintLog(); paintStage();
  if (o.quiz) startQuiz(o.quiz === true ? '' : o.quiz, 'tap');
  else setTimeout(() => ui && ui.input.focus(), 40);
}
function paintSpk() {
  if (!ui) return;
  const off = muted();
  ui.spk.innerHTML = String(icon(off ? 'volumeX' : 'volume'));
  ui.spk.setAttribute('aria-pressed', String(!off));
  ui.spk.setAttribute('aria-label', off ? 'Her answers are muted. Turn her voice back on' : 'Mute her answers');
  ui.spk.title = off ? 'Answers muted' : 'Mute her answers';
}
const actsHtml = (acts, i) => (acts && acts.length ? html`<span class="talk-acts">${acts.map((a, j) => html`<button type="button" class="btn sm${j ? ' ghost' : ''}" data-ta="${i + '-' + j}">${a.label}</button>`)}</span>` : '');
function paintLog() {
  if (!ui) return;
  ui.logEl.innerHTML = String(html`${log.slice(-24).map((x, k) => { const i = Math.max(0, log.length - 24) + k; return html`<div class="talk-msg ${x.who}"><p>${x.text}</p>${actsHtml(x.acts, i)}</div>`; })}`);
  ui.logEl.scrollTop = ui.logEl.scrollHeight;
}
function push(x) { log.push(x); if (log.length > 60) log.splice(0, log.length - 60); paintLog(); }
const note = (t) => { if (ui) ui.note.textContent = t || ''; };
function paintStage() {
  if (!ui) return;
  ui.el.classList.toggle('quizzing', !!quiz);
  if (!quiz) { ui.stage.innerHTML = String(html`<div class="talk-chips" role="group" aria-label="Quick questions">${CHIPS.map((c) => html`<button type="button" class="talk-chip" data-chip="${c}">${c}</button>`)}</div>`); return; }
  const it = quiz.items[quiz.i];
  ui.stage.innerHTML = String(html`<div class="quiz">
    <div class="quiz-top"><span>Quiz · ${quiz.i + 1} of ${quiz.items.length}</span><span class="muted">${quiz.tally.got} got it · ${quiz.tally.missed} missed</span></div>
    <span class="quiz-prog" aria-hidden="true"><i style="transform:scaleX(${(quiz.i / quiz.items.length).toFixed(3)})"></i></span>
    <p class="quiz-tag">${it.tag}</p>
    <p class="quiz-q">${it.q}</p>
    ${quiz.shown ? html`<div class="quiz-a"><span class="lbl">Answer</span><p>${it.a}</p></div>` : ''}
    <div class="quiz-acts">${quiz.shown
      ? html`<button type="button" class="btn" data-quiz="miss">${icon('x')}Missed it</button><button type="button" class="btn primary" data-quiz="got">${icon('check')}Got it</button>`
      : html`<button type="button" class="btn primary" data-quiz="show">${icon('eye')}Show the answer</button>`}</div>
    <div class="quiz-foot"><p class="quiz-hint">${quiz.hands ? (quiz.shown ? 'Say “got it” or “missed it”.' : 'Say your answer, or “show”.') : 'Say your answer out loud, then check.'}${quiz.heard ? html` <span>Heard: “${quiz.heard}”</span>` : ''}</p>
      <span class="quiz-fbtns"><button type="button" class="btn sm ghost" data-quiz="repeat">${icon('revision')}Repeat</button><button type="button" class="btn sm ghost" data-quiz="end">End quiz</button></span></div>
  </div>`);
  const b = ui.stage.querySelector('.quiz-acts .btn.primary'); if (b) b.focus({ preventScroll: true });
}

// ---------- asking and answering ----------
function handle(text, how) {
  text = String(text || '').trim().slice(0, 200);
  if (!text || !ui) return;
  if (quiz) { quiz.heard = how === 'voice' ? text : ''; quizSaid(text, how); return; }
  push({ who: 'me', text });
  let r;
  try { r = reply(text, model()); } catch (e) { console.error(e); r = { say: 'Sorry, something went wrong working that out.' }; }
  respond(r, how);
}
// r: { say: lines (spoken and shown), show: the written text if it differs, acts: buttons, run: an action after }
function respond(r, how) {
  if (!r) return;
  const lines = [].concat(r.say || []).filter(Boolean);
  const show = r.show != null ? r.show : lines.map((l) => (typeof l === 'string' ? l : l.text)).join(' ');
  if (show) push({ who: 'her', text: show, acts: r.acts });
  if (!muted() && lines.length) voice.say(lines, 'answer');
  if (r.run) r.run();
  if (r.listen && micOn() && how === 'voice') voice.whenDone(() => setTimeout(() => listen(false), 250));
}

const norm = (s) => ' ' + String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/\bwhat's\b/g, 'what is').replace(/\bhow's\b/g, 'how is').replace(/\bi'm\b/g, 'i am').replace(/[^a-z0-9\s'%-]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const first = (M) => voice.firstName(M);
const paperOf = (M, s) => { const w = M.WMAP[s]; return w ? w.code + ' ' + w.short : s; };
const PAPER_WORDS = [['Accounts', /\b(accounts?|accounting|p1|paper 1|paper one)\b/], ['Law', /\b(law|laws|p2|paper 2|paper two)\b/], ['Tax', /\b(tax|taxation|gst|income tax|p3|paper 3|paper three)\b/], ['Costing', /\b(costing|cost|p4|paper 4|paper four)\b/], ['Audit', /\b(audit|auditing|p5|paper 5|paper five)\b/], ['FM&SM', /\b(fm|sm|fmsm|fm sm|financial management|strategic management|eco|p6|paper 6|paper six)\b/]];
const paperIn = (s) => { const p = PAPER_WORDS.find((x) => x[1].test(s)); return p ? p[0] : ''; };
const NUMW = { 'twenty five': 25, 'twenty-five': 25, 'forty five': 45, 'forty-five': 45, fifty: 50, ninety: 90, thirty: 30, twenty: 20, fifteen: 15, ten: 10, sixty: 60, 'half an hour': 30, 'an hour': 60, 'one hour': 60, 'two hours': 120 };
function minutesIn(s) {
  let m = /\b(\d{1,3})\s*(h|hr|hrs|hour|hours)\b/.exec(s); if (m) return +m[1] * 60;
  m = /\b(\d{1,3})\s*(m|min|mins|minute|minutes)?\b/.exec(s); if (m && +m[1] >= 5) return +m[1];
  const w = Object.keys(NUMW).find((k) => s.includes(' ' + k + ' ')); return w ? NUMW[w] : 0;
}
const nameOfFocus = (M, f) => {
  if (!f || f.kind !== 'subject') return 'general study';
  const c = f.chapterId ? M.chapters.find((x) => String(x.id) === String(f.chapterId)) : null;
  return c ? c.name : paperOf(M, f.subject);
};
// start a session the way What now? does: a chapter or revision opens Deep focus already set up
function runItem(it) {
  if (ui) ui.m.close();
  if (it.focus) { if (!focus.active()) timer.startFocus(it.mins, it.focus); focus.enter(); }
  else if (it.log) openQuickLog();
  else if (it.setup) focus.openSetup();
  else if (it.href) go(it.href);
}
const leave = (fn) => () => { if (ui) ui.m.close(); fn(); };
const shorten = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const sessionBusy = () => { const s = timer.state(); return timer.running() && timer.MODES[s.mode].focus ? Math.ceil(timer.remaining() / 60) : 0; };

function speedBy(dir) {
  const steps = [0.9, 1, 1.12], i = steps.indexOf(voice.rate()), j = Math.max(0, Math.min(steps.length - 1, (i < 0 ? 1 : i) + dir));
  voice.set('voiceRate', steps[j]);
  return { say: j === i ? (dir < 0 ? 'This is as slow as I go.' : 'This is as fast as I go.') : dir < 0 ? 'Okay, slower. Is this better?' : 'Okay, a bit faster now.' };
}

// one question in, one answer out: the first rule that matches wins; a rule may return null to pass it on
const RULES = [
  [/^ (stop|quiet|shut up|be quiet|silence|enough|stop talking|ok stop|okay stop) $/, () => { voice.stop(); return { show: 'Okay, I’ll be quiet.' }; }],
  [/\b(help|what can you do|what can i (say|ask)|commands?|how does this work)\b/, () => ({
    say: ['Ask me what to do now, how today is going, how many days are left, what’s overdue, what to revise, your next mock or whether you’ll pass.', 'Say quiz me to revise out loud, start 50 minutes to focus, take a break, brief me, or open revision.'],
    show: 'Ask: what now · how’s today · days left · what’s overdue · revision due · next mock · will I pass · weak spots · my streak · what’s on now. Or tell me: quiz me · start 50 minutes · focus on Tax · take a break · pause the timer · brief me · open Revision · the 10 PM log · Hyper mode · speak slower.'
  })],
  [/\b(slow(er)? down|speak slower|slower|too fast|slowly)\b/, () => speedBy(-1)],
  [/\b(faster|speed up|too slow|speak faster|quicker)\b/, () => speedBy(1)],
  [/\b(quiz|test me|drill|flash ?cards?|revise with me|ask me (questions|something)|practi[sc]e)\b/, (s) => { startQuiz(/\b(mistake|error)/.test(s) ? 'errors' : /\bcard/.test(s) ? 'cards' : '', 'tap'); return {}; }],
  [/\b(brief|briefing|read (out )?(my |the )?day|plan for today|today's plan|my day)\b/, () => { voice.brief(); return { show: 'Reading today’s briefing. Stop it from the caption, or say stop.' }; }],
  [/\b(open|go to|show me|take me to|show|switch to)\b/, (s) => {
    const r = ROUTES.find((x) => [x.title, x.short, x.id.replace(/-/g, ' ')].some((n) => s.includes(' ' + String(n).toLowerCase() + ' ')))
      || (/\b(home)\b/.test(s) ? ROUTES[0] : /\b(plan)\b/.test(s) ? ROUTES.find((x) => x.id === 'study-plan') : /\b(mistakes?|errors?)\b/.test(s) ? ROUTES.find((x) => x.id === 'errors') : null);
    if (!r) return null;
    return { show: 'Opening ' + r.title + '.', run: leave(() => go('#/' + r.id)) };
  }],
  [/\b(hyper)\b/, () => ({ show: 'Opening Hyper study.', run: leave(() => hyper.open()) })],
  [/\b(the log|my log|10 ?pm|ten pm|log (my|the|today)|fill in)\b/, () => ({ show: 'Opening the 10 PM log.', run: leave(() => openQuickLog()) })],
  [/\b(pause|resume|continue|unpause)\b.*\b(timer|session|focus)\b|^ (pause|resume|continue)( it| the timer)? $/, (s) => {
    const st = timer.state();
    if (/\bpause\b/.test(s)) {
      if (!timer.running()) return { say: 'The timer isn’t running.' };
      timer.pause(); return { say: 'Paused, with ' + plural(Math.ceil(timer.remaining() / 60), 'minute') + ' left. Say resume when you’re back.' };
    }
    if (timer.running()) return { say: 'It’s already running: ' + plural(Math.ceil(timer.remaining() / 60), 'minute') + ' left.' };
    if (st.remaining == null) return { say: 'There’s no paused session. Say start 25 minutes for a new one.' };
    timer.start(); return { say: 'Back on. ' + plural(Math.ceil(timer.remaining() / 60), 'minute') + ' to go.' };
  }],
  [/\b(what now|what next|what is next|next task|what should i (do|study|work on|start)|now what|where (do|should) i start|suggest|recommend)\b|^ next $/, (s, M) => {
    const W = whatNow(M, nowMin()); if (!W || !W.top) return { say: 'Nothing urgent. Revise your weakest chapter, or rest.' };
    const t = W.top, alt = (W.also || [])[0];
    const why = t.why ? String(t.why).replace(/\s*·\s*/g, ', ').replace(/([^.!?])$/, '$1.') : '';
    // why: "29 days overdue · high priority" → "29 days overdue, high priority."
    return { say: [t.title + '.', why].concat(alt ? ['Or: ' + alt.title + '.'] : []),
      acts: [t.start ? { label: t.start, run: () => runItem(t) } : null, alt && alt.start ? { label: 'Or ' + shorten(alt.title.replace(/^(Study|Finish) /, ''), 26), run: () => runItem(alt) } : null].filter(Boolean) };
  }],
  [/\b(what time|time is it|on now|right now|schedule|timetable|next block|current block|which block)\b/, (s, M) => {
    const B = blockState(M), out = ['It’s ' + fmtClock(B.n) + '.'];
    if (B.cur) out.push('Now: ' + blockName(B.cur) + ', until ' + fmtClock(B.cur.end) + '.');
    if (B.next) out.push('Next: ' + blockName(B.next) + ' at ' + fmtClock(B.next.from) + '.');
    if (!B.cur && !B.next) out.push(M.todayDay ? 'No more blocks today.' : 'Nothing is planned today.');
    return { say: out };
  }],
  [/\b(start|begin|let's|lets|focus|study|studying|pomodoro|deep work|session|timer)\b/, (s, M) => {
    if (/\b(how|did|have i|streak|when)\b/.test(s)) return null;   // a question about studying, not "start"
    const mins = minutesIn(s);
    const asked = /\b(start|begin|let's|lets|focus on)\b/.test(s) || /^ (study|i want to study|let me study|time to study)\b/.test(s) || (mins && /\b(min|mins|minute|minutes|hour|hours|focus|session|timer|pomodoro)\b/.test(s));
    if (!asked) return null;
    const busy = sessionBusy();
    if (busy || focus.active()) return { say: 'A session is already on, with ' + plural(busy || Math.ceil(timer.remaining() / 60), 'minute') + ' left.', acts: focus.active() ? [{ label: 'Open it', run: leave(() => focus.enter()) }] : [] };
    const tm = M.st.timer || {}, p = paperIn(s), want = mins ? Math.max(5, Math.min(180, mins)) : 0;
    let it;
    if (/\bgeneral\b/.test(s)) it = { focus: { kind: 'general' }, mins: want || +tm.deep || 50 };
    else if (/\brevis/.test(s) && M.revq.today.length) it = revisionItem(M, M.revq.today[0], want || +tm.pomodoro || 25);
    else if (p) {
      // that paper's chapter in progress, or its next one, or the paper on its own
      const c = M.chapters.find((x) => x.subject === p && x.status === 'progress') || sortBy(M.chapters.filter((x) => x.subject === p && x.status !== 'done'), (x) => (x.flag === 'overdue' ? '0' : '1') + (x.planned || 'z'))[0];
      it = { focus: c ? { kind: 'subject', subject: p, chapterId: c.id, intention: (c.status === 'progress' ? 'Finish ' : 'Get through ') + c.name } : { kind: 'subject', subject: p }, mins: want || +tm.deep || 50 };
    } else {
      // what What now? would start; general study if it isn't a session
      const W = whatNow(M, nowMin()), top = W && [W.top].concat(W.also || []).find((x) => x && x.focus);
      it = top ? Object.assign({}, top, { mins: want || top.mins }) : { focus: { kind: 'general' }, mins: want || +tm.deep || 50 };
    }
    return { show: 'Starting ' + it.mins + ' minutes on ' + nameOfFocus(M, it.focus) + '.', run: () => runItem(it) };
  }],
  [/\b(take a break|break|need a break|short break|take rest|need rest)\b/, () => {
    const busy = sessionBusy();
    if (busy) return { say: 'You’re mid-session, with ' + plural(busy, 'minute') + ' left. Finish it first, or end it on the focus screen.' };
    timer.reset('short'); timer.start();
    return { say: 'Five minutes. Stretch, drink some water and look away from the screen. I’ll tell you when it’s over.' };
  }],
  [/\b(tired|exhausted|sleepy|bored|can't focus|cannot focus|cant focus|distracted|no energy|lazy)\b/, (s, M) => {
    const W = whatNow(M, nowMin()), top = W && W.top;
    return { say: [voice.pick('tired', ['Tired is normal this close to the exam, ' + first(M) + '.', 'That happens, ' + first(M) + '. It doesn’t mean you’re off track.']), 'Take five minutes away from the desk, drink some water, then do just 25 minutes on one thing.' + (top && top.focus ? ' I’d pick ' + top.title + '.' : '')],
      acts: [{ label: 'Take a break', run: () => handle('take a break', 'tap') }, { label: 'Start 25 min', run: () => handle('start 25 minutes', 'tap') }] };
  }],
  [/\b(stressed|stress|anxious|anxiety|nervous|scared|afraid|worried|panic|demotivated|unmotivated|give up|can't do (this|it)|overwhelmed|sad|low|fail|failing|hopeless)\b/, (s, M) => {
    const W = whatNow(M, nowMin()), top = W && W.top, ex = voice.examLine(M);
    return { say: ['Breathe for a moment, ' + first(M) + '. You don’t have to finish the syllabus today, only the next block.', (ex ? ex + ', and that’s enough time to move the needle. ' : '') + 'Every chapter you close now is marks in January.', top ? 'One thing next: ' + top.title + '.' : 'Pick one small thing and start it.'],
      acts: top && top.focus ? [{ label: top.start || 'Start', run: () => runItem(top) }] : [] };
  }],
  [/\b(days? left|countdown|how (many|long) (days|until|till|to go|left|is it)|when is|exam|exams|first paper)\b/, (s, M) => {
    const n = diff(M.t, M.st.examDate), out = [], last = Object.values(EXAM).sort().pop();
    out.push(n > 1 ? 'Paper 1, Accounts, is in ' + n + ' days: ' + voice.dayWords(M.st.examDate) + ', at 2 PM.' : n === 1 ? 'Paper 1 is tomorrow at 2 PM. Sleep early.' : n === 0 ? 'Paper 1 is today at 2 PM. You’re ready.' : 'Paper 1 is done.');
    if (n > 0) { const J = M.journey; if (J.num) out.push('It’s day ' + J.num + ' of ' + J.days + ' of the plan.'); }
    if (last && last > M.t) out.push('The last paper is on ' + voice.dayWords(last) + '.');
    return { say: out };
  }],
  [/\b(overdue|behind|backlog|catch ?up|late)\b/, (s, M) => {
    const od = sortBy(M.chapters.filter((c) => c.flag === 'overdue'), (c) => (c.priority === 'HIGH' ? '0' : c.priority === 'MEDIUM' ? '1' : '2') + (c.planned || ''));
    if (!od.length) return { say: 'Nothing is overdue. You’re on schedule, ' + first(M) + '.' };
    return { say: [plural(od.length, 'chapter') + (od.length === 1 ? ' is' : ' are') + ' overdue.', 'Start with ' + voice.andList(od.slice(0, 3).map((c) => c.name)) + '.'],
      acts: [{ label: 'See them', run: leave(() => go('#/subjects?flag=overdue')) }, { label: 'New dates', run: leave(() => go('#/study-plan')) }] };
  }],
  [/\b(revis\w*|r2|r3)\b/, (s, M) => {
    const q = M.revq; if (!q.today.length) return { say: 'No revision is due today.' + (q.upcoming.length ? ' Next up: ' + q.upcoming[0].round + ' of ' + q.upcoming[0].c.name + '.' : '') };
    const mins = +(M.st.timer || {}).pomodoro || 25;
    return { say: [plural(q.today.length, 'chapter') + ' to revise today' + (q.waiting ? ', and ' + q.waiting + ' more waiting' : '') + '.', 'First: ' + voice.andList(q.today.slice(0, 3).map((x) => x.round + ' of ' + x.c.name)) + '.'],
      acts: [{ label: 'Start the first', run: () => runItem(revisionItem(M, q.today[0], mins)) }, { label: 'Open Revision', run: leave(() => go('#/revision')) }] };
  }],
  [/\b(mistakes?|errors?|error book|lost marks?)\b/, (s, M) => {
    const due = store.list('errors').filter((e) => errDue(e, M.t)).length, open = store.list('errors').filter((e) => !e.fixed).length;
    if (!open) return { say: 'Your Error Book is empty. Log every lost mark after a paper.' };
    return { say: due ? plural(due, 'mistake') + ' due for review today, out of ' + open + ' still open.' : 'No mistakes are due today. ' + plural(open, 'mistake') + ' still open.',
      acts: [due ? { label: 'Quiz me on them', run: () => startQuiz('errors', 'tap') } : null, { label: 'Open Error Book', run: leave(() => go('#/errors')) }].filter(Boolean) };
  }],
  [/\b(mock|mocks|full paper|next paper|next test|test)\b/, (s, M) => {
    const next = sortBy(M.mocks.filter((m) => m.marks == null && m.status !== 'skipped' && m.date >= M.t), (m) => m.date)[0];
    const done = sortBy(M.mocks.filter((m) => m.score != null), (m) => m.takenAt || m.date), lastM = done[done.length - 1], out = [];
    if (next) out.push('Next full paper: ' + paperOf(M, next.subject) + ', ' + (next.date === M.t ? 'today' : voice.dayWords(next.date)) + '. Target ' + Math.round(next.target * 100) + '.');
    else out.push('No full papers left on the plan.');
    if (lastM) out.push('Last one: ' + lastM.marks + ' in ' + paperOf(M, lastM.subject) + (lastM.score < M.st.passLine ? ', below the pass line.' : '.'));
    return { say: out, acts: [{ label: next ? 'Open it' : 'Mock Tests', run: leave(() => go(next ? '#/mocks?id=' + next.id : '#/mocks')) }] };
  }],
  [/\b(pass|passing|forecast|will i|exemption|score|marks)\b/, (s, M) => {
    const O = M.outlook;
    if (!O.taken) return { say: 'No papers scored yet, so I can’t forecast. Your first full paper tells me a lot.' };
    const out = O.groups.map((g) => g.name + ': ' + ({ pass: 'on course to pass', borderline: 'borderline', notyet: 'not there yet', incomplete: 'not every paper written yet' })[g.verdict] + '.');
    if (O.weakest) out.push('Most at risk: ' + O.weakest.code + ' ' + O.weakest.short + ', likely ' + O.weakest.likely + (O.weakest.need ? '. It needs ' + plural(O.weakest.need, 'more mark') + ' on a bad day.' : '.'));
    return { say: out, acts: [{ label: 'See the forecast', run: leave(() => go('#/mocks')) }] };
  }],
  [/\b(weak|weakest|worst|leak|leaks|struggling)\b/, (s, M) => {
    const L = M.leaks.slice(0, 3);
    if (!L.length) return { say: 'No weak spots stand out right now.' };
    return { say: ['Your biggest leaks: ' + voice.andList(L.map((r) => r.name)) + '.', L[0].why && L[0].why.length ? L[0].name + ': ' + L[0].why.slice(0, 2).join(', ') + '.' : ''],
      acts: L[0].c ? [{ label: 'Fix the first', run: () => runItem({ focus: { kind: 'subject', subject: L[0].c.subject, chapterId: L[0].c.id, intention: 'Fix what keeps costing marks' }, mins: +(M.st.timer || {}).deep || 50 }) }] : [] };
  }],
  [/\b(streak|level|xp|badge|badges|rank)\b/, (s, M) => ({
    say: ['Level ' + M.level + (M.rank ? ', ' + String(M.rank.name).replace(/^\S+\s/, '') : '') + '.', M.streak ? 'Study streak: ' + plural(M.streak, 'day') + (M.bestStreak > M.streak ? '. Your best is ' + M.bestStreak + '.' : '. That’s your best yet!') : 'No streak right now. Hit today’s target to start one.']
  })],
  [/\b(how am i doing|how is (today|it going|my day)|today|progress|hours|studied|how much)\b/, (s, M) => {
    const d = M.todayDay; if (!d) return { say: 'Nothing is planned today.' };
    const S = studyPlan(M, blockState(M)), hrs = +d.rec.hrs || 0, out = [];
    out.push(hrs ? voice.hrsSay(hrs) + ' studied of your ' + voice.hrsSay(d.target) + '.' : 'No hours logged yet today. The target is ' + voice.hrsSay(d.target) + '.');
    if (S.total) out.push(S.done === S.total ? 'Every study task is done. Brilliant.' : S.done + ' of ' + S.total + ' study tasks done.');
    if (hrs >= d.target && d.target) out.push('Target hit. Anything more is a bonus.');
    else if (hrs && d.target) out.push(voice.hrsSay(d.target - hrs) + ' to go.');
    return { say: out, acts: [{ label: 'What now?', run: () => handle('what now', 'tap') }] };
  }],
  [/^ (hi|hello|hey|hii+|namaste|good (morning|afternoon|evening)|yo|hola) /, (s, M) => ({ say: [{ text: 'Hellooo, ' + first(M) + '!', rate: 0.92, pitch: 1.2 }, 'What can I do for you?'] })],
  [/\b(thanks|thank you|thank u|thx|shukriya|dhanyavad)\b/, (s, M) => ({ say: voice.pick('thx', ['Anytime, ' + first(M) + '.', 'Always here.', 'You’re welcome. Now go get it!']) })],
  [/\b(who are you|your name|what are you)\b/, () => ({ say: 'I’m Vayu, your study partner for January. I keep track of the plan so you can keep your head in the books.' })],
  [/\b(love you|you are (great|awesome|the best)|good job|well done)\b/, (s, M) => ({ say: 'That’s sweet, ' + first(M) + '. Now, back to the books!' })]
];
const blockName = (b) => (/^Block /.test(b.label) ? b.label + ', ' + midSentence(shortGoal(b.title)) : shortGoal(b.title));
export function reply(text, M) {
  const s = norm(text);
  for (const [re, fn] of RULES) { if (re.test(s)) { const r = fn(s, M); if (r !== null) return r; } }
  return { say: 'Sorry, I didn’t catch that. Try “what now”, “days left” or “quiz me”.', acts: [{ label: 'What can you do?', run: () => handle('what can you do', 'tap') }] };
}

// ---------- the mic ----------
function paintMic() {
  if (!ui || !ui.mic) return;
  ui.mic.classList.toggle('on', hearing);
  ui.mic.setAttribute('aria-pressed', String(hearing));
  ui.mic.setAttribute('aria-label', hearing ? 'Stop listening' : 'Talk to Vayu');
}
function consent() {
  if (!ui) return;
  ui.consent.hidden = false;
  ui.consent.innerHTML = String(html`<p><b>Talk instead of typing?</b> Your browser turns what you say into text with its own speech service (Google’s in Chrome, Microsoft’s in Edge), so your words leave this device while the mic is listening. Typing and the buttons stay on the device. The browser asks for the microphone the first time.</p>
    <div class="row wrap"><button type="button" class="btn sm primary" data-consent="yes">${icon('mic')}Turn the mic on</button><button type="button" class="btn sm ghost" data-consent="no">Not now</button></div>`);
  ui.consent.onclick = (e) => {
    const b = e.target.closest('[data-consent]'); if (!b) return;
    ui.consent.hidden = true;
    if (b.dataset.consent === 'yes') { setMic(true); listen(true); if (quiz) { quiz.hands = true; paintStage(); } } else ui.input.focus();
  };
  const y = ui.consent.querySelector('[data-consent="yes"]'); if (y) y.focus();
}
// listen for one thing said; `tapped`: the mic button (she stops talking first, so she doesn't hear herself)
function listen(tapped) {
  if (!SR || !ui || hearing) return;
  if (!micOn()) { if (tapped) consent(); return; }
  if (voice.speaking()) { if (!tapped) return; voice.stop(); }
  let final = '';
  try {
    rec = new SR();
    rec.lang = 'en-IN'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  } catch (e) { note('This browser can’t listen. Type instead.'); return; }
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) final += r[0].transcript; else interim += r[0].transcript; }
    if (ui) ui.input.value = (final || interim).trim();
  };
  rec.onerror = (e) => {
    const msg = { 'not-allowed': 'The microphone is blocked for this site. Allow it in the browser’s site settings (the icon by the address), then tap the mic again.', 'service-not-allowed': 'This browser won’t let the page listen. Type instead.', 'no-speech': 'I didn’t hear anything. Tap the mic and try again.', 'audio-capture': 'No microphone found.', network: 'Can’t reach the speech service, so I can’t listen right now. Type instead.' }[e.error];
    if (msg) note(msg);
  };
  rec.onend = () => {
    hearing = false; rec = null; paintMic();
    const said = final.trim();
    if (!ui) return;
    if (said) { ui.input.value = ''; note(''); handle(said, 'voice'); } else if (ui.note.textContent === 'Listening…') note('');
  };
  try { rec.start(); hearing = true; paintMic(); note('Listening…'); } catch (e) { hearing = false; rec = null; paintMic(); }
}
function hush() { if (rec) { try { rec.abort(); } catch (e) { /* already stopped */ } } hearing = false; rec = null; paintMic(); }

// ---------- quiz me: due flashcards and mistakes, read out loud ----------
async function startQuiz(src, how, practice) {
  if (!ui) { openTalk({ quiz: src || true }); return; }
  let ERR_TYPES = [];
  try { ({ ERR_TYPES } = await import('./views/errors.js')); } catch (e) { /* the fix lines are optional */ }
  const fix = {}; ERR_TYPES.forEach((x) => { fix[x[0]] = x; });
  const M = model(), t = M.t;
  const errs = src === 'cards' ? [] : sortBy(store.list('errors').filter((e) => (practice ? !e.fixed : errDue(e, t))), (e) => String(+e.box || 0) + (e.dueOn || e.date || ''));
  const cards = src === 'errors' ? [] : (practice ? sortBy(store.list('cards').filter((c) => !c.fixed), (c) => String(+c.box || 0) + (c.dueOn || '')) : cardsDue(t));
  const items = errs.map((e) => {
    const ty = fix[e.type] || [e.type, e.type || 'other', ''];
    return { coll: 'errors', id: e.id, tag: paperOf(M, e.paper) + ' · mistake · ' + String(ty[1]).toLowerCase(), q: (e.chapter || 'A mistake in ' + paperOf(M, e.paper)) + (e.note ? '. What’s your rule for it?' : '. What went wrong, and how do you stop it next time?'), a: (e.note ? 'Your rule: ' + e.note + (/[.!?]$/.test(e.note) ? ' ' : '. ') : '') + (ty[2] ? 'The fix for ' + String(ty[1]).toLowerCase() + ' mistakes: ' + ty[2] : '') };
  }).concat(cards.map((c) => ({ coll: 'cards', id: c.id, tag: paperOf(M, c.paper) + ' · flashcard', q: c.front, a: c.back })));
  if (!items.length) {
    const any = store.list('errors').some((e) => !e.fixed) || store.list('cards').some((c) => !c.fixed);

    respond(any && !practice ? { say: 'Nothing is due today. Want to practise ten anyway?', acts: [{ label: 'Practise ten', run: () => startQuiz(src, 'tap', true) }] }
      : { say: 'There’s nothing to quiz yet. Add flashcards, or log the marks you lose in the Error Book, and I’ll quiz you on them.' }, how);
    return;
  }
  hush();
  quiz = { items: items.slice(0, 10), i: 0, shown: false, tally: { got: 0, missed: 0 }, hands: micOn(), heard: '' };
  paintStage();
  quizSay([(practice ? 'Practice round: ' : 'Quiz time: ') + plural(quiz.items.length, items[0].coll === 'cards' && !errs.length ? 'card' : 'question') + '.', qLine()]);
}
const qLine = () => 'Question ' + (quiz.i + 1) + '. ' + quiz.items[quiz.i].q;
// say it, and with the mic on, listen once she's finished
function quizSay(lines) {
  const spoke = !muted() && voice.say(lines, 'answer');
  if (quiz && quiz.hands && micOn()) { if (spoke) voice.whenDone(() => setTimeout(() => { if (quiz) listen(false); }, 250)); }
}
function quizAct(k) {
  if (!quiz) return;
  const it = quiz.items[quiz.i];
  if (k === 'end') { endQuiz(); return; }
  if (k === 'repeat') { quizSay([quiz.shown ? it.a : qLine()]); return; }
  if (k === 'skip') { nextQ('Skipped.'); return; }
  if (k === 'show') { if (quiz.shown) return; quiz.shown = true; paintStage(); quizSay([it.a, 'Did you get it?']); return; }
  if ((k === 'got' || k === 'miss') && quiz.shown) {
    const r = store.get(it.coll, it.id);
    if (r) { store.patch(it.coll, it.id, grade(r, k === 'got', todayStr())); }
    quiz.tally[k === 'got' ? 'got' : 'missed']++;
    nextQ(k === 'got' ? voice.pick('qgot', ['Nice.', 'Yes!', 'Good.', 'Spot on.']) : voice.pick('qmiss', ['Okay, it comes back tomorrow.', 'No problem. Tomorrow again.']));
  }
}
function nextQ(lead) {
  quiz.i++; quiz.shown = false; quiz.heard = '';
  if (quiz.i >= quiz.items.length) { endQuiz(lead); return; }
  paintStage();
  quizSay([lead, qLine()]);
}
function endQuiz(lead) {
  if (!quiz) return;
  const q = quiz, n = q.tally.got + q.tally.missed;
  quiz = null; hush(); paintStage();
  const text = n ? 'Quiz done: ' + q.tally.got + ' got it, ' + q.tally.missed + ' missed.' + (q.tally.missed ? ' The missed ones come back tomorrow.' : ' A clean sweep!') : 'Quiz ended.';
  push({ who: 'her', text, acts: [{ label: 'Quiz again', run: () => startQuiz('', 'tap', true) }] });
  if (!muted()) voice.say([lead || '', text].filter(Boolean), 'answer');
}
// what you said or typed during a quiz
function quizSaid(text, how) {
  const s = norm(text);
  if (/\b(stop|end|quit|exit|finish|enough|done with)\b/.test(s)) return quizAct('end');
  if (/\b(repeat|again|say (it )?again|pardon|come again)\b/.test(s) || s === ' what ') return quizAct('repeat');
  if (/\b(skip|next one|pass)\b/.test(s) && !quiz.shown) return quizAct('skip');
  if (!quiz.shown) return quizAct('show');   // your answer, or "show": either way, now hear the answer
  if (/\b(missed|miss|no|nope|wrong|didn't|did not|not really|forgot|don't know|no idea|partly|half)\b/.test(s)) return quizAct('miss');
  if (/\b(got it|got|yes|yeah|yep|yup|correct|right|knew it|easy|i knew|perfect|haan|ha)\b/.test(s)) return quizAct('got');
  paintStage();
  quizSay(['Say got it, or missed it.']);
}
