# Money state in SQLite

Storage change only. Amounts, recipients, payout policy and burn percentages are exactly as before.

| Was (whole-file JSON in `/data`) | Now (tables in `/data/shop.db`) |
| --- | --- |
| `ranked_tickets.json` | `ranked_tickets(id PK, body JSON)` |
| `ranked_matches.json` | `ranked_matches(id PK, body JSON)` |
| `ranked_used_tx.json` | `ranked_used_tx(hash PRIMARY KEY, t)` - the replay guard |
| `burn_owed.json` | `burn_owed(id=1, drops)` - atomic `+` / `-` |

Code: `server/money-store.js` (used by `ranked.js`, `payments.js`, `burn.js`, `GET /burns`).
Every change is one SQLite transaction (a crash can't leave a half-written file), a repeated tx hash hits the UNIQUE key, and the burn counter is incremented in SQL so two writers can't overwrite each other.

## One-time migration (automatic, idempotent)
On first start the new code imports each JSON file inside one transaction, verifies the counts, writes a row in `money_migrations`, and only then renames the file to `<name>.migrated` (kept as the backup; a second run renames it to `.migrated-<ms>`). A count mismatch aborts the import and the server exits, so `boot.sh` falls back to the previous copy. Re-running does nothing; a stray JSON left by a crash between commit and rename is retired, never re-imported over newer data.

## Check the counts
Before deploying: record the key counts of the four JSON files (`node -e` on the machine, nothing secret). After: `GET /burns` shows `owedDrops`, and the tables hold the same numbers:

```sh
node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('/data/shop.db');for(const t of ['ranked_tickets','ranked_matches','ranked_used_tx'])console.log(t,d.prepare('select count(*) n from '+t).get().n);console.log('burn_owed',d.prepare('select drops from burn_owed').get())"
```

## Rollback
1. Pin the previous code: `echo <old-sha-or-tag> > /data/gh/REF` (boot.sh pins it).
2. `node scripts/money-rollback.js --dry-run` (shows table counts), then `node scripts/money-rollback.js`: it writes the four JSON files back from the tables (atomic + verified) and clears the tables and markers. It refuses to run if any of the JSON files already exist.
3. Restart the machine immediately so the old code starts from those files. (The old files stay available as `*.migrated`.)
Upgrading again later re-imports cleanly.
