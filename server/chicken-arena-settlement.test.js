'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { settlePlayCreditRound: settle } = require('./chicken-arena-settlement');
const p = (player, side, stake) => ({ player, side, stake });
test('100 vs 60 credits matches only 120; 3.22% burn and winner payout round precisely', () => {
  const result = settle([p('a','red',10_000),p('b','blue',6_000)],()=>0);
  assert.deepEqual(result,{ winner:'red',pot:12_000,simulatedBurn:386,receipts:[
    {player:'a',side:'red',stake:10_000,matched:6_000,refund:4_000,payout:11_614},
    {player:'b',side:'blue',stake:6_000,matched:6_000,refund:0,payout:0},
  ]});
});
test('no opposite side means full refunds, no draw or burn', () => {
  const one = settle([p('a','blue',75)],() => assert.fail('must not draw'));
  assert.equal(one.winner,null);
  assert.equal(one.receipts[0].refund,75);
  assert.equal(one.simulatedBurn,0);
});
test('one entry per player; rejects inappropriate stakes, sides and draw values', () => {
  assert.throws(()=>settle([p('a','red',10),p('a','blue',9)]));
  for (const stake of [1.2,0,NaN,Infinity,-1,1_000_001]) assert.throws(()=>settle([p('a','red',stake)]));
  assert.throws(()=>settle([p('a','gold',3)]));
  assert.throws(()=>settle([p('a','red',3),p('b','blue',5)],()=>2));
});
test('group payouts prorate, draw independently of team sizes and conserve every credit', () => {
  for (let i=1;i<100;i++) {
    const entries=[p('a','red',3),p('b','red',i+18),p('c','blue',i),p('d','blue',2*i+1)];
    for (const draw of [0,1]) {
      const r=settle(entries,()=>draw);
      assert.deepEqual(r,settle([...entries].reverse(),()=>draw));
      assert.equal(r.winner,['red','blue'][draw]);
      assert.equal(r.simulatedBurn+r.receipts.reduce((a,x)=>a+x.refund+x.payout,0),entries.reduce((a,x)=>a+x.stake,0));
      assert.equal(r.receipts.reduce((a,x)=>a+x.matched,0),r.pot);
      assert.ok(r.receipts.every(v=>v.refund>=0&&v.matched+v.refund===v.stake&&(r.winner===v.side||v.payout===0)));
    }
  }
});
