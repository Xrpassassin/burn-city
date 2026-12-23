# Joey Wallet for Estates: independent verification notes

Joey Wallet is an optional second wallet next to Xaman. Xaman stays the default and is unchanged.
Joey controls the same XRPL account; ownership, saves and sessions stay keyed to the verified
classic address. Nothing here enables sales, settlement, ownership assignment or payouts.

## What is wired

| Path | Status |
| --- | --- |
| Joey browser extension (desktop Chromium, `window.xrpl.joey` / `window.joey`) | Wired: `connect` + `signIn` for sign-in, `signAndSubmitTransaction` for payment. |
| Joey mobile over WalletConnect v2 | Server reports the project id; the client uses a connector only if the page provides `window.__bcJoeyWalletConnect.pair()`. No WalletConnect SDK is bundled yet. |
| Manual payment + tx-hash verification | Wired: the payment dialog shows destination, exact XRP amount, memo type/data and a QR of those instructions; the buyer pastes the hash. |

Joey facts (Joey developer docs): mobile pairs over WalletConnect v2 by scanning the `wc:` URI or
opening `joey://settings/wc?uri=<encodeURIComponent(wc URI)>`. Chains are `xrpl:0` mainnet,
`xrpl:1` testnet, `xrpl:2` devnet. The payment method is `xrpl_signTransaction`
(`{ tx_json, submit: true }`, response `tx_json.hash`). Joey does not support `xrpl:` payment
URIs or https universal links, so there is no Joey payment deep link.

## Server endpoints

- `GET /api/joey/config`: public; network, chain id, WalletConnect configured flag + public project id.
- `POST /api/joey/signin/start` `{ origin?, expectedAccount? }`: returns `challengeId`, `nonce`, `origin`, `domain`, `chainId`, `statement` (5 min, single use).
- `POST /api/joey/signin/finish` `{ challengeId, proof }`: returns `{ ok, account, token }` (same device session/token as Xaman sign-in).
- `POST /api/estates/joey/payment/intent` `{ reservationId }` (Bearer): payment details for the buyer's active reservation.
- `GET /api/estates/joey/payment/status?intentId=` (Bearer).
- `POST /api/estates/joey/payment/verify` `{ intentId, txHash }` (Bearer): validated-ledger verification.

Extra allowed sign-in origins: `JOEY_ALLOWED_ORIGINS` (comma separated). Defaults: the page origin
check allows `https://burn-city-game.fly.dev`, `https://xrpassassin.github.io` and localhost.

## Sign-in checks

- Challenge exists, not expired, not already used (atomic consume).
- CAIP-122 (extension software accounts): message host and `URI` origin equal the challenge origin,
  `Version: 1`, `Chain ID` equals the server network, `Nonce` equals the challenge nonce,
  `Issued At` within range, `publicKey` derives `address`, signature valid over the UTF-8 message.
- challenge-v1 (Ledger accounts / Joey mobile): 1-drop self Payment, `Sequence 0`, `Fee 10`, memo
  JSON `{"wallet":"joey","challenge":"<nonce>"}`, valid single signature, signer equals `Account`.
- Optional `expectedAccount` binding must match.
- A connected public address alone never signs in.

## Payment checks (same strict rules as `estate-sale-payment-verifier.js`)

Intent belongs to the signed-in buyer, intent not expired, valid 64-hex hash, hash not used by a
previous Joey verification or already settled by another product (shop `used_tx`, shared
`tx_claims`, Estate `purchase_tx`/`payment_tx`), reservation still the buyer's and not settled.
Then on the ledger response: `validated === true`, `TransactionType === 'Payment'`,
`meta.TransactionResult === 'tesSUCCESS'`, returned hash equals the submitted hash, `Account` is the
buyer, `Destination` is the Estate treasury, exact drops in `Amount`/`DeliverMax` and
`delivered_amount`, exactly one memo `burncity/estates` + reservation id, no partial-payment flag,
no `DestinationTag`/`InvoiceID`, ledger close time inside the reservation window, ledger index
present. RPC errors fail closed (`verification_unavailable`). A verified result is evidence only:
`ownershipAssigned: false`.

## Testnet verification (desktop extension)

1. Run the server on Testnet: `XRPL_NETWORK=testnet PORT=8080 node server/server.js` (optionally
   `JOEY_WC_PROJECT_ID=<Reown project id>`). Use a scratch `DATA_DIR`; never commit `data/shop.db`.
2. Install the Joey extension and switch it to XRPL Testnet (`xrpl:1`). Fund the account from the
   Testnet faucet.
3. Open `http://localhost:8080/estate-properties.html`, click **Sign in with Joey Wallet**, approve
   connect and sign-in in Joey. Expect the portfolio to load for the Joey address.
4. Negative checks: switch Joey to Mainnet (client refuses), reuse a finished challenge via
   `/api/joey/signin/finish` (expect `challenge_used`), wait over 5 minutes (expect `challenge_expired`).
5. Payment: with an active reservation for that buyer, click **Pay with Joey Wallet**. Approve the
   Payment in Joey, or send it manually with the exact amount and memo, then paste the hash.
   Expect `ok: true` only after the ledger validates it; submitting the same hash again returns `replay`.
6. Regression: sign in with Xaman on the same page and confirm the Xaman flow is unchanged.

## Mobile verification (WalletConnect v2)

1. Set `JOEY_WC_PROJECT_ID` (or `WALLETCONNECT_PROJECT_ID`) from the Reown dashboard and confirm
   `GET /api/joey/config` shows `walletConnect.configured: true` and `chainId: "xrpl:1"` on Testnet.
2. Until a WalletConnect SDK is bundled, pair with a separate test page using Joey's wc-client or any
   WalletConnect v2 client with namespace `xrpl`, chain `xrpl:1`. Show the `wc:` URI as a QR and as
   `joey://settings/wc?uri=...`; approve in Joey on iOS/Android.
3. Send the server-built `txjson` from the intent with `xrpl_signTransaction` and `submit: true`, then
   submit the returned `tx_json.hash` to `/api/estates/joey/payment/verify`.
4. Or skip WalletConnect: send the payment manually in Joey with the shown details and paste the hash.
5. Check cancel, wrong network (Joey error 5100), a different active account (5103), and expired
   intents.

## Automated tests

`node --test server/joey-wallet.test.js` (also run by `npm run test:estates` and `npm test`).
Mocked ledger lookups, in-memory SQLite, no network.
