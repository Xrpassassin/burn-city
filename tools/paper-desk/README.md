# Infinicity paper desk

A standalone simulator; nothing loads in the game or Fly service. It imports
only Python's standard library and contains **no signer, broker, wallet, HTTP
client, AI connector, real deposit address, or live mode**. Book balances and
contributor shares are fictional; never ask anyone to send funds to test it.

```sh
python3 tools/paper-desk/demo.py
python3 -m unittest discover -s tools/paper-desk -v
```

## One engine, isolated books

XRPL, Solana, Sui, Ethereum and Base each have their own cash, positions, quote
cache, share balances, journal and high-water mark. Amounts use that book's
**paper** native currency. ETH on Ethereum and ETH on Base are different books.
For each simulated subscription, shares = contribution / current NAV per share.
Redemption uses that same basis and never assumes cash from an unfilled exit.
Contributions and withdrawals do not count as trading P&L.

Long-only; no leverage, derivatives or cross-chain transfers. New orders are
limited by cash, 10% of NAV, 1% of observed quote depth, and an eight-percent
drawdown latch. These are simulation defaults, not advice or measured market
behavior. Slippage and fees are modeled independently at fixed rates. A stop
request continues on later quotes if the simulated exit could not fill.
Chain and master stops block new risk, not exits; they never pretend to flatten
a thin market. No automatic restart after a pause.

## Forward-test input contract

Run `python3 tools/paper-desk/desk.py --db /path/to/private.sqlite <lane>` and
pipe one JSON object per line. Each has an `id` (stable and unique per chain),
`chain`, `kind`, and `at` (UTC, e.g. `2026-12-09T23:30:00Z`). Persist
the same SQLite file across restarts. Serve no public routes to the file or CLI.

| Lane | Events | Extra fields |
| --- | --- | --- |
| `quotes` | `quote` | `asset` (operator-assigned contract/issuer key, not ticker), `price`, `depth` in native quote currency |
| `theses` | `thesis` | `action`, `thesis`, `invalidation`, `sources:[{url,seen}]`; buy requires `asset` and `stop`, sell requires `asset` |
| `operator` | `seed`, `redeem`, `pause` | `account`, `amount` (seed cash or redeem share units); `chain:"*"` only for master pause |

Numbers in these inputs are decimal strings. Use separate operator-controlled
streams for validated market data and untrusted thesis output. A thesis cannot
size, seed, change a risk rule, call a URL or stop a worker. Sources are journaled
as evidence, not fetched or verified by the simulator. A connector should
record the actual first-seen time, not the article's publication time. Source
oracles, headline/filing collection, AI-generated theses and hosted 24/7
operation are explicitly **not** wired yet. For an orderly forward test feed
observations in arrival order, assign trusted IDs/timestamps outside the model,
and never rewrite the records. A bounded quote cache and deterministic rules
keep the simulator small; back up and archive the growing SQLite journal off the
game server. Never import private wallet addresses, fund keys or customer data.

`report --since 2026-12-09T00:00:00Z` shows current NAV and since-start P&L,
as well as journal decision counts in the requested time window. Stale marks
are labeled; lack of a fresh price blocks new exposure and share changes.
A replay cannot prove forward returns, and paper fills neither model ordering
priority nor guarantee execution. Nothing here establishes custody, compliance,
or the safety of accepting real player funds.
