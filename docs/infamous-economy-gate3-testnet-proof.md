# INFAMOUS economy — Gate 3: XRPL Testnet proof

Status: **Testnet proof only.** Nothing here enables real purchases, mainnet sends, production quotes, LP locks or reward payouts.
Production stays off unless `INFAMOUS_ECONOMY=1`, and Testnet mode additionally needs `INFAMOUS_ECONOMY_TESTNET=1` plus an
allowlisted Testnet RPC in `INFAMOUS_ECONOMY_XRPL_RPC` (`s.altnet.rippletest.net`, `testnet.xrpl-labs.com`,
`clio.altnet.rippletest.net`). Mainnet hosts are refused. Gate 4 (independent legal, accounting, security and operations
review plus explicit activation approval) is still required before anything real.

See also [infamous-economy.md](infamous-economy.md) for Gates 1–2.

## Architecture

- `server/infamous-economy-xrpl.js` — Testnet adapter. It **never signs or submits**. It builds unsigned transaction JSON and
  verifies validated ledger data from a trusted Testnet RPC (JSON-RPC over HTTPS).
  - **Allowlist verifier** (`verifyAllowlist`): `amm_info` for the exact `<token>/XRP` pair, AMM account, LP token issuer,
    trading fee, freeze flags and reserves; issuer `account_info` (GlobalFreeze, RequireAuth, `TransferRate` must be exactly
    1,000,000,000); receiver `account_lines` trustline and freeze; ledger freshness; `gateway_balances` obligations.
    The conservative price is the validated pool spot haircut by the AMM trading fee, computed server-side with integers.
  - **Receipt verifier** (`verifyPaymentReceipt`): independently fetched `tx`; requires `validated === true`,
    `tesSUCCESS`, Payment, no `tfPartialPayment`, no Paths/SendMax/DeliverMin; uses metadata `delivered_amount` (never the
    stated amount) and checks it equals the stated amount; exact buyer, receiver, destination tag, memo, currency, issuer,
    ledger window and exact amount. Anything invalid, late or ambiguous is **quarantined** for review: never credited, never
    auto-refunded.
  - **Settlement state machine** (`openSettlement`) in its own SQLite file `infamous-economy-testnet.db`, tables
    `ie_tn_quotes`, `ie_tn_hash_claims`, `ie_tn_settlements`, `ie_tn_transitions`, `ie_tn_inventory`, `ie_tn_quarantine`,
    `ie_tn_reconciliation`, `ie_tn_reward_payouts`. Transitions:
    `payment_verified → burn_allocated → burn_submitted → burn_validated → liquidity_allocated → liquidity_submitted →
    liquidity_validated → lp_received → lp_lock_pending → lp_lock_verified`, with `quarantined` branches and reconciliation.
    Every hash is claimed once globally. State survives restarts.
  - **Burn verifier**: return-to-issuer Payment delivered amount, plus issuer obligations (`gateway_balances`) must decrease
    by at least the 90% allocation.
  - **Single-asset deposit verifier**: `AMMDeposit` with `tfSingleAsset`, exact pair and amount, LP token delta read from
    metadata; fee-impact check that LP received is below the proportional share.
  - **Permanent LP lock verifier**: locker `account_info` must show `lsfDisableMaster`, `RegularKey` =
    `rrrrrrrrrrrrrrrrrrrrBZbvji` (ACCOUNT_ONE) and no SignerList; `account_lines` must show the locker holds at least the
    received LP tokens.
  - **Reward reserve payout**: pre-funded reserve balance, recipient trustline, global event dedup, validated receipt bound
    to the event by memo.
- `server/infamous-economy.js` — optional read-only hook `GET /api/infamous-economy/testnet` reporting Testnet mode status.
  Default remains Gate 2 simulated mode. Adds `pending` simulated outcome and `lastQuote` so the UI can show pending,
  expired and declined states.
- `client/js/infamous-economy.mjs` — shows pending / expired / declined / held-for-review states inside the existing panel,
  which stays clear of `#joy` and `#tbtns`.
- `scripts/infamous-economy-testnet-proof.mjs` — live Testnet proof (not run in CI). Uses only fresh ephemeral wallets from
  the official Testnet faucet. Seeds stay in memory and are never printed or written.

## Live proof run (XRPL Testnet, 2026-12-23 evening ET)

Test token: `IBC`, a Testnet stand-in issued by an ephemeral Testnet issuer. All 24 checks passed.

Ephemeral accounts (public addresses only):

| Role | Address |
|---|---|
| Issuer | `rQJu35uwk7ZrXEHNLiNP7N4HHMG38jrqm5` |
| Pool provider | `r3FoE1HH8zhZuhkUZyvK76UfJHEx3Nwpxa` |
| Buyer | `rL9tAHY3Ba7Hg9VineUCFYLiW8FtnZvuMf` |
| Receiver (economy) | `rBXxbSLMp1FLMgpUfPRahVXuckR1qehyFA` |
| LP locker | `rMrgFsTL5V3GYhKr3Ypm97zBTxumn3Wt7F` |
| Reward reserve | `rLRoL6Jaa8ytisUntWNSjzZaiXLDd1NxEN` |
| Reward player | `r498wzHaedQHYapnVQh7bsVtyyVsFeZ62r` |
| AMM account | `rn7vAu8H2pim9r4qq1x6VWKYN4YvtYW3FX` |

### 1. Issuer and IBC/XRP AMM pool

| Step | Hash | Ledger |
|---|---|---|
| Issuer DefaultRipple | `A692BBFD42A81500A932563D5D7F6894CBF71FAD0DAFC78E1FD7005D39E7321B` | 742040 |
| Issue 10,000,000 IBC to pool provider | `732578CD5755E1D559C78B3A3E2DC588019957E6894E7C41A78F4B48EB21FA86` | 742050 |
| Issue 100,000 IBC to buyer | `D7147740A11B55E893B895EEAA242D010BE84E609D7573F29FC4A92D8AB01DB9` | 742052 |
| Pre-fund reward reserve with 1,000 IBC | `53977F2250254CE8350F3E7A51B94C23785F62087A938723826AA507DC65C999` | 742054 |
| AMMCreate 10,000,000 IBC + 150 XRP, fee 500 | `D3C604CF5E7C93C09EAF536743B5F6EBCD2D385DA90FEA856EDCDC6108F8A447` | 742056 |

Allowlist verification passed: LP token `03785117842E01B0683F93A6D900A9082FEC7187` issued by the AMM account, LP supply
38,729,833.46207416, conservative price 0.000014925 XRP per IBC. Wrong issuer and wrong AMM account were rejected.

### 2. Buyer payment → validated receipt → item grant

- Quote: Pulse sidearm, 10,050.25126 IBC, ledger window 742056–742096, memo `IE3-FFACF31A2AFE8BF1A74143F4`.
- Buyer payment: `C775AA3D98576EF815F114CA46801925380F5E87AC4057BAABA90A0D615923C5`, ledger 742058, tesSUCCESS.
- `delivered_amount` = 10,050.25126 IBC from the exact issuer. Receiver balance 0 → 10,050.25126. Inventory granted once;
  replaying the same hash returned the same settlement; state survived a restart.
- Split: gross 10,050.25126 = burn 9,045.226134 (90%) + liquidity 1,005.025126 (10%).
- Live negatives, both quarantined with no grant: `tfPartialPayment` payment
  `21A5359947FC8C1289165EAE5F86DFF270D1FEB4A5814F82DD7F76D19732090E` (ledger 742060) and underpayment
  `838BD76CF9039B7F9BEFA5CE3A9880316CD8CCA3C39A36F123CB2A8BCF600770` (ledger 742062).

### 3. 90% return to issuer (burn)

- Hash `C45256D7EE266E5A0926CF3B9310021EFFA4275937A314B38767A842237729A0`, ledger 742064.
- Issuer obligations (`gateway_balances`): 10,101,000 → 10,091,954.773866, a decrease of exactly 9,045.226134 IBC.
- Note: returning tokens to the issuer removes them from circulation while the issuer keeps its ability to reissue; this
  proof does not claim reissuance is impossible.

### 4. 10% single-asset AMMDeposit (`tfSingleAsset`)

- Hash `27FC94A9BA519FCD90DDBF0E4373616BA2C6D5A04E7D7F7E396322029339453D`, ledger 742066, flags 524288.
- Deposited 1,005.025126 IBC; LP received **1,941.29626161** (matches receiver LP balance delta and LP supply increase
  38,729,833.46207416 → 38,731,774.75833577).
- Pool IBC 10,000,000 → 10,001,005.02512598; pool XRP unchanged at 150 XRP. Receiver XRP fell only by the 12-drop network fee.
- Proportional share upper bound 3,892.445575518 LP; the single-asset deposit received less, reflecting the internal swap
  and the 0.5% trading fee on the swapped portion.

### 5. Permanent LP lock

| Step | Hash | Ledger |
|---|---|---|
| Locker LP trustline (before blackhole) | `EFF9F8D546823211D2E74347E04BE204FE8D7E5686387B70215E820156194CC3` | 742068 |
| SetRegularKey → `rrrrrrrrrrrrrrrrrrrrBZbvji` | `B895C2969ACDF4286CC162765E65F2000640537546D562304C2D2D60F6D85FC1` | 742070 |
| AccountSet asfDisableMaster | `E1EA2CF6B744F2DEFF6167B3E89CB5B949286781AB5BC4ACA53E2A9EBF085819` | 742072 |
| LP transfer 1,941.29626161 → locker | `B8A4873A421193FA8E604D7BBDCD5E840EB4FFC4EF61A39FE01C4945DCB57D04` | 742074 |

- Before blackhole the locker was rejected (`master_key_enabled`, `regular_key_not_account_one`).
- After: `account_info` Flags 1114112 (`lsfDisableMaster` set), RegularKey `rrrrrrrrrrrrrrrrrrrrBZbvji`, 0 SignerLists.
- Locker `account_lines` LP balance 1,941.29626161. A signing attempt from the locker returned `tefMASTER_DISABLED`.
- Settlement reached `lp_lock_verified`; reconciliation reported no issues.
- Caveat for Gate 4 review: blackholing prevents the locker from signing, but it does not by itself change what the AMM or
  issuer could do to trustlines; the review should confirm the lock assumptions.

### 6. Isolated reward reserve payout

- Server-verified free delivery job completed (receipt `JOB-E26F86C3EED9`), event `job:JOB-E26F86C3EED9` booked once; a
  duplicate booking for another account was rejected.
- Payout 5 IBC from the pre-funded reserve: `D681C6876971504C3846E23913EF7DC0C7FCDBE42352E67FE583038A87609C9C`, ledger 742076.
- Reserve 1,000 → 995; player 0 → 5. Reward recorded `delivered` only after the validated receipt.

## Reproduce

```
node scripts/infamous-economy-testnet-proof.mjs --out /tmp/infamous-gate3-proof.json
node --test server/infamous-economy-xrpl.test.js
```

The offline tests use a mock RPC and need no network.
