// Undercroft RPG UI: HUD (compass, vitals, target, prompts, numbers), creation, level-up, menus, lockpicking, loot, death.
import * as R from './rpg-core.mjs';
import * as MAP from './ruin-map.mjs';
import { FOLK, SEXES } from './hero.js';
import { paperdoll, affixLines, compareTip } from './loot-ui.js';
import { startIcons } from './icons.js';
import * as TAL from './talents.mjs';
import { talentPanel } from './talents-ui.js';
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let G = null; const nums = [];
export function init(g) { G = g; buildCompass(); startIcons(); }   // icons.js: emoji -> inline SVG (?icons=0 = off)
export function loading(f, txt) { $('loadBar').style.width = Math.round(Math.max(.03, f) * 100) + '%'; if (txt) $('loadTip').textContent = txt; }
export function ready() { $('load').classList.add('done'); $('hud').classList.remove('hide'); setTimeout(() => $('load').remove(), 1200); }
// ---------- compass
const CMP = []; function buildCompass() { const c = $('cmpIn'); c.innerHTML = ''; const pts = [['N', 0], ['NE', 45, 1], ['E', 90], ['SE', 135, 1], ['S', 180], ['SW', 225, 1], ['W', 270], ['NW', 315, 1]]; for (const [t, d, min] of pts) { const e = document.createElement('div'); e.className = 'tick' + (min ? ' min' : ''); e.textContent = t; c.appendChild(e); CMP.push([e, d]); } for (let d = 0; d < 360; d += 15) if (d % 45) { const e = document.createElement('div'); e.className = 'tick min'; e.textContent = '·'; c.appendChild(e); CMP.push([e, d]); } }
const mkPool = []; function mk(cls) { let e = mkPool.find(x => !x.used && x.cls === cls); if (!e) { const el = document.createElement('div'); el.className = cls; $('cmpIn').appendChild(el); e = { el, cls }; mkPool.push(e); } e.used = true; return e.el; }
// heading: radians, 0 = facing north (−z). markers: [{bearing (radians), cls}]
export function compass(heading, markers) {
  const W = $('compass').clientWidth, span = Math.PI * .9, toX = b => { let d = b - heading; d = Math.atan2(Math.sin(d), Math.cos(d)); return Math.abs(d) > span / 2 ? null : W / 2 + d / span * W; };
  for (const [e, deg] of CMP) { const x = toX(deg * Math.PI / 180); e.style.display = x == null ? 'none' : ''; if (x != null) e.style.left = x + 'px'; }
  for (const m of mkPool) m.used = false; for (const m of markers) { const x = toX(m.b); if (x == null) continue; const el = mk(m.cls); el.style.left = x + 'px'; el.style.display = ''; } for (const m of mkPool) if (!m.used) m.el.style.display = 'none';
}
export function region(t) { const e = $('region'); if (e.textContent !== t) e.textContent = t || ''; }
// ---------- vitals
let lastHp = 1;
export function vitals(v) { const f = (a, b) => Math.max(0, Math.min(100, a / b * 100)) + '%'; $('hpB').style.width = f(v.hp, v.hpM); $('mpB').style.width = f(v.mp, v.mpM); $('stB').style.width = f(v.st, v.stM); $('xpB').style.width = f(v.xp, v.xpM); const hf = v.hp / v.hpM; if (hf < lastHp) $('hpL').style.width = (lastHp * 100) + '%'; $('hpL').style.width = f(v.hp, v.hpM); lastHp = hf; $('vName').textContent = v.name; $('vLvl').textContent = 'Lv ' + v.lvl; }
export function target(t) { const e = $('target'); if (!t) { e.style.opacity = 0; return; } e.style.opacity = 1; e.classList.toggle('boss', !!t.boss); $('tName').textContent = t.name; $('tBar').style.width = Math.max(0, t.f * 100) + '%'; }
export function cooldowns(f, h, pots, mpPots = 0, spellCd = 0) { for (const [id, v] of [['cdFire', f], ['cdHeal', h], ['cdFire2', f], ['cdHeal2', h], ['cdSpell', spellCd]]) { const e = $(id); if (e) e.style.setProperty('--p', Math.round(v * 100) + '%'); } const pn = $('potN'); if (pn) pn.textContent = 'H Potion ×' + pots; const pb = $('potBadge'); if (pb) pb.textContent = '×' + pots; const mb = $('mpBadge'); if (mb) mb.textContent = '×' + mpPots; }
export function msg(t, cls = '') { const d = document.createElement('div'); d.textContent = t; if (cls) d.className = cls; $('msgs').appendChild(d); setTimeout(() => d.remove(), 5600); while ($('msgs').children.length > 6) $('msgs').firstChild.remove(); }
export function banner(a, b = '') { const e = $('banner'); $('banA').textContent = a; $('banB').textContent = b; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
export function prompt(p) { const e = $('prompt'); if (!p) { e.classList.add('hide'); return; } e.classList.remove('hide'); $('pK').textContent = G.touch ? '☝' : 'E'; $('pV').textContent = p.verb; $('pT').textContent = p.label; }
export function hitMarker(crit) { const e = $('hm'); e.classList.remove('on', 'crit'); void e.offsetWidth; e.classList.add('on'); if (crit) e.classList.add('crit'); }
export function tutorial(t) { const e = $('tut'); if (!t) { e.classList.add('hide'); return; } e.innerHTML = t; e.classList.remove('hide'); }
// floating numbers (world positions projected each frame by the game)
export function num(pos, text, cls = '') { const el = document.createElement('div'); el.className = 'dn ' + cls; el.textContent = text; document.body.appendChild(el); nums.push({ el, x: pos.x, y: pos.y, z: pos.z, t: 0, dx: (Math.random() - .5) * .6 }); }
export function updateNums(dt, project) { for (let i = nums.length - 1; i >= 0; i--) { const n = nums[i]; n.t += dt; const s = project(n.x + n.dx * n.t, n.y + n.t * 1.1, n.z); if (!s || n.t > 1.1) { if (n.t > 1.1) { n.el.remove(); nums.splice(i, 1); continue; } n.el.style.display = 'none'; continue; } n.el.style.display = ''; n.el.style.left = s.x + 'px'; n.el.style.top = s.y + 'px'; n.el.style.opacity = Math.min(1, 2.2 - n.t * 2); n.el.style.transform = `translate(-50%,-50%) scale(${n.t < .12 ? 1.5 - n.t * 4 : 1})`; } }
// ---------- overlays
function overlay(id, html, cls = '') { close(id); const d = document.createElement('div'); d.className = 'ov ' + cls; d.id = id; d.innerHTML = html; $('ovs').appendChild(d); G.modal = id; return d; }
export function close(id) { const e = id ? $(id) : null; if (e) e.remove(); if (!$('ovs').children.length) G.modal = null; else G.modal = $('ovs').lastElementChild.id; }
export const anyOpen = () => !!$('ovs').children.length;

// ---------- character creation
export function creation(onPreview, onDone) {
  const sel = { name: '', race: 'human', cls: 'sentinel', sign: 'bulwark', custom: { major: ['blade', 'block', 'armor'], model: 'knight' }, look: { sex: 'm', skin: 0, hair: 0, hairCol: 0 } }; let step = 0;
  const steps = ['Name', 'Race', 'Class', 'Starsign', 'Begin'];
  const d = overlay('create', `<div class="panel"><div class="pv"></div><div class="card parch" id="cCard"></div></div>`); d.style.background = 'linear-gradient(90deg,transparent 30%,#000a)';
  const bon = sk => Object.entries(sk).map(([k, v]) => `${R.SKILLS[k].n} +${v}`).join(', ');
  const statLine = m => ['hp', 'mp', 'atk', 'def'].map(k => m[k] !== 1 ? `${{ hp: 'Health', mp: 'Magicka', atk: 'Attack', def: 'Armor' }[k]} ${m[k] > 1 ? '+' : ''}${Math.round((m[k] - 1) * 100)}%` : '').filter(Boolean).join(' · ') + (m.spd !== 1 ? ` · Speed ${m.spd > 1 ? '+' : ''}${Math.round((m.spd - 1) * 100)}%` : '') + (m.crit ? ` · Crit +${m.crit}%` : '');
  function render() {
    const c = $('cCard'); let body = '';
    if (step === 0) body = `<h2>Who goes there?</h2><p class="desc"><i>The Warden's ledger asks for a name before the stair. Give one, true or otherwise.</i></p><input id="cName" maxlength="18" placeholder="Wanderer" value="${esc(sel.name)}" autocomplete="off">`;
    if (step === 1) body = `<h2>Choose your folk</h2><div class="opts races">${R.RACE_IDS.map(id => `<button class="opt ${sel.race === id ? 'on' : ''}" data-r="${id}"><b>${R.RACES[id].n}</b><span class="rd">${esc(R.RACES[id].d)}</span></button>`).join('')}</div><div class="look"><div class="lk">${Object.entries(SEXES).map(([k, n]) => `<button class="opt sm ${sel.look.sex === k ? 'on' : ''}" data-sex="${k}">${n}</button>`).join('')}</div><div class="lk">${[['skin', 'Skin', 'skins'], ['hair', 'Hair', null], ['hairCol', 'Colour', 'hairCol']].map(([k, n, arr]) => { const fk = FOLK[sel.race], len = arr ? fk[arr].length : (fk.hair[sel.look.sex] || ['none']).length; return len > 1 ? `<span class="cyc"><button class="opt sm" data-lk="${k}" data-d="-1">‹</button><b>${n} ${(sel.look[k] % len) + 1}/${len}</b><button class="opt sm" data-lk="${k}" data-d="1">›</button></span>` : ''; }).join('')}</div></div><p class="desc"><b class="rd2">${esc(R.RACES[sel.race].d)}</b> <i>${esc(R.RACES[sel.race].lore)}</i><br><span class="bon">${bon(R.RACES[sel.race].sk)}${statLine(R.RACES[sel.race].m) ? ' · ' + statLine(R.RACES[sel.race].m) : ''}</span></p>`;
    if (step === 2) { const C = sel.cls === 'custom' ? R.customClass(sel.custom.major, sel.custom.model) : R.CLASSES[sel.cls];
      body = `<h2>Choose your calling</h2><div class="opts cls">${R.CLASS_IDS.map(id => `<button class="opt ${sel.cls === id ? 'on' : ''}" data-c="${id}"><b>${R.CLASSES[id].n}</b><span class="bon">${R.CLASSES[id].arche}</span></button>`).join('')}<button class="opt ${sel.cls === 'custom' ? 'on' : ''}" data-c="custom"><b>Custom</b><span class="bon">Pick 3 major skills</span></button></div>
      <p class="desc">${esc(C.d)}<br><span class="bon">Major skills: ${C.major.map(s => R.SKILLS[s].n).join(', ')} · Starts with ${[C.weapon, C.alt, C.off, C.armor].filter(Boolean).map(id => R.ITEMS[id].n).join(', ')}</span></p>
      ${sel.cls === 'custom' ? `<div class="opts">${R.SKILL_IDS.map(s => `<button class="opt ${sel.custom.major.includes(s) ? 'on' : ''}" data-m="${s}"><b>${R.SKILLS[s].ic} ${R.SKILLS[s].n}</b></button>`).join('')}</div>` : ''}`; }
    if (step === 3) body = `<h2>Under which sign?</h2><div class="opts">${R.SIGN_IDS.map(id => `<button class="opt ${sel.sign === id ? 'on' : ''}" data-s="${id}"><b>${R.SIGNS[id].ic} ${R.SIGNS[id].n}</b></button>`).join('')}</div><p class="desc">${esc(R.SIGNS[sel.sign].d)}</p>`;
    if (step === 4) { const H = R.newHero(sel), S = R.stats(H), C = R.classOf(H);
      body = `<h2>${esc(H.name)}</h2><p class="desc"><i>${R.RACES[H.race].n} ${C.n} · born under ${R.SIGNS[H.sign].n}</i></p><div class="grid2"><div class="sk">❤ Health <b>${S.hp}</b></div><div class="sk">✦ Magicka <b>${S.mp}</b></div><div class="sk">⚡ Stamina <b>${S.st}</b></div><div class="sk">⚔ Damage <b>${S.dmg.toFixed(0)}</b></div><div class="sk">⛨ Armor <b>${S.ar}</b></div><div class="sk">🔥 Firebolt <b>${S.fire.toFixed(0)}</b></div></div><span class="orn"></span>
      <div class="grid2">${R.SKILL_IDS.map(id => `<div class="sk ${C.major.includes(id) ? 'maj' : ''}">${R.SKILLS[id].ic} ${R.SKILLS[id].n} <b>${H.skills[id].v}</b></div>`).join('')}</div><p class="bon">Saved on this device only. Free to play: no real-money rewards.</p>`; }
    c.innerHTML = `<div class="step">${steps.map((s, i) => i === step ? `<b>${s}</b>` : s).join(' · ')}</div>${body}<div class="nav"><button class="btn dark" id="cBack" ${step ? '' : 'disabled'}>Back</button><button class="btn" id="cNext">${step === 4 ? 'Begin the descent' : 'Next'}</button></div>`;
    const ni = $('cName'); if (ni) { ni.oninput = () => { sel.name = ni.value; }; ni.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') next(); }; setTimeout(() => { if (!G.touch) ni.focus(); }, 50); }
    c.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { sel.race = b.dataset.r; render(); onPreview(sel); });
    c.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { sel.cls = b.dataset.c; render(); onPreview(sel); });
    c.querySelectorAll('[data-sex]').forEach(b => b.onclick = () => { sel.look.sex = b.dataset.sex; render(); onPreview(sel); });
    c.querySelectorAll('[data-lk]').forEach(b => b.onclick = () => { const k = b.dataset.lk; sel.look[k] = (sel.look[k] + 8 + +b.dataset.d) % 8; render(); onPreview(sel); });
    c.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { sel.sign = b.dataset.s; render(); });
    c.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { const m = sel.custom.major, s = b.dataset.m; if (m.includes(s)) m.splice(m.indexOf(s), 1); else { m.push(s); if (m.length > 3) m.shift(); } render(); onPreview(sel); });
    c.querySelectorAll('[data-mo]').forEach(b => b.onclick = () => { sel.custom.model = b.dataset.mo; render(); onPreview(sel); });
    $('cBack').onclick = () => { if (step) { step--; render(); } }; $('cNext').onclick = next;
  }
  function next() { if (step === 2 && sel.cls === 'custom' && sel.custom.major.length < 3) return; if (step < 4) { step++; render(); return; } close('create'); onDone(sel); }
  render(); onPreview(sel); G.creationSel = sel; G.creationStep = s => { step = s; render(); };
}

// ---------- level up
export function levelUp(H, onPick) {
  const lines = ['The lumen answers your strength.', 'Old stones remember your name now.', 'You feel the ruin bend around you.', 'A colder breath, a steadier hand.'];
  const d = overlay('lvl', `<div class="rays"></div><div class="box"><div class="k">YOU HAVE REACHED</div><div class="n">LEVEL ${H.lvl - H.pending + 1}</div><p class="q">${lines[H.lvl % lines.length]}</p><div class="cards">${Object.entries(R.BOONS).map(([k, b]) => `<div class="bc parch" tabindex="0" data-b="${k}"><div class="i">${b.ic}</div><h3>${b.n}</h3><p>${b.d}</p></div>`).join('')}</div><p class="q" style="font-size:14px;margin-top:14px">Choose one boon${H.pending > 1 ? ` (${H.pending} level-ups waiting)` : ''}</p></div>`);
  d.id = 'lvl'; d.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { close('lvl'); onPick(b.dataset.b); });
}

// ---------- menu (character / inventory / journal / map / options)
export function menu(tab = 'char') {
  const d = overlay('menu', `<div class="panel parch"><button class="x" id="mX">✕</button><div class="tabs">${[['char', 'Character'], ['inv', 'Inventory'], ...(TAL.ON ? [['tal', 'Talents' + (TAL.free(G.save.hero) ? ' \u2022' : '')]] : []), ['jrn', 'Journal'], ['map', 'Map'], ['opt', 'Options']].map(([k, n]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div><div id="mBody"></div></div>`);
  $('mX').onclick = () => close('menu'); d.onclick = e => { if (e.target === d) close('menu'); };
  d.querySelectorAll('[data-t]').forEach(b => b.onclick = () => menu(b.dataset.t));
  const H = G.save.hero, S = R.stats(H), C = R.classOf(H), body = $('mBody');
  if (tab === 'char') body.innerHTML = `<h2>${esc(H.name)} <span style="font-size:15px">· Level ${R.shownLevel(H)}${H.pending ? ' (level-up ready)' : ''} ${R.RACES[H.race].n} ${C.n}</span></h2><div class="sk">XP <div class="p"><i style="width:${H.xp / R.xpFor(H.lvl) * 100}%"></i></div><b>${Math.round(H.xp)}/${R.xpFor(H.lvl)}</b></div>
    <div class="grid2"><div class="sk">❤ Health <b>${Math.round(G.player.hp)}/${S.hp}</b></div><div class="sk">✦ Magicka <b>${Math.round(G.player.mp)}/${S.mp}</b></div><div class="sk">⚡ Stamina <b>${S.st}</b></div><div class="sk">⚔ ${esc(R.equipped(H, 'weapon') ? R.equipped(H, 'weapon').n : 'Weapon')} <b>${S.dmg.toFixed(1)}</b></div><div class="sk">⛨ Armor rating <b>${S.ar}</b></div><div class="sk">🔥 Firebolt <b>${S.fire.toFixed(0)} (${S.fireCost} mp)</b></div><div class="sk">✚ Heal <b>${S.heal.toFixed(0)} (${S.healCost} mp)</b></div><div class="sk">🪙 Gold <b>${H.gold}</b></div></div>
    <span class="orn"></span><h3>Skills <span style="font-size:13px;font-weight:400">· bold = major (rise faster) · skills grow by use</span></h3><div class="grid2">${R.SKILL_IDS.map(id => `<div class="sk ${C.major.includes(id) ? 'maj' : ''}" title="${esc(R.SKILLS[id].d)}">${R.SKILLS[id].ic} ${R.SKILLS[id].n}<div class="p"><i style="width:${H.skills[id].x / R.skillNeed(H, id) * 100}%"></i></div><b>${H.skills[id].v}</b></div>`).join('')}</div><p class="bon" style="font-size:14px">Born under ${R.SIGNS[H.sign].n}: ${esc(R.SIGNS[H.sign].d)}</p>`;
  if (tab === 'inv') { const groups = [['weapon', 'Weapons'], ['shield', 'Shields'], ['ammo', 'Ammunition'], ['armor', 'Armor'], ['potion', 'Potions'], ['tool', 'Tools'], ['quest', 'Quest items'], ['misc', 'Misc']];
    const KN = { one: 'One-handed', two: 'Two-handed', dagger: 'Dagger', spear: 'Spear', staff: 'Staff', bow: 'Bow', crossbow: 'Crossbow', thrown: 'Thrown' };
    const wst = D => `<span class="ws">${KN[D.kind] || ''} · ${R.SKILLS[D.sk || 'blade'].ic} ${R.SKILLS[D.sk || 'blade'].n}</span><span class="wb"><i title="Damage">⚔ ${D.dmg}</i><i title="Speed">⏱ ${D.spd.toFixed(2)}</i><i title="Reach">↔ ${D.reach}m</i><i title="Stamina">⚡ ${D.st}</i>${D.ammo ? `<i title="Ammo">🎯 ${R.countItem(H, D.ammo)}</i>` : ''}</span>`;
    const tag = (t, i) => t === 'weapon' ? (H.eq.weapon === i.u ? 'In hand' : H.eq.alt === i.u ? 'Swap ⇄' : '') : H.eq[t] === i.u ? 'Equipped' : '';
    body.innerHTML = `<p>🪙 <b>${H.gold}</b> gold · <i>Equip a weapon (your last one becomes the ⇄ swap weapon), a shield for one-handed weapons, and armor.</i></p>` + groups.map(([t, n]) => { const its = H.inv.filter(i => R.ITEMS[i.id].t === t); if (!its.length) return ''; return `<h3>${n}</h3><div class="inv">${its.map(i => { const D = R.itemDef(i), rr = R.RARITY[R.tierOf(i)], tg = tag(t, i), eq = !!tg && tg !== 'Swap ⇄'; return `<div class="it ${eq ? 'eq' : ''} ${t === 'weapon' ? 'wpn' : ''}"${t === 'weapon' || t === 'armor' || t === 'shield' ? ` data-cu="${esc(i.u)}"` : ''}>${t === 'weapon' || t === 'shield' ? `<span class="wi" data-m="${D.model}" style="box-shadow:inset 0 0 0 1px #000,0 0 0 2px ${rr.c}" title="${rr.n}"></span>` : `<span class="r" style="background:${rr.c}"></span>`}<span class="nm"><b>${esc(D.n)}</b>${i.q > 1 ? ' ×' + i.q : ''}${t === 'weapon' ? '<br>' + wst(D) : ''}${affixLines(D)}${D.d ? `<br><small><i>${esc(D.d)}</i></small>` : ''}</span><span class="st">${t !== 'weapon' && D.dmg ? '⚔ ' + D.dmg : ''}${D.ar ? '⛨ ' + D.ar : ''}${D.blk ? ' 🛡' + Math.round(D.blk * 100) + '%' : ''}${D.mp ? ' ✦+' + D.mp : ''}${D.hp ? ' ❤+' + D.hp : ''}${D.heal ? '❤ +' + D.heal : ''}${D.mana ? '✦ +' + D.mana : ''}</span>${(t === 'weapon' || t === 'armor' || t === 'shield') ? (eq ? `<span class="st">${tg}</span>${t === 'shield' ? `<button class="btn dark" data-eq="${i.u}">Remove</button>` : ''}` : `${tg ? `<span class="st">${tg}</span>` : ''}<button class="btn" data-eq="${i.u}">Equip</button>`) : t === 'potion' ? `<button class="btn" data-use="${i.id}">Drink</button>` : ''}</div>`; }).join('')}</div>`; }).join('');
    paperdoll(G, R, body);   // loot depth: worn gear + headline stats (loot-ui.js; off with ?loot2=0)
    compareTip(G, R, body);   // hover / tap a gear row: its stats vs what is worn (loot-ui.js; off with ?compare=0)
    body.querySelectorAll('[data-eq]').forEach(b => b.onclick = () => { G.equip(b.dataset.eq); menu('inv'); }); body.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { G.drink(b.dataset.use); menu('inv'); });
    if (G.weaponIcons) G.weaponIcons(body); }
  if (tab === 'tal' && TAL.ON) talentPanel(G, body, () => menu('tal'), msg);   // talents v1 (talents-ui.js)
  if (tab === 'jrn') body.innerHTML = (G.ashJournal ? G.ashJournal() : '') + R.journal(G.save).map(q => `<div class="q ${q.s === 'done' ? 'done' : ''}"><h3>${q.kind === 'main' ? '◆' : '◇'} ${esc(q.n)} <span style="font-size:13px;font-weight:400">· ${q.s === 'none' ? 'not yet taken' : q.s === 'done' ? 'completed' : q.s === 'ready' ? 'ready to turn in' : 'active'}</span></h3><div class="s">${esc(q.step)}</div><div style="font-size:14px">${esc(q.d)}</div><div style="font-size:13px">Reward: ${q.reward.xp} XP · ${q.reward.gold} gold · ${esc(R.ITEMS[q.reward.item].n)}</div></div>`).join('') + `<p style="font-size:13px"><i>Quests are taken and turned in at the Ember Crossroads: Warden Ossia in the Ledger Hall and Cinder-Scribe Varro in the Ossuary Chapel. Progress is saved on this device.</i></p>`;
  if (tab === 'map') {
    if (G.realm === 'world' && G.vale && G.drawWorldMap) { body.innerHTML = `<canvas id="mapc" width="512" height="512" style="width:100%;height:auto;background:#c9b083"></canvas><p style="font-size:13px;text-align:center"><i>Dawnmere Vale, in Ithren. Discovered places are marked. Progress is saved on this device only.</i></p>`; G.drawWorldMap($('mapc'), G.vale, G.player, G.save.world.discovered || {}, G.questMarks ? G.questMarks() : []); }
    else { body.innerHTML = `<canvas id="mapc" width="400" height="640"></canvas><p style="font-size:13px;text-align:center"><i>Only the halls you have walked are drawn. ◆ marks your objective.</i></p>`; drawMap($('mapc')); }
  }
  if (tab === 'opt') { body.innerHTML = `<h3>Graphics</h3><div class="opts" style="display:flex;gap:6px">${['low', 'medium', 'high'].map(t => `<button class="btn ${G.tier === t ? '' : 'dark'}" data-tier="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div><p style="font-size:13px"><i>Low turns off bloom, shadows and normal maps and thins particles, for older phones.</i></p>
    <h3>Controls</h3><div class="sk">Look sensitivity <input type="range" id="oSens" min=".3" max="2.5" step=".1" value="${G.sens}"></div><div class="sk"><button class="btn dark" id="oMute">${G.muted ? 'Sound: off' : 'Sound: on'}</button></div>
    <h3>Foes</h3><div class="sk"><button class="btn ${G.save && G.save.settings && G.save.settings.adaptive === false ? 'dark' : ''}" id="oAdapt">Adaptive foes: ${G.save && G.save.settings && G.save.settings.adaptive === false ? 'off' : 'on'}</button></div><p style="font-size:13px"><i>Foes in the vale learn your habits over many fights (how you swing, dodge, block and keep your distance) and change their tactics. A fairness director keeps fights challenging but backs off if you keep falling. Learned on this device only.</i></p>
    <p style="font-size:14px">${G.touch ? 'Left stick moves · drag the right side to look · ⚔ tap = light attack, hold = heavy (bows: hold to draw, release to shoot) · 🛡 hold = block / parry · 🌀 Cleave and 💨 Second Wind sit left of ⚔ (they show their cooldown) · the spell slot casts your equipped spell (tap the ▾ or long-press to pick Firebolt or Heal) · double-tap or swipe the right half to dodge (or tap ➶) · ⇄ and potions sit in the top-right strip' : 'WASD move · mouse look (click to capture) · LMB attack (hold = heavy; bows: hold to draw, release to shoot at the reticle) · RMB block / parry (just before a hit = perfect block) · X swap weapon · Space dodge · Shift sprint · 1 Firebolt · 2 Heal · 5 Cleave (wide heavy sweep) · 6 Second Wind · C cast equipped spell · H healing draught · 4 / G magicka draught · E use · Tab / I menu'}</p>
    <span class="orn"></span><button class="btn" id="oLeave">Return to the Ember Crossroads</button> <p class="device-note" style="font-size:13px"><i>Your hero, quests, opened chests and Ithren discoveries are kept in this device's local save (separate from Eternal Grind). Progression is not shared in multiplayer. No real-money rewards.</i></p>`;
    body.querySelectorAll('[data-tier]').forEach(b => b.onclick = () => G.setTier(b.dataset.tier)); const oa = $('oAdapt'); if (oa) oa.onclick = () => { G.setAdaptive && G.setAdaptive(G.save.settings.adaptive === false); menu('opt'); }; $('oSens').oninput = e => G.setSens(+e.target.value); $('oMute').onclick = () => { G.toggleMute(); menu('opt'); }; $('oLeave').onclick = () => G.leave(); }
}
function drawMap(cv) { const x = cv.getContext('2d'), s = 10, g = G.W.grid; x.fillStyle = '#c9b083'; x.fillRect(0, 0, cv.width, cv.height);
  for (let z = 0; z < MAP.H; z++) for (let i = 0; i < MAP.W; i++) { const k = z * MAP.W + i; if (!g.floor[k] || !G.explored.has(k)) continue; x.fillStyle = MAP.ROOMS[g.room[k]].corr ? '#a88a58' : '#8a6a3a'; x.fillRect(i * s, z * s, s, s); }
  x.strokeStyle = '#3a2610'; x.lineWidth = 1; x.font = 'bold 11px Cinzel,serif'; x.fillStyle = '#2a1d10'; for (const R2 of MAP.ROOMS) { if (R2.corr || !R2.n) continue; const c = R2.circle ? [R2.circle[0], R2.circle[1]] : [(R2.r[0] + R2.r[2] + 1) / 2, (R2.r[1] + R2.r[3] + 1) / 2]; const k = Math.floor(c[1]) * MAP.W + Math.floor(c[0]); if (G.explored.has(k)) { x.textAlign = 'center'; x.fillText(R2.n, c[0] * s, c[1] * s); } }
  const P = G.player; x.save(); x.translate(P.x / MAP.TILE * s, P.z / MAP.TILE * s); x.rotate(-P.yaw + Math.PI); x.fillStyle = '#b8322a'; x.beginPath(); x.moveTo(0, -7); x.lineTo(5, 5); x.lineTo(-5, 5); x.closePath(); x.fill(); x.restore();
  const o = G.objective(); if (o) { x.fillStyle = '#d8a020'; x.save(); x.translate(o.x / MAP.TILE * s, o.z / MAP.TILE * s); x.rotate(Math.PI / 4); x.fillRect(-4, -4, 8, 8); x.restore(); } }

// ---------- lockpicking: set each tumbler while the pick is in the golden band
export function lockpick({ pins = 3, zone = .2, picks = 0, onSet, onBreak, onDone }) {
  const d = overlay('lock', `<div class="panel parch"><h2>Lockpicking</h2><p style="margin:0">Set each tumbler while it rises through the golden band. <b id="lkP">${picks}</b> lockpicks left.</p><div class="pins">${Array.from({ length: pins }, (_, i) => `<div class="pin" id="pin${i}"><div class="z"></div><div class="p"></div></div>`).join('')}</div><button class="btn" id="lkSet">${G.touch ? 'Set tumbler' : 'Set tumbler (Space / E / click)'}</button> <button class="btn dark" id="lkQuit">Give up</button></div>`);
  let cur = 0, t = 0, zones = [], left = picks, raf = 0, last = performance.now(); const speed = 1.4 + pins * .25;
  for (let i = 0; i < pins; i++) zones.push(.15 + Math.random() * (.7 - zone)); const pinEl = i => $('pin' + i);
  for (let i = 0; i < pins; i++) { const z = pinEl(i).querySelector('.z'); z.style.top = (zones[i] * 100) + '%'; z.style.height = (zone * 100) + '%'; }
  function frame(now) { const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt; for (let i = 0; i < pins; i++) { const p = pinEl(i); if (!p) return; p.classList.toggle('cur', i === cur); const pe = p.querySelector('.p'); if (i < cur) pe.style.top = (zones[i] + zone / 2) * 100 + '%'; else if (i === cur) { const y = .5 + .5 * Math.sin(t * speed * Math.PI); pe.style.top = (y * 92) + '%'; pe.dataset.y = y * .92 + .03; } else pe.style.top = '92%'; } raf = requestAnimationFrame(frame); }
  raf = requestAnimationFrame(frame);
  function set() { const pe = pinEl(cur).querySelector('.p'), y = +pe.dataset.y; if (y >= zones[cur] && y <= zones[cur] + zone) { pinEl(cur).classList.add('set'); onSet(); cur++; if (cur >= pins) { cancelAnimationFrame(raf); setTimeout(() => { close('lock'); onDone(true); }, 350); } } else { left--; $('lkP').textContent = left; onBreak(); if (left <= 0) { cancelAnimationFrame(raf); setTimeout(() => { close('lock'); onDone(false); }, 300); } } }
  $('lkSet').onclick = set; $('lkQuit').onclick = () => { cancelAnimationFrame(raf); close('lock'); onDone(false, true); }; G.lockKey = set;
}
// ---------- loot
export function loot(title, L, onClose) { const d = overlay('loot', `<div class="panel parch"><h2>${esc(title)}</h2><div class="inv">${L.gold ? `<div class="it"><span class="r" style="background:#d8b26a"></span><span class="nm">${L.gold} gold</span></div>` : ''}${L.items.map(([id, q]) => `<div class="it"><span class="r" style="background:${R.RARITY[R.ITEMS[id].r].c}"></span><span class="nm">${esc(R.ITEMS[id].n)}${q > 1 ? ' ×' + q : ''}</span><span class="st">${R.ITEMS[id].dmg ? '⚔ ' + R.ITEMS[id].dmg : ''}${R.ITEMS[id].ar ? '⛨ ' + R.ITEMS[id].ar : ''}</span></div>`).join('')}</div><p style="text-align:right;margin:12px 0 0"><button class="btn" id="lTake">Take all</button></p></div>`); $('lTake').onclick = () => { close('loot'); onClose && onClose(); }; G.lootKey = () => $('lTake') && $('lTake').click(); }
export function dead(onRespawn) { const d = overlay('dead', `<div class="box" style="text-align:center"><div class="t">YOU HAVE FALLEN</div><p style="font-style:italic;font-size:18px">The ruin keeps its dead. But not you, not yet.</p><button class="btn" id="dR">Rise again</button></div>`); $('dR').onclick = () => { close('dead'); onRespawn(); }; }
export function notice(title, html, btn = 'Close', onClose) { overlay('note', `<div class="panel parch" style="width:min(520px,94vw)"><h2>${esc(title)}</h2>${html}<p style="text-align:right;margin:10px 0 0"><button class="btn" id="nOk">${esc(btn)}</button></p></div>`); $('nOk').onclick = () => { close('note'); onClose && onClose(); }; }

export function waystone(sites, onGo, opt = {}) {   // opt: { title, text } (Dawnmere 2 stablemasters reuse this travel list)
  const rows = sites.map(s => `<button class="btn ${s.id === 'here' ? 'dark' : ''}" data-go="${esc(s.id)}" ${s.id === 'here' ? 'disabled' : ''}>${esc(s.n)}</button>`).join(' ');
  overlay('note', `<div class="panel parch" style="width:min(520px,94vw)"><h2>${esc(opt.title || 'Dawnmere Waystone')}</h2><p>${esc(opt.text || 'The stone remembers the places you have found. Travel is instant. Progress stays on this device.')}</p><div class="opts" style="display:flex;flex-wrap:wrap;gap:8px">${rows}</div><p style="text-align:right;margin:10px 0 0"><button class="btn dark" id="nOk">Stay</button></p></div>`);
  $('nOk').onclick = () => close('note');
  document.querySelectorAll('#note [data-go]').forEach(b => b.onclick = () => { const id = b.dataset.go; close('note'); onGo && onGo(id); });
}

// ---------- dialogue view (Oblivion-style): letterboxed bottom panel; topics on the left list, choices inline
// d = { name, role, line, items: [{ id, label, kind: 'q'|'c'|'t'|'bye', dis, why }], onPick(id) }
export function dialog(d) {
  const items = d.items.map(it => `<button class="${it.kind || 't'}" data-id="${esc(it.id)}" ${it.dis ? 'disabled' : ''}>${esc(it.label)}${it.dis && it.why ? '<small>' + esc(it.why) + '</small>' : ''}</button>`).join('');
  const o = overlay('dlg', `<div class="lb t"></div><div class="lb b"></div><div class="dbox parch"><div class="dn">${esc(d.name)} ${d.role ? '<small>· ' + esc(d.role) + '</small>' : ''}</div><div class="dl">${esc(d.line)}</div><div class="dt">${items}</div></div>`, 'dlg');
  document.body.classList.add('talking');
  o.querySelectorAll('[data-id]').forEach(b => b.onclick = () => d.onPick(b.dataset.id));
}
export function endDialog() { close('dlg'); document.body.classList.remove('talking'); }
