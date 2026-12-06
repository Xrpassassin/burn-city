export const ALL='All markets';
const colors={wallet:0x88b8f1,service:0x66d1bb,issuer:0xffb873};
const categories={'Proceeds traced':'proceeds','Activation':'activation','Token transfer':'token','Later payment':'payment','XRP transfer':'payment','LP deposit':'liquidity','LP withdrawal':'liquidity'};
export function receiptUrl(value){
  return typeof value==='string'&&/^https:\/\/xrpscan\.com\/tx\/[a-fA-F0-9]{64}$/.test(value)?value:'';
}
const magnitude=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
const amountString=v=>typeof v==='string'&&/^(?:\d+)(?:\.\d+)?(?:e[+-]?\d{1,3})?$/i.test(v)?v:'';
export function districtGraph(report, focus=ALL){
  const entries=Object.entries(report?.markets||{}).slice(0,12), selected=entries.filter(([k])=>focus===ALL||k===focus);
  const nodes=new Map(), traffic=[];
  const wallet=(key,label,weight=0,role='wallet')=>{
    if(typeof key!=='string'||!key)return null;
    const old=nodes.get(key);
    if(old){old.weight=Math.max(old.weight,weight);if(role!=='wallet'){old.role=role;old.color=colors[role];}return key;}
    nodes.set(key,{key,label:String(label||key).slice(0,100),role,weight,color:colors[role],assets:{}});
    return key;
  };
  const byMarket=new Map(), receipts=new Set();
  for(const e of report?.edges||[]){
    if(!byMarket.has(e.market))byMarket.set(e.market,[]);
    byMarket.get(e.market).push(e);
  }
  for(const [market,data] of selected){
    const leaders=(data?.leaders||[]).slice(0,focus===ALL?4:26);
    for(const r of leaders){
      const w=wallet(r.key,r.label,magnitude(r.net??r.turnover_xrp),r.role==='Issuer'?'issuer':'wallet');
      if(w)nodes.get(w).assets[market]={balance:amountString(r.balance),turnover:amountString(r.turnover_xrp),lpEvents:magnitude(r.lp_events),net:r.net};
    }
    for(const e of (byMarket.get(market)||[]).slice(0,focus===ALL?7:42)){
      const from=wallet(e.source,e.source_name), to=wallet(e.destination,e.destination_name,magnitude(e.xrp),e.kind==='Activation'?undefined:/uphold|coinbase|fee/i.test(e.destination_name||'')?'service':undefined);
      if(!from||!to||from===to)continue;
      const receipt=receiptUrl(e.receipt);
      if(focus===ALL&&receipt&&receipts.has(receipt))continue;
      if(receipt)receipts.add(receipt);
      const raw=amountString(e.amount), unit=raw?(/^[A-Za-z0-9]{2,12}$/.test(e.unit||'')?e.unit:market):'XRP', value=magnitude(raw||e.xrp);
      traffic.push({id:'route:'+traffic.length,from,to,market,label:e.kind||'Connection',
        kind:categories[e.kind]||'payment',weight:value,raw,unit,bound:magnitude(e.minimum_from_sale_xrp),
        detail:String(e.detail||'').slice(0,500),receipt});
    }
  }
  const blocks=[...nodes.values()];
  // Assign street blocks from token district/order. Shared addresses still get just one building.
  const columns=Math.max(4,Math.ceil(Math.sqrt(blocks.length)));
  blocks.forEach((n,i)=>{
    const col=i%columns,row=Math.floor(i/columns), rows=Math.ceil(blocks.length/columns);
    n.x=(col-Math.floor(columns/2))*16+8;
    n.z=(row-Math.floor(rows/2))*16+8;
  });
  return {nodes:blocks,edges:traffic};
}
