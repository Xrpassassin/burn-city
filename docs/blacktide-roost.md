# The Roost on the Blacktide party ship

Board the existing party ship from its lake gangway. From the main deck, walk toward
the bow and look for **THE ROOST**. Use the regular interaction (E on keyboard or
the on-screen action on a phone), then select **Start exhibition**. The game draws
two different mutations. Birds wait inside separate deck cages; the gates open
before they walk out, then close after both return. **New lineup** rerolls the
birds and their stats. Closing
the scorecard doesn't start or pay another match.

The current exhibition is local to the device. Mutations affect the simulation:
Copper Comb has a strong charge, Ghost Feathers gets an early dodge bonus, and
Double Yolk can land a feint or lose stamina arguing. Birds compete on stamina and
recover after a bout. There is no blood, death animation, or user payment.

## Multiplayer handoff

`server/chicken-arena-settlement.js` is a tested accounting function, not a live
match service. Do not wire it to the real economy. Use only free, nontransferable
arena play credits; never accept or pay XRP, real IMG, tokens or redeemable value.

- Use authenticated server-side IDs, one team per player, credit reservations,
  and a round lifecycle (open → locked → settled or refunded). Don't trust client
  player IDs or balances. Hide the lobby until that lifecycle is ready.
- Authoritatively lock the full roster before the draw. At least one distinct
  funded player on each side is required. The draw is 50/50 and does not use
  chicken stats. Shared animations should replay the already settled result.
- In one durable, idempotent transaction, persist the draw, receipts, credit
  debits/refunds, and matched-stake proportional payouts before publishing a round.
  The function prorates unmatched stake back on the larger side and calculates a
  simulated 3.22% sink; keep that labeled as simulation, not an on-chain burn.
- Add integration tests for concurrent joins, one-sided timeout, disconnect,
  crash/restart, duplicated settlement, replayed receipts, and two browser clients.
  Public rounds need a consistently authoritative service across Fly instances.

Asset provenance is in `client/assets/chicken-arena/SOURCES.txt`.

## Holding row

Six chickens wait in reserve pens behind the corner cages, within the
ring footprint. Each rotation starts with an eight-bird roster. **Call up
reserves** swaps the pairs without rerolling names, mutations, or stats. The
feed buttons run a cosmetic grain-peck only and leave the roster and fight
outcome alone. Free feeding remains available, no wallet required.

## Optional treasury tip

The separate **Tip 0.05 XRP** control buys cosmetic grain for the selected
reserve pen. Xaman must approve the 50,000-drop XRP payment (the network fee is
separate). The server binds each invoice to the existing city wallet sign-in,
configured BURN City treasury (`TREASURY_ADDRESS`), network, a unique tag, and
a dedicated memo. Only exact, validated XRP delivery settles a receipt. One
receipt serves grain once; reopening the Roost can resume an uncollected feed.
Neither free nor paid feeding changes fight stats, results, or eligibility.
No wager, prize, burn, seed, or outgoing treasury payment is connected.

`ROOST_FEED_PAYMENTS=0` disables new tips without blocking free feeding or
collection of already-paid grain. The signed-payment flow needs the existing
Xaman credentials and the matching XRPL network. Never test with mainnet funds
without a wallet owner's explicit approval; CI stubs Xaman and the ledger.

## Flock loft and cosmetic preview

Two corner cages plus six reserve cages, two of them stacked. The same eight
birds rotate in pairs; the current XRP feeding affordance still supports its
original two pens, and all six reserves can be fed for free.

For QA, append `?roostpreview=1` to the web game. The Roost dialog shows a
sample chicken with layered feather finishes, goggles and neckwear. The sample can enter an
exhibition but is not a purchased asset; there is no wallet write, exchangeable
reward, ownership registry, NFT, or marketplace in this preview.

## Fight presentation

In-ring health bars show the remaining endurance of each bird on each beat;
the scorecard has exact values and a local sound toggle for the original
synthesized clucks. The winner wears a rotating gold crown and struts before
returning to its cage; a draw crowns neither bird. Reduced motion suppresses
the strut. No reward, permanent bonus, or token transfer is involved.

## Requirements for real ownership and resale (not enabled)

Approved starter price: **1 BLACK**. Deluxe finish: **5 BLACK** with no changes
to stats. Both may be resold at a separately specified, fixed price.

Use a server-owned bird ID and owner, with the look saved on the bird, not
browser storage. A first purchase must bind the quoted exact amount and
issuer/currency to a single buyer-approved receipt; grant one bird only after
ledger verification. Verify the chosen issuer-return destination before
describing it as a permanent burn. All match outcomes must remain independent
of purchase, mint, sale, and rewards. Cosmetics never change stats.

A player resale would be a separate fixed-price sale of the bird, not a bet,
cash-out, or guaranteed buyback. Price, currency, buyer/seller trust-line
checks, reservation expiry, exclusive transfer, and receipt reconciliation
need approval and review before launching. Keep payment paths out of Steam.

## Companion preview

With `?roostpreview=1`, open the wardrobe, name the sample chicken, and tap
**Take on a walk**. The named, dressed bird follows your recent grounded steps
in the city, quickening its gait when behind. It hides while you boat, leave
the city, or send it into an exhibition; it rejoins on foot. Return it via
the wardrobe. Only the preview name is stored in the browser. No wallet,
server ownership, other-player replication, or new payment is involved.

While the sample chicken is following you, you can use **Kick [name]** when
nearby (E or the mobile action prompt). It's a short cartoon tumble and
cluck. The chicken lands at its original footprint and keeps following;
no damage, stats, score, ownership, or payment is involved. Reduced-motion
settings replace the tumble with a small hop.

## Training yard preview

Open **Chicken Training Yard** with `?roostpreview=1`. Free drills improve running, swimming, and flying for Chicken Run. Agility and stamina drills remain available. Clean obstacles earn XP after a finished run. Levels cap at three and affect only the browser's practice bird.
The KYC3-themed grain button is a free cosmetic feed sample; it never reads
or spends a wallet balance or changes XP. This is not ranked or backed by
server-owned progression. A ranked release needs authoritative server XP,
fair matchmaking, and no purchasable combat advantages.

The preview character sliders layer alignment tint, kind or stern brows,
and scary or soft crest styling over feathers and accessories. The
intensity control is freely adjustable in preview. A future fixed-price
KYC3 cosmetic unlock can set a maximum intensity; it must never be read
by training, matchmaking, or the fight simulation. The treasury trust
line and KYC3 issuer/destination and burn policy are not configured by
this update. House bots fill the local exhibition opponent slot; no
ranked queue, owned cosmetics, or ranked payouts are enabled.
## Offline ownership, receipt, and wardrobe work

The internal ownership store binds a first-sale order to the signed-in buyer,
server catalog, memo, destination tag, account sequence, and finite ledger
window. The UI timer is not a settlement cutoff. A receipt found after a tab
close, app restart, or quote timeout still grants the same bird if it landed
inside the original ledger window. Issuer returns require the exact buyer
trust-line debit, not just the amount printed on the transaction. Shared claim
replay and the grant are idempotent; the bird and paid order commit together.

This milestone does not publish a signing link, accept funds, or expose any
checkout route. Before enabling a separate rollout, verify Xaman preserves
the pinned sequence and last ledger; add a history-backed reconciler for
missing callbacks; and test both successful and definitively expired orders.
Never offer a replacement payment after an elapsed wall-clock timer alone.
A replacement needs authoritative finality and complete ledger history.
Label the payment an issuer return, not a verified permanent burn. Resale
must preserve the bird ID and outfit and is a separate workflow.

See [XRPL reliable submission](https://xrpl.org/docs/concepts/transactions/reliable-transaction-submission)
and [Payment issuer rules](https://xrpl.org/docs/references/protocol/transactions/types/payment).

The signing adapter only produces a request with `submit: false` and has no
broadcast method. It accepts a signed blob only for the order's bound Xaman
payload UUID and exactly matching payment (including sequence, ledger window
and a capped fee). The draft restricts signing to a single master key; a later
integration may support other authorized signer types after separate tests.
The payload UUID and computed hash survive restarts; the bearer signed blob is
not stored in the database or exposed by a status lookup. Recover it from the
same Xaman payload and recheck it before use.

The expiration adapter checks the complete validated range and scans bounded
account history with pagination. A missing page, changed range, outage, or
ambiguous issuer payment leaves the order unresolved. A candidate payment
must still pass receipt verification. If history conclusively contains no
matching payment after ledger expiry, the player can get a fresh quote.
No real or testnet wallet was used for these fixture tests. A future adapter
must also verify the ledger connection's network, use the same trusted
history endpoint for the complete scan, serialize Xaman payload creation,
and return only a bound sign link to the correct authenticated wallet.

See [Xaman payload lifecycle](https://docs.xaman.dev/concepts/payloads-sign-requests/lifecycle)
and [XRPL account history](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/account_tx).

The ownership store now supports persisted, owner-only wardrobe changes. Each
write requires the current wardrobe revision and validates the shared Roost
catalog. Only deluxe owners can select Midnight on an owned bird. Saveable
fields are name, feather finish, face accessory, and neck accessory. Purchases
and wardrobe changes do not change racing skills or fighting stats. This is
backend-only: no wardrobe route, checkout route, Xaman submit path, or resale
is enabled. An authenticated adapter must use the verified session wallet, not
an owner field from the client, and pass both live-network integration tests
and restart/recovery tests before exposing paid checkout.
