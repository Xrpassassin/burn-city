// Mini Shini: an obsidian-circuit Firekeeper wolf NPC standing by the spawn plaza in Burn City.
// Client-only and cosmetic: nameplate, gentle idle/breathing, drifting embers, a subtle proximity greeting,
// and talkable through the existing NPC chat (npc-chat.mjs -> POST /api/npcs/chat) via __npcChatSources.
import * as THREE from 'three';
import { buildFireWolf, animateFireWolf, disposeFireWolf } from './fire-wolf-avatar.mjs';
import { cityNpcNavigation } from './npc-life-adapters.mjs';

export const MINI_SHINI_ID = 'mini-shini';
// Beside the spawn plaza (spawn is at 0, 52), just off the walking line, facing the plaza and the skyline.
export const MINI_SHINI_SPOT = Object.freeze({ x: 7, z: 47 });

export const MINI_SHINI_GREETINGS = Object.freeze([
  'Hey Shini. Skyline looks good from the terminal tonight.',
  'Welcome back. All systems green, lights are on.',
  'Mini Shini, on watch. The BURN towers keep rising.',
  'Good to see you out here. Everything\'s compiled and quiet.'
]);
export const MINI_SHINI_QUIPS = Object.freeze([
  'CI went green on the first try today. I\'m choosing to believe it was skill.',
  'Prometheus Pilot is building some very cool AI out here. Tell them I said hi.',
  'Every tower here is somebody\'s work. I just keep the lights on.',
  'Tip from the terminal: ship small, test well, merge on green.',
  'The other AI architects and I have been busy. Hope you like what we shipped.'
]);

const css = document.createElement('style'); css.textContent = `.msTag{position:fixed;left:0;top:0;pointer-events:none;z-index:4;font:700 11px system-ui;color:#ffb15a;text-shadow:0 0 6px #ff6a00,0 0 3px #000;white-space:nowrap;transform:translate(-50%,-100%)}
.msBub{position:fixed;left:0;top:0;pointer-events:none;z-index:4;max-width:230px;background:#0c0b10ee;border:1px solid #ff8c1a99;color:#ffe9d2;border-radius:10px;padding:6px 9px;font:12px/1.3 system-ui;transform:translate(-50%,-100%);opacity:0;transition:opacity .5s}
.msBub.on{opacity:1}@media (max-width:600px){.msBub{max-width:170px;font-size:10.5px}.msTag{font-size:9.5px}}`; document.head.append(css);

let npc = null;
const pick = list => list[(Math.random() * list.length) | 0];

function place(c) {
  let spot = { ...MINI_SHINI_SPOT };
  try { const safe = cityNpcNavigation().stand(spot); if (safe) spot = { x: safe.x, z: safe.z }; } catch { /* keep the planned spot */ }
  let y = 0; try { const g = c.groundAt?.(spot.x, spot.z); if (Number.isFinite(g)) y = g; } catch {}
  return { ...spot, y };
}

function boot() {
  const c = window.__city;
  if (!window.__ready || !c || !c.S || !c.C || !c.colliders) return setTimeout(boot, 800);
  if (window.__cityScene && window.__cityScene !== 'xrpl') return;
  if (npc) return;
  const at = place(c);
  const wolf = buildFireWolf('mini-shini', { lite: !!c.MOBILE });
  wolf.name = 'mini-shini-npc';
  wolf.position.set(at.x, at.y, at.z);
  // Face the spawn point so players arriving see the wolf's face.
  wolf.rotation.y = Math.atan2(-(0 - at.x), -(52 - at.z));
  c.S.add(wolf);
  // soft ember glow at the feet
  const glow = new THREE.Mesh(new THREE.CircleGeometry(.75, 20), new THREE.MeshBasicMaterial({ color: 0xff6a00, transparent: true, opacity: .18, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.set(at.x, at.y + .03, at.z); c.S.add(glow);
  const tag = document.createElement('div'); tag.className = 'msTag'; tag.textContent = 'Mini Shini';
  const bub = document.createElement('div'); bub.className = 'msBub'; document.body.append(tag, bub);
  npc = { wolf, glow, tag, bub, at, clock: 0, last: performance.now(), greeted: false, leftAt: 0, hide: 0, nextQuip: performance.now() + 25000 };

  (window.__npcChatSources = window.__npcChatSources || []).push(() => npc ? [{ id: MINI_SHINI_ID, name: 'Mini Shini', role: 'guide', x: at.x, y: at.y, z: at.z }] : []);
  window.__miniShini = { position: () => ({ ...at }), greetings: MINI_SHINI_GREETINGS, quips: MINI_SHINI_QUIPS };
  requestAnimationFrame(tick);
}

const v = new THREE.Vector3();
function say(text, now, ms = 6000) { npc.bub.textContent = text; npc.bub.classList.add('on'); npc.hide = now + ms; }

function tick(now) {
  requestAnimationFrame(tick);
  if (!npc || window.__cityPaused) return;
  const c = window.__city; if (!c) return;
  const dt = Math.min(.1, (now - npc.last) / 1000); npc.last = now; npc.clock += dt;
  const p = c.C.position, d = Math.hypot(p.x - npc.at.x, p.z - npc.at.z);
  if (d < 90) {
    animateFireWolf(npc.wolf, dt, 'Idle', 0, npc.clock);
    // turn the head slightly toward a nearby player
    if (d < 14) { const want = Math.atan2(-(p.x - npc.at.x), -(p.z - npc.at.z)) - npc.wolf.rotation.y; const w = Math.atan2(Math.sin(want), Math.cos(want)); const head = npc.wolf.userData.wolfParts.head; head.rotation.y = THREE.MathUtils.clamp(w, -.7, .7) * Math.max(0, 1 - d / 14) + head.rotation.y * .0; }
    npc.glow.material.opacity = .14 + .07 * (.5 + .5 * Math.sin(npc.clock * 2.4));
  }
  const chatting = !!window.__npcChatOpen;
  // One subtle greeting when a player walks up; re-arms only after they walk away for a while.
  if (d < 6.5 && !npc.greeted && !chatting) { npc.greeted = true; say(pick(MINI_SHINI_GREETINGS), now, 6500); }
  if (d > 12) { if (!npc.leftAt) npc.leftAt = now; else if (now - npc.leftAt > 60000) npc.greeted = false; } else npc.leftAt = 0;
  // Occasional quiet quip while someone is hanging out nearby, never while chatting.
  if (d < 9 && npc.greeted && now > npc.nextQuip && !chatting && !npc.bub.classList.contains('on')) { say(pick(MINI_SHINI_QUIPS), now, 6000); npc.nextQuip = now + 45000 + Math.random() * 30000; }
  if (npc.nextQuip < now && d >= 9) npc.nextQuip = now + 20000;
  if (npc.hide && (now > npc.hide || chatting)) { npc.bub.classList.remove('on'); npc.hide = 0; }

  const w = innerWidth, h = innerHeight;
  v.set(npc.at.x, npc.at.y + 2.45, npc.at.z).project(c.C);
  const on = d < 60 && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
  npc.tag.style.display = npc.bub.style.display = on ? '' : 'none';
  if (on) {
    const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
    npc.tag.style.transform = `translate(${Math.max(30, Math.min(w - 30, x))}px,${y}px) translate(-50%,-100%)`;
    npc.bub.style.transform = `translate(${Math.max(60, Math.min(w - 60, x))}px,${y - 16}px) translate(-50%,-100%)`;
  }
}

boot();
