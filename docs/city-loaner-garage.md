# BURN City loaner garage (local preview)

Open the city with `?mode=explore&garage=preview`. **Loaner Garage** shows the four free demo classes: Comet hatchback, Ember sedan, Mesa SUV and Forge pickup. The traffic module parks them in eligible roadside bays near the normal arrival point (the catalog only shows ones that could park). Approach a car and press **E** or **USE**. Drive with **WASD**, arrows, or the usual phone stick; release to brake, then press **E / USE** to exit on a clear side. The garage can call your last-driven, unoccupied loaner to a clear curb within 28 m of you. The showroom reports distance and direction. It skips traffic, obstacles and nearby characters; if no bay is clear, the car stays put. Calling doesn’t repair condition or move other cars. The preview stays near downtown and is not available with classic traffic.

The city traffic renderer uses the same instanced geometry, paint and lights already present: no imported models, extra meshes, downloads or external model licensing. A hard contact with city geometry or a vehicle stops the driven car and dents its condition; high wear reduces top speed and acceleration, and 0% disables driving. The sedan is fastest, the hatchback accelerates and turns hardest, and the pickup has the most durable body. This is a game tuning model, not a vehicle simulator.

The demo is explicitly local. No server commands or collisions with avatars/NPCs, PvP, purchases, theft, minting, paid upgrades, networked vehicles, or saved ownership. Traffic enters as a local obstacle but is not damaged. Future market purchases and marked-NPC theft require server-side ownership/occupancy and transaction/design work. Seeing another player's driven car and initiating Wanted from theft must not be represented as shipped.

## Verification

```sh
node --test client/js/city-loaner-core.test.mjs client/js/traffic-core.test.mjs
python3 -m http.server 8054 --bind 127.0.0.1 --directory client
# In another shell with Playwright 1.56.1 / Chromium installed:
node scripts/city-loaners-browser.mjs http://127.0.0.1:8054
```
