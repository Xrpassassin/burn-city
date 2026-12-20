import {test} from 'node:test';
import assert from 'node:assert/strict';
import {giftPreviewRecipient} from './estate-gift-preview.mjs';
import {giftDemoToken,giftDemoRows,selectableGiftHolders} from './estate-gift-holders.mjs';

test('gift review requires a classic-format destination other than the sender',()=>{
 const [owner,recipient]=giftDemoRows.map(r=>r.address);
 assert.deepEqual(giftPreviewRecipient(' '+recipient+' ',owner),{destination:recipient});
 assert.match(giftPreviewRecipient(owner,owner).error,/other than/);
 for(const value of ['', 'X7abc',recipient+'?dt=12','<b>Wallet</b>'])assert.ok(giftPreviewRecipient(value,owner).error);
});

test('holder picker is scoped by issuer and currency and excludes pools, exchange, unknown, zeros, duplicates, and sender',()=>{
 const [owner,other]=giftDemoRows;
 const rows=[...giftDemoRows,...[
   {address:'wrong-code',currency:'BURN'}, {address:'wrong-issuer',issuer:'different'},
   {address:'zero',balance:'0'}, {address:'negative',balance:'-1'},{address:'nan',balance:'NaN'}, {address:other.address},
 ].map(row=>({...other,...row}))];
 assert.deepEqual(selectableGiftHolders(rows,{...giftDemoToken,owner:owner.address}),[other]);
 assert.deepEqual(selectableGiftHolders(rows,{...giftDemoToken,currency:'UNMATCHED'}),[]);
});
