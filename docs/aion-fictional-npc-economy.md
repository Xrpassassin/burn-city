# AION fictional NPC economy — first guarded payroll slice

This preview is separate from XRP, real wallets, Estates, payments, payouts,
player ownership, or actual securities. Its integer "city credits" have no
cash/token value and cannot be bought, redeemed, or transferred by players.
No player receipts, wallet addresses, corroborated client memories, or chat
instructions can authorize payroll. No live loot or live shop settlement.

## One complete accepted salary chain

With `CITY_AION_ECONOMY=1` and the existing shared civic/officer preview
enabled, a separate `DATA_DIR/npc-city-economy.db` holds a fixed fictional
municipal reserve of 100,000 credits and stable bank/cash identities for
the three existing named authority actors (Calloway, Dex, Rowan Hale).
Accounts and business balances start at zero. This is explicit genesis
allocation from a fictional finite municipal treasury, never replenished by
users or silently issued.

Only Officer Rowan Hale has a currently integrated salary-paying task. An
existing genuine accepted civic event dispatches the officer along the
existing server-certified response route. The authority must observe the
actual approach, stationary check, and return on valid route ticks, with
no invalid interval or skipped/missed completion. On the real completion:
- municipal payroll reserve debits exactly 30 credits;
- officer bank credits 24 and carried cash credits 6;
- one journal receipt ties those transfers to the accepted civic event seq,
  canonical NPC/incident IDs, and actual accepted/completed clock;
- atomic transaction and monotonic actual receipt time reject duplicate,
  replayed, stale or impossible credit; a host sequence restart does not
  reset the durable watermark.

An interrupted, newly obstructed, skipped, abandoned empty-room route or
failed ledger write does not pay. Insufficient reserve prevents future
payroll rather than issuing money. This is an event-earned duty paycheck,
not yet daily salaries for every resident. No bank withdrawal or loot
interface exists; cash is explicitly split at payroll, not fabricated as
an ATM action.

Conservation invariant (every persisted snapshot): reserve + all NPC bank
+ all NPC cash + all business balances = 100,000. Credits earned equal
reserve debited; credits spent equal business revenue; each account's
bank+cash equals earned−spent. No negative/fractional values or arbitrary
identity. Recent journal bounded to 32 entries, durable last-work/visit
watermarks prevent replays after old journal entries roll off.

## Shopping foundation, not live shopping

Real Hot Beans, BURN Mart and Pixel Arcade currently have client-rendered
lots/doors; the canonical server fight layout intentionally has
`shops: []`. Their client-only dynamic placement depends on the current
city's taken space, prior signage/props and render layout. Cosmetic client
`work`/visit reports, including corroborated reports, are not settlement
evidence. Do not infer a shop visit from a player or local NPC report.

The pure core has bounded store catalog prices, deterministic preference
and current-need choice among explicitly eligible, affordable destinations,
and an atomic conserved bank/cash debit→named business revenue transfer
for a future physically verified, monotonic visit receipt. No runtime
caller or persistent store purchase write exists; public snapshot clearly
reports `shopAuthority:false`. A plan is not a purchase or arrival.

Next dependency: share the actual storefront placement/doors and safe
walking corridors between renderer and server, certify identical sites
on actual tiers and live layout versions, then integrate authoritative
arrival/transaction choice. Business revenue stays in the business until
a later explicit stock purchase, wage, rent or other expenditure transfer;
no implicit payout or stock creation. Extend a finite SKU registry with
business stock and per-NPC item holdings; one verified purchase must debit
credits and transfer stock to owned inventory atomically. Eating/using
an owned item is a separate idempotent event, decrementing inventory once
and updating simulated needs, taste preference and enjoyment/memory
(no claims of actual sensation). Housing/rent and fictional public
budgets require separate canonical residence/business IDs and explicit
conserved transactions, never player Estates or XRPL ownership. Defeat
and recoverable carried cash must later use existing validated combat and
pickup receipts, never bank balances or token value.

## Preview and proof

The dedicated flag is off by default, only works in the actual XRPL
citywide shared civic/municipal officer preview. SOL/SUI rooms get no
ledger snapshot. The initial validated shared snapshot is in the real
room welcome; one bounded committed-update packet follows a new accepted
payroll, not every movement. Read-only client diagnostic
`window.__cityAionEconomy` is absent when disabled/offline; fresh welcome
required, no client writes or public wallet data. A future native
diegetic economy/status UI can build on this verified state.

The native test retains the original actual two-client officer model,
gait, approach/check/return and trusted touch gates; all responding wire
rows must still show pre-pay revision zero, then both clients receive the
same actual completed-duty receipt and conserved balances. Actual fresh
XRPL welcome sees the same stored state, SOL/SUI isolation and actual
default/explicit disabled no-database/no-snapshot gates. Unit tests cover
conservation, bounded choice, pure purchase, malformed/stale replay,
two durable DB connections/reopen, blocked/skipped/empty/missed work.

### Measured storage and native outcome

Exact local pilot with SQLite 4,096-byte pages and default 1,000-page WAL
auto-checkpoint. Fresh three-account ledger: main DB 4,096 B, live WAL
12,392 B, temporary SHM 32,768 B; compact state JSON 335 B, public snapshot
429 B. After the one exact native accepted duty receipt, replayed solely
into an isolated identical store for sizing: DB 4,096 B, WAL 16,512 B,
SHM 32,768 B; state 598 B, public snapshot 692 B, actual update packet
741 B, one receipt JSON 169 B. On closing/checkpointing: DB 8,192 B,
WAL/SHM removed. This one transaction added one WAL frame (4,120 B);
the rolling journal is bounded, no per-frame balance writes. Disabling
the flag does not delete a previously created durable ledger. The default
WAL checkpoint is roughly 4 MiB nominal transient WAL space, not a
guarantee with long concurrent readers. No API model calls.

Local exact native proof: both actual sockets received 35 responding
rows (approach/check/return) before salary. Both rendered visible original
officer rig's check nod and actual moving gait (phone12 approach/13 return
frames, passive desktop8/10). One accepted civic event sequence1 at
1798307902901 and actual completion1798307916269 produced revision1 with
reserve99,970, bank24, cash6, all other accounts and businesses zero.
Both actual clients received the exact same committed state, no income
before completed return. Trusted active phone stood down normally, passive
desktop never entered pursuit, no player position change. Fresh XRPL
welcome retained same state; actual default/explicit rollback and SOL/SUI
isolation passed. This is a guarded preview awaiting hosted CI, not a
default-on or whole-city economy claim.
