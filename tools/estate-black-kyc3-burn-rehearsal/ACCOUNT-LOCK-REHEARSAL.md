# Synthetic shared account lock rehearsal

This is a **simulation-only** coordination proof; not production code, wallet access, a signer, transaction builder, authorization filter, or a deployment recommendation. No real account addresses, tokens, secrets, network endpoints, transaction construction, ledger data, or fees are used. It is a separate model from the deposit/issuer-return rehearsal.

## Audit at BURN City main 913c93d

- The shared Estates treasury transaction executor and the legacy hourly payout executor coordinate through SQLite pending/preparing states and conditional updates. See `server/estate-treasury-transactions.js` lines 44–73 and `server/estate-payout-executor.js` lines 63–114. The current transaction purpose allowlist does not include BLACK/KYC3 issuer returns.
- The monthly executor (the current intended cadence) has its own `estate_mp_txs` journal and signs/submits through that distinct route: `server/estate-monthly-executor.js` lines 92–126. It must participate in a common account-scoped interlock, not be assumed covered by the other tables.
- The existing generic game burn job has its own direct signer/submit flow: `server/burn.js` lines 28–45. Its configured signer account could overlap Estates, but public source cannot establish the runtime address or enablement.
- The Jetpack IMG job stores its own signed batch before submitting, uses the Jetpack-configured treasury address, and could share a signing account depending on deployment configuration. See `server/img-burn.js` and `server/jetpack.js`. We cannot infer live configuration from defaults.
- Therefore, adding a new SQLite lock in the standalone BLACK/KYC3 coordinator alone is insufficient. Inventory and verify every actual writer for the exact controlled account, including external/manual signers and multiple server instances. Only then can a single owner-controlled signer/arbiter enforce the account-scoped durable lock; a model cannot prove that enforcement exists. Do not enable automatic burns while any writer can bypass it.
- The live transfer controls, wallet key material and deployment configuration remain untouched. Existing signers are not accessed.

## Proof

The model accepts only synthetic account names and intent identifiers. A SQLite atomic write plus one non-applied intent per account serializes all seven modeled job families. Submitting a synthetic fingerprint does not release the lock. Pending, preparing after restart, unknown or held outcomes keep the lock. Only matching successful modeled validation followed by durable application releases it. Same intent replay stays recorded and different account identifiers can progress independently. No TTL or automatic abandonment.

The sequence progression is deliberately simplified and fail-closed: exactly +1 after a successful applied synthetic intent. It is **not** a production XRPL account sequence implementation and cannot safely handle external transactions, failed validated transactions, tickets, or multi-signer account changes. Actual ledger reconciliation and secured signer validation remain separately required. Existing model proof does not implement durable real hash recovery, network fee reserve logic or purpose-specific transaction authorization; those remain in the separate deposit rehearsal and future reviewed integration.

Run with Node 22+ supporting node:sqlite:
```
node --test account-gate-rehearsal.test.cjs
```
All five tests pass under Node 24.24.0, including simultaneous independent processes competing for the same synthetic account, held/prepared/submitted restarts, sequence/replay, engine isolation, and separate synthetic accounts. No actual burn or signer access.
