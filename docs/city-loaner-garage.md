# BURN City loaner garage (local preview)

Open the city with `?mode=explore&garage=preview`. **Loaner Garage** shows the eight free demo classes: Comet hatchback, Ember sedan, Mesa SUV, Forge pickup, Harbor cargo van, Metro taxi, Atlas box truck and Crosstown bus. The same shared preview runs in BURN City, Solara and Suiren; a city with fewer clear curb bays only lists vehicles it can park. The traffic module parks them in eligible roadside bays near the normal arrival point (the catalog only shows ones that could park). Approach a car and press **E** or **USE**. Drive with **WASD**, arrows, or the usual phone stick; release to brake, then press **E / USE** to exit on a clear side. The garage can call your last-driven, unoccupied loaner to a clear curb within 28 m of you. The showroom reports distance and direction. It skips traffic, obstacles and nearby characters; if no bay is clear, the car stays put. Calling doesn’t repair condition or move other cars. The preview stays near downtown and is not available with classic traffic. The Universe shortcut sits above phone driving controls instead of covering USE.

The city traffic renderer uses the same instanced geometry, paint and lights already present: no imported models, extra meshes, downloads or external model licensing. An impact uses approach speed and the contact surface's angle; traffic speed is factored in separately. Low-speed taps stop the car without damage, glancing sideswipes can slide along a clear surface, and driving up to the preview boundary never damages the car. Damage persists locally by nose, rear, right and left, with localized body distortion and shading, occasional darkened lamps, and short sparks from the existing light sprite batch. HUD states are intact, scuffed, damaged, critical and disabled. High wear reduces top speed and acceleration, and 0% disables driving. The hatchback turns most easily; the bus trades speed for durability and has a larger swept footprint. This is arcade vehicle handling, not a physical deformation or multi-body vehicle simulator.

The demo is explicitly local. No server commands or collisions with avatars/NPCs, PvP, purchases, theft, minting, paid upgrades, networked vehicles, or saved ownership. Traffic enters as a local obstacle but is not damaged. Future market purchases and marked-NPC theft require server-side ownership/occupancy and transaction/design work. Seeing another player's driven car and initiating Wanted from theft must not be represented as shipped.

## Verification

```sh
node --test client/js/city-loaner-core.test.mjs client/js/traffic-core.test.mjs
python3 -m http.server 8054 --bind 127.0.0.1 --directory client
# In another shell with Playwright 1.56.1 / Chromium installed:
node scripts/city-loaners-browser.mjs http://127.0.0.1:8054
```
