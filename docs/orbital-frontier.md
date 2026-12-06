# Orbital Frontier

Board CB1 at the BURN City airport pad, choose **Fly to space**, then use the Orbital Frontier destination dropdown. The flight controller, camera, renderer, ISS, Meme Planet, and Earth return are the existing city systems. No alternate site, wallet, or server service is required. Use `?spacegame=0` to fly in the previous open-space mode; `?roam=0` still keeps CB1 in the atmosphere.

## First sortie

1. Pick **Cinder Gate**, then **Assist flight**. After the assist brakes, choose **Dock & disembark**. Walk with WASD or the on-screen stick. Drag to look around, and use F or the action button at a numbered station service. The map highlights your current room.
2. At the **Cantina**, hire a rookie. Rook Sato is a 70-credit interceptor. Walk back to your airlock to board, then select **Iron Drift**. Assist in until the ship stops nose-on. Choose **Anchor drill**, steer the reticle inside the safe ring, and retract with the ore. Return to a station to sell it. The **Mine** order helps cut ore and lets the wing earn mining XP.
3. Choose an **Engage** or **Defend** order for combat. Head for the Cinder Drifter, engage in range and steer toward the target for better accuracy. A successful fight awards credits and each contributing wing pilot earns XP. Dock to repair, then visit the **Wing Office** to train available skills. A first sortie unlocks the shared level-two skills; higher tiers branch by pilot role.
4. Regional prices differ. Compare buy and sell quotes before hauling: Cinder is a source of provisions, Helios pays for them and exports ore, and Veil trades in rarer supplies. Fit purchased drills, shields, boosters, weapons, and hulls in **Outfit**.

The first build has three ports, three mineable deposits, three hostile encounters, 29 trade/outfit items, six wing pilots, five wing orders and 11 training nodes. Credits and wing progression are browser-local single-player state. No account sync, multiplayer economy, real XRP, NFT, purchases, or payouts are involved.

## Core drilling

Iron Drift is forgiving. Cobalt and iridium produce stronger drift and tighter deep seams. Slow down and face the rock to anchor; Assist flight can make the approach. On desktop steer with WASD or the arrow keys, or drag in the scope. On touch, drag inside the scope to counter the drift. The safe ring narrows as you cut deeper. Steer back into the ring if stability starts falling. Retracting early keeps the loose ore that fits in your hold; fracturing the rock loses loose ore from that attempt, not cargo you already stowed. A clean finish in cobalt or iridium can yield an intact core. Helios Refinery offers the highest price for cores; you cannot buy them at a station.

Better drills widen the safe area and cut faster. Give your wing the **Mine** order for extra drill stability, faster cutting, and pilot XP when you bring in ore. Mining is ship-based and single-player. This is original code and art, using only the gameplay idea of piloting a drifting drill.

## Station decks

Cinder Gate has a central concourse and convoy gallery. Helios Refinery has an industrial bridge layout above the processing belt, and Veil Outpost is a split-wing patrol hub. All three have physical Exchange, Outfit, Cantina, Wing Office, and observation areas. The observation log hints at that port's trade or equipment specialties. The markets are unchanged; visiting their counter opens the existing interface, and closing it puts you back at that spot. The airlock boards your ship and hands you back to the existing flight view. `?stationwalk=0` restores the direct dock menu for compatibility.

## Source and scope

- The existing CB1 and ISS assets keep their [original attributions](../client/city-credits.html). The extension uses the project's existing [MIT-licensed Three.js](../client/vendor/three/LICENSE), with original procedural visual models for ships, asteroids and stations. The decks reuse already bundled chairs, tables, desks, and plants from [Kenney’s CC0 Furniture Kit](https://kenney.nl/assets/furniture-kit). Their [license and provenance](../client/assets/estates-kit/ATTRIBUTION.md) remain in the repository. No Galaxy on Fire or Mount & Blade assets or code are included.
- `client/space/pilot-market.mjs`: catalog, quote and cargo rules. `pilot-crew.mjs`: recruiting, orders, experience and skills. `pilot-sortie.mjs`: site positions, flight assist, interaction gating and arcade encounters. `pilot-game.mjs`: space-only world objects and HUD. `pilot-station-core.mjs`: interior plans, walls, and counter interactions; `pilot-station.mjs`: station view, controls, map and furnishings. `pilot-drill.mjs` and `pilot-drill-core.mjs`: drill scope, touch/keyboard controls, alignment, depth, stability and settlement.
- `npm run test:orbital` runs model tests and the existing flight, ISS, and orbital regression tests.
- Current combat is a compact single-pilot arcade loop, with allies in formation and visible fire; no multiplayer, dynamic faction simulation or procgen galaxy. The three hull silhouettes and station meshes are small procedural assets intended for further art polish.

## Space War layer

Real-time dogfights and a hireable squadron sit on top of the frontier (see HANDOFF "Space War"). Dock at the ISS for the Hangar, Tavern and Squadron sheets; pirates patrol Iron Drift, the belt, the Veil and the Moon. `?spacewar=0` restores the frontier exactly as described above.
