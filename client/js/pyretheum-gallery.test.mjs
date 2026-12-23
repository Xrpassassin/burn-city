import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {statSync} from 'node:fs';
import {EXHIBIT} from './pyretheum-gallery-catalog.mjs';
const require=createRequire(import.meta.url), {parseNFTokenID}=require('xrpl');
const {COLS}=require('../../server/nft-collections.js');
test('Gallery entries use exact existing XRPL issuer/taxon, public IPFS and bounded local thumbnails',()=>{
 const expect={protocol:'589',firekeepers:'fk',racc:'racc'}, seen=new Set();
 let bytes=0;
 for(const [key,rows] of Object.entries(EXHIBIT)) {
  assert.equal(rows.length,12);
  for(const r of rows) {
   assert.equal(seen.has(r.id),false);seen.add(r.id);
   const decoded=parseNFTokenID(r.id);
   assert.equal(decoded.Issuer,r.issuer);
   assert.equal(decoded.Taxon,r.taxon);
   assert.equal(COLS[r.issuer+':'+r.taxon]?.key,expect[key]);
   assert.match(r.image,/^ipfs:\/\//);
   assert.match(r.uri,/^ipfs:\/\//);
   assert.match(r.file,new RegExp('^'+key+'-(?:[1-9]|1[0-2])\\.webp$'));
   assert.ok(r.width<=448&&r.height<=448);
   bytes+=statSync(new URL('../assets/pyretheum-gallery/'+r.file,import.meta.url)).size;
  }
 }
 assert.equal(seen.size,36);
 assert.ok(bytes<980000);
});
test('The offline shell precaches the gallery modules tower-interior.js imports',async()=>{
 const {readFileSync}=await import('node:fs');
 const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
 for(const f of ['js/tower-interior.js','js/pyretheum-gallery-catalog.mjs','js/pyretheum-gallery.mjs','js/pyretheum-gallery-room.mjs','js/pyretheum-gallery-preview.mjs','js/pyretheum-gallery-shelf.mjs']) assert.ok(sw.includes(`'${f}'`),f+' missing from sw.js PRECACHE');
});
