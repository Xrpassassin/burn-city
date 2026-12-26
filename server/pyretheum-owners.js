'use strict';
// Bounded, read-only Clio lookups. Only published gallery editions are eligible.
const ROOMS=new Set(['protocol','firekeepers','racc']);
const ADDRESS=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const TTL=180_000, BACKOFF=30_000;
let catalog;
async function rpc(method,params) {
 const r=await fetch('https://honeycluster.io/',{method:'POST',headers:{'Content-Type':'application/json'},
  signal:AbortSignal.timeout(3600),body:JSON.stringify({method,params:[params]})});
 if(!r.ok)throw Error('ledger unavailable');
 const d=(await r.json()).result;
 if(!d||d.status!=='success')throw Error('ledger unavailable');
 return d;
}
function makeGalleryOwners({request=rpc,now=Date.now,getCatalog=()=>catalog??=import('../client/js/pyretheum-gallery-catalog.mjs').then(m=>m.EXHIBIT)}={}) {
 const states=new Map();
 async function check(room){
  const rows=(await getCatalog())[room];
  const snapshot=await request('ledger',{ledger_index:'validated'});
  const ledger=Number(snapshot.ledger_index??snapshot.ledger?.ledger_index);
  if(snapshot.validated!==true||!Number.isSafeInteger(ledger)||ledger<1)throw Error('unvalidated ledger');
  const owners={}, work=rows.slice(0,12); let next=0;
  await Promise.all(Array.from({length:Math.min(4,work.length)},async()=>{
   for(let idx;(idx=next++)<work.length;){
    const row=work[idx];
    try{
     const n=await request('nft_info',{nft_id:row.id,ledger_index:ledger});
     if(n.validated!==true||n.nft_id!==row.id||n.issuer!==row.issuer||n.nft_taxon!==row.taxon)continue;
     if(n.is_burned===true)owners[row.id]={state:'burned'};
     else if(n.is_burned===false&&ADDRESS.test(n.owner))owners[row.id]={state:'owned',wallet:n.owner};
    }catch{}
   }
  }));
  return {ledger,owners,complete:Object.keys(owners).length===work.length};
 }
 return function get(room){
  if(!ROOMS.has(room))return Promise.resolve(null);
  let entry=states.get(room);
  if(entry?.pending)return entry.pending;
  if(entry&&entry.until>now())return Promise.resolve(entry.value);
  entry={value:null,until:0,pending:null};
  entry.pending=check(room).catch(()=>null).then(value=>{
   entry.value=value;entry.until=now()+(value?.complete?TTL:BACKOFF);entry.pending=null;return value;
  });
  states.set(room,entry);return entry.pending;
 };
}
module.exports={getGalleryOwners:makeGalleryOwners(),makeGalleryOwners};
