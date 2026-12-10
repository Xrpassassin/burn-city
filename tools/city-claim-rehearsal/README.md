# City-local item claim rehearsal

On Node 22.13 or later, run `node --test tools/city-claim-rehearsal/*.test.cjs`. All data and effects
are simulated. The game does not import this directory.

- Pilot only fixed-price feed and cosmetics in Sol City and Sui City. BURN City
  rules and free-to-enter races are unchanged. No stakes, prize payouts, bridges,
  treasury transfers, swaps, or signer.
- The city determines the chain. A launch-approved private configuration must
  bind the exact asset and program on that chain, never a ticker. Publish no
  unreleased identity in fixtures, GitHub, or client-side configuration.
- A future server-side adapter must independently check authentic finalized
  chain data and prove an actual reduction in supply, not just a transfer.
  It must bind the payer and the purchase quote, and define safe recovery for late
  or unmatched burns. The browser cannot supply an authoritative proof.
- The optional SQLite fixture ledger records the simulated entitlement and
  both replay keys in a single insert. Tests close and reopen it to verify the
  grant survives and neither the quote nor the burn operation can be reused.
  It is not connected to production inventory. A real pilot still requires
  verified adapters, durable production settlement and recovery, and a
  pre-signing confirmation of the irreversible action. Keep the public reveal,
  payments and item delivery independently gated.
