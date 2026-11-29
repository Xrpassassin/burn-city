// launchpad-core.mjs: which Launchpad lots are drawn, graduation detection on the 10-min re-read, and the once-per-ticker BONDED banner.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {curHex,lotKey,openLots,newlyGraduated,bannersDue,readSeen,markSeen,parseLaunchpad,SEEN_KEY} from './launchpad-core.mjs';

const KEY='rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn-4B59433300000000000000000000000000000000';
assert.equal(curHex('KYC3'),'4B59433300000000000000000000000000000000');assert.equal(curHex('IMG'),'IMG');
const kyc3={ticker:'KYC3',issuer:'rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn',bond_pct:46.24};
assert.equal(lotKey(kyc3),KEY);

// the Oct 13 snapshot that kept KYC3 as a lot after it bonded
const old={lots:[kyc3],graduated:['CLUB','ARSON','IMG']};
assert.deepEqual(openLots(old,[]).map(l=>l.ticker),['KYC3'],'an open lot is drawn');
assert.deepEqual(openLots(old,[{name:'KYC3',key:KEY}]),[],'a token that is already a city district (ECO discovery) is never a construction lot');
assert.deepEqual(openLots({lots:[kyc3],graduated:['KYC3']},[]),[],'a graduated ticker is never a lot');
assert.deepEqual(openLots({lots:[{ticker:'KYC3'}],graduated:[]},[{name:'KYC',key:'rsEftKAxbr4WcGhARxos3prt6QHv41SE4p-KYC'}]).length,1,'a lot with a similar name is not hidden by another token');
assert.deepEqual(openLots({lots:Array.from({length:12},(_,i)=>({ticker:'T'+i}))},[],4).length,4,'cap');
assert.deepEqual(openLots(undefined,undefined),[],'no data');

// the committed fallback now: no open launches, KYC3 graduated
const now=parseLaunchpad(fs.readFileSync(new URL('../launchpad.js',import.meta.url),'utf8'));
assert.deepEqual(now.lots,[]);assert.ok(now.graduated.includes('KYC3'));assert.deepEqual(openLots(now,[]),[]);
assert.equal(now.keys.KYC3,KEY);

// 10-min re-read: only drawn lots that graduated run the ceremony
assert.deepEqual(newlyGraduated(['KYC3','NEW'],{graduated:['IMG','KYC3']}),['KYC3']);
assert.deepEqual(newlyGraduated([],{graduated:['KYC3']}),[]);

// banner once per ticker, only within 48 h of the server's first sighting
const t=Date.parse('2026-11-29T17:00:00Z'),lp={graduated:['KYC3','IMG'],bonded:{KYC3:'2026-11-29T16:00:00Z',IMG:'2026-11-20T00:00:00Z'}};
assert.deepEqual(bannersDue(lp,[],t),['KYC3'],'fresh graduation announced; an old one is not');
assert.deepEqual(bannersDue(lp,['KYC3'],t),[],'announced once');
assert.deepEqual(bannersDue(lp,[],t+49*3600e3),[],'stale after 48 h');
assert.deepEqual(bannersDue({graduated:[],bonded:{KYC3:'2026-11-29T16:00:00Z'}},[],t),[],'must still be graduated');
const store=(()=>{const m=new Map();return{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v))}})();
assert.deepEqual(readSeen(store),[]);markSeen(store,'KYC3');markSeen(store,'KYC3');assert.deepEqual(readSeen(store),['KYC3']);
store.setItem(SEEN_KEY,'{bad');assert.deepEqual(readSeen(store),[],'corrupt storage tolerated');
assert.deepEqual(bannersDue(lp,readSeen(store),t),['KYC3']);

assert.deepEqual(parseLaunchpad('window.LAUNCHPAD={"lots":[]};').graduated,[],'defaults');
console.log('launchpad-core.test: ok');
