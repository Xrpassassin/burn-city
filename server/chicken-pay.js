// CHICKEN token payments for the Chicken Academy shop (docs/chicken-run.md). Behind the CHICKEN_PAY flag (default OFF).
// The player signs ONE Xaman Payment of CHICKEN straight to the token ISSUER. Sending an IOU back to its issuer destroys it, so
// 100% of every payment is burned: nothing goes to the treasury and nobody here sends XRP or pays anything out.
// Flow: createOrder (pending order + unique DestinationTag + Xaman payload) -> player signs -> verify() reads the tx from the ledger and
// credits the item ONLY if every check passes. One order credits once (idempotent), one tx settles one order ever (SQLite + shared Claims).
'use strict';
const crypto = require('crypto');
const Sessions = require('./auth-sessions');
const Claims = require('./treasury-tx-claims');
const Core = require('./chicken-run-core');

const CODE = '434849434B454E00000000000000000000000000';       // "CHICKEN"
const ISSUER = 'rHiyGzWBVv9D6PgQhw3LZBV8Ef91pV4ux4';
// whole-CHICKEN prices, small on purpose. CHICKEN_PRICE_SCALE (default 1) retunes them without a code change.
const BASE_PRICES = Object.freeze({ snack: 5, cob: 10, pellet: 12, feast: 15, straw: 30, bandana: 50, goggles: 60, tophat: 80, crest: 100, scarf: 35, sneakers: 40, cape: 90 });
const enabled = () => process.env.CHICKEN_PAY === '1';
const scale = () => { const n = Number(process.env.CHICKEN_PRICE_SCALE); return Number.isFinite(n) && n > 0 && n <= 1000 ? n : 1; };
const priceOf = id => Object.hasOwn(BASE_PRICES, id) ? Math.max(1, Math.round(BASE_PRICES[id] * scale())) : null;
const PENDING_MAX = 5;
const hooks = { lookup: null, sdk: null, now: () => Date.now() };   // test seams

let db = null;
function open() {
  if (db) return db;
  db = Sessions._db();
  db.exec('CREATE TABLE IF NOT EXISTS chicken_orders (id TEXT PRIMARY KEY, acct TEXT NOT NULL, item TEXT NOT NULL, price INTEGER NOT NULL, tag INTEGER NOT NULL UNIQUE, uuid TEXT, status TEXT NOT NULL, tx TEXT UNIQUE, created INTEGER NOT NULL, paid_at INTEGER);' +
    'CREATE INDEX IF NOT EXISTS chicken_orders_acct ON chicken_orders(acct, status);');
  return db;
}
const hex = s => Buffer.from(String(s), 'utf8').toString('hex').toUpperCase();
const err = (status, error, extra) => ({ status, d: { error, ...extra } });
const orderView = o => ({ id: o.id, item: o.item, price: o.price, tag: o.tag, status: o.status, currency: 'chicken', destination: ISSUER, tx: o.tx || null });

function amountFor(order) { return { currency: CODE, issuer: ISSUER, value: String(order.price) }; }
function txJson(order) {
  return { TransactionType: 'Payment', Account: order.acct, Destination: ISSUER, DestinationTag: order.tag, Amount: amountFor(order),
    Memos: [{ Memo: { MemoType: hex('burncity/chicken'), MemoData: hex(order.id) } }] };
}
function newTag(d) {
  for (let i = 0; i < 20; i++) { const t = 1_000_000_000 + crypto.randomInt(0, 3_000_000_000); if (!d.prepare('SELECT 1 FROM chicken_orders WHERE tag=?').get(t)) return t; }
  throw new Error('tag_space');
}

// ---- create an order (one open order per item per wallet; at most PENDING_MAX open)
async function createOrder(acct, itemId, chicken) {
  if (!enabled()) return err(503, 'chicken_pay_off');
  const item = Object.hasOwn(Core.ITEMS, itemId) ? Core.ITEMS[itemId] : null, price = item ? priceOf(item.id) : null;
  if (!item || !price) return err(404, 'unknown_item');
  if (item.kind !== 'food' && chicken.items[item.id]) return err(409, 'already_owned');
  if (item.kind === 'food' && (chicken.items[item.id] || 0) >= 9) return err(409, 'stack_full');
  const d = open();
  let o = d.prepare("SELECT * FROM chicken_orders WHERE acct=? AND item=? AND status='pending' ORDER BY created DESC LIMIT 1").get(acct, item.id);
  if (!o) {
    if (d.prepare("SELECT COUNT(*) n FROM chicken_orders WHERE acct=? AND status='pending'").get(acct).n >= PENDING_MAX) return err(429, 'too_many_open_orders');
    o = { id: 'co_' + crypto.randomBytes(9).toString('base64url'), acct, item: item.id, price, tag: newTag(d), uuid: null, status: 'pending', tx: null, created: hooks.now(), paid_at: null };
    d.prepare('INSERT INTO chicken_orders (id, acct, item, price, tag, uuid, status, created) VALUES (?,?,?,?,?,?,?,?)').run(o.id, acct, o.item, o.price, o.tag, null, 'pending', o.created);
  }
  let payload = null;
  if (!o.uuid) {
    try {
      if (!hooks.sdk && !require('./config').XUMM_KEY) throw new Error('no_xaman_keys');
      const sdk = hooks.sdk ? hooks.sdk() : require('./payments').sdk();
      const p = await sdk.payload.create({ txjson: txJson(o), options: { submit: true, expire: 15 },
        custom_meta: { identifier: o.id, instruction: 'Chicken Academy: ' + item.name + '. Pay ' + o.price + ' CHICKEN. 100% is burned (sent to the issuer). Nothing goes to the treasury.' } });
      if (p?.uuid) { o.uuid = p.uuid; d.prepare('UPDATE chicken_orders SET uuid=? WHERE id=?').run(p.uuid, o.id); payload = { uuid: p.uuid, qr: p.refs?.qr_png || null, deeplink: p.next?.always || 'https://xumm.app/sign/' + p.uuid }; }
    } catch { /* falls through to xaman_unavailable */ }
    if (!payload) return err(503, 'xaman_unavailable', { order: orderView(o) });
  } else payload = { uuid: o.uuid, qr: null, deeplink: 'https://xumm.app/sign/' + o.uuid };
  return { status: 200, d: { ok: true, order: orderView(o), payload, burn: '100% of the CHICKEN you pay is burned. Nothing goes to the treasury.' } };
}

// ---- verify an order against the ledger and credit it. Idempotent: calling again on a paid order just reports it.
async function verify(acct, orderId, txHint, { load, save }) {
  if (!enabled()) return err(503, 'chicken_pay_off');
  const d = open(), o = d.prepare('SELECT * FROM chicken_orders WHERE id=?').get(String(orderId));
  if (!o || o.acct !== acct) return err(404, 'no_such_order');
  if (o.status === 'paid') return { status: 200, d: { ok: true, already: true, order: orderView(o) } };
  let hash = typeof txHint === 'string' ? txHint : '';
  if (!hash && o.uuid) {
    try { const sdk = hooks.sdk ? hooks.sdk() : require('./payments').sdk(); const p = await sdk.payload.get(o.uuid); if (p?.meta?.signed && p.response?.txid) hash = p.response.txid; else if (p?.meta?.cancelled || p?.meta?.expired) return err(200, 'declined', { order: orderView(o) }); } catch {}
  }
  if (!/^[0-9A-Fa-f]{64}$/.test(hash)) return { status: 200, d: { ok: false, pending: true, reason: 'waiting_for_signature', order: orderView(o) } };
  hash = hash.toUpperCase();
  const bad = reason => ({ status: 200, d: { ok: false, reason, order: orderView(o) } });
  let r; try { r = await (hooks.lookup ? hooks.lookup(hash) : require('./xrpl-client').lookupTx(require('./xrpl-client').ledger, hash)); } catch { return bad('tx_not_found'); }
  const tx = r.tx_json || r, meta = r.meta || {};
  if (r.validated !== true) return bad('not_validated_yet');
  if (tx.TransactionType !== 'Payment') return bad('not_payment');
  if (meta.TransactionResult !== 'tesSUCCESS') return bad('tx_failed');
  if (tx.Destination !== ISSUER) return bad('wrong_destination');
  if (tx.DestinationTag !== o.tag) return bad('wrong_destination_tag');
  if (tx.Account !== o.acct) return bad('wrong_sender');                       // the wallet linked to this sign-in must be the payer
  const got = meta.delivered_amount;                                           // delivered_amount defeats partial-payment tricks
  if (!got || typeof got !== 'object') return bad('wrong_currency');
  if (String(got.currency || '').toUpperCase() !== CODE) return bad('wrong_currency');
  if (got.issuer !== ISSUER) return bad('wrong_issuer');
  if (!/^\d+(\.\d+)?$/.test(String(got.value)) || Number(got.value) < o.price) return bad('short_amount');
  // replay guard: one ledger tx settles one order, ever (shared table across every product + this order table's UNIQUE tx)
  const c = Claims.claim(hash, 'chicken-shop', o.id); if (!c.ok) return bad('replay');
  const other = d.prepare('SELECT id FROM chicken_orders WHERE tx=?').get(hash); if (other && other.id !== o.id) return bad('replay');
  // credit exactly once: flip pending -> paid in SQL first; only the caller whose UPDATE changes a row grants the item
  const flipped = d.prepare("UPDATE chicken_orders SET status='paid', tx=?, paid_at=? WHERE id=? AND status='pending'").run(hash, hooks.now(), o.id).changes === 1;
  const fresh = d.prepare('SELECT * FROM chicken_orders WHERE id=?').get(o.id);
  if (!flipped) return { status: 200, d: { ok: true, already: true, order: orderView(fresh) } };
  const ch = load(acct); Core.grantItem(ch, o.item); save(acct, ch);
  return { status: 200, d: { ok: true, order: orderView(fresh), credited: o.item, burned: o.price } };
}
const status = (acct, orderId) => { const o = open().prepare('SELECT * FROM chicken_orders WHERE id=?').get(String(orderId)); return o && o.acct === acct ? { status: 200, d: { order: orderView(o) } } : err(404, 'no_such_order'); };

// what the shop catalog advertises while the flag is on
const catalogExtra = () => enabled() ? { chicken: { code: CODE, issuer: ISSUER, prices: Object.fromEntries(Object.keys(BASE_PRICES).map(k => [k, priceOf(k)])), burn: 'All CHICKEN spent is burned.' } } : {};
Core.registerCurrency({ id: 'chicken', label: 'CHICKEN', sync: false });     // async adapter: buy() refuses it; orders are created here instead
module.exports = { CODE, ISSUER, BASE_PRICES, enabled, priceOf, createOrder, verify, status, catalogExtra, txJson, _hooks: hooks, _reset: () => { db = null; } };
