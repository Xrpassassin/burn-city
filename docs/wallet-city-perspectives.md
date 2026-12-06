# Wallet City: holder directory and movement views

The private **More → Wallet City → Wallets** menu offers:

- **All holders**: Find or page through positive trust-line balances for BURN, IMM, XRPyro, FUSE, DRGN, RACC, CHICKEN, RED ROOSTER, BOP, and IMG. A selected address can be plotted on demand without adding thousands of buildings to the scene. Counts include pool, exchange and other holding addresses when present; an address is not necessarily a person. The validated ledger is shown and pagination is pinned to that snapshot.
- **Funding rails only**: Gold double rails and arrows show first funding where a transaction created the receiving account. This does not imply common ownership. The map shows observed movements, not a complete transaction history for every holder.
- **Major buys & sells**: The largest clean direct XRP AMM fills visible in the sampled 24-hour window, ranked by XRP size separately for each side. Transaction metadata must show opposing wallet/pool changes of the same size after the wallet's network fee is removed. Mixed fills, order-book-only fills and liquidity changes are not included. The view shows coverage and links to the receipts. Green and pink map arrows follow the token leg, not XRP. Historical aggregate wallet totals are available where present and are not profit.
- **Exchange**: A single high rock per recognized public exchange endpoint, with observed XRP receipts into and out of the endpoint listed separately. The current registry identifies Uphold only. There is no link inferred through the exchange between someone depositing and someone withdrawing.

Issuers and currency codes are pinned in the server market registry; the existing RLUSD view remains treasury-scoped. The complete holder indexes are refreshed separately every six hours on canonical Fly. Each scan only publishes after its last verified page, and provider failures retain the last complete snapshot. The server holds the private snapshots in its data directory, does not accept arbitrary issuers from the UI, and never sends more than one page through the approved-wallet API. Toggle `WALLET_CITY_HOLDERS=0` to disable holder indexing without hiding Wallet City or stopping its existing motion report. No trading, signing, or changes to the wallet access list are involved.

## Wallet categories and Prometheus Crowns

Open **Wallet categories** for a token. Wallets can be in multiple views; none of these classifications identifies a person or motive.

- **Diamond Hands:** Positive balances at two complete validated ledger checkpoints at least 30 days apart, with at least 90% of the earlier amount still held. Accounts can sell or rebuy between checkpoints; the filter does not claim uninterrupted holding.
- **Liquidity providers, Sellers, Chart players:** Observed deposits into the token's XRP AMM; gross executed XRP sales; and wallets with at least three clean trades in the sampled pool window, by XRP turnover. These views do not imply current LP ownership or arbitrage. A separate arbitrage signal requires evidence from more than one market, not simply fast trades.
- **Profit & loss:** Same-token buys and subsequent sells are matched first-in, first-out inside the observed XRP pool sample. Transaction fees are included in matched cost and proceeds. The graph ranks estimated gains and losses around the same XRP-zero baseline and separately shows unmatched sales. It excludes prior inventory, transfers, other venues and unknown cost basis; the estimates are not full wallet P&L.
- **Prometheus Crowns:** Every verified burn earns an ember. Spot values of 10 XRP unlock one ring; 100 XRP unlocks two rings using the same scale across districts. Only same-asset returns with a matching trust-line debit to an issuer with independently verified disabled signing count. The burn window is displayed (usually roughly 30 days with archival coverage; otherwise the covered recent window). Values in XRP equal exact observed units burned times the matching XRP pool's reserve-ratio spot price at the snapshot ledger. This is not historical cost, expected proceeds, or a promise of value. Unsupported tokens show no estimate or crown.

## Ecosystem-first tracking

The private overview prioritizes **BURN, RACC, IMM, IMG, XRPyro, FUSE, DRGN, OURO, FIRE**. CHICKEN, KYC, KYC3 and RED ROOSTER appear under **Community watch** and do not change the default overview. Their holder indexes use the normal six-hour schedule and the movement and XRP AMM samples use the hourly schedule. KYC and KYC3 are distinct ledger issues. BOP and treasury-scoped RLUSD remain under Archive and secondary, where holder and XRP trade scans run less frequently. A ticker by itself never adds a token. OURO is pinned to the XRPburn rewards token; FIRE is pinned to the issue in the validated DRGN/FIRE pool.

**New holdings** automatically compares complete holder snapshots and lists wallets that entered or re-entered a token's positive-balance list in the past seven days. The first snapshot establishes a baseline; a second is needed before there is a comparison. The date is when the change was observed, not the account's creation or the exact time of the first trade.

The authorized deploy operator can set `WALLET_CITY_ECOSYSTEM_ASSETS` to a JSON array of up to three additional `["DISPLAY NAME","rIssuer","LEDGER_CURRENCY"]` entries. This is an explicit ecosystem allowlist, not open discovery or a public listing. The existing jobs automatically pull the approved issue's holder list, movements, categories and available market data after restart. The config rejects invalid, duplicate or shadowing identities. Removing a configured extra removes its active derived district on refresh; it does not transfer assets or change the public BURN City catalog.

For tokens without a direct XRP AMM, the pinned DRGN/BURN and FIRE/DRGN pools show the clean paired swaps in the actual asset exchanged. Those pair trades are not given synthetic XRP P&L.

### Graveyard, burn towers and AMM connections

A stone memorial means an observed clean XRP-pool sale took that exact trust line from positive to zero, and a complete holdings scan at the report's validated ledger found no positive balance. A known later burn-to-zero suppresses the memorial. The card links to the sell-out receipt and shows gross XRP received, not profit; sampled payments to known exchanges are shown separately and do not prove off-chain withdrawals. An absent memorial is not a claim that the wallet did not sell out.

Verified direct issuer burns receive a fire crown. Tower height increases on a compressed scale with the latest verified indicative XRP value in the report; if the report has no matching quote, the tower is not scaled by an assumed valuation. The burn list is bounded and is not lifetime history. Click a wallet to see its positive balances across all currently indexed tracked tokens, with a ledger per balance. This is an exact-address lookup, not an ownership cluster.

In any token district, AMM connections shows the pool as a teal hub. The green and pink lines represent the direction of the token on observed swaps, including verified exit sales. Cyan shows observed XRP-pool deposits with a receipt, not current LP holdings.
