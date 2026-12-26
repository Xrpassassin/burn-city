# Joey Wallet parity for BURN City

Keep Xaman. Add Joey as a second way to control the same XRPL account, not a
second player profile. Ownership and saves stay keyed to the verified classic
XRPL address. Connecting a provider alone must not grant a server session.

## Verified integration surfaces

- Desktop: [Joey's extension SDK](https://www.npmjs.com/package/@joeywallet/wallet-sdk).
  The [upstream Joey adapter](https://github.com/XRPDomains/xrpl-wallet-kit/tree/main/packages/adapters/joey-wallet)
  documents native sign-in and explicit XRPL network selection.
- Mobile: [Joey's app listing](https://apps.apple.com/us/app/joey-wallet/id6745415911)
  confirms WalletConnect v2. Pairing is not proof of account ownership. A
  production pairing configuration and actual iOS/Android checks are required.
- Non-XRPL cities keep their own wallets. Joey support in this project is for
  XRPL, not a substitute for Phantom or Sui Wallet Standard.

## Build and verify in this order

| Slice | Current BURN City entry points | Release gate |
| --- | --- | --- |
| Sign in as the same player | `client/js/wallet-chip.mjs`, `client/js/bc-session.js`, `server/payments.js`, `server/auth-sessions.js` | Use a maintained verifier and a server-issued, short-lived, single-use proof bound to BURN City's origin, expected network and verified account. Reject mismatches; never treat a connected public address as signed in. Keep existing session policy. |
| Restore account features | `server/progress-sync.js`, `server/estate-access.js`, wardrobe and NFT routes | Same XRPL address in either wallet loads the same saves, Estate and NFT access. Different address, disconnect, or network change must not inherit that access in the UI. |
| Support each purchase separately | Estates sale/prestige, Roost/Chicken, jetpack and shop payment handlers | Keep server-built intent and ledger receipt verification; confirm signed intent, exact amount/asset/network/destination and one-time fulfillment. Test both wallets on Testnet before enabling individual capabilities. |
| Handle transfers and token operations | Estate gifts/resale and XRPL trustline, NFT, burn and liquidity entry points | Verify each signing method separately where BURN City controls the action. External dApp actions remain the external dApp's responsibility. Never infer support for a whole category from one successful signature. |

Estate bulk checkout is one payment for several in-game titles; it does not
require XRPL's Batch transaction type. Keep bulk checkout, gifting/resale and
payout changes behind their existing, separate readiness gates. Receiving
an existing payout is based on the XRPL address and applicable trustline, not
the app used to control it. No payment, trustline, token routing or production
configuration changes are made by this proposal.

First integration acceptance: desktop extension, iOS Safari return from Joey,
Android Chrome return from Joey, desktop QR to mobile Joey, and Xaman
regression. Exercise cancel, disconnect, wrong network, different account,
expired/used sign-in proof, and callback after reload. Add only capability-
specific UI once verified; absent Joey must not block Xaman or guests.

## Local desktop connection rehearsal

From `scripts/joey-connection-preview`, serve the directory with
`python3 -m http.server 8765 --bind 127.0.0.1` and open
`http://127.0.0.1:8765/` in desktop Chrome with the Joey extension. Proceed
only if the prompt requests a connection, not a signature. The preview should
show the selected public address, or report cancel, wrong network, or no wallet.
Run the mocked contract with
`node --test scripts/joey-connection-preview/connection.test.mjs` from the repo
root. The local page never issues an account session or submits a transaction.
