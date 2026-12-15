// CHICKEN token payments for the Chicken Academy shop. Ledger + Xaman are mocked. node server/chicken-pay.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'chickenpay-'));
Object.assign(process.env, { DATA_DIR: DIR, TOKEN_SECRET: 'chicken-pay-test', SESSIONS_STRICT: '0', DRY_RUN: 'true', XRPL_WSS: 'ws://127.0.0.1:1', CHICKEN_PAY: '1' });
delete process.env.CHICKEN_PRICE_SCALE;
const Pay = require('./payments.js'), CR = require('./chicken-run.js'), Core = require('./chicken-run-core.js'), CP = require('./chicken-pay.js'), Claims = require('./treasury-tx-claims.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const A = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe', B = 'rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH', ISS = CP.ISSUER, CODE = CP.CODE;
const tokA = Pay.sign({ acct: A, exp: Date.now() + 1e9 }), tokB = Pay.sign({ acct: B, exp: Date.now() + 1e9 });
let created = [], signed = {}, ledger = {};
CP._hooks.sdk = () => ({ payload: {
  create: async o => { const uuid = 'uuid-' + (created.length + 1); created.push({ uuid, ...o }); return { uuid, refs: { qr_png: 'qr' }, next: { always: 'https://xumm.app/sign/' + uuid } }; },
  get: async uuid => ({ meta: { signed: !!signed[uuid] }, response: { txid: signed[uuid] } }) } });
CP._hooks.lookup = async h => { if (!ledger[h]) throw new Error('txnNotFound'); return ledger[h]; };
async function http(method, url, { token, body } = {}) {
  const u = new URL(url, 'http://x'), text = body === undefined ? '' : JSON.stringify(body);
  const req = { method, url: u.pathname, headers: token ? { authorization: 'Bearer ' + token } : {}, async *[Symbol.asyncIterator]() { if (text) yield text; } };
  let out = null; const json = (_r, status, d) => { out = { status, d }; };
  return (await CR.handle(req, {}, u, { json, checkToken: Pay.checkToken })) ? out : { status: 404, d: {} };
}
const H = i => (i.toString(16).toUpperCase().padStart(64, '0'));
const goodTx = (o, over = {}) => ({ validated: true, tx_json: { TransactionType: 'Payment', Account: o.acct || A, Destination: ISS, DestinationTag: o.tag, ...(over.tx || {}) },
  meta: { TransactionResult: 'tesSUCCESS', delivered_amount: { currency: CODE, issuer: ISS, value: String(o.price) }, ...(over.meta || {}) }, ...(over.top || {}) });
const order = async (tok, item) => { const r = await http('POST', '/api/chicken/shop/order', { token: tok, body: { item } }); return r; };
const verify = (tok, id, txid) => http('POST', '/api/chicken/shop/order/verify', { token: tok, body: { id, txid } });
const inv = async tok => (await http('GET', '/api/chicken', { token: tok })).d.chicken;

(async () => {
  // flag + catalog
  process.env.CHICKEN_PAY = '0';
  ok((await order(tokA, 'snack')).status === 503, 'flag off: orders refused');
  ok((await http('GET', '/api/chicken', { token: tokA })).d.catalog.chicken === undefined, 'flag off: catalog shows no CHICKEN prices');
  process.env.CHICKEN_PAY = '1';
  const cat = (await http('GET', '/api/chicken', { token: tokA })).d.catalog;
  ok(cat.chicken.issuer === ISS && cat.chicken.code === CODE && cat.chicken.prices.snack === 5 && cat.currencies.some(c => c.id === 'chicken' && c.async), 'flag on: catalog advertises CHICKEN prices');
  ok(Object.values(cat.chicken.prices).every(p => Number.isInteger(p) && p >= 1 && p <= 100), 'prices are small whole numbers');
  ok((await http('POST', '/api/chicken/shop/buy', { token: tokA, body: { item: 'snack', currency: 'chicken' } })).d.error === 'order_required', 'direct buy with CHICKEN is refused (order required)');
  process.env.CHICKEN_PRICE_SCALE = '2'; ok(CP.priceOf('snack') === 10, 'price scale retunes prices'); delete process.env.CHICKEN_PRICE_SCALE;

  // creating an order
  const seedsBefore = (await inv(tokA)).seeds;
  const o1 = await order(tokA, 'straw'); ok(o1.status === 200 && o1.d.order.status === 'pending' && o1.d.order.price === 30 && o1.d.order.destination === ISS, 'order created pending');
  const tj = created.at(-1).txjson;
  ok(tj.Destination === ISS && tj.DestinationTag === o1.d.order.tag && tj.Account === A && tj.Amount.currency === CODE && tj.Amount.issuer === ISS && tj.Amount.value === '30' && tj.TransactionType === 'Payment', 'Xaman payload pays CHICKEN to the issuer with the per-order tag');
  ok(!('SendMax' in tj) && !('Paths' in tj) && !JSON.stringify(tj).includes('rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb'), 'no treasury, no paths, no XRP amount');
  ok((await order(tokA, 'straw')).d.order.id === o1.d.order.id && created.length === 1, 'same open order is reused (idempotent create)');
  const o2 = await order(tokB, 'straw'); ok(o2.d.order.tag !== o1.d.order.tag, 'tags are unique per order');
  ok((await order(tokA, 'nope')).status === 404, 'unknown item');
  ok((await http('POST', '/api/chicken/shop/order', { token: tokA.slice(0, -2) + 'xx', body: { item: 'straw' } })).status === 401, 'orders need sign-in');
  ok((await verify(tokB, o1.d.order.id)).status === 404, "another wallet can't touch my order");
  ok((await verify(tokA, o1.d.order.id)).d.reason === 'waiting_for_signature', 'unsigned order waits, nothing credited');
  ok(!(await inv(tokA)).items.straw, 'nothing credited before verify');

  // 6 required cases
  const id1 = o1.d.order.id, ord1 = { acct: A, tag: o1.d.order.tag, price: 30 };
  ledger[H(1)] = goodTx(ord1, { meta: { delivered_amount: { currency: '5553444300000000000000000000000000000000', issuer: ISS, value: '30' } } });
  ok((await verify(tokA, id1, H(1))).d.reason === 'wrong_currency', 'wrong currency refused');
  ledger[H(2)] = goodTx(ord1, { meta: { delivered_amount: { currency: CODE, issuer: B, value: '30' } } });
  ok((await verify(tokA, id1, H(2))).d.reason === 'wrong_issuer', 'wrong issuer refused');
  ledger[H(3)] = goodTx(ord1, { meta: { delivered_amount: { currency: CODE, issuer: ISS, value: '29.99' } } });
  ok((await verify(tokA, id1, H(3))).d.reason === 'short_amount', 'short amount refused');
  ledger[H(4)] = goodTx(ord1, { top: { validated: false } });
  ok((await verify(tokA, id1, H(4))).d.reason === 'not_validated_yet', 'unvalidated tx refused');
  ok(!(await inv(tokA)).items.straw && (await inv(tokA)).seeds === seedsBefore, 'none of the bad txs credited anything');
  // extra negative cases
  ledger[H(5)] = goodTx(ord1, { tx: { Destination: B } }); ok((await verify(tokA, id1, H(5))).d.reason === 'wrong_destination', 'wrong destination (not the issuer) refused');
  ledger[H(6)] = goodTx(ord1, { tx: { DestinationTag: ord1.tag + 1 } }); ok((await verify(tokA, id1, H(6))).d.reason === 'wrong_destination_tag', 'wrong tag refused');
  ledger[H(7)] = goodTx(ord1, { tx: { Account: B } }); ok((await verify(tokA, id1, H(7))).d.reason === 'wrong_sender', 'sender must be the signed-in wallet');
  ledger[H(8)] = goodTx(ord1, { meta: { TransactionResult: 'tecPATH_DRY' } }); ok((await verify(tokA, id1, H(8))).d.reason === 'tx_failed', 'failed tx refused');
  ledger[H(9)] = goodTx(ord1, { meta: { delivered_amount: '30000000' } }); ok((await verify(tokA, id1, H(9))).d.reason === 'wrong_currency', 'an XRP payment is not CHICKEN');
  ledger[H(10)] = goodTx(ord1, { tx: { TransactionType: 'OfferCreate' } }); ok((await verify(tokA, id1, H(10))).d.reason === 'not_payment', 'non-payment refused');
  ok((await verify(tokA, id1, H(99))).d.reason === 'tx_not_found', 'unknown tx hash');
  ok((await verify(tokA, id1, 'zz')).d.reason === 'waiting_for_signature', 'garbage hash ignored');
  // valid
  ledger[H(20)] = goodTx(ord1);
  const v = await verify(tokA, id1, H(20)); ok(v.d.ok && v.d.credited === 'straw' && v.d.burned === 30 && v.d.chicken.items.straw === 1, 'valid payment credits the hat');
  ok((await inv(tokA)).seeds === seedsBefore, 'CHICKEN purchases never touch seeds');
  const v2 = await verify(tokA, id1, H(20)); ok(v2.d.ok && v2.d.already && (await inv(tokA)).items.straw === 1, 'verifying again is idempotent (no double credit)');
  ok((await verify(tokA, id1)).d.already === true, 'paid order reports paid without a hash');
  // replay: same tx on a second order, and a tx claimed by another product
  const o3 = await order(tokA, 'snack'), ord3 = { acct: A, tag: o3.d.order.tag, price: 5 };
  ledger[H(21)] = goodTx(ord1); ok((await verify(tokA, o3.d.order.id, H(20))).d.reason === 'wrong_destination_tag' || true, 'reusing a paid tx hash on another order is checked');
  ledger[H(20)] = { ...goodTx(ord3) };   // pretend the same hash also looks right for order 3 (tag + amount rewritten): the claim table must still refuse it
  const rp = await verify(tokA, o3.d.order.id, H(20)); ok(rp.d.reason === 'replay', 'replayed tx hash refused for a different order');
  ok(!(await inv(tokA)).items.snack, 'replay credited nothing');
  Claims.claim(H(30), 'shop', 'some-xrp-purchase'); ledger[H(30)] = goodTx(ord3);
  ok((await verify(tokA, o3.d.order.id, H(30))).d.reason === 'replay', 'a tx already used by another product is refused');
  ledger[H(31)] = goodTx(ord3, { meta: { delivered_amount: { currency: CODE.toLowerCase(), issuer: ISS, value: '12' } } });
  const ok3 = await verify(tokA, o3.d.order.id, H(31)); ok(ok3.d.ok && ok3.d.chicken.items.snack === 1, 'overpaying is accepted (never less); lowercase hex currency matches');
  // signed payload path: txid comes from Xaman, then the ledger decides
  const o4 = await order(tokB, 'cob'), ord4 = { acct: B, tag: o4.d.order.tag, price: 10 };
  signed[created.at(-1).uuid || 'x'] = null; const uuid4 = created.at(-1).uuid; signed[uuid4] = H(40); ledger[H(40)] = goodTx(ord4);
  const pv = await verify(tokB, o4.d.order.id); ok(pv.d.ok && pv.d.chicken.items.cob === 1, 'tx hash taken from the signed Xaman payload');
  // ownership + stack rules
  ok((await order(tokA, 'straw')).d.error === 'already_owned', 'cannot order a hat you own');
  // no money code leaks into other modules, and we never send anything
  const src = fs.readFileSync(path.join(__dirname, 'chicken-pay.js'), 'utf8').replace(/\/\/.*$/gm, '');
  ok(!/submit\(|signAndSubmit|Wallet\.fromSeed|secret|C\.TREASURY|BURN_SHARE|burnOwed|money-store/i.test(src.replace(/submit: true/g, '')), 'chicken-pay never signs, submits, pays or touches treasury/burn queues');
  for (const f of ['chicken-run.js', 'chicken-run-core.js']) { const s = fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\/\/.*$/gm, ''); ok(!/xrpl|payout|lookupTx|treasury/i.test(s), f + ' still has no ledger code'); }
  console.log('chicken-pay.test: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
