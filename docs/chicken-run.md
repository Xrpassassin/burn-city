# Chicken Run: preview and handoff

Start BURN City with `?roostpreview=1`. Go to the **Chicken Run** sign on the lakefront and walk up the spectator ramp. You can watch the repeating house race from the physical stands with the NPC crowd or interact with the sign to start a local practice race. **The Roost → Chicken Run · 3D** is a second entrance. The separate **Chicken Training Yard** in The Roost trains your local practice bird.

- Run the 140 m oval: dirt straight, tidewater canal, breakwater flight, cargo-net climb, and home straight. Running, swimming, flying, and climbing each improve the relevant section; stamina helps energy across terrain. Existing Running/Speed XP is retained.
- Your city avatar watches from the stands. The default race camera follows the bird. **View stands** switches to the spectator view. Leaving restores the city view or The Roost depending on where you entered, without moving your city player.
- Autopilot is the default, including on your bird. Birds evaluate rivals within reach, choose when to sprint, avoid or pursue rivals, and sometimes peck. Rusty (Dockhand Nessa), Skipper (the Ember bartender), Crowbar (Blackbeard), and Mooncomb (Lookout Rook) are recurring NPC-owned chickens. Their appearance, trainer and specialty persist. Three race against the player; all four race in the public house exhibition. The waterfront board shows the house standings. These are fictional game ownership records, not wallet or player-owned birds.
- Choose **Manual Mode** before starting to use arrow keys to change lanes, **Q / E** to peck and **Space** to sprint. Touch equivalents are onscreen. You can only hit an adjacent rival within reach. A stronger rival may counter. Pecks slow the bird briefly; there is no damage or elimination.
- Free and browser-local. Everyone who walks up can watch the scheduled NPC-only house races. A personal practice race is still local, and other players do not see you or your owned bird compete in it. This does not implement multiplayer, cross-device bird ownership or progress, real stakes, token use, cash prizes, or ranked leaderboards. Token purchases must not grant a racing advantage.

## Code and verification

- `client/js/chicken-run-core.mjs`: fixed-step seedable race simulation, terrain, racers, decisions, manual actions and finish order.
- `client/js/chicken-run-oval-layout.mjs`: continuous lap and placement checks against shoreline, decks, buildings, and Blacktide boat collision.
- `client/js/chicken-run-oval.mjs` and `chicken-run-waterfront.mjs`: actual city track, walkable approach, stands, spectator NPCs and recurring house races. Stage primitives are batched and crowds are distance-culled.
- `client/js/chicken-run.mjs`: local UI and lightweight race view using the same venue geometry and city renderer, plus the existing CC0 Roost bird and a visual copy of the current player avatar. Original player and city camera stay put.
- `client/js/roost-training*.mjs`: browser XP and separate running, swimming, and flying drills.
- Run `node --test client/js/chicken-run-core.test.mjs client/js/chicken-run-oval-layout.test.mjs client/js/chicken-arena-core.test.mjs`. Also smoke-test from the playable pirate ship at desktop and phone sizes.

## Recommended next pass

1. Add proper swim strokes and flight flaps to the existing bird rig. The preview uses an animated run, a bobbing swim, and a gliding flight pose. Tune peck/counter animation readability and add optional clucks using the existing Roost audio preference.
2. Improve lane/rival feedback, then playtest energy, peck cooldown, and counters on touch.
3. If expanding to actual ranked multiplayer, use a server-authoritative copy of the deterministic simulation, validate/replay inputs, require server-owned skill XP, and fill unused slots with labeled bots. Persist results once per race; keep ranked play free and rewards purely nonmonetary. Do not trust browser XP for ranked results.


## Chicken Academy (Duck Life style, saved on the server)

Open it from **Games → Chicken Academy** (or `/chicken-academy.html`). Sign in with Xaman so your chicken is saved to your wallet.

- **Your chicken:** name, level and five stats (run, swim, fly, climb, stamina) saved in `account-sync.db` (table `chickens`).
- **Training:** four 14-second touch drills (Hurdle Sprint, Swim Lane, Flap & Glide, Wall Climb). The browser sends its tap log and the server re-judges it with the same rules (`client/js/chicken-drill-core.mjs`). A claimed score is never trusted. Each drill costs 1 energy, can't be finished early, and each drill id works once. Gains shrink as a stat grows.
- **Races:** four leagues (Bronze, Silver, Gold, Burn) with two practice races and a cup each. 1st place in the cup opens the next league. The result is a fixed function of saved stats, the course and up to six boost taps. There are no dice. Rivals are fixed AI birds; when another player has unlocked the league, their saved chicken (name, stats, hat only) races as a "ghost" rival. Live head-to-head races are not part of this release.
- **Seeds and shop:** seeds are a free soft currency earned by training and racing. They buy food (energy, a speed boost for the next race, a training boost) and cosmetic hats and gear. Prices are a per-currency map and `registerCurrency()` in `server/chicken-run-core.js` is the seam for adding another currency later. CHICKEN payments are a separate, flagged path (below).
- **Kill switch:** `CHICKEN_ACADEMY=0`.
- **Tests:** `node server/chicken-run.test.js` and `node scripts/chicken-academy-browser.mjs` (desktop + iPhone 13).
- **Credits:** all art is drawn procedurally on canvas. No third-party assets, models or audio were added.

## CHICKEN payments (flag CHICKEN_PAY, default off)

With CHICKEN_PAY=1 the shop gets a CHICKEN tab with small whole-number prices (server/chicken-pay.js, retune with CHICKEN_PRICE_SCALE).
- The player pays CHICKEN (hex 434849434B454E00000000000000000000000000, issuer rHiyGzWBVv9D6PgQhw3LZBV8Ef91pV4ux4) **straight to the issuer**, which burns 100% of it. Nothing goes to the treasury, no trustline is needed, and BURN City sends no XRP and makes no payout.
- Checkout makes a pending order with a unique DestinationTag and a Xaman payload. The item is credited only after the server reads the transaction from the ledger (shared server/xrpl-client.js lookupTx) and finds: validated, tesSUCCESS, Payment, Destination = issuer, DestinationTag = this order, sender = the signed-in wallet, delivered_amount = CHICKEN from that issuer and at least the price.
- One order credits once (SQLite order table, status flips pending to paid in one UPDATE). One transaction settles one order ever (UNIQUE tx plus the shared treasury-tx-claims table).
- Tests: node server/chicken-pay.test.js (valid, wrong currency, wrong issuer, short amount, unvalidated, replayed, and more).
