# Chain cities: 50/50 burn / LP split — chain rehearsals

Manual scripts that drive the real ledger in `server/city-burn-split.js` (in-memory, test mode; the live
switches stay OFF) against a real chain runtime with a neutral **TESTCITY** test token. Nothing here is
imported by the game or installed by CI (CI only runs `node --check` on these files).

Never use a real key, a real token, mainnet, or a Fly secret. Keys are generated in memory; the devnet /
testnet options read a throwaway key file you created yourself and never write it.

```
cd tools/city-burn-split && npm install          # deps stay in this folder (gitignored)
node solana.mjs                                  # local: LiteSVM with the real SPL Token program
SOL_RPC=https://api.devnet.solana.com SOL_TEST_KEYPAIR=/tmp/devnet-throwaway.json node solana.mjs
sui start --with-faucet --force-regenesis &      # local Sui network (gRPC :9000, faucet :9123)
SUI_BIN=$(which sui) node sui.mjs                # publishes move/testcity, runs the scenario
SUI_NET=testnet SUI_TEST_KEY=/tmp/sui-throwaway.txt SUI_BIN=$(which sui) node sui.mjs
```

Evidence lands in `out/<chain>-<network>.json` (gitignored): tx ids, supply before/after, statuses.
The public faucets refuse scripts (Solana devnet RPC faucet closed: use faucet.solana.com; Sui testnet
API faucet: "CI compatibility is disabled": use the web faucet), so the default runs are local.

Scenario (same for both chains, `scenario.mjs`):

1. Holder burn proof. Solana: a plain holder burns from their own token account (SPL `Burn`, no authority
   needed); mint authority is removed after the initial mint, so supply can only fall. Sui: the TESTCITY
   currency is registered in the coin registry with a **BurnOnly** supply (TreasuryCap locked inside the
   shared `Currency<T>` at publish), so any holder burns with `0x2::coin_registry::burn` and total supply
   falls. Control cases: with the classic model (publisher keeps the TreasuryCap, registry supply Unknown)
   a holder cannot call `coin::burn` (the cap is owned by someone else) and `coin_registry::burn` aborts
   `ESupplyNotBurnOnly`.
2. Purchases in TESTCITY (receipt = tx id) + one native SOL/SUI purchase; a duplicate receipt grants nothing.
3. Full and partial refunds paid back on chain; a duplicate refund id is ignored.
4. Settle: net 2801 → burn 1400, reserve 1401 (odd unit to the reserve); native rate unset → no allocation.
5. Failed burn: the burn transaction aborts on chain (atomic), supply unchanged, not counted.
6. Retry: real burn, verified by the total-supply drop; a further retry is refused (`already_burned`).
7. A "burn" by transfer to a dead address leaves supply unchanged → `mismatch`, never counted.
8. LP (mock two-sided vault, not a real venue): no native allocation and no approved inventory →
   `insufficient_matching` (queued, no swap); with test inventory approved both sides are deposited in one
   transaction, the vault balances are checked, and only then the deposit counts.
