# Native sales to liquidity rehearsal

Run `node --test tools/native-sales-rehearsal/*.test.cjs`. Synthetic only. No
connection to checkout, wallets, blockchain, funds, Estates, or rewards.

A city receipt enters the example batch only after finality. Subtract fees
and refunds, reserve a configured share of net proceeds, then earmark a
separately approved share of the rest. The matching side comes from existing
treasury inventory; no automatic swaps. Defaults do not approve any split.
SOL and SUI are never combined. Game-token burns remain separate.

The sample pool ratio is arithmetic for a two-sided constant-ratio deposit,
not a real quote or a concentrated-liquidity solver. Before a testnet pilot,
bind the exact pool and asset identifiers and check a venue quote with the
actual Sui position range (if applicable), quote expiry, gas, maximum
slippage and minimum LP received. Persist and reconcile finalized sale IDs
across batches, including post-settlement refunds. Agree who holds the LP
position and how it can be withdrawn. Obtain separate review before sending
anything. Do not infer royalty, LP ownership, returns or payout rights for
customers who buy an item.
