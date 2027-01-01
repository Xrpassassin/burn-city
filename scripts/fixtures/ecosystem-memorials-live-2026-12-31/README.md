# Actual public BURN City architecture fixture
This is an immutable local test fixture of publicly served XRPL City data, not a production-data edit or invented game state. Captured read-only via HTTPS from https://burn-city-game.fly.dev/data.js, /launchpad.js and /burned.js on 2026-12-31 21:33–21:34 UTC. No account session, credentials, mutations, or paid data requests. Source data.js reports timestamp2026-12-31T21:33:40Z and ledger109370537; 70 actual nodes including:
* FUSE: exact rwVxHQwjSsETPdXPzqCzMgipUqZxH2mNXt-4655534500000000000000000000000000000000; TVL2033.36 XRP,7 pools, market cap1535.57044842863 XRP.
* KYC3: exact rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn-4B59433300000000000000000000000000000000; TVL6245.68 XRP,9 pools, market cap9547.98508491596 XRP.
The committed static fallback is older and does not include these existing live nodes, so actual public snapshot tests are needed. The browser test fulfills only the three public read-only dataset paths using archived bytes, uses the unmodified real city runtime and assets, blocks external/POST/WebSocket calls, and validates full identity, actual layout, existing metric scale, actual world art, and ordinary grounded movement/Use against rollback. No fixture is served or imported by production.
e5a27a1a749a5f9eb80d619c679ba0e59cb1840b5cfaa671ff40699e7637e17a  data.js
c5b12d0f79f4a763d39152a2f6e68d1fb6ac6435d39c83c8ee1bd1da28d0b331  launchpad.js
3358bd472667f3c62d357f0e4f8a71f5a8a7e4c67fb0f2027065e83776997bc1  burned.js
