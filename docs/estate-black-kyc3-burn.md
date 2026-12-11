# Estates BLACK and KYC3 issuer returns

## Currently verified

The user approved **all future BLACK and KYC3 deposits only** to the Estates treasury. Both exact trustlines on `rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb` were zero at validated mainnet ledger **108834672** (2026-12-07 22:00:50 UTC). The first eligible ledger is **108834673**. Never move the baseline forward to fix a scanning problem. Match both currency and issuer. Return each token directly to its own issuer; this burns the returned units, but it does not guarantee the issuer can never issue new units. No native XRP is sent as a payment (the XRPL transaction fee is still in XRP).

- BLACK: `424C41434B000000000000000000000000000000`, issuer `rsTpWqoecj7SvakE7N1H82zWEKyCxRx1wW`.
- KYC3: `4B59433300000000000000000000000000000000`, issuer `rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn`.

## This preview

`node scripts/estate-black-kyc3-burn-preview.cjs` pages complete validated history through a fixed ledger, reads balances at that same ledger, classifies actual receipts, and emits unsigned issuer-return drafts or explains a hold. It is strictly read-only: no wallet, signer, submit, endpoint, scheduler, or production activation. The existing alert remains independent. Tests: `node --test server/estate-black-kyc3-burn-plan.test.js`.

It fails closed on unproven history, unexplained credits/debits, missing or frozen trustlines, and balance mismatches. A transfer can be delivered for less than its nominal request; use the verified trustline delta and metadata-delivered amount, not the nominal amount. Unclassified credits and manual outflows require review, not a sweep. Signed receipts retain their hashes; repeated scans do not by themselves authorize repeat burns.

## Prerequisites to enable production signing

1. Verify the production configured Estates signer actually resolves to this address without exposing the seed; verify the XRPL network and both trustlines. Do not repurpose the Estates payout switch or accept a seed in chat. Provide a separate opt-in switch with a public read-only status that reports actual availability, checkpoint, pending/held counts and last validated hash, not secrets.
2. Use the existing treasury transaction journal and pause/fee gates. Extend its allowlist with a dedicated purpose and its own strict exact Payment envelope: issuer destination matches Amount issuer, fixed token and source, no paths, conversion fields, partial-payment flags, tags or XRP payments. Check XRP reserve/fee headroom, a pinned recent validated snapshot, and that duplicate, uncertain or pending receipts are blocked. Respect both the legacy and current monthly treasury signing engines; share a single account-level lock rather than a separate signer that can race payouts.
3. Persist the validated source receipt set and intended exact return before signing. Persist signed hash, wallet sequence and expiry before submit. Replay safely after restarts; on unknown submission state, prove the outcome or prove validated-ledger expiry with complete history before retrying. Reconcile validated success, exact issuer credit/delta, and recognize completed outgoing hashes during later scans. Test partial delivery, wrong issuers, stale/gapped history, a crash before/after submission, retries and concurrent payout jobs on testnet or a simulated ledger. No mainnet test transfers or wallet restarts are part of this preview.

## Roost resale

Roost checkout and resale are not live. When adding seller listings, keep seller proceeds in a direct buyer-to-seller BLACK payment, never as a temporary deposit to the burn wallet. A future platform fee to the Estates treasury would be separate; none is specified or enabled here. Use a fixed-price listing, seller ownership verification, an exclusive short reservation, a verified exact BLACK receipt (fixed buyer, seller, issuer and amount), and transfer game ownership once after settlement. Canceling or expiring an unpaid listing must not move either funds or the bird. Do not enable resale until durable ownership and receipt recovery work end to end.
