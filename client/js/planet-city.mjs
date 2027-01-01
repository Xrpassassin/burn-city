// Reuse the city engine's physical landmark slots, not its XRPL data. These
// slot IDs are internal anchors for streets and set pieces, never asset IDs.
// Which cities exist is the `city` field on DESTINATIONS, via chain-city.mjs.
import { chainCity, cityProfile } from './chain-city.mjs';
const SLOTS=['BURN','XRPyro','IMM','IMG','RLUSD','666','VEGAS','RACC'];
const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0?n:null;
const readable=(val,n)=>typeof val==='string'?val.trim().slice(0,n):'';
// Eight shared district anchors; up to six ranked projects per outer sector.
export function rankedPlanetPlots(count) {
 const limit=Math.max(0,Math.min(42,Number.isInteger(count)?count:0));
 return Array.from({length:limit},(_,i)=>{
  const sector=i%SLOTS.length, lane=Math.floor(i/SLOTS.length);
  const offset=[0,0,-.265,-.265,.265,.265][lane];
  const ang=sector/SLOTS.length*2*Math.PI-Math.PI/2+offset;
  const radius=lane%2===0?300:385;
  return {parent:SLOTS[sector],ang,x:Math.cos(ang)*radius,z:Math.sin(ang)*radius};
 });
}
export function cityGraph(snapshot,id) {
 if(!chainCity(id)||snapshot?.chain!==id||!snapshot.native?.id||!Array.isArray(snapshot.projects)||!Array.isArray(snapshot.pools))return null;
 const nodes=[], byId=new Map(), pools=[];
 const add=(a,slot,native=false)=>{
  const id=readable(a?.id,180), symbol=readable(a?.symbol,15), display=readable(a?.name,90)||symbol;
  if(!id||!symbol||byId.has(id)||(!native&&!positive(a.marketCapUsd)))return false;
  const n={name:slot,assetId:id,symbol,display,marketAddress:native?null:readable(a.marketAddress,220),mcap:positive(a.marketCapUsd),tvl:positive(a.liquidityUsd),priceUsd:positive(a.priceUsd),circ:positive(a.circulatingSupply)};
  nodes.push(n);byId.set(id,n);return true;
 };
 if(!add(snapshot.native,'XRP',true))return null;
 for(const a of snapshot.projects.slice(0,50)){
  const i=nodes.length-1;add(a,SLOTS[i]||'planet-'+i);
 }
 // Keep all district anchors when provider coverage is sparse. Empty slots
 // are marked scenery, never displayed as tokens or linked by synthetic pools.
 for(const slot of SLOTS.slice(nodes.length-1))nodes.push({name:slot,display:'Civic district',symbol:'',scenery:true,tvl:null,mcap:null});
 const used=new Set();
 for(const p of snapshot.pools.slice(0,100)){
  const a=byId.get(p?.a), b=byId.get(p?.b), depth=positive(p?.liquidityUsd);
  const id=readable(p?.id,220);
  if(!a||!b||a===b||!depth||!id||used.has(id))continue;used.add(id);
  // The legacy renderer's tvl_xrp slot is a drawing input; the new profile
  // shows data explicitly as USD and never routes the slot to an XRPL API.
  pools.push({a:a.name,b:b.name,amm:id,tvl_xrp:depth,volumeUsd:positive(p.volume24hUsd),locked_pct:0,top_lp:[]});
 }
 const raw=Number(snapshot.asOf), stamp=raw>=0&&raw<=8.64e15?raw:0;
 return {nodes,pools,ts:new Date(stamp).toISOString(),ranked:snapshot.rankBasis==='catalog',partial:!!snapshot.partial,stale:!!snapshot.stale};
}

function offlineGraph(id, profile) {
 const snap = { chain: id, asOf: 0, native: { id, symbol: profile.currency?.code || id.slice(0, 6).toUpperCase(), name: profile.label }, projects: [], pools: [], partial: true };
 return cityGraph(snap, id);
}

// A chain city is its own world. ?city=solana is enough. The old ?planetary=1
// flag and the fullCityPreview allowlist are ignored.
export async function loadPlanetCity(query,fetcher=fetch){
 const q=new URLSearchParams(query);
 const id=q.get('city'), profile=cityProfile(id);
 if(!profile)return null;
 try{
  const data=await fetcher(profile.dataSource,{signal:AbortSignal.timeout(30000),cache:'no-store'});
  if(data.ok){
   const graph=cityGraph(await data.json(),id);
   if(graph)return {profile,graph};
  }
 }catch{/* market snapshot is optional; the city still loads */ }
 const graph=offlineGraph(id, profile);
 return graph?{profile,graph,offline:true}:{unavailable:true,profile};
}
export function planetUrl(href,id,via){
 if(id!=='xrpl'&&!chainCity(id))return null;
 const url=new URL(href);
 if(!['http:','https:'].includes(url.protocol))return null;
 const keep=['q','noenv','synccompile','noaegis','noguide','live','hubtest','spacetest','skybox','spacegame','gof','spacemmo'];
 for(const k of [...url.searchParams.keys()])if(!keep.includes(k))url.searchParams.delete(k);
 url.hash='';
 url.searchParams.delete('planetary');
 if(id==='xrpl')url.searchParams.delete('city');
 else url.searchParams.set('city',id);
 if(via==='starline'||via==='orbit')url.searchParams.set('arrival',via);
 return url;
}
