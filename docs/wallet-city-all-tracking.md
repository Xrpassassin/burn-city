# Wallet City: All tracking

The **All tracking** toggle is an opt-in layer in invite-only Wallet City. Turn it
off to return to the original ecosystem view. It does not change permissions,
start a new ledger scan, or make any transaction.

- The map includes ecosystem, Community Watch and archive districts. It draws a
  bounded preview of the routes so the game stays usable on a phone.
- **All recorded movements** lists the receipt-backed records available in the
  report: XRP and token transfers, first funding, represented swap legs,
  recorded liquidity, burn summaries and exchange routes. Search an address or
  receipt and use filters to narrow the list. A single XRP leg observed in
  multiple districts is listed once, with the token districts shown together.
- **Wallets & holder coverage** opens the full paginated index for each token
  with a completed positive-balance snapshot, including holders not placed on
  the map. Counts are addresses, not people. Use the wallet P&L lookup for
  available history for an individual address.

Most recent movement feeds are sampled; older reports can have separate
historical evidence. This is not a complete XRPL index or lifetime reconstruction.
An exchange edge shows the observed deposit or withdrawal at a public address,
not the account inside the exchange. Burn summaries are not a list of every
burn, and a first-funding link is not evidence of common ownership.

### Same-address holdings

On a wallet card, **Show linked buildings** places the same address in every
tracked district where a completed holder snapshot shows a positive balance,
including when it was missing from the normal map sample. Dashed violet rooftop
links appear for those buildings only. Selecting another building changes the
starting point for the links. The card preserves a separate ledger for each
balance; snapshots may be from different ledgers. Dashed links carry no arrows
or value and are never counted as payments or shared ownership of different
addresses.

### Exchange portals

Wallet City places one teal portal for each labeled exchange wallet observed in the
report. The portals sit around the XRP tower, above the road rather than up at
black-hole height. Different addresses belonging to the same exchange get distinct
portals and address suffixes. Open **Exchange portals** to pick a destination,
highlight its receipts, or walk to street level beneath it.

A portal represents a public ledger address. Only observed direct transfers are
shown; neither a deposit nor a withdrawal proves a cash-out, and no path is drawn
through the exchange’s internal customer ledger.

AMM addresses are shown as floating furnace machines, modeled after the supplied
concept art. Each distinct pool appears once, with the known pair on its label
when available. A machine represents a verified pool address, not a person, buy
recommendation, fee claim, or promise that proceeds go to burns.

### Current liquidity positions

Select a furnace and choose **Show liquidity providers**. The invite-only lookup
reads the exact pool's issued LP token and its positive holder balances at one
validated ledger. Cyan overhead pipes represent the 12 largest positions found,
with pipe width relative to other positions in that pool. They carry no arrows or
money-trace edges. LP tokens may have changed hands; present ownership is not
evidence of an original deposit. A short or capped scan is labeled partial.

Wallet City checks wider footprints for furnaces and portal positions against its
road, tower and collider placement checks. Machines reserve their plots before
ordinary wallet buildings; no physical collider is added for a floating machine,
portal, or LP line. If no safe plot is available, the list remains available without
drawing an obstruction.

### XRPL Top 50 (invite-only)

Use **Wallet City → Top 50**. This is a separate layer and does not add third-party
estimates to the receipts or replace the BURN ecosystem view. It shows the 50
highest-cap trust-line token issuances in the XRPL.to index and up to 50 of each
issuance's largest positive indexed balances. Native XRP and MPTs are out of
scope. Issuer + currency identifies the asset, not its display name. The index
can include AMMs and pooled/custodial accounts; no customer attribution is made.
Market and balance data are fetched on demand; shown times are fetch times, not
a verified ledger checkpoint.

One ranked district renders at a time. A separate XRPL request verifies the
token's exact XRP-paired pool and reads LP balances at one validated ledger.
No displayed pool does not prove there is none. The AMM pane lists up to 50 LP
balances; up to 12 cyan pipes render to avoid clutter. Partial scans are marked.
Neither ranked holdings nor LP lines enter the existing receipts or money
traces. If the exact issuance already has a tracked district, its standard
history remains available via a separate button.

The rank/holder reads use the existing shared low-priority XRPL.to budget, bounded
queues and one-hour memory caching; a stale result can stay visible up to 24 hours
when the provider is unavailable. No request transmits sessions, private labels,
or a viewer wallet address to the index. Set `WALLET_CITY_TOP50=0` to disable
the endpoint. The invite-only gate remains unchanged; no new access is granted.

### Ecosystem leaders (invite-only)

From **Wallet City → Wallets** (called **List** on a phone), open **Ecosystem
leaders**, or choose a BURN ecosystem token and open **Top holders & traders**.
The existing ecosystem roster is independent of the market-wide Top 50. These
rankings use the exact configured issuer and currency. The holder list prefers
a current complete, validated holder snapshot; otherwise it uses the XRPL.to
indexed rich list. The trader list is XRPL.to's seven-day XRP volume, not
profit, not a wash-trading assessment, and not a list of individuals.

Mint marks holder buildings, amber marks trader buildings, and paired
mint/amber markers mark an address on both lists. Pools and exchanges retain
their own visual types. The map shows receipt-backed movements with direction
and a linked transaction; the full available receipt list is separate from
the rendering cap. Focus a ranked wallet to check up to 360 recent transactions
within a seven-day window, adding verified direct XRP and district-token
payments and clean swaps involving the exact pool. This is not complete history:
ambiguous routes, private exchange activity and transfers beyond the scan
window are not inferred. The interface reports source, time and coverage.

Rankings and flows stay behind the existing allowlist. Only pinned public
issuer/currency pairs go to the ranking provider. The extra ledger scan can
query only an address already present in that issuer's public rank data.
Provider rate limits, cache staleness and no-result states do not become zero
activity. Set `WALLET_CITY_ECO_RANKS=0` to disable the endpoint.

### Personal Market Hologram

In Explore, a non-colliding, local-only three-sided holo follows each player.
Use **More → Market Hologram** in BURN City or **Chart** in Wallet City for a
larger view, manual face selection or to hide the follower. The preference is
local to the browser. The follower rotates periodically unless reduced motion
is enabled. In BURN City it defaults to BURN and follows the token card you
open; in Wallet City it follows the selected token, defaulting to BURN.
Holograms do not share positions, chart choices, or personal data with others.

One public index request supplies five-minute XRP candles; the server
aggregates hour, day and week views. Candles refresh on a ten-minute cache
window and availability is explicit. Carried no-trade bars are muted;
missing price bars remain blank. The chart may also show the exact token's
latest BURN City quote from the existing live market feed; it is not used to
replace trade candles. Only known public token issues are accepted. This does
not read private wallet activity, infer any return, or show a guaranteed quote.
See the visible XRPL.to credit. `MARKET_HOLOGRAM=0` disables price serving;
`?hologram=0` disables the client layer for troubleshooting.
