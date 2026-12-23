# Sending one Estate to another wallet

The localhost-only Owned Properties preview (`/estate-properties.html?estateGiftPreview=1`)
rehearses choosing one lot, entering the full classic XRPL wallet address, and
reviewing both addresses. The preview never writes, signs, sends an invite,
changes owner, or pays XRP. Address format is checked for usability, not
checksum or wallet control.

## Proposed live flow

1. From an owned lot, **Send Estate** opens a review naming the lot, destination,
   existing upgrades, price (0 XRP), and the separately approved treatment of
   yard content and rewards. Verify the classic address with the installed XRPL
   library; disallow self-send, tagged/shared exchange destinations and wallet
   caps that the product requires. Never ask anyone for a seed phrase.
2. The current owner authorizes that specific property and destination with
   fresh wallet approval. Create one expiring, cancellable pending offer; an
   offer by itself grants no access or ownership. The recipient sees it when
   signed into that exact wallet, and can decline or accept. A shared link
   identifies the offer, never approves it.
3. An acceptance transaction conditionally moves exactly that property. Recheck
   current owner, recipient, expiration, recipient cap and pending purchase,
   resale and upgrade state together. Reject replays and active conflicts.
   Preserve the original purchase record and immutable property ID. Write a
   distinct transfer history entry without fabricating an XRPL payment hash.
   Remove the old owner's delegated access rather than letting it persist.

## Release block: ownership and rights are currently coupled

Resale settlement currently updates the account in `estate_property_ownership`.
Reward ownership snapshots read that table. A gift that writes the same account
field can redirect future distributions even if its purchase price is zero.
Do not implement it by pretending it is a resale, or by zeroing share units.
Before enabling a live gift, approve the treatment of previously accrued
rewards, pending distributions, future payout rights, and the cutoff. Treat
earned payouts as historical obligations, not a balance silently assigned to
the new player. If game ownership and payout rights must remain separate, first
establish distinct authoritative records and migrate them in a reviewed change.

Physical improvements should stay with the same lot. Decide whether a personal
saved yard design remains with the sender or is explicitly included; do not
copy it implicitly between wallets. Preview does not touch shared-yards #983.

Release checks: receiver-only acceptance; expiry/cancel; same/invalid wallet;
concurrent owner changes or purchase/resale/upgrade; capacity and replay;
pre/post-cutoff reconciliation; prior invitations; full audit history; mobile
sender and receiver; no payment or wallet custody for the gift action.

## Project holder selection

The prototype includes a static holder picker with an issuer and currency code
field. A developer selects a recipient for one Estate they already own. The
sample accounts and balances are not holder data or a recipient whitelist.

A live XRPL asset is identified by **issuer and currency code**, not ticker or
issuer alone. When an issuer has multiple currencies, make the user choose one.
Reuse the validated, paginated `scanHolders` logic, not the private Wallet City
snapshot or its access permissions. Pin all pages and classifications to one
validated ledger. Positive direct balances only; do not count LP exposure as
direct holdings. Exclude AMM accounts using authoritative account metadata,
not pool-name heuristics. Exclude issuer, known burns, exchange/shared custody
and accounts whose classification cannot be verified. Show the snapshot time,
coverage and pagination; never mark partial results complete. Picking a holder
does not prove the sender owns or manages that token.

For that first release, keep the picker read-only and the recipient one per lot.
For batch offers, explicitly map each selected wallet to a different owned
Estate, show the whole mapping before approval, and require a separate
acceptance for each. Never silently pick a property or send a batch after a
snapshot refresh. List holders without making any claim about an individual's
identity or malicious intent. No holder receives an estate without accepting.

## Payout-bearing project park: offline review case

Selected design for review, not a release approval: a project buys a contiguous
set of trailers in one checkout. Keep the project name and DEV sponsor marker
on the park, not on individual ownership permissions. Give each trailer a
permanent property ID; an NFT is not needed for internal records. Only the
verified current owner can authorize a gift, and the named wallet must accept.
The recipient then holds the normal upgrade rights. Successfully settled
upgrades increase that trailer's future allocation weight under the existing
rules; allocations are variable and may be zero.

Run the isolated rehearsal from the repo root:

```sh
node scripts/estate-project-park-rehearsal.cjs
node --test scripts/estate-project-park-rehearsal.test.cjs
```

The example has two equal-weight trailers. A 4,000-unit receipt earned before
the acceptance still goes to the sender when processed late. The next receipt
splits 2,000 / 2,000. A settled 6 XRP synthetic upgrade adds two weight units
under the existing rule, so the last identical receipt splits 1,000 / 3,000.
These are test input units, not a forecast or a payment. The rehearsal uses
the existing pure hourly allocator on distinct catalog trailer templates; it
does not make the new IDs eligible in production or model pool funding, other
routes, fee execution or NFT settlement.

Before any release: counsel must review the purchase, gift and payout-linked
upgrade together. Agree on the authoritative cutoff for each reward source
(including how to handle uncertain ordering or earning periods that cross the
cutoff). Preserve immutable receipt-time owners and weights, reconcile prior
accruals and pending plans, and do not infer historical rights from the current
property owner. A late receipt and a late payout from an already frozen plan
are separate cases. New catalog IDs need an explicit accounting migration;
the preview uses a mapping solely to exercise existing math. Bulk checkout
still needs real receipt-to-title settlement and signed testnet reconciliation
in [#844](https://github.com/Xrpassassin/burn-city/pull/844). Never enable a
production switch from passing synthetic tests alone.

## Recipient acceptance: SQLite rehearsal

Run `node --test scripts/estate-gift-acceptance-rehearsal.test.cjs` on Node 22+.
The isolated fixture store tests expiry, cancel/decline, stale titles, operation
locks, recipient capacity, replay, and rollback when the transfer history
cannot be written. Independent SQLite workers compete for the last slot in
one recipient wallet: exactly one transfer can commit. Title, offer status,
and audit entry commit together; the DEV sponsor and upgrade weight stay
with the lot. Expiring an offer never changes ownership.

This is not a wallet integration. The test injects actor identity, lock state,
and clock, and does not touch the production schema, real inventory, or funds.
Live integration still needs authenticated action-specific wallet approvals,
shared production purchase/resale/upgrade locks and limits, and a reviewed
reconciliation design. A fixture acceptance timestamp is not evidence of
when any reward was earned.

## Distribution planner rehearsal

Run `python3 -m http.server 8080 --directory client` and open
`http://127.0.0.1:8080/estate-holder-distribution-preview.html`. Pick sample
wallets manually or select the top 10, 25, 50, 100 or 150 eligible holders
by exact balance. Set one or more lots per recipient. Preview shows the exact
lot-to-wallet mapping and unassigned lots. Over-cap and under-stock plans fail
whole rather than silently dropping recipients. The planning core also supports
an explicit count override for a selected wallet. Browser UI uses one count for
the full group in this draft.

This does not load real holder data, create offers, open a wallet, or transfer
any titles. A live version must use a verified snapshot and current inventory,
apply recipient eligibility and capacity rules, revalidate the reviewed mapping
before assigning titles under the DEV-specific rule below. Ranking is by
balance, not odds or a lottery; ties use the address as a stable tie-breaker.
The source must classify pools, custody, and uncertain accounts before planning.

## DEV batch gifts: automatic title assignment

For the approved DEV batch design, this replaces the recipient-acceptance
step described in the earlier rehearsal above. A fresh verified sender approves
the exact lot-to-eligible-wallet mapping at a specific snapshot. The exact
approved batch settles in one transaction or not at all. Recipients do not claim
or sign for a property. Recipients can see it when they later sign in. Sponsors
retain no rights to modify a gifted lot. Existing eligible upgrades and the
physical yard stay with the parcel. This decision does not turn on public
gifting, change personal gifts, affect real balances or bypass wallet rules.

The cutoff for a DEV gift would be the finalized assignment, not a sign-in or
a payout time. Previously accrued rewards stay with the prior owner. A new
owner is eligible for future payouts only under a separately reviewed policy;
token delivery additionally requires a compatible trustline and receiving
account. No payout is implied or guaranteed merely by assigning title.

`node --test scripts/estate-auto-assignment-rehearsal.test.cjs` uses only an
isolated fixture. It exercises a full top-150 plan, exact prior approval,
one-time commit, capacity, stale title and eligibility conflicts, and rollback
even if a later audit write fails. Production still needs verified sender
authorization, a real snapshot and custody classification, shared
purchase/resale/upgrade locks, a documented eligibility or opt-out policy,
and review of ownership and payout semantics before activation.
