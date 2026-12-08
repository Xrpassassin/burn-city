# Roost owned-bird checkout and skill tree

The practice loop remains free. The owned-bird path uses the existing city
wallet sign-in, not a wallet seed. **My flock** selects the bird used by both
the Training Yard and Chicken Run. Each bird has independent free drill XP
on this browser and independently recorded verified KYC3 XP on the server.
These add together, capped at level three per branch. Browser XP is not
trusted for ranked play; there are no ranked rewards, payouts or entry fees.

- First sale: **1 BLACK starter / 5 BLACK deluxe**, paid directly back to the
  approved BLACK issuer. Neither choice changes its default skill levels.
- KYC3: one verified payment to the Estates wallet applies one or more levels (8 XP each)
  across the chosen branches of one owned chicken: Running, Swimming, Flying, or
  Climbing. Stamina remains a free endurance drill. The approved fixed price is **290,000 KYC3 per level**; never
  take a price from the browser. Twelve levels cost **3,480,000 KYC3**
  before any free training, plus the separate XRP network fee. The quote price is computed server-side from the selected levels and all levels settle atomically; USD value can change. The same panel is available from Chicken Run setup.
- Paid orders bind the exact wallet, asset and issuer, amount, recipient,
  memo, tag, sequence and ledger window. Signing links are bound to the
  correct authenticated wallet. The UI asks the player to review in Xaman
  and tap Check payment. The server only submits the checked signed blob;
  it then verifies validated ledger evidence before granting an asset or level.
  The BLACK and KYC3 signing links last five minutes. Each payment has a fixed 120-ledger window. A pending or declined order isn't replaced until complete validated history
  proves it cannot settle. No price is paid for practice workouts.

## Keep disabled until verified

No flags are enabled by this branch. The setup requires Node 22, an existing
trusted mainnet XRPL link, working Xaman project credentials on the host,
production mode, and persistent SQLite storage.

1. Use **pilot mode** first with a wallet whose owner explicitly agrees to the
   separate checkout transaction. Set `ROOST_CHECKOUT_PILOT_WALLETS` to the
   approved public wallet address(es) and `ROOST_BLACK_CHECKOUT=pilot`.
   For KYC3, set `ROOST_KYC3_SKILL_CHECKOUT=pilot` independently to
   test the approved **290,000 KYC3** amount with an authorized wallet.
2. Verify both flows with the real provider using the pilot: inspect the
   Xaman signing-only envelope and record one validated receipt, confirm the
   bird or level is awarded once, confirm after a reload/restart that it is
   still selected/visible, and prove a second wallet cannot submit/check the
   first wallet’s order. Check that the saved KYC3 credit is exactly what
   the Estates wallet received. The local fixture amount is not a retail price.
3. To expose checkout more broadly after the provider checks, set
   `ROOST_CHECKOUT_PROVIDER_VERIFIED=1` and change the particular mode
   from `pilot` to `1`. Each currency has an independent switch.
   Removing its mode stops new quotes and submissions without blocking
   recovery of already-validated transactions. Never store signed bearer
   blobs in SQLite or allow arbitrary recipients.
4. Resale, automatic burning, multiplayer races and ranked play are separate.
   KYC3 transfers in this branch go to the Estates wallet; no burn is sent
   by checkout. Follow the independent burn policy, never seller proceeds.
