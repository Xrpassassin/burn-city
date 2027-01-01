#!/usr/bin/env node
// INFAMOUS economy - Gate 4 READ-ONLY mainnet preflight.
//
// 100% read-only against a public, allowlisted XRPL MAINNET HTTPS RPC. Sends only server_info, ledger, amm_info,
// account_info and book_offers queries. Never builds, signs or submits a transaction, never reads keys or secrets,
// never writes a DB. NOT run by npm test / CI.
//
//   node scripts/infamous-economy-mainnet-preflight.mjs [--rpc https://xrplcluster.com/] [--json]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const MN = require('../server/infamous-economy-mainnet.js');
const M = require('../server/infamous-economy-model.js');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const rpcUrl = arg('--rpc', 'https://xrplcluster.com/');
if (!MN.isMainnetRpc(rpcUrl)) { console.error('refusing non-mainnet or non-allowlisted RPC host'); process.exit(2); }
const READ_ONLY = new Set(['server_info', 'ledger', 'amm_info', 'account_info', 'book_offers', 'account_lines', 'account_objects', 'gateway_balances']);
const base = MN.createMainnetRpc({ url: rpcUrl });
const calls = {};
const request = async (method, params) => { if (!READ_ONLY.has(method)) throw new Error('non_read_only_method_refused:' + method); calls[method] = (calls[method] || 0) + 1; return base(method, params); };

const out = { gate: 4, network: 'xrpl-mainnet', rpc: rpcUrl, readOnly: true, transactionsSubmitted: 0, startedAt: new Date().toISOString(), policyVersion: MN.POLICY_VERSION };
try {
  const si = await request('server_info', {});
  out.server = { networkId: si.info?.network_id ?? null, buildVersion: si.info?.build_version ?? null, validatedLedger: si.info?.validated_ledger?.seq ?? null };
  if (out.server.networkId != null && out.server.networkId !== 0) throw new Error('not_mainnet_network_id_' + out.server.networkId);
  const ledger = await request('ledger', { ledger_index: 'validated' });
  out.assets = {};
  for (const s of Object.keys(MN.MAINNET_ASSETS)) {
    const insp = await MN.inspectAsset(request, s, { ledger });
    const quotes = {};
    for (const sku of Object.keys(M.SKUS)) {
      // Informational only: price a suspended asset from its conservative reference so the sample is still visible.
      const q = MN.buildMainnetQuote(sku, insp.eligible ? insp : { ...insp, eligible: !!insp.priceXrp, indicativeOnly: true });
      quotes[sku] = q.ok ? { targetXrp: M.formatQuanta(BigInt(q.targetDrops)), amountTokens: q.amountTokens, offered: insp.eligible, burn90: M.formatQuanta(BigInt(q.burn90Quanta)), liquidity10: M.formatQuanta(BigInt(q.liquidity10Quanta)) }
        : { suspended: true, reason: q.reason };
    }
    out.assets[s] = { ...insp, sampleQuotes: quotes };
  }
  const cfg = MN.mainnetConfig(process.env);
  out.custody = MN.validateCustody(cfg.wallets);
  out.mode = { enabled: cfg.modeEnabled, reasons: cfg.reasons, flags: cfg.flags, envKillSwitch: cfg.envKillSwitch };
  out.rpcCalls = calls;
  out.finishedAt = new Date().toISOString();
} catch (e) { out.error = e.code || e.message; }

console.log(JSON.stringify(out, (k, v) => typeof v === 'bigint' ? v.toString() : v, 2));
if (!process.argv.includes('--json')) {
  console.log('\n=== Gate 4 mainnet preflight summary (read-only) ===');
  console.log('RPC ' + rpcUrl + ' | network_id ' + (out.server?.networkId ?? '?') + ' | validated ledger ' + (out.server?.validatedLedger ?? '?'));
  for (const [s, a] of Object.entries(out.assets || {})) {
    console.log('\n' + s + '  issuer ' + a.issuer + '  currency ' + a.currency);
    console.log('  pool: ' + (a.pool?.ammAccount ?? 'none') + ' | XRP reserve ' + (a.pool?.xrpReserve ?? '?') + ' | token reserve ' + (a.pool?.tokenReserve ?? '?') + ' | AMM fee ' + (a.pool?.tradingFee ?? '?'));
    console.log('  spot ' + (a.pool?.spotXrpPerToken ?? '?') + ' XRP/token | conservative ' + (a.priceXrp ?? '?') + ' | book spread ' + (a.book?.spreadBps ?? 'n/a') + ' bps | deviation ' + (a.book?.deviationBps ?? 'n/a') + ' bps | ledger age ' + a.ledgerAgeSec + 's');
    console.log('  issuer: TransferRate ' + (a.issuerFlags?.transferRate ?? '?') + ' (fee ' + (a.issuerFlags?.transferFeePct ?? '?') + '%) | globalFreeze ' + a.issuerFlags?.globalFreeze + ' | requireAuth ' + a.issuerFlags?.requireAuth + ' | clawback ' + a.issuerFlags?.clawback);
    console.log('  eligible for direct pilot: ' + (a.eligible ? 'YES' : 'NO') + (a.reasons?.length ? ' | reasons: ' + a.reasons.join(', ') : '') + (a.notes?.length ? ' | notes: ' + a.notes.join(', ') : ''));
    const sidearm = a.sampleQuotes?.sidearm;
    if (sidearm) console.log('  sample sidearm (0.15 XRP-eq): ' + (sidearm.amountTokens ? sidearm.amountTokens + ' ' + s + (sidearm.offered ? '' : ' (indicative only; asset suspended)') + ' -> 90% ' + sidearm.burn90 + ' / 10% ' + sidearm.liquidity10 : 'suspended (' + sidearm.reason + ')'));
  }
  if (out.error) console.log('ERROR: ' + out.error);
  console.log('\nTransactions submitted: 0. Live spends remain disabled pending explicit activation approval.');
}
process.exit(out.error ? 1 : 0);
