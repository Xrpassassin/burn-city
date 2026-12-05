export const ALL='All markets';
const color=[0xffa45e,0xff6b76,0x70b8ff,0xc994ff];
const categories={'Proceeds traced':'proceeds','Activation':'activation','Token transfer':'token','Later payment':'payment'};
export function receiptUrl(value){
  return typeof value==='string'&&/^https:\/\/xrpscan\.com\/tx\/[a-fA-F0-9]{64}$/.test(value)?value:'';
}
const amount=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
export function districtGraph(report, focus=ALL){
  const entries=Object.entries(report?.markets||{}).slice(0,12);
  const selected=entries.filter(([k])=>focus===ALL||k===focus);
  const nodes=new Map(), traffic=[];
  const wallet=(key,label,value=0,role='wallet')=>{
    if(typeof key!=='string'||!key)return null;
    const old=nodes.get(key);
    if(old){old.weight=Math.max(old.weight,value);if(role==='service')old.role=role;return key;}
    nodes.set(key,{key,label:String(label||key).slice(0,100),role,weight:value,color:role==='service'?0x6ec5b9:0xa5b7e1});
    return key;
  };
  for(const [market,data] of selected){
    const key='market:'+market,tint=color[entries.findIndex(e=>e[0]===market)%color.length];
    const leaders=(data?.leaders||[]).slice(0,focus===ALL?4:12);
    nodes.set(key,{key,label:market,role:'market',color:tint,weight:0});
    for(const r of leaders){
      const w=wallet(r.key,r.label,amount(r.net));
      if(!w)continue;
      traffic.push({from:key,to:w,label:'Net XRP from swaps',kind:'swap',market,weight:amount(r.net),receipt:receiptUrl(r.link),detail:'Total XRP from scoped sales minus buys. The receipt opens the largest sale, not the whole total.'});
    }
  }
  const edges=(report?.edges||[]).filter(e=>focus===ALL||e.market===focus).slice(0,32);
  for(const e of edges){
    const from=wallet(e.source,e.source_name);
    const to=wallet(e.destination,e.destination_name,amount(e.xrp),e.kind==='Activation'?undefined:/uphold|coinbase|fee/i.test(e.destination_name||'')?'service':undefined);
    if(!from||!to||from===to)continue;
    traffic.push({from,to,market:e.market,label:e.kind||'Connection',kind:categories[e.kind]||'payment',weight:amount(e.xrp),
      bound:amount(e.minimum_from_sale_xrp),detail:String(e.detail||'').slice(0,500),receipt:receiptUrl(e.receipt)});
  }
  const tokens=[...nodes.values()].filter(n=>n.role==='market'),others=[...nodes.values()].filter(n=>n.role!=='market');
  tokens.forEach((n,i)=>{
    const a=-Math.PI/2+i*Math.PI*2/Math.max(1,tokens.length);
    n.x=tokens.length===1?0:Math.cos(a)*12;n.z=tokens.length===1?0:Math.sin(a)*12;
  });
  others.forEach((n,i)=>{
    const a=-Math.PI/2+i*Math.PI*2/Math.max(1,others.length);
    const rad=Math.max(21,Math.min(40,others.length*1.38));
    n.x=Math.cos(a)*rad;n.z=Math.sin(a)*rad;
  });
  return {nodes:[...nodes.values()],edges:traffic};
}
