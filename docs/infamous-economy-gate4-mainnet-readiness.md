# INFAMOUS economy — Gate 4: mainnet production wiring and readiness

Status: **wired, read-only, OFF by default.** Gate 4 adds the mainnet adapter, kill switches, custody checks, reconciliation and a read-only status endpoint.
It does **not** enable real purchases, burns, LP locks or reward payouts. Nothing in this gate signs or submits a transaction.
Live mainnet spends stay disabled until explicit activation approval from the user.

See [infamous-economy.md](infamous-economy.md) (Gates 1–2) and [infamous-economy-gate3-testnet-proof.md](infamous-economy-gate3-testnet-proof.md) (Gate 3).

## What was added

- `server/infamous-economy-mainnet.js` — mainnet adapter (read-only).
  - **Activation flags.** Mainnet mode needs `INFAMOUS_ECONOMY=1` **and** `INFAMOUS_ECONOMY_MAINNET=1`. Each capability has its own opt-in:
    `INFAMOUS_ECONOMY_QUOTES_ENABLED`, `INFAMOUS_ECONOMY_PURCHASES_ENABLED`, `INFAMOUS_ECONOMY_LP_LOCK_ENABLED`, `INFAMOUS_ECONOMY_REWARDS_ENABLED`. All are off unless set to `1`.
  - **Kill switches.** `INFAMOUS_ECONOMY_KILL_SWITCH=1` is the master halt. There is also a runtime kill switch stored in `ie_mn_killswitch` that survives restarts
    (operator function `setRuntimeKillSwitch`; no HTTP route can toggle it). Either one suspends quotes, new purchase intents and reward claims.
    Reconciliation and read-only status stay available.
  - **Storage.** Its own SQLite file, `DATA_DIR/infamous-economy-mainnet.db`, with `ie_mn_*` tables. It refuses to open `shop.db`, `infamous-economy.db` or
    `infamous-economy-testnet.db`.
  - **RPC allowlist.** Mainnet HTTPS hosts only: `xrplcluster.com`, `s1.ripple.com`, `s2.ripple.com`, `s2-clio.ripple.com`. Testnet, devnet and altnet hosts are refused.
  - **Asset guardrails** for the exact BURN/XRP and FUSE/XRP pools, using `amm_info`, issuer `account_info`, `ledger` and `book_offers`:
    - the pool must exist and hold the exact currency and issuer
    - minimum depth: 500 XRP and 100,000 tokens
    - AMM trading fee at most 1%
    - order-book spread at most 200 bps, and book mid vs AMM spot deviation at most 300 bps, when both book sides exist
    - validated ledger no older than 120 s
    - issuer `TransferRate` must be exactly 1,000,000,000; a transfer fee above 0% auto-suspends that token for the direct pilot
    - GlobalFreeze, RequireAuth and AllowTrustLineClawback each suspend the token
    - pool reserves are priced with exact integer math at 1e-15, so reserves with more than 6 decimals (mainnet FUSE) are read exactly
  - **Quotes.** A conservative inverse XRP-equivalent quote: the AMM spot is haircut by the AMM trading fee, and the result is rounded up once to a 10-quantum lot,
    so the 90/10 split is exact. Quotes are refused for any suspended asset.
  - **Custody validator.** Checks the store receipt wallet (`INFAMOUS_ECONOMY_STORE_WALLET`), the LP locker wallet (`INFAMOUS_ECONOMY_LP_LOCKER_WALLET`) and the
    pre-funded BURN reward reserve wallet (`INFAMOUS_ECONOMY_REWARD_RESERVE_WALLET`). It rejects missing or malformed addresses, overlap between the three roles,
    and overlap with the Estates/Burn City treasury `rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb`, the legacy wallet `rpUaH8G4H1o1np8YBDHZMHGYJwyoR6EgST`, the BURN and FUSE issuers,
    ACCOUNT_ONE, and any address in `INFAMOUS_ECONOMY_LEGACY_WALLETS`.
    `lpLock` readiness also needs on-ledger proof that the locker is blackholed: `lsfDisableMaster`, `RegularKey` = `rrrrrrrrrrrrrrrrrrrrBZbvji`, and no signer list.
  - **Reconciliation.** Per asset, it reports gross received, the 90% burn obligation vs validated burns, the 10% AMM obligation vs LP received and locked,
    the quarantined count, and the reward reserve funded / booked / paid. Receipts that are not exact 10-quantum lots, or are marked invalid, are quarantined.
  - **Actions** (`createMainnetQuote`, `createPurchaseIntent`, `claimReward`) only record intents or bookings after every gate passes. There is no signing, submission,
    auto-burn, auto-lock or auto-payout code path.
- `GET /api/infamous-economy/mainnet` — read-only status: mode, flags, kill-switch state, readiness per capability, custody, LP locker proof, per-asset eligibility
  and reconciliation totals. It is available when `INFAMOUS_ECONOMY=1` (otherwise 404, like the other economy routes). POST returns 405. Live inspection is cached for 30 s
  and only runs when mainnet mode is on.
- `client/js/infamous-economy.mjs` — when the existing stores panel is opened, it shows one read-only line: mainnet paused, kill switch, or partially enabled,
  plus any suspended assets. Nothing is added to the page otherwise, and the HUD layout is unchanged.
- `scripts/infamous-economy-mainnet-preflight.mjs` — read-only live preflight. It only calls `server_info`, `ledger`, `amm_info`, `account_info` and `book_offers`,
  and refuses any other method. It uses no secrets and writes no DB. Run it with `node scripts/infamous-economy-mainnet-preflight.mjs`.
- `server/infamous-economy-mainnet.test.js` — offline tests with a mock RPC, wired into `npm test` (via `test:hardening`).

## Catalog update (user request, Dec 23)

XRP-equivalent reference targets, priced inversely in BURN/FUSE at quote time:

| Tier | Item | Store | XRP-equiv |
|---|---|---|---|
| Everyday | Energy-cell pack (ammo) | Ammo depot | 0.02 |
| Everyday | Frag grenade pack (3) | Grenade supply | 0.03 |
| Everyday | Body armor vest | Armor depot | 0.05 |
| Everyday | Energy shield | Shield outfitter | 0.08 |
| Standard | Pulse sidearm | Weapon shop | 0.15 |
| Standard | Ember carbine | Weapon shop | 0.40 |
| Vehicle | Ranger bike (new) | Vehicle showroom | 1.00 |
| Vehicle | Comet hatchback | Vehicle showroom | 1.50 |
| Vehicle | Ember sedan | Vehicle showroom | 2.50 |
| Vehicle | Mesa SUV | Vehicle showroom | 3.50 |
| Vehicle | Forge pickup | Vehicle showroom | 5.00 |
| Vehicle | Titan hauler (new) | Vehicle showroom | 7.50 |
| Special | Overdrive core (new) | Special items | 8.00 |
| Special | Phantom cloak (new) | Special items | 10.00 |
| Prestige | Nova sci-fi tank (new) | Vehicle showroom | 15.00 |
| Prestige | Heavy mech (new) | Vehicle showroom | 25.00 |
| Prestige | Assault mech (new) | Vehicle showroom | 40.00 |

These are simulation tiers for review, not live offers. 3D models and gameplay for the new items are handled separately.

## Live read-only mainnet preflight (Dec 23, 2026, 9:54 PM ET)

RPC `https://xrplcluster.com/`, network_id 0 (mainnet), validated ledger 109197375. Transactions submitted: 0.

Verified token facts from this repository (`server/wallet-city-refresh.js`, `server/config.js`):
BURN = `rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd` / `4255524E00000000000000000000000000000000`;
FUSE = `rwVxHQwjSsETPdXPzqCzMgipUqZxH2mNXt` / `4655534500000000000000000000000000000000`.

| Check | BURN/XRP | FUSE/XRP |
|---|---|---|
| AMM account | `r9weajFYoHv23cMdTWUXs5rwdR8sMR93mB` | `r31Fy8nBfMLx5Nnhx7kAGKYFZKYsaUUzVe` |
| XRP reserve | 20,807.247956 XRP | **89.368853 XRP** |
| Token reserve | 5,465,405,491,580.372 BURN | 46,642.0571257827 FUSE |
| AMM trading fee | 52 (0.052%) | 570 (0.57%) |
| Spot / conservative price | 0.000000003807 / 0.000000003805 XRP | 0.001916057277 / 0.001905135751 XRP |
| Order-book spread / deviation | **5,808 bps** / 28 bps (best ask ≈0.16 XRP deep; best bid ≈188.6 XRP) | no order book |
| Issuer TransferRate | 1,000,000,000 (0% fee) | 1,000,000,000 (0% fee) |
| GlobalFreeze / RequireAuth / Clawback | no / no / no | no / no / no |
| Ledger age | 8 s | 8 s |
| Eligible for direct pilot | **NO — `wide_spread`** | **NO — `illiquid_pool`** (below 500 XRP depth) |

Sample indicative sidearm quote (0.15 XRP-equivalent), **not offered** because both assets are suspended:
- BURN: 39,421,813.40342 BURN, split into 90% = 35,479,632.063078 and 10% = 3,942,181.340342
- FUSE: 78.73455 FUSE, split into 90% = 70.861095 and 10% = 7.873455

Configured custody wallets: none yet. All three roles report `address_missing`.

**Conclusion:** neither BURN nor FUSE is eligible for live direct-pilot quotes under the current conservative policy. The system fails closed, which is the intended behavior.

## Activation checklist (all items need explicit user approval)

1. **Custody addresses.** The user supplies three dedicated new wallets: store receipt, LP locker, and pre-funded BURN reward reserve. None may overlap the Estates/treasury or legacy wallets.
2. **LP locker blackhole.** The locker must show `asfDisableMaster`, RegularKey = ACCOUNT_ONE and no signer list on mainnet before `lpLock` can be ready. This is an irreversible mainnet action and needs separate approval.
3. **Reward reserve funding.** The user decides the BURN amount and funds the reserve manually.
4. **BURN spread policy.** Decide whether the wide order-book spread (about 58%) should suspend BURN, or whether the policy should rely on AMM depth and the AMM fee, given the AMM holds about 20.8k XRP. Changing the threshold is a policy decision.
5. **FUSE depth.** The FUSE/XRP pool holds about 89 XRP, below the 500 XRP minimum. Either keep FUSE suspended or approve a different minimum depth.
6. **Review sign-off.** Independent review of sales, refunds, custody, permanent lock and rewards is complete (Gate 4 of the brief).
7. **Flags, in order, each approved separately:** `INFAMOUS_ECONOMY=1` + `INFAMOUS_ECONOMY_MAINNET=1`, then `INFAMOUS_ECONOMY_QUOTES_ENABLED=1`, then `INFAMOUS_ECONOMY_PURCHASES_ENABLED=1`,
   then `INFAMOUS_ECONOMY_LP_LOCK_ENABLED=1`, then `INFAMOUS_ECONOMY_REWARDS_ENABLED=1`. Keep `INFAMOUS_ECONOMY_KILL_SWITCH` ready to halt instantly.
8. Even with every flag on, execution (signing/submission of burns, LP deposits, locks and payouts) is **not implemented** in this gate. It needs its own reviewed change.

## Gate 4B: live mainnet execution (Dec 24, 2026)

Status: **implemented, OFF by default.** Every route below needs `INFAMOUS_ECONOMY=1` + `INFAMOUS_ECONOMY_MAINNET=1`, its own capability flag,
and both kill switches released. No mainnet transaction was submitted while building or testing this change.

### Policy decisions applied (user, Dec 24)

- **BURN is priced off the BURN/XRP AMM pool only** (~20.8k XRP deep). The thin BURN order book is reported (spread / deviation as notes) but never suspends BURN.
  Unchanged BURN guardrails: AMM depth >= 500 XRP and >= 100,000 BURN, AMM fee <= 1%, issuer TransferRate = 1,000,000,000,
  no GlobalFreeze / RequireAuth / AllowTrustLineClawback, validated ledger <= 120 s old.
- **FUSE minimum pool depth is 50 XRP and 10,000 FUSE** (live pool ~89 XRP / ~46.6k FUSE). FUSE keeps the order-book spread/deviation guard when both book sides exist.
- Per-asset floors live in `ASSET_POLICY` in `server/infamous-economy-mainnet.js` and are reported in status as `assetPolicy`.

### Custody modes

| Mode | Flags | Store receipts | Reward payouts | 10% LP |
|---|---|---|---|---|
| Dedicated wallets | (default) | `INFAMOUS_ECONOMY_STORE_WALLET` (new wallet) | `INFAMOUS_ECONOMY_REWARD_RESERVE_WALLET` (new wallet) | sent to blackholed `INFAMOUS_ECONOMY_LP_LOCKER_WALLET` |
| Shared treasury, dedicated locker | `INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY=1` | `rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb` allowed | `rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb` allowed | sent to a separate blackholed locker |
| Shared treasury, LP held in treasury (user decision t631u) | `INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY=1` + `INFAMOUS_ECONOMY_LP_HOLD_IN_TREASURY=1` | `rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb` | `rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb` | minted LP stays in the store wallet; no locker transfer, no blackhole proof |

Safety rails:
- `rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb` is **never** accepted as `INFAMOUS_ECONOMY_LP_LOCKER_WALLET`, in any mode, so the Estates treasury can never be blackholed.
- In shared-treasury mode the store and reward reserve may be the same treasury address; no other overlap is allowed, and the legacy wallet, issuers and ACCOUNT_ONE stay rejected.
- INFAMOUS mainnet intents use **DestinationTags 800000000–899999999**. Other products paying the treasury draw tags from the full 32-bit range, so an INFAMOUS receipt
  is additionally bound to the exact BURN/FUSE issued asset, issuer, exact quoted amount and a one-time intent; XRP payments from other products can never match.

### Signing secrets (Fly secrets; never logged, stored in SQLite, or returned by HTTP)

- `INFAMOUS_ECONOMY_STORE_SEED` — signs the 90% burn, the 10% AMMDeposit and (locker mode) the LP lock from the store wallet.
- `INFAMOUS_ECONOMY_REWARD_RESERVE_SEED` — signs BURN reward payouts from the reward reserve.
- Shared-treasury fallback: when `INFAMOUS_ECONOMY_ALLOW_SHARED_TREASURY=1` and the role wallet is `rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb`,
  an unset role seed falls back to the existing `TREASURY_SEED`.
- A seed is used only if it derives exactly the configured wallet address for that role; otherwise settlement is deferred (`store_seed_address_mismatch`).
- If no seed is configured, verified purchases are still awarded and the 90/10 obligations are recorded for later settlement.

### Endpoints

- `POST /api/infamous-economy/mainnet/quote` `{session, sku, symbol}` — needs `INFAMOUS_ECONOMY_QUOTES_ENABLED=1`. Returns the exact 10-quantum-lot BURN/FUSE quote.
- `POST /api/infamous-economy/mainnet/intent` `{session, quoteId}` — needs `INFAMOUS_ECONOMY_PURCHASES_ENABLED=1`. Returns the intent with a unique DestinationTag,
  exact amount, currency, issuer, destination (store wallet), 15-minute expiry, and a Xaman sign request when `XAMAN_API_KEY` / `XAMAN_API_SECRET` are configured.
- `POST /api/infamous-economy/mainnet/verify` `{session, intentId, txHash}` — checks the validated mainnet `tx`: validated, `tesSUCCESS`, `Payment`,
  destination = store wallet, DestinationTag = intent tag (inside the INFAMOUS range), exact currency + issuer, `delivered_amount` = quoted amount, no partial-payment flag/paths.
  Mismatches are quarantined in `ie_mn_receipts` / `ie_mn_hash_claims` and never awarded. A verified receipt settles the intent once and awards the item
  (`ie_mn_awards`). Replaying the same intent + hash returns the same result without awarding again or resubmitting completed steps; a hash already used is rejected.
  Then, if `INFAMOUS_ECONOMY_LP_LOCK_ENABLED=1` and a matching store signer exists: 90% burn `Payment` to the exact issuer, 10% single-asset `AMMDeposit`
  (`tfSingleAsset`) into the exact BURN/XRP or FUSE/XRP pool, then (locker mode only, after on-ledger blackhole proof) LP `Payment` to the locker.
  Each validated hash is recorded in `ie_mn_settlements` and `ie_mn_receipts`.
- `POST /api/infamous-economy/mainnet/reward` `{session, run, recipient}` — needs `INFAMOUS_ECONOMY_REWARDS_ENABLED=1`. The job run must be completed on the server
  for that session. Reward: delivery 1 BURN, salvage 2 BURN. Caps: `INFAMOUS_ECONOMY_REWARD_MAX_PER_TX_BURN` (default 10) and
  `INFAMOUS_ECONOMY_REWARD_DAILY_CAP_BURN` (default 50, UTC day). One payout per job run. Pays only from a funded reserve balance (`ie_mn_reward_reserve.funded_quanta`
  is operator-set; the reserve also needs the BURN on ledger).
- `POST /api/infamous-economy/mainnet/awards` `{session}` — lists items awarded to that session from verified mainnet purchases.

The client panel (`client/js/infamous-economy.mjs`) switches a store tab to live BURN/FUSE purchase (quote, payment instructions, optional Xaman link, tx hash verify)
only when `/api/infamous-economy/mainnet` reports `readiness.purchases`. Otherwise the panel is unchanged.
