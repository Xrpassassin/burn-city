# Wallet City: profit & loss by token

Invite-only Wallet City → wallet building → **Profit & loss by token**. The Wallets
directory can also accept a full classic XRPL address, including a sold-out wallet
not pictured on the map. Opening the report reads that public account's XRPL history.
Nothing is signed or sent. No Firekeeper-only or signed-out access.

The report joins verified positive balances with previously held token issues found in
the history, matching the issuer and full currency code. **Previously held** means a
zero positive balance at the report ledger, not necessarily sold: a transfer, burn or
liquidity deposit can also empty a position. XRP is the report unit, not itself a
token position. NFTs, MPTs, off-chain executions and exchange profit are out of scope.

- Realized estimates match clean XRP buys and sells in FIFO order. The ledger's
  transaction fee is included where paid by the wallet. Unknown purchases, incoming
  transfers and non-XRP transactions don't invent a cost basis. Outgoing transfers
  reduce inventory without becoming sales. Unmatched units are listed separately.
- Open P&L, when shown, uses the same validated ledger's direct XRP AMM reserve ratio
  for the known-cost units only. It is a spot estimate before fees/slippage to exit.
  If no trustworthy quote or cost exists, the UI says unavailable, not zero.
- Queries are bounded: up to 12 pages of at most 180 account transactions and
  up to 8 eligible AMM quotes per report. Older token rows can be absent for busy
  wallets. Up to 160 observed issues display; larger sets are labeled. Current
  balance reads use the ledger hash and only complete pagination. Balances which
  cannot be reconciled are excluded from known open cost.
- Reports are memory-only and briefly cached, with a two-query concurrency cap.
  Requests are never made automatically when a wallet building is selected.
  `WALLET_CITY_PNL=0` disables the endpoint independently.

Ledger inputs: [account_tx](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/account_tx),
[account_lines](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/account_lines)
and [amm_info](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/path-and-order-book-methods/amm_info).
