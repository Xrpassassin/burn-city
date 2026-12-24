# INFAMOUS economy (Gates 1–2)

Gameplay simulation only. No wallet, signing, XRPL calls, real BURN/FUSE payments, burns, AMM deposits, LP locks or reward payouts. Nothing here touches Estates.

## Gate 1: offline synthetic model
`server/infamous-economy-model.js` is a synthetic SQLite model of the economy rules:
- Each item has a server-set XRP-equivalent target in drops. The token amount is the inverse of a price reference.
- Amounts are integer quanta (6 decimals) handled as BigInt. XRPL exponent forms are normalized exactly, with no truncation.
- Quotes round up once to a 10-quantum lot, so the 90% issuer-return / 10% same-token AMM split is exact. Too much rounding is rejected.
- A stale, illiquid, wide-spread, volatile, frozen, unauthorized, fee-charging or wrong asset suspends the payment option, as does a quote above the user's maximum.
- Receipts must match the quote's buyer, receiver, tag, currency, issuer, ledger window and exact amount. Mismatches are quarantined for review. A transaction hash is claimed once globally.
- Permanent items are reserved per account and item, so switching currency can't grant one twice. An expired quote keeps its reservation until complete history resolves it.
- Rewards are deterministic synthetic units (5 or 10), capped at 3 events and 20 units per account per UTC day, and limited by a pre-funded reserve that starts unfunded.

## Gate 2: gameplay stores and free jobs
- Off unless `INFAMOUS_ECONOMY=1`. The routes are `/api/infamous-economy` and `/api/infamous-economy/{quote,simulate,jobs/start,jobs/complete}`.
- The UI appears only with `?mode=explore&infamous-economy=1` while the server flag is on. It shows weapon, ammo, shield and vehicle stores, simulated BURN/FUSE quotes with Approve and Decline, free delivery and salvage jobs, and simulated receipts.
- State lives in its own file, `DATA_DIR/infamous-economy.db`. It uses a random browser session id, not a wallet. Browser-local City Credits are never read.
- The panel stays clear of the touch joystick and action buttons in portrait and landscape.
- Real rewards stay unavailable: the reserve is shown as paused and unfunded.

## Gate 3: proven on XRPL Testnet
The Testnet-only integration proved issuer and pool allowlists, receipt finality, single-asset AMM deposits and the LP lock (24/24 live checks). Production stays off.

## Next: Gate 4
Independent legal, accounting, security and operations review plus explicit activation approval, before anything real is enabled.

Tests: `node --test server/infamous-economy-model.test.js server/infamous-economy.test.js`

## Gate 3: XRPL Testnet proof
See [infamous-economy-gate3-testnet-proof.md](infamous-economy-gate3-testnet-proof.md). Testnet mode needs `INFAMOUS_ECONOMY=1`, `INFAMOUS_ECONOMY_TESTNET=1` and an allowlisted Testnet `INFAMOUS_ECONOMY_XRPL_RPC`. Production stays off.
