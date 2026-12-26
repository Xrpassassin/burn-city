// Build-time overlay for the standalone "Ithren: Dawnmere Vale" build.
// The live game (client/undercroft) is copied as-is and these small, exact text patches are applied to the COPY only:
// no crypto/City links, no Burn City branding, an offline save-slot store, and host hooks the standalone shell drives.
// Every `find` must match exactly `count` times (default 1) or the build fails loudly, so drift in the live code is caught
// by `node standalone/dawnmere/test/patches.test.mjs` (CI: .github/workflows/dawnmere-standalone.yml).
// The live game never sees any of this: with no window.__rpgHost the hooks are inert.

export const PATCHES = [
  // ---------------------------------------------------------------- game.js
  { file: 'undercroft/game.js', find: "import { returnToOrigin } from '../js/planet-entry-policy.mjs';\n", replace: '' },
  { file: 'undercroft/game.js', find: "location.href = returnToOrigin(location.href, ENTRY.back === 'vale' && G.realm === 'world' ? 'vale' : 'ruin');", replace: "location.replace('./index.html');" },
  { file: 'undercroft/game.js', find: "// The Ruin of Vael Ithren: an original third-person action RPG slice beneath BURN City (entered from the Ember Crossroads).",
    replace: "// Ithren: Dawnmere Vale. An original third-person action RPG (standalone build)." },
  { file: 'undercroft/game.js', find: "const Q = new URLSearchParams(location.search), TEST = Q.has('ugtest');",
    replace: "const HOST = window.__rpgHost || null;   // standalone shell (title, save slots, settings, pause); null in the live game\nconst Q = new URLSearchParams(location.search), TEST = Q.has('ugtest');" },
  { file: 'undercroft/game.js', find: "const store = (() => { try { return window.localStorage; } catch (e) { return null; } })();",
    replace: "const store = (HOST && HOST.store) || (() => { try { return window.localStorage; } catch (e) { return null; } })();" },
  { file: 'undercroft/game.js', find: "function autoTier() { if (['low', 'medium', 'high'].includes(Q.get('tier'))) return Q.get('tier');",
    replace: "function autoTier() { if (HOST && HOST.tier) return HOST.tier; if (['low', 'medium', 'high'].includes(Q.get('tier'))) return Q.get('tier');" },
  { file: 'undercroft/game.js', find: "'Below the Ember Crossroads the pale builders", replace: "'Beneath the wardens\\u2019 stair the pale builders" },
  { file: 'undercroft/game.js', find: "Warden Ossia in the Ledger Hall is looking", replace: "Warden Ossia, at the top of the Ember Stair, is looking" },
  { file: 'undercroft/game.js', find: "const sites = [{ id: 'here', n: 'Dawnmere Waystone (here)' }, { id: 'crossroads', n: 'Ember Crossroads' }];",
    replace: "const sites = [{ id: 'here', n: 'Dawnmere Waystone (here)' }];" },
  { file: 'undercroft/game.js', find: "if (it.kind === 'exit') { if (Tut.canClimb(G.save)) climbOut(); else G.leave(); return; }",
    replace: "if (it.kind === 'exit') { if (HOST && HOST.exit) { inp.f = inp.r = 0; HOST.exit(); return; } if (Tut.canClimb(G.save)) climbOut(); else G.leave(); return; }" },
  { file: 'undercroft/game.js', find: "G.leave = () => { persist(); UI.banner('Climbing to the Ember Crossroads', '');",
    replace: "G.leave = () => { if (HOST && HOST.leave) { persist(); HOST.leave(); return; } persist(); UI.banner('Climbing the stair', '');" },
  { file: 'undercroft/game.js', find: " BF.drive(inp, cam, dt);",
    replace: " BF.drive(inp, cam, dt); if (HOST && HOST.input) HOST.input(inp, cam, dt);" },
  // the shell drives its own gamepad (shell/gamepad.js through HOST.input): the live game's lazy pad loader stays off
  { file: 'undercroft/browser-fit.mjs', find: "const PAD = Q.get('gamepad') !== '0';",
    replace: "const PAD = false;   // standalone: shell/gamepad.js drives the pad" },
  { file: 'undercroft/game.js', find: "if (TEST) Object.assign(G, { MM, R,",
    replace: "if (HOST) Object.assign(G, { host: HOST, getComposer: () => composer, climbOut, useWaystone, onLevel, toggleMute: G.toggleMute });\nif (TEST || HOST) Object.assign(G, { MM, R," },
  // enemies slide around town buildings instead of walking through them (footprints from vale-mmo.mjs)
  { file: 'undercroft/game.js', find: "G.minionCount = () =>",
    replace: "if (HOST && HOST.foePath !== false) G.foeSteer = (x0, z0, nx, nz, r) => { for (const f of MM.FOOTPRINTS) { const dx = nx - f.x, dz = nz - f.z, m = f.r + r; if (Math.abs(dx) > m || Math.abs(dz) > m) continue; const d = Math.hypot(dx, dz); if (d >= m) continue; const ux = d > 1e-6 ? dx / d : 1, uz = d > 1e-6 ? dz / d : 0, mx = nx - x0, mz = nz - z0, step = Math.hypot(mx, mz), s = (-uz * mx + ux * mz) >= 0 ? 1 : -1; nx = f.x + ux * m + -uz * s * step * .9; nz = f.z + uz * m + ux * s * step * .9; } return [nx, nz]; };\nG.minionCount = () =>" },
  // ---------------------------------------------------------------- actors.js
  { file: 'undercroft/actors.js', find: "tryMove(mx, mz) { const nx = this.x + mx, nz = this.z + mz;",
    replace: "tryMove(mx, mz) { let nx = this.x + mx, nz = this.z + mz; if (this.G.foeSteer && this.G.realm === 'world') [nx, nz] = this.G.foeSteer(this.x, this.z, nx, nz, (this.r || .5) + .15);" },
  // ---------------------------------------------------------------- ui.js
  { file: 'undercroft/ui.js', find: "Return to the Ember Crossroads</button>", replace: "Save and quit to title</button> <button class=\"btn dark\" id=\"oHost\">All settings…</button>" },
  { file: 'undercroft/ui.js', find: "Your hero, quests, opened chests and Ithren discoveries are kept in this device's local save (separate from Eternal Grind). Progression is not shared in multiplayer. No real-money rewards.",
    replace: "Your hero, quests and discoveries are kept in this save slot on this device. The game also saves on its own every few seconds." },
  { file: 'undercroft/ui.js', find: "Quests are taken and turned in at the Ember Crossroads: Warden Ossia in the Ledger Hall and Cinder-Scribe Varro in the Ossuary Chapel. Progress is saved on this device.",
    replace: "Warden Ossia and Cinder-Scribe Varro keep their camp at the top of the Ember Stair, at the ruin's entrance: take and hand in their tasks there." },
  { file: 'undercroft/ui.js', find: "$('oLeave').onclick = () => G.leave(); }",
    replace: "$('oLeave').onclick = () => G.leave(); const oh = $('oHost'); if (oh) oh.onclick = () => G.host && G.host.settings && G.host.settings(); }" },
  // ---------------------------------------------------------------- world.js / rpg-core.mjs wording
  { file: 'undercroft/world.js', find: "label: 'Stair to the Ember Crossroads'", replace: "label: 'Ember Stair (Warden Ossia\\u2019s camp)'" },
  { file: 'undercroft/rpg-core.mjs', find: "Bring the Heartstone to Warden Ossia in the Ledger Hall.", replace: "Bring the Heartstone to Warden Ossia at the top of the Ember Stair." },
  { file: 'undercroft/rpg-core.mjs', find: "Return to Cinder-Scribe Varro in the Ossuary Chapel.", replace: "Return to Cinder-Scribe Varro at the top of the Ember Stair." },
  // ---------------------------------------------------------------- audio: master / music / sfx buses for the volume sliders
  { file: 'undercroft/sfx.js', find: "let AC = null, master = null, amb = null, muted = false, wet = null;",
    replace: "let AC = null, master = null, amb = null, muted = false, wet = null, sfxBus = null, musBus = null; const VOLS = { master: 1, music: 1, sfx: 1 };" },
  { file: 'undercroft/sfx.js', find: "master.gain.value = muted ? 0 : .6; master.connect(AC.destination); wetBus();",
    replace: "master.gain.value = muted ? 0 : .6 * VOLS.master; master.connect(AC.destination); sfxBus = AC.createGain(); sfxBus.gain.value = VOLS.sfx; sfxBus.connect(master); musBus = AC.createGain(); musBus.gain.value = VOLS.music; musBus.connect(master); wetBus();" },
  { file: 'undercroft/sfx.js', find: "x.connect(g); g.connect(master); }", replace: "x.connect(g); g.connect(sfxBus || master); }" },
  { file: 'undercroft/sfx.js', find: "lp.connect(g); g.connect(master); n.start();", replace: "lp.connect(g); g.connect(sfxBus || master); n.start();" },
  { file: 'undercroft/sfx.js', find: "og.connect(master); o.start();", replace: "og.connect(sfxBus || master); o.start();" },
  { file: 'undercroft/sfx.js', find: "export const audio = () => AC && master ? { AC, master, noise } : null;",
    replace: "export const audio = () => AC && master ? { AC, master, noise, music: musBus, sfx: sfxBus } : null;" },
  { file: 'undercroft/sfx.js', find: "export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : .6; }",
    replace: "export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : .6 * VOLS.master; }\nexport function setVolumes(v) { for (const k of ['master', 'music', 'sfx']) if (Number.isFinite(+v[k])) VOLS[k] = Math.max(0, Math.min(1, +v[k])); if (master) master.gain.value = muted ? 0 : .6 * VOLS.master; if (sfxBus) sfxBus.gain.value = VOLS.sfx; if (musBus) musBus.gain.value = VOLS.music; }\nexport const suspendAudio = on => { if (!AC) return; try { on ? AC.suspend() : AC.resume(); } catch (e) { } };" },
  { file: 'undercroft/soundscape.js', find: "// (explore / combat / inn / dungeon). All procedural WebAudio, original to BURN City: no sample files.",
    replace: "// (explore / combat / inn / dungeon). All procedural WebAudio, original work: no sample files." },
  { file: 'undercroft/soundscape.js', find: "bq.connect(g); g.connect(master); n.start(); return { n, bq, g }; };", replace: "bq.connect(g); g.connect(A.sfx || master); n.start(); return { n, bq, g }; };" },
  { file: 'undercroft/soundscape.js', find: "L.mus.connect(lp); lp.connect(master);", replace: "L.mus.connect(lp); lp.connect(A.music || master);" },
];

// The live multiplayer presence module talks to the Burn City server; the standalone ships this offline stand-in instead.
export const REPLACE_FILES = {
  'undercroft/cloud-save.mjs': `// Offline stand-in: the standalone build keeps its saves in its own save slots only.
export function attachCloud() { return null; }
`,
  'undercroft/ithren-net.js': `// Offline stand-in for the live game's presence module: the standalone build is single-player and never opens a socket.
export const IthrenNet = { peers: new Map(), connect() {}, disconnect() {}, state() { return { offline: true }; } };
`,
  'undercroft/vale-ai.js': `// Offline stand-in for free talk with the townsfolk: the standalone build has no server, so the talk view offers only the
// scripted small talk (vale-banter.mjs).
export const ValeAI = { off: true, available() { return Promise.resolve(false); }, async ask() { return { reply: null, ai: false, reason: 'offline' }; } };
`,
};

// Comment wording in the live code that names the City's economy (comments only; replaced everywhere it occurs).
export const SCRUB = [[/[Nn]othing here touches XRP or paid items\.?/g, 'Original work.']];

// Anything matching these in the shipped files fails the build (crypto, the City, network endpoints).
export const FORBIDDEN = [/\$BURN/, /xrpl/i, /\bXRP\b/, /wallet/i, /blockchain/i, /\bNFT/, /crypto(?!graph)/i, /burn[- ]?city/i, /fly\.dev/i, /xrpl\.to/i,
  /WebSocket\(/, /gemini/i, /\/api\//];

export function applyPatches(files, patches = PATCHES) {
  const errors = [];
  for (const p of patches) {
    const src = files.get(p.file);
    if (src == null) { errors.push(`${p.file}: file missing`); continue; }
    const n = src.split(p.find).length - 1, want = p.count || 1;
    if (n !== want) { errors.push(`${p.file}: expected ${want} match(es), found ${n}: ${p.find.slice(0, 90)}`); continue; }
    files.set(p.file, src.split(p.find).join(p.replace));
  }
  return errors;
}
