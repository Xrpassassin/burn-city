'use strict';
// Cross-chain estates: chain helpers for Solana and Sui (no npm deps). Verification of buyer payments
// (finalized only), native transfers from the per-chain hot wallets, and key handling. Secrets are read
// from env (SOL_HOT_SECRET / SUI_HOT_SECRET) only when a transfer is signed and are never logged.
const crypto = require('crypto');

// ---- encodings ----
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58encode(buf) {
  let n = BigInt('0x' + (Buffer.from(buf).toString('hex') || '0')), s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b !== 0) break; s = '1' + s; }
  return s;
}
function b58decode(str) {
  if (typeof str !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]+$/.test(str)) throw Error('bad_base58');
  let n = 0n; for (const c of str) n = n * 58n + BigInt(B58.indexOf(c));
  let hex = n.toString(16); if (hex.length % 2) hex = '0' + hex; if (n === 0n) hex = '';
  const lead = str.match(/^1*/)[0].length;
  return Buffer.concat([Buffer.alloc(lead), Buffer.from(hex, 'hex')]);
}
function bech32Decode(str) {
  const CH = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l', s = String(str).toLowerCase(), pos = s.lastIndexOf('1');
  if (pos < 1 || pos + 7 > s.length) throw Error('bad_bech32');
  const hrp = s.slice(0, pos), data = [...s.slice(pos + 1)].map(c => { const i = CH.indexOf(c); if (i < 0) throw Error('bad_bech32'); return i; });
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1; for (const v of [...[...hrp].map(c => c.charCodeAt(0) >> 5), 0, ...[...hrp].map(c => c.charCodeAt(0) & 31), ...data]) {
    const top = chk >> 25; chk = ((chk & 0x1ffffff) << 5) ^ v; for (let i = 0; i < 5; i++) if ((top >> i) & 1) chk ^= G[i];
  }
  if (chk !== 1) throw Error('bad_bech32_checksum');
  let acc = 0, bits = 0; const out = [];
  for (const v of data.slice(0, -6)) { acc = (acc << 5) | v; bits += 5; while (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); } }
  return { hrp, bytes: Buffer.from(out) };
}
// BLAKE2b (RFC 7693), used for Sui addresses and transaction digests.
const M64 = (1n << 64n) - 1n;
const IV = [0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n, 0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n];
const SIGMA = [[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15],[14,10,4,8,9,15,13,6,1,12,0,2,11,7,5,3],[11,8,12,0,5,2,15,13,10,14,3,6,7,1,9,4],[7,9,3,1,13,12,11,14,2,6,5,10,4,0,15,8],[9,0,5,7,2,4,10,15,14,1,11,12,6,8,3,13],[2,12,6,10,0,11,8,3,4,13,7,5,15,14,1,9],[12,5,1,15,14,13,4,10,0,7,6,3,9,2,8,11],[13,11,7,14,12,1,3,9,5,0,15,4,8,6,2,10],[6,15,14,9,11,3,0,8,12,2,13,7,1,4,10,5],[10,2,8,4,7,6,1,5,15,11,9,14,3,12,13,0]];
const rotr = (x, n) => ((x >> n) | (x << (64n - n))) & M64;
function compress(h, block, t, last) {
  const v = [...h, ...IV], m = []; for (let i = 0; i < 16; i++) m.push(block.readBigUInt64LE(i * 8));
  v[12] ^= t & M64; v[13] ^= t >> 64n; if (last) v[14] ^= M64;
  const G = (a, b, c, d, x, y) => { v[a] = (v[a] + v[b] + x) & M64; v[d] = rotr(v[d] ^ v[a], 32n); v[c] = (v[c] + v[d]) & M64; v[b] = rotr(v[b] ^ v[c], 24n);
    v[a] = (v[a] + v[b] + y) & M64; v[d] = rotr(v[d] ^ v[a], 16n); v[c] = (v[c] + v[d]) & M64; v[b] = rotr(v[b] ^ v[c], 63n); };
  for (let r = 0; r < 12; r++) { const s = SIGMA[r % 10];
    G(0,4,8,12,m[s[0]],m[s[1]]); G(1,5,9,13,m[s[2]],m[s[3]]); G(2,6,10,14,m[s[4]],m[s[5]]); G(3,7,11,15,m[s[6]],m[s[7]]);
    G(0,5,10,15,m[s[8]],m[s[9]]); G(1,6,11,12,m[s[10]],m[s[11]]); G(2,7,8,13,m[s[12]],m[s[13]]); G(3,4,9,14,m[s[14]],m[s[15]]); }
  for (let i = 0; i < 8; i++) h[i] ^= v[i] ^ v[i + 8];
}
function blake2b(data, outlen = 32) {
  data = Buffer.from(data); const h = IV.slice(); h[0] ^= 0x01010000n ^ BigInt(outlen);
  let off = 0, t = 0n;
  while (data.length - off > 128) { t += 128n; compress(h, data.subarray(off, off + 128), t, false); off += 128; }
  const last = Buffer.alloc(128); data.copy(last, 0, off); t += BigInt(data.length - off); compress(h, last, t, true);
  const out = Buffer.alloc(64); h.forEach((x, i) => out.writeBigUInt64LE(x, i * 8)); return out.subarray(0, outlen);
}
// ---- ed25519 ----
const PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');
function edKey(seed32) {
  if (!Buffer.isBuffer(seed32) || seed32.length !== 32) throw Error('bad_seed');
  const priv = crypto.createPrivateKey({ key: Buffer.concat([PKCS8, seed32]), format: 'der', type: 'pkcs8' });
  const pub = crypto.createPublicKey(priv).export({ format: 'der', type: 'spki' }).subarray(-32);
  return { sign: msg => crypto.sign(null, msg, priv), pub: Buffer.from(pub) };
}
function solanaKey(secret) {
  const raw = String(secret || '').trim().startsWith('[') ? Buffer.from(JSON.parse(secret)) : b58decode(String(secret || '').trim());
  if (raw.length !== 64) throw Error('bad_solana_secret');
  const k = edKey(raw.subarray(0, 32));
  if (!k.pub.equals(raw.subarray(32))) throw Error('bad_solana_secret');
  return { ...k, address: b58encode(k.pub) };
}
function suiKey(secret) {
  const { hrp, bytes } = bech32Decode(String(secret || '').trim());
  if (hrp !== 'suiprivkey' || bytes.length !== 33 || bytes[0] !== 0) throw Error('bad_sui_secret'); // ed25519 only
  const k = edKey(bytes.subarray(1));
  return { ...k, address: '0x' + blake2b(Buffer.concat([Buffer.from([0]), k.pub]), 32).toString('hex') };
}
const isSolAddr = a => { try { return typeof a === 'string' && b58decode(a).length === 32; } catch { return false; } };
const isSuiAddr = a => typeof a === 'string' && /^0x[0-9a-f]{64}$/.test(a);

// ---- transport ----
async function postJson(url, body, { timeoutMs = 20000, fetchImpl = globalThis.fetch } = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json().catch(() => null); if (!j) throw Error('rpc_bad_response'); return j;
  } finally { clearTimeout(t); }
}

// ---- Solana ----
const SYSTEM_PROGRAM = '11111111111111111111111111111111';
const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const shortvec = n => { const o = []; do { let b = n & 0x7f; n >>= 7; if (n) b |= 0x80; o.push(b); } while (n); return Buffer.from(o); };
function createSolana({ rpcUrl = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', fetchImpl } = {}) {
  let id = 0;
  async function rpc(method, params) {
    const j = await postJson(rpcUrl, { jsonrpc: '2.0', id: ++id, method, params }, { fetchImpl });
    if (j.error) { const e = Error('solana_rpc:' + (j.error.message || 'error')); e.rpc = j.error; throw e; }
    return j.result;
  }
  // Buyer payment proof: finalized, no error, exactly one System transfer of `lamports` into `treasury`.
  async function verifyPayment({ signature, treasury, lamports }) {
    if (typeof signature !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) return { ok: false, reason: 'bad_signature' };
    const tx = await rpc('getTransaction', [signature, { commitment: 'finalized', encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
    if (!tx) return { ok: false, reason: 'not_finalized' };
    if (!tx.meta || tx.meta.err !== null) return { ok: false, reason: 'tx_failed' };
    if (tx.transaction?.signatures?.[0] !== signature || !Number.isSafeInteger(tx.blockTime) ||
        tx.blockTime <= 0 || !Number.isSafeInteger(tx.slot) || tx.slot < 0) return { ok: false, reason: 'invalid_payment_proof' };
    const ins = [...(tx.transaction?.message?.instructions || []), ...(tx.meta?.innerInstructions || []).flatMap(i => i.instructions || [])];
    const hits = ins.filter(i => i.program === 'system' && i.parsed?.type === 'transfer' && i.parsed.info?.destination === treasury);
    if (hits.length !== 1) return { ok: false, reason: hits.length ? 'multiple_transfers' : 'no_transfer_to_treasury' };
    const info = hits[0].parsed.info;
    if (!Number.isSafeInteger(info.lamports) || info.lamports <= 0 || String(info.lamports) !== String(lamports)) return { ok: false, reason: 'wrong_amount' };
    if (!isSolAddr(info.source) || info.source === treasury) return { ok: false, reason: 'bad_sender' };
    return { ok: true, payer: info.source, recipient: info.destination, amount: String(info.lamports), blockTimeMs: Number(tx.blockTime) * 1000, txid: signature };
  }
  async function balance(address) { return BigInt((await rpc('getBalance', [address, { commitment: 'finalized' }])).value); }
  // Build and sign a legacy System transfer. Returns the signature before submit so it can be journaled.
  async function buildTransfer({ secret, to, lamports, memo }) {
    const k = solanaKey(secret);
    if (!isSolAddr(to) || to === k.address || to === SYSTEM_PROGRAM || to === MEMO_PROGRAM) throw Error('bad_destination');
    const amt = BigInt(lamports); if (amt <= 0n) throw Error('bad_amount');
    const bh = await rpc('getLatestBlockhash', [{ commitment: 'finalized' }]);
    const data = Buffer.alloc(12); data.writeUInt32LE(2, 0); data.writeBigUInt64LE(amt, 4);
    const m = memo ? Buffer.from(String(memo), 'utf8') : null;
    if (m && (m.length < 1 || m.length > 250)) throw Error('bad_memo');
    const keys = [k.pub, b58decode(to), Buffer.alloc(32), ...(m ? [b58decode(MEMO_PROGRAM)] : [])];
    const ixs = [Buffer.concat([Buffer.from([2]), shortvec(2), Buffer.from([0, 1]), shortvec(data.length), data]),
      ...(m ? [Buffer.concat([Buffer.from([3]), shortvec(0), shortvec(m.length), m])] : [])];
    const msg = Buffer.concat([Buffer.from([1, 0, m ? 2 : 1]), shortvec(keys.length), ...keys,
      b58decode(bh.value.blockhash), shortvec(ixs.length), ...ixs]);
    const sig = k.sign(msg);
    return { txid: b58encode(sig), raw: Buffer.concat([shortvec(1), sig, msg]).toString('base64'), lastValid: Number(bh.value.lastValidBlockHeight), from: k.address };
  }
  async function submit(raw) { return rpc('sendTransaction', [raw, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 5 }]); }
  // 'finalized' | 'failed' | 'expired' | 'pending'
  async function outcome({ txid, lastValid }) {
    const st = (await rpc('getSignatureStatuses', [[txid], { searchTransactionHistory: true }])).value[0];
    if (st) { if (st.err) return 'failed'; if (st.confirmationStatus === 'finalized') return 'finalized'; return 'pending'; }
    const h = await rpc('getBlockHeight', [{ commitment: 'finalized' }]);
    return Number(h) > Number(lastValid) ? 'expired' : 'pending';
  }
  return { chain: 'solana', unit: 1_000_000_000n, rpc, verifyPayment, balance, buildTransfer, submit, outcome, isAddress: isSolAddr, keyAddress: s => solanaKey(s).address };
}

// ---- Sui (GraphQL; public JSON-RPC is deprecated) ----
const u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const uleb = n => { const o = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return Buffer.from(o); };
const addr32 = a => { if (!isSuiAddr(a)) throw Error('bad_sui_address'); return Buffer.from(a.slice(2), 'hex'); };
// TransactionData::V1 { ProgrammableTransaction { [Pure(u64 amount), Pure(address)], [SplitCoins(Gas,[In0]), TransferObjects([NR(0,0)], In1)] }, sender, GasData, Expiration::None }
function suiTransferBcs({ sender, to, mist, gas, price, budget }) {
  const ref = o => Buffer.concat([addr32(o.address), u64(o.version), uleb(32), b58decode(o.digest)]);
  const pt = Buffer.concat([uleb(2), Buffer.from([0]), uleb(8), u64(mist), Buffer.from([0]), uleb(32), addr32(to),
    uleb(2), Buffer.from([2, 0]), uleb(1), Buffer.from([1, 0, 0]), Buffer.from([1]), uleb(1), Buffer.from([3, 0, 0, 0, 0]), Buffer.from([1, 1, 0])]);
  return Buffer.concat([Buffer.from([0, 0]), pt, addr32(sender), uleb(gas.length), ...gas.map(ref), addr32(sender), u64(price), u64(budget), Buffer.from([0])]);
}
const suiDigest = bcs => b58encode(blake2b(Buffer.concat([Buffer.from('TransactionData::'), bcs]), 32));
const isSuiType = t => /^0x0*2::sui::SUI$/.test(String(t || ''));
function createSui({ url = process.env.SUI_GRAPHQL_URL || 'https://graphql.mainnet.sui.io/graphql', fetchImpl } = {}) {
  async function gql(query, variables) {
    const j = await postJson(url, { query, variables }, { fetchImpl });
    if (j.errors?.length) throw Error('sui_graphql:' + String(j.errors[0].message || 'error').slice(0, 160));
    return j.data;
  }
  const TXQ = 'query($d:String!){ transaction(digest:$d){ digest sender{address} effects{ status checkpoint{sequenceNumber} timestamp balanceChanges{ nodes{ owner{address} coinType{repr} amount } } } } }';
  async function verifyPayment({ digest, treasury, mist }) {
    if (typeof digest !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,50}$/.test(digest)) return { ok: false, reason: 'bad_digest' };
    const t = (await gql(TXQ, { d: digest })).transaction;
    if (!t?.effects) return { ok: false, reason: 'not_found' };
    if (t.effects.status !== 'SUCCESS') return { ok: false, reason: 'tx_failed' };
    // Checkpoint inclusion is the Sui finality floor. Sequence numbers are
    // serialized as strings by some providers because they are unsigned 64-bit.
    const checkpoint = t.effects.checkpoint?.sequenceNumber;
    if (!/^\d+$/.test(String(checkpoint ?? ''))) return { ok: false, reason: 'not_finalized' };
    const blockTimeMs = Date.parse(t.effects.timestamp);
    if (t.digest !== digest || !Number.isSafeInteger(blockTimeMs) || blockTimeMs <= 0)
      return { ok: false, reason: 'invalid_payment_proof' };
    const ch = (t.effects.balanceChanges?.nodes || []).filter(n => n.owner?.address === treasury && isSuiType(n.coinType?.repr));
    if (ch.length !== 1 || String(ch[0].amount) !== String(mist)) return { ok: false, reason: 'wrong_amount' };
    const payer = t.sender?.address;
    if (!isSuiAddr(payer) || payer === treasury) return { ok: false, reason: 'bad_sender' };
    return { ok: true, payer, recipient: ch[0].owner.address, amount: String(ch[0].amount), blockTimeMs, txid: digest };
  }
  async function balance(address) {
    return BigInt((await gql('query($a:SuiAddress!){ address(address:$a){ balance(coinType:"0x2::sui::SUI"){ totalBalance } } }', { a: address })).address?.balance?.totalBalance || '0');
  }
  async function buildTransfer({ secret, to, mist, maxBudget = 5_000_000n }) {
    const k = suiKey(secret);
    if (!isSuiAddr(to) || to === k.address) throw Error('bad_destination');
    const d = await gql('query($a:SuiAddress!){ epoch{ referenceGasPrice } address(address:$a){ objects(first:50, filter:{type:"0x2::coin::Coin<0x2::sui::SUI>"}){ nodes{ address version digest } } } }', { a: k.address });
    const gas = d.address?.objects?.nodes || []; if (!gas.length) throw Error('sui_no_gas_coins');
    const price = BigInt(d.epoch.referenceGasPrice);
    const bcs = suiTransferBcs({ sender: k.address, to, mist, gas, price, budget: BigInt(maxBudget) });
    // Simulate first and require exactly the expected balance change for the recipient.
    const sim = (await gql('query($t:JSON!){ simulateTransaction(transaction:$t){ effects{ status balanceChanges{ nodes{ owner{address} coinType{repr} amount } } } } }', { t: { bcs: { value: bcs.toString('base64') } } })).simulateTransaction;
    if (sim?.effects?.status !== 'SUCCESS') throw Error('sui_simulation_failed');
    const got = (sim.effects.balanceChanges?.nodes || []).filter(n => n.owner?.address === to && isSuiType(n.coinType?.repr));
    if (got.length !== 1 || String(got[0].amount) !== String(mist)) throw Error('sui_simulation_mismatch');
    const sig = k.sign(blake2b(Buffer.concat([Buffer.from([0, 0, 0]), bcs]), 32));
    return { txid: suiDigest(bcs), raw: bcs.toString('base64'), sig: Buffer.concat([Buffer.from([0]), sig, k.pub]).toString('base64'), from: k.address };
  }
  async function submit(raw, sig) {
    const r = await gql('mutation($b:Base64!,$s:[Base64!]!){ executeTransaction(transactionDataBcs:$b, signatures:$s){ effects{ digest status } } }', { b: raw, s: [sig] });
    return r.executeTransaction?.effects?.digest;
  }
  async function outcome({ txid }) {
    const t = (await gql(TXQ, { d: txid })).transaction;
    if (!t?.effects) return 'pending'; // same bytes can be resubmitted safely: gas object versions make it single-use
    if (t.effects.status !== 'SUCCESS') return 'failed';
    return t.effects.checkpoint?.sequenceNumber != null ? 'finalized' : 'pending';
  }
  return { chain: 'sui', unit: 1_000_000_000n, gql, verifyPayment, balance, buildTransfer, submit, outcome, isAddress: isSuiAddr, keyAddress: s => suiKey(s).address };
}
module.exports = { b58encode, b58decode, bech32Decode, blake2b, solanaKey, suiKey, suiTransferBcs, suiDigest, createSolana, createSui, isSolAddr, isSuiAddr, shortvec };
