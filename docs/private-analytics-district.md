# Private Wallet City district
This feature is read-only and off unless two **distinct**, valid XRPL classic addresses and a valid report are configured. The menu only appears after the server verifies the signed BURN City session. No treasury keys or new wallet signing flows are used.

## Production setup
Use private server configuration on the existing BURN City Fly app, not GitHub, CI logs, a public asset, or the client build.

- Set `WALLET_CITY_ALLOWED_ACCOUNTS` to two comma-separated, independently confirmed public Xaman sign-in addresses.
- Supply the private report as base64 of the JSON in `WALLET_CITY_REPORT_B64`, or place the report at `DATA_DIR/private/wallet-city.json` outside the static client tree. The server limits the decoded report to 128 KiB and rejects missing, malformed, or oversized data. When using a file, deploy via an atomic rename and limit its permissions to the server user. Do not put the report or allowlist in the image/repo.
- The JSON contract is `{ "markets": { "TOKEN": { "leaders": [{ "key": "public-address", "label": "display label", "net": 3, "link": "XRPSCAN transaction URL" }] } }, "edges": [] }`. Supported edge kinds: `Proceeds traced`, `Activation`, `Token transfer`, `Later payment`. Required routing fields are market, source, destination, and display names; XRP value, lower bound, detail, and individual receipt are optional. Trading rails summarize net swaps, not receipts of profit.
- Test from both authorized wallet sessions and a separate unauthorized session. On the same site open **More → Wallet City**. Unauthorized, unsigned and expired requests must not receive a report, and the option must be absent. The API is never service-worker cached. Removing either report or exact two-wallet configuration disables access. Existing downloaded data cannot be remotely revoked.

Run `npm run test:wallet-city`. Static code contains neither the production wallet configuration nor the snapshot. The city is rendered only on demand; a report is never written to local storage.
