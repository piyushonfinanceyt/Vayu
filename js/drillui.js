/* The drill screen shared by the Error Book and flashcards: one card at a time, recall, reveal, then Got it or Missed
   it (Space, 1, 2 on a keyboard). `view(rec)` gives a card's content; drill.js decides when it comes back.
   The card turns over to show the answer (tap it, or Space). Then swipe it: right for Got it, left for Missed it; it
   leans and shows which as you drag, and flies off that side. The buttons and keys do the same. With "reduce motion"
   the card simply changes.
   The cards still to come sit as a deck under the current one, and it gets thinner as you go; when a card is fixed for
   good it flies up into a little pile of its own in the corner instead of off the side. */
import { html, raw, plural, todayStr, reducedMotion } from './util.js';
import { icon } from './icons.js';
import { modal, toast } from './components.js';
import { grade, nextText, GAPS } from './drill.js';
import * as store from './store.js';
import { EASE, EASE_IN, EASE_IO, SPRING, SPRING_POP, DUR } from './motion.js';

const PERSP = 'perspective(1100px) ';
const moving = () => !reducedMotion() && !!Element.prototype.animate;
// the deck under the card: up to 5 layers, thinning in step with what's left (never more layers than cards left)
const DECK = 5, layers = (left, total) => (left <= 0 ? 0 : Math.min(left, Math.max(1, Math.round(DECK * left / Math.max(1, total - 1)))));
const under = (k) => 'translateY(' + k * 5 + 'px) scale(' + (1 - k * 0.03).toFixed(3) + ')';

// o = { coll, title, list, noun: ['mistake'] , flip: 'Show the rule', view(rec) → { tags, heading, prompt, answer } }
export function runDrill(o) {
  if (!o.list.length) { toast('Nothing to drill right now'); return; }
  const t = todayStr(), queue = o.list.slice(0, 20).map((e) => e.id), tally = { got: 0, missed: 0, fixed: 0 };
  let i = 0, shown = false, said = '', busy = false, shift = false, bump = false;
  const doneWord = o.doneWord || 'fixed for good';
  const m = modal({ title: o.title, body: raw('<div class="drill" aria-live="polite"></div>'), foot: raw('<div class="drill-foot"></div>') });
  const box = m.el.querySelector('.drill'), foot = m.el.querySelector('.drill-foot');
  const cardEl = () => box.querySelector('.drill-card');
  const paint = () => {
    if (i >= queue.length) {
      box.innerHTML = String(html`<div class="drill-done">${icon('checkCircle')}<h3>${plural(queue.length, o.noun)} drilled</h3>
        <p>${tally.got} got it · ${tally.missed} missed${tally.missed ? ', back tomorrow' : ''}${tally.fixed ? ' · ' + tally.fixed + ' ' + (o.doneWord || 'fixed for good') : ''}</p>
        <p class="muted small">Missed ones drop to the first box and come back tomorrow. Each Got it lengthens the gap: ${GAPS.join(', ')} days, then it’s ${o.doneWord || 'fixed for good'}.</p></div>`);
      foot.innerHTML = String(html`<button type="button" class="btn primary" data-done autofocus>Done</button>`);
      foot.querySelector('[data-done]').focus();
      return;
    }
    const e = store.get(o.coll, queue[i]);
    if (!e) { i++; paint(); return; }
    const v = o.view(e), b = Math.min(+e.box || 0, GAPS.length - 1), deep = layers(queue.length - i - 1, queue.length);
    const pile = tally.fixed + ' ' + doneWord + ' this round';
    box.innerHTML = String(html`<div class="drill-top"><span>${i + 1} of ${queue.length}</span>${said ? html`<span class="drill-said">${said}</span>` : ''}<span class="drill-r"><span class="drill-pile ${tally.fixed ? 'has' : ''}" role="img" aria-label="${pile}" title="${pile}"><i></i><i></i><i></i><b>${tally.fixed}</b></span><span class="drill-boxes" role="img" aria-label="${'Box ' + (b + 1) + ' of ' + GAPS.length}">${GAPS.map((g, k) => html`<i class="${k <= b && e.box != null ? 'on' : ''}"></i>`)}</span></span></div>
      <div class="drill-deck" style="${'--deep:' + deep}">
        ${Array.from({ length: deep }, (x, k) => html`<span class="drill-under" aria-hidden="true" style="${'--k:' + (k + 1)}"></span>`)}
        <article class="drill-card ${shown ? 'shown' : ''}" data-got="Got it" data-miss="Missed it">
          <div class="row wrap" style="gap:6px">${v.tags}</div>
          <h3>${v.heading}</h3>
          <p class="drill-q">${v.prompt}</p>
          ${shown ? html`<div class="drill-a">${v.answer}</div>` : ''}
        </article>
      </div>
      <p class="drill-hint">${shown ? 'Swipe right if you got it, left if you missed it' : 'Tap the card to turn it over'}</p>`);
    // after a card goes: the deck steps up a place (the layer that was under the card becomes the card), and a card
    // fixed for good lands on the pile, which jumps
    if (shift && moving()) box.querySelectorAll('.drill-under').forEach((u) => { const k = +u.style.getPropertyValue('--k'); u.animate([{ transform: under(k + 1) }, { transform: under(k) }], { duration: DUR.short, easing: EASE }); });
    if (bump && moving()) { const p = box.querySelector('.drill-pile'); if (p) p.animate([{ scale: '1.45' }, { scale: '1' }], { duration: DUR.base, easing: SPRING_POP }); }
    shift = bump = false;
    foot.innerHTML = String(shown
      ? html`<button type="button" class="btn" data-g="0">${icon('x')}Missed it <span class="kbd">1</span></button><button type="button" class="btn primary" data-g="1">${icon('check')}Got it <span class="kbd">2</span></button>`
      : html`<button type="button" class="btn primary" data-flip>${icon('eye')}${o.flip} <span class="kbd">Space</span></button>`);
    (foot.querySelector('[data-g="1"]') || foot.querySelector('[data-flip]')).focus();
  };
  // turn the card over: it swings edge-on, the answer goes in, it swings back
  const flip = () => {
    if (shown || busy || i >= queue.length) return;
    const c = cardEl();
    if (!c || !moving()) { shown = true; paint(); return; }
    busy = true;
    c.animate([{ transform: PERSP + 'rotateY(0deg)' }, { transform: PERSP + 'rotateY(90deg)' }], { duration: DUR.quick, easing: EASE_IN, fill: 'forwards' }).onfinish = () => {
      shown = true; paint(); busy = false;
      const n = cardEl();
      if (n) n.animate([{ transform: PERSP + 'rotateY(-90deg)' }, { transform: PERSP + 'rotateY(0deg)' }], { duration: DUR.short, easing: EASE });
    };
  };
  // Got it flies off to the right, Missed it to the left (fixed for good flies up onto the pile), then the deck steps up
  const answer = (ok, fromX) => {
    if (!shown || busy || i >= queue.length) return;
    const e = store.get(o.coll, queue[i]), p = e ? grade(e, ok, t) : null;
    const next = () => {
      if (e && p) {
        store.patch(o.coll, e.id, p);
        if (ok) tally.got++; else tally.missed++;
        if (p.fixed) tally.fixed++;
        said = (ok ? 'Got it' : 'Missed') + ' · ' + (p.fixed && o.doneWord ? o.doneWord : nextText(p, t));
      }
      i++; shown = false; shift = true; bump = !!(p && p.fixed); paint(); busy = false;
      // the new top card is the layer that was just under the old one: it comes up from there
      const n = cardEl(), d = n ? null : box.querySelector('.drill-done');
      if (n && moving()) n.animate([{ opacity: 0.6, transform: under(1) }, { opacity: 1, transform: 'none' }], { duration: DUR.short, easing: EASE });
      else if (d && moving()) d.animate([{ opacity: 0, transform: 'translateY(18px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: DUR.short, easing: EASE });
    };
    const c = cardEl();
    if (!c || !moving()) { next(); return; }
    busy = true;
    const x0 = fromX || 0, from = 'translateX(' + x0 + 'px) rotate(' + (x0 / 24).toFixed(1) + 'deg)';
    c.dataset.lean = ok ? 'got' : 'miss';
    const pile = p && p.fixed ? box.querySelector('.drill-pile') : null;
    if (pile) {
      // up and into the pile: the card shrinks to the pile's size on its way, with a turn, and fades as it lands
      const a = c.getBoundingClientRect(), z = pile.getBoundingClientRect();
      const k = Math.max(0.04, z.width / a.width), dx = z.left + z.width / 2 - (a.left + a.width / 2), dy = z.top + z.height / 2 - (a.top + a.height / 2);
      c.style.zIndex = '5';
      c.animate([
        { transform: from, opacity: 1 },
        { transform: 'translate(' + (x0 + dx * 0.25) + 'px,' + (dy * 0.25 - 26) + 'px) rotate(-4deg) scale(' + (0.55 + k * 0.45).toFixed(3) + ')', opacity: 1, offset: 0.4 },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(-12deg) scale(' + k.toFixed(3) + ')', opacity: 0.2 }
      ], { duration: DUR.base + 120, easing: EASE_IO, fill: 'forwards' }).onfinish = next;
      return;
    }
    const dir = ok ? 1 : -1, w = Math.max(c.offsetWidth, 240);
    c.animate([{ transform: from, opacity: 1 }, { transform: 'translateX(' + dir * w * 1.15 + 'px) rotate(' + dir * 16 + 'deg)', opacity: 0 }], { duration: DUR.short, easing: EASE_IN, fill: 'forwards' }).onfinish = next;
  };

  // ---------- drag the card (touch, pen or mouse) ----------
  let drag = null;
  box.addEventListener('pointerdown', (ev) => {
    const c = ev.target.closest('.drill-card');
    if (!c || busy || (ev.button != null && ev.button !== 0) || ev.target.closest('a, button, input, textarea, select')) return;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, c, dx: 0, moved: false };
  });
  box.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!drag.moved) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (!shown || Math.abs(dy) > Math.abs(dx)) { drag = null; return; }   // scrolling, or not turned over yet
      drag.moved = true;
      try { drag.c.setPointerCapture(ev.pointerId); } catch (x) { /* already released */ }
    }
    drag.dx = dx;
    drag.c.style.transform = 'translateX(' + dx + 'px) rotate(' + (dx / 24).toFixed(1) + 'deg)';
    drag.c.dataset.lean = dx > 50 ? 'got' : dx < -50 ? 'miss' : '';
  });
  const release = (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.moved) { if (ev.type === 'pointerup' && !shown) flip(); return; }   // a tap turns the card over
    d.c.style.transform = '';
    if (Math.abs(d.dx) > 90) { answer(d.dx > 0, d.dx); return; }
    d.c.dataset.lean = '';
    if (moving()) d.c.animate([{ transform: 'translateX(' + d.dx + 'px) rotate(' + (d.dx / 24).toFixed(1) + 'deg)' }, { transform: 'none' }], { duration: DUR.base, easing: SPRING });
  };
  box.addEventListener('pointerup', release);
  box.addEventListener('pointercancel', release);

  foot.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-flip]')) flip();
    const g = ev.target.closest('[data-g]'); if (g) answer(g.dataset.g === '1');
    if (ev.target.closest('[data-done]')) m.close();
  });
  m.el.addEventListener('keydown', (ev) => {
    if (ev.target.matches('input, textarea, select') || i >= queue.length) return;
    if (ev.key === ' ' && !shown) { ev.preventDefault(); flip(); }
    else if (shown && (ev.key === '1' || ev.key === 'ArrowLeft')) { ev.preventDefault(); answer(false); }
    else if (shown && (ev.key === '2' || ev.key === 'ArrowRight')) { ev.preventDefault(); answer(true); }
  });
  paint();
}
