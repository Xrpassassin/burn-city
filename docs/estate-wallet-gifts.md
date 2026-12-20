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
