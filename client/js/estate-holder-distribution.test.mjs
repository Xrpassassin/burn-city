import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeHolderDistribution} from './estate-holder-distribution.mjs';
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const addr=n=>'r'+('Z'.repeat(23))+alphabet[Math.floor(n/58)]+alphabet[n%58];
const owner=addr(190),issuer=addr(191),currency='DEV';
const rows=Array.from({length:160},(_,i)=>({wallet:addr(i),issuer,currency,kind:'wallet',balance:String(1000-i)})).reverse();
const lots=Array.from({length:150},(_,i)=>({id:'CEDAR-'+String(i+1).padStart(4,'0'),owner,available:true})).reverse();
const snapshot={issuer,currency,ledgerIndex:1,complete:true,rows};
const run=(opts={})=>makeHolderDistribution({owner,snapshot,lots,mode:'top',top:150,...opts});

test('all five ranked group sizes; 150 distinct holders get 150 distinct lots',()=>{
 for(const top of [10,25,50,100,150]){
  const a=run({top});
  assert.equal(a.ok,true);assert.equal(a.assignedCount,top);
  assert.equal(new Set(a.assignments.flatMap(x=>x.propertyIds)).size,top);
  assert.equal(a.assignments[0].wallet,addr(0));assert.equal(a.assignments[0].propertyIds[0],'CEDAR-0001');
  assert.equal(a.remaining,150-top);assert.equal(a.previewOnly,true);
 }
});
test('manual picks support equal quantities or an explicit per-wallet count',()=>{
 const a=run({mode:'selected',selected:[addr(1),addr(4)],perHolder:2,overrides:{[addr(4)]:3}});
 assert.deepEqual(a.assignments.map(x=>[x.wallet,x.propertyIds.length]),[[addr(1),2],[addr(4),3]]);
 assert.equal(a.remaining,145);
 assert.equal(run({top:50,perHolder:3}).assignedCount,150);
 assert.equal(run({top:150,perHolder:2}).error,'plan_limit');
 assert.equal(run({top:50,perHolder:3,lots:lots.slice(1)}).error,'insufficient_lots');
 assert.equal(run({mode:'selected',selected:[addr(1),addr(1)]}).error,'invalid_selection');
 assert.equal(run({mode:'selected',selected:[addr(1)],overrides:{[addr(2)]:3}}).error,'invalid_count_override');
});
test('ineligible accounts are never picked; snapshot cannot be partial or ambiguous',()=>{
 const foreign=[{...rows[0],wallet:addr(170),kind:'amm',balance:'1e75'},
 {...rows[0],wallet:addr(171),kind:'exchange',balance:'1e75'},
 {...rows[0],wallet:addr(172),kind:'unknown',balance:'1e75'},
 {...rows[0],wallet:addr(173),issuer:addr(192),balance:'1e75'},
 {...rows[0],wallet:owner,balance:'1e75'},{...rows[0],wallet:issuer,balance:'1e75'}];
 const s={...snapshot,rows:[...foreign,...rows]};
 assert.equal(run({snapshot:s}).assignments[0].wallet,addr(0));
 assert.equal(run({snapshot:s,mode:'selected',selected:[addr(170)]}).error,'invalid_selection');
 assert.equal(run({snapshot:{...s,complete:false}}).error,'snapshot_incomplete');
 assert.equal(run({snapshot:{...s,rows:[...rows,rows[0]]}}).error,'duplicate_holder');
 assert.equal(run({snapshot:{...s,rows:rows.slice(0,9)},top:10}).error,'not_enough_holders');
 const t=run({lots:lots.map((x,i)=>i===10?{...x,owner:addr(199)}:x),top:150});
 assert.deepEqual(t,{ok:false,error:'insufficient_lots',available:149,needed:150});
});
test('ranking retains full ledger precision and uses a stable exact-tie order',()=>{
 const r=rows.map(x=>x.wallet===addr(3)?{...x,balance:'8.00000000000000001e20'}:
  x.wallet===addr(2)?{...x,balance:'800000000000000000000'}:
  x.wallet===addr(1)?{...x,balance:'8e20'}:x);
 assert.deepEqual(run({snapshot:{...snapshot,rows:r},top:10}).assignments.slice(0,3).map(x=>x.wallet),[addr(3),addr(1),addr(2)]);
});
