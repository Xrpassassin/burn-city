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
