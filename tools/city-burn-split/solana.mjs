// Solana rehearsal of the 50/50 burn / LP split with a neutral TESTCITY SPL token.
//   node solana.mjs                 local in-process validator (LiteSVM, real SPL Token program)
//   SOL_RPC=https://api.devnet.solana.com SOL_TEST_KEYPAIR=/tmp/devnet-key.json node solana.mjs
//                                   devnet; the key must be a throwaway devnet key funded from
//                                   faucet.solana.com (the RPC faucet is closed). Never a real key.
// Refuses any mainnet RPC. Keys are generated in memory (devnet: read from the file you give, never written).
import fs from 'node:fs';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import {
  MINT_SIZE, TOKEN_PROGRAM_ID, AuthorityType, createInitializeMint2Instruction, getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, createSetAuthorityInstruction,
  createTransferInstruction, createBurnInstruction, unpackMint, unpackAccount,
} from '@solana/spl-token';
import bs58 from 'bs58';
import { runScenario } from './scenario.mjs';

const RPC = process.env.SOL_RPC || '';
if (/mainnet/i.test(RPC)) { console.error('refusing a mainnet RPC'); process.exit(2); }
const LOCAL = !RPC;

async function makeNet() {
  if (LOCAL) {
    const { LiteSVM } = await import('litesvm');
    const svm = new LiteSVM();
    return {
      network: 'local (LiteSVM, SPL Token program)',
      async fund(pk, lamports) { svm.airdrop(pk, BigInt(lamports)); },
      async send(ixs, signers) {
        const tx = new Transaction(); tx.recentBlockhash = svm.latestBlockhash(); tx.feePayer = signers[0].publicKey;
        tx.add(...ixs); tx.sign(...signers);
        const r = svm.sendTransaction(tx); svm.expireBlockhash();
        const sig = bs58.encode(tx.signature);
        const failed = typeof r.err === 'function';
        return { tx: sig, landed: !failed, error: failed ? String(r.err()) : null };
      },
      async account(pk) { const a = svm.getAccount(pk); return a ? { ...a, data: Buffer.from(a.data), owner: new PublicKey(a.owner) } : null; },
      async lamports(pk) { return BigInt(svm.getBalance(pk) || 0); },
    };
  }
  const conn = new Connection(RPC, 'finalized');
  const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(process.env.SOL_TEST_KEYPAIR, 'utf8'))));
  return {
    network: 'devnet', payer,
    async fund(pk, lamports) { await this.send([SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: pk, lamports })], [payer]); },
    async send(ixs, signers) {
      const tx = new Transaction(); const bh = await conn.getLatestBlockhash('finalized');
      tx.recentBlockhash = bh.blockhash; tx.feePayer = signers[0].publicKey; tx.add(...ixs); tx.sign(...signers);
      const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: true });
      const c = await conn.confirmTransaction({ signature: sig, ...bh }, 'finalized');
      return { tx: sig, landed: !c.value.err, error: c.value.err ? JSON.stringify(c.value.err) : null };
    },
    async account(pk) { return conn.getAccountInfo(pk, 'finalized'); },
    async lamports(pk) { return BigInt(await conn.getBalance(pk, 'finalized')); },
  };
}
const net = await makeNet();
const K = { admin: net.payer || Keypair.generate(), p0: Keypair.generate(), p1: Keypair.generate(), treasury: Keypair.generate(), pool: Keypair.generate(), dead: Keypair.generate() };
const mintKp = Keypair.generate(), mint = mintKp.publicKey;
const ata = k => getAssociatedTokenAddressSync(mint, k.publicKey);
const bal = async k => { const a = await net.account(ata(k)); return a ? unpackAccount(ata(k), a).amount : 0n; };
const must = r => { if (!r.landed) throw Error('tx failed: ' + r.error); return r; };

const A = {
  chain: 'solana', network: net.network, nativeSample: BigInt(LOCAL ? LAMPORTS_PER_SOL / 2 : 5_000_000),
  async setup() {
    if (LOCAL) await net.fund(K.admin.publicKey, 100 * LAMPORTS_PER_SOL);
    for (const k of [K.p0, K.p1, K.treasury]) await net.fund(k.publicKey, LOCAL ? 5 * LAMPORTS_PER_SOL : 0.02 * LAMPORTS_PER_SOL);
    const rent = LOCAL ? 1461600 : await new Connection(RPC).getMinimumBalanceForRentExemption(MINT_SIZE);
    must(await net.send([
      SystemProgram.createAccount({ fromPubkey: K.admin.publicKey, newAccountPubkey: mint, space: MINT_SIZE, lamports: rent, programId: TOKEN_PROGRAM_ID }),
      createInitializeMint2Instruction(mint, 6, K.admin.publicKey, null),
      ...[K.admin, K.p0, K.p1, K.treasury, K.pool, K.dead].map(k => createAssociatedTokenAccountIdempotentInstruction(K.admin.publicKey, ata(k), k.publicKey, mint)),
      createMintToInstruction(mint, ata(K.admin), K.admin.publicKey, 1_000_000_000_000n),
      // fixed supply: nobody can mint again; burns are the only way supply changes
      createSetAuthorityInstruction(mint, K.admin.publicKey, AuthorityType.MintTokens, null),
      createTransferInstruction(ata(K.admin), ata(K.p0), K.admin.publicKey, 10_000n),
      createTransferInstruction(ata(K.admin), ata(K.p1), K.admin.publicKey, 10_000n),
    ], [K.admin, mintKp]));
  },
  async describe() {
    const m = unpackMint(mint, await net.account(mint));
    return { mintAuthority: m.mintAuthority ? 'set' : 'none (fixed supply)', decimals: m.decimals, supply: String(m.supply) };
  },
  async supply() { return unpackMint(mint, await net.account(mint)).supply; },
  async holderBurnProof() {
    // a plain holder (never had any authority over the mint) burns from their own account
    const before = await this.supply();
    const r = must(await net.send([createBurnInstruction(ata(K.p0), mint, K.p0.publicKey, 7n)], [K.p0]));
    const after = await this.supply();
    if (before - after !== 7n) throw Error('holder burn did not reduce supply');
    // and nobody (not even the deployer) can mint after the authority was removed
    const mintTry = await net.send([createMintToInstruction(mint, ata(K.admin), K.admin.publicKey, 1n)], [K.admin]);
    return { holderCanBurn: true, tx: r.tx, supplyBefore: String(before), supplyAfter: String(after), mintAfterRevokeLanded: mintTry.landed };
  },
  async pay(i, n) { const k = [K.p0, K.p1][i]; return must(await net.send([createTransferInstruction(ata(k), ata(K.treasury), k.publicKey, n)], [k])).tx; },
  async payNative(i, n) { const k = [K.p0, K.p1][i]; return must(await net.send([SystemProgram.transfer({ fromPubkey: k.publicKey, toPubkey: K.treasury.publicKey, lamports: n })], [k])).tx; },
  async refund(i, n) { const k = [K.p0, K.p1][i]; return must(await net.send([createTransferInstruction(ata(K.treasury), ata(k), K.treasury.publicKey, n)], [K.treasury])).tx; },
  async burn(n, { forceFail }) {
    const b0 = await bal(K.treasury);
    const ixs = [createBurnInstruction(ata(K.treasury), mint, K.treasury.publicKey, n)];
    // forced failure: a second instruction that overdraws makes the whole transaction abort (atomic)
    if (forceFail) ixs.push(createTransferInstruction(ata(K.treasury), ata(K.pool), K.treasury.publicKey, b0 + 1n));
    const r = await net.send(ixs, [K.treasury]);
    return { ...r, burned: b0 - await bal(K.treasury) };
  },
  async fakeBurn(n) { return must(await net.send([createTransferInstruction(ata(K.treasury), ata(K.dead), K.treasury.publicKey, n)], [K.treasury])); },
  async seedPool() {
    must(await net.send([createTransferInstruction(ata(K.admin), ata(K.pool), K.admin.publicKey, 100_000_000n),
      SystemProgram.transfer({ fromPubkey: K.admin.publicKey, toPubkey: K.pool.publicKey, lamports: LOCAL ? LAMPORTS_PER_SOL : 1_000_000 })], [K.admin]));
    const p = await this.poolBalances();
    return { tokenUnits: String(p.token), nativeUnits: String(p.native) };
  },
  async poolBalances() { return { token: await bal(K.pool), native: await net.lamports(K.pool.publicKey) }; },
  async deposit(t, n) {
    return net.send([createTransferInstruction(ata(K.treasury), ata(K.pool), K.treasury.publicKey, t),
      SystemProgram.transfer({ fromPubkey: K.treasury.publicKey, toPubkey: K.pool.publicKey, lamports: n })], [K.treasury]);
  },
};

const ev = await runScenario(A);
fs.mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL(`./out/solana-${LOCAL ? 'local' : 'devnet'}.json`, import.meta.url), JSON.stringify(ev, null, 2));
console.log('SOLANA REHEARSAL OK');
