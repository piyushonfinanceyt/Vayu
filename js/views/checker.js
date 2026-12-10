/* Paper Checker: one place for Claude's paper checker (marking.js CHECKER). Pick a paper and one of its full papers, open
   the checker with that paper's link (photos of your written pages + the ICAI answer PDF go in there), and "Send to Vayu"
   brings the marks back through the marking import. Below: the papers you've written that have no marks yet, the ones
   you marked yourself (check them again), and every paper Claude has marked, with the lost marks it found. */
import { html, raw, esc, fmt1, fmtD, plural, diff, sortBy, sum } from '../util.js';
import { icon } from '../icons.js';
import { card, chip, status, tile, empty } from '../components.js';
import { isOpen, pref, setPref } from '../prefs.js';
import { renderSoon } from '../router.js';
import * as store from '../store.js';
import { pasteMarking, checkerLink, checkerPaperLink } from '../marking.js';
import { model as modelOf } from '../model.js';

let pickId = null;   // the full paper chosen in the panel (null: the suggested one; 0: not a plan paper)
const P = (n) => Math.round(n * 100);
const byNew = (a) => sortBy(a, (m) => m.date).reverse();
const notMarked = (M) => byNew(M.mocks.filter((m) => m.status === 'today' || m.status === 'missed'));
const selfMarked = (M) => byNew(M.mocks.filter((m) => m.marks != null && m.markedBy !== 'Claude'));
const claudeMarked = (M) => byNew(M.mocks.filter((m) => m.marks != null && m.markedBy === 'Claude'));
// the lost marks a marking added to the Error Book for this paper (they carry the date the checker was opened with)
const lostFor = (m) => store.list('errors').filter((e) => e.marking && e.paper === m.subject && e.date === m.date);

// the paper you most likely want checked: today's, then the newest written one with no marks, then one you marked
// yourself, then the next one coming up
function suggest(ms) {
  const live = ms.filter((m) => m.status !== 'skipped');
  return live.find((m) => m.status === 'today') || byNew(live.filter((m) => m.status === 'missed'))[0] ||
    byNew(live.filter((m) => m.marks != null && m.markedBy !== 'Claude'))[0] || sortBy(live.filter((m) => m.status === 'upcoming'), (m) => m.date)[0] || byNew(live)[0] || null;
}
const curPaper = (M) => { const p = pref('ckPaper'); return M.WMAP[p] ? p : (suggest(M.mocks) || M.mocks[0]).subject; };
const curMock = (M, paper) => (pickId === 0 ? null : M.mocks.find((m) => m.id === pickId && m.subject === paper) || suggest(M.mocks.filter((m) => m.subject === paper)));

const stateText = (M, m) => (m.status === 'today' ? 'today' : m.status === 'missed' ? 'no marks yet' : m.status === 'skipped' ? 'skipped' : m.status === 'upcoming' ? 'in ' + plural(diff(M.t, m.date), 'day') : P(m.score) + ' marks · marked by ' + (m.markedBy === 'Claude' ? 'Claude' : m.markedBy === 'Human' ? 'a person' : 'you'));
const stateChip = (M, m) => (m.status === 'today' ? chip('Today · 2–5 PM', 'ink', 'flag') : m.status === 'missed' ? status('No marks yet', 'bad') : m.status === 'upcoming' ? chip('In ' + plural(diff(M.t, m.date), 'day'), 'line') : m.status === 'skipped' ? chip('Skipped') : m.markedBy === 'Claude' ? status('Claude marked it · ' + P(m.score), 'good') : status('You marked it · ' + P(m.score), 'warn'));
const checkBtn = (m, label, cls) => html`<a class="btn sm ${cls || ''}" href="${checkerLink(m)}" target="_blank" rel="noopener" aria-label="${label + ' mock #' + m.id + ' ' + m.subject + ' with Claude'}">${icon('edit')}${label}</a>`;

function stats(M) {
  const cm = claudeMarked(M), nm = notMarked(M), sm = selfMarked(M), ct = store.list('tests').filter((t) => t.markedBy === 'Claude');
  const errs = store.list('errors').filter((e) => e.marking), lost = sum(errs, (e) => +e.marks || 0);
  const avg = (a) => (a.length ? Math.round(sum(a, (m) => m.score) / a.length * 100) : null), ca = avg(cm), sa = avg(sm);
  return html`<div class="tiles">
    ${tile({ cls: 'hero', label: 'Checked by Claude', icon: 'edit', value: raw('<span data-count="' + cm.length + '">' + cm.length + '</span><small> / ' + M.mocks.length + '</small>'), foot: ct.length ? 'full papers · plus ' + plural(ct.length, 'chapter test') : 'full papers' })}
    ${tile({ label: 'No marks yet', icon: 'edit', value: String(nm.length), foot: nm.length ? 'written, waiting to be checked' : 'every paper so far has marks' })}
    ${tile({ label: 'Average, Claude-marked', icon: 'target', value: ca == null ? '—' : ca + '%', foot: sa == null ? 'out of 100' : 'your own marking averages ' + sa + '%' })}
    ${tile({ label: 'Lost marks found', icon: 'alert', href: '#/errors', value: String(errs.length), foot: errs.length ? '−' + fmt1(lost) + ' marks · in the Error Book' : 'they go to the Error Book' })}</div>`;
}

function panel(M) {
  const paper = curPaper(M), w = M.WMAP[paper], ms = M.mocks.filter((m) => m.subject === paper), m = curMock(M, paper);
  const waiting = (k) => M.mocks.filter((x) => x.subject === k && (x.status === 'today' || x.status === 'missed')).length;
  const opts = ms.map((x) => html`<option value="${x.id}" ${raw(m && m.id === x.id ? 'selected' : '')}>${'Mock #' + x.id + ' · ' + fmtD(x.date) + ' · ' + stateText(M, x)}</option>`);
  const href = m ? checkerLink(m) : checkerPaperLink(paper);
  return card({
    cls: 'span-7 ck-panel', id: 'ck-panel', title: 'Check a paper', icon: 'edit', sub: 'Claude marks your written answers against the ICAI suggested answers, step by step',
    body: html`<div class="ck-papers" role="group" aria-label="Paper">${M.worlds.map((x) => { const n = waiting(x.key); return html`<button type="button" data-seg="ck-paper" data-v="${x.key}" aria-pressed="${String(x.key === paper)}"><b><i class="dot" style="--c:${x.c}" aria-hidden="true"></i>${x.short}</b><small>${x.code}${n ? ' · ' + n + ' to mark' : ''}</small></button>`; })}</div>
      <label class="field ck-field"><span>Which paper</span><select class="in" data-change="ck-mock">${opts}<option value="0" ${raw(m ? '' : 'selected')}>Not one of the plan’s papers: an RTP, MTP or past paper</option></select></label>
      <div class="ck-sel">${m ? html`<span class="ck-sel-t"><b><i class="dot" style="--c:${w.c}" aria-hidden="true"></i>Mock #${m.id} · ${w.code} ${m.subject}</b><small>${m.bossName} · ${fmtD(m.date)}${m.moved ? ' (moved)' : ''} · ${m.duration}</small></span>${stateChip(M, m)}`
        : html`<span class="ck-sel-t"><b><i class="dot" style="--c:${w.c}" aria-hidden="true"></i>${w.code} ${w.name}</b><small>The checker opens on ${w.short}; name the paper there. A 100-mark paper fills the nearest open slot here, anything shorter becomes a chapter test.</small></span>`}</div>
      <div class="ck-go"><a class="btn primary" href="${href}" target="_blank" rel="noopener">${icon('edit')}Open the checker</a><small>Opens in Claude. When it’s done, “Send to Vayu” brings the marks back here.</small></div>
      <ol class="ck-steps">
        <li><span><b>Write it by hand</b> in 3 hours, the way you will on the day.</span></li>
        <li><span><b>Photograph every page in order</b>: flat, in good light, the whole page in the frame.</span></li>
        <li><span><b>Add the photos and the ICAI answer PDF</b> (the MTP, RTP or past paper’s suggested answers) in the checker.</span></li>
        <li><span><b>Claude marks each question</b> step by step, the ICAI way, and lists every mark you lost and why.</span></li>
        <li><span><b>Tap “Send to Vayu”</b>: marks, attempted, presentation and unreadable words fill the paper, and each lost mark goes to the Error Book for tomorrow’s drill.</span></li>
      </ol>`
  });
}

function queue(M) {
  const nm = notMarked(M), sm = selfMarked(M);
  const row = (m, btn) => { const w = M.WMAP[m.subject]; return html`<li><i class="dot" style="--c:${w.c}"></i><span class="li-main"><b>Mock #${m.id} · ${w.code} ${m.subject}</b><small>${fmtD(m.date)} · ${stateText(M, m)}</small></span>${btn}</li>`; };
  return card({
    cls: 'span-5', title: 'Waiting to be checked', icon: 'edit', sub: 'Papers you’ve written that have no marks yet, newest first',
    body: html`${nm.length ? html`<ul class="list">${nm.slice(0, 8).map((m) => row(m, checkBtn(m, 'Check')))}</ul>${nm.length > 8 ? html`<p class="hint">${nm.length - 8} older papers too: pick them in the panel.</p>` : ''}` : empty('Every paper you’ve written has marks.', '', 'checkCircle')}
      ${sm.length ? html`<details class="grp ck-self" data-key="ck-self" ${raw(isOpen('ck-self', false) ? 'open' : '')}><summary><b>Marked by you</b><span class="muted small">check them again with Claude</span><span class="grow"></span><span class="chip">${sm.length}</span></summary><div class="grp-body"><ul class="list">${sm.map((m) => row(m, checkBtn(m, 'Recheck', 'ghost')))}</ul></div></details>` : ''}`
  });
}

function checked(M) {
  const cm = claudeMarked(M), ct = sortBy(store.list('tests').filter((t) => t.markedBy === 'Claude'), (t) => t.date).reverse();
  const res = (m) => (m.result === 'defeated' ? status('Target met', 'good') : m.result === 'survived' ? status('Passed', 'warn') : status('Below pass', 'bad'));
  return card({
    cls: 'ck-done', title: 'Checked by Claude', icon: 'checkCircle', sub: 'Every paper Claude has marked, with the marks it found you lost',
    actions: html`<a class="btn sm ghost" href="#/errors">${icon('alert')}Error Book</a>`,
    body: cm.length || ct.length ? html`<ul class="list">${cm.map((m) => { const w = M.WMAP[m.subject], l = lostFor(m); return html`<li data-morph="mock-${m.id}"><i class="dot" style="--c:${w.c}"></i><span class="li-main"><a href="#/mocks?id=${m.id}"><b>Mock #${m.id} · ${w.code} ${m.subject}</b></a><small>${fmtD(m.date)}${l.length ? ' · ' + plural(l.length, 'lost mark') + ', −' + fmt1(sum(l, (e) => +e.marks || 0)) : ''}${m.attempted != null ? ' · attempted ' + m.attempted : ''}${m.pres != null ? ' · presentation ' + m.pres + '/10' : ''}</small></span>${res(m)}<span class="num"><b>${P(m.score)}</b><span class="muted small"> / 100</span></span></li>`; })}
      ${ct.map((t) => { const w = M.WMAP[t.paper] || {}; return html`<li><i class="dot" style="--c:${w.c || 'var(--ink-3)'}"></i><span class="li-main"><a href="#/mocks"><b>${t.test} · ${w.code || ''} ${t.paper}</b></a><small>${fmtD(t.date)} · chapter test</small></span><span class="num"><b>${fmt1(t.marks)}</b><span class="muted small"> / ${t.max}</span></span></li>`; })}</ul>`
      : empty('Papers Claude marks appear here, with what each one cost you.', '', 'edit')
  });
}

export default {
  // #/checker?id=12 opens on that full paper, #/checker?paper=Tax on that paper's suggested one
  enter(q) {
    const M = modelOf(), m = q.id ? M.mocks.find((x) => x.id === +q.id) : null;
    if (m) { setPref('ckPaper', m.subject); pickId = m.id; } else if (q.paper && M.WMAP[q.paper]) { setPref('ckPaper', q.paper); pickId = null; }
  },
  head() {
    return { title: 'Paper Checker', actions: raw('<button type="button" class="btn" data-act="ck-paste" title="When “Send to Vayu” can’t open: copy the “Vayu marking” block in the checker first">' + icon('copy') + 'Paste marking</button>') };
  },
  render(M) { return html`${stats(M)}<div class="grid">${panel(M)}${queue(M)}</div>${checked(M)}`; },
  actions: { 'ck-paste': () => pasteMarking(modelOf()) },
  segs: { 'ck-paper': (v) => { setPref('ckPaper', v); pickId = null; } },
  changes: { 'ck-mock': (el) => { pickId = +el.value || 0; renderSoon(); } }
};
