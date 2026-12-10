'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {rehearse} = require('./rehearsal.cjs');

const routes = new Map([
  ['solana',{reviewed:true,asset:'fixture-sol-mint',program:'fixture-sol-program'}],
  ['sui',{reviewed:true,asset:'fixture-sui-type',program:'fixture-sui-program'}],
]);
const pair = (chain = 'solana') => {
  const {asset,program} = routes.get(chain);
  return [
    {id:'q-'+chain, player:'player-1', payer:'payer-1', city:chain,chain,asset,item:'roost-feed',units:'5000',issuedAt:100,expiresAt:200},
    {quote:'q-'+chain, payer:'payer-1', kind:'supply_reduction',chain,asset,program,units:'5000',finalized:true,finalizedAt:150,tx:'tx-fixture',operation:'0'}
  ];
};
const once = (q,p,now=160) => rehearse(routes).examine(q,p,now);
test('the same fixture transaction ID on the two chains yields separate credits', () => {
  const {examine}=rehearse(routes);
  assert.equal(examine(...pair('solana'),160),'would_credit');
  assert.equal(examine(...pair('sui'),160),'would_credit');
});
test('the XRPL path and anything with an entry stake or a prize are outside the pilot', () => {
  const [q,p] = pair();
  assert.equal(once({...q,city:'xrpl'},p),'city_not_in_pilot');
  for (const item of ['ranked-entry','prize','bet','estate']) assert.equal(once({...q,item},p),'item_not_in_pilot');
});
test('no approved route means no credit', () => {
  assert.equal(rehearse(new Map()).examine(...pair(),160),'unconfigured');
  assert.equal(rehearse(new Map([['solana',{...routes.get('solana'),reviewed:false}]])).examine(...pair(),160),'unconfigured');
});
test('wrong chain, same-ticker substitute and wrong program fail closed', () => {
  const [q,p]=pair();
  for(const change of [{chain:'sui'},{asset:'different-asset'},{program:'different-program'}]) assert.equal(once(q,{...p,...change}),'route_mismatch');
});
test('sending tokens away is not burn proof; finality must fall within the quote', () => {
  const [q,p]=pair();
  for(const change of [{kind:'transfer'},{finalized:false},{finalizedAt:99},{finalizedAt:200},{finalizedAt:161}]) assert.equal(once(q,{...p,...change}),'unverified_burn');
  assert.equal(once(q,p,200),'outside_quote_window');
});
test('whole base units, payer and quote must match exactly', () => {
  const [q,p]=pair();
  for(const change of [{units:'5001'},{payer:'payer-2'},{quote:'other'}]) assert.equal(once(q,{...p,...change}),'quote_mismatch');
  assert.equal(once({...q,units:'50.00'},p),'invalid');
});
test('both duplicate proof claims and second credits against the same quote fail', () => {
  const {examine}=rehearse(routes);
  const [q,p]=pair();
  assert.equal(examine(q,p,160),'would_credit');
  assert.equal(examine({...q,id:'another'},{...p,quote:'another'},160),'duplicate');
  assert.equal(examine(q,{...p,operation:'1'},160),'duplicate');
});

test('a reopened ledger retains grants and rejects both forms of replay', t => {
  const {openFixtureLedger}=require('./fixture-ledger.cjs');
  const {join}=require('node:path');
  const {mkdtempSync,rmSync}=require('node:fs');
  const dir=mkdtempSync(join(require('node:os').tmpdir(),'claim-fixture-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'fixture.sqlite');
  const [q,p]=pair();
  let ledger=openFixtureLedger(path,routes);
  try {
    assert.equal(ledger.examine(q,{...p,units:'1'},160),'quote_mismatch');
    assert.equal(ledger.lookup(q.id),undefined);
    assert.equal(ledger.examine(q,p,160),'would_credit');
  } finally { ledger.close(); }
  ledger=openFixtureLedger(path,routes);
  try {
    assert.deepEqual({...ledger.lookup(q.id)}, {chain:'solana',player:q.player,item:q.item});
    assert.equal(ledger.examine(q,{...p,operation:'1'},160),'duplicate');
    assert.equal(ledger.examine({...q,id:'another'},{...p,quote:'another'},160),'duplicate');
    assert.equal(ledger.lookup('another'),undefined);
    assert.equal(ledger.examine(...pair('sui'),160),'would_credit');
  } finally { ledger.close(); }
});
