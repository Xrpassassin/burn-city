# Wallet City Firekeeper Edition

Use **More → Wallet City · Firekeeper Edition** while signed in with Xaman
using the wallet that currently holds a Firekeeper from BURN: The Sacred 20.
The separate **Wallet City** entry and its existing invite list do not change.

The Firekeeper layer shows core and community token districts and aggregate
samples of their largest clean XRP-AMM trades. If the exact token has a tower
on the current map, select **Visit tower** to head there. This edition does not
return wallet addresses (other than public token issuer IDs), wallet holdings,
transaction hashes, funding trees, trails, or exchange deposits.

Ownership is checked against the exact existing Firekeeper issuer and taxon
and the decoded internal NFTokenID, using the recent validated mainnet
[account_nfts](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/account_nfts)
ownership list for the authenticated address. Verification starts only when
the edition is opened. There is no saved positive grant: the client rechecks
while open, closes when its short lease ends or verification fails, and closes
when the wallet changes or the tab is hidden. A validated sale or transfer of
the last Firekeeper removes NFT-based access on recheck, never an invite grant.

The edition runs only on the canonical BURN City server. Set
`WALLET_CITY_FIREKEEPER=0` to disable it independently of the private invite list.
