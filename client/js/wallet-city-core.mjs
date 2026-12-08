export const ALL='All markets';
export const MAX_MARKETS=20; // Matches server/wallet-city-roster.js
// Count distinct proven XRP payments only, not grouped/proceeds estimates.
export function exchangeFlows(routes,key) {
  const seen=new Set(),inbound=[],outbound=[];
  for(const r of routes){
    if((r.from!==key&&r.to!==key)||r.unit!=='XRP'||!['xrp','activation','proceeds'].includes(r.kind)||!r.receipt||seen.has(r.receipt))continue;
    seen.add(r.receipt);(r.to===key?inbound:outbound).push(r);
  }
  return {inbound,outbound};
}
// Independent from the number of arrows the scene can draw. No inferred
// proceeds, wallet-owner joins or linking deposits to outbound exchange payments.
export function exchangeReceipts(edges,exchanges){
  const address=v=>typeof v==='string'&&/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(v);
  const groups=new Map(),byHash=new Map(),conflicts=new Set();
  for(const e of edges||[]){
    if(!['Activation','XRP transfer','Later payment'].includes(e?.kind)||e.unit!=='XRP'||
      !address(e.source)||!address(e.destination)||e.source===e.destination||
      (!Object.hasOwn(exchanges,e.source)&&!Object.hasOwn(exchanges,e.destination)))continue;
    const url=receiptUrl(e.receipt),match=typeof e.amount==='string'&&/^(\d{1,18})(?:\.(\d{1,6}))?$/.exec(e.amount);
    if(!url||!match)continue;
    const value=BigInt(match[1])*1000000n+BigInt((match[2]||'').padEnd(6,'0'));
    if(value<=0n||value>100000000000000000n)continue;
    const hash=url.slice(-64).toUpperCase(),old=byHash.get(hash);
    const rawTag=typeof e.detail==='string'?e.detail.match(/\bdestination tag (\d{1,10})\b/i)?.[1]:undefined;
    const tag=rawTag!==undefined&&Number(rawTag)<=0xffffffff?Number(rawTag):null;
    if(old){
      if(old.from!==e.source||old.to!==e.destination||old.value!==value||
        old.tag!==null&&tag!==null&&old.tag!==tag){conflicts.add(hash);continue;}
      if(tag!==null)old.tag=tag;
      if(!old.time)old.time=routeTime(e);
      if(typeof e.market==='string')old.markets.add(e.market);
      continue;
    }
    byHash.set(hash,{hash,url,from:e.source,to:e.destination,value,tag,time:routeTime(e),markets:new Set(typeof e.market==='string'?[e.market]:[])});
  }
  const sort=(a,b)=>b.time.localeCompare(a.time)||a.hash.localeCompare(b.hash);
  const text=n=>{
    const frac=String(n%1000000n).padStart(6,'0').replace(/0+$/,'');
    return String(n/1000000n)+(frac?'.'+frac:'');
  };
  for(const [key,label] of Object.entries(exchanges)){
    if(!address(key)||typeof label!=='string')continue;
    const inbound=[],outbound=[];let into=0n,out=0n;
    for(const r of byHash.values()){
      if(conflicts.has(r.hash))continue;
      if(r.to===key){inbound.push(r);into+=r.value;}
      if(r.from===key){outbound.push(r);out+=r.value;}
    }
    groups.set(key,{key,label,inbound:inbound.sort(sort),outbound:outbound.sort(sort),into:text(into),out:text(out)});
  }
  return {groups,conflicts:conflicts.size,amount:text};
}
const colors={wallet:0x88b8f1,service:0x66d1bb,issuer:0xffb873};
const categories={'Proceeds traced':'proceeds','Activation':'activation','Token transfer':'token','Later payment':'payment','XRP transfer':'payment','LP deposit':'liquidity','LP withdrawal':'liquidity'};
export function receiptUrl(value){
  return typeof value==='string'&&/^https:\/\/xrpscan\.com\/tx\/[a-fA-F0-9]{64}$/.test(value)?value:'';
}
const magnitude=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
const amountString=v=>typeof v==='string'&&/^(?:\d+)(?:\.\d+)?(?:e[+-]?\d{1,3})?$/i.test(v)?v:'';
export function districtGraph(report, focus=ALL){
  const entries=Object.entries(report?.markets||{}).slice(0,MAX_MARKETS), selected=entries.filter(([k])=>focus===ALL||k===focus);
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

// ---------------------------------------------------------------------------
// Wallet City on BURN City's own map (pure: no three.js, no DOM; node-tested).
// Districts anchor at the exact world position of the BURN City tower for the
// same issuer+currency. A market without such a tower is never matched by its
// symbol alone; it gets an off-map plaza that says it has no landmark.
// ---------------------------------------------------------------------------
export const ROUTE_KINDS=Object.freeze({
  xrp:{name:'XRP transfer',color:0x8fb4ff},
  saleXrp:{name:'XRP received from AMM sale',color:0xffd183},
  buyXrp:{name:'XRP paid to AMM',color:0x8af5bf},
  tradeQuote:{name:'AMM quote token',color:0xf6d48e},
  token:{name:'Token transfer',color:0xc68bff},
  activation:{name:'Activation (first funding)',color:0xffc65a},
  proceeds:{name:'Proceeds traced (historical dataset)',color:0x58efb4},
  liquidity:{name:'LP deposit / withdrawal',color:0x69def5},
  lpHolding:{name:'Current LP position',color:0x3ce8f3},
  buy:{name:'Buy · token from pool',color:0x4aefa4},
  sell:{name:'Sell · token to pool',color:0xff6d87},
});
const KIND_OF={'AMM creation':'liquidity','XRP sale receipt':'saleXrp','XRP buy cost':'buyXrp','Activation':'activation','Token transfer':'token','XRP transfer':'xrp','Later payment':'xrp','Proceeds traced':'proceeds','LP deposit':'liquidity','LP withdrawal':'liquidity','LP holding':'lpHolding','Trade quote':'tradeQuote','AMM buy':'buy','AMM sell':'sell'};
export function routeKind(e){return KIND_OF[e?.kind]||'xrp';}
// What a route may claim. Only the historical dataset's own "Proceeds traced" rows say "sale".
export function routeNote(kind){
  return kind==='activation'?'First-funding link only. It does not prove both wallets have the same owner.':
    kind==='saleXrp'?'Clean AMM sale. The arrow shows the gross XRP from the pool to the seller; the network fee is separate.':
    kind==='buyXrp'?'Clean AMM buy. The arrow shows gross XRP paid into the pool before the network fee.':
    kind==='tradeQuote'?'Quote-token leg of a clean two-sided AMM swap.':
    kind==='xrp'?'Direct XRP transfer. Not verified as sale proceeds, profit or a cash-out.':
    kind==='token'?'Direct token transfer. Not a trade, sale or profit.':
    kind==='buy'||kind==='sell'?'Executed AMM swap. The arrow follows the district token, not the asset it traded for.':
    kind==='lpHolding'?'Current LP token balance at the snapshot. This connector is not a payment or proof that the holder originally deposited.':
    kind==='liquidity'?'Liquidity added to or removed from a pool.':
    'Historical community dataset: a lower bound traced to a sale, as that dataset recorded it.';
}
const ISO=/\b(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\b/;
export function routeTime(e){
  for(const v of [e?.time,e?.date_iso,e?.validated_at]){if(typeof v==='string'&&ISO.test(v))return v.match(ISO)[1];}
  const m=typeof e?.detail==='string'&&e.detail.match(ISO);return m?m[1]:'';
}
// Per-token freshness: refreshed this hour, carried forward from an older refresh, or historical.
export function marketFreshness(report,market){
  const m=report?.markets?.[market]||{},live=report?.refresh_source==='validated_hourly';
  const ledger=Number.isSafeInteger(m.last_ledger)?m.last_ledger:null;
  if(m.movement_only===true&&ledger&&live&&ledger===report.ledger_index)return {state:'refreshed',ledger,asOf:typeof report.as_of==='string'?report.as_of:'',label:'Refreshed · ledger '+ledger};
  if(m.movement_only===true&&ledger&&live)return {state:'retained',ledger,asOf:'',label:'Kept from an earlier refresh · ledger '+ledger};
  if(m.movement_only===true&&ledger)return {state:'snapshot',ledger,asOf:'',label:'Seed snapshot · ledger '+ledger};
  return {state:'historical',ledger:null,asOf:'',label:'Historical snapshot (not refreshed)'};
}
const hashStr=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;};
// anchors: [{key:'issuer-currency', name, x, z, w, r, h}] read from the live E.nodes (never copied).
export function anchorFor(report,market,anchors){
  const m=report?.markets?.[market]||{};
  if(typeof m.issuer==='string'&&typeof m.currency==='string'){
    const a=anchors.find(n=>n.key===m.issuer+'-'+m.currency);
    if(a)return a;
  }
  // No pinned identifiers: accept only a tower whose issuer is this market's listed Issuer wallet
  // AND whose name is the market name. A symbol alone never picks a location.
  const iss=(m.leaders||[]).filter(l=>l?.role==='Issuer'&&typeof l.key==='string').map(l=>l.key);
  if(iss.length===1){
    const hits=anchors.filter(n=>typeof n.key==='string'&&n.key.startsWith(iss[0]+'-')&&n.name===market);
    if(hits.length===1)return hits[0];
  }
  return null;
}
// Off-map plazas for markets without a tower: the free land west/south-west of the city.
export function plazaSpots(n){
  const out=[];for(let i=0;i<n;i++){const a=2.78+(i%4)*.16,r=548+Math.floor(i/4)*44;out.push({x:Math.cos(a)*r,z:Math.sin(a)*r});}
  return out;
}
/**
 * Build the Wallet City graph on BURN City's coordinates.
 * isFree(x,z,r) -> boolean: the spot is off roads, landmarks and existing buildings.
 * Returns {districts, wallets(Map key->wallet), sites[], routes[]}. A site is one wallet building in
 * one district; a wallet in several districts has one site per district (sites share the key).
 */
export function verifiedBurnFor(market,key,ledger,inspected=null){
  const recent=market?.graveyard&&market.graveyard.ledger===ledger?market.graveyard.wallets?.find(row=>row.wallet===key):null;
  return market?.burn_scope?.burners?.find(row=>row.wallet===key)||recent?.verified_burn||
    (inspected?.wallet===key?inspected.verified_burn:null)||null;
}
export function burnAppearance(burn,scope,ledger){
  const amount=magnitude(burn?.amount);
  if(!amount)return {tier:0,height:0};
  const xrp=scope?.quote&&scope.quote.ledger===ledger?amount*magnitude(scope.quote.xrp_per_token):0;
  return {tier:xrp>=100?3:xrp>=10?2:1,height:8+24*(1-1/(1+Math.log1p(xrp)/6))};
}
export function exitAppearance(row,quote,ledger,asOf,now=Date.now()){
  if(!row)return {xrp:null,height:0};
  const age=now-Date.parse(asOf||'');
  const fresh=Number.isFinite(age)&&age>=-120000&&age<=86400000;
  const raw=row.ghost_xrp!=null?magnitude(row.ghost_xrp):
    quote?.ledger===ledger?magnitude(row.token)*magnitude(quote.xrp_per_token):0;
  const xrp=fresh&&Number.isFinite(raw)&&raw>0?raw:null;
  return {xrp,height:xrp===null?0:4+23*(1-1/(1+Math.log1p(xrp)/5))};
}
export function cityGraph(report,{anchors=[],isFree=()=>true,focus=ALL,exchangeHub=null}={}){
  const entries=Object.entries(report?.markets||{}).slice(0,MAX_MARKETS);
  const districts=[],byMarket=new Map();let plaza=0;
  const spots=plazaSpots(entries.length);
  for(const [market] of entries){
    const a=anchorFor(report,market,anchors);
    const d=a?{market,anchored:true,tower:a.name,x:a.x,z:a.z,inner:Math.max(6,a.w*2.05+3.5),outer:Math.max(24,a.r*1.15),top:a.h||0}
      :{market,anchored:false,tower:null,...spots[plaza++],inner:5,outer:40,top:0};
    d.fresh=marketFreshness(report,market);districts.push(d);byMarket.set(market,d);
  }
  const shown=new Set(entries.map(([k])=>k).filter(k=>focus===ALL||k===focus));
  const wallets=new Map(),sites=new Map(),routes=[];
  const wallet=(key,label,role)=>{
    if(typeof key!=='string'||!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(key))return null;
    let w=wallets.get(key);
    if(!w){w={key,label:String(label||key).slice(0,100),role:'wallet',markets:new Set(),assets:{},weight:0};wallets.set(key,w);}
    else if(label&&w.label===w.key)w.label=String(label).slice(0,100);
    if(Object.hasOwn(report?.exchanges||{},key)){w.role='service';w.label=String(report.exchanges[key]).slice(0,40);}
    else if(role==='issuer'||role==='pool'&&w.role==='wallet')w.role=role;
    return w;
  };
  const leadersFor=market=>{
    const m=report.markets[market],rows=(m?.leaders||[]).slice(0,focus===market&&m?.ecosystem_ranks===true?101:focus===market&&m?.ranked_district===true?63:26);
    const pool=m?.swap_scope?.pool||m?.pair_scope?.pool||m?.pool;
    if(typeof pool==='string'&&/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(pool)&&
       !rows.some(r=>r.key===pool&&r.role==='Pool')){
      const quote=m?.swap_scope?'XRP':m?.quote_name||m?.pair_scope?.quote_name;
      rows.unshift({key:pool,label:quote?market+'/'+quote+' AMM':market+' AMM',role:'Pool'});
    }
    for(const r of [...(m?.inspected_exit?[m.inspected_exit]:[]),...(m?.graveyard?.wallets||[]).slice(0,8),...(m?.burn_scope?.burners||[]).slice(0,14)]){
      if(!rows.some(l=>l.key===r.wallet))rows.push({key:r.wallet});
    }
    return rows;
  };
  const edgesBy=new Map();
  for(const e of report?.edges||[]){if(!edgesBy.has(e?.market))edgesBy.set(e?.market,[]);edgesBy.get(e?.market).push(e);}
  // Membership first (all markets), so a shared wallet is marked shared even under a token filter.
  for(const [market,data] of entries){
    for(const r of leadersFor(market)){
      const w=wallet(r?.key,r?.label,r?.role==='Issuer'?'issuer':r?.role==='Pool'?'pool':undefined);if(!w)continue;
      w.markets.add(market);w.weight=Math.max(w.weight,Math.abs(Number(r.net??r.turnover_xrp??0))||0);
      w.assets[market]={balance:amountString(r.balance),...(Number.isSafeInteger(r.pinLedger)&&{pinLedger:r.pinLedger}),turnover:amountString(r.turnover_xrp),lpEvents:Number.isInteger(r.lp_events)?r.lp_events:0,net:Number.isFinite(Number(r.net))?Number(r.net):null,
        holdingRank:(report.markets[market]?.ranked_district===true||report.markets[market]?.ecosystem_ranks===true)&&Number.isInteger(r.holdingRank)&&r.holdingRank>=1&&r.holdingRank<=50?r.holdingRank:null,
        traderRank:report.markets[market]?.ecosystem_ranks===true&&Number.isInteger(r.traderRank)&&r.traderRank>=1&&r.traderRank<=50?r.traderRank:null};
    }
    for(const e of (edgesBy.get(market)||[]).slice(0,60)){
      const s=wallet(e?.source,e?.source_name),t=wallet(e?.destination,e?.destination_name);
      if(s)s.markets.add(market);if(t)t.markets.add(market);
    }
  }
  const placed=[];
  const hub={x:Number.isFinite(exchangeHub?.x)?exchangeHub.x:0,z:Number.isFinite(exchangeHub?.z)?exchangeHub.z:0,
    w:Number.isFinite(exchangeHub?.w)?Math.max(0,exchangeHub.w):6};
  const portalKeys=Object.keys(report?.exchanges||{}).filter(k=>/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(k)).sort();
  const portalSlots=new Map(portalKeys.map((k,i)=>[k,i]));
  const siteFor=(w,market)=>{
    const exchange=w.role==='service';
    const id=w.key+'@'+(exchange?'exchange':w.role==='pool'?'pool':market);if(sites.has(id))return sites.get(id);
    if(exchange){
      const i=portalSlots.get(w.key),count=portalKeys.length;
      const angle=-Math.PI/4+i*Math.PI*2/Math.max(count,5);
      const radius=Math.max(39,hub.w*2.05+15,10*count/(2*Math.PI)),size=4;
      let spot=null;
      for(let ring=0;ring<4&&!spot;ring++)for(let step=0;step<17&&!spot;step++){
        const rot=angle+(step===0?0:(step%2?1:-1)*Math.ceil(step/2)*.065),r=radius+ring*8;
        const x=hub.x+Math.cos(rot)*r,z=hub.z+Math.sin(rot)*r;
        if(isFree(x,z,size+1.2)&&placed.every(p=>Math.hypot(p.x-x,p.z-z)>p.size+size+2))spot={x,z};
      }
      // If no clear location exists, keep the receipt in the directory, not in the road.
      if(!spot)return null;
      const s={id,key:w.key,market:'Exchanges',...spot,size,h:17+(i%2)*3,yaw:Math.atan2(hub.x-spot.x,hub.z-spot.z),role:w.role};
      placed.push(s);sites.set(id,s);return s;
    }
    const d=byMarket.get(market);if(!d)return null;
    const size=w.role==='pool'?5.4:w.role==='issuer'?3.4:1.9+Math.min(1.3,Math.log1p(w.weight)*.12);
    const asset=w.assets[market],rank=asset?.holdingRank??asset?.traderRank;
    const rankRole=report.markets[market]?.ecosystem_ranks===true&&w.role==='wallet'?(asset?.holdingRank?(asset.traderRank?'both':'holder'):asset?.traderRank?'trader':null):null;
    const standardHeight=w.role==='issuer'?16:w.role==='pool'?4:rank?5+(51-rank)*.30:5+Math.min(14,Math.log1p(w.weight)*1.4)+(hashStr(w.key)%5)*.8;
    const a0=(hashStr(w.key+market)%360)*Math.PI/180;let spot=null;
    const free=(x,z)=>isFree(x,z,size)&&placed.every(p=>Math.hypot(p.x-x,p.z-z)>p.size+size+1.6);
    for(let r=d.inner+size+(w.role==='pool'?9:0);r<=d.outer*(w.role==='pool'?1.9:1.6)&&!spot;r+=2.4){
      const steps=Math.max(10,Math.round(r*2*Math.PI/4));
      for(let i=0;i<steps;i++){const a=a0+i/steps*Math.PI*2,x=d.x+Math.cos(a)*r,z=d.z+Math.sin(a)*r;if(free(x,z)){spot={x,z};break;}}
    }
    // Never on a road or a landmark: an unplaceable wallet is listed, not drawn.
    if(!spot)return null;
    const marketData=report.markets[market],grave=marketData?.graveyard;
    const historic=marketData?.inspected_exit?.wallet===w.key?marketData.inspected_exit:null;
    const burn=verifiedBurnFor(marketData,w.key,report.ledger_index,historic);
    const burnVisual=burnAppearance(burn,marketData?.burn_scope||{quote:grave?.quote},report.ledger_index);
    const exit=w.role==='wallet'&&(historic||(grave&&grave.ledger===report.ledger_index?grave.wallets?.find(row=>row.wallet===w.key):null));
    const estimate=historic?exitAppearance(exit,null,historic.checkedLedger,historic.asOf):
      exitAppearance(exit,grave?.quote,grave?.ledger,grave?.as_of);
    const soldOut=!!exit,burnHeight=burnVisual.tier?burnVisual.height:0;
    const h=soldOut?(burnHeight||.4):burnHeight||standardHeight;
    const s={id,key:w.key,market,x:spot.x,z:spot.z,size,h:w.role==='pool'?16:h,burnTier:burnVisual.tier,soldOut,sinkhole:soldOut&&!burnVisual.tier,ghostHeight:estimate.height,shared:w.markets.size>1,role:w.role,...(rankRole&&{rankRole})};
    placed.push(s);sites.set(id,s);return s;
  };
  for(const key of portalKeys){const w=wallet(key,report.exchanges[key]);if(w)siteFor(w,'Exchanges');}
  for(const [market] of entries)if(shown.has(market)){
    for(const r of leadersFor(market)){const w=wallets.get(r?.key);if(w?.role==='pool')siteFor(w,market);}
  }
  const groups=new Map();
  for(const [market] of entries){
    if(!shown.has(market))continue;
    for(const r of leadersFor(market)){const w=wallets.get(r?.key);if(w)siteFor(w,market);}
    for(const e of (edgesBy.get(market)||[]).slice(0,60)){
      const a=wallets.get(e?.source),b=wallets.get(e?.destination);if(!a||!b||a===b)continue;
      const sa=siteFor(a,market),sb=siteFor(b,market);if(!sa||!sb)continue;
      const kind=routeKind(e),raw=amountString(e.amount),unit=raw?(/^[A-Za-z0-9$]{1,12}$/.test(e.unit||'')&&e.unit!=='TOKEN'?e.unit:market):'XRP';
      const value=Number(raw||e.xrp)||0;
      const route={id:'route:'+routes.length,from:a.key,to:b.key,fromSite:sa.id,toSite:sb.id,market,kind,label:e.kind==='AMM creation'?'AMM account created':ROUTE_KINDS[kind].name,
        raw:raw||(Number(e.xrp)>0?String(e.xrp):''),unit,value,time:routeTime(e),receipt:receiptUrl(e.receipt),
        ...(Number.isInteger(e.trailStep)&&e.trailStep>=0&&e.trailStep<=3&&{trailStep:e.trailStep}),
        bound:Number(e.minimum_from_sale_xrp)>0?Number(e.minimum_from_sale_xrp):0,detail:String(e.detail||'').slice(0,500),
        fresh:byMarket.get(market).fresh.state,width:0};
      routes.push(route);
      if(kind!=='activation'){if(!groups.has(unit))groups.set(unit,[]);groups.get(unit).push(route);}
    }
  }
  // Width compares amounts only within one asset (XRP with XRP, BURN with BURN), never across tokens.
  for(const list of groups.values()){
    const max=Math.max(...list.map(r=>r.value),0);
    for(const r of list)r.width=max>0?.12+.42*Math.sqrt(Math.min(1,r.value/max)):.18;
  }
  for(const r of routes)if(r.kind==='activation')r.width=.1;
  for(const w of wallets.values())w.markets=[...w.markets];
  return {districts,wallets,sites:[...sites.values()],routes};
}
// Trace: every route touching the wallet, then follow its outgoing money up to `hops` wallets downstream.
export function traceWallet(graph,key,hops=3){
  const routes=new Set(),wallets=new Set([key]),seen=new Set([key]);let frontier=[key];
  for(const r of graph.routes)if(r.kind!=='lpHolding'&&(r.from===key||r.to===key)){routes.add(r.id);wallets.add(r.from);wallets.add(r.to);}
  // Follow explicit AccountRoot activations upstream separately from payments.
  let ancestors=new Set([key]);const upstreamSeen=new Set([key]);
  for(let h=0;h<hops+1&&ancestors.size;h++){
    const next=new Set();
    for(const r of graph.routes)if(r.kind==='activation'&&ancestors.has(r.to)){
      routes.add(r.id);wallets.add(r.from);
      if(!upstreamSeen.has(r.from)&&graph.wallets.get(r.from)?.role!=='service'){upstreamSeen.add(r.from);next.add(r.from);}
    }
    ancestors=next;
  }
  for(let h=0;h<hops&&frontier.length;h++){
    const next=[];
    for(const r of graph.routes)if(r.kind!=='lpHolding'&&graph.wallets.get(r.from)?.role!=='service'&&frontier.includes(r.from)){routes.add(r.id);wallets.add(r.to);if(!seen.has(r.to)){seen.add(r.to);next.push(r.to);}}
    frontier=next;
  }
  return {routes,wallets};
}
