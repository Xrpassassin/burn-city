// Reuse the city engine's physical landmark slots, not its XRPL data. These
// slot IDs are internal anchors for streets and set pieces, never asset IDs.
import { civilization } from './universe-catalog.mjs';
const SLOTS=['BURN','XRPyro','IMM','IMG','RLUSD','666','VEGAS','RACC'];
const WORLDS=new Set(['solana','sui','ethereum','base']);
const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0?n:null;
const readable=(val,n)=>typeof val==='string'?val.trim().slice(0,n):'';
export function cityGraph(snapshot,id) {
 if(!WORLDS.has(id)||snapshot?.chain!==id||!snapshot.native?.id||!Array.isArray(snapshot.projects)||!Array.isArray(snapshot.pools))return null;
 const nodes=[], byId=new Map(), pools=[];
 const add=(a,slot,native=false)=>{
  const id=readable(a?.id,180), symbol=readable(a?.symbol,15), display=readable(a?.name,90)||symbol;
  if(!id||!symbol||byId.has(id)||(!native&&!positive(a.marketCapUsd)))return false;
  const n={name:slot,assetId:id,symbol,display,mcap:positive(a.marketCapUsd),tvl:positive(a.liquidityUsd),priceUsd:positive(a.priceUsd),circ:positive(a.circulatingSupply)};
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
 return {nodes,pools,ts:new Date(stamp).toISOString(),partial:!!snapshot.partial,stale:!!snapshot.stale};
}

export async function loadPlanetCity(query,fetcher=fetch){
 const q=new URLSearchParams(query);
 if(q.get('planetary')!=='1'||!WORLDS.has(q.get('city')))return null;
 const id=q.get('city'), profile=civilization(id);
 try{
  const r=await fetcher('/api/universe/routes',{signal:AbortSignal.timeout(9000),cache:'no-store'});
  if(!r.ok||!(await r.json())?.fullCityPreview?.includes(id))return null;
  const data=await fetcher('/api/universe/market?city='+id,{signal:AbortSignal.timeout(30000),cache:'no-store'});
  if(!data.ok)return {unavailable:true,profile};
  const graph=cityGraph(await data.json(),id);
  return graph?{profile,graph}: {unavailable:true,profile};
 }catch{return {unavailable:true,profile};}
}
export function planetUrl(href,id,via){
 if(id!=='xrpl'&&!WORLDS.has(id))return null;
 const url=new URL(href);
 if(!['http:','https:'].includes(url.protocol))return null;
 const keep=['q','noenv','synccompile','noaegis','noguide','live','hubtest','spacetest','skybox','spacegame','gof','spacemmo'];
 for(const k of [...url.searchParams.keys()])if(!keep.includes(k))url.searchParams.delete(k);
 url.hash='';url.searchParams.set('planetary','1');url.searchParams.set('city',id);
 if(via==='starline'||via==='orbit')url.searchParams.set('arrival',via);
 return url;
}
