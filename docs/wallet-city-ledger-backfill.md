# Wallet City ledger backfill

The regular server refresh still handles recent movements. Historical work runs
outside Fly using `scripts/wallet-city/backfill-batch.cjs`; it does not sign,
send, upload, or poll from the game server. Keep all output outside the checkout
in an operator-only directory (mode 0700).

```sh
umask 077
node scripts/wallet-city/backfill-batch.cjs BURN FIRST_LEDGER LAST_LEDGER /absolute/private/range-directory 400
```

Run the same command again with the same range and directory. Each invocation
takes at most one complete window. If the provider has too many rows, it tries a
smaller window. If a source is unavailable or partial, it stops before that
window; retry rather than moving the start forward. Use a new directory for a
different range. A completed checkpoint survives a failed summary write.

For each exact token, the job uses validated transactions from the XRP AMM
account resolved at the end of each window, and from its issuer when that issuer
is verified black-holed. A known non-black-holed issuer is marked as not covered
by the burn method; an unknown issuer blocks the window. Seller rank is the
gross XRP received from observed pool sells minus XRP spent on observed pool
buys, not wallet profit. Other pools, routed fills, order books, exchange
activity and unscanned ledgers are not covered. A coverage count of zero is not
evidence of zero activity outside the measured scope.

To view a generated file, open Wallet City and select **Import wallet pins or
history**. Choose that token's `history-summary.json`. The historical table is
local to the current tab, separate from live rankings, and does not change a
wallet's current balance, classification, or monument. Do not put evidence
files in GitHub or under the public web root.
