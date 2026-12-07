// Talents v1 panel (Menu > Talents) and the smith's retraining offer. Rules live in talents.mjs; this file only draws them.
// Phone-first: one tree at a time behind three 44 px tree tabs (all three side by side from 760 px wide); every node is a
// full-width button >= 52 px tall, so nothing overlaps on an iPhone SE (320x568) and every touch target is >= 44 px.
import * as TAL from './talents.mjs';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CSS = `
#talP{font-size:15px}#talP .tal-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:2px 0 8px}
#talP .tal-pts{font-weight:700;font-size:17px}#talP .tal-pts b{color:#7a4a08;font-size:20px}
#talP .tal-tabs{display:flex;gap:6px;margin:0 0 8px}#talP .tal-tabs button{flex:1 1 0;min-width:0;min-height:44px;padding:4px 6px;font:inherit;font-weight:700;border-radius:8px;border:1px solid #8a6a3a;background:#e9dbb8;color:#3a2410;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#talP .tal-tabs button.on{background:#5a3a18;color:#ffe9b8}
#talP .tal-trees{display:block}#talP .tal-tree{display:none}#talP .tal-tree.on{display:block}
#talP .tal-tree h3{margin:4px 0 2px;font-size:17px}#talP .tal-tree .tal-d{font-size:13px;margin:0 0 6px;font-style:italic}
#talP .tal-tier{margin:6px 0 2px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#6a4a22}
#talP .tal-tier.shut{color:#8a7a62}
#talP .tal-n{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;min-height:52px;margin:0 0 6px;padding:6px 10px;text-align:left;font:inherit;border-radius:8px;border:1px solid #9a7a4a;background:#f4ead2;color:#2a1a0a;cursor:pointer}
#talP .tal-n .tn{flex:1 1 auto;min-width:0}#talP .tal-n .tn b{display:block;font-size:15px}#talP .tal-n .tn small{display:block;font-size:12.5px;line-height:1.25}
#talP .tal-n .tr{flex:0 0 auto;font-weight:700;font-size:15px;padding:2px 8px;border-radius:12px;background:#e2d2ac}
#talP .tal-n.can{border-color:#c48a1a;box-shadow:0 0 0 1px #c48a1a inset}#talP .tal-n.can .tr{background:#c48a1a;color:#fff6e0}
#talP .tal-n.full{background:#e8f0d8;border-color:#6a8a3a}#talP .tal-n.full .tr{background:#6a8a3a;color:#fff}
#talP .tal-n.shut{opacity:.55;cursor:default}#talP .tal-n.ab .tn b::after{content:' · ability';font-weight:400;font-size:12px;color:#7a4a08}
#talP .tal-note{font-size:13px;margin:8px 0 0}
@media (min-width:760px){#talP .tal-tabs{display:none}#talP .tal-trees{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}#talP .tal-tree{display:block}}
`;
let sel = 'blade';
// render the panel into the menu body; rerender() redraws the tab after a purchase
export function talentPanel(G, body, rerender, msg = () => { }) {
  if (!document.getElementById('talCss')) { const s = document.createElement('style'); s.id = 'talCss'; s.textContent = CSS; document.head.appendChild(s); }
  const H = G.save.hero, V = TAL.view(H), free = TAL.free(H);
  body.innerHTML = `<div id="talP"><div class="tal-head"><span class="tal-pts">Talent points: <b>${free}</b></span><span style="font-size:13px">${TAL.spent(H)} spent · one point per level gained</span></div>
    <div class="tal-tabs">${V.map(t => `<button data-tt="${t.id}" class="${t.id === sel ? 'on' : ''}">${esc(t.n)} ${t.spent}</button>`).join('')}</div>
    <div class="tal-trees">${V.map(t => `<div class="tal-tree ${t.id === sel ? 'on' : ''}" data-tree="${t.id}"><h3>${t.ic} ${esc(t.n)} <span style="font-size:13px;font-weight:400">· ${t.spent} points</span></h3><p class="tal-d">${esc(t.d)}</p>${t.tiers.map(T => `<div class="tal-tier ${T.open ? '' : 'shut'}">${T.tier === 1 ? 'Open' : T.open ? 'Unlocked' : `Needs ${T.need} points in ${esc(t.n)}`}</div>${T.nodes.map(n => {
      const full = n.r >= n.max, cls = full ? 'full' : n.can ? 'can' : (!T.open ? 'shut' : '');
      return `<button class="tal-n ${cls} ${n.ab ? 'ab' : ''}" data-tn="${n.id}" ${n.can ? '' : 'aria-disabled="true"'} title="${esc(n.can ? 'Learn: ' + n.next : TAL.REASON[n.why] || '')}"><span class="tn"><b>${esc(n.n)}</b><small>${esc(full ? n.now : n.next)}${n.r && !full ? ` <i>(now: ${esc(n.now)})</i>` : ''}</small></span><span class="tr">${n.r}/${n.max}</span></button>`; }).join('')}`).join('')}</div>`).join('')}</div>
    <p class="tal-note"><i>Points come from levels. Brannoc, the smith at Fernhollow Crossing, retrains talents for gold (${TAL.respecCost(H)} gold now).</i></p></div>`;
  body.querySelectorAll('[data-tt]').forEach(b => b.onclick = () => { sel = b.dataset.tt; rerender(); });
  body.querySelectorAll('[data-tn]').forEach(b => b.onclick = () => {
    const id = b.dataset.tn, why = TAL.blocked(H, id);
    if (why) { msg(TAL.REASON[why]); return; }
    TAL.buy(H, id); if (G.onTalents) G.onTalents(); if (G.sfx) G.sfx('skill');
    msg(`${TAL.NODES[id].n} ${TAL.rank(H, id) > 1 ? 'improved' : 'learned'}.`, 'g'); rerender(); });
}
// the smith's retraining offer (vale-town.js talk view): { label, line, can }
export function retrainOffer(H) {
  const c = TAL.respecCost(H), n = TAL.spent(H);
  if (!n) return { can: false, line: 'Retrain what? You haven\u2019t learned a thing yet. Come back when you have habits worth breaking.' };
  if ((H.gold || 0) < c) return { can: false, line: `Unlearning habits takes drills, and drills take time. ${c} gold. You have ${H.gold || 0}.` };
  return { can: true, cost: c, line: `${c} gold and an afternoon at the post, and you\u2019ll swing like a new recruit. All ${n} of your talent points back to spend as you like.` };
}
