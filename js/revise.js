/* Revision schedule: when each finished chapter is due for its next pass (the plan's R2, then R3).
   - R2 falls due a set gap after R1, R3 a set gap after R2: shorter for HIGH priority, longer for LOW, and a third
     shorter for a chapter with open marks in the Error Book. Nothing falls due later than three days before that
     paper's exam.
   - Today's dose: the most urgent chapters first (days late, priority, leaks), 3 a day during R1 so revision doesn't
     crowd out new chapters, 8 a day from the start of the plan's revision phase. The rest wait their turn.
   - The forecast plays that queue forward to the last paper, at the daily dose: each day's passes, and what won't fit. */
import { addDays, diff, sortBy } from './util.js';
import { EXAM } from './drill.js';

export const REV_GAPS = { R2: { HIGH: 5, MEDIUM: 7, LOW: 10 }, R3: { HIGH: 10, MEDIUM: 14, LOW: 18 } };
export const DOSE = { r1: 3, revision: 8 };

export function nextRevision(c, leaky) {
  if (c.status !== 'done' || c.rev2) return null;
  const round = c.rev1 ? 'R3' : 'R2', from = c.rev1 ? c.rev1At : c.doneAt;
  if (!from) return null;
  let gap = REV_GAPS[round][c.priority] || REV_GAPS[round].MEDIUM;
  if (leaky) gap = Math.max(2, Math.round(gap * 0.7));
  let due = addDays(from, gap);
  const last = EXAM[c.subject] ? addDays(EXAM[c.subject], -3) : null;
  if (last && due > last) due = last;
  return { round, field: c.rev1 ? 'rev2' : 'rev1', from, due };
}

// most urgent first: days late, then priority, then open mistakes
const rank = (x) => x.late + (x.c.priority === 'HIGH' ? 3 : x.c.priority === 'LOW' ? -2 : 0) + (x.leaky ? 4 : 0);

export function revisionQueue(chapters, t, revisionStart, leaky) {
  const items = [];
  chapters.forEach((c) => {
    if (EXAM[c.subject] && EXAM[c.subject] < t) return;   // that paper is written
    const isLeak = leaky.has(String(c.id)), n = nextRevision(c, isLeak);
    if (n) items.push(Object.assign(n, { c, leaky: isLeak, late: diff(n.due, t) }));
  });
  const due = sortBy(items.filter((x) => x.due <= t), (x) => -rank(x));
  const dose = t < revisionStart ? DOSE.r1 : DOSE.revision;
  const byId = {};
  items.forEach((x) => { byId[x.c.id] = x; });
  return { items, byId, due, dose, today: due.slice(0, dose), waiting: Math.max(0, due.length - dose), upcoming: sortBy(items.filter((x) => x.due > t), (x) => x.due).slice(0, 7) };
}

// The queue played forward from today to the eve of the last paper, a dose a day in the same order of urgency.
// A chapter given its R2 comes back for R3 after its usual gap. A paper's chapters stop on its eve: a pass that hasn't
// had a turn by then is left over. What you've already revised today comes out of today's dose.
// { days: [{date, items: [{c, round}], exam: subject or null}], left: [{c, round}], last: the day of the final pass, passes }
export function revisionForecast(queue, chapters, t, dose) {
  const end = Object.values(EXAM).sort().pop(), eve = (c) => (EXAM[c.subject] ? addDays(EXAM[c.subject], -1) : end);
  const examOn = {}; Object.keys(EXAM).forEach((k) => { examOn[EXAM[k]] = k; });
  let open = queue.items.filter((x) => eve(x.c) >= t).map((x) => ({ c: x.c, round: x.round, due: x.due, leaky: x.leaky }));
  const left = queue.items.filter((x) => eve(x.c) < t).map((x) => ({ c: x.c, round: x.round })), days = [];
  const doneToday = chapters.filter((c) => (c.rev1 && c.rev1At === t) || (c.rev2 && c.rev2At === t)).length;
  let last = null, passes = 0;
  for (let d = t; d <= end; d = addDays(d, 1)) {
    const due = sortBy(open.filter((x) => x.due <= d).map((x) => Object.assign(x, { late: diff(x.due, d) })), (x) => -rank(x));
    const items = due.slice(0, Math.max(0, dose - (d === t ? doneToday : 0))).map((x) => ({ c: x.c, round: x.round, x }));
    items.forEach(({ x }) => {
      if (x.round === 'R3') { x.out = true; return; }
      const n = nextRevision(Object.assign({}, x.c, { rev1: true, rev1At: d, rev2: false }), x.leaky);
      x.round = 'R3'; x.due = n.due > d ? n.due : addDays(d, 1);
    });
    if (items.length) { last = d; passes += items.length; }
    days.push({ date: d, items: items.map(({ c, round }) => ({ c, round })), exam: examOn[d] || null });
    // tonight is the eve of these papers: whatever is still open for them is left over
    open = open.filter((x) => { if (x.out) return false; if (eve(x.c) <= d) { left.push({ c: x.c, round: x.round }); return false; } return true; });
  }
  return { days, left, last, passes };
}
