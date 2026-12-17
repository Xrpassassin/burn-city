# City launch bulletin

All city views that use the shared index link to one release bulletin. The sheet lists
XRPL, Solana, Sui, Ethereum, Base, BNB Chain, and Avalanche as planned surfaces.
A bulletin row never enables travel, purchases, payouts, pools, markets, or trading.
The current public edition is deliberately empty: no identity or asset details exist in it.

## Publishing an approved edition

1. Keep the real token details outside the public repository, including draft PRs,
   commit messages, test fixtures, URLs, assets, and public issue discussions.
   **Never commit a future-dated real edition early.** The browser date check is not secrecy;
   anyone can fetch public JSON.
2. When the owner confirms the launch is public, independently verify every requested mainnet
   asset against its official announcement and chain records. Use XRPL issuer **and currency**
   (exact original case/hex), Solana mint, Sui full coin type, or an EVM contract on its
   explicitly named chain; check that it is the intended token, not another with the same
   symbol. Do not assume an address is valid on a second network because it has the same form.
3. At launch, edit `client/launches/edition.json` using this shape (schematic only):
   `{"v":1,"published":{"at":"<UTC timestamp ending in Z>","name":"<public name>","symbol":"<uppercase ticker>","chains":{"xrpl":{"id":"<issuer>","currency":"<currency>"},"solana":{"id":"<mint>"}}}}`.
   Omit chains that have not launched or that could not be verified; they stay Coming Soon.
   Publishing is an explicit release action, not a timer-driven deployment.
4. Check the deployed bulletin and public JSON, then use the exact verified IDs for city
   towers, charts, and existing read-only market integrations. Add markets only after
   validating the actual pair, liquidity and exact destination; unavailable stats stay
   missing. No payments or treasury connections are part of this release.
