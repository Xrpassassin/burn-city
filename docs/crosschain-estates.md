# Cross-chain purchases (Sol City / Sui City)

Status: shipped dark. `CROSSCHAIN_ESTATES` (public routes + UI) and `CROSSCHAIN_ESTATES_ENGINE` (background conversions, burns, payouts) are **off by default**. XRPL estates, XRP prices, the XRPL shop, jetpack, Ember Bar, Roost feed, burn_owed and every XRPL payout are unchanged.

## What a Sol/Sui buyer gets
- **Estates** on that chain's own island (`client/data/xc-estate-islands.json`: Solara Estates Isle, Suiren Estates Isle, 9 plots each, tiers/prices/units from `estate-catalog.json`). Ownership shows only on the paying chain's island.
- **Everything else purchasable** (`products()` in `server/xc-estates.js`): shop cosmetics (32.2% burned as BURN, characters/emotes no burn), jetpack (3.22% burned as IMG), Ember Bar drinks and Roost feed (no burn). Ranked/arena entries and estate upgrades are **not** offered cross-chain yet (their prizes/payouts settle to XRPL accounts).
- **Paid skill games** (Zombie Survival, Light Cycles, Chicken Run, Chicken Fights; `CROSSCHAIN_GAMES`): entry buy-ins are XRP-denominated (0.2–5 XRP cross-chain) and quoted live in SOL/SUI. A confirmed entry is a one-time ticket (`useEntry` when the match starts, 24 h TTL, unused → `refund_due`). The game server reports standings with `settleMatch`; pots are per chain, game and buy-in, so prizes are paid from entries collected in the same token (never more than taken in). 3.22% of each buy-in is burned as BURN (same as XRPL ranked); the rest is the pot, minus a per-payout fee reserve, split 50/30/20 (or equally for team wins). Flagged matches wait for `POST /api/xc/admin/approve-match`. Prizes go out in SOL/SUI through the same capped, idempotent payout path (`prize:<match>:<rank>:<attempt>`, max 3 attempts, only after the previous send definitively failed). Software Factory wires the games into each city and calls `ticketOk` / `useEntry` / `settleMatch`.
- Prices: no hardcoded SOL/SUI. Each quote = item's XRP price × live NEAR Intents USD prices × (1 + 1.5% buffer), rounded up to 1e-5, plus a unique 1–9999 base-unit nonce. Quotes hold 10 minutes; the price list is indicative for 60 s.
- UI: `client/js/xc-shop.mjs` mounts only on Sol/Sui City when the server reports the flag on and the chain ready. Prices, totals, payout estimates, burn shares, exact amount, pay-to address, expiry countdown and confirmation are all in SOL/SUI. Bottom sheet on mobile, safe-area aware.

## Money flow
1. Buyer pays the exact quoted amount to the chain hot wallet (`SOL_HOT_ADDRESS` / `SUI_HOT_ADDRESS`, Fly secrets). Credited only after Solana `finalized` / Sui checkpointed SUCCESS, exactly one transfer of the exact amount; idempotent per (chain, txid) and per quote. Late or already-owned payments become `refund_due` (manual review).
2. 10% stays native (payout + gas float; `CROSSCHAIN_PAYOUT_FLOAT_BPS`). The rest converts to XRP through the swap adapter.
3. Estates: 1% reserve, the rest is front-funded from the treasury (bounded by the 50 XRP float) and fed into the existing v4 pipeline (mostly IMG/PLX) under a synthetic purchase id, so all v4 guards apply. Products: the burn share is queued after the native→XRP conversion is proven on XRPL, then burned in ≥1 XRP batches with the same tx shape as `server/burn.js`.
4. Pollux hourly receipts: after the existing 3.22% IMG burn, the cross-chain share of IMG/PLX LP is carved out (XRPL owners keep exactly what they had for their share), accrued per owner by units, and paid hourly in SOL/SUI above a minimum.

## Swap provider
- Primary: **NEAR Intents 1Click** (no account, SOL/SUI↔XRP both directions, ~0.4–1% all-in, ~2 XRP minimum, deposit-address flow with status + refunds).
- Fallback: **THORChain** (SOL↔XRP only; 7–10% at small sizes, so usually refused by the 3% cost guard).
- Rejected: SideShift (US blocked), Exolix (no pairs). xrpburn.com has no public API; XRPL steps stay behind our executor so they can later be pointed at it.
- Every quote is checked against the reference USD price; worse than `CROSSCHAIN_MAX_SWAP_COST_BPS` (300) is refused.

## Safety
| Limit | Default |
|---|---|
| SOL outflow | 0.25/hour, 1/day |
| SUI outflow | 25/hour, 100/day |
| XRP outflow (reverse conversions, burns) | 25/hour, 100/day |
| XRP float carried for price swings | 50 XRP |
| Payout minimum | 0.001 SOL / 0.02 SUI |
| Slippage | 1% |

- Idempotency keys on every payment, conversion, burn and payout (`payout:chain:owner:hourBucket`); one open payout per owner; tx id and raw tx are recorded before submit and resubmitted, never rebuilt, while pending.
- Every treasury XRPL tx goes through the estate executor `send()` (journaled in `estate_mp_txs`, known to watch.js) and `assertSafeXcXrplTx` (exact deposit-address payment or exact issuer burn only).
- Reconcile each tick: every credited payment has an owner or a sale, every owner has capital, on-chain balance ≥ ledger; any shortfall auto-kills.
- Kill switch: `CROSSCHAIN_ESTATES_KILL=1` or `xc_control`; the treasury pause also blocks the engine.

## Before public launch
Fund the hot wallets; chain-wallet sign-in so Sol/Sui buyers can use items in game; refund automation for `refund_due`; IMG-denominated Pollux receipts carve; ranked/upgrades cross-chain; turn on `CROSSCHAIN_ESTATES_ENGINE` first, then `CROSSCHAIN_ESTATES`, only with the owner's approval.
