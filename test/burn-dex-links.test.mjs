import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BURN_DEX_MARKETS,xrplDexUrl,xrplDexFromKey,planetDexUrl} from '../client/js/burn-dex-links.mjs';

const racc='ratLwDashNhXpNHP8XEhX2bf8CF1tGtUvu';
const chicken='rHiyGzWBVv9D6PgQhw3LZBV8Ef91pV4ux4';
const code='5241434300000000000000000000000000000000';
const bonk='DezXAZ8z7PnrnRJjz3wXBoRgixCa6vG9Z6whR8QFR8';

test('qualified XRPL links preserve issuer, currency and the official origin',()=>{
 const official=new URL(xrplDexUrl(racc,code));
 assert.equal(official.origin,new URL(BURN_DEX_MARKETS).origin);
 assert.equal(official.pathname,'/dex/trade/RACC-XRP');
 const namesake=new URL(xrplDexUrl(chicken,code));
 assert.equal(namesake.pathname,'/dex/trade/'+code+'-XRP');
 assert.equal(namesake.searchParams.get('issuer'),chicken);
 assert.equal(namesake.searchParams.get('currency'),code);
 assert.equal(xrplDexFromKey(chicken+'-USD'),xrplDexUrl(chicken,'USD'));
 assert.equal(new URL(xrplDexUrl(chicken,'USD')).searchParams.get('currency'),'USD');
});
test('incomplete and invalid IDs cannot generate a token link',()=>{
 for(const x of [null,'XRP','foo-'+code,chicken+'-XRP',chicken+'-0000000000000000000000000000000000000000',chicken+'-USD-extra',chicken+'-A&B'])
  assert.equal(xrplDexFromKey(x),null);
});
test('planet links identify chain and exact contract; no cross-network guesswork',()=>{
 const sol=new URL(planetDexUrl('solana','BONK',bonk));
 assert.equal(sol.pathname,'/dex/trade/BONK-SOL');
 assert.equal(sol.searchParams.get('chain'),'solana');
 assert.equal(sol.searchParams.get('issuer'),bonk);
 const sui=new URL(planetDexUrl('sui','CETUS','0xabc::cetus::CETUS'));
 assert.equal(sui.pathname,'/dex/trade/CETUS-SUI');
 assert.equal(sui.searchParams.get('issuer'),'0xabc::cetus::CETUS');
 assert.equal(planetDexUrl('sui','BONK',bonk),null);
 assert.equal(planetDexUrl('solana','a/b',bonk),null);
 assert.equal(planetDexUrl('solana','BONK',null),null);
});
