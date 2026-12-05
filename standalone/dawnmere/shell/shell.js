// Ithren: Dawnmere Vale: the standalone shell around the live RPG (client/undercroft/game.js).
// Title screen, save slots, settings, key rebinding, gamepad, pause, the Warden's camp at the top of the Ember Stair,
// story intro + ending, achievements (local; Steam when the desktop build runs with the Steam flag), credits.
// The game reads window.__rpgHost (see patches.mjs); nothing here talks to a network.
import { VERSION, BUILT } from './version.js';
import * as St from './store.js';
import { CREDITS } from './credits.js';
import { createPad } from './gamepad.js';

const NATIVE = window.dvNative || null;                                   // Electron preload (desktop)
const CAP = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() ? window.Capacitor : null;
const TOUCH = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let S = St.settings(), slot = 0, G = null, started = false, SFX = null;
const stack = [];   // open shell overlays (top last)
document.body.classList.add('dv');
if (TOUCH) document.body.classList.add('dv-touch');
if (NATIVE) document.body.classList.add('dv-desktop');
if (CAP) document.body.classList.add('dv-mobile');

export const ACH = [
  ['hollow_king', 'The Hollow King Falls', 'Defeat the Hollow King in the Ruin of Vael Ithren.', s => s.ruin && s.ruin.slain],
  ['lumen', 'The Lumen Rekindled', 'Bring the Heartstone back to Warden Ossia.', s => s.quests && s.quests.lumen && s.quests.lumen.s === 'done'],
  ['tithe', 'The Bone Tithe', 'Put eight of the risen dead to rest for Cinder-Scribe Varro.', s => s.quests && s.quests.tithe && s.quests.tithe.s === 'done'],
  ['vale', 'First Light', 'Climb out of the ruin into Dawnmere Vale.', s => s.world && s.world.discovered && s.world.discovered.mouth],
  ['redcaps', 'Road Warden', 'Clear the Redcaps from the East Road.', s => q2(s, 'redcaps')],
  ['grimjaw', 'Grimjaw’s Axe', 'Defeat Grimjaw, chief of the Redcaps.', s => q2(s, 'grimjaw')],
  ['ashmane', 'The Ash-Maned Alpha', 'Hunt down Ashmane and his pack.', s => q2(s, 'ashmane')],
  ['brood', 'Brood Culler', 'Thin the spider brood of Thornback Ravine.', s => q2(s, 'brood')],
  ['thornmother', 'Mother of Thorns', 'Slay the Thornmother.', s => s.vale2 && +s.vale2.boss > 0],
  ['level10', 'Seasoned', 'Reach level 10.', s => s.hero && s.hero.lvl >= 10],
];
function q2(s, id) { return !!(s.vale2 && s.vale2.q && s.vale2.q[id] && s.vale2.q[id].s === 'done'); }

// ------------------------------------------------------------------ key rebinding (capture phase, before the game sees the key)
let remap = {}, blocked = new Set(), capture = null;
function buildRemap() {
  remap = {}; blocked = new Set(); const bound = new Set();
  for (const [id, , def] of St.ACTIONS) { const k = S.binds[id] || def; bound.add(k); if (k !== def) { remap[k] = def; blocked.add(def); } }
  for (const k of bound) blocked.delete(k);
}
buildRemap();
const synth = k => ({ ' ': ' ', shift: 'Shift', tab: 'Tab' }[k] || k);
for (const type of ['keydown', 'keyup']) addEventListener(type, e => {
  const k = (e.key || '').toLowerCase();
  if (!e.isTrusted) { if (type === 'keydown' && k === 'escape' && onEscape()) e.stopImmediatePropagation(); return; }
  if (capture && type === 'keydown') { e.preventDefault(); e.stopImmediatePropagation(); capture(k); return; }
  if (type === 'keydown' && k === 'escape' && onEscape()) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  if (type === 'keydown' && k === 'f11' && !TOUCH) { e.preventDefault(); setFullscreen(!isFullscreen()); return; }
  if (stack.length && type === 'keydown') { if (k === 'enter' || k === ' ') { const f = document.querySelector('.dv-focus') || topOv()?.querySelector('.dv-act.primary'); if (f) { e.preventDefault(); f.click(); } } e.stopImmediatePropagation(); return; }
  if (e.target && e.target.tagName === 'INPUT') return;
  if (remap[k] !== undefined) { e.preventDefault(); e.stopImmediatePropagation(); window.dispatchEvent(new KeyboardEvent(type, { key: synth(remap[k]), bubbles: true })); }
  else if (blocked.has(k)) { e.stopImmediatePropagation(); }
}, true);

// ------------------------------------------------------------------ overlays
const topOv = () => stack[stack.length - 1] || null;
function ov(id, html, { onClose, wide, back = true } = {}) {
  closeOv(id); const d = document.createElement('div'); d.className = 'dv-ov'; d.id = id; d.innerHTML = `<div class="dv-panel${wide ? ' wide' : ''}">${html}</div>`;
  d.dvClose = onClose; d.dvBack = back; document.body.appendChild(d); stack.push(d); document.exitPointerLock && document.exitPointerLock(); return d;
}
function closeOv(id) { const i = stack.findIndex(o => o.id === id); if (i < 0) return; const [o] = stack.splice(i, 1); o.remove(); if (o.dvClose) o.dvClose(); }
const closeTop = () => { const o = topOv(); if (o && o.dvBack) closeOv(o.id); };
function onEscape() {
  if (capture) return true;
  if (stack.length) { closeTop(); return true; }
  if (G && G.mode === 'play' && !G.modal && started) { pause(); return true; }
  return false;
}
const btn = (label, act, cls = '') => `<button class="dv-act ${cls}" data-a="${act}">${esc(label)}</button>`;
function wire(d, acts) { d.querySelectorAll('[data-a]').forEach(b => b.onclick = e => { e.stopPropagation(); const f = acts[b.dataset.a]; f && f(b); }); }
function toast(t, sub) { const e = document.createElement('div'); e.className = 'dv-toast'; e.innerHTML = `<b>${esc(t)}</b>${sub ? '<small>' + esc(sub) + '</small>' : ''}`; document.body.appendChild(e); setTimeout(() => e.classList.add('out'), 3600); setTimeout(() => e.remove(), 4400); }

// ------------------------------------------------------------------ title screen
const LOGO = `<div class="dv-logo"><div class="dv-sig"></div><div class="dv-name">ITHREN</div><div class="dv-sub">DAWNMERE VALE</div></div>`;
function title() {
  document.body.classList.add('dv-title-on');
  const last = St.latest();
  const d = ov('dvTitle', `${LOGO}<div class="dv-menu">
    ${last ? btn('Continue', 'cont', 'primary') : ''}${btn('New Game', 'new', last ? '' : 'primary')}${St.slots().some(s => s.used) ? btn('Load Game', 'load') : ''}
    ${btn('Settings', 'set')}${btn('Achievements', 'ach')}${btn('Credits', 'cred')}${NATIVE || CAP ? btn('Quit', 'quit') : ''}</div>
    <div class="dv-ver">v${esc(VERSION)} · ${esc(BUILT)}${last && last.meta ? ` · last played: ${esc(last.meta.name || 'Wanderer')}, Lv ${last.meta.lvl || 1}` : ''}</div>`, { back: false });
  d.classList.add('dv-title');
  wire(d, { cont: () => start(last.n), new: newGame, load: loadMenu, set: settingsMenu, ach: achMenu, cred: credits, quit: quit });
}
function newGame() {
  const free = St.slots().find(s => !s.used);
  if (free) { start(free.n, true); return; }
  slotMenu('Start a new game in which slot?', n => confirmBox(`Overwrite slot ${n}?`, 'The hero in this slot will be lost.', () => { St.wipe(n); start(n, true); }));
}
function loadMenu() { slotMenu('Load game', n => start(n), true); }
function slotMenu(head, pick, onlyUsed) {
  const rows = St.slots().map(s => { const m = s.meta || {}; return `<div class="dv-slot ${s.used ? '' : 'empty'}"><div><b>Slot ${s.n}</b> · ${s.used ? `${esc(m.name || 'Wanderer')} · Lv ${m.lvl || 1} ${esc(m.race || '')} ${esc(m.cls || '')}<br><small>${esc(m.region || (m.realm === 'world' ? 'Dawnmere Vale' : 'The Ruin of Vael Ithren'))} · ${fmtTime(m.played || 0)} played${m.last ? ' · ' + new Date(m.last).toLocaleString() : ''}${m.ended ? ' · ★ story complete' : ''}</small>` : '<small>Empty</small>'}</div>
    <div>${(!onlyUsed || s.used) ? btn(s.used ? (onlyUsed ? 'Load' : 'Use') : 'New', 'p' + s.n, 'primary') : ''}${s.used ? btn('Delete', 'd' + s.n, 'danger') : ''}</div></div>`; }).join('');
  const acts = { back: closeTop }; for (let n = 1; n <= St.SLOTS; n++) { acts['p' + n] = () => pick(n); acts['d' + n] = () => confirmBox(`Delete slot ${n}?`, 'This cannot be undone.', () => { St.wipe(n); closeOv('dvSlots'); if (St.slots().some(s => s.used)) slotMenu(head, pick, onlyUsed); refreshTitle(); }); }
  wire(ov('dvSlots', `<h2>${esc(head)}</h2>${rows}<div class="dv-row">${btn('Back', 'back')}</div>`), acts);
}
function refreshTitle() { if (!started) { closeOv('dvTitle'); title(); const s = stack.find(o => o.id === 'dvSlots'); if (s) { stack.splice(stack.indexOf(s), 1); stack.push(s); s.parentNode.appendChild(s); } } }
function confirmBox(h, p, yes) { wire(ov('dvConfirm', `<h2>${esc(h)}</h2><p>${esc(p)}</p><div class="dv-row">${btn('Cancel', 'no')}${btn('Confirm', 'yes', 'danger')}</div>`), { no: closeTop, yes: () => { closeOv('dvConfirm'); yes(); } }); }
const fmtTime = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} h ${m} min` : `${m} min`; };
function credits() {
  const body = CREDITS.map(c => `<h3>${esc(c.h)}</h3>${c.rows.map(([a, b]) => `<div class="dv-cred"><span>${esc(a)}</span><span>${esc(b)}</span></div>`).join('')}`).join('');
  wire(ov('dvCredits', `${LOGO}<div class="dv-scroll">${body}<p class="dv-note">Full licence texts are in the LICENSES folder that ships with the game. Every third-party asset is CC0, CC BY 4.0 (credited above) or SIL OFL; all code is MIT or original.</p></div><div class="dv-row">${btn('Back', 'back', 'primary')}</div>`, { wide: true }), { back: closeTop });
}
function achMenu() {
  const got = St.unlocked();
  wire(ov('dvAch', `<h2>Achievements · ${got.size}/${ACH.length}</h2><div class="dv-scroll">${ACH.map(([id, n, d]) => `<div class="dv-ach ${got.has(id) ? 'got' : ''}"><b>${got.has(id) ? '★' : '☆'} ${esc(n)}</b><small>${esc(d)}</small></div>`).join('')}</div><div class="dv-row">${btn('Back', 'back', 'primary')}</div>`), { back: closeTop });
}
function quit() { try { G && G.persist && G.persist(); } catch (e) { } if (NATIVE) NATIVE.quit(); else if (CAP && CAP.Plugins && CAP.Plugins.App) CAP.Plugins.App.exitApp(); }

// ------------------------------------------------------------------ settings
const QUAL = [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
function settingsMenu(tab = 'gfx') {
  const T = [['gfx', 'Graphics'], ['audio', 'Audio'], ['ctl', 'Controls'], ['keys', 'Key bindings']];
  const sl = (id, label, min, max, step, v, fmt = x => Math.round(x * 100) + '%') => `<label class="dv-sl"><span>${label}</span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}"><b id="${id}V">${fmt(+v)}</b></label>`;
  const ck = (id, label, v) => `<label class="dv-ck"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}> ${label}</label>`;
  let body = '';
  if (tab === 'gfx') body = `<div class="dv-h">Quality</div><div class="dv-row l">${QUAL.map(([v, n]) => btn(n, 'q_' + v, S.quality === v ? 'on' : '')).join('')}</div><p class="dv-note">Low: no bloom, shadows or normal maps (mobile and older PCs). High: shadows and full bloom. Changing quality reloads the scene; your game is saved first.</p>
    ${sl('sScale', 'Render scale', .5, 1, .05, S.scale)}${!TOUCH ? ck('sFull', 'Fullscreen (F11)', isFullscreen()) : ''}
    ${NATIVE ? `<div class="dv-h">Window size</div><div class="dv-row l">${['1280x720', '1600x900', '1920x1080', '2560x1440'].map(w => btn(w.replace('x', '×'), 'w_' + w, S.win === w ? 'on' : '')).join('')}</div>` : ''}${ck('sFps', 'Show frame rate', S.fps)}`;
  if (tab === 'audio') body = sl('sMaster', 'Master volume', 0, 1, .05, S.master) + sl('sMusic', 'Music', 0, 1, .05, S.music) + sl('sSfx', 'Effects and ambience', 0, 1, .05, S.sfx);
  if (tab === 'ctl') body = `${sl('sSens', 'Look sensitivity', .3, 2.5, .1, S.sens, x => x.toFixed(1) + '×')}${sl('sPad', 'Gamepad look speed', .4, 2.5, .1, S.padSens, x => x.toFixed(1) + '×')}${ck('sInv', 'Invert gamepad look (Y)', S.padInvertY)}
    <div class="dv-h">Gamepad</div><p class="dv-note">Left stick move · right stick look · RB/RT attack (hold: heavy, or draw a bow) · LB/LT block · A use · B dodge · X cast spell · Y healing draught · D-pad: up Firebolt, down Heal, left magicka draught, right swap weapon · L3 sprint · R3 Cleave · Start pause · View/Back character menu. In menus: D-pad moves, A selects, B goes back.</p>
    <div class="dv-h">Mouse and keyboard</div><p class="dv-note">Click to capture the mouse. Left button attack (hold: heavy), right button block (just before a hit: perfect block). Esc pauses. All keys can be rebound under Key bindings.</p>`;
  if (tab === 'keys') body = `<div class="dv-scroll short">${St.ACTIONS.map(([id, n, def]) => `<div class="dv-bind"><span>${esc(n)}</span>${btn(St.keyName(S.binds[id] || def), 'k_' + id)}</div>`).join('')}</div><div class="dv-row l">${btn('Reset to defaults', 'kreset')}</div><p class="dv-note">Arrow keys also move. Click a key, then press the new key (Esc cancels).</p>`;
  const d = ov('dvSettings', `<h2>Settings</h2><div class="dv-tabs">${T.map(([id, n]) => `<button class="dv-tab dv-act ${id === tab ? 'on' : ''}" data-a="t_${id}">${n}</button>`).join('')}</div><div class="dv-body">${body}</div><div class="dv-row">${btn('Done', 'back', 'primary')}</div>`, { wide: true });
  const acts = { back: closeTop, kreset: () => { S.binds = {}; commit(); settingsMenu('keys'); } };
  for (const [id] of T) acts['t_' + id] = () => settingsMenu(id);
  for (const [v] of QUAL) acts['q_' + v] = () => { if (S.quality === v) return; S.quality = v; commit(); if (started) reloadScene(); else settingsMenu('gfx'); };
  for (const w of ['1280x720', '1600x900', '1920x1080', '2560x1440']) acts['w_' + w] = () => { S.win = w; commit(); NATIVE && NATIVE.setWindowSize(...w.split('x').map(Number)); settingsMenu('gfx'); };
  for (const [id, n] of St.ACTIONS) acts['k_' + id] = b => { b.textContent = 'Press a key…'; capture = k => { capture = null; if (k !== 'escape') { for (const [o, , od] of St.ACTIONS) if (o !== id && (S.binds[o] || od) === k) S.binds[o] = (S.binds[id] || St.ACTIONS.find(a => a[0] === id)[2]); S.binds[id] = k; commit(); } settingsMenu('keys'); }; };
  wire(d, acts);
  const live = (id, key, f) => { const e = $(id); if (!e) return; e.oninput = () => { S[key] = +e.value; $(id + 'V').textContent = f ? f(+e.value) : Math.round(+e.value * 100) + '%'; commit(); }; };
  live('sScale', 'scale'); live('sMaster', 'master'); live('sMusic', 'music'); live('sSfx', 'sfx'); live('sSens', 'sens', x => x.toFixed(1) + '×'); live('sPad', 'padSens', x => x.toFixed(1) + '×');
  const ckw = (id, key, f) => { const e = $(id); if (e) e.onchange = () => { S[key] = e.checked; commit(); f && f(e.checked); }; };
  ckw('sFull', 'fullscreen', v => setFullscreen(v)); ckw('sFps', 'fps'); ckw('sInv', 'padInvertY');
}
function commit() { St.saveSettings(S); buildRemap(); apply(); }
function apply() {
  if (SFX && SFX.setVolumes) SFX.setVolumes({ master: S.master, music: S.music, sfx: S.sfx });
  if (G && G.renderer) { if (G.sens !== S.sens) { G.sens = S.sens; } const cap = G.tier === 'high' ? 2 : G.tier === 'medium' ? 1.5 : 1, pr = Math.min(devicePixelRatio || 1, cap) * S.scale; if (Math.abs(G.renderer.getPixelRatio() - pr) > 1e-3) { G.renderer.setPixelRatio(pr); const c = G.getComposer && G.getComposer(); if (c) c.setPixelRatio(pr); dispatchEvent(new Event('resize')); } }
  $('dvFps') && ($('dvFps').style.display = S.fps ? '' : 'none');
}
const isFullscreen = () => NATIVE ? !!S.fullscreen : !!document.fullscreenElement;
function setFullscreen(on) { S.fullscreen = on; St.saveSettings(S); if (NATIVE) NATIVE.setFullscreen(on); else try { on ? document.documentElement.requestFullscreen() : document.exitFullscreen(); } catch (e) { } }

// ------------------------------------------------------------------ pause
function pause() {
  if (!G || $('dvPause')) return; G.modal = 'host';
  const d = ov('dvPause', `${LOGO}<div class="dv-menu">${btn('Resume', 'res', 'primary')}${btn('Character & inventory', 'char')}${btn('Journal', 'jrn')}${btn('Map', 'map')}${btn('Settings', 'set')}${btn('Save game', 'save')}${btn('Quit to title', 'title')}${NATIVE || CAP ? btn('Quit game', 'quit') : ''}</div>`, { onClose: () => { if (G.modal === 'host' && !stack.length) G.modal = null; } });
  const menu = t => { closeOv('dvPause'); G.modal = null; G.UI.menu(t); };
  wire(d, { res: () => closeOv('dvPause'), char: () => menu('char'), jrn: () => menu('jrn'), map: () => menu('map'), set: () => settingsMenu(), save: () => { G.persist(); writeMeta(); toast('Game saved', 'Slot ' + slot); }, title: quitToTitle, quit });
}
function quitToTitle() { try { G.persist(); writeMeta(); } catch (e) { } sessionStorage.removeItem('dvResume'); try { G.teardown && G.teardown(); } catch (e) { } location.replace(location.pathname + (Q.has('ugtest') ? '?ugtest=1' : '')); }
function reloadScene() { try { G.persist(); writeMeta(); } catch (e) { } sessionStorage.setItem('dvResume', String(slot)); try { G.teardown && G.teardown(); } catch (e) { } location.reload(); }

// ------------------------------------------------------------------ the Warden's camp at the top of the Ember Stair (replaces the City's hub)
function stairCamp() {
  const R = G.R, s = G.save, H = s.hero, L = R.questState(s, 'lumen'), T = R.questState(s, 'tithe'), canClimb = G.Tut.canClimb(s), tq = s.quests.tithe;
  const oss = L === 'ready' ? 'The Heartstone! I can feel it from here. Give it to me, and Vael Ithren\u2019s dead will sleep again.' : L === 'done' ? 'The lumen burns again below us. But the vale beyond the ruin is waking to worse things. Captain Isolde Varn at Greywatch Outpost writes of a monster in Thornback Ravine. If you are the hero the Ledger says you are, go.' : 'The Hollow King still holds the Heartstone on his throne at the bottom of the ruin. Bring it back to me.';
  const var_ = T === 'ready' ? 'Eight! Your name goes in the chronicle.' : T === 'done' ? 'The chronicle has your name in it. Ink does not lie.' : `The dead walk below. Put eight of them back to rest (${(tq && tq.n) || 0}/8).`;
  G.modal = 'host'; inpStop();
  const d = ov('dvCamp', `<h2>The Ember Stair</h2><p class="dv-note">A lantern-lit camp at the mouth of the ruin. Beyond the gate, the road into Dawnmere Vale.</p>
    <div class="dv-npc"><b>Warden Ossia</b><p>“${esc(oss)}”</p>${L === 'ready' ? btn('Give her the Heartstone', 'lumen', 'primary') : ''}</div>
    <div class="dv-npc"><b>Cinder-Scribe Varro</b><p>“${esc(var_)}”</p>${T === 'ready' ? btn('Report to Varro', 'tithe', 'primary') : ''}</div>
    <div class="dv-row">${btn('Back down into the ruin', 'back')}${canClimb ? btn('Climb out into Dawnmere Vale', 'out', L !== 'ready' && T !== 'ready' ? 'primary' : '') : btn('Skip the training and climb out', 'skip')}</div>`, { wide: true, onClose: () => { if (G.modal === 'host') G.modal = null; } });
  const hand = id => { const r = R.turnIn(s, id); if (!r) return; G.stats = R.stats(H); G.player.hp = G.stats.hp; G.persist(); G.sfx && G.sfx('quest'); toast(`${R.QUESTS[id].n} complete`, `+${r.xp} XP · +${r.gold} gold · ${r.itemName}`); if (r.levels) G.onLevel(); closeOv('dvCamp'); stairCamp(); };
  wire(d, { lumen: () => hand('lumen'), tithe: () => hand('tithe'), back: () => closeOv('dvCamp'), out: () => { closeOv('dvCamp'); G.climbOut(); }, skip: () => { s.tutorial.skipped = true; if (G.Tut.skip) try { G.Tut.skip(G); } catch (e) { } G.persist(); closeOv('dvCamp'); G.climbOut(); } });
}
function inpStop() { if (G.inp) { G.inp.f = G.inp.r = 0; G.inp.atkDown = false; G.inp.block = false; } }

// ------------------------------------------------------------------ story: intro on a new hero, ending after the Thornmother
function intro() {
  const m = St.meta(slot) || {}; if (m.intro || !G.save.hero) return; m.intro = 1; St.setMeta(slot, { ...St.meta(slot), intro: 1 });
  const R = G.R; R.acceptQuest(G.save, 'lumen'); R.acceptQuest(G.save, 'tithe'); G.persist();
  G.UI.notice('Warden Ossia’s charge', `<p><i>At the top of the Ember Stair, an old woman with a lantern takes your name for her ledger.</i></p><p>“The Heartstone kept the dead of Vael Ithren asleep. Now the Hollow King holds it on his throne, and they walk. Go down, take it back, and bring it to me.”</p><p>Cinder-Scribe Varro, beside her, adds: “And put a few of the dead back where they belong. Eight, say.”</p><p style="font-size:14px"><i>Your journal (J) tracks both tasks. Return to the stair when you have the stone.</i></p>`, 'Descend');
}
function ending() {
  const m = St.meta(slot) || {}; if (m.ended) return; St.setMeta(slot, { ...m, ended: Date.now() }); unlockCheck();
  const H = G.save.hero, R = G.R;
  G.modal = 'host';
  const d = ov('dvEnd', `${LOGO}<h2 style="text-align:center">The Thornmother is dead</h2><div class="dv-scroll"><p>Thornback Ravine falls quiet. At Greywatch the outriders sleep through a whole night for the first time in a year, and in Fernhollow Crossing the Gilded Acorn pours for anyone who will tell the story.</p><p>${esc(H.name)} the ${esc(R.RACES[H.race].n)} ${esc(R.classOf(H).n)} came up out of a dead city with a stone of light, and walked into a vale that had forgotten what wardens were for. Ithren remembers now.</p><p class="dv-note">Level ${R.shownLevel(H)} · ${fmtTime((St.meta(slot) || {}).played || 0)} played · ${St.unlocked().size}/${ACH.length} achievements</p><p>The story is complete, but the vale is not. The Redcaps regroup, the brood stirs again in time, and there are caches, grottos and books of Ithren still to find.</p></div><div class="dv-row">${btn('Credits', 'cred')}${btn('Continue your journey', 'go', 'primary')}</div>`, { wide: true, back: false, onClose: () => { if (G.modal === 'host') G.modal = null; } });
  wire(d, { cred: credits, go: () => closeOv('dvEnd') });
}

// ------------------------------------------------------------------ meta, achievements, watchers
let playT = 0, lastTick = performance.now(), bossSeen = null;
function writeMeta() {
  if (!G || !G.save || !G.save.hero || !slot) return; const H = G.save.hero, R = G.R, old = St.meta(slot) || {};
  const region = ($('region') && $('region').textContent) || '';
  St.setMeta(slot, { ...old, name: H.name, lvl: R.shownLevel(H), race: R.RACES[H.race] ? R.RACES[H.race].n : '', cls: R.classOf(H).n, realm: G.realm, region: region || (G.realm === 'world' ? 'Dawnmere Vale' : 'The Ruin of Vael Ithren'), played: Math.round((old.played || 0) + playT), last: Date.now(), created: old.created || Date.now() });
  playT = 0;
}
function unlockCheck() { if (!G || !G.save || !G.save.hero) return; const got = St.unlocked(); let n = 0; for (const [id, name, , test] of ACH) { if (got.has(id)) continue; let ok = false; try { ok = !!test(G.save); } catch (e) { } if (ok) { got.add(id); n++; toast('Achievement unlocked', name); NATIVE && NATIVE.achievement && NATIVE.achievement(id); } } if (n) St.unlock(got); }
function watch() {
  const now = performance.now(), dt = (now - lastTick) / 1000; lastTick = now;
  if (G && G.mode === 'play' && !G.modal && !document.hidden) playT += Math.min(dt, 2);
  if (!G || !G.save) return;
  if (G.save.hero) intro();
  const b = G.save.vale2 && +G.save.vale2.boss || 0; if (bossSeen == null) bossSeen = b; else if (b > bossSeen) { bossSeen = b; setTimeout(ending, 5000); }
  if (!$('dvPause') && TOUCH && started) $('dvPauseBtn').style.display = G.mode === 'play' && !G.modal ? '' : 'none';
}
setInterval(() => { watch(); }, 500);
setInterval(() => { if (started) { writeMeta(); unlockCheck(); } }, 5000);
// pause when the app goes to the background (mobile) or the window is hidden; audio sleeps with it
document.addEventListener('visibilitychange', () => { const SF = SFX; if (document.hidden) { if (started && G && G.mode === 'play' && !G.modal) pause(); try { G && G.persist && G.persist(); writeMeta(); } catch (e) { } SF && SF.suspendAudio && SF.suspendAudio(true); } else SF && SF.suspendAudio && SF.suspendAudio(false); });
document.addEventListener('pause', () => { if (started && G && !G.modal) pause(); try { G.persist(); writeMeta(); } catch (e) { } });   // Capacitor/Cordova
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement || !started || !G) return; setTimeout(() => { if (G.mode === 'play' && !G.modal && !stack.length && document.hasFocus() && Date.now() - lastPadUse > 1500) pause(); }, 160); });
let lastPadUse = 0;
// Capacitor (Android / iOS): hardware back = Esc (close a menu, else pause), pause + save when the app goes to the background
if (CAP && CAP.Plugins && CAP.Plugins.App) { try { CAP.Plugins.App.addListener('backButton', () => { if (!onEscape() && !started) quit(); }); CAP.Plugins.App.addListener('appStateChange', st => { if (!st.isActive) { if (started && G && G.mode === 'play' && !G.modal) pause(); try { G.persist(); writeMeta(); } catch (e) { } SFX && SFX.suspendAudio && SFX.suspendAudio(true); } else SFX && SFX.suspendAudio && SFX.suspendAudio(false); }); } catch (e) { } }

// ------------------------------------------------------------------ boot the game into a slot
const pad = createPad({ getG: () => G, settings: () => S, onStart: () => pause(),
  uiRoot: () => { if (stack.length) return topOv(); if (!G || !G.ready) return null; if (G.mode === 'create' || G.modal) return $('ovs'); return null; } });
async function start(n, fresh) {
  slot = n; started = true; sessionStorage.setItem('dvResume', String(n));
  while (stack.length) { const o = stack.pop(); o.remove(); }
  document.body.classList.remove('dv-title-on');
  const m = St.meta(n);
  if (fresh || !m) St.setMeta(n, { created: Date.now(), last: Date.now(), played: 0 });
  // resume where the hero was: Dawnmere (?world=1) or the ruin
  const u = new URL(location.href); for (const k of ['world', 'entry', 'poi', 'tut', 'tier']) u.searchParams.delete(k);
  if (!fresh && m && m.realm === 'world') u.searchParams.set('world', '1');
  history.replaceState(null, '', u.pathname + u.search);
  window.__rpgHost = { store: St.slotStorage(n), tier: S.quality === 'auto' ? null : S.quality, offline: true, foePath: true,
    exit: () => stairCamp(), leave: () => quitToTitle(), settings: () => settingsMenu(), input: (inp, cam, dt) => { if (pad.state().mode === 'pad') lastPadUse = Date.now(); pad.drive(inp, cam, dt); } };
  SFX = await import('../sfx.js');
  await import('../game.js');
  G = window.__ruinG;
  const t0 = performance.now(); while (!G.ready && performance.now() - t0 < 120000) await new Promise(r => setTimeout(r, 100));
  apply();
  if (TOUCH) { const b = document.createElement('div'); b.id = 'dvPauseBtn'; b.className = 'tb'; b.textContent = '⏸'; b.onclick = () => pause(); document.body.appendChild(b); }
  writeMeta();
}

// fps counter
{ const e = document.createElement('div'); e.id = 'dvFps'; e.style.display = S.fps ? '' : 'none'; document.body.appendChild(e); let n = 0, t = performance.now(); const f = () => { n++; const now = performance.now(); if (now - t > 1000) { e.textContent = Math.round(n * 1000 / (now - t)) + ' fps'; n = 0; t = now; } requestAnimationFrame(f); }; requestAnimationFrame(f); }
// portrait phones: ask to rotate (the game is landscape)
if (TOUCH) { const r = document.createElement('div'); r.id = 'dvRotate'; r.innerHTML = '<div>↻</div><p>Turn your device sideways to play</p>'; document.body.appendChild(r); }
if (NATIVE && S.fullscreen) NATIVE.setFullscreen(true);
window.__dvShell = { start, pause, settingsMenu, stairCamp, ending, title, state: () => ({ slot, started, stack: stack.map(o => o.id), pad: pad.state(), settings: S }), pad };

const resume = +sessionStorage.getItem('dvResume') || +Q.get('slot') || 0;
if (resume && St.hasSave(resume)) start(resume); else { sessionStorage.removeItem('dvResume'); title(); }
