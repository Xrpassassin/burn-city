import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launchEdition } from '../client/launches/launches-core.mjs';

const now = Date.parse('2026-01-02T00:00:00Z');
const edition = chains => ({v:1,published:{at:'2026-01-01T00:00:00Z',name:'Sample project',symbol:'SAMP',chains}});
const EVM = '0x' + 'ab'.repeat(20);

test('the current public edition contains no prelaunch details', () => {
 const data=JSON.parse(readFileSync(new URL('../client/launches/edition.json',import.meta.url),'utf8'));
 if (!data.published) assert.deepEqual(data,{v:1,published:null});
 const staged=launchEdition({v:1,published:null},now);
 assert.equal(staged.identity,null);
 assert.deepEqual(staged.cities.map(c=>c.id).sort(),['avalanche','base','bnb','ethereum','solana','sui','xrpl']);
 assert.ok(staged.cities.every(c=>c.asset===null));
});
test('an unpublished, malformed or future edition does not show the identity', () => {
 assert.equal(launchEdition(edition({base:{id:EVM}}),Date.parse('2025-12-31T23:59:59Z')).identity,null);
 assert.equal(launchEdition(edition({bnb:{id:'wrong'},unknown:{id:EVM}}),now).identity,null);
 assert.equal(launchEdition(edition({xrpl:{id:'r'+'a'.repeat(25)}}),now).identity,null);
});
test('a published record stays on its exact chain, without ticker fallback', () => {
 const view=launchEdition(edition({base:{id:EVM},solana:{id:EVM},ethereum:{id:'0x'+'0'.repeat(40)}}),now);
 assert.equal(view.identity.symbol,'SAMP');
 assert.deepEqual(view.cities.filter(c=>c.asset).map(c=>[c.id,c.asset]),[['base',EVM]]);
});
test('XRPL requires both issuer and currency and Sui requires a full type', () => {
 const issuer='r'+'a'.repeat(25), type='0x'+'a'.repeat(64)+'::sample::SAMPLE';
 const view=launchEdition(edition({xrpl:{id:issuer,currency:'TST'},sui:{id:type}}),now);
 assert.equal(view.cities.find(c=>c.id==='xrpl').asset,issuer+' / TST');
 assert.equal(view.cities.find(c=>c.id==='sui').asset,type);
});
