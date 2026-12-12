/* Level & Badges: the game layer, in two parts.
   1. Momentum board: the 110-day study heatmap across the plan's phases, study streak, level and badges.
   2. Level and rank with the 9-rank ladder, XP rules (settings.xp) with where your XP came from, 16 badges,
      boss defeats and the quote of the day.
   (This tab used to be the Winter Arc. The 92-day challenge is gone; its saved days stay in your backups.) */
import { html, raw, esc, fmtN, fmtD, sum, clamp01 } from '../util.js';
import { icon } from '../icons.js';
import { card, chip, status, ring, meter, empty } from '../components.js';
import { isOpen } from '../prefs.js';
import { studyHeatmap, heatLegend } from './insights.js';
import { rankRoad } from '../charts.js';

const rankName = (r) => String(r ? r.name : '').replace(/^\S+\s/, '');
const rankEmoji = (r) => String(r ? r.name : '').split(' ')[0];

// ---------- 1. momentum board ----------
function momentum(M) {
  const nx = M.nextRank;
  return html`${card({ title: '110 days at a glance', icon: 'calendar', sub: 'Every plan day, shaded by how much of its hours target you logged · the bar above marks each phase', body: html`${heatLegend()}${studyHeatmap(M, { id: 'lv-heat' })}` })}
    <div class="tiles rank-tiles">
      <div class="tile hero"><span class="lbl">${icon('flame')}Study streak</span><span class="value xl"><span data-count="${M.streak}">${M.streak}</span><small> ${M.streak === 1 ? 'day' : 'days'}</small></span><span class="tile-foot">Best ${M.bestStreak} · no-zero streak ${M.noZero.streak} (≥ ${M.noZero.min} h)</span></div>
      <div class="tile"><span class="lbl">${icon('award')}Level</span><span class="row" style="gap:14px;margin-top:6px">${ring(M.lvProg, { size: 64, stroke: 6, text: String(M.level), label: 'Level ' + M.level + ', ' + Math.round(M.lvProg * 100) + '% to the next' })}<span><b style="font-weight:500;font-size:17px">${rankName(M.rank)}</b><br><span class="small muted">${fmtN(M.xp)} XP · ${fmtN(M.lvNext - M.xp)} to level ${M.level + 1}</span></span></span></div>
      <div class="tile"><span class="lbl">${icon('trophy')}Badges</span><span class="value">${M.badgeCount}<small> / ${M.badges.length}</small></span><span class="tile-foot">${nx ? rankName(nx) + ' at level ' + nx.level : 'Top rank reached'}</span></div></div>`;
}

// ---------- the rank road: the 9 ranks as stations, you part-way to the next one by XP ----------
// A rank is reached at its level, and level L starts at levelK × (L − 1)² XP, so each station sits at that XP.
function rankRoadCard(M) {
  const K = +M.st.levelK > 0 ? +M.st.levelK : 22, xpAt = (L) => K * (L - 1) * (L - 1);
  const ranks = M.ranks, idx = Math.max(0, ranks.findIndex((r) => r === M.rank)), cur = ranks[idx], nx = ranks[idx + 1] || null;
  const from = xpAt(cur.level), to = nx ? xpAt(nx.level) : from, frac = nx ? clamp01((M.xp - from) / Math.max(1, to - from)) : 1, left = nx ? Math.max(0, Math.ceil(to - M.xp)) : 0;
  const stations = ranks.map((r, i) => ({
    name: rankName(r), level: r.level, xp: xpAt(r.level),
    tip: [rankName(r) + ' · level ' + r.level, fmtN(xpAt(r.level)) + ' XP', i < idx ? 'Reached' : i === idx ? 'Your rank now' : fmtN(Math.max(0, Math.ceil(xpAt(r.level) - M.xp))) + ' XP to go']
  }));
  const say = nx ? fmtN(left) + ' XP to ' + rankName(nx) : 'Top rank reached';
  return card({
    cls: 'rr-card', id: 'rank-road', title: 'Rank road', icon: 'flag', sub: 'The 9 ranks from Rookie to CA Inter Legend · solid = the road behind you, dotted = the road ahead',
    actions: html`<span class="chip ink">${say}</span>`,
    body: html`${rankRoad({ stations, idx, frac, youLabel: 'You', you: { tip: ['You · ' + fmtN(M.xp) + ' XP', 'Level ' + M.level + ' · ' + rankName(cur), say + (nx ? ' (level ' + nx.level + ')' : '')] }, ariaLabel: 'Rank road: you are ' + rankName(cur) + ' at level ' + M.level + ' with ' + fmtN(M.xp) + ' XP. ' + say + '.', caption: 'The 9 ranks and the XP each needs' })}
      ${M.xp > 0 ? '' : html`<div class="rr-foot"><span class="muted small">No XP yet. Every study hour, page and chapter moves you down the road.</span><button type="button" class="btn sm" data-act="quicklog">${icon('logbook')}Log today’s hours</button></div>`}`
  });
}

// ---------- 2. level, XP, badges, bosses ----------
function levelCard(M) {
  const ranks = M.ranks, idx = ranks.findIndex((r) => r === M.rank);
  return html`<section class="card hero span-5" aria-label="Level and rank"><span class="lbl">${icon('award')} Level and rank</span>
    <div class="row" style="gap:16px;margin:12px 0"><span class="lv-badge"><small>Level</small><b>${M.level}</b></span><span><b style="font-size:22px;font-weight:500">${rankEmoji(M.rank)} ${rankName(M.rank)}</b><br><span class="small" style="color:var(--on-hero-2)">${fmtN(M.xp)} XP · ${fmtN(M.xp - M.lvStart)} / ${fmtN(M.lvNext - M.lvStart)} to level ${M.level + 1}</span></span></div>
    ${meter(M.lvProg, { label: 'XP to the next level' })}
    <ol class="ladder">${ranks.map((r, i) => html`<li class="${i < idx ? 'past' : i === idx ? 'cur' : ''}"><span class="num">L${r.level}</span><span>${rankName(r)}</span>${i === idx ? chip('You', '') : ''}</li>`)}</ol>
    <p class="small" style="color:var(--on-hero-2);margin-top:10px">Level L needs ${M.st.levelK} × (L − 1)² XP. Comeback power ${Math.round(M.power * 100)}% · ${M.powerLabel}.</p></section>`;
}
function xpCard(M) {
  const src = [['Study days (hours, pages, quests, streak)', sum(M.days, (d) => d.xp)], ['Chapters and revision', sum(M.chapters, (c) => c.xp)], ['Full papers', sum(M.mocks, (m) => m.xp)], ['Runs', sum(M.runs, (r) => r.xp)]];
  const mx = Math.max(1, ...src.map((s) => s[1])), x = M.st.xp;
  const rules = [['Per study hour', x.hour], ['Day done / partial', x.dayDone + ' / ' + x.dayPartial], ['Per page read', x.page], ['Workout done', x.workout], ['Steps target hit', x.steps], ['Push-up target hit', x.pushups], ['Meals on track', x.meals], ['Streak bonus per day (max 10)', x.streakPerDay], ['Chapter done (HIGH bonus)', x.chapterDone + ' (+' + x.highBonus + ')'], ['Each revision tick', x.revision], ['Questions = yes', x.questions], ['Full paper taken (+1 per mark)', x.bossTaken], ['Paper target met', x.bossDefeated], ['Run logged / time trial beaten', x.run + ' / ' + x.ttBeat]];
  return card({
    cls: 'span-7', title: 'Where your XP comes from', icon: 'zap', sub: fmtN(M.xp) + ' XP in total · rules from your plan (edit them in Settings)',
    body: html`<ul class="hbars">${src.map((s, i) => html`<li><span>${s[0]}</span><div class="hbar"><i class="${i === src.findIndex((q) => q[1] === mx) ? 'on' : ''}" style="width:${(s[1] / mx * 100).toFixed(1)}%"></i></div><b class="num">${fmtN(s[1])}</b></li>`)}</ul>
      <details class="grp" data-key="xprules" ${raw(isOpen('xprules') ? 'open' : '')} style="margin-top:8px"><summary><b>XP rules</b><span class="muted small">from your original tracker</span></summary><div class="grp-body"><table class="tbl"><tbody>${rules.map((r) => html`<tr><td>${r[0]}</td><td class="n"><b style="font-weight:500">+${r[1]}</b></td></tr>`)}</tbody></table></div></details>`
  });
}
function badgesCard(M) {
  return card({ title: 'Badges', icon: 'trophy', actions: chip(M.badgeCount + ' / ' + M.badges.length + ' unlocked'), body: html`<ul class="badges">${M.badges.map((b) => html`<li class="${b.on ? 'on' : ''}"><span class="badge-ic" aria-hidden="true">${b.on ? b.icon : icon('lock')}</span><span class="li-main"><b>${b.name}</b><small>${b.desc}</small></span>${b.on ? status('Unlocked', 'good') : ''}</li>`)}</ul>` });
}
function bossCard(M) {
  const won = M.mocks.filter((m) => m.result === 'defeated'), next = M.boss.next;
  return card({
    cls: 'span-6', title: 'Boss defeats', icon: 'skull', sub: 'Full papers that met their checkpoint target', actions: chip(won.length + ' / ' + M.mocks.length),
    body: won.length ? html`<ul class="list">${won.map((m) => html`<li><span class="li-main"><b>${m.bossName}</b><small>Mock #${m.id} · ${m.paper} ${m.subject} · ${fmtD(m.date)}</small></span>${status(Math.round(m.score * 100) + ' / target ' + Math.round(m.target * 100), 'good')}</li>`)}</ul>` : empty(next ? 'No boss defeated yet. Next up: ' + next.bossName + ' on ' + fmtD(next.date) + '.' : 'No full paper met its target.', html`<a class="btn sm" href="#/mocks">Mock Tests</a>`, 'skull')
  });
}
function quoteCard(M) {
  return html`<section class="card soft span-6 quote-card"><span class="lbl">${icon('message')} Quote of the day</span><p class="big-quote">“${M.quote}”</p><p class="small muted">${M.act}</p></section>`;
}

export default {
  head(M) {
    return { title: 'Level & Badges', sub: raw(esc('Level ' + M.level + ' ' + rankName(M.rank) + ' · ' + fmtN(M.xp) + ' XP · ' + M.badgeCount + ' of ' + M.badges.length + ' badges · study streak ' + M.streak)) };
  },
  render(M) {
    return html`${momentum(M)}
      <h2 class="section-h">Levels, XP and badges</h2>
      ${rankRoadCard(M)}
      <div class="grid">${levelCard(M)}${xpCard(M)}</div>${badgesCard(M)}<div class="grid">${bossCard(M)}${quoteCard(M)}</div>`;
  }
};
