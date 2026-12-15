// node server/xrpl-client.test.js  - node-list rules, reconnect/rotation, connectionTimeout, txnNotFound retry
const assert = require('assert'), EventEmitter = require('events');
const X = require('./xrpl-client');
(async () => {
  // --- node list
  assert.deepStrictEqual(X.nodeList({ XRPL_WSS: 'wss://mine.example' }, 'wss://mine.example'), ['wss://mine.example', 'wss://xrplcluster.com', 'wss://s1.ripple.com']);
  assert.deepStrictEqual(X.nodeList({}, 'wss://xrplcluster.com'), ['wss://xrplcluster.com', 'wss://s1.ripple.com'], 'deduped');
  assert.deepStrictEqual(X.nodeList({ XRPL_WSS_LIST: 'wss://a.example/, wss://b.example  wss://a.example' }, 'wss://x'), ['wss://a.example', 'wss://b.example'], 'env list wins, trimmed + deduped');
  assert.deepStrictEqual(X.nodeList({ XRPL_WSS_LIST: 'http://bad, nope' }, 'wss://p.example'), ['wss://p.example', 'wss://xrplcluster.com', 'wss://s1.ripple.com'], 'invalid list entries fall back to defaults')

  // --- pool: fake xrpl lib
  const made = [], down = new Set();
  class FakeClient extends EventEmitter {
    constructor(url, opts) { super(); this.url = url; this.opts = opts; this.up = false; made.push(this); }
    async connect() { if (down.has(this.url)) throw new Error('boom ' + this.url); this.up = true; }
    isConnected() { return this.up; }
    async disconnect() { this.up = false; this.dc = true; }
  }
  const logs = []; const pool = X.createPool({ lib: { Client: FakeClient }, nodes: ['wss://a.example/secret-token', 'wss://b.example', 'wss://c.example'], connectionTimeout: 1234, log: (...a) => logs.push(a.join(' ')) });
  const c1 = await pool.get(); assert.strictEqual(c1.url, 'wss://a.example/secret-token'); assert.strictEqual(c1.opts.connectionTimeout, 1234, 'connectionTimeout is set');
  assert.strictEqual(await pool.get(), c1, 'reuses a live client');
  assert.strictEqual(made.length, 1);
  // the same client must not stampede when many callers connect at once
  down.add('wss://a.example/secret-token');
  c1.up = false; c1.emit('disconnected', 1006);   // dropped: next call must open a NEW client on the next node
  const [p1, p2] = await Promise.all([pool.get(), pool.get()]); assert.strictEqual(p1, p2, 'concurrent callers share one connect');
  assert.strictEqual(p1.url, 'wss://b.example'); assert(c1.dc, 'old client disconnected');
  // 'error' events must never throw (an unhandled EventEmitter 'error' would crash the process)
  assert.doesNotThrow(() => p1.emit('error', new Error('socket hiccup')));
  // first node refuses -> falls through to the next in the same call
  p1.up = false; p1.emit('disconnected', 1006); down.add('wss://c.example');
  const p3 = await pool.get(); assert.strictEqual(p3.url, 'wss://b.example', 'rotates back around when others are down');
  // every node down -> rejects (callers map this to their own error) and the pool recovers when a node returns
  p3.up = false; p3.emit('disconnected', 1006); down.add('wss://b.example');
  await assert.rejects(pool.get(), /boom/); down.delete('wss://c.example');
  assert.strictEqual((await pool.get()).url, 'wss://c.example');
  assert(!logs.join('\n').includes('secret-token'), 'node URL path/token is never logged');
  assert(!JSON.stringify(pool.status()).includes('secret-token'), 'status exposes hostnames only');

  // --- lookupTx: txnNotFound retried, other errors not
  const nf = () => { const e = new Error('txnNotFound'); e.data = { error: 'txnNotFound' }; return e; };
  let calls = 0, waits = []; const mk = failTimes => async () => ({ request: async q => { calls++; assert.strictEqual(q.command, 'tx'); if (calls <= failTimes) throw nf(); return { result: { validated: true, hash: q.transaction } }; } });
  let r = await X.lookupTx(mk(2), 'AB', { retries: 3, delayMs: 7, wait: async ms => waits.push(ms) }); assert.strictEqual(r.hash, 'AB'); assert.strictEqual(calls, 3); assert.deepStrictEqual(waits, [7, 7]);
  calls = 0; waits = []; await assert.rejects(X.lookupTx(mk(99), 'AB', { retries: 3, delayMs: 1, wait: async ms => waits.push(ms) }), e => X.isNotFound(e)); assert.strictEqual(calls, 4, '1 try + 3 retries'); assert.strictEqual(waits.length, 3);
  calls = 0; await assert.rejects(X.lookupTx(async () => ({ request: async () => { calls++; throw new Error('websocket closed'); } }), 'AB', { retries: 3, wait: async () => {} }), /websocket closed/); assert.strictEqual(calls, 1, 'other errors are not retried');
  console.log('xrpl-client ok');
})().catch(e => { console.error(e); process.exit(1); });
