// Only IDs returned by the signed-in inventory endpoint become marketplace destinations.
import {editionHref} from './pyretheum-gallery.mjs';
const ALLOWED = Object.freeze({racc:'RACC',fk:'Firekeepers','589':'589 Protocol'});
export function shelfRows(nfts) {
 const seen=new Set(), out=[];
 for(const n of Array.isArray(nfts)?nfts:[]){
  const href=editionHref(n?.id), collection=Object.hasOwn(ALLOWED,n?.key)?ALLOWED[n.key]:null;
  if(!href||!collection||seen.has(n.id))continue;
  seen.add(n.id);
  out.push({id:n.id,href,collection,name:typeof n.name==='string'&&n.name.trim()?n.name.slice(0,128):'Edition …'+n.id.slice(-8)});
 }
 return out;
}
export async function loadShelf(srv,token,signal){
 if(!token)return {state:'signin',items:[]};
 const r=await fetch(srv.replace(/\/$/,'')+'/api/nft/mine',{
  headers:{authorization:'Bearer '+token},cache:'no-store',signal
 });
 if(r.status===401)return {state:'signin',items:[]};
 if(!r.ok)throw new Error('inventory unavailable');
 const d=await r.json();
 if(d.error||!Array.isArray(d.nfts))throw new Error('inventory unavailable');
 return {state:'verified',items:shelfRows(d.nfts)};
}
