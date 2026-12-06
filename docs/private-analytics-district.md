# Private Wallet City district
This feature is read-only and off unless two **distinct**, valid XRPL classic addresses and a valid report are configured. The menu only appears after the server verifies the signed BURN City session. No treasury keys or new wallet signing flows are used.

## Production setup
Use private server configuration on the existing BURN City Fly app, not GitHub, CI logs, a public asset, or the client build.

- Set `WALLET_CITY_ALLOWED_ACCOUNTS` to two comma-separated, independently confirmed public Xaman sign-in addresses.
- Supply the private report as base64 of the JSON in `WALLET_CITY_REPORT_B64`, or place the report at `DATA_DIR/private/wallet-city.json` outside the static client tree. The server limits the decoded report to 128 KiB and rejects missing, malformed, or oversized data. When using a file, deploy via an atomic rename and limit its permissions to the server user. Do not put the report or allowlist in the image/repo.
- The JSON contract is `{ "markets": { "TOKEN": { "leaders": [{ "key": "public-address", "label": "display label", "net": 3, "link": "XRPSCAN transaction URL" }] } }, "edges": [] }`. Supported edge kinds: `Proceeds traced`, `Activation`, `Token transfer`, `Later payment`. Required routing fields are market, source, destination, and display names; XRP value, lower bound, detail, and individual receipt are optional. Trading rails summarize net swaps, not receipts of profit.
- Test from both authorized wallet sessions and a separate unauthorized session. On the same site open **More → Wallet City**. Unauthorized, unsigned and expired requests must not receive a report, and the option must be absent. The API is never service-worker cached. Removing either report or exact two-wallet configuration disables access. Existing downloaded data cannot be remotely revoked.

Run `npm run test:wallet-city`. Static code contains neither the production wallet configuration nor the snapshot. The city is rendered only on demand; a report is never written to local storage.

## Ecosystem wallet movement refresh
The district's buildings are ledger addresses. Rails are observed successful direct payments
or destination-account creation, not trades, shared ownership or profit. Gold is account
creation, purple issued-token transfers, blue ordinary XRP, and green the existing scoped
proceeds investigation. Amount labels use delivered amounts. Rail width compares transfers
in the same denomination, not XRP-converted market value. The all-markets view avoids
drawing the same receipt twice; a single token district displays more detail.

The Python 3.11+ collector uses the public XRPL JSON-RPC API. Run it on a trusted host that
can write the server-owned private data directory, never in public CI. It uses no secrets,
wallet signing, DEX trades, issuer impersonation, or external address books.

    umask 077
    python3 scripts/wallet-city/refresh.py /data/private/wallet-city.json \
      --base /data/private/community-wallet-city.json \
      --archive /data/private/ecosystem-transfer-receipts.json

Keep the original community dataset as the immutable base. The output is replaced atomically
only after all markets return non-empty holder data; if RPC pages were truncated, the report
includes per-market coverage counts. Omit the optional archive if you don't need every
observed unaggregated receipt. Both files are mode 0600. The current server reads the data
file on each authorized request when WALLET_CITY_REPORT_B64 is not present. Keep the
current secret-based snapshot until the private file is provisioned and then switch the
existing server to file mode; do not remove the two-wallet allowlist. Do not use a cron
on an isolated host if it can't write the BURN City volume. With the collector installed
next to the private volume, an hourly scheduler can run the same command with an overlap
lock. The build deliberately does not schedule or enable the production refresher by itself.
A default refresh uses 24 recent hours, an account-lines balance snapshot, up to 12 large
non-pool holders and 8 top attributable signer accounts in the main XRP pool, plus the
issuer and up to four sampled LP participants. It follows direct transfers involving these
wallets to observed destinations, without recursively treating destinations as controlled
by the senders. This is not a complete all-time ledger index, DEX P&L report, or ownership
map. Cross-currency payments are excluded from direct payment rails. Exchange depositor
identities and downstream movements inside custodians cannot be determined from these data.

Run `npm run test:wallet-city` and `(cd scripts/wallet-city && python3 -m unittest)`.

To add more verified issuers, pass a private JSON registry with `--registry`, mapping display
names to `["issuer classic address","3-character or 40-hex currency"]`. Within the existing
12-district service cap, refreshes use the same evidence rules for each new token. Symbols
alone never determine token identity.


## Existing city engine
Wallet City is BURN City with a different data layer. More → Wallet City keeps the live City
world (layout, streets, terrain, lighting, landmarks, camera, walker and desktop/mobile
controls) and adds a client-local layer to it:

- Each tracked token district is centred on the exact world position of the BURN City tower
  with the same issuer + currency, read at runtime from the City's own `E.nodes` (never copied).
  Without pinned identifiers, a market anchors only to a tower whose issuer is its listed Issuer
  wallet and whose name matches; a symbol alone never picks a place. A market with no tower gets
  a plaza on free land west of the city labelled "no BURN City landmark".
- Wallets are instanced buildings placed around their district on free plots (off the City's
  roads, towers, buildings, props and lake). An address in several districts has a building in
  each, with a pink crown, a "same wallet in N districts" label and dashed links while selected.
- The AMM pool rails, swirls, ships and plaques are hidden while Wallet City is open and restored
  on exit. Directional wallet routes replace them: blue XRP transfers, purple token transfers,
  dashed gold activations (first funding), green historical "proceeds traced" rows, cyan LP
  events. Arrows and moving lights show direction; width compares amounts only within the
  same asset. Tap a building or route (or walk up and press Use) for amount, asset, time,
  per-token freshness and the verified XRPSCAN receipt; filter by token; trace a wallet's
  routes and the money it sent onward (3 hops).
- Labels never call a transfer a sale, profit or cash-out; an activation is shown as a funding
  link, not shared ownership.

Nothing in the layer is sent to presence, chat or any request, and the report lives only in
the open view's memory. Leaving (← BURN City / ✕ Exit), signing out, changing wallet, or
entering a tower/boat/Estates/Wilds mode removes every object, hook, collider and label it
added and restores the AMM layer. `?walletcity=list` keeps the cards but skips the 3D layer;
`?walletcity=0` hides the menu entry. Unauthorised requests get 401 (signed out, bad or
expired session) or 403 (signed in, not approved) with no report fields.

## Automatic tracked-market refresh on BURN City

The production `burn-city-game` Fly app automatically refreshes the four pinned ecosystem
markets on startup and then about hourly when the existing valid two-wallet access list and
ecosystem snapshot are configured. It does not start on Pirate, previews or development.
Set `WALLET_CITY_AUTO_REFRESH=0` to stop it; the configured seed remains available. No new
service, credentials, dependency or machine are needed.

The Node process queries the two fixed XRPL public RPC hosts. It never sends a session token,
the two-wallet allowlist, report labels or the historical community dataset to those hosts.
Refreshes are read-only, bounded and non-overlapping. They use the latest validated ledger
and the trailing 24 hours; track up to 12 current top non-pool holders, up to eight observed
market actors, and the issuer per token; and use the main XRP pool to discover major traders
or LP participants. Large XRP movements are labelled as transfers, not assumed trade
proceeds. Missing coverage is reported; a failed or stale refresh retains the previous
snapshot. The latest successful output is stored atomically under
`DATA_DIR/private/wallet-city-refresh.json` (0600) and is read only after two-wallet request
authorization. A newer seed supersedes an older cached ledger. Other seed markets and their
evidence are carried forward unchanged. This is rolling activity, not an all-time ledger
index or guaranteed complete view, and only a selection of large verified routes are drawn.

### Additional verified scopes
- **IMG/RLUSD** follows only the configured Estates treasury and the issuer-pinned
  IMG/RLUSD AMM verified from the same ledger. It doesn't query RLUSD issuer-wide holders
  or chase exchange or customer funds. Both legs of actual treasury LP additions/withdrawals
  use the validated treasury trust-line deltas. An XRP payment touching the treasury is
  shown as a transfer, not an assumed property purchase or reward.
- **DRGN** and **RACC** use their exact public XRPL issuer and currency identifiers. The
  Dragon Proof reserve can be enabled only by an operator explicitly configuring verified
  comma-separated classic addresses (max four) in `WALLET_CITY_DRGN_RESERVES`; until then
  the DRGN district says reserve wallets are unconfirmed and charts holder activity only.
  NFT holdings, similar balances, or payment chains do not establish common ownership.
- The hourly scanner refreshes these additional views independently and retains a prior
  view on an unavailable feed. CHICKEN, KYC, KYC3 and RED ROOSTER use the regular scoped wallet and XRP AMM refresh under Community watch; the earlier audit exports are unchanged. BOP retains secondary coverage. Do not convert launch-list entries into tracked markets without screening.


## Optional read-only guest
BURN City can grant one individually approved guest access without editing the two
owner wallets. On the canonical production app only, set `WALLET_CITY_GUEST_ACCOUNT`
to one valid public XRPL classic address. The guest must use the same signed Xaman
login and sees the same read-only report. Empty, invalid or duplicate guest settings
grant nothing; the two owners' existing access is unchanged. Staging the setting does
not grant access until it is deployed. To revoke, remove the guest setting and deploy.


Additional approved read-only guests can be set as a comma-separated list of
up to eight distinct classic addresses in `WALLET_CITY_ADDITIONAL_GUEST_ACCOUNTS`
on the same Fly app. Leave the existing owner and legacy guest settings intact.
Do not repeat an owner or the legacy guest in this list. Invalid or duplicate
entries disable the entire additional list, without revoking existing access.
Remove an address from the list and deploy the setting to revoke future access.
Keep the list in private Fly configuration, never in GitHub or the client.
