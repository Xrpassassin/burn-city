# Orbital Frontier

Board CB1 at the BURN City airport pad, choose **Fly to space**, then use the Orbital Frontier destination dropdown. The flight controller, camera, renderer, ISS, Meme Planet, and Earth return are the existing city systems. No alternate site, wallet, or server service is required. Use `?spacegame=0` to fly in the previous open-space mode; `?roam=0` still keeps CB1 in the atmosphere.

## First sortie

1. Pick **Cinder Gate**, then **Assist flight**. After the assist brakes, choose **Dock & trade**.
2. At the **Cantina**, hire a rookie. Rook Sato is a 70-credit interceptor. Undock and select **Iron Drift**. Assist in, use **Mine ore**, then return to a station to sell it. The **Mine** order helps cut ore and lets the wing earn mining XP.
3. Choose an **Engage** or **Defend** order for combat. Head for the Cinder Drifter, engage in range and steer toward the target for better accuracy. A successful fight awards credits and each contributing wing pilot earns XP. Dock to repair, then use **Wing** to train available skills. A first sortie unlocks the shared level-two skills; higher tiers branch by pilot role.
4. Regional prices differ. Compare buy and sell quotes before hauling: Cinder is a source of provisions, Helios pays for them and exports ore, and Veil trades in rarer supplies. Fit purchased drills, shields, boosters, weapons, and hulls in **Outfit**.

The first build has three ports, three mineable deposits, three hostile encounters, 28 trade/outfit items, six wing pilots, five wing orders and 11 training nodes. Credits and wing progression are browser-local single-player state. No account sync, multiplayer economy, real XRP, NFT, purchases, or payouts are involved.

## Source and scope

- The existing CB1 and ISS assets keep their [original attributions](../client/city-credits.html). The extension uses the project's existing [MIT-licensed Three.js](../client/vendor/three/LICENSE), with original procedural visual models for ships, asteroids and stations. No Galaxy on Fire or Mount & Blade assets or code are included.
- `client/space/pilot-market.mjs`: catalog, quote and cargo rules. `pilot-crew.mjs`: recruiting, orders, experience and skills. `pilot-sortie.mjs`: site positions, flight assist, interaction gating and arcade encounters. `pilot-game.mjs`: space-only world objects and HUD.
- `npm run test:orbital` runs model tests and the existing flight, ISS, and orbital regression tests.
- Current combat is a compact single-pilot arcade loop, with allies in formation and visible fire; no multiplayer, dynamic faction simulation or procgen galaxy. The three hull silhouettes and station meshes are small procedural assets intended for further art polish.
