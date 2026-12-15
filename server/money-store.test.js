// node server/money-store.test.js - JSON -> SQLite migration keeps every record, is idempotent, replay guard holds, rollback restores the JSON
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-money-')); process.env.DATA_DIR = dir;
const S = require('./store'), { create } = require('./money-store'), { DatabaseSync } = require('node:sqlite');
const dbFile = path.join(dir, 'shop.db');

// ---- fixtures: realistic shapes (see ranked.js credit()/matches) incl. nested standings, floats, unicode, a refunded + used ticket
const tickets = {}, matches = {}, used = [];
for (let i = 0; i < 250; i++) tickets['TK' + i.toString(16).padStart(32, '0')] = { account: 'r' + 'A'.repeat(24) + i, match: 'M' + (i % 17), exp: 1.7e12 + i, used: i % 3 === 0 ? 1.7e12 + i : false, sid: 'RK' + i, hash: ('%0' + 64 + 'X').replace('%0' + 64 + 'X', i.toString(16).toUpperCase().padStart(64, '0')), drops: 200000 + i, burn: Math.floor((200000 + i) * 0.0322), paidAt: 1.7e12, ...(i % 7 === 0 ? { refunded: 1.7e12, refundHash: 'F'.repeat(64) } : {}), ...(i % 11 === 0 ? { left: 1.7e12 } : {}) };
for (let i = 0; i < 40; i++) matches['M' + i] = { id: 'M' + i, game: i % 2 ? 'tron' : 'zombie', t: 1.7e12 + i, status: ['paid', 'auto', 'held_guard', 'queued'][i % 4], potDrops: 1234567 + i, forfeitDrops: i % 5 ? 0 : 777, forfeitBooked: !!(i % 5 === 0), note: 'ünï©ode 🔥', standings: [{ acct: 'rX' + i, kills: i, prizeDrops: 500000 + i, flags: i % 9 ? [] : ['afk'] }, { acct: 'rY' + i, kills: 1, prizeDrops: 0.5, flags: [] }] };
for (let i = 0; i < 300; i++) used.push(i.toString(16).toUpperCase().padStart(64, '0'));
used.push(used[3]);   // a duplicate in the old JSON must not break the import
const OWED = 987654321;
S.save('ranked_tickets.json', tickets); S.save('ranked_matches.json', matches); S.save('ranked_used_tx.json', used); S.save('burn_owed.json', { drops: OWED });
const orig = n => fs.readFileSync(path.join(dir, n), 'utf8');
const origRaw = { t: orig('ranked_tickets.json'), m: orig('ranked_matches.json'), u: orig('ranked_used_tx.json'), o: orig('burn_owed.json') };

// ---- 1) migration preserves every record
let db = new DatabaseSync(dbFile), M = create({ db, dir, store: S });
const r1 = M.migrate();
assert.deepStrictEqual(M.counts(), { tickets: 250, matches: 40, usedTx: 300, burnOwedDrops: OWED }, JSON.stringify(r1));
assert.deepStrictEqual(M.tickets.load(), tickets, 'every ticket identical'); assert.deepStrictEqual(M.matches.load(), matches, 'every match identical');
assert.deepStrictEqual(M.usedTx.all().sort(), [...new Set(used)].sort(), 'every used tx kept');
assert.strictEqual(M.burnOwed.get(), OWED);
for (const f of ['ranked_tickets.json', 'ranked_matches.json', 'ranked_used_tx.json', 'burn_owed.json']) { assert(!fs.existsSync(path.join(dir, f)), f + ' retired'); assert(fs.existsSync(path.join(dir, f + '.migrated')), f + '.migrated backup kept'); }
assert.strictEqual(fs.readFileSync(path.join(dir, 'ranked_tickets.json.migrated'), 'utf8'), origRaw.t, 'backup is byte-identical');

// ---- 2) idempotent: second run and a "restart" change nothing
const before = JSON.stringify(M.counts()); M.migrate(); db.close(); db = new DatabaseSync(dbFile); M = create({ db, dir, store: S }); M.migrate();
assert.strictEqual(JSON.stringify(M.counts()), before);
// a leftover JSON after a crash between commit and rename is retired, never re-imported over newer data
M.burnOwed.add(5); fs.writeFileSync(path.join(dir, 'burn_owed.json'), JSON.stringify({ drops: 1 })); M.migrate();
assert.strictEqual(M.burnOwed.get(), OWED + 5, 'stale JSON did not overwrite'); assert(!fs.existsSync(path.join(dir, 'burn_owed.json')));
M.burnOwed.sub(5);

// ---- 3) replay guard: the same tx can only be recorded once, across restarts
const T = 'AB'.repeat(32);
assert.strictEqual(M.usedTx.has(T), false); assert.strictEqual(M.usedTx.add(T), true); assert.strictEqual(M.usedTx.add(T), false, 'replayed tx rejected'); assert.strictEqual(M.usedTx.has(T), true);
assert.strictEqual(M.usedTx.add(used[10]), false, 'a migrated tx is still rejected');
db.close(); db = new DatabaseSync(dbFile); M = create({ db, dir, store: S }); assert.strictEqual(M.usedTx.has(T), true, 'survives restart'); assert.strictEqual(M.usedTx.add(T), false);
assert.throws(() => db.prepare('INSERT INTO ranked_used_tx(hash, t) VALUES(?,?)').run(T, 1), /UNIQUE|constraint/i, 'UNIQUE constraint backs the guard');

// ---- 4) burn_owed: exact integer arithmetic, atomic add/sub
M.burnOwed.add(644); M.burnOwed.sub(1000); assert.strictEqual(M.burnOwed.get(), OWED - 356); M.burnOwed.sub(OWED - 356); assert.strictEqual(M.burnOwed.get(), 0);
assert.strictEqual(M.burnOwed.add(NaN), false); assert.strictEqual(M.burnOwed.get(), 0, 'NaN never poisons the counter');

// ---- 5) diff save: change one ticket, add one, remove one -> same as whole-file semantics
const tl = M.tickets.load(); const k = Object.keys(tl); tl[k[0]].used = 99; tl.NEW = { account: 'rN', match: 'MX', used: false }; delete tl[k[1]]; M.tickets.save(tl);
assert.deepStrictEqual(M.tickets.load(), tl); assert.strictEqual(M.tickets.count(), 250);
M.tickets.save(tickets);   // put the original back

// ---- 6) rollback script restores the four JSON files (and clears tables so a later upgrade re-imports)
M.burnOwed.add(OWED); const expectCounts = M.counts(); const expectTickets = M.tickets.load(), expectMatches = M.matches.load(), expectUsed = M.usedTx.all(); db.close();
for (const f of ['ranked_tickets.json.migrated', 'ranked_matches.json.migrated', 'ranked_used_tx.json.migrated', 'burn_owed.json.migrated']) fs.renameSync(path.join(dir, f), path.join(dir, f + '.keep'));
const out = cp.execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'money-rollback.js')], { env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8' });
assert(/rolled back to JSON/.test(out), out);
assert.deepStrictEqual(JSON.parse(orig('ranked_tickets.json')), expectTickets); assert.deepStrictEqual(JSON.parse(orig('ranked_matches.json')), expectMatches);
assert.deepStrictEqual(JSON.parse(orig('ranked_used_tx.json')), expectUsed); assert.strictEqual(JSON.parse(orig('burn_owed.json')).drops, expectCounts.burnOwedDrops);
db = new DatabaseSync(dbFile); M = create({ db, dir, store: S }); assert.deepStrictEqual(M.counts(), { tickets: 0, matches: 0, usedTx: 0, burnOwedDrops: 0 }, 'tables cleared after rollback');
M.migrate(); assert.deepStrictEqual(M.counts(), expectCounts, 'upgrading again re-imports everything');
console.log('money-store ok', JSON.stringify(expectCounts));
fs.rmSync(dir, { recursive: true, force: true });
