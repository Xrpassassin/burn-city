// node client/space/saga-core.test.mjs — KOTOR saga v1: dialogue graph reachability (no dead ends), alignment, companion approval, objectives
import assert from 'node:assert/strict';
import * as S from './saga-core.mjs';
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };

ok('graph: every choice target exists, 1-4 choices per node, every node reachable, an exit reachable from every node', () => {
  const ids = Object.keys(S.NODES), reach = new Set(), q = [...S.START_NODES];
  for (const id of S.START_NODES) assert.ok(S.NODES[id], 'start ' + id);
  while (q.length) { const id = q.pop(); if (reach.has(id)) continue; reach.add(id); for (const c of S.NODES[id].choices) if (c.to) q.push(c.to); }
  for (const id of ids) {
    const node = S.NODES[id];
    assert.ok(node.choices.length >= 1 && node.choices.length <= 4, id + ' has 1-4 choices');
    assert.ok(S.CAST[node.who], id + ' speaker');
    for (const c of node.choices) { if (c.to) assert.ok(S.NODES[c.to], `${id} -> ${c.to}`); if (c.obj) assert.ok(S.OBJECTIVES[c.obj], c.obj); if (c.side) assert.ok(S.OBJECTIVES[c.side], c.side); }
    assert.ok(reach.has(id), id + ' reachable');
    // no dead end: an exit (to:null) is reachable using only choices with no requirement
    const seen = new Set(), st = [id]; let exit = false;
    while (st.length && !exit) { const k = st.pop(); if (seen.has(k)) continue; seen.add(k); for (const c of S.NODES[k].choices) { if (c.req) continue; if (!c.to) exit = true; else st.push(c.to); } }
    assert.ok(exit, id + ' can always leave without credits/alignment');
  }
  assert.ok(ids.length >= 20);
});

function play(path, credits = 5000, faction = null) {
  let s = S.newSaga(); const log = [];
  const talk = npc => { const id = S.talkNode(s, npc); assert.ok(id, 'talk ' + npc + ' at ' + s.obj); s = { ...s, node: id }; };
  const ev = e => { const r = S.worldEvent(s, e, { cargo: { ore: 10 } }); s = r.saga; return r; };
  const pick = i => { const p = S.present(s.node, s, credits, faction); assert.ok(p.choices.some(c => c.i === i && !c.lock), `choice ${i} open at ${s.node}`); const r = S.choose(s, s.node, i, credits); assert.ok(r.ok, r.reason); credits += r.credits; s = r.saga; log.push(r); return r; };
  for (const step of path) typeof step === 'number' ? pick(step) : step.talk ? talk(step.talk) : ev(step);
  return { s, log, credits };
}
const reachWreck = { kind: 'reach', system: 'crimson', x: S.WRECK.x, y: S.WRECK.y, z: S.WRECK.z };
ok('full light run: 5 missions, recruit Dax, loyalty quest, rescue', () => {
  let { s } = play([{ talk: 'sela' }, 0, 0, { talk: 'dax' }, 2, 0]);
  assert.equal(s.obj, 'm2'); assert.ok(s.comp.recruited); assert.equal(s.comp.approval, 15); assert.ok(s.align > 0);
  let r = S.worldEvent(s, { kind: 'dock', station: 'ashfall-rig' }); s = r.saga; assert.equal(r.node, 'm2_vey');
  r = S.choose(s, 'm2_vey', 1); s = r.saga; assert.equal(s.obj, 'm2_ore'); assert.equal(r.dax, S.NODES.m2_vey.choices[1].dax);
  r = S.worldEvent(s, { kind: 'dock', station: 'ashfall-rig' }, { cargo: { ore: 2 } }); assert.ok(!r.node, 'needs 6 ore');
  r = S.worldEvent(s, { kind: 'dock', station: 'ashfall-rig' }, { cargo: { ore: 6 } }); s = r.saga; assert.deepEqual(r.take, { ore: 6 });
  s = S.choose(s, 'm2_vey_ore', 0).saga; r = S.choose(s, 'm2_logs', 0); s = r.saga; assert.equal(s.obj, 'm3'); assert.equal(s.side, 'l_offer'); assert.ok(r.events.includes('side_offered'));
  // side quest
  s = { ...s, node: S.talkNode(s, 'dax') }; assert.equal(s.node, 'l_dax'); s = S.choose(s, 'l_dax', 0).saga; assert.equal(s.side, 'l_go');
  // main: reach wreck -> spawn -> kills -> conversation
  r = S.worldEvent(s, reachWreck); assert.equal(r.spawn.n, 3); s = r.saga;
  s = S.sagaKill(S.sagaKill(S.sagaKill(s)));
  r = S.worldEvent(s, reachWreck); assert.equal(r.node, 'm3_wreck'); s = r.saga;
  s = S.choose(s, 'm3_wreck', 0).saga; s = S.choose(s, 'm3_pod', 0).saga; assert.equal(s.obj, 'm4');
  r = S.worldEvent(s, { kind: 'reach', system: 'crimson', x: S.HOLLOW.x, y: S.HOLLOW.y, z: S.HOLLOW.z }); s = S.sagaKill(S.sagaKill(r.saga));
  r = S.worldEvent(s, { kind: 'reach', system: 'crimson', x: S.HOLLOW.x, y: S.HOLLOW.y, z: S.HOLLOW.z }); assert.equal(r.node, 'l_rec'); s = r.saga;
  s = S.choose(s, 'l_rec', 0).saga; r = S.choose(s, 'l_done', 0); s = r.saga; assert.equal(s.side, 'l_done'); assert.ok(r.events.includes('loyal'));
  r = S.worldEvent(s, { kind: 'dock', station: 'redline' }); s = r.saga; assert.equal(s.node, 'm4_krell');
  const p = S.present('m4_krell', s, 0); assert.equal(p.choices.find(c => c.i === 0).lock, null, 'light option unlocked'); assert.ok(p.text.includes('hero'));
  s = S.choose(s, 'm4_krell', 0).saga; s = S.choose(s, 'm4_free', 0).saga; assert.equal(s.obj, 'm5');
  s = { ...s, node: S.talkNode(s, 'sela') }; assert.ok(S.nodeText('m5_sela', s).includes('clean'));
  s = S.choose(s, 'm5_sela', 0).saga; r = S.choose(s, 'm5_end', 0); assert.equal(r.credits, 500); assert.equal(r.saga.obj, 'done');
  assert.ok(r.saga.align >= 30); assert.equal(S.alignLabel(r.saga.align), r.saga.align >= 60 ? 'Paragon' : 'Light');
});
ok('dark run: betrayal changes lines, rep, pay and Dax leaves on low approval', () => {
  let { s } = play([{ talk: 'sela' }, 2, 1, 0, { talk: 'dax' }, 1]);
  s = S.worldEvent(s, { kind: 'dock', station: 'ashfall-rig' }).saga; s = S.choose(s, 'm2_vey', 2).saga; s = S.choose(s, 'm2_logs', 1).saga;
  s = { ...s, node: null }; s = S.sagaKill(S.sagaKill(S.sagaKill(S.worldEvent(s, reachWreck).saga)));
  s = S.worldEvent(s, reachWreck).saga; let r = S.choose(s, 'm3_wreck', 1); assert.equal(r.credits, 250); s = r.saga;
  s = S.choose(s, 'm3_vault', 0).saga; s = S.worldEvent(s, { kind: 'dock', station: 'redline' }).saga;
  assert.ok(S.present('m4_krell', s, 0).choices.find(c => c.i === 0).lock, 'light option locked when dark');
  r = S.choose(s, 'm4_krell', 3); s = r.saga; r = S.choose(s, 'm4_betray', 0); s = r.saga;
  assert.deepEqual(r.rep, { league: -15, corsairs: 20 }); assert.ok(s.flags.betrayed); assert.ok(r.events.includes('companion_left')); assert.ok(!s.comp.recruited);
  s = { ...s, node: S.talkNode(s, 'sela') }; assert.ok(S.nodeText('m5_sela', s).includes('compromised'));
  assert.ok(S.present('m5_sela', s).choices.some(c => c.i === 2), 'confession option shown');
  s = S.choose(s, 'm5_sela', 0).saga; r = S.choose(s, 'm5_end', 0); assert.equal(r.credits, 0, 'no bonus after betrayal'); assert.ok(r.saga.align <= -20);
});
ok('solo path: Dax can still be recruited later; locked choices refuse', () => {
  let { s } = play([{ talk: 'sela' }, 0, 0, { talk: 'dax' }, 3]);
  assert.ok(!s.comp.recruited); assert.equal(S.talkNode(s, 'dax'), 'd_again');
  s = { ...s, node: 'd_again' }; s = S.choose(s, 'd_again', 0).saga; assert.ok(s.comp.recruited); assert.equal(S.talkNode(s, 'dax'), 'd_idle');
  s = { ...S.worldEvent(s, { kind: 'dock', station: 'ashfall-rig' }).saga };
  assert.equal(S.choose(s, 'm2_vey', 0, 10).reason, 'locked'); assert.equal(S.choose(s, 'm2_vey', 3, 999).reason, 'locked');
  assert.equal(S.choose(s, 'm1_sela', 0).reason, 'not_here');
});
ok('alignment clamps and faction flavour', () => {
  let s = S.newSaga(); for (let i = 0; i < 30; i++) s = { ...S.choose({ ...s, node: 'm1_sela' }, 'm1_sela', 0).saga, node: null };
  assert.equal(s.align, 100);
  assert.equal(S.alignLabel(100, 'league'), 'Paragon of the League'); assert.equal(S.alignLabel(-80, 'corsairs'), 'Corsair Reaver'); assert.equal(S.alignLabel(0, 'covenant'), 'Ember Trader');
  const p = S.present('d_idle', { ...s, comp: { recruited: true } }, 0, 'corsairs'); assert.ok(p.text.includes('Corsair'));
  for (const perk of S.ALIGN_PERKS) assert.ok(S.perkOn(perk, perk.at));
});
ok('cleanSaga migrates junk and clamps', () => {
  const s = S.cleanSaga({ node: 'nope', obj: 'l_go', side: 'm2', align: 999, flags: { 'Bad Key': 1, betrayed: 1 }, comp: { approval: -500, recruited: 1 } });
  assert.equal(s.node, null); assert.equal(s.obj, 'm1'); assert.equal(s.side, null); assert.equal(s.align, 100); assert.deepEqual(s.flags, { betrayed: true }); assert.equal(s.comp.approval, -100);
  assert.deepEqual(S.cleanSaga(null), S.newSaga());
  assert.equal(S.objectives(S.newSaga())[0].npc, 'sela');
});
console.log(`saga-core: ${n} groups passed`);
