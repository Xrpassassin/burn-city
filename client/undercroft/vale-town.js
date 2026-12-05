// Fernhollow Crossing quest hub runtime: the townsfolk (realistic folk bodies, like Hale and Wrenna) and their daily routines,
// the talk view (quest topics, branching chat, services), the quest tracker on the HUD and the quest log in the journal.
// Rules and writing live in vale-story.mjs and vale-routines.mjs (Node-tested). Created by vale-mmo.js when Dawnmere 2 is on.
// Kill switches: ?story=0 (this whole module stays off), ?routines=0 (townsfolk stand at their posts all day).
import * as VS from './vale-story.mjs';
import * as VR from './vale-routines.mjs';
import * as MQ from './vale-quests.mjs';
import { Hero } from './hero.js';
import { mergeFolkParts } from './vale-gear.js';

const ROUTINES = (() => { try { return !/[?&]routines=0\b/.test(location.search); } catch (e) { return true; } })();
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CSS = `#qtrack{position:fixed;right:calc(14px + var(--safe-r,0px));top:calc(14px + var(--safe-t,0px));z-index:10;width:250px;pointer-events:auto;font-size:13.5px;color:#f2e6cb;text-shadow:0 1px 2px #000,0 0 6px #000;user-select:none}
#qtrack .qh{font-family:var(--title,serif);font-size:11px;letter-spacing:.14em;color:#d8b26a;text-transform:uppercase;cursor:pointer;text-align:right;margin-bottom:3px}
#qtrack .qr{margin:0 0 7px;padding:4px 8px;border-right:2px solid #d8b26a66;background:linear-gradient(270deg,#0008,#0000);text-align:right}
#qtrack .qr b{display:block;font-family:var(--title,serif);font-size:12.5px;font-weight:600;color:#ffd76a;letter-spacing:.03em}
#qtrack .qr.side b{color:#e9dcc0}#qtrack .qr.ok span{color:#9fe08a}
#qtrack.min .qr{display:none}
body.touch #qtrack{top:calc(76px + var(--safe-t,0px));right:calc(10px + var(--safe-r,0px));width:min(46vw,210px);font-size:11.5px}
body.touch #qtrack .qr b{font-size:11px}
body.talking #qtrack,#hud.hide #qtrack{display:none}
.qlog .ch{font-family:var(--title,serif);font-size:12px;letter-spacing:.12em;color:#7a5a2a;margin:10px 0 2px;text-transform:uppercase}
.qlog .tk{float:right;font-size:12px;padding:2px 8px;margin-left:6px;cursor:pointer;border:1px solid #8a7350;background:#f3e3bc;border-radius:3px;font-family:var(--title,serif)}
.qlog .tk.on{background:#3a2a14;color:#f3dfa2}`;
const LITE_MAX = 6;
const CHAP = { 1: 'Chapter I · The Tarn Road', 2: 'Chapter II · Thorn and Wax', 3: 'Chapter III · The Mother\u2019s Tally', 4: 'Chapter IV · Thornback' };

export function createTown(ctx) {
  const { G, root, UI, R, Deeds, persist, gainXp, endTalk, MM, mmNpcs, mkSprite, MK, ride, mqOpen, mqChoose, sfx, lite } = ctx;
  const V2 = G.vale, S = { folk: [], t: 0, dead: false, trackKey: '' };
  const hour = () => (V2.hour != null ? V2.hour : 12), isNight = () => { const h = hour(); return h >= 20.5 || h < 5.5; };
  // ---- HUD: tracker
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const box = document.createElement('div'); box.id = 'qtrack'; (document.getElementById('hud') || document.body).appendChild(box);
  box.onclick = () => { box.classList.toggle('min'); };
  function drawTracker() {
    const rows = VS.tracker(G.save, G.touch ? 2 : 3), key = JSON.stringify(rows) + box.className;
    if (key === S.trackKey) return; S.trackKey = key;
    box.innerHTML = rows.length ? `<div class="qh">Quests ${box.classList.contains('min') ? '▸' : '▾'}</div>` + rows.map(r => `<div class="qr ${r.kind} ${r.done ? 'ok' : ''}"><b>${r.kind === 'main' ? '◆ ' : ''}${esc(r.n)}</b><span>${esc(r.txt)}</span></div>`).join('') : '';
  }
  // journal "Track" buttons (the journal is rebuilt as innerHTML, so delegate)
  const onDoc = e => { const b = e.target.closest && e.target.closest('[data-vtr]'); if (!b) return; e.stopPropagation(); const id = b.dataset.vtr, on = !(VS.st(G.save).tr || []).includes(id); VS.track(G.save, id, on); persist(); drawTracker(); UI.menu('jrn'); };
  document.addEventListener('click', onDoc, true);

  // ---- townsfolk: Hale / Wrenna / Tobin (built by vale-mmo) join the routine; the new folk are built here
  const homeOf = id => { const at = VR.scheduleAt(id, hour(), { routines: ROUTINES, kitWatch: VS.flag(G.save, 'kitwatch') }); return at; };
  function adopt(L) { const at = homeOf(L.N.id); if (!at) return; const [x, z] = VR.toWorld(at.x, at.z); L.town = true; L.rx = at.x; L.rz = at.z; L.x = x; L.z = z; L.vis = at.visible; L.it.when = () => L.vis; S.folk.push(L); }
  function build() {
    for (const L of mmNpcs()) if (L.N.town === VR.TOWN_ID && VR.PLANS[L.N.id]) adopt(L);
    for (const F of VS.FOLK) {
      try {
        const a = new Hero(G.folk, F.look); mergeFolkParts(a); a.play('Idle'); root.add(a.root);
        const N = { ...F, town: VR.TOWN_ID, yaw: 0 }, it = { kind: 'mm-npc', id: F.id, x: 0, z: 0, r: 2.7, verb: 'Talk', label: 'to ' + F.n + ', ' + F.role };
        const L = { N, a, x: 0, z: 0, yaw: 0, talkT: 0, sp: mkSprite(), it, own: true }; V2.interact.push(it); mmNpcs().push(L); adopt(L);
        a.root.position.set(L.x, V2.heightAt(L.x, L.z), L.z);
      } catch (e) { console.warn('Fernhollow folk', F.id, e); }
    }
  }
  const npcPos = id => { const L = mmNpcs().find(l => l.N.id === id); if (L) return { x: L.x, z: L.z }; const N = MM.NPCS.find(n => n.id === id); return N ? { x: N.x, z: N.z } : null; };
  function stepFolk(dt) {
    const P = G.player, far = lite ? 55 : 95, h = hour(), kw = VS.flag(G.save, 'kitwatch');
    for (const L of S.folk) {
      const at = VR.scheduleAt(L.N.id, h, { routines: ROUTINES, kitWatch: kw }); if (!at) continue;
      const tw = [at.x, at.z], d = Math.hypot(tw[0] - L.rx, tw[1] - L.rz);
      let moving = false;
      if (L.talkT > 0) { if (L.talkT < 1e8) L.talkT -= dt; }
      else if (d > 60) { L.rx = tw[0]; L.rz = tw[1]; L.path = null; }   // off-screen hop (after a long rest or travel)
      else if (d > .35) { const r = VR.step({ x: L.rx, z: L.rz, yaw: L.yaw, path: L.path, tk: L.tk }, tw, dt); if (r.path !== L.path) L.tk = tw[0].toFixed(1) + ',' + tw[1].toFixed(1); L.path = r.path; L.rx = r.x; L.rz = r.z; if (r.moving) { L.yaw = r.yaw; moving = true; L.faceYaw = null; } }
      const [x, z] = VR.toWorld(L.rx, L.rz); L.x = x; L.z = z; L.it.x = x; L.it.z = z;
      L.vis = at.visible || d > .6;   // walk home, then vanish indoors to sleep
      L.pd = Math.hypot(x - P.x, z - P.z); L.moving = moving;
    }
    // low tier draws only the nearest few townsfolk (each is ~9 draws); the rest keep their routine unseen
    const near = S.folk.filter(L => L.vis && L.pd < far).sort((a, b) => a.pd - b.pd).slice(0, lite ? LITE_MAX : 99);
    for (const L of S.folk) {
      const show = near.includes(L); L.a.root.visible = show; if (!show) continue;
      const x = L.x, z = L.z, moving = L.moving;
      L.a.root.position.set(x, V2.heightAt(x, z), z); if (L.talkT <= 0 || L.talkT >= 1e8) { if (!L.talkT || L.talkT <= 0) L.a.root.rotation.y = moving ? L.yaw : (L.faceYaw != null ? L.faceYaw : L.a.root.rotation.y); }
      const clip = moving ? 'Walking_A' : 'Idle'; if (L.a.curName !== clip) { try { L.a.play(clip, { fade: .25 }); } catch (e) { } }
      L.a.update(dt); L.sp.position.set(x, V2.heightAt(x, z) + 2.45, z);
    }
  }

  // ---- talking
  function talk(L) {
    const N = L.N, P = G.player; L.talkT = 1e9; P.yaw = Math.atan2(L.x - P.x, L.z - P.z);
    L.a.root.rotation.y = Math.atan2(P.x - L.x, P.z - L.z); L.faceYaw = L.a.root.rotation.y;
    G.dialog = { fid: N.id, L, f: null }; document.exitPointerLock && document.exitPointerLock();
    const role = N.role, name = N.n, ctxT = () => ({ night: isNight(), hour: hour() });
    const view = (line, items) => UI.dialog({ name, role, line, items, onPick });
    const topicsList = () => {
      const items = [];
      for (const t of VS.topics(G.save, N.id)) items.push({ id: 'sq:' + t.id + (t.alt ? ':' + t.alt : ''), label: t.label, kind: 'q' });
      for (const t of MQ.topics(G.save, N.id)) items.push({ id: 'mq:' + t.id, label: t.label, kind: 'q' });
      for (const o of VS.chat(G.save, N.id, 'root', ctxT()).opts) items.push({ id: o.id, label: o.label, kind: 't' });
      if (N.service === 'ride') items.push({ id: 'ride', label: 'Hire a horse', kind: 't' });
      if (N.vendor && ctx.trade) items.push({ id: 'trade', label: N.vendor === 'smith' ? 'Show me your wares.' : 'Let\u2019s trade.', kind: 't' });
      items.push({ id: 'bye', label: 'Goodbye', kind: 'bye' }); return items;
    };
    const home = text => view(text || VS.greet(G.save, N.id, ctxT()) || 'Well met.', topicsList());
    const reward = (r, title) => {
      if (r.started) { UI.banner(title, 'Quest accepted · added to your quest log'); sfx('quest'); }
      for (const m of r.msgs) UI.msg(m, 'b');
      if (r.done) { UI.banner(title, r.end ? 'The Thorn Writ · the story is complete' : 'Quest complete'); sfx('quest'); Deeds.tally(G.save, 'contract'); }
      if (r.gold > 0) UI.msg(`+${r.gold} gold`, 'g'); if (r.gold < 0) UI.msg(`${r.gold} gold`, '');
      for (const [it, q] of r.items) UI.msg(`Received ${R.ITEMS[it].n}${q > 1 ? ' ×' + q : ''}.`, 'g');
      for (const [k, d] of r.rel) UI.msg(`${VS.NAMES[k]} ${d > 0 ? 'thinks better of you' : 'thinks less of you'}.`, d > 0 ? 'g' : '');
      if (r.xp) gainXp(r.xp);
    };
    function onPick(id) {
      sfx('click');
      if (id === 'bye') return endTalk();
      if (id === 'ride') { endTalk(); return ride(N); }
      if (id === 'trade') { endTalk(); return ctx.trade(N); }
      if (id.startsWith('sq:')) { const [, qid, alt] = id.split(':'), o = VS.open(G.save, N.id, qid, alt); return view(o.line, o.choices.map(c => ({ id: 'sc:' + qid + ':' + c.id, label: c.label, kind: 'c', dis: c.dis, why: c.why }))); }
      if (id.startsWith('sc:')) { const p = id.split(':'), qid = p[1], cid = p.slice(2).join(':'), r = VS.pick(G.save, N.id, qid, cid); reward(r, VS.QUESTS[qid].n); persist(); drawTracker(); return home(r.line); }
      if (id.startsWith('mq:')) { const qid = id.slice(3), o = mqOpen(N.id, qid); return view(o.line, o.choices.map(c => ({ id: 'mc:' + qid + ':' + c.id, label: c.label, kind: 'c' }))); }
      if (id.startsWith('mc:')) { const [, qid, cid] = id.split(':'), line = mqChoose(N.id, qid, cid); if (cid === 'accept') VS.track(G.save, qid, true); persist(); drawTracker(); return home(line); }
      if (id.startsWith('o:')) { const c = VS.chatPick(G.save, N.id, id, ctxT()); if (c.rel) { UI.msg(`${N.n} ${c.rel > 0 ? 'warms to you' : 'cools toward you'}.`, c.rel > 0 ? 'g' : ''); persist(); }
        if (c.node === 'root') return home(c.line); const v = VS.chat(G.save, N.id, c.node, ctxT()); return view(c.line || v.line, v.opts.map(o => ({ id: o.id, label: o.label, kind: 't' })).concat([{ id: 'home', label: 'Something else\u2026', kind: 't' }])); }
      if (id === 'home') return home();
    }
    home();
  }
  function marker(id) { return VS.mergeMarker(VS.marker(G.save, id), MQ.marker(G.save, id)); }

  // ---- journal: the quest log (main chain by chapter, then side quests) with Track toggles
  function journal() {
    const L = VS.log(G.save); if (!L.length) return '';
    let html = '<div class="qlog"><h4>The Thorn Writ</h4>', chap = 0;
    const row = q => `<div class="q ${q.s === 'done' ? 'done' : ''}">${q.s !== 'done' && q.s !== 'none' ? `<span class="tk ${q.tracked ? 'on' : ''}" data-vtr="${q.id}">${q.tracked ? 'Tracked' : 'Track'}</span>` : ''}<h3>${q.s === 'done' ? '✓' : q.kind === 'main' ? '◆' : '◇'} ${esc(q.n)} <span style="font-size:13px;font-weight:400">· ${esc(q.giver)}</span></h3><div class="s">${esc(q.step)}</div><div style="font-size:14px">${esc(q.d)}</div></div>`;
    for (const q of L.filter(x => x.kind === 'main')) { if (q.chap !== chap) { chap = q.chap; html += `<div class="ch">${CHAP[chap] || ''}</div>`; } html += row(q); }
    const side = L.filter(x => x.kind === 'side'); if (side.length) html += '<h4>Fernhollow side quests</h4>' + side.map(row).join('');
    return html + '</div>';
  }
  const marks = () => VS.markers(G.save, npcPos);

  // ---- events
  function onKill(e) { for (const m of VS.onKill(G.save, e.k)) { UI.msg(m, 'b'); if (/return to/.test(m)) sfx('quest'); } }
  function update(dt) {
    if (S.dead) return; stepFolk(dt); S.t -= dt; if (S.t > 0) return; S.t = .5;
    const P = G.player; let changed = false;
    for (const v of VS.onMove(G.save, P.x, P.z)) { changed = true; UI.banner(VS.QUESTS[v.q].n, 'Objective complete'); UI.msg(v.find, 'b'); if (v.item) UI.msg(`Took ${R.ITEMS[v.item].n}.`, 'g'); for (const m of v.msgs) UI.msg(m, 'b'); sfx('quest'); }
    for (const m of VS.onItems(G.save)) { changed = true; UI.msg(m, 'b'); }
    if (changed) persist();
    for (const L of S.folk) { const m = marker(L.N.id); L.sp.visible = !!m && L.a.root.visible && L.pd < 80; if (m) L.sp.material = MK[m]; }
    drawTracker();
  }
  function dispose() { S.dead = true; document.removeEventListener('click', onDoc, true); box.remove(); style.remove(); for (const L of S.folk) if (L.own) { root.remove(L.a.root); L.a.dispose && L.a.dispose(); } S.folk = []; }
  drawTracker();
  const logged = () => VS.log(G.save).map(q => q.id);   // quest ids the story log already lists (the contract journal skips them)
  return { build, talk, marker, journal, logged, marks, onKill, update, dispose, state: S, owns: L => !!L.town, npcPos };
}
