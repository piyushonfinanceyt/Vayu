/* Health & Lifestyle: the 2 km time trial against its weekly target curve, steps by week,
   this week's workouts, push-ups, workouts and meals, you vs August, the whole run plan (43 sessions) and the run guide. */
import { html, raw, esc, fmt1, fmtN, fmtD, fmtDS, plural, mondayOf, addDays, sum, mmss, pct, DOW, parse } from '../util.js';
import { icon } from '../icons.js';
import { card, chip, status, tile, meter, empty, linkBtn } from '../components.js';
import { spot } from '../charts.js';
import { bind } from './parts.js';
import { isOpen } from '../prefs.js';
import * as store from '../store.js';

function runRow(M, r) {
  const ni = (f, label, step, max) => html`<label class="field"><span>${label}</span><input class="in sm" id="${'h' + f + '-' + r.date}" type="number" inputmode="decimal" min="0" ${raw(max ? 'max="' + max + '"' : '')} step="${step}" ${bind('runs', r.date, f, 'num')} value="${r[f] == null ? '' : r[f]}"></label>`;
  const vs = r.vs === 'beat' ? status('Beat the target', 'good') : r.vs === 'slower' ? status(Math.round(r.equiv - r.target) + ' s slower than target', 'warn') : r.vs === 'logged' ? status('Logged', 'good') : r.vs === 'missed' && r.session !== 'Extra' ? status('Not logged', 'bad') : '';
  return html`<div class="run ${r.date === M.t ? 'now' : ''}"><div class="between wrap"><span class="row" style="gap:10px"><b style="font-weight:500">${fmtD(r.date)}</b>${chip(r.session, r.isTT ? 'ink' : 'line')}</span><span class="small muted">2 km target ${mmss(r.target)} · ${mmss(r.targetPace)} /km</span></div>
    <p class="small muted">${r.workout}</p><div class="run-in five">${ni('km', 'Distance km', '0.01')}${ni('min', 'Minutes', '1')}${ni('sec', 'Seconds', '1', 59)}${ni('effort', 'Effort 1–10', '1', 10)}</div>
    <div class="row wrap small">${r.total != null ? html`<span>${icon('timer')} ${mmss(r.total)}</span><span>${mmss(r.pace)} /km</span><span>2 km ≈ ${mmss(r.equiv)}</span>` : ''}${vs}${r.xp ? chip('+' + r.xp + ' XP') : ''}</div></div>`;
}

export default {
  head(M) { return { title: 'Health & Lifestyle', sub: raw(esc('Runs, workouts, steps, push-ups and meals · ' + M.workoutsDone + ' workouts done · ' + fmt1(M.run.totalKm) + ' km run')) }; },
  render(M) {
    const st = M.st, rn = M.run;
    const gap = rn.best == null ? 'no time trial yet' : rn.best <= st.runGoal ? 'goal reached' : mmss((rn.best - st.runGoal) * 60) + ' to go';
    const avgPush = M.days.filter((d) => d.rec.pushups != null);
    const tiles = html`<div class="tiles six">
      ${tile({ label: 'Best 2 km', icon: 'activity', value: rn.best == null ? '—' : mmss(rn.best * 60), foot: 'goal ' + mmss(st.runGoal * 60) + ' · ' + gap })}
      ${tile({ label: 'This week’s 2 km target', icon: 'timer', value: mmss(rn.weekTarget), foot: 'pace ' + mmss(rn.weekTarget / 2) + ' /km' })}
      ${tile({ label: 'Runs logged', icon: 'steps', value: rn.logged + ' / ' + M.runs.length, foot: fmt1(rn.totalKm) + ' km in total' })}
      ${tile({ cls: 'hero', label: 'Average steps', icon: 'steps', value: M.avgSteps == null ? '—' : fmtN(M.avgSteps), foot: 'target ' + fmtN(st.steps) })}
      ${tile({ label: 'Push-ups', icon: 'strength', value: fmtN(M.pushTotal), foot: 'today’s target ' + M.pushToday + (avgPush.length ? ' · ' + fmtN(M.pushTotal / avgPush.length) + ' per logged day' : '') })}
      ${tile({ label: 'Workouts · meals', icon: 'dumbbell', value: M.workoutsDone + ' · ' + M.mealsDays, foot: 'sessions done · days on track' })}</div>`;
    const ttCard = card({ cls: 'span-7', title: '2 km time trial', icon: 'activity', sub: 'Your trials against the weekly target curve · lower is better · the 2 km plan resumes after the 5K race',
      actions: html`<span class="legend" style="margin:0"><span><i class="key dash" style="--c:var(--ink-3)"></i>weekly target</span><span><i class="key line" style="--c:var(--ink)"></i>your trials</span></span>`,
      body: html`${spot('h-tt', 'line', { height: 220, x: { type: 'cat', labels: M.weeks.map((w) => 'W' + w.n) }, y: { auto: true }, fmtY: (v) => mmss(v * 60), refs: [{ y: st.runGoal, label: 'goal ' + mmss(st.runGoal * 60), color: 'var(--good-mark)' }], tipTitle: (i) => 'Week ' + M.weeks[i].n + ' · ' + fmtDS(M.weeks[i].start), series: [{ id: 'target', name: 'Weekly target', color: 'var(--ink-3)', dash: true, dots: false, points: M.weeks.map((w, i) => ({ x: i, y: w.runTarget })) }, { id: 'tt', name: 'Time trial', color: 'var(--ink)', points: M.weeks.map((w, i) => ({ x: i, y: w.bestTT })).filter((p) => p.y != null) }], ariaLabel: '2 km time trial against the weekly target' })}
        <div class="between small" style="margin-top:10px"><span class="muted">Progress to the 2 km goal</span><b>${pct(rn.progress)}</b></div>${meter(rn.progress, { label: 'Progress to the 2 km goal' })}` });
    const ws = mondayOf(M.t), week = []; for (let i = 0; i < 7; i++) { const d = M.dayByDate[addDays(ws, i)]; if (d) week.push(d); }
    const wk = card({ cls: 'span-5', title: 'This week’s workouts', icon: 'dumbbell', body: week.length ? html`<ul class="list">${week.map((d) => html`<li class="${d.date === M.t ? 'today-row' : ''}"><span class="wk-day"><b>${DOW[parse(d.date).getDay()]}</b><small>${fmtDS(d.date)}</small></span><span class="li-main"><b>${d.workout}</b>${d.run ? html`<small>${d.run.workout}</small>` : ''}</span>${d.isRest ? chip('Rest') : html`<button type="button" class="tog" ${bind('days', d.date, 'workoutDone', 'sel')} data-v="Yes" aria-pressed="${String(d.rec.workoutDone === 'Yes')}" ${raw(d.date > M.t ? 'aria-disabled="true"' : '')}>${d.rec.workoutDone === 'Yes' ? 'Done' : 'Mark done'}</button>`}</li>`)}</ul>` : html`<p class="muted">Outside the plan.</p>` });
    const stepsCard = card({ cls: 'span-6', title: 'Average steps by week', icon: 'steps', sub: 'Solid = your average · hatched = the ' + fmtN(st.steps) + ' target', body: spot('h-steps', 'bars', { labels: M.weeks.map((w) => 'W' + w.n), tips: M.weeks.map((w) => 'Week ' + w.n + ' · ' + fmtDS(w.start) + '–' + fmtDS(w.end)), values: M.weeks.map((w) => (w.start <= M.t ? w.steps || 0 : null)), targets: M.weeks.map(() => +st.steps || 0), highlight: M.weeks.findIndex((w) => M.t >= w.start && M.t <= w.end), fmt: (v) => fmtN(v), height: 210, ariaLabel: 'Average steps for each week against the daily target' }) });
    const aug = store.D.aug, stepsA = aug.filter((a) => a.steps != null), pushA = aug.filter((a) => a.pushups != null), nowPush = M.days.filter((d) => d.rec.pushups != null);
    const cmp = (label, now, a, fmt) => { const mx = Math.max(now || 0, a || 0, 1e-9); return html`<div class="cmp"><span class="lbl">${label}</span><div class="cmp-row"><span>Now</span><div class="hbar"><i class="on" style="width:${((now || 0) / mx * 100).toFixed(1)}%"></i></div><b class="num">${now == null ? '—' : fmt(now)}</b></div><div class="cmp-row"><span class="muted">August</span><div class="hbar"><i style="width:${((a || 0) / mx * 100).toFixed(1)}%"></i></div><b class="num muted">${fmt(a)}</b></div></div>`; };
    const augCard = card({ cls: 'span-6', title: 'You vs August', icon: 'analytics', sub: aug.filter((a) => a.actual != null).length + ' of 31 August days logged in your original tracker',
      body: html`${cmp('Study hours per logged day', M.avgNow || null, M.avgAug, fmt1)}${cmp('Average steps', M.avgSteps, stepsA.length ? sum(stepsA, (a) => a.steps) / stepsA.length : 0, fmtN)}${cmp('Push-ups per logged day', nowPush.length ? M.pushTotal / nowPush.length : null, pushA.length ? sum(pushA, (a) => a.pushups) / pushA.length : 0, fmtN)}
        <details class="grp" data-key="augtbl" ${raw(isOpen('augtbl') ? 'open' : '')}><summary><b>August daily log</b><span class="muted small">read-only</span></summary><div class="grp-body"><div class="tbl-wrap"><table class="tbl cards"><thead><tr><th scope="col">Date</th><th scope="col" class="n">Target h</th><th scope="col" class="n">Actual h</th><th scope="col">Gym</th><th scope="col" class="n">Steps</th><th scope="col" class="n">Push-ups</th><th scope="col">Meals</th></tr></thead><tbody>${aug.map((a) => html`<tr><th scope="row">${fmtD(a.date)}</th><td data-label="Target" class="n">${a.target == null ? '' : a.target}</td><td data-label="Actual" class="n">${a.actual == null ? '' : a.actual}</td><td data-label="Gym">${a.gym || ''}</td><td data-label="Steps" class="n">${a.steps == null ? '' : fmtN(a.steps)}</td><td data-label="Push-ups" class="n">${a.pushups == null ? '' : a.pushups + ' / ' + (a.pushTarget || '–')}</td><td data-label="Meals" class="full">${[a.morning, a.afternoon, a.dinner].filter(Boolean).join(' · ')}</td></tr>`)}</tbody></table></div></div></details>` });
    const weeksN = Array.from(new Set(M.runs.map((r) => r.week))), curW = (M.runs.filter((r) => r.date >= M.t)[0] || M.runs[M.runs.length - 1]).week;
    const plan = card({ title: 'Run plan · all ' + M.runs.filter((r) => r.session !== 'Extra').length + ' sessions', icon: 'calendar', sub: 'The 5K plan runs to 30 Nov (see 5K Run), then the 2 km plan resumes', actions: linkBtn('#/run-5k', '5K Run'),
      body: html`${weeksN.map((w) => { const rs = M.runs.filter((r) => r.week === w), key = 'rw' + w; return html`<details class="grp" data-key="${key}" ${raw(isOpen(key, w === curW) ? 'open' : '')}><summary><b>Week ${w}</b><span class="muted small">${rs.map((r) => DOW[parse(r.date).getDay()] + ' ' + r.session).join(' · ')}</span><span class="grow"></span><span class="chip">${rs.filter((r) => r.km != null).length} / ${rs.length} logged</span></summary><div class="grp-body runs">${rs.map((r) => runRow(M, r))}</div></details>`; })}` });
    const guide = card({ title: 'Run guide', icon: 'info', body: html`<ul class="guide">${(store.D.runGuide || []).map((g) => html`<li>${String(g).replace(/^•\s*/, '')}</li>`)}</ul>` });
    return html`${tiles}<div class="grid">${ttCard}${wk}</div><div class="grid">${stepsCard}${augCard}</div>${plan}${guide}`;
  }
};
