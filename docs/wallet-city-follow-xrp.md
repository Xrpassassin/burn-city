# Follow the XRP

In the private Wallet City, use **Follow XRP** or choose **Follow [token] sale**
from a seller's wallet or the recent-swap panel. Select a sale to replay the
direction of XRP from the AMM to the seller, then up to three later payments.
The paths have XRPSCAN receipts, and the receipt list works with 3D disabled.
Reduced-motion mode keeps a fixed marker on each route.

The pilot covers BURN, IMM and FUSE and uses only data already captured in the
hourly refresh. The start must be one of the largest verified clean XRP-pool
sales in the sampled 24-hour window. The sale amount is gross before the network fee.
For each step, the view picks the earliest later direct XRP payment available
from that address in this bounded sample. Ledger index and
[transaction metadata](https://xrpl.org/docs/references/protocol/transactions/metadata)
fix the order, including inside a single ledger. New address histories aren't
fetched for this feature, so a card may show only the sale receipt. Missing
later payments are not evidence that there were none.

A path does not assign the same coins, ownership, a customer's exchange account,
profit or cash-out. It ends at a recognized shared exchange or AMM, on a loop,
on the three-transfer display limit, or where current sampled data stops.
Exchange labels identify a service wallet, not the owner of either account.
No destination tags or private address-book labels are added to evidence by this
feature. The authenticated report keeps its existing size and access limits.
