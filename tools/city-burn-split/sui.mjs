// Sui rehearsal of the 50/50 burn / LP split with a neutral TESTCITY coin (move/testcity).
//   SUI_BIN=/path/to/sui node sui.mjs        local network: start one first with
//                                            `sui start --with-faucet --force-regenesis` (gRPC :9000, faucet :9123)
//   SUI_NET=testnet SUI_TEST_KEY=/tmp/sui-test-key.txt SUI_BIN=... node sui.mjs
//                                            testnet; a throwaway suiprivkey… funded from the web faucet
//                                            (the API faucet refuses scripts). Never a real key.
// Refuses mainnet. Builds the Move package with `sui move build --dump-bytecode-as-base64`.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { Transaction } from '@mysten/sui/transactions';
import { requestSuiFromFaucetV2 } from '@mysten/sui/faucet';
import { runScenario } from './scenario.mjs';

const NET = process.env.SUI_NET || 'localnet';
if (!['localnet', 'testnet', 'devnet'].includes(NET)) { console.error('refusing network ' + NET); process.exit(2); }
const URLS = { localnet: 'http://127.0.0.1:9000', testnet: 'https://fullnode.testnet.sui.io:443', devnet: 'https://fullnode.devnet.sui.io:443' };
const client = new SuiGrpcClient({ network: NET, baseUrl: process.env.SUI_URL || URLS[NET] });
const SUI = '0x2::sui::SUI', REG = '0xc', MIST = 1_000_000_000n;
const inc = { effects: true, objectTypes: true, balanceChanges: true };

const K = { admin: NET === 'localnet' ? new Ed25519Keypair() : Ed25519Keypair.fromSecretKey(fs.readFileSync(process.env.SUI_TEST_KEY, 'utf8').trim()),
  p0: new Ed25519Keypair(), p1: new Ed25519Keypair(), treasury: new Ed25519Keypair(), pool: new Ed25519Keypair() };
const addr = k => k.toSuiAddress();
const DEAD = '0x000000000000000000000000000000000000000000000000000000000000dead';

// refresh=true re-reads the admin's TESTCITY coins first (setup / pool seeding)
let adminCoins = [], adminCappedCoin = null, holderCoins = [];
async function exec(signer, build, refresh) {
  if (refresh) { adminCoins = await coins(addr(K.admin), T); adminCappedCoin = (await coins(addr(K.admin), TC))[0]?.objectId; }
  const tx = new Transaction(); build(tx);
  const r = await client.signAndExecuteTransaction({ transaction: tx, signer, include: inc });
  const t = r.Transaction || r.FailedTransaction;
  await client.waitForTransaction({ digest: t.digest });
  return { tx: t.digest, landed: r.$kind === 'Transaction', error: r.$kind === 'Transaction' ? null : JSON.stringify(t.status?.error || t.status).slice(0, 240), t };
}
// Execute WITHOUT the SDK's pre-flight simulation (it refuses transactions that would abort), so a
// deliberately failing burn really lands on chain as a failed transaction with a digest.
async function execNoPreflight(signer, build, budget = 50_000_000n) {
  const kindTx = new Transaction(); kindTx.setSender(signer.toSuiAddress()); build(kindTx);
  const kind = await kindTx.build({ client, onlyTransactionKind: true });
  const tx = Transaction.fromKind(kind);
  const gas = (await coins(signer.toSuiAddress(), SUI)).sort((a, b) => Number(BigInt(b.balance) - BigInt(a.balance)))[0];
  tx.setSender(signer.toSuiAddress()); tx.setGasOwner(signer.toSuiAddress()); tx.setGasBudget(budget);
  tx.setGasPrice(BigInt((await client.getReferenceGasPrice()).referenceGasPrice));
  tx.setGasPayment([{ objectId: gas.objectId, version: gas.version, digest: gas.digest }]);
  const bytes = await tx.build();
  const { signature } = await signer.signTransaction(bytes);
  const r = await client.executeTransaction({ transaction: bytes, signatures: [signature], include: inc });
  const t = r.Transaction || r.FailedTransaction;
  await client.waitForTransaction({ digest: t.digest });
  return { tx: t.digest, landed: r.$kind === 'Transaction', error: r.$kind === 'Transaction' ? null : JSON.stringify(t.status?.error || t.status).slice(0, 240), t };
}
const must = r => { if (!r.landed) throw Error('tx failed: ' + r.error); return r; };
async function coins(owner, type) {
  const out = []; let cursor = null;
  do { const r = await client.listCoins({ owner, coinType: type, cursor }); out.push(...r.objects); cursor = r.hasNextPage ? r.cursor : null; } while (cursor);
  return out;
}
const balance = async (owner, type) => BigInt((await client.getBalance({ owner, coinType: type })).balance.balance);
// pay `n` of coin type T from signer: merge its coins, split n, hand the split coin to `use`
function takeCoin(tx, list, n) {
  const [first, ...rest] = list.map(c => tx.object(c.objectId));
  if (rest.length) tx.mergeCoins(first, rest);
  return tx.splitCoins(first, [n])[0];
}

let PKG, T, TC, CUR, CURC, CAP;
async function supplyOf(type, cur) {
  const tx = new Transaction(); tx.setSender(addr(K.admin));
  tx.moveCall({ target: '0x2::coin_registry::total_supply', typeArguments: [type], arguments: [tx.object(cur)] });
  const r = await client.simulateTransaction({ transaction: tx, include: { commandResults: true } });
  const v = r.commandResults[0].returnValues[0].bcs; // Option<u64>
  if (!v[0]) return null;
  return Buffer.from(v.slice(1)).readBigUInt64LE(0);
}

const A = {
  chain: 'sui', network: NET + (NET === 'localnet' ? ' (sui start, local validator)' : ''), nativeSample: MIST / 2n,
  async setup() {
    const faucet = NET === 'localnet' ? 'http://127.0.0.1:9123' : null;
    if (faucet) for (const k of Object.values(K)) await requestSuiFromFaucetV2({ host: faucet, recipient: addr(k) });
    else for (const k of [K.p0, K.p1, K.treasury, K.pool]) must(await exec(K.admin, tx => tx.transferObjects([tx.splitCoins(tx.gas, [MIST / 10n])[0]], addr(k))));
    const bin = process.env.SUI_BIN || 'sui';
    const out = JSON.parse(execFileSync(bin, ['move', 'build', '--dump-bytecode-as-base64', '--path', new URL('./move/testcity', import.meta.url).pathname], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    const pub = must(await exec(K.admin, tx => { const [up] = tx.publish({ modules: out.modules, dependencies: out.dependencies }); tx.transferObjects([up], addr(K.admin)); }));
    const types = pub.t.objectTypes;
    PKG = Object.entries(types).find(([, v]) => v === 'package')?.[0] || pub.t.effects.changedObjects.find(o => o.outputState === 'PackageWrite')?.objectID;
    T = `${PKG}::testcity::TESTCITY`; TC = `${PKG}::testcity_capped::TESTCITY_CAPPED`;
    const find = s => Object.entries(types).find(([, v]) => v.endsWith(s))?.[0];
    CAP = find(`::coin::TreasuryCap<${TC}>`);
    const recv = find(`::coin_registry::Currency<${T}>`), recvC = find(`::coin_registry::Currency<${TC}>`);
    // anyone may move the new Currency objects into the registry as shared objects
    const fin = must(await exec(K.admin, tx => {
      tx.moveCall({ target: '0x2::coin_registry::finalize_registration', typeArguments: [T], arguments: [tx.object(REG), tx.object(recv)] });
      tx.moveCall({ target: '0x2::coin_registry::finalize_registration', typeArguments: [TC], arguments: [tx.object(REG), tx.object(recvC)] });
    }));
    const ft = fin.t.objectTypes, created = fin.t.effects.changedObjects.filter(o => o.idOperation === 'Created').map(o => o.objectId);
    if (process.env.SUI_DEBUG) console.log(JSON.stringify(fin.t.effects.changedObjects), JSON.stringify(ft));
    CUR = created.find(id => ft[id]?.endsWith(`Currency<${T}>`));
    CURC = created.find(id => ft[id]?.endsWith(`Currency<${TC}>`));
    must(await exec(K.admin, tx => {
      const c = takeCoinSync(tx, 20_000n); const [a, b] = tx.splitCoins(c, [10_000n, 10_000n]);
      tx.transferObjects([a], addr(K.p0)); tx.transferObjects([b], addr(K.p1)); tx.transferObjects([c], addr(K.admin));
      const cc = tx.splitCoins(tx.object(adminCappedCoin), [1000n])[0]; tx.transferObjects([cc], addr(K.p0));
    }, true));
  },
  async describe() { return { package: 'published (TESTCITY + TESTCITY_CAPPED control)', supply: String(await this.supply()), supplyModel: 'coin_registry BurnOnly (TreasuryCap locked in shared Currency)' }; },
  async supply() { return supplyOf(T, CUR); },
  async holderBurnProof() {
    const before = await this.supply();
    const r = must(await exec(K.p0, tx => tx.moveCall({ target: '0x2::coin_registry::burn', typeArguments: [T], arguments: [tx.object(CUR), takeCoin(tx, holderCoins, 7n)] })));
    const after = await this.supply();
    if (before - after !== 7n) throw Error('holder burn did not reduce supply');
    // control 1: classic model. The holder cannot use the publisher's TreasuryCap (owned by another address)
    const pc = await coins(addr(K.p0), TC);
    let capTry;
    try { capTry = await exec(K.p0, tx => tx.moveCall({ target: '0x2::coin::burn', typeArguments: [TC], arguments: [tx.object(CAP), tx.object(pc[0].objectId)] })); }
    catch (e) { capTry = { landed: false, error: 'rejected before execution: ' + String(e.message).slice(0, 160) }; }
    // control 2: registry burn on a Currency whose supply is not BurnOnly aborts
    let regTry;
    try { regTry = await exec(K.p0, tx => tx.moveCall({ target: '0x2::coin_registry::burn', typeArguments: [TC], arguments: [tx.object(CURC), tx.object(pc[0].objectId)] })); }
    catch (e) { regTry = { landed: false, error: 'rejected: ' + String(e.message).slice(0, 160) }; }
    return { holderCanBurn: true, model: 'coin_registry::burn on shared Currency<T> (BurnOnly)', tx: r.tx, supplyBefore: String(before), supplyAfter: String(after),
      control_classicCap_holderCoinBurn: { landed: !!capTry.landed, error: capTry.error }, control_unknownSupply_registryBurn: { landed: !!regTry.landed, error: regTry.error },
      cappedSupplyVisibleInRegistry: await supplyOf(TC, CURC) };
  },
  async pay(i, n) { const k = [K.p0, K.p1][i]; const cs = await coins(addr(k), T); return must(await exec(k, tx => tx.transferObjects([takeCoin(tx, cs, n)], addr(K.treasury)))).tx; },
  async payNative(i, n) { const k = [K.p0, K.p1][i]; return must(await exec(k, tx => tx.transferObjects([tx.splitCoins(tx.gas, [n])[0]], addr(K.treasury)))).tx; },
  async refund(i, n) { const cs = await coins(addr(K.treasury), T); return must(await exec(K.treasury, tx => tx.transferObjects([takeCoin(tx, cs, n)], addr([K.p0, K.p1][i])))).tx; },
  async burn(n, { forceFail }) {
    const b0 = await balance(addr(K.treasury), T), cs = await coins(addr(K.treasury), T);
    const r = await (forceFail ? execNoPreflight : exec)(K.treasury, tx => {
      const [first, ...rest] = cs.map(c => tx.object(c.objectId)); if (rest.length) tx.mergeCoins(first, rest);
      tx.moveCall({ target: '0x2::coin_registry::burn', typeArguments: [T], arguments: [tx.object(CUR), tx.splitCoins(first, [n])[0]] });
      // forced failure: overdraw after the burn; the whole transaction aborts (atomic)
      if (forceFail) { tx.transferObjects([tx.splitCoins(first, [b0 + 1n])[0]], addr(K.pool)); } // executes (and fails) on chain: see execNoPreflight
    });
    return { ...r, burned: b0 - await balance(addr(K.treasury), T) };
  },
  async fakeBurn(n) { const cs = await coins(addr(K.treasury), T); return must(await exec(K.treasury, tx => tx.transferObjects([takeCoin(tx, cs, n)], DEAD))); },
  async seedPool() {
    must(await exec(K.admin, tx => { const c = takeCoinSync(tx, 100_000_000n); tx.transferObjects([c], addr(K.pool)); }, true));
    const p = await this.poolBalances();
    return { tokenUnits: String(p.token), nativeUnits: String(p.native) };
  },
  async poolBalances() { return { token: await balance(addr(K.pool), T), native: await balance(addr(K.pool), SUI) }; },
  async deposit(t, n) {
    const cs = await coins(addr(K.treasury), T);
    return exec(K.treasury, tx => tx.transferObjects([takeCoin(tx, cs, t), tx.splitCoins(tx.gas, [n])[0]], addr(K.pool)));
  },
};

function takeCoinSync(tx, n) { return takeCoin(tx, adminCoins, n); }
const origHolder = A.holderBurnProof.bind(A);
A.holderBurnProof = async () => { holderCoins = await coins(addr(K.p0), T); return origHolder(); };

const ev = await runScenario(A);
ev.network = A.network;
fs.mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL(`./out/sui-${NET}.json`, import.meta.url), JSON.stringify(ev, (k, v) => typeof v === 'bigint' ? String(v) : v, 2));
console.log('SUI REHEARSAL OK');
