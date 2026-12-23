'use strict';
const assert = require('node:assert/strict');
const {
  getEstateHolderSnapshot, HolderSnapshotError, normalizeCurrency, holderBalanceFromIssuerLine
} = require('./estate-holder-snapshot');

const ISSUER = 'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd';
const A = 'rpUaH8G4H1o1np8YBDHZMHGYJwyoR6EgST';
const B = 'rMdG3ju8pgyVh29ELPWaDuA74CpWW6Fxns'; // Uphold (repo-referenced exchange)
const C1 = 'rsJJMwweNS6GveA12RV7xmGNG1HdgAuiNd';
const D = 'rGLEgQdktoN4Be5thhk6seg1HifGPBxY5Q';
const E = 'rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP';
const F = 'rHqQ84DqPBbd5dRmhGAHrQ7eW3DCkbR9va';
const G = 'rwVxHQwjSsETPdXPzqCzMgipUqZxH2mNXt';
const BH0 = 'rrrrrrrrrrrrrrrrrrrrrhoLvTp', BH1 = 'rrrrrrrrrrrrrrrrrrrrBZbvji';
const HEX = '0000000000000000000000494D47000000000000';
const PIN = { index: 1000, hash: 'A'.repeat(64) };

// Mock XRPL: pages keyed by marker, account infos keyed by account. Records every request.
function mockRpc({ pages, infos = {}, ledger = {}, onAccountInfo } = {}) {
  const calls = [];
  const rpc = async (method, params) => {
    calls.push({ method, params });
    if (method === 'ledger') return { validated: true, ledger_index: PIN.index, ledger_hash: PIN.hash, ledger: { closed: true, ledger_index: PIN.index, ledger_hash: PIN.hash, close_time_iso: '2026-12-23T05:06:00Z' }, ...ledger };
    const pinned = { validated: true, ledger_index: PIN.index, ledger_hash: PIN.hash };
    if (method === 'account_lines') {
      const page = pages[params.marker === undefined ? 'start' : JSON.stringify(params.marker)];
      if (!page) throw new Error('unexpected marker');
      return { ...pinned, account: ISSUER, ...page };
    }
    if (method === 'account_info') {
      if (onAccountInfo) { const o = onAccountInfo(params.account); if (o) return o; }
      const info = infos[params.account];
      if (info === undefined) return { ...pinned, account_data: { Account: params.account, Flags: 0 } };
      if (info.error) return { error: info.error };
      return { ...pinned, ...info };
    }
    throw new Error('unexpected method ' + method);
  };
  return { rpc, calls };
}
const line = (account, balance, currency = 'IMG', extra = {}) => ({ account, balance, currency, limit: '1000000000', ...extra });
const rejects = (p, code) => assert.rejects(p, e => e instanceof HolderSnapshotError && e.code === code);

(async () => {
  // currency validation
  assert.equal(normalizeCurrency('IMG').hex, HEX);
  assert.equal(normalizeCurrency(HEX.toLowerCase()).hex, HEX);
  for (const bad of ['', 'BU', 'IMGX', 'XRP', '0'.repeat(40), 'Z'.repeat(40), HEX + '0', 'BU RN', null, 42, 'BU€']) assert.throws(() => normalizeCurrency(bad), /invalid_currency/);
  // sign handling
  assert.equal(holderBalanceFromIssuerLine('-12.5'), '12.5');
  assert.equal(holderBalanceFromIssuerLine('-1e-7'), '1e-7');
  for (const b of ['0', '-0', '5', '', 'abc', null, 5, '-1x']) assert.equal(holderBalanceFromIssuerLine(b), null);

  // pagination at pinned ledger, exact 3-char currency, exclusions
  {
    const { rpc, calls } = mockRpc({
      pages: {
        start: { lines: [line(A, '-100.5'), line(C1, '-50', 'USD'), line(D, '20'), line(E, '0')], marker: 'm1' },
        '"m1"': { lines: [line(B, '-9999'), line(F, '-7', HEX.toLowerCase()), line(BH1, '-3'), line(ISSUER, '-1'), line(G, '-2')], marker: { nested: 2 } },
        '{"nested":2}': { lines: [line(BH0, '-4')] }
      },
      infos: {
        [F]: { account_data: { Account: F, Flags: 0x02000000, AMMID: 'B'.repeat(64) } },
        [G]: { account_data: { Account: G, Flags: 0x00100000 }, signer_lists: [] },
        [A]: { account_data: { Account: A, Flags: 0x00100000, RegularKey: D } } // disabled master but usable regular key: still a holder
      }
    });
    const s = await getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc, pageLimit: 5 });
    assert.equal(s.ledgerIndex, PIN.index); assert.equal(s.ledgerHash, PIN.hash);
    assert.equal(s.issuer, ISSUER); assert.equal(s.currency, 'IMG'); assert.equal(s.currencyHex, HEX);
    assert.deepEqual(s.holders.map(h => [h.account, h.balance]), [[A, '100.5']]);
    assert.deepEqual(s.exclusions.map(e => [e.account, e.reason, e.balance]).sort(), [
      [B, 'exchange_custody', '9999'], [BH0, 'blackhole_address', '4'], [BH1, 'blackhole_address', '3'],
      [F, 'amm_account', '7'], [G, 'blackholed_account', '2'], [ISSUER, 'issuer', '1']
    ].sort());
    assert.equal(s.exclusions.find(e => e.account === B).detail, 'Uphold');
    assert.match(s.exclusions.find(e => e.account === F).detail, /AMMID/);
    assert.ok(s.exclusions.every(e => typeof e.description === 'string' && e.description.length > 0));
    assert.deepEqual(s.stats, { trustLinePages: 3, issuerTrustLines: 10, matchingTrustLines: 9, holderCandidates: 7 });
    // pinning: ledger validated, then every later call uses the pinned ledger_hash
    assert.deepEqual(calls[0], { method: 'ledger', params: { ledger_index: 'validated' } });
    const lineCalls = calls.filter(c => c.method === 'account_lines');
    assert.equal(lineCalls.length, 3);
    assert.ok(lineCalls.every(c => c.params.ledger_hash === PIN.hash && c.params.account === ISSUER && c.params.limit === 5));
    assert.equal(lineCalls[1].params.marker, 'm1');
    assert.ok(calls.filter(c => c.method === 'account_info').every(c => c.params.ledger_hash === PIN.hash && c.params.signer_lists === true));
    // known exclusions skip account_info
    assert.ok(!calls.some(c => c.method === 'account_info' && [B, BH0, BH1, ISSUER].includes(c.params.account)));
  }

  // 40-hex currency requested: matches hex lines and the equivalent standard code; ordering by exact balance
  {
    const { rpc } = mockRpc({ pages: { start: { lines: [line(A, '-9.999999999999999e2'), line(C1, '-1000', 'IMG'), line(D, '-1000.0000001'), line(E, '-5', 'IMM')] } } });
    const s = await getEstateHolderSnapshot(null, { issuer: ISSUER, currency: HEX, rpc });
    assert.deepEqual(s.holders.map(h => h.account), [D, C1, A]);
    assert.equal(s.currency, HEX);
  }
  // non-standard 40-hex currency (BURN) matches only its exact hex, case-insensitively; standard-encoded hex equals its 3-char code
  {
    const BURN_HEX = '4255524E00000000000000000000000000000000';
    const { rpc } = mockRpc({ pages: { start: { lines: [line(A, '-1', BURN_HEX.toLowerCase()), line(C1, '-2', 'BURN'), line(D, '-3', 'IMG'), line(E, '-4', HEX)] } } });
    const s = await getEstateHolderSnapshot(null, { issuer: ISSUER, currency: BURN_HEX, rpc });
    assert.deepEqual(s.holders.map(h => h.account), [A]);
    assert.equal(s.currencyHex, BURN_HEX);
  }
  {
    const { rpc } = mockRpc({ pages: { start: { lines: [line(A, '-1', HEX), line(C1, '-2', 'IMG'), line(D, '-3', 'img'), line(E, '-4', '4255524E00000000000000000000000000000000')] } } });
    const s = await getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc });
    assert.deepEqual(s.holders.map(h => h.account).sort(), [A, C1].sort());
  }
  // case-sensitive standard codes
  {
    const { rpc } = mockRpc({ pages: { start: { lines: [line(A, '-1', 'usd'), line(C1, '-2', 'USD')] } } });
    const s = await getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'usd', rpc });
    assert.deepEqual(s.holders.map(h => h.account), [A]);
  }
  // black-holed via RegularKey = black hole; signer list keeps it a holder; disabled master + own regular key stays holder
  {
    const { rpc } = mockRpc({
      pages: { start: { lines: [line(A, '-1'), line(C1, '-1'), line(D, '-1')] } },
      infos: {
        [A]: { account_data: { Account: A, Flags: 0x00100000, RegularKey: BH0 } },
        [C1]: { account_data: { Account: C1, Flags: 0x00100000 }, signer_lists: [{ SignerEntries: [] }] },
        [D]: { account_data: { Account: D, Flags: 0 }
      } }
    });
    const s = await getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc });
    assert.deepEqual(s.exclusions.map(e => [e.account, e.reason]), [[A, 'blackholed_account']]);
    assert.deepEqual(s.holders.map(h => h.account).sort(), [C1, D].sort());
  }
  // extra exchange addresses and extra exclusions (array, object, Map), account not found
  {
    const { rpc } = mockRpc({ pages: { start: { lines: [line(A, '-1'), line(C1, '-1'), line(D, '-1')] } }, infos: { [D]: { error: 'actNotFound' } } });
    const s = await getEstateHolderSnapshot({ request: async req => { const { command, ...p } = req; return { result: await rpc(command, p) }; } },
      { issuer: ISSUER, currency: 'IMG', exchangeAddresses: [[A, 'Test Exchange']], extraExclusions: new Map([[C1, 'team treasury']]) });
    assert.equal(s.holders.length, 0);
    assert.deepEqual(s.exclusions.map(e => [e.account, e.reason, e.detail]), [[D, 'account_not_found', undefined], [A, 'exchange_custody', 'Test Exchange'], [C1, 'excluded_by_caller', 'team treasury']]);
  }
  // empty: issuer with no lines
  {
    const { rpc } = mockRpc({ pages: { start: { lines: [] } } });
    const s = await getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc });
    assert.deepEqual(s.holders, []); assert.deepEqual(s.exclusions, []);
  }
  // frozen flags surface on holders
  {
    const { rpc } = mockRpc({ pages: { start: { lines: [line(A, '-1', 'IMG', { freeze: true })] } } });
    const s = await getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc });
    assert.equal(s.holders[0].frozen, true); assert.equal(s.holders[0].limit, '1000000000');
  }

  // errors
  await rejects(getEstateHolderSnapshot(null, { issuer: 'nope', currency: 'IMG', rpc: async () => ({}) }), 'invalid_issuer');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'XRP', rpc: async () => ({}) }), 'invalid_currency');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG' }), 'xrpl_client_required');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: async () => ({}), exchangeAddresses: ['bad'] }), 'invalid_exchange_addresses');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: mockRpc({ ledger: { validated: false } }).rpc }), 'ledger_not_validated');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: mockRpc({ pages: { start: { lines: [], validated: false } } }).rpc }), 'ledger_mismatch');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: mockRpc({ pages: { start: { lines: [], ledger_index: 999 } } }).rpc }), 'ledger_mismatch');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: mockRpc({ pages: { start: { lines: [], ledger_hash: 'C'.repeat(64) } } }).rpc }), 'ledger_mismatch');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: mockRpc({ pages: { start: { lines: [], account: A } } }).rpc }), 'invalid_account_lines_response');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: mockRpc({ pages: { start: { lines: [], marker: 'x' }, '"x"': { lines: [], marker: 'x' } } }).rpc }), 'repeated_account_lines_marker');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', maxPages: 1, rpc: mockRpc({ pages: { start: { lines: [], marker: 'x' } } }).rpc }), 'account_lines_page_limit');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: mockRpc({ pages: { start: { lines: [line(A, '-1'), line(A, '-2')] } } }).rpc }), 'duplicate_trustline');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: mockRpc({ pages: { start: { lines: [line(A, '-1')] } }, infos: { [A]: { error: 'slowDown' } } }).rpc }), 'account_info_failed');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: mockRpc({ pages: { start: { lines: [line(A, '-1')] } }, onAccountInfo: () => ({ validated: true, ledger_index: 1001, ledger_hash: PIN.hash, account_data: { Account: A, Flags: 0 } }) }).rpc }), 'ledger_mismatch');
  await rejects(getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: async () => { throw new Error('connect wss://node.example/v2/SECRET failed'); } }), 'rpc_error');
  try { await getEstateHolderSnapshot(null, { issuer: ISSUER, currency: 'IMG', rpc: async () => { throw new Error('connect wss://node.example/v2/SECRET failed'); } }); }
  catch (e) { assert.ok(!/SECRET/.test(e.message)); }

  console.log('estate holder snapshot tests passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
