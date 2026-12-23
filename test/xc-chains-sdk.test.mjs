// Differential test: server/xc-chains.js (dependency-free) vs the official / audited SDKs, byte for byte on fixed fixtures.
//   node --test test/xc-chains-sdk.test.mjs      (devDependencies only: @solana/web3.js v1, @mysten/sui, @noble/hashes, @scure/base)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { blake2b } from '@noble/hashes/blake2.js';
import { base58, bech32 } from '@scure/base';
import { Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import { Transaction as SuiTx } from '@mysten/sui/transactions';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { messageWithIntent } from '@mysten/sui/cryptography';

const require = createRequire(import.meta.url);
const X = require('../server/xc-chains.js');
const hex = b => Buffer.from(b).toString('hex');
// deterministic fixtures (no randomness): sha256('burncity-xc-fixture-N')
const seed = n => createHash('sha256').update('burncity-xc-fixture-' + n).digest();

test('base58 encode/decode matches @scure/base (incl. leading zero bytes)', () => {
  const fixtures = [Buffer.alloc(0), Buffer.from([0]), Buffer.from([0, 0, 1]), Buffer.from([255]), Buffer.from('hello world'), Buffer.alloc(32), Buffer.concat([Buffer.alloc(3), seed(1)])];
  for (let i = 0; i < 40; i++) fixtures.push(Buffer.concat([seed(100 + i), seed(200 + i)]).subarray(0, 1 + (i * 3) % 64));
  for (const f of fixtures) {
    const want = base58.encode(f);
    assert.equal(X.b58encode(f), want, 'encode ' + hex(f));
    if (f.length) assert.equal(hex(X.b58decode(want)), hex(f), 'decode ' + want);
  }
});

test('bech32 decode (suiprivkey) matches @scure/base', () => {
  for (let i = 0; i < 12; i++) {
    const payload = Buffer.concat([Buffer.from([0]), seed(300 + i)]);                    // flag(ed25519) + 32-byte secret
    const str = bech32.encode('suiprivkey', bech32.toWords(payload), 90);
    const got = X.bech32Decode(str), ref = bech32.decode(str, 90);
    assert.equal(got.hrp, ref.prefix); assert.equal(hex(got.bytes), hex(bech32.fromWords(ref.words)));
    assert.throws(() => X.bech32Decode(str.slice(0, -1) + (str.endsWith('q') ? 'p' : 'q')), /bad_bech32/, 'bad checksum rejected');
  }
});

test('BLAKE2b-256 matches @noble/hashes across block boundaries', () => {
  for (const n of [0, 1, 31, 32, 33, 127, 128, 129, 255, 256, 257, 1000]) {
    const msg = Buffer.concat(Array.from({ length: Math.ceil(n / 32) }, (_, k) => seed(400 + k))).subarray(0, n);   // n bytes of deterministic data
    assert.equal(hex(X.blake2b(msg, 32)), hex(blake2b(msg, { dkLen: 32 })), 'len ' + n);
  }
  assert.equal(hex(X.blake2b(Buffer.from('abc'), 64)), hex(blake2b(Buffer.from('abc'), { dkLen: 64 })), '64-byte output');
});

test('Solana: key + address + signed transfer message are byte-identical to @solana/web3.js', async () => {
  const kp = Keypair.fromSeed(seed(1)), dest = Keypair.fromSeed(seed(2)).publicKey;
  const secretJson = JSON.stringify([...kp.secretKey]);
  assert.equal(X.solanaKey(secretJson).address, kp.publicKey.toBase58());
  assert.equal(X.solanaKey(base58.encode(kp.secretKey)).address, kp.publicKey.toBase58(), 'base58 secret form');
  const blockhash = base58.encode(seed(3)), lastValidBlockHeight = 12345;
  for (const memo of [null, 'order:test-1', 'm'.repeat(250)]) {
    for (const lamports of [1n, 1_000_000n, 2_500_000_000n, 18_446_744_073_709_551_615n]) {
      const sol = X.createSolana({ fetchImpl: async (_u, o) => { const b = JSON.parse(o.body); assert.equal(b.method, 'getLatestBlockhash'); return { json: async () => ({ result: { value: { blockhash, lastValidBlockHeight } } }) }; } });
      const ours = await sol.buildTransfer({ secret: secretJson, to: dest.toBase58(), lamports, memo });
      const tx = new Transaction({ feePayer: kp.publicKey, recentBlockhash: blockhash });
      tx.add(SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: dest, lamports }));
      if (memo) tx.add(new TransactionInstruction({ keys: [], programId: new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'), data: Buffer.from(memo, 'utf8') }));
      const msgBytes = tx.serializeMessage();
      tx.sign(kp);
      assert.equal(ours.raw, tx.serialize().toString('base64'), 'whole signed tx, memo=' + !!memo + ' lamports=' + lamports);
      assert.equal(ours.txid, base58.encode(tx.signature), 'txid = first signature');
      assert.equal(ours.raw, Buffer.concat([Buffer.from([1]), tx.signature, msgBytes]).toString('base64'));
      assert.equal(ours.from, kp.publicKey.toBase58());
    }
  }
});

test('Sui: key/address + BCS transfer bytes + digest are byte-identical to @mysten/sui', async () => {
  const kp = Ed25519Keypair.fromSecretKey(seed(5));
  const secret = kp.getSecretKey();                                        // suiprivkey1...
  const ours = X.suiKey(secret);
  assert.equal(ours.address, kp.toSuiAddress());
  assert.equal(hex(ours.pub), hex(kp.getPublicKey().toRawBytes()));
  const sender = kp.toSuiAddress(), to = Ed25519Keypair.fromSecretKey(seed(6)).toSuiAddress();
  const objs = [{ address: '0x' + hex(seed(7)), version: 4242, digest: base58.encode(seed(8)) }, { address: '0x' + hex(seed(9)), version: 7, digest: base58.encode(seed(10)) }];
  for (const { mist, price, budget, gas } of [
    { mist: 1n, price: 750, budget: 5_000_000, gas: objs.slice(0, 1) },
    { mist: 1_234_567_890n, price: 1000, budget: 50_000_000, gas: objs },
    { mist: 18_446_744_073_709_551_615n, price: 1, budget: 1, gas: objs.slice(1) },
  ]) {
    const mine = X.suiTransferBcs({ sender, to, mist, gas, price, budget });
    const t = new SuiTx();
    t.setSender(sender); t.setGasPrice(price); t.setGasBudget(budget);
    t.setGasPayment(gas.map(o => ({ objectId: o.address, version: String(o.version), digest: o.digest })));
    const [coin] = t.splitCoins(t.gas, [t.pure.u64(mist)]);
    t.transferObjects([coin], t.pure.address(to));
    const sdk = await t.build();
    assert.equal(hex(mine), hex(sdk), 'BCS TransactionData, mist=' + mist + ' gas=' + gas.length);
    assert.equal(X.suiDigest(mine), await t.getDigest(), 'tx digest');
    // and the signature the node will check: ed25519 over blake2b(intent || bcs)
    const sig = ours.sign(Buffer.from(blake2b(messageWithIntent('TransactionData', sdk), { dkLen: 32 })));
    const ref = await kp.signTransaction(sdk);
    assert.equal(Buffer.from(ref.signature, 'base64').subarray(1, 65).toString('hex'), hex(sig), 'signature bytes');
  }
});
