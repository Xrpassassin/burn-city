'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readCache,readJobs,readBody}=require('../server/read-cache');

test('read cache bounds entries and bytes, favors hot keys, and skips jumbo responses',()=>{
 const c=readCache(3,24);
 c.set('a','1111');c.set('b','2222');c.set('c','3333');c.get('a');
 c.set('d','4444');assert.equal(c.has('b'),false);assert.equal(c.get('a'),'1111');
 c.set('e','1234567890123456');assert.equal(c.has('c'),false);assert.equal(c.has('d'),false);
 c.set('f','あ'.repeat(10));assert.equal(c.has('f'),false);assert.ok(c.has('e'));
});

test('busy read jobs deduplicate active keys, reject excess work, and release on error',async()=>{
 const read=readJobs(1);let done,calls=0;
 const one=read('one',()=>{calls++;return new Promise((_,reject)=>{done=reject;});});
 const dup=read('one',()=>{calls++;});
 assert.equal(one,dup);await assert.rejects(read('two',()=>{calls++;}),/read_busy/);
 done(Error('failed'));await assert.rejects(one,/failed/);
 assert.equal(await read('two',()=>++calls),2);
});

test('response stream ends after byte budget instead of buffering the complete body',async()=>{
 let canceled=false;
 const body=new ReadableStream({pull(c){c.enqueue(new Uint8Array(16));},cancel(){canceled=true;}});
 await assert.rejects(readBody(new Response(body),24),/read_size/);
 assert.ok(canceled);
 assert.equal((await readBody(new Response('done'),4)).toString(),'done');
});

test('market metrics serialize different issues, coalesce identical issues, and cap waiting work',async()=>{
 const XM=require('../server/xrplmeta');
 process.env.XRPLMETA_GAP_MS='0';
 let calls=0;
 XM._setFetch(async()=>{calls++;return new Response(JSON.stringify({metrics:{price:2}}));});
 const first=XM.token('USD','issuer0'),dupe=XM.token('USD','issuer0');
 assert.equal(first,dupe);
 const results=[first,...Array.from({length:23},(_,i)=>XM.token('USD','issuer'+(i+1)))];
 assert.equal(await XM.token('USD','overflow'),null);assert.equal(XM.stats().busy,1);
 assert.ok((await Promise.all(results)).every(r=>r.exch===2));
 assert.equal(calls,24);assert.equal(XM.stats().pending,0);
});
