# Estates expansion and batch checkout

**Preview / offline validation only.** This change does not release lots, remove a live cap, create a Xaman request, transfer XRP, or change production settings. Existing purchases, upgrades and wallet access stay as they are.

## What the buyer should see

- Districts with distinct street layout and density: Trailer Parks, Apartments, Starter Homes, Family Homes, and Mansions. Existing addresses, IDs, ownership and world positions are immutable.
- Open new districts under an operator-approved inventory policy. Replenishment can create stable unbuilt plots before checkout; once the exact cart is shown, signing never adds, drops, substitutes or reprices a lot. Construct a purchased building only against finalized ownership, not a quote or a signature alone. Map loading is paged by block; the directory is filtered and paginated. A 1,000-lot preview is not 1,000 rendered homes on a phone at once.
- In the directory, select individual lots, a quantity from a tier/district, or all available homes in scope (starter, family and mansion; not trailers or apartments). Show group counts, item prices and one server-confirmed XRP total, plus ordinary ledger fee disclosure. At today's catalog price of 3 XRP each, 150 trailers would total **450 XRP before network fees** if the quote confirms that price and the lots are released.
- Show estimated cost before reserve; never silently swap in different lots, shrink a cart, or raise its price. A conflicting lot returns the failed cart to review with the exact unavailable lot IDs. If the buyer accepts a different batch, require a fresh confirmation and create a new immutable quote.
- The 150-property maximum per checkout is an operational safety limit, not a permanent ownership limit. Releasing more inventory and changing the current ownership rule are separate launch decisions. Permit one live batch per wallet with a short reservation window, request limits and an open-in-Xaman recovery screen. Public sale-availability flags remain separate from payout switches.

## Booking and payment boundaries

1. Resolve each lot and price on the server against the same released catalog snapshot. Compute the exact total once using integer drops. Bind buyer, list digest, terms digest, expiry and idempotency key. Hold every lot using the same database transaction and uniqueness boundary as single checkout. Fail the whole operation on ownership, an active reservation, or an unresolved payment for any lot. Do not call Xaman while holding a SQL transaction.
2. Commit the complete hold before generating any signing request. Persist an idempotent checkout start and bind the single provider payload. A process crash after Xaman receives the request must not make those lots sellable. In-flight or potentially signed requests stay held; TTL alone is only enough for unsigned, never-offered reservations. Require validated ledger evidence that a finite-window payment cannot still settle before releasing a possibly signed hold. Where validated scan coverage is incomplete, hold for review.
3. Verify one validated successful native-XRP payment against the authorized buyer, destination, exact delivered drops and expected batch memo. Reject partial payments, alternate routes, changed or expired quotes, and reused hashes. Only the existing trusted server-side verifier may authorize settlement. Never accept a browser-supplied hash as proof.
4. Persist a single receipt with the actual transaction hash and a join to every exact child lot. Apply ownership, history and allocations once in an atomic database commit. Current ownership uses a one-property-per-hash contract, so do **not** fake individual transaction hashes or write multiple legacy rows using the same unique hash. The final migration must keep the actual receipt discoverable from every property, preserve earlier records, and protect reconciliations, treasury journal, resale and downstream share readers from double-counting.
5. Emit history/receipt links only after commit and run effects asynchronously and idempotently. Treat treasury funding schedules and payout eligibility as existing independent policies; an estimate of share units is not an earnings estimate.

## Required evidence before public activation

- Two genuinely concurrent checkout requests (including single vs. batch) for a partly overlapping selection: one gets a complete hold, the other gets no payment request and no partial reservations.
- Delayed signature, duplicate webhook/click, restart after reserve or provider call, validated payment just before the deadline, failed and partial payments, unavailable history, exact network/destination/price checks, and no automatic rebooking after an ambiguous payment.
- One real **testnet** receipt for a safe mixed-tier cart with every lot exactly once, total journal amount unchanged after replay, same real receipt linked across lots, and ownership/public listings/portfolio/upgrade/transfer paths reconciled. Cover the 150-lot checkout boundary and a 1,000-lot district separately. No mainnet pilot until a separate explicit launch decision covers the released inventory, economic implications of the ownership change, terms, operational limits and rollback.

## Offline demand rehearsal
The optional server-side rehearsal uses the same stable IDs as the district layout. A maintenance pass tops up a tier when its available lots fall below four; it targets twelve or its configured district limit. A quantity request can reserve new stock and existing free lots inside a single database transaction; a losing request rolls both stock and reservations back. The rehearsed limits are 1,000 total released lots per tier and 150 lots in a combined cart, not a removal of live ownership caps. No HTTP route instantiates this mode. Real construction and ownership, one-to-many receipt migration, and a signed testnet end-to-end run remain launch prerequisites.

## Open the planning preview locally

From the checked-out draft branch, run `python3 -m http.server 8080 --directory client` and open
`http://127.0.0.1:8080/estates-expansion-preview.html?preview=1`. Switch scenarios, districts or blocks,
then use the **Estates bulk cart preview** to review a simulated estimate. It does not contact an account,
reserve anything, create a signing request or change live stock.

### Cedar neighborhood layout preview

For a 150-new-lot map rehearsal the planner uses a released total of 160
trailers: 10 legacy lots plus 150 new Cedar lots across four adjacent blocks.
Low-speed streets run off a continuous feeder and sweep into paved turnarounds.
Each Cedar lot has a driveway that meets the curved road and a longer, narrower
trailer footprint. Road, curb, driveway and marking geometry is batched per
streamed block. Legacy lots and other districts are unchanged. This confirms
the layout, not a reservation for a connected 150-lot park; a production preset
must pin and settle the exact contiguous inventory. Existing preview lot IDs
are preserved; Cedar preview coordinates are updated before first release.

### Optional project funding / DEV marker (not live)

Start with XRP by default. Propose DEV eligibility at 75 XRP cumulative in
verified settled primary purchases, including purchases before the feature.
One 75 XRP primary property qualifies, just like 25 at 3 XRP. Count each real
payment receipt once, even when it covered several lots. In this draft,
gifts, upgrades, resales and current appraisal do not count. No role is
granted from a quote or unsigned request. Sponsor status does not let the
developer control gifts after recipients accept.

Separately, let eligible existing owners request a payout-token preference
without repurchasing; the preview rehearses it with sample purchase history.
Treat payment-token funding and payout preference as distinct reviews. A
preference never makes the holder eligible for additional rewards, is not a
promise of payment, and does not bypass token allowlists, trustlines or review.

The browser rehearsal displays reserve, issuer, liquidity and price risks and
requires acknowledgment to review the proposal. It does not validate ownership
of the issuer, create a trustline, generate a token quote, approve a pool, or
move funds. Production would need a reviewed issuer allowlist and reliable
valuation, custody and rate limits; preserve the XRP option. The illustrated
net split is not an investment return or live configuration.

### Non-overlapping DEV areas and later extensions

A project area is a set of exclusive Cedar parcel IDs, not a rectangle that
includes roads or other owners' lots. Projects can border one another and share
public roads. A verified area sponsor can review buying up to 150 additional
available lots that adjoin the original area or a connected extension. Never
allow a disconnected parcel, overlap another DEV area, use a neighboring area
as a bridge, or move existing boundaries. Gifts do not move a lot out of the
area, and area sponsorship never grants control over an accepted gift.

The local Cedar rehearsal validates the map and exact additional lots only.
Before checkout, production must verify the sponsor and atomically reserve
both the available property IDs and their exclusive area assignment. Persist
new membership only on validated settlement; a race either reserves the full
request or nothing. No checkout or authority is created by the preview.

### Testnet-only one-receipt title run

`node scripts/estates-cedar-testnet.cjs --send-testnet` is explicit and not
run by CI. It uses fixed XRPL Testnet endpoints, verifies network ID 1, and
generates fresh throwaway wallets. It uses faucet test XRP only and aborts
before payment if the faucet cannot fund the exact 450 test XRP purchase plus
reserve and fee allowance. No production keys, app wallet, mainnet host,
Xaman request, payout, or issuer/trustline changes are involved.

The run reserves the 150 new Cedar IDs (0011–0160, excluding legacy lots),
verifies one signed transaction through the batch receipt verifier, then
writes 150 individual titles into an isolated fixture database based on that
one receipt. Replay must assign no further titles. This is not production
settlement or a full gift/resale test; the live ownership schema and shared
checkout/gift locks still require reconciliation and rollout review.

### Cedar extension proposals

The offline `planCedarExtension` helper suggests 1–150 available parcels nearest a verified sponsor's existing connected area. It never uses another project's parcel as a bridge, even if a stale availability list marks that parcel free. If the existing survey cannot fit the full request, it returns no partial plan. A fresh, expanded survey can supply new adjoining parcels without moving any existing building. This is a proposal only: it does not assign membership, reserve stock, purchase lots, or change the live map.

### DEV bulk checkout with automatic holder distribution (draft)

`server/estate-bulk-dev-checkout.js` joins the offline batch core (#844), the holder
distribution planner and direct-assignment rehearsal (#989), and the connected Cedar
footprint/outward survey (#990):

- A qualified or new buyer reserves 1–150 connected Cedar lots in one checkout. Lots are
  chosen and held inside one `BEGIN IMMEDIATE` on the shared SQLite lot lock, so
  simultaneous DEV checkouts get disjoint permanent property IDs.
- Distributing to selected wallets or the top 10/25/50/100/150 holders requires 75 XRP of
  verified settled primary purchases. Only `kind: 'wallet'` rows count; AMM and exchange
  rows are skipped. The plan is pinned to the checkout before payment.
- Titles are written only after the trusted verifier accepts the validated ledger receipt.
  Each lot gets one `estate_bulk_titles` row (permanent ID, owner, sponsoring DEV, shared
  receipt hash) and one exclusive `estate_bulk_dev_areas` row. Gifted lots go straight to
  the recipient; the rest stay with the DEV.
- Replaying the same receipt returns the saved result without new titles; reusing a receipt
  on another checkout is refused. `recover()` finishes a settlement interrupted between the
  receipt journal and title writes, exactly once.
- `estate_property_ownership` (UNIQUE `purchase_tx`) is not written. Moving bulk titles into
  live ownership and payout readers remains a separate reviewed migration.

Local phone preview (simulated ledger, localhost only):
`node scripts/estates-bulk-checkout-preview-server.cjs` then open
`http://127.0.0.1:8097/estates-bulk-checkout-preview.html?preview=1`.

Signed Testnet proof (explicit, not in CI): `node scripts/estates-bulk-dev-testnet.cjs --send-testnet`.
