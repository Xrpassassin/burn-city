# Chicken Run: preview and handoff

Start BURN City with `?roostpreview=1`, visit **The Roost** on the Blacktide pirate ship, and open **Chicken Run · 3D**. The separate **Chicken Training Yard** in The Roost trains your local practice bird.

- Run the 140 m course: dirt straight, tidewater canal, breakwater flight, and home straight. Running, swimming, and flying each improve the relevant section; stamina helps energy across terrain. Existing Running/Speed XP is retained.
- Your city avatar watches from the stands. The default race camera follows the bird. **View stands** switches to the spectator view. Leaving returns you to The Roost without moving your city player.
- Autopilot is the default, including on your bird. Birds evaluate rivals within reach, choose when to sprint, avoid or pursue rivals, and sometimes peck. Three labeled house bots fill the other lanes. Rival specialties change when they spend energy and which parts of the track they run best.
- Choose **Manual Mode** before starting to use arrow keys to change lanes, **Q / E** to peck and **Space** to sprint. Touch equivalents are onscreen. You can only hit an adjacent rival within reach. A stronger rival may counter. Pecks slow the bird briefly; there is no damage or elimination.
- Free and browser-local. This does not implement multiplayer, cross-device bird ownership or progress, real stakes, token use, cash prizes, or ranked leaderboards. Token purchases must not grant a racing advantage.

## Code and verification

- `client/js/chicken-run-core.mjs`: fixed-step seedable race simulation, terrain, racers, decisions, manual actions and finish order.
- `client/js/chicken-run.mjs`: Three.js course and local UI. Reuses the city renderer and CC0 Roost bird, creates a visual copy of the current spectator avatar, restores the city on exit. Original spectator and city camera never move.
- `client/js/roost-training*.mjs`: browser XP and separate running, swimming, and flying drills.
- Run `node --test client/js/chicken-run-core.test.mjs client/js/chicken-arena-core.test.mjs`. Also smoke-test from the playable pirate ship at desktop and phone sizes.

## Recommended next pass

1. Add proper swim strokes and flight flaps to the existing bird rig. The preview uses an animated run, a bobbing swim, and a gliding flight pose. Tune peck/counter animation readability and add optional clucks using the existing Roost audio preference.
2. Add a curved course and clearer visible lane/rival feedback, then playtest energy, peck cooldown, and counters on touch.
3. If expanding to actual ranked multiplayer, use a server-authoritative copy of the deterministic simulation, validate/replay inputs, require server-owned skill XP, and fill unused slots with labeled bots. Persist results once per race; keep ranked play free and rewards purely nonmonetary. Do not trust browser XP for ranked results.
