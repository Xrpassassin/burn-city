import {historyArchive} from './wallet-city-history.mjs';
import {overlayPins,PINS_MAX_BYTES} from './wallet-city-pins.mjs';
import {setWalletHologramScope,openMarketHologram} from './market-hologram.mjs';
// More → Wallet City: BURN City's own world with a private, client-local wallet layer.
// The report arrives only from the signed, allowlisted /api/wallet-city/report request (wallet-city-entry.mjs)
// and lives in this closure; it is never written to storage, presence, chat or the public scene graph
// beyond the local layer that close() removes. Leaving, signing out or switching wallet restores the city.
import {ALL,MAX_MARKETS,ROUTE_KINDS,routeKind,routeNote,marketFreshness,cityGraph,exchangeReceipts,receiptUrl,exitAppearance,verifiedBurnFor} from './wallet-city-core.mjs';
import {allTracking,TRACKING_LAYERS} from './wallet-city-all.mjs';
import {linkedHoldingsReport} from './wallet-city-held-links.mjs';
import {lpPositionMap} from './wallet-city-lp-view.mjs';
import {ecoDistrict,ECO_COLORS} from './wallet-city-eco-view.mjs';
import {topDistrict,xrpltoCredit} from './wallet-city-top-view.mjs';
import {trailEdges} from './wallet-city-trails.mjs';
import {createWalletWorld} from './wallet-city-world.mjs';

const css=`
.wcity-hud{position:fixed;z-index:58;left:16px;top:calc(env(safe-area-inset-top) + 238px);width:300px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:flex-start;padding:6px 8px;border-radius:12px;background:#0d1626e8;border:1px solid #3b5576;color:#eef5ff;font:13px/1.25 system-ui,sans-serif;box-shadow:0 6px 24px #0008}
.wcity-hud b{font-size:14px;letter-spacing:.02em;color:#bfe0ff}
.wcity-hud button,.wcity-hud select,.wcity-card button,.wcity-card input,.wcity-card select{font:inherit;color:inherit;background:#1b2c45;border:1px solid #4a6587;border-radius:8px;padding:5px 9px;min-height:34px;cursor:pointer}
.wcity-hud button[aria-pressed=true],.wcity-card button[aria-pressed=true]{border-color:#ff9be9;background:#4a1f45}
.wcity-hud .wc-legend{display:grid;gap:3px;width:100%;font-size:11px;color:#c9d8ea}
.wcity-hud .wc-legend i{display:inline-block;width:14px;height:4px;border-radius:2px;margin-right:4px;vertical-align:middle}
.wcity-hud .wc-legend i.dash{background-image:linear-gradient(90deg,currentColor 50%,transparent 50%)!important;background-size:6px 4px}
.wcity-card{position:fixed;z-index:58;right:14px;top:calc(env(safe-area-inset-top) + 232px);width:min(330px,calc(100vw - 20px));max-height:calc(100dvh - 410px);overflow:auto;padding:10px 12px;border-radius:12px;background:#0f1a2cf2;border:1px solid #3b5576;color:#eef5ff;font:13px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px #0009}
.wcity-card[hidden]{display:none}
.wcity-card h2{font-size:16px;margin:0 28px 4px 0}
.wcity-card p{margin:4px 0}.wcity-card .mono{font-family:ui-monospace,Menlo,monospace;font-size:11px;overflow-wrap:anywhere;color:#bcd0e8}
.wcity-card .x{position:absolute;right:6px;top:6px;min-height:30px;padding:2px 9px}
.wcity-card .note{color:#ffd9a0;font-size:12px}.wcity-card .muted{color:#a9bdd6;font-size:12px}
.wcity-card ul{list-style:none;margin:4px 0;padding:0;display:grid;gap:4px}.wcity-card li button{width:100%;text-align:left}
.wcity-card a{color:#9cd5ff;font-weight:600}
.wcity-card .chip{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:middle}
.wcity-card .wc-bar{position:relative;height:12px;border-radius:4px;background:#172942;overflow:hidden}
.wcity-card .wc-bar::after{content:'';position:absolute;inset:0 auto 0 50%;border-left:1px solid #aec9e2}
.wcity-card .wc-bar i{position:absolute;top:2px;bottom:2px;border-radius:3px}
.wcity-card .wc-badge{color:#ffd69b;font-size:11px}
.wcity-card .row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.wc-tags{position:fixed;inset:0;pointer-events:none;z-index:57;overflow:hidden}
.wc-tags span{position:absolute;left:0;top:0;white-space:nowrap;font:11px/1.2 system-ui,sans-serif;padding:2px 6px;border-radius:6px;background:#0c1424d0;color:#e6f1ff}
.wc-tags span.d{color:#ffe1b5;font-weight:700;font-size:12px}.wc-tags span.shared{border:1px solid #ff7ae0}.wc-tags span.sel{background:#4a1f45;border:1px solid #ff9be9}
body.wallet-city-on #labels .lockLbl{visibility:hidden}
.wc-menu{display:grid;gap:8px;width:100%;padding-top:6px;border-top:1px solid #2c4260}
.wc-menu[hidden]{display:none}
.wc-group{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
.wc-group-h{flex:0 0 100%;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:#8fb3d9}
.wc-menu>button,.wc-group>button{flex:1 1 auto}
.wc-legend-box{width:100%}.wc-legend-box summary{cursor:pointer;font-size:12px;color:#c9d8ea;min-height:28px;display:flex;align-items:center}
.wcity-hud .wc-legend{padding-top:4px}
#walletCityMenuBtn[aria-expanded=true]{border-color:#9cd5ff}
.wcity-card .x{min-width:36px}
@media(max-width:740px){
 .wc-menu{max-height:46dvh;overflow:auto}
 .wc-group>button{flex:1 1 44%;min-height:40px}
.wcity-hud{left:8px;width:auto;max-width:calc(100vw - 16px);top:calc(env(safe-area-inset-top) + 108px);font-size:12px;gap:4px;padding:4px 5px;flex-wrap:wrap}
 .wcity-hud b,.wcity-hud>.muted{display:none}
 .wcity-hud button,.wcity-hud select{min-height:32px;padding:3px 6px;white-space:nowrap}.wcity-hud select{max-width:96px}
 .wcity-card{left:8px;right:8px;width:auto;top:auto;bottom:calc(env(safe-area-inset-bottom) + 178px);max-height:30dvh}}
`;
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
const btn=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',e=>{e.stopPropagation();fn(e);});return b;};
const hex=n=>'#'+n.toString(16).padStart(6,'0');
const when=iso=>{const d=new Date(iso);return isNaN(d)?'':d.toLocaleString();};
const amount=r=>r.raw?(Number(r.raw).toLocaleString('en-US',{maximumFractionDigits:8})+' '+r.unit):'amount not recorded';
const blocked=()=>!!(window.__burnTowerOpen||window.__estatesIslandLive?.active||window.__boat?.active||window.__wildsTravelLocked?.());

export function openWalletCity(report,{onClose,isCurrent,loadHolders,loadPnl,loadDistrictRanks,loadPoolHolders,loadTop,loadEcoRanks}={}){
  const baseReport=report;
  const city=window.__city;
  if(!city?.S||!city?.R||blocked())throw Error('BURN City is busy');
  const style=el('style',css);document.head.append(style);
  const hud=el('div',null,'wcity-hud');hud.setAttribute('role','region');hud.setAttribute('aria-label','Wallet City');hud.id='walletCityHud';
  const card=el('aside',null,'wcity-card');card.hidden=true;card.id='walletCityCard';card.setAttribute('aria-live','polite');
  document.body.append(hud,card);document.body.classList.add('wallet-city-on');
  let inspectedExit=null,closed=false,selected=null,world=null,graph=null,market=ALL,query='',holderSerial=0,perspective='links',selectedHolder=null,featured=[],activeTrail=null,chickenFunding=[],allMode=false,allSnapshot=null,linkedView=null,lpView=null,ranking=null,eco=null;
  setWalletHologramScope(report.markets?.BURN&&{name:'BURN',...report.markets.BURN});
  const holderMarkets=new Set(loadHolders?report.holder_markets||[]:[]);
  const rankMarkets=report.district_rank_markets;
  const launched=(report.district_rank_launches||[]).slice(0,256);
  const launchById=new Map(launched.map(t=>['launch:'+t.id,t]));
  const launchByIssue=new Map(launched.map(t=>[t.issuer+'-'+t.currency,'launch:'+t.id]));
  const canRank=name=>!!loadDistrictRanks&&(launchById.has(name)||!rankMarkets||Object.hasOwn(rankMarkets,name));
  const available=new Set([...Object.keys(report.markets||{}),...Object.keys(rankMarkets||{}),...holderMarkets]);
  const primary=(report.primary_markets||[]).filter(m=>available.has(m));
  const community=(report.community_markets||[]).filter(m=>available.has(m));
  const watched=new Set(community);
  const markets=[...new Set([...primary,...community,...available])].slice(0,MAX_MARKETS);
  const preferred=new Set(primary);
  const trailRows=(Array.isArray(report.xrp_trails)?report.xrp_trails:[]).slice(0,16)
    .filter(t=>available.has(t?.market)&&trailEdges(t,report.exchanges).length);
  const salesFor=key=>trailRows.filter(t=>t.sale.wallet===key&&(market===ALL||market===t.market));
  const saleLabel=t=>t.market+' sale · '+t.sale.amount+' XRP';
  const trailButton=t=>btn('Follow '+saleLabel(t),()=>openTrail(t));
  function reportForFocus(data,focus){
    if(allMode||!primary.length||focus!==ALL)return data;
    return {...data,markets:Object.fromEntries(Object.entries(data.markets).filter(([k])=>preferred.has(k))),edges:data.edges.filter(e=>preferred.has(e.market))};
  }
  // ---- HUD ----
  const title=el('b','Wallet City');
  const pick=el('select');pick.setAttribute('aria-label','Go to token district');
  const overview=el('option',primary.length?'Ecosystem overview':'All tokens');overview.value=ALL;pick.append(overview);
  const core=el('optgroup'),watch=el('optgroup'),archive=el('optgroup');core.label='BURN ecosystem';watch.label='Community watch';archive.label='Archive and secondary';
  for(const m of markets){
    const o=el('option',m+(report.markets[m]?' · '+marketFreshness(report,m).state:''));o.value=m;
    if(primary.length)(preferred.has(m)?core:watched.has(m)?watch:archive).append(o);else pick.append(o);
  }
  if(core.children.length)pick.append(core);if(watch.children.length)pick.append(watch);if(archive.children.length)pick.append(archive);
  const phone=matchMedia('(max-width:740px)').matches;
  const traceBtn=btn(phone?'Trace':'Trace wallet',()=>{if(!selectedWallet()||!world)return;const on=!world.traceSet;world.trace(on?selectedWallet():null);traceBtn.setAttribute('aria-pressed',String(on));if(selected)showSelected();});
  traceBtn.disabled=true;traceBtn.setAttribute('aria-pressed','false');
  const dirBtn=btn(phone?'List':'Wallets',()=>{if(linkedView||lpView||ranking||eco)rebuild();selected=null;world?.select(null);showDirectory();});
  const allToggle=btn('All tracking',()=>{
    allMode=!allMode;allSnapshot=allMode?allTracking(report):null;
    allToggle.setAttribute('aria-pressed',String(allMode));
    overview.textContent=allMode?'All tracked tokens':primary.length?'Ecosystem overview':'All tokens';
    market=ALL;pick.value=ALL;selected=null;selectedHolder=null;featured=[];perspective='links';activeTrail=null;
    rebuild();allMode?showAllMovements():showDirectory();
  });
  allToggle.setAttribute('aria-pressed','false');
  const back=btn(phone?'✕ Exit':'← BURN City',()=>close());back.setAttribute('aria-label','Leave Wallet City');back.id='walletCityExit';
  const legend=el('div',null,'wc-legend');
  for(const k of ['xrp','token','activation','proceeds','liquidity']){const s=el('span');const i=el('i');i.style.background=hex(ROUTE_KINDS[k].color);i.style.color=hex(ROUTE_KINDS[k].color);if(k==='activation')i.className='dash';s.append(i,k==='activation'?'Funding rails · wallet activation':ROUTE_KINDS[k].name);legend.append(s);}
  {const s=el('span');const i=el('i');i.style.background='#ff7ae0';s.append(i,'same wallet in several districts');legend.append(s);}
  {const s=el('span');const i=el('i');i.style.color='#bfa2ff';i.className='dash';s.append(i,'Same-address holdings · no transfer');legend.append(s);}
  legend.append(el('span','Stone memorial: verified sell-out'),el('span','Fire crown: verified burn'));
  const asOf=report.as_of?el('span',(report.refresh_source==='validated_hourly'?'Refreshed ':'Snapshot ')+when(report.as_of),'muted'):null;
  // Grouped controls: the district picker (jump) and Exit stay on the bar; the other controls live in
  // labelled groups inside one collapsible Menu, so the panel stays small, especially on phones.
  const followBtn=btn('Follow XRP',()=>{if(eco)rebuild();showTrailDirectory();});
  const toolsBtn=btn('☰ Menu',()=>{});toolsBtn.setAttribute('aria-expanded','false');toolsBtn.setAttribute('aria-controls','walletCityMenu');toolsBtn.id='walletCityMenuBtn';
  const menu=el('div',null,'wc-menu');menu.id='walletCityMenu';menu.hidden=true;menu.setAttribute('role','group');menu.setAttribute('aria-label','Wallet City menu');
  const group=(label,...kids)=>{const g=el('div',null,'wc-group');g.setAttribute('role','group');g.setAttribute('aria-label',label);g.append(el('span',label,'wc-group-h'));for(const k of kids)if(k)g.append(k);return g;};
  const setMenu=open=>{menu.hidden=!open;toolsBtn.setAttribute('aria-expanded',String(open));hud.classList.toggle('menu-open',open);};
  toolsBtn.addEventListener('click',()=>setMenu(menu.hidden));
  hud.append(title,pick,toolsBtn,back);
  const archives=new Map();
  const pinStatus=el('span','','muted');pinStatus.setAttribute('role','status');
  const importFile=el('input');importFile.type='file';importFile.accept='.json,application/json';importFile.hidden=true;hud.append(importFile);
  const pinsBtn=btn('Import wallet pins or history',()=>importFile.click());
  importFile.addEventListener('change',async()=>{
    const file=importFile.files?.[0];importFile.value='';if(!file)return;
    try {
      if(file.size>PINS_MAX_BYTES)throw Error('Pin file too large');
      const parsed=JSON.parse(await file.text());
      if(closed||isCurrent?.()===false)return;
      if(parsed?.kind==='wallet-city-history-v1'){
        const history=historyArchive(parsed,baseReport.markets||{});
        archives.set(history.token,history);pinStatus.textContent=history.token+' history imported for this tab';
        showLedgerArchive(history.token);return;
      }
      const result=overlayPins(baseReport,parsed);
      report=result.report;
      pinStatus.textContent=result.pinned+' positions · '+result.links+' district links · ledger '+parsed.ledger;
      allMode=false;allSnapshot=null;allToggle.setAttribute('aria-pressed','false');
      selected=null;selectedHolder=null;featured=[];perspective='links';activeTrail=null;
      market=result.markets[0]||ALL;pick.value=market;
      rebuild();showDirectory();
    }catch{if(!closed)pinStatus.textContent='Could not read this wallet file.';}
  });
  const launchBtn=launched.length&&loadDistrictRanks?btn('XRPL.fun launches',showLaunchRanks):null;
  const topBtn=loadTop?btn('Top 50',showTop):null;
  const portalBtn=Object.keys(report.exchanges||{}).length?btn('Exchange portals',()=>{if(eco)rebuild();showPortals();}):null;
  const chartBtn=btn('Chart',openMarketHologram);
  const legendBox=el('details',null,'wc-legend-box');legendBox.append(el('summary','Map legend'),legend);
  menu.append(group('Go to',traceBtn,dirBtn,portalBtn),group('Ranks & P&L',topBtn,launchBtn,allToggle,followBtn),group('Pins & display',pinsBtn,pinStatus,chartBtn,legendBox));
  if(asOf){asOf.style.fontSize='11px';menu.append(asOf);}
  hud.append(menu);
  for(const b of menu.querySelectorAll('button'))b.addEventListener('click',()=>{if(phone)setMenu(false);});
  hud.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){e.stopPropagation();setMenu(false);toolsBtn.focus();}});
  pick.addEventListener('change',()=>openDistrict(pick.value));
  for(const ev of ['keydown','keyup'])pick.addEventListener(ev,e=>e.stopPropagation());
  // ---- selection ----
  const selectedWallet=()=>selected&&!selected.startsWith('route:')?selected:null;
  function select(id,hit){selected=id;world?.select(id,hit?.site?.market||(market!==ALL?market:null));traceBtn.disabled=!!eco||!!ranking||!!linkedView||!!lpView||!selectedWallet();showSelected();}
  function showSelected(){
    if(!selected)return eco?showEcoRows():ranking?syncTop():showDirectory();
    if(selected.startsWith('route:')){const r=graph.routes.find(x=>x.id===selected);return r?showRoute(r):showDirectory();}
    if(ranking)return showTopWallet(selected);
    if(eco)return showEcoWallet(selected);
    showWallet(selected);
  }
  function rebuild(){
    linkedView=null;lpView=null;ranking=null;eco=null;
    const holder=selectedHolder?.market===market?selectedHolder:null;
    const combined=allMode&&perspective==='links'&&!holder?allSnapshot?.report||report:report;
    const source=market!==ALL&&!combined.markets[market]?{...combined,markets:{...combined.markets,[market]:{...rankMarkets?.[market],...holder?.asset,leaders:[]}}}:combined;
    const original=source.markets[market];
    const viewed=inspectedExit?.market===market&&original?{...source,markets:{...source.markets,[market]:{...original,inspected_exit:inspectedExit}}}:source;
    const m=viewed.markets[market];
    const data=holder&&m?{...viewed,markets:{...viewed.markets,[market]:{...m,issuer:holder.asset.issuer,currency:holder.asset.currency,
      leaders:[{...m.leaders.find(x=>x.key===holder.address),key:holder.address,balance:holder.balance},...m.leaders.filter(x=>x.key!==holder.address)]}}}:viewed;
    let edges=data.edges;
    if(perspective==='chicken-funding'||perspective==='chicken-exchange')edges=chickenFunding;
    if(perspective==='funding')edges=edges.filter(e=>e.kind==='Activation');
    let poolHub=null;
    if(perspective==='follow'&&activeTrail){
      edges=trailEdges(activeTrail,report.exchanges);
      poolHub={key:activeTrail.sale.pool,label:market+'/XRP AMM',role:'Pool'};
    }
    if(perspective==='trades'){
      const scope=m?.swap_scope||m?.pair_scope,pool=scope?.pool,quote=scope?.quote_name||'XRP';
      if(pool)poolHub={key:pool,label:market+'/'+quote+' AMM',role:'Pool'};
      const exits=m?.graveyard&&m.graveyard.ledger===data.ledger_index?(m.graveyard.wallets||[]):[];
      const dedup=new Map();
      for(const t of [...(m?.major_swaps||m?.pair_swaps||[]),...exits.map(t=>({...t,side:'Sell'}))])dedup.set(t.hash,t);
      edges=pool?[...dedup.values()].filter(t=>t.side==='Buy'||t.side==='Sell').map(t=>({
        market,kind:t.side==='Buy'?'AMM buy':'AMM sell',unit:market,amount:t.token,xrp:t.xrp,time:t.at,
        source:t.side==='Buy'?pool:t.wallet,destination:t.side==='Buy'?t.wallet:pool,
        ...(t.side==='Buy'?{source_name:market+'/'+quote+' pool'}:{destination_name:market+'/'+quote+' pool'}),
        receipt:receiptUrl('https://xrpscan.com/tx/'+t.hash),detail:(t.xrp??t.quoted)+' '+quote+' exchanged',
      })): [];
      if(pool&&m?.swap_scope)for(const r of m.actor_categories?.providers||[]){
        edges.push({market,kind:'LP deposit',source:r.wallet,destination:pool,destination_name:poolHub.label,
          receipt:receiptUrl('https://xrpscan.com/tx/'+r.receipt),detail:r.count+' observed deposit'+(r.count===1?'':'s')+' · last recorded receipt; current LP holdings not verified'});
      }
    }
    const featuredMarket=data.markets[market];
    const mapped=(featured.length||poolHub)&&featuredMarket?{...data.markets,[market]:{...featuredMarket,
      leaders:[...(poolHub?[poolHub]:[]),...featured.filter(key=>key!==poolHub?.key).map(key=>featuredMarket.leaders.find(l=>l.key===key)||{key}),...featuredMarket.leaders.filter(l=>l.key!==poolHub?.key&&!featured.includes(l.key))]}}:data.markets;
    const quote=market===ALL?data.markets.BURN:data.markets[market];
    setWalletHologramScope(quote&&{name:market===ALL?'BURN':market,issuer:quote.issuer,currency:quote.currency});
    const view=reportForFocus({...data,markets:mapped,edges},market);
    graph=world?world.setFocus(market,view):cityGraph(view,{focus:market});
    traceBtn.disabled=true;traceBtn.setAttribute('aria-pressed','false');
  }
  function jumpDistrict(name){
    if(!world||name===ALL)return false;
    const target=graph?.districts.find(d=>d.market===name);
    if(!target)return false;
    const ok=city.jumpWalletDistrict?.(target);
    if(!ok)window.__bcToast?.('No safe jump from this movement state.','#ffbd68');
    return ok;
  }
  function openDistrict(name){
    inspectedExit=null;market=name;pick.value=name;selected=null;selectedHolder=null;
    featured=[];perspective='links';activeTrail=null;
    rebuild();jumpDistrict(name);showDirectory();
  }
  function openTrail(t){
    market=t.market;pick.value=market;selected=null;selectedHolder=null;activeTrail=t;perspective='follow';
    featured=[t.sale.wallet];rebuild();jumpDistrict(market);showTrail(t);
  }
  function showTrailDirectory(){
    const nodes=[el('h2','Follow the XRP'),
      el('p','Pick a verified XRP-pool sale. Gold marks the sale receipt; later payments are observations, not proof of where those exact funds went.','note')];
    const rows=trailRows.filter(t=>market===ALL||t.market===market);
    if(!rows.length)nodes.push(el('p','No trails in this token view yet. This view covers BURN, IMM, FUSE and CHICKEN and uses the rolling 24-hour sample from completed refreshes.','muted'));
    const list=el('ul');
    for(const t of rows){
      const li=el('li');li.append(trailButton(t),el('div',nameOf(t.sale.wallet)+' · '+when(t.sale.at),'mono'));list.append(li);
    }
    if(rows.length)nodes.push(list);
    if(market!==ALL)nodes.push(btn('Show all trail markets',()=>{market=ALL;pick.value=ALL;selected=null;selectedHolder=null;featured=[];perspective='links';activeTrail=null;rebuild();showTrailDirectory();}));
    frame(...nodes);
  }
  function showTrail(t){
    const edges=trailEdges(t,report.exchanges);
    const nodes=[el('h2','Follow the XRP · '+t.market),
      el('p','One observed path from a verified sale, up to three later direct payments in ledger order. This is a limited 24-hour sample, not a complete trace. Wallets can mix funds.','note')];
    const last=edges.at(-1),exchange=last&&last.trailStep>0&&report.exchanges?.[last.destination];
    const row=el('div',null,'row');row.append(btn('Back to sales',showTrailDirectory));
    if(world)row.append(btn('Jump to seller',()=>goTo(t.sale.wallet,t.market)));
    nodes.push(row);
    const list=el('ol');
    for(const e of edges){
      const li=el('li');
      li.append(el('strong',e.trailStep===0?'Sale received · '+e.amount+' XRP':e.amount+' XRP · '+(e.kind==='Activation'?'First funding':'Later payment')),
        el('div',nameOf(e.source)+' → '+nameOf(e.destination),'mono'),el('div',when(e.time),'muted'));
      const r=graph.routes.find(x=>x.receipt===e.receipt&&x.trailStep===e.trailStep);
      if(r)li.append(btn('Highlight this leg',()=>world?.select(r.id)));
      li.append(receiptFor(e.receipt.slice(-64)));list.append(li);
    }
    nodes.push(list);
    if(exchange)nodes.push(el('p','Stops at '+exchange+': deposit observed, cash-out unknown. No customer account or activity inside the exchange is shown.','note'));
    else if(t.stop==='pool')nodes.push(el('p','Stops at a liquidity pool. The pool’s later activity is not attributed to this payment.','muted'));
    else if(t.stop==='loop')nodes.push(el('p','Stops when the observed path returns to an earlier address.','muted'));
    else if(t.stop==='limit')nodes.push(el('p','The display stops after three transfers.','muted'));
    else nodes.push(el('p',edges.length===1?'No later direct payment was captured for this seller in the sample.':'No next direct payment was captured in the sample.','muted'));
    frame(...nodes);
  }
  function frame(...nodes){
    holderSerial++;
    const x=btn('×',()=>{holderSerial++;card.hidden=true;selected=null;world?.select(null);traceBtn.disabled=true;},'x');x.setAttribute('aria-label','Close');
    card.replaceChildren(x,...nodes);card.hidden=false;
  }
  const nameOf=key=>graph?.wallets.get(key)?.label||key;
  function routeButton(r,dir){
    const other=dir==='out'?r.to:r.from;
    const b=btn((r.kind==='lpHolding'?'↔ ':dir==='out'?'→ ':'← ')+nameOf(other)+' · '+amount(r)+' · '+r.label,()=>select(r.id));
    b.style.borderLeft='4px solid '+hex(ROUTE_KINDS[r.kind].color);b.dataset.route=r.id;b.dataset.dir=dir;return b;
  }
  function showLedgerArchive(token){
    const h=archives.get(token);if(!h)return showDirectory();
    const list=el('ul'),controls=el('div',null,'row');
    function draw(rows,burns){
      list.replaceChildren();
      for(const r of rows){
        const li=el('li');li.append(el('div',r.wallet,'mono'),el('div',burns?
          r.amount+' '+token+' burned · '+r.count+' receipts':
          r.net_xrp+' XRP net sold · '+r.sold_xrp+' sold / '+r.bought_xrp+' bought · '+r.count+' sells','muted'),
          el('div','Example receipt · ledger '+r.ledger,'muted'),receiptFor(r.receipt));list.append(li);
      }
      if(!rows.length)list.append(el('li','None verified in the covered window.','muted'));
    }
    controls.append(btn('Observed sellers · '+h.observed_sellers,()=>draw(h.sellers,false)),btn('Observed burners · '+h.observed_burners,()=>draw(h.burners,true)));
    frame(el('h2',token+' · Imported ledger history'),btn('← Wallets',showDirectory),
      el('p','Ledgers '+h.first+'–'+h.last+' · '+h.windows+' complete observed XRP-pool windows · '+h.issuer_windows+' complete black-holed issuer windows.','note'),
      el('p','This local archive is separate from live rankings. Sellers are ranked by observed pool sells minus buys in XRP before fees, not by profit. Other venues, incomplete windows and off-chain activity are not counted.','note'),
      controls,list);draw(h.sellers,false);
  }
  function showLaunchRanks(){
    let page=0;const q=el('input');q.type='search';q.placeholder='Search ticker or issuer';q.setAttribute('aria-label',q.placeholder);
    for(const ev of ['keydown','keyup'])q.addEventListener(ev,e=>e.stopPropagation());
    const list=el('ul'),nav=el('div',null,'row'),status=el('p','','muted');
    const prev=btn('Previous',()=>{page--;draw();}),next=btn('Next',()=>{page++;draw();});nav.append(prev,next);
    function draw(){
      const needle=q.value.trim().toLowerCase();
      const rows=launched.filter(t=>[t.ticker,t.issuer].some(v=>v.toLowerCase().includes(needle)));
      list.replaceChildren();status.textContent=rows.length+' listed launches';prev.disabled=page===0;next.disabled=(page+1)*20>=rows.length;
      for(const t of rows.slice(page*20,(page+1)*20)){
        const li=el('li');
        li.append(btn(t.ticker+(t.status==='CURVE'?' · bonding curve':''),()=>showDistrictRanks('launch:'+t.id)),el('div',t.issuer+' · '+t.currency,'mono'));
        list.append(li);
      }
    }
    q.addEventListener('input',()=>{page=0;draw();});draw();
    frame(el('h2','XRPL.fun launches'),btn('← Wallets',()=>showDirectory()),q,status,list,nav);
  }
  function showDistrictRanks(name){
    const launch=launchById.get(name);
    if(!canRank(name)||(!launch&&!available.has(name)))return;
    const back=()=>{world?.select(null);selected=null;launch?showLaunchRanks():showDirectory();};
    const content=el('div'),status=el('p','Loading district rankings…','muted');
    status.setAttribute('role','status');content.append(status);
    frame(el('h2',(launch?.ticker||name)+' · Wallet leaderboards'),btn(launch?'← XRPL.fun launches':'← Wallets',back),content);
    const failed=(message)=>content.replaceChildren(el('p',message,'muted'),btn('Retry',()=>showDistrictRanks(name)));
    void loadDistrictRanks(name).then(({status:code,data:d})=>{
      if(closed||isCurrent?.()===false||!content.isConnected)return;
      if(code===401||code===403){close();return;}
      const asset=launch||rankMarkets?.[name]||report.markets[name];
      if(code!==200||d?.market!==name||(asset?.issuer&&(asset.issuer!==d.issuer||asset.currency!==d.currency))){
        failed(code===429?'Another district scan is running. Try again shortly.':'No verified rankings available for this district yet.');return;
      }
      const nav=el('div',null,'row'), list=el('ol'),note=el('p','','note');
      const tabs=[['volume','Trading volume','volume_xrp'],['realized','Realized P&L','realized_xrp'],['unrealized','Unrealized P&L','unrealized_xrp'],['burns','Burns','burned']];
      const controls=new Map(), burns=new Map((d.burns||[]).map(r=>[r.address,r]));
      const fmt=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:6}).format(Number(n));
      function draw(key,metric){
        for(const [k,b] of controls)b.setAttribute('aria-pressed',String(k===key));
        list.replaceChildren();
        const stamp=d.volume_as_of?' · '+when(d.volume_as_of):'';
        const scope=d.volume_scope==='indexed_7d'?'7-day XRP trade volume · xrpl.to'+(d.volume_stale?' · last available snapshot':'')+stamp:
          d.volume_scope==='observed_snapshot'?'Observed XRP pool trade volume only · snapshot'+stamp+(d.volume_first_ledger&&d.volume_last_ledger?' · ledgers '+d.volume_first_ledger+'–'+d.volume_last_ledger:''):'No verified volume coverage.';
        note.textContent=key==='burns'?'Verified direct returns to a black-holed issuer. These are observed totals, not lifetime totals or trading losses.':key==='volume'?scope:d.launch_status==='CURVE'?'AMM-based P&L isn’t ranked while this token is on its bonding curve.':
          (key==='realized'?'Completed XRP trades with reconciled FIFO cost and full scanned account history.':
            'Known open positions marked at the XRP pool spot price, before slippage.')+
          ' Checked '+d.checked+' of '+d.considered+' selected traders and holders'+(d.ledger?' at ledger '+d.ledger:'')+'. Not a ledger-wide P&L ranking. Unknown cost is excluded.';
        for(const r of (d[key]||[]).slice(0,50)){
          const li=el('li');
          if(key!=='burns')li.append(el('strong',(key!=='volume'&&Number(r[metric])>0?'+':'')+fmt(r[metric])+' XRP'));
          li.append(el('div',r.address,'mono'));
          const b=burns.get(r.address);
          if(b){
            li.append(el(key==='burns'?'strong':'p',b.burned+' '+(launch?.ticker||name)+' burned','wc-badge'),
              el('div',b.source==='district_snapshot'?'District snapshot · ledgers '+b.first+'–'+b.last:'Observed wallet history through ledger '+b.last,'muted'),receiptFor(b.receipt));
            if(Number.isFinite(b.spot_value_xrp))li.append(el('p','≈ '+fmt(b.spot_value_xrp)+' XRP at ledger '+b.quote_ledger+' spot price · not proceeds','muted'));
          }else if(key==='realized'||key==='unrealized')li.append(el('div','No verified burn total in this view','muted'));
          if(loadPnl)li.append(btn('View wallet P&L',()=>showWalletPnl(r.address,r.address,()=>showDistrictRanks(name),b&&{...b,issuer:d.issuer,currency:d.currency})));
          list.append(li);
        }
        if(!list.children.length)list.append(el('li','No wallets with verified '+(key==='volume'?'trade volume':key==='burns'?'burns in the available history':'cost basis and coverage for this ranking')+'.','muted'));
      }
      for(const [key,label,metric] of tabs){const b=btn(label,()=>draw(key,metric));controls.set(key,b);nav.append(b);}
      content.replaceChildren(nav,note,list);draw('volume','volume_xrp');
    }).catch(()=>{if(!closed&&content.isConnected)failed('Ledger rankings are temporarily unavailable.');});
  }
  function showChainPnl(key,label,back){
    const picker=el('select');picker.setAttribute('aria-label','Token for activation chain');
    const tokens=Object.entries(baseReport.markets||{}).filter(([,m])=>m.issuer&&m.currency);
    for(const [id] of tokens){const o=el('option',id);o.value=id;picker.append(o);}
    if(tokens.some(([id])=>id===market))picker.value=market;
    const content=el('div'),controls=el('div',null,'row');content.setAttribute('role','status');
    let serial=0;
    const format=x=>x==null?'Unavailable':(x.startsWith('-')?'':'+')+x+' XRP';
    const run=btn('Calculate for this token',()=>{
      const token=picker.value, request=++serial;run.disabled=true;
      content.replaceChildren(el('p','Checking this token at a single validated ledger…','muted'));
      void loadPnl(key,token).then(({status,data:d})=>{
        if(closed||serial!==request||isCurrent?.()===false||!content.isConnected)return;
        if(status!==200||d?.wallet!==key||d?.market!==token){
          content.replaceChildren(el('p',status===429?'The scan is rate limited. Wait a moment and retry.':'This scan is unavailable. No total was estimated.','muted'));return;
        }
        const list=el('ul'), members=new Set(d.members.map(r=>r.wallet));
        const observed=allTracking(baseReport).rows.filter(r=>members.has(r.source)||members.has(r.destination));
        const moves=el('details'),movementList=el('ul'),nav=el('div',null,'row');
        const filter=el('select');filter.setAttribute('aria-label','Activation chain movement layer');
        for(const name of ['All movements','Exchange payments','Funding','XRP','Tokens','Trades','Liquidity','Burns']){
          const o=el('option',name);o.value=name;filter.append(o);
        }
        let page=0;
        function showMoves(){
          movementList.replaceChildren();nav.replaceChildren();
          const matches=observed.filter(r=>filter.value==='All movements'||(filter.value==='Exchange payments'?
            r.unit==='XRP'&&['XRP transfer','Later payment','Activation'].includes(r.kind)&&
            (Object.hasOwn(baseReport.exchanges||{},r.source)||Object.hasOwn(baseReport.exchanges||{},r.destination)):
            TRACKING_LAYERS[r.kind]===filter.value));
          for(const r of matches.slice(page*12,(page+1)*12)){
            const li=el('li'), receive=baseReport.exchanges?.[r.destination], from=baseReport.exchanges?.[r.source];
            const a=el('a',r.kind+(r.amount?' · '+r.amount+' '+(r.unit||''):''));
            a.href=r.receipt;a.target='_blank';a.rel='noopener noreferrer';
            li.append(a,el('div',(from?from+' · ':'')+r.source+(r.destination?' → '+(receive?receive+' · ':'')+r.destination:''),'mono'),
              el('div',[r.markets.join(', '),when(r.time)].filter(Boolean).join(' · '),'muted'));movementList.append(li);
          }
          if(!matches.length)movementList.append(el('li','No matching movements in this snapshot.','muted'));
          if(page)nav.append(btn('Previous',()=>{page--;showMoves();}));
          if((page+1)*12<matches.length)nav.append(btn('Next',()=>{page++;showMoves();}));
        }
        filter.addEventListener('change',()=>{page=0;showMoves();});
        moves.append(el('summary','Recorded chain movements · '+observed.length),
          el('p','Across tracked districts in the available snapshots, not a complete transaction history. Includes outside counterparties but does not add them to chain P&L.','note'),filter,movementList,nav);
        moves.addEventListener('toggle',()=>{if(moves.open&&!movementList.children.length)showMoves();});
        for(const r of d.members){
          const li=el('li');li.append(el('strong',r.relation==='selected'?'Selected wallet':r.relation+' · '+r.depth+' hop'+(r.depth===1?'':'s')),
            el('div',r.wallet,'mono'),
            el('div','Realized: '+format(r.realized_xrp)+' · Open: '+format(r.unrealized_xrp),'muted'));
          if(r.status==='not_scanned')li.append(el('p','Not scanned in this bounded P&L request.','note'));
          else if(r.status==='partial'||r.status==='unavailable')li.append(el('p','Coverage '+r.status+'.','note'));
          if(r.from&&r.to){const a=el('a',r.from+' → '+r.to);a.href=receiptUrl(r.receipt);a.target='_blank';a.rel='noopener noreferrer';li.append(el('div','First funding receipt','muted'),a);}
          list.append(li);
        }
        content.replaceChildren(el('p',token+' · '+d.issuer+' · '+d.currency,'mono'),
          el('p','Combined observed realized: '+format(d.realized_xrp)+' · '+d.realized_wallets+' contributing wallets','wc-badge'),
          el('p','Combined observed open: '+format(d.unrealized_xrp)+' · '+d.unrealized_wallets+' contributing wallets','wc-badge'),
          el('p',d.scanned+' of '+d.observed+' observed lineage wallets scanned · '+d.limited+' with limited coverage or not scanned · P&L ledger '+d.ledger+
            (d.activation_snapshot_ledger?' · activation snapshot '+d.activation_snapshot_ledger:'')+'.','muted'),
          ...(d.ambiguous?[el('p','Conflicting activation records were excluded.','note')]:[]),moves,list);
      }).catch(()=>{
        if(!closed&&serial===request&&content.isConnected)content.replaceChildren(el('p','Ledger history temporarily unavailable.','muted'));
      }).finally(()=>{if(serial===request)run.disabled=false;});
    });
    run.disabled=!tokens.length;controls.append(picker,run);
    picker.addEventListener('change',()=>{serial++;run.disabled=false;content.replaceChildren();});
    frame(el('h2','Activation chain · token P&L'),el('p',label+' · '+key,'mono'),btn('← Wallet',back),
      el('p','Includes the selected wallet, observed funders up the chain and wallets activated below it. Up to five P&L histories are scanned per request. Exchanges and pools are excluded. First funding is not shared ownership.','note'),
      el('p','Totals add known-cost wallet results only. Cost basis is not carried across wallet transfers; unknown positions and missing history are not counted. This is an observed subtotal, not portfolio-wide profit.','note'),
      controls,content);
  }
  function showWalletPnl(key,label,back=()=>showWallet(key),districtBurn=null){
    const navigation=el('div',null,'row');navigation.append(btn('← Wallet',back),btn('Activation chain P&L',()=>showChainPnl(key,label,()=>showWalletPnl(key,label,back,districtBurn))));
    const content=el('div');
    const status=el('p','Checking the wallet’s public XRPL history…','muted');
    status.setAttribute('role','status');
    content.append(status);
    frame(el('h2','Profit & loss by token'),el('p',label+' · '+key,'mono'),navigation,content);
    void loadPnl(key).then(({status:code,data})=>{
      if(closed||isCurrent?.()===false||!content.isConnected)return;
      if(code!==200||data?.wallet!==key){
        content.replaceChildren(el('p',code===429?'The wallet history queue is busy. Try again shortly.':code===400?'That isn’t a valid XRPL account address.':'The ledger history is unavailable. No estimate was made.','muted'),btn('Retry',()=>showWalletPnl(key,label,back,districtBurn)));return;
      }
      const format=n=>n==null?'Unavailable':(Number(n)>0?'+':'')+n+' XRP';
      const filter=el('select');filter.setAttribute('aria-label','Filter token P&L');
      for(const [v,label] of [['all','All observed tokens'],['held','Currently held'],['former','Previously held']]){const o=el('option',label);o.value=v;filter.append(o);}
      const search=el('input');search.type='search';search.placeholder='Find token or issuer';search.setAttribute('aria-label',search.placeholder);
      const list=el('ul');
      const foot=el('p','Matched XRP trades use FIFO and include fees. Transfers and complex trades have unknown cost where it can’t be proven. Open P&L uses the XRP pool spot price for known-cost units only, before slippage.','note');
      const summary=el('p',(data.complete_history?'Scanned back to account activation.':'Partial ledger history'+(data.history_from?' since '+when(data.history_from):'')+'. Older tokens may be missing.')+' '+data.transactions.toLocaleString()+' transactions · ledger '+data.ledger+'.'+(!data.balances_verified?' Current balances could not be verified.':''),'muted');
      const sanitize=(data.tokens||[]).slice(0,160);
      function draw(){
        const q=search.value.trim().toLowerCase();
        const rows=sanitize.filter(r=>(filter.value==='all'||r.status===filter.value)&&(!q||[r.label,r.issuer,r.currency].some(v=>String(v).toLowerCase().includes(q))));
        list.replaceChildren();
        for(const r of rows){
          const li=el('li'), h=el('strong',r.label);
          li.append(h,el('div',r.issuer+' · '+r.currency,'mono'),
            el('div',r.status==='held'?r.balance+' held':r.status==='former'?'Previously held · balance 0':'Current balance unverified','muted'),
            el('p','Realized: '+format(r.realized_xrp),'wc-badge'));
          if(r.status==='held')li.append(el('p','Open: '+format(r.unrealized_xrp)));
          const local=Object.values(report.markets||{}).find(m=>m.issuer===r.issuer&&m.currency===r.currency)?.burn_scope;
          const b=districtBurn?.issuer===r.issuer&&districtBurn.currency===r.currency?districtBurn:local?.burners?.find(b=>b.wallet===key);
          if(b)li.append(el('p',(b.burned||b.amount)+' '+r.label+' burned · observed history','wc-badge'),receiptFor(b.receipt));

          li.append(el('p','Observed XRP buys: '+r.bought_xrp+' · sales: '+r.sold_xrp+' (after fees)','muted'));
          if(Number(r.unmatched_sale_units)>0||Number(r.unknown_held_units)>0)
            li.append(el('p','Unknown cost: '+r.unmatched_sale_units+' sold · '+(r.unknown_held_units??'unverified')+' held','note'));
          if(!r.reconciled)li.append(el('p','Some balance changes couldn’t be reconciled. Estimates exclude the affected cost basis.','note'));
          if(r.exit){
            const entry=Object.entries(report.markets).find(([,m])=>m.issuer===r.issuer&&m.currency===r.currency);
            const valuation=exitAppearance(r.exit,null,data.ledger,data.as_of);
            li.append(el('p','Confirmed last exit: '+r.exit.token+' sold for '+r.exit.xrp+' XRP after fees. '+ghostText(valuation,data.ledger),'note'));
            if(ranking?.asset.issuer===r.issuer&&ranking.asset.currency===r.currency&&data.ledger>=(ranking.lifecycle?.ledger||0)){
              li.append(btn('Plot this historical exit',()=>{
                ranking.historic={...r.exit,wallet:key,checkedLedger:data.ledger,asOf:data.as_of};
                ranking.district=topDistrict(ranking.asset,ranking.holders,ranking.lp,ranking.lifecycle,ranking.historic);
                paintTop();select(key);if(graph.sites.some(s=>s.key===key))goTo(key,ranking.district.market);
              }));
            }
            if(entry&&data.ledger>=report.ledger_index)li.append(btn('Show exit on map',()=>{
              const [token]=entry;
              inspectedExit={...r.exit,wallet:key,market:token,checkedLedger:data.ledger,asOf:data.as_of};
              plotActors(token,[key],key,true);
            }));
          }
          if(r.last_sale)li.append(receiptFor(r.last_sale));
          list.append(li);
        }
        if(!rows.length)list.append(el('li','No observed tokens match this view.','muted'));
      }
      for(const e of ['keydown','keyup'])search.addEventListener(e,event=>event.stopPropagation());
      search.addEventListener('input',draw);filter.addEventListener('change',draw);
      const row=el('div',null,'row');row.append(filter,search);
      content.replaceChildren(summary,foot,row,list,...(data.total_tokens>sanitize.length?[el('p','Showing the first '+sanitize.length+' of '+data.total_tokens+' observed tokens.','muted')]:[]));draw();
    }).catch(()=>{if(content.isConnected&&isCurrent?.()!==false)content.replaceChildren(el('p','The ledger history is unavailable.','muted'),btn('Retry',()=>showWalletPnl(key,label)));});
  }
  function showWallet(key){
    const w=graph.wallets.get(key);if(!w)return showDirectory();
    if(w.role==='service')return showExchange(key);
    if(linkedView?.key===key)return showLinkedHoldings();
    if(lpView?.key===key)return showPoolHolders(key,lpView.poolMarket,lpView.label,lpView.data);
    const nodes=[el('h2',w.label),el('p',key,'mono'),el('p',w.role==='issuer'?'Token issuer':w.role==='pool'?'Floating AMM machine · liquidity pool':'Wallet','muted')];
    if(w.role==='pool'){
      const poolMarket=w.markets.find(k=>[report.markets[k]?.pool,report.markets[k]?.swap_scope?.pool,report.markets[k]?.pair_scope?.pool].includes(key));
      if(loadPoolHolders&&poolMarket)nodes.push(btn('Show liquidity providers',()=>showPoolHolders(key,poolMarket,w.label)));
      nodes.push(el('p','This is a liquidity pool address, not an individual wallet. Its routes show observed trades and liquidity movements.','note'));
    }
    if(selectedHolder?.address===key)nodes.push(el('p','Holder rank #'+selectedHolder.rank+' · balance at ledger '+selectedHolder.asset.ledger,'note'));
    if(w.markets.length>1)nodes.push(el('p','Same wallet in '+w.markets.length+' districts: '+w.markets.join(', ')+'. One address, shown as a building in each district (pink crown).','note'));
    for(const m of w.markets){
      const data=report.markets[m],actors=data?.actor_categories;
      const badges=[['providers','Liquidity provider'],['sellers','Observed seller'],['active','Active trader']]
        .filter(([id])=>actors?.[id]?.some(r=>r.wallet===key)).map(x=>x[1]);
      if(badges.length)nodes.push(el('p',m+' · '+badges.join(' · '),'wc-badge'));
      const historic=inspectedExit?.wallet===key&&inspectedExit.market===m?inspectedExit:null,grave=data?.graveyard;
      const b=verifiedBurnFor(data,key,report.ledger_index,historic);
      if(b)nodes.push(el('p','Prometheus Crown · '+b.amount+' '+m+' verified burned'+burnValue(b,data.burn_scope||{quote:grave?.quote})+(b.exhausted?' · burn took balance to zero at ledger '+b.exhausted.ledger:''),'wc-badge'),receiptFor(b.exhausted?.receipt||b.receipt));
      const s=historic||(grave&&grave.ledger===report.ledger_index&&grave.wallets?.find(r=>r.wallet===key));
      if(s){
        const ledger=historic?.checkedLedger??grave.ledger;
        const value=exitAppearance(s,grave?.quote,ledger,historic?.asOf??grave.as_of);
        nodes.push(el('p',m+' · Sold out: '+s.token+' sold for '+s.xrp+' XRP '+(historic?'after fees':'before the network fee')+'. No positive holdings at ledger '+ledger+'. '+ghostText(value,ledger),'note'),receiptFor(s.hash));
      }
    }
    for(const t of salesFor(key))nodes.push(trailButton(t));
    for(const [m,a] of Object.entries(w.assets)){
      const bits=[];if(a.balance)bits.push(a.balance+' '+m+' held'+(a.pinLedger?' at ledger '+a.pinLedger:''));if(Number(a.turnover)>0)bits.push(a.turnover+' XRP observed AMM turnover');if(a.lpEvents)bits.push(a.lpEvents+' LP events');if(a.net!=null)bits.push(a.net.toLocaleString('en-US',{maximumFractionDigits:6})+' XRP net swaps (not profit)');
      nodes.push(el('p',m+': '+(bits.join(' · ')||'tracked')+' · '+marketFreshness(report,m).label,'muted'));
    }
    const position=graph.routes.find(r=>r.kind==='lpHolding'&&r.from===key);
    if(position)nodes.push(btn('LP position · '+amount(position),()=>select(position.id)));
    const out=graph.routes.filter(r=>r.kind!=='lpHolding'&&r.from===key),inn=graph.routes.filter(r=>r.kind!=='lpHolding'&&r.to===key);
    if(out.length){nodes.push(el('p','Outgoing routes')); const ul=el('ul');out.forEach(r=>{const li=el('li');li.append(routeButton(r,'out'));ul.append(li);});nodes.push(ul);}
    if(inn.length){nodes.push(el('p','Incoming routes')); const ul=el('ul');inn.forEach(r=>{const li=el('li');li.append(routeButton(r,'in'));ul.append(li);});nodes.push(ul);}
    if(!out.length&&!inn.length)nodes.push(el('p',market===ALL?'No recorded routes for this wallet.':'No recorded routes in this token filter.','muted'));
    const row=el('div',null,'row');
    if(world){row.append(btn(world.traceSet?'Clear trace':'Trace this wallet',()=>{const on=!world.traceSet;world.trace(on?key:null);traceBtn.setAttribute('aria-pressed',String(on));showWallet(key);}));
    row.append(btn('Jump here',()=>goTo(key)));nodes.push(row);}
    const payments=(report.edges||[]).filter(e=>e.source===key&&Object.hasOwn(report.exchanges||{},e.destination)&&['XRP transfer','Later payment'].includes(e.kind)&&e.unit==='XRP'&&receiptUrl(e.receipt));
    if(payments.length){
      const unique=[...new Map(payments.map(e=>[e.receipt,e])).values()];
      nodes.push(el('p','Observed exchange transfers in this sample. These do not prove sale proceeds or a withdrawal to cash.','muted'));
      for(const e of unique.slice(0,8)){const a=el('a',e.amount+' XRP → '+report.exchanges[e.destination]);a.href=receiptUrl(e.receipt);a.target='_blank';a.rel='noopener noreferrer';nodes.push(a);}
    }
    if(loadPnl&&w.role==='wallet')nodes.splice(3,0,btn('Profit & loss by token',()=>showWalletPnl(key,w.label)),btn('Activation chain P&L',()=>showChainPnl(key,w.label,()=>showWallet(key))));
    const holdings=el('div');
    if(holderMarkets.size&&w.role==='wallet'){nodes.push(holdings);holdings.append(el('p','Checking tracked holdings…','muted'));}
    frame(...nodes);
    if(holdings.isConnected)void loadHolders(new URLSearchParams({view:'wallet',address:key})).then(({data})=>{
      if(closed||isCurrent?.()===false||!holdings.isConnected||selectedWallet()!==key)return;
      if(!data||data.address!==key){holdings.replaceChildren(el('p','Holdings snapshot unavailable.','muted'));return;}
      const items=data.positions||[];
      holdings.replaceChildren(el('p','Tracked holdings · '+items.length+' tokens','wc-badge'));
      const linked=linkedHoldingsReport(report,key,w.label,items);
      if(linked)holdings.append(btn('Show linked buildings',()=>{
        linkedView={...linked,key,label:w.label};
        graph=world?world.setFocus(ALL,linked.report):cityGraph(linked.report,{focus:ALL});
        selected=key;world?.select(key,market!==ALL?market:null);traceBtn.disabled=true;
        showLinkedHoldings();
      }));
      for(const entry of items){
        const jump=btn(entry.balance+' '+entry.market+' · ledger '+entry.ledger,()=>{
          if(!available.has(entry.market))return;
          pick.value=market=entry.market;perspective='links';featured=[key];selectedHolder=null;rebuild();select(key);if(!goTo(key,entry.market))jumpDistrict(entry.market);
        });
        holdings.append(jump);
      }
      holdings.append(el('p',data.indexed+' of '+data.tracked+' tracked markets indexed. Balances are from their listed snapshots.','muted'));
    }).catch(()=>{if(holdings.isConnected)holdings.replaceChildren(el('p','Holdings snapshot unavailable.','muted'));});
  }
  function showPoolHolders(key,poolMarket,label,existing=null){
    const panel=el('div'),back=btn('← Pool',()=>{rebuild();select(key);});
    frame(el('h2','Current LP holders · '+label),el('p',key,'mono'),back,panel);
    if(!existing)panel.append(el('p','Checking the pool’s LP token balances…','muted'));
    const display=(code,data)=>{
      if(closed||isCurrent?.()===false||!panel.isConnected)return;
      const mapped=code===200&&lpPositionMap(report,poolMarket,key,label,data);
      if(!mapped){
        panel.replaceChildren(el('p',code===429?'Pool lookup is busy. Try again shortly.':'No verified LP snapshot available.','muted'),
          btn('Retry',()=>showPoolHolders(key,poolMarket,label)));return;
      }
      if(!existing){
        lpView={key,poolMarket,label,data};
        graph=world?world.setFocus(poolMarket,mapped.report):cityGraph(mapped.report,{focus:poolMarket});
        selected=key;world?.select(key);traceBtn.disabled=true;
      }
      const pair=data.pair?.map(a=>a.label).join(' / '),list=el('ul');
      for(const r of mapped.rows){
        const li=el('li');
        li.append(el('strong',r.balance+' LP tokens'+(Number(r.share_pct)>0?' · '+r.share_pct+'% of issued LP':'')),
          el('div',r.wallet,'mono'));
        if(world&&graph.sites.some(s=>s.key===r.wallet))li.append(btn('Highlight LP wallet',()=>{world.select(r.wallet);goTo(r.wallet,poolMarket);}));
        list.append(li);
      }
      const missing=world?mapped.rows.filter(r=>!graph.sites.some(s=>s.key===r.wallet)).length:0;
      panel.replaceChildren(el('p',(pair?pair+' · ':'')+'Ledger '+data.ledger+' · '+when(data.as_of),'muted'),
        el('p',(data.complete?data.observed_holders+' positive LP-token addresses':data.observed_holders+' addresses observed in a partial scan')+
          ' · '+mapped.rows.length+' largest listed','wc-badge'),
        el('p','Cyan pipes show current LP balances, not deposits or promised earnings. Thicker pipes mean larger positions in this pool. LP tokens can change hands.','note'),
        ...(missing?[el('p',missing+' listed positions could not be placed safely on the map.','muted')]:[]),list);
    };
    if(existing){display(200,existing);return;}
    void loadPoolHolders(key).then(r=>display(r.status,r.data)).catch(()=>display(503,null));
  }
  function showEcoHome(){
    if(!loadEcoRanks||!graph||closed)return;
    if(eco||ranking){rebuild();selected=null;}
    const list=el('ul');
    for(const name of primary){const li=el('li');li.append(btn(name,()=>openEco(name)));list.append(li);}
    frame(el('h2','Ecosystem leaders'),el('p','The BURN ecosystem roster stays here regardless of its market-wide rank. Open a district to see the top 50 holders, top 50 traders by seven-day XRP volume, and receipt-backed movements.','note'),list);
  }
  function openEco(name){
    if(!primary.includes(name)||closed)return;
    if(eco||ranking)rebuild();
    jumpDistrict(name);
    const current={name,asset:null,holders:null,traders:null,status:{holders:0,traders:0},mode:'both',focus:null,district:null,scans:new Map(),scanStatus:new Map()};
    eco=current;selected=null;
    showEcoRows();
    for(const view of ['holders','traders']){
      void Promise.resolve().then(()=>loadEcoRanks(new URLSearchParams({market:name,view}))).catch(()=>({status:503,data:null})).then(({status,data})=>{
        if(closed||eco!==current||isCurrent?.()===false)return;
        if(status===401||status===403)return close();
        current.status[view]=status;
        if(data?.market===name&&Array.isArray(data.rows)){
          const asset=current.asset;
          if(!asset||asset.issuer===data.issuer&&asset.currency===data.currency){
            current.asset={market:name,issuer:data.issuer,currency:data.currency};current[view]=data;
          }
        }
        if(!card.querySelector('[data-eco-ranks]'))return;
        paintEco();showEcoRows();
      });
    }
  }
  function paintEco(focus=null){
    if(!eco?.asset)return;
    const {asset,holders,traders,mode}=eco;
    setWalletHologramScope({...asset,name:asset.market});
    const d=ecoDistrict(report,asset,holders,traders,mode,focus,eco.scans.get(focus));
    eco.district=d;eco.focus=focus;selected=focus;
    graph=world?world.setFocus(asset.market,d.report):cityGraph(d.report,{focus:asset.market});
    world?.select(focus,asset.market);traceBtn.disabled=true;traceBtn.setAttribute('aria-pressed','false');
  }
  function ecoSummary(data,view){
    if(!data)return eco.status[view]===0?'Loading…':'No ranking available.';
    const count=data.rows.length+' ranked '+(view==='holders'?'holder addresses':'trader addresses');
    return count+' · '+(data.source==='validated_ledger'?'validated ledger '+data.ledger+' · '+when(data.as_of):
      (data.stale?'last available indexed snapshot · ':'indexed, fetched ')+when(data.fetched_at));
  }
  function ecoFmt(n){return Number(n).toLocaleString('en-US',{maximumFractionDigits:6});}
  function showEcoRows(){
    if(!eco)return showEcoHome();
    const state=eco,{name,mode,district}=state;
    const wrap=el('div');wrap.dataset.ecoRanks='true';
    const nav=el('div',null,'row');
    nav.append(btn('← Ecosystem',showEcoHome));
    for(const [key,label] of [['both','Both'],['holder','Holders'],['trader','Traders']]){
      const b=btn(label,()=>{if(eco!==state)return;state.mode=key;paintEco();showEcoRows();});b.setAttribute('aria-pressed',String(mode===key));nav.append(b);
    }
    const scope=el('div',null,'row');
    for(const [key,label] of [['holder','Holders'],['trader','Traders'],['both','Both ranks']]){
      const tag=el('span',null,'wc-badge'),chip=el('i',null,'chip');chip.style.background=hex(ECO_COLORS[key]);tag.append(chip,label);scope.append(tag);
    }
    wrap.append(scope,el('p','Holder rank is token balance. Trader rank is the past seven days’ XRP trading volume, not profit. Pool and exchange accounts aren’t people.','note'));
    if(state.holders?.source==='xrpl.to'||state.traders?.source==='xrpl.to')wrap.append(xrpltoCredit());
    if(district?.rows.length)wrap.append(btn('Browse '+district.rows.length+' recorded movements',()=>showEcoMovements()));
    if(['holders','traders'].some(v=>state.status[v]&&(!state[v])))wrap.append(btn('Retry rankings',()=>openEco(name)));
    for(const [key,view,title,rows] of [['holder','holders','Top holders',district?.holders],['trader','traders','Top traders · 7 days',district?.traders]]){
      if(mode!=='both'&&mode!==key)continue;
      const list=el('ul');wrap.append(el('h3',title),el('p',ecoSummary(state[view],view),'muted'),list);
      for(const r of rows||[]){
        const li=el('li'),placed=graph.sites.some(s=>s.key===r.address);
        li.append(btn('#'+r.rank+' · '+(key==='holder'?r.balance+' '+name:ecoFmt(r.volume_xrp)+' XRP · '+r.trades+' trades'),()=>{
          select(r.address);if(placed)goTo(r.address,name);
        }),el('div',r.address+(district.positions.get(r.address)?.holder&&district.positions.get(r.address)?.trader?' · on both lists':''),'mono'));
        if(!placed)li.append(el('div','Listed only; no clear building plot.','muted'));
        list.append(li);
      }
    }
    frame(el('h2',name+' · Ecosystem leaders'),...(state.asset?[el('p',state.asset.issuer+' · '+state.asset.currency,'mono')]:[]),nav,wrap);
  }
  function showEcoWallet(key){
    const {district,name}=eco;
    const r=district?.positions.get(key),w=graph.wallets.get(key);
    const nav=el('div',null,'row');nav.append(btn('← Ranked wallets',()=>{paintEco();showEcoRows();}));
    if(district&&key)nav.append(btn('Focus money flows',()=>focusEcoMovements(key)));
    if(loadPnl&&w?.role==='wallet')nav.append(btn('Profit & loss by token',()=>showWalletPnl(key,key,()=>showEcoWallet(key))));
    frame(el('h2',w?.label||key),el('p',key,'mono'),nav,
      ...(r?.holder?[el('p','#'+r.holder.rank+' holder · '+r.holder.balance+' '+name,'wc-badge')]:[]),
      ...(r?.trader?[el('p','#'+r.trader.rank+' trader · '+ecoFmt(r.trader.volume_xrp)+' XRP over 7 days · '+r.trader.trades+' trades','wc-badge'),xrpltoCredit()]:[]),
      ...(eco.holders?.source==='xrpl.to'&&r?.holder&&!r?.trader?[xrpltoCredit()]:[]),
      el('p','Rank reflects this token only. Use Focus money flows for recorded inbound and outbound ledger receipts.','note'));
  }
  function focusEcoMovements(key){
    const state=eco;
    paintEco(key);
    if(!state?.district.positions.has(key)||state.scans.has(key)||state.scanStatus.get(key)==='loading')return showEcoMovements(key);
    state.scanStatus.set(key,'loading');showEcoMovements(key);
    void Promise.resolve().then(()=>loadEcoRanks(new URLSearchParams({market:state.name,view:'flows',wallet:key}))).catch(()=>({status:503,data:null})).then(({status,data})=>{
      if(closed||eco!==state||isCurrent?.()===false)return;
      if(status===401||status===403)return close();
      state.scanStatus.set(key,status);
      if(data?.wallet===key&&data.market===state.name&&data.issuer===state.asset.issuer&&data.currency===state.asset.currency){
        state.scans.set(key,data);
      }
      if(state.focus!==key||!card.querySelector('[data-eco-movements]'))return;
      paintEco(key);showEcoMovements(key);
    });
  }
  function showEcoMovements(key=null,page=0){
    if(!eco?.district)return showEcoRows();
    const {name,district}=eco;
    const list=el('ul'),nav=el('div',null,'row'),drawn=graph.routes.filter(e=>e.receipt).length;
    nav.append(btn('← Ranked wallets',()=>{paintEco();showEcoRows();}));
    if(key)nav.append(btn('← Wallet',()=>showEcoWallet(key)));
    list.dataset.ecoMovements='true';
    const scan=eco.scans.get(key),status=eco.scanStatus.get(key);
    const scanNote=scan?el('p','Validated ledger '+scan.ledger+' · '+scan.transactions+' recent transactions scanned. '+(scan.reached_boundary?'Reached the seven-day cutoff or end of returned history.':'Scan capped before the end of the seven-day window.')+' Direct payments and clean AMM executions only; ambiguous routes are omitted.','muted'):
      status==='loading'?el('p','Checking this wallet’s recent public ledger receipts…','muted'):
      status?el('p','Recent ledger scan unavailable; showing recorded receipts only.','muted'):null;
    if(status&&status!=='loading'&&!scan)nav.append(btn('Retry ledger scan',()=>focusEcoMovements(key)));
    const size=20,rows=district.rows;
    for(const e of rows.slice(page*size,(page+1)*size)){
      const li=el('li');const a=el('a',e.kind+(e.amount?' · '+e.amount+' '+(e.unit||name):''));
      a.href=receiptUrl(e.receipt);a.target='_blank';a.rel='noopener noreferrer';
      const asName=k=>district.report.exchanges?.[k]?district.report.exchanges[k]+' · '+k:k;
      li.append(a,el('div',asName(e.source)+(e.destination?' → '+asName(e.destination):''),'mono'));
      if(e.time)li.append(el('div',when(e.time),'muted'));
      const route=graph.routes.find(r=>r.receipt===e.receipt&&r.from===e.source&&r.to===e.destination&&r.kind===routeKind(e));
      if(route)li.append(btn('Show arrow',()=>select(route.id)));
      list.append(li);
    }
    if(page>0)nav.append(btn('Previous',()=>showEcoMovements(key,page-1)));
    if((page+1)*size<rows.length)nav.append(btn('Next',()=>showEcoMovements(key,page+1)));
    frame(el('h2',name+' · Recorded money flows'),...(key?[el('p',key,'mono')]:[]),nav,
      el('p',rows.length+' recorded movements · '+drawn+' arrows on the map. Receipt list includes transfers even when there’s no clear plot. This is indexed activity, not complete account history; exchange deposits don’t prove a cash-out.','note'),...(scanNote?[scanNote]:[]),list);
  }
  async function topRead(view,token){
    const q=new URLSearchParams({view});if(token)q.set('token',token);
    try{return await loadTop(q);}catch{return {status:503,data:null};}
  }
  async function showTop(){
    if(!loadTop||closed||!graph)return;
    if(ranking||eco){rebuild();selected=null;}
    const status=el('p','Loading XRPL market ranks…','muted'),list=el('ul');
    frame(el('h2','Top 50 XRPL tokens'),el('p','Open any district to check recent exits and burns. Trust-line tokens indexed by xrpl.to, ranked by reported market cap. XRP itself is not an issued token. Same ticker does not mean same issuer.','note'),xrpltoCredit(),status,list);
    const serial=holderSerial;
    const {status:code,data}=await topRead('tokens');
    if(closed||serial!==holderSerial||isCurrent?.()===false)return;
    if(code===401||code===403)return close();
    if(!data?.tokens?.length){status.replaceChildren(el('p','Ranking temporarily unavailable.'),btn('Retry',showTop));return;}
    status.textContent=(data.stale?'Last available ranking · ':'Ranking fetched ')+when(data.fetched_at);
    for(const a of data.tokens){
      const li=el('li');
      li.append(btn('#'+a.rank+' · '+a.name,()=>showTopToken(a)),el('div',a.issuer+' · '+a.currency,'mono'));list.append(li);
    }
  }
  function paintTop(){
    const {district:d}=ranking;
    setWalletHologramScope(ranking.asset);
    graph=world?world.setFocus(d.market,d.report):cityGraph(d.report,{focus:d.market});
    selected=null;world?.select(null);traceBtn.disabled=true;traceBtn.setAttribute('aria-pressed','false');
  }
  function showTopToken(asset){
    ranking={asset,holders:null,lp:null,holderCode:null,poolCode:null,lifecycle:null,lifecycleCode:null};
    const scope=ranking;scope.district=topDistrict(asset,null,null);paintTop();jumpDistrict(scope.district.market);
    showTopRows();
    for(const [view,field,code] of [['holders','holders','holderCode'],['pool','lp','poolCode']]){
      void topRead(view,asset.id).then(r=>{
        if(closed||ranking!==scope||isCurrent?.()===false)return;
        if(r.status===401||r.status===403)return close();
        scope[code]=r.status;scope[field]=r.data?.token===asset.id?r.data:null;
        if(!card.querySelector('[data-top-rows]'))return;
        syncTop();
      });
    }
  }
  function syncTop(){
    const {asset,holders,lp,lifecycle,historic}=ranking;
    ranking.district=topDistrict(asset,holders,lp,lifecycle,historic);
    paintTop();showTopRows();
  }
  async function readTopLifecycle(){
    const scope=ranking;if(!scope)return;
    scope.lifecycleCode='loading';showTopRows();
    const r=await topRead('lifecycle',scope.asset.id);
    if(closed||ranking!==scope||isCurrent?.()===false)return;
    if(r.status===401||r.status===403)return close();
    scope.lifecycleCode=r.status;
    scope.lifecycle=r.data?.token===scope.asset.id?r.data:null;
    if(card.querySelector('[data-top-rows]'))syncTop();
  }
  function showTopRows(){
    const {asset,holders,lp,holderCode,poolCode,district,lifecycle,lifecycleCode}=ranking;
    const lists=el('div');lists.dataset.topRows='true';
    lists.append(el('p','Taller wallet buildings mark higher holder ranks. Cyan pipes show current LP positions, not transfers or past deposits. Pool and custodial addresses are not individual people.','note'));
    if(lifecycle&&!lifecycle.stale){
      const g=lifecycle.graveyard,b=lifecycle.burn_scope;
      lists.append(el('p','Ledger '+lifecycle.first_ledger+'–'+lifecycle.ledger+' · '+(lifecycle.pool_history_complete?'bounded pool scan':'pool scan partial or unavailable')+' · '+(b?.complete?'bounded burn scan':b?'burn scan partial':'no verified burn scope')+'. Not lifetime coverage.','note'));
      const history=el('ul');
      const wallets=[...new Set([...(g?.wallets||[]),...(b?.burners||[])].map(r=>r.wallet))];
      for(const key of wallets){
        const li=el('li'),hasExit=g?.wallets?.some(r=>r.wallet===key),hasBurn=!!verifiedBurnFor(lifecycle,key,lifecycle.ledger);
        li.append(btn((hasBurn?'Burn monument':hasExit?'Sell-out sinkhole':'Wallet')+' · '+key.slice(0,7)+'…'+key.slice(-5),()=>{select(key);if(graph.sites.some(s=>s.key===key))goTo(key,district.market);}));
        history.append(li);
      }
      if(!wallets.length)history.append(el('li','No qualifying receipts observed in the available scan.','muted'));
      lists.append(history);
    }else if(lifecycleCode==='loading')lists.append(el('p','Checking validated exits and burns…','muted'));
    else if(lifecycleCode)lists.append(el('p','The recent scan is unavailable or stale. No current ghost estimate was shown.','muted'));
    if(!holders)lists.append(el('p',holderCode===null?'Loading largest holders…':'Holder snapshot temporarily unavailable.','muted'));
    else{
      lists.append(el('p',holders.rows.length+' largest indexed balances · '+(holders.stale?'last available · ':'fetched ')+when(holders.fetched_at),'wc-badge'));
      const ul=el('ul');
      for(const r of district.rows){
        const li=el('li'),exists=graph.sites.some(s=>s.key===r.address);
        li.append(btn('#'+r.rank+' · '+r.balance+' '+asset.name,()=>{select(r.address);if(exists)goTo(r.address,district.market);}),
          el('div',r.address+(r.pool_hint?' · indexed AMM address':''),'mono'));
        if(!exists)li.append(el('div','Listed only; no map plot available.','muted'));
        ul.append(li);
      }
      if(!holders.rows.length)ul.append(el('li','No indexed positive balances.','muted'));
      lists.append(ul);
    }
    // Put the AMM button above the holder list so it's visible on phones.
    const nav=el('div',null,'row');nav.append(btn('← Top 50',showTop));
    if(lifecycleCode!=='loading')nav.append(btn(lifecycleCode?'Recheck exits & burns':'Show exits & burns',readTopLifecycle));
    if(district.pool)nav.append(btn('XRP AMM & LP holders',showTopPool));
    const existing=markets.find(m=>report.markets[m]?.issuer===asset.issuer&&report.markets[m]?.currency===asset.currency);
    if(existing)nav.append(btn('Open '+existing+' tracked district',()=>openDistrict(existing)));
    if(!district.pool&&poolCode!==null)nav.append(el('span','No verified XRP AMM snapshot','muted'));
    else if(!district.pool)nav.append(el('span','Checking XRP AMM…','muted'));
    if((holderCode&&holderCode!==200)||(poolCode&&poolCode!==200))nav.append(btn('Retry token',()=>showTopToken(asset)));
    frame(el('h2','#'+asset.rank+' · '+asset.name),el('p',asset.issuer+' · '+asset.currency,'mono'),nav,xrpltoCredit(),lists);
  }
  function showTopWallet(key){
    if(ranking.district.pool===key)return showTopPool();
    const {asset,district,lp,lifecycle,historic}=ranking;
    const holder=district.rows.find(r=>r.address===key),position=lp?.rows?.find(r=>r.wallet===key);
    const nav=el('div',null,'row');nav.append(btn('← Ranked wallets',syncTop));
    if(loadPnl)nav.append(btn('Profit & loss by token',()=>showWalletPnl(key,key,()=>showTopWallet(key))));
    const live=lifecycle&&!lifecycle.stale?lifecycle:null;
    const g=live?.graveyard,history=historic?.wallet===key?historic:null,s=history||g?.wallets?.find(r=>r.wallet===key),b=verifiedBurnFor(live,key,live?.ledger,history);
    const extra=[];
    if(s)extra.push(el('p','Sold out: '+s.token+' '+asset.name+' for '+s.xrp+' XRP '+(history?'after fees. ':'before network fee. ')+ghostText(exitAppearance(s,history?null:g?.quote,history?.checkedLedger??g?.ledger,history?.asOf??g?.as_of),history?.checkedLedger??g?.ledger),'note'),receiptFor(s.hash));
    if(b)extra.push(el('p','Burn monument · '+b.amount+' '+asset.name+' verified burned'+burnValue(b,live?.burn_scope||{quote:g?.quote}),'wc-badge'),receiptFor(b.receipt));
    const later=(live?.movements||[]).filter(e=>e.wallet===key);
    if(later.length){
      extra.push(el('p','Later direct transfers from this address (not proof that the sale proceeds moved).','note'));
      for(const e of later)extra.push(el('div',e.xrp+' XRP → '+e.to,'mono'),receiptFor(e.hash));
    }
    frame(el('h2',asset.name+' · '+(holder?'holder #'+holder.rank:b?'Burn monument':s?'Verified exit':'LP wallet')),el('p',key,'mono'),nav,...extra,
      ...(holder&&!s?[el('p',holder.balance+' '+asset.name+' indexed balance'),xrpltoCredit()]:[]),
      ...(position?[el('p',position.balance+' LP tokens · '+position.share_pct+'% of issued LP · ledger '+lp.ledger,'note')]:[]));
  }
  function showTopPool(){
    const {district,lp}=ranking;
    if(!district.pool||!lp)return showTopRows();
    world?.select(district.pool,district.market);
    const list=el('ul');
    for(const [i,r] of lp.rows.entries()){
      const li=el('li'),pipe=graph.routes.find(v=>v.kind==='lpHolding'&&v.from===r.wallet);
      li.append(el('strong','#'+(i+1)+' · '+r.balance+' LP · '+r.share_pct+'%'),el('div',r.wallet,'mono'));
      if(pipe)li.append(btn('Show cyan pipe',()=>select(pipe.id)));
      list.append(li);
    }
    if(!list.childElementCount)list.append(el('li','No positive LP balances observed.','muted'));
    frame(el('h2',district.label),el('p',district.pool,'mono'),btn('← Ranked wallets',syncTop),
      el('p',((lp.stale?'Last available snapshot · ':'')+(lp.complete?'Largest '+lp.rows.length+' LP positions':'Partial scan: largest '+lp.rows.length+' positions observed'))+' · ledger '+lp.ledger+' · '+when(lp.as_of),'wc-badge'),
      el('p','The map draws up to 12 pipes, sized by LP balance. The list shows up to 50.','note'),list);
  }
  function showLinkedHoldings(){
    if(!linkedView)return showDirectory();
    const {key,label,positions}=linkedView;
    const li=el('ul');
    for(const p of positions){
      const item=el('li');item.append(el('strong',p.market+' · '+p.balance),el('div','Positive balance at ledger '+p.ledger,'muted'));
      const placed=graph.sites.some(s=>s.key===key&&s.market===p.market);
      if(placed&&world)item.append(btn('Jump to '+p.market+' building',()=>{world.select(key,p.market);goTo(key,p.market);}));
      else if(!placed)item.append(el('p','No open building plot here.','muted'));
      li.append(item);
    }
    frame(el('h2','Linked buildings · '+label),el('p',key,'mono'),
      btn('← Back to wallet map',()=>{rebuild();select(key);}),
      el('p','Violet lines connect positive holdings of this exact wallet address. They’re not transfers or shared ownership of different addresses. Balance snapshots may be from different ledgers.','note'),li);
  }
  let portalCache=null,portalReport=null;
  function portalIndex(){
    if(portalReport!==baseReport||!portalCache){
      portalReport=baseReport;
      portalCache=exchangeReceipts(baseReport.edges,baseReport.exchanges||{});
    }
    return portalCache;
  }
  function showPortals(){
    if(linkedView||lpView||ranking||eco)rebuild();
    const index=portalIndex(),list=el('ul');
    for(const g of [...index.groups.values()].sort((a,b)=>a.label.localeCompare(b.label)||a.key.localeCompare(b.key))){
      const li=el('li');li.append(btn(g.label+' · …'+g.key.slice(-6),()=>graph?.wallets.has(g.key)?select(g.key):showExchange(g.key)),el('div',g.key,'mono'),
        el('div',g.into+' XRP in · '+g.out+' XRP out · '+(g.inbound.length+g.outbound.length)+' receipts','muted'));
      list.append(li);
    }
    frame(el('h2','Exchange portals'),
      el('p','One portal per labeled address. Lists all matching direct XRP receipts in the available snapshots, including transfers that do not fit on the 3D map. No off-chain transfers or cash-outs are inferred.','note'),
      ...(index.conflicts?[el('p',index.conflicts+' conflicting receipts excluded.','muted')]:[]),list);
  }
  function showExchange(key){
    const index=portalIndex(),group=index.groups.get(key);
    if(!group)return showPortals();
    const nodes=[el('h2',group.label+' · Exchange portal'),el('p',key,'mono'),btn('← Exchange portals',showPortals),
      el('p','Recorded payments only. Inbound and outbound are independent observations, not paired customer flows. Amounts are not proof of cash-outs.','note')];
    const controls=el('div',null,'row'),list=el('ul'),nav=el('div',null,'row'),note=el('p','','muted');
    const search=el('input');search.type='search';search.maxLength=64;search.placeholder='Wallet, token district or receipt';search.setAttribute('aria-label',search.placeholder);
    for(const ev of ['keydown','keyup'])search.addEventListener(ev,e=>e.stopPropagation());
    let side='in',page=0;const size=12;
    const ins=btn('Into exchange · '+group.into+' XRP',()=>{side='in';page=0;draw();});
    const outs=btn('Out of exchange · '+group.out+' XRP',()=>{side='out';page=0;draw();});
    controls.append(ins,outs);
    const draw=()=>{
      const q=search.value.trim().toLowerCase(),rows=(side==='in'?group.inbound:group.outbound)
        .filter(r=>!q||[r.from,r.to,r.hash,...r.markets].some(v=>v.toLowerCase().includes(q)));
      ins.setAttribute('aria-pressed',String(side==='in'));outs.setAttribute('aria-pressed',String(side==='out'));
      const people=new Set(rows.map(r=>side==='in'?r.from:r.to));
      note.textContent=rows.length+' distinct payments · '+people.size+' counterparty addresses';
      list.replaceChildren();nav.replaceChildren();
      for(const r of rows.slice(page*size,(page+1)*size)){
        const li=el('li'),a=el('a',index.amount(r.value)+' XRP · View receipt');
        a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';
        li.append(a,el('div',r.from+' → '+r.to,'mono'),
          el('div',[when(r.time),[...r.markets].join(', '),r.tag===null?'':'Destination tag '+r.tag].filter(Boolean).join(' · '),'muted'));
        list.append(li);
      }
      if(page>0)nav.append(btn('Previous',()=>{page--;draw();}));
      if((page+1)*size<rows.length)nav.append(btn('Next',()=>{page++;draw();}));
    };
    search.addEventListener('input',()=>{page=0;draw();});
    if(world){
      nodes.push(btn('Jump to this portal',()=>goTo(key)));
      nodes.push(btn(world.traceSet?'Clear highlight':'Highlight exchange routes',()=>{world.trace(world.traceSet?null:key);traceBtn.setAttribute('aria-pressed',String(!!world.traceSet));showExchange(key);}));
    }
    frame(...nodes,controls,search,note,list,nav);draw();
  }
  const categoryTitles={arrivals:'New holdings',diamond:'Diamond Hands',providers:'Liquidity providers',sellers:'Sellers',active:'Chart players',pnl:'Profit & loss',burns:'Prometheus Crowns',grave:'Sell-out sinkholes'};
  function burnValue(r,scope){
    const x=Number(r.amount)*Number(scope?.quote?.xrp_per_token);
    return Number.isFinite(x)&&x>0?' · ≈ '+x.toLocaleString('en-US',{maximumSignificantDigits:5})+' XRP at ledger '+scope.quote.ledger:'';
  }
  function ghostText(value,ledger){
    return value.xrp===null?'No fresh verified XRP quote for the ghost tower.':
      'Ghost value: ≈ '+value.xrp.toLocaleString('en-US',{maximumSignificantDigits:5})+' XRP at ledger '+ledger+
      ' for the final sale’s tokens at the current pool spot price, before slippage. Not proceeds or profit.';
  }
  function plotActors(token,keys,id,keepHistory=false){
    if(!keepHistory)inspectedExit=null;
    market=token;pick.value=token;selected=null;selectedHolder=null;featured=keys.slice(0,15);perspective='links';
    rebuild();
    if(id){select(id);goTo(id);}
    else{
      world?.spotlight?.(featured);
      showDirectory();
    }
  }
  function receiptFor(hash){
    const href=receiptUrl('https://xrpscan.com/tx/'+hash);
    if(!href)return document.createTextNode('');
    const a=el('a','Example ledger receipt ↗');a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  function showCategories(token,kind=''){
    const tabs=el('div',null,'row');
    for(const [k,text] of Object.entries(categoryTitles)){
      if((k==='diamond'||k==='arrivals')&&!holderMarkets.has(token))continue;
      const b=btn(text,()=>showCategories(token,k));b.setAttribute('aria-pressed',String(k===kind));tabs.append(b);
    }
    const nodes=[el('h2',token+' · '+(categoryTitles[kind]||'Wallet categories')),btn('← Wallets',showDirectory),tabs];
    if(!kind){nodes.push(el('p','A wallet can appear in more than one group. Pick a view to see the ledger evidence.','muted'));frame(...nodes);return;}
    const data=report.markets[token],scope=data?.swap_scope,actors=data?.actor_categories;
    const windowText=scope?'Observed ledgers '+scope.first_ledger+'–'+scope.last_ledger+(scope.complete?'':' · partial pool history'):'No verified XRP pool sample yet.';
    const notes={
      providers:'Wallets observed adding liquidity to this token’s XRP pool. A deposit does not show what the wallet still holds.',
      sellers:'Largest observed XRP-pool sellers by gross XRP received, not profit.',
      active:'Wallets with at least three clean XRP-pool swaps in the sampled window, ranked by turnover. A single pool cannot establish arbitrage.',
      pnl:'Estimated P&L for observed buys and sells matched in time order, including transaction fees. Unmatched sales and older holdings have no known cost basis here. This is not total wallet profit.',
    };
    if(kind==='diamond'||kind==='arrivals'){void showHolders(token,0,'',null,kind);return;}
    const burns=data?.burn_scope;
    if(kind==='grave'){
      const g=data?.graveyard&&data.graveyard.ledger===report.ledger_index?data.graveyard:null;
      nodes.push(el('p','A sinkhole marks a verified final sale to zero. Wallets with verified burns keep a burn monument instead. Ordinary transfers don’t count. A ghost tower shows the final sale’s tokens at today’s pool price, not what the seller earned. Open a top trader’s token P&L to check for older exits.','note'));
      if(!g?.wallets?.length){nodes.push(el('p','No verified sell-outs in the current sample.','muted'));frame(...nodes);return;}
      const ul=el('ul');
      for(const r of g.wallets){
        const li=el('li');li.append(btn((verifiedBurnFor(data,r.wallet,g.ledger)?'Burn monument · ':'')+r.token+' '+token+' sold for '+r.xrp+' XRP',()=>plotActors(token,[r.wallet],r.wallet)),el('div',nameOf(r.wallet),'mono'),el('p',ghostText(exitAppearance(r,g.quote,g.ledger,g.as_of),g.ledger),'note'),receiptFor(r.hash));ul.append(li);
      }
      nodes.push(el('p','Holdings checked at ledger '+g.ledger+' · XRP proceeds before the network fee, not profit.','muted'),ul);
      frame(...nodes);return;
    }
    if(kind==='burns'){
      nodes.push(el('p','Only verified direct returns to a black-holed issuer count. Verified burn towers grow with current indicative XRP value. Unpriced burns get a base tower and ember.','note'));
      if(burns){
        nodes.push(el('p','Ledgers '+burns.first+'–'+burns.last+(burns.complete?'':' · partial history back to ledger '+(burns.scanned_from||'not recorded')+'; amounts are lower bounds'),'muted'));
        nodes.push(el('p',burns.quote?'XRP estimates use the reserve-ratio spot price at ledger '+burns.quote.ledger+'. They aren’t proceeds or a price guarantee.':'No verified XRP pool quote; amounts shown in token units only.','muted'));
      }else nodes.push(el('p','No verified issuer-burn history available for this token yet.','muted'));
    }else{
      nodes.push(el('p',notes[kind],'note'),el('p',windowText,'muted'));
    }
    const rows=kind==='burns'?(burns?.burners||[]):kind==='pnl'?[...(actors?.gains||[]),...(actors?.losses||[])]:actors?.[kind]||[];
    if(!rows.length){
      if(kind==='burns'?!!burns:!!actors)nodes.push(el('p','No qualifying records in the sample.','muted'));
      else if(kind!=='burns'&&scope)nodes.push(el('p','Category data has not refreshed yet.','muted'));
      frame(...nodes);return;
    }
    nodes.push(btn('Highlight on map',()=>plotActors(token,rows.map(r=>r.wallet))));
    const ul=el('ul'),max=Math.max(...rows.map(r=>Math.abs(Number(r.pnl)||0)),.000001);
    for(const r of rows){
      const li=el('li');
      const line=kind==='pnl'?(Number(r.pnl)>0?'+':'')+r.pnl+' XRP · '+r.matched+' '+token+' matched':
        kind==='burns'?r.amount+' '+token+' burned'+burnValue(r,burns):
        kind==='providers'?r.count+' LP deposit'+(r.count===1?'':'s'):
        kind==='sellers'?r.xrp+' XRP gross sells · '+r.count+' trades':
        r.xrp+' XRP turnover · '+r.buys+' buys / '+r.sells+' sells';
      li.append(btn(line,()=>plotActors(token,[r.wallet],r.wallet)),el('div',nameOf(r.wallet),'mono'));
      if(kind==='pnl'){
        const bar=el('div',null,'wc-bar'),fill=el('i');bar.setAttribute('aria-hidden','true');
        const width=50*Math.abs(Number(r.pnl)||0)/max;
        fill.style.width=width+'%';fill.style.left=(Number(r.pnl)<0?50-width:50)+'%';
        fill.style.background=Number(r.pnl)<0?'#ff718e':'#6ff0ae';bar.append(fill);li.append(bar);
        if(Number(r.unmatched)>0)li.append(el('div',r.unmatched+' '+token+' sold without matched basis','muted'));
      }
      li.append(receiptFor(r.receipt));ul.append(li);
    }
    nodes.push(ul);frame(...nodes);
  }
  function showTrades(panelMarket){
    const data=report.markets[panelMarket],scope=data?.swap_scope||data?.pair_scope,quote=scope?.quote_name||'XRP',swaps=data?.major_swaps||data?.pair_swaps||[];
    const nodes=[el('h2',panelMarket+' · Major buys & sells'),btn('← Wallets',showDirectory)];
    if(!scope){
      if(data?.leaders?.some(x=>Number(x.bought)>0||Number(x.sold)>0)){
        nodes.push(el('p','Historical wallet totals for observed swaps, not profit or individual trades.','note'));
        for(const [heading,key] of [['Largest buyers','bought'],['Largest sellers','sold']]){
          nodes.push(el('p',heading));
          const ul=el('ul');
          for(const r of data.leaders.filter(x=>Number(x[key])>0).sort((a,b)=>Number(b[key])-Number(a[key])).slice(0,5)){
            const li=el('li',(r.label||r.key)+' · '+r[key]+' XRP total');ul.append(li);
          }
          nodes.push(ul);
        }
      }else nodes.push(el('p','No verified XRP-pool trade snapshot available for this token yet.','muted'));
      frame(...nodes);return;
    }
    if(swaps.length)nodes.push(btn('Show trades on map',()=>{
      selected=null;selectedHolder=null;market=panelMarket;pick.value=market;perspective='trades';rebuild();showDirectory();
    }));
    nodes.push(el('p','Largest clean swaps by '+quote+' size in the observed 24-hour window, '+panelMarket+'/'+quote+' AMM only. Order-book fills, mixed routes and liquidity changes are excluded.','note'),
      el('p','Ledgers '+scope.first_ledger+'–'+scope.last_ledger+(scope.complete?'':' · partial pool history'), 'muted'));
    for(const [heading,side] of [['Largest buys','Buy'],['Largest sells','Sell']]){
      nodes.push(el('p',heading));const ul=el('ul');
      for(const trade of swaps.filter(t=>t.side===side).slice(0,4)){
        const li=el('li',trade.token+' '+panelMarket+' · '+(trade.xrp??trade.quoted)+' '+quote+' · '+when(trade.at));
        li.append(el('div',trade.wallet,'mono'));
        const trail=side==='Sell'&&trailRows.find(t=>t.market===panelMarket&&t.sale.hash===trade.hash);
        if(trail)li.append(trailButton(trail));
        const href=receiptUrl('https://xrpscan.com/tx/'+trade.hash);
        if(href){const a=el('a','Ledger receipt ↗');a.href=href;a.target='_blank';a.rel='noopener noreferrer';li.append(a);}
        ul.append(li);
      }
      if(!ul.childElementCount)ul.append(el('li','No clean swaps observed.','muted'));
      nodes.push(ul);
    }
    frame(...nodes);
  }
  async function showHolders(panelMarket,page=0,q='',ledger=null,view='all',baseline=null){
    if(closed||!holderMarkets.has(panelMarket))return;
    const find=el('input');find.type='search';find.value=q;find.placeholder='Search by wallet address';find.maxLength=35;
    find.setAttribute('aria-label',find.placeholder);
    const search=()=>{const next=find.value.trim();if(/^[a-z0-9]{0,35}$/i.test(next))void showHolders(panelMarket,0,next,null,view);};
    for(const ev of ['keydown','keyup'])find.addEventListener(ev,e=>{e.stopPropagation();if(ev==='keydown'&&e.key==='Enter')search();});
    const nav=el('div',null,'row');
    nav.append(btn(view!=='all'?'← Categories':'← Wallets',view!=='all'?()=>showCategories(panelMarket):showDirectory),find,btn('Search',search));
    const status=el('p','Loading holder snapshot…','muted'),list=el('ul');
    frame(el('h2',panelMarket+' · '+(categoryTitles[view]||'All holders')),nav,
      ...(view==='diamond'?[el('p','Held at both validated checkpoints, at least 30 days apart, with at least 90% of the earlier balance still held. Does not rule out trades between checkpoints.','note')]:view==='arrivals'?[el('p','Wallets first observed entering or re-entering this token’s holder list in the last seven days. This does not mean the XRPL account was newly created.','note')]:[]),status,list);
    const serial=holderSerial,params=new URLSearchParams({market:panelMarket,page,q,view});
    if(ledger!=null)params.set('ledger',ledger);if(baseline!=null)params.set('baseline',baseline);
    try{
      const {status:code,data:d}=await loadHolders(params);
      if(closed||serial!==holderSerial||isCurrent&&!isCurrent())return;
      if(code===409){void showHolders(panelMarket,0,q,null,view);return;}
      if(code===401||code===403){close();return;}
      if(code!==200||!d){status.textContent=view==='diamond'?'No qualifying 30-day checkpoint yet. Newer tokens need more history.':view==='arrivals'?'Waiting for two complete holder scans to compare.':'No complete snapshot available yet. Try again after the next refresh.';return;}
      status.textContent=(q?d.matches+' matches / ':'')+d.total.toLocaleString('en-US')+(view==='arrivals'?' recent holder entries':' positive-balance addresses')+' · ledger '+d.ledger+' · '+when(d.as_of)+(view==='diamond'?' · compared with ledger '+d.baseline_ledger:'');
      for(const r of d.rows){
        const li=el('li');const b=btn('#'+r.rank+' · '+r.balance+' '+panelMarket+' · '+r.address,()=>{
          selectedHolder={...r,market:panelMarket,asset:{issuer:d.issuer,currency:d.currency,ledger:d.ledger}};
          market=panelMarket;pick.value=panelMarket;featured=[];perspective='links';rebuild();select(r.address);goTo(r.address);
        });b.style.overflowWrap='anywhere';li.append(b);if(view==='diamond'&&r.previous)li.append(el('span','Earlier balance: '+r.previous+' '+panelMarket,'muted'));if(view==='arrivals'&&r.appeared_at)li.append(el('span','Entry observed '+when(r.appeared_at)+' · ledger '+r.appeared_ledger,'muted'));list.append(li);
      }
      const next=el('div',null,'row');
      if(d.page>0)next.append(btn('Previous',()=>void showHolders(panelMarket,d.page-1,q,d.ledger,view,d.baseline_ledger)));
      if(d.next)next.append(btn('Next',()=>void showHolders(panelMarket,d.page+1,q,d.ledger,view,d.baseline_ledger)));
      if(next.childElementCount)card.append(next);
    }catch{if(!closed&&serial===holderSerial)status.textContent='Holder snapshot is temporarily unavailable.';}
  }
  async function showChickenActors(page=0,q='',ledger=null){
    if(!loadHolders)return;
    const find=el('input');find.type='search';find.value=q;find.placeholder='Search CHICKEN address';find.maxLength=35;
    find.setAttribute('aria-label',find.placeholder);
    const search=()=>{const next=find.value.trim();if(/^[a-z0-9]{0,35}$/i.test(next))void showChickenActors(0,next);};
    for(const ev of ['keydown','keyup'])find.addEventListener(ev,e=>{e.stopPropagation();if(ev==='keydown'&&e.key==='Enter')search();});
    const status=el('p','Loading observed CHICKEN wallets…','muted'),list=el('ul');
    const nav=el('div',null,'row');nav.append(btn('← CHICKEN',showDirectory),find,btn('Search',search));
    frame(el('h2','CHICKEN · Observed wallets'),nav,
      el('p','Verified pool buys, sells and LP additions, CHICKEN transfers, and first-funding neighbors in the sampled 24 hours. Current holders are listed separately. Funding is not proof of common ownership.','note'),status,list);
    const serial=holderSerial,params=new URLSearchParams({market:'CHICKEN',view:'actors',page,q});
    if(ledger!=null)params.set('ledger',ledger);
    try{
      const {status:code,data:d}=await loadHolders(params);
      if(closed||serial!==holderSerial||isCurrent&&!isCurrent())return;
      if(code===409){void showChickenActors(0,q);return;}
      if(code===401||code===403){close();return;}
      if(code!==200||!d){status.textContent='The observed-wallet snapshot is not available yet.';return;}
      status.textContent=(q?d.matches+' matches / ':'')+d.total+' addresses · ledgers '+d.first_ledger+'–'+d.last_ledger+
        ' · '+(d.pool_complete?'complete window for sampled pool':'partial or unavailable pool history')+
        ' · '+d.wallet_histories_complete+'/'+d.wallets_scanned+' sampled histories complete'+(d.truncated?' · index capped':'');
      const labels={buy:'Pool buy',sell:'Pool sell',lp:'Added liquidity',sent:'Sent CHICKEN',received:'Received CHICKEN',activated:'Was activated',funder:'Activated another wallet'};
      for(const r of d.rows){
        const li=el('li');
        li.append(btn(r.address,()=>{market='CHICKEN';pick.value=market;selectedHolder=null;featured=[r.address];perspective='links';rebuild();select(r.address);goTo(r.address);}));
        for(const [kind,e] of Object.entries(r.roles))if(labels[kind]){
          const line=el('div',labels[kind]+' · ledger '+e.ledger+' · ','muted');line.append(receiptFor(e.hash));li.append(line);
        }
        if(r.funding?.length){
          li.append(btn('Map first-funding links',()=>{
            market='CHICKEN';pick.value=market;selectedHolder=null;featured=[r.address];selected=null;
            chickenFunding=r.funding.filter(e=>receiptUrl('https://xrpscan.com/tx/'+e.hash)).map(e=>({
              market,kind:'Activation',unit:'XRP',source:e.from,destination:e.to,receipt:'https://xrpscan.com/tx/'+e.hash,amount:e.amount,
              time:e.at,detail:'First funding at ledger '+e.ledger+' · not proof of shared ownership',
            }));
            perspective='chicken-funding';rebuild();select(r.address);goTo(r.address);
          }));
        }
        list.append(li);
      }
      const next=el('div',null,'row');
      if(d.page>0)next.append(btn('Previous',()=>void showChickenActors(d.page-1,q,d.last_ledger)));
      if(d.next)next.append(btn('Next',()=>void showChickenActors(d.page+1,q,d.last_ledger)));
      if(next.childElementCount)card.append(next);
    }catch{if(!closed&&serial===holderSerial)status.textContent='The observed-wallet snapshot is temporarily unavailable.';}
  }
  async function showChickenOverlap(){
    if(!loadHolders)return;
    const status=el('p','Comparing complete holder snapshots…','muted'),list=el('ul');
    frame(el('h2','CHICKEN · Also held'),btn('← CHICKEN',showDirectory),
      el('p','Other indexed tokens ranked by the number of CHICKEN holder addresses with a positive balance. Snapshots may be from different ledgers. Unindexed tokens are not included.','note'),status,list);
    const serial=holderSerial;
    try{
      const {status:code,data:d}=await loadHolders(new URLSearchParams({market:'CHICKEN',view:'coholdings'}));
      if(closed||serial!==holderSerial||isCurrent&&!isCurrent())return;
      if(code===401||code===403){close();return;}
      if(code!==200||!d){status.textContent='Waiting for the complete CHICKEN holder snapshot.';return;}
      status.textContent=d.total+' CHICKEN holder addresses at ledger '+d.ledger+' · '+d.indexed+' other token snapshots compared';
      for(const r of d.rows){
        const li=el('li');
        li.append(btn(r.market+' · '+r.holders+' shared holder'+(r.holders===1?'':'s'),()=>void showChickenShared(r.market)),el('div','Balance snapshot ledger '+r.ledger,'muted'));list.append(li);
      }
      if(!list.childElementCount)list.append(el('li','No overlap found in the available snapshots.','muted'));
    }catch{if(!closed&&serial===holderSerial)status.textContent='The co-holdings comparison is temporarily unavailable.';}
  }
  async function showChickenShared(other,page=0,ledger=null,baseline=null){
    const status=el('p','Loading shared holders…','muted'),list=el('ul');
    const nav=el('div',null,'row');nav.append(btn('← Also held',()=>void showChickenOverlap()),btn('Open '+other+' district',()=>openDistrict(other)));
    frame(el('h2','CHICKEN + '+other+' holders'),nav,status,list);
    const params=new URLSearchParams({market:'CHICKEN',view:'coholdings',other,page});
    if(ledger!=null)params.set('ledger',ledger);
    if(baseline!=null)params.set('baseline',baseline);
    const serial=holderSerial;
    try{
      const {status:code,data:d}=await loadHolders(params);
      if(closed||serial!==holderSerial||isCurrent&&!isCurrent())return;
      if(code===409){void showChickenShared(other);return;}
      if(code===401||code===403){close();return;}
      if(code!==200||!d){status.textContent='Shared holder data is unavailable.';return;}
      status.textContent=d.total+' shared addresses · CHICKEN ledger '+d.chicken_ledger+' · '+other+' ledger '+d.ledger;
      for(const r of d.rows){
        const li=el('li');
        li.append(btn(r.balance+' '+other+' · '+r.address,()=>{
          selectedHolder={...r,market:other,asset:{issuer:d.issuer,currency:d.currency,ledger:d.ledger}};
          market=other;pick.value=other;featured=[];perspective='links';rebuild();select(r.address);goTo(r.address);
        }));list.append(li);
      }
      const next=el('div',null,'row');
      if(d.page>0)next.append(btn('Previous',()=>void showChickenShared(other,d.page-1,d.ledger,d.chicken_ledger)));
      if(d.next)next.append(btn('Next',()=>void showChickenShared(other,d.page+1,d.ledger,d.chicken_ledger)));
      if(next.childElementCount)card.append(next);
    }catch{if(!closed&&serial===holderSerial)status.textContent='Shared holder data is temporarily unavailable.';}
  }
  async function showChickenExchanges(destination=null,page=0,ledger=null){
    const status=el('p','Loading matched exchange deposits…','muted'),list=el('ul');
    const nav=el('div',null,'row');nav.append(btn(destination?'← All exchanges':'← CHICKEN',destination?()=>void showChickenExchanges():showDirectory));
    frame(el('h2','CHICKEN · Exchange deposits'),nav,
      el('p','Grouped by exact receiving wallet. These are XRP payments from addresses in this sample, not necessarily sale proceeds. Exchange wallets are shared: recipient customers and cash-outs are unknown.','note'),status,list);
    const params=new URLSearchParams({market:'CHICKEN',view:'exchanges',page});
    if(destination)params.set('destination',destination);
    if(ledger!=null)params.set('ledger',ledger);
    const serial=holderSerial;
    try{
      const {status:code,data:d}=await loadHolders(params);
      if(closed||serial!==holderSerial||isCurrent&&!isCurrent())return;
      if(code===409){void showChickenExchanges(destination);return;}
      if(code===401||code===403){close();return;}
      if(code!==200||!d){status.textContent='Waiting for an exchange deposit snapshot.';return;}
      status.textContent='Sampled ledgers '+d.first_ledger+'–'+d.last_ledger+(d.truncated?' · index capped':'')+' · recognized destinations only';
      if(!destination){
        for(const g of d.groups){
          const li=el('li');li.append(btn(g.exchange+' · '+g.xrp+' XRP · '+g.senders+' distinct senders',()=>void showChickenExchanges(g.destination)),el('div',g.destination+' · '+g.transactions+' deposits','mono'));list.append(li);
        }
        if(!list.childElementCount)list.append(el('li','No payments to a recognized exchange were captured. This does not prove there were none.','muted'));
        return;
      }
      const group=d.groups.find(g=>g.destination===destination);
      if(group)status.append(el('div',group.exchange+' · '+group.xrp+' XRP from '+group.senders+' addresses','mono'));
      if(d.rows.length&&world)nav.append(btn('Map these deposits',()=>{
        market='CHICKEN';pick.value=market;selected=null;selectedHolder=null;featured=[];perspective='chicken-exchange';
        chickenFunding=d.rows.filter(e=>receiptUrl('https://xrpscan.com/tx/'+e.hash)).map(e=>({
          market,kind:'XRP transfer',unit:'XRP',source:e.from,destination:e.to,receipt:'https://xrpscan.com/tx/'+e.hash,amount:e.amount,
          time:e.at,detail:'Observed exchange deposit at ledger '+e.ledger+' · cash-out unknown',
        }));
        rebuild();select(destination);
      }));
      for(const e of d.rows){
        const li=el('li',e.amount+' XRP · '+when(e.at));li.append(el('div',e.from+' → '+e.to,'mono'),receiptFor(e.hash));list.append(li);
      }
      if(d.page>0)nav.append(btn('Previous',()=>void showChickenExchanges(destination,d.page-1,d.last_ledger)));
      if(d.next)nav.append(btn('Next',()=>void showChickenExchanges(destination,d.page+1,d.last_ledger)));
    }catch{if(!closed&&serial===holderSerial)status.textContent='Exchange deposits are temporarily unavailable.';}
  }
  function showRoute(r){
    const head=el('h2');const chip=el('span',null,'chip');chip.style.background=hex(ROUTE_KINDS[r.kind].color);head.append(chip,r.label);
    const from=btn(nameOf(r.from),()=>select(r.from)),to=btn(nameOf(r.to),()=>select(r.to));to.dataset.dest='1';
    const path=el('p');path.append(from,document.createTextNode(r.kind==='lpHolding'?' · holds LP in · ':' → '),to);
    if(r.kind==='lpHolding'){
      frame(head,path,el('p',amount(r)),el('p',r.detail,'muted'),el('p',routeNote(r.kind),'note'),
        btn('← Current LP holders',()=>select(r.to)));
      return;
    }
    const fresh=marketFreshness(report,r.market);
    const nodes=[head,path,el('p',amount(r)+' · '+r.market+' district'),
      el('p',r.time?'Validated '+when(r.time):'Time not recorded in this snapshot','muted'),
      el('p',fresh.label,'muted'),el('p',routeNote(r.kind),'note')];
    if(eco)nodes.push(btn('← Recorded movements',()=>showEcoMovements(eco.focus)));
    if(perspective==='follow'&&activeTrail)nodes.push(btn('Back to this trail',()=>showTrail(activeTrail)));
    if(r.bound)nodes.push(el('p','At least '+r.bound.toLocaleString('en-US')+' XRP traced to the sale (historical dataset).','muted'));
    if(r.detail)nodes.push(el('p',r.detail,'muted'));
    if(r.receipt){const a=el('a','Open verified ledger receipt ↗');a.href=r.receipt;a.target='_blank';a.rel='noopener noreferrer';a.className='wc-receipt';nodes.push(el('p',null)) ;nodes[nodes.length-1].append(a);}
    else nodes.push(el('p','No verified receipt for this route.','muted'));
    const row=el('div',null,'row');row.append(btn((world?'Follow to ':'Show ')+nameOf(r.to),()=>{goTo(r.to,r.market);select(r.to);}));nodes.push(row);
    frame(...nodes);
  }
  function allCoverage(){
    const box=el('div');
    const rows=el('ul');
    box.append(el('h2','Holder coverage'),el('p','These are positive wallet balances at each token’s listed snapshot. Former holders without a recorded movement may be missing.','note'),rows);
    const heading=el('li','Checking holder coverage…','muted');rows.append(heading);
    if(!loadHolders){heading.textContent='Holder snapshots are unavailable.';return box;}
    void loadHolders(new URLSearchParams({view:'coverage'})).then(({data})=>{
      if(closed||isCurrent?.()===false||!box.isConnected)return;
      if(!Array.isArray(data?.markets)){heading.textContent='Holder snapshots are unavailable.';return;}
      rows.replaceChildren();
      for(const r of data.markets){
        if(!available.has(r.market))continue;
        const li=el('li'),b=btn(r.market+(r.holders===null?' · waiting for holder index':' · '+r.holders.toLocaleString()+' holder addresses'),()=>showHolders(r.market));
        b.disabled=r.holders===null;
        li.append(b,el('div',r.ledger?'Ledger '+r.ledger+' · '+when(r.as_of):'No completed snapshot yet.','muted'));
        rows.append(li);
      }
    }).catch(()=>{if(box.isConnected)heading.textContent='Holder snapshots are unavailable.';});
    return box;
  }
  function showAllMovements(){
    if(!allSnapshot)return showDirectory();
    const layer=el('select');layer.setAttribute('aria-label','Movement layer');
    const token=el('select');token.setAttribute('aria-label','Movement token');
    const search=el('input');search.type='search';search.maxLength=70;search.placeholder='Wallet, market or receipt';search.setAttribute('aria-label',search.placeholder);
    const options=(picker,items)=>items.forEach(([v,l])=>{const o=el('option',l);o.value=v;picker.append(o);});
    options(layer,[['','All movement layers'],...['XRP','Tokens','Funding','Trades','Liquidity','Burns','Exchanges'].map(x=>[x,x])]);
    options(token,[['','All tracked tokens'],...markets.map(x=>[x,x])]);
    if(market!==ALL)token.value=market;
    if(token.value&&token.value!==market)token.value='';
    const row=el('div',null,'row');row.append(layer,token,search);
    const note=el('p',null,'muted'),list=el('ul'),nav=el('div',null,'row');
    let page=0;const pageSize=24;
    function draw(){
      const q=search.value.trim().toLowerCase(),kind=layer.value;
      const match=allSnapshot.rows.filter(r=>(!token.value||r.markets.includes(token.value))&&
        (!kind||(kind==='Exchanges'?(Object.hasOwn(report.exchanges||{},r.source)||Object.hasOwn(report.exchanges||{},r.destination)):TRACKING_LAYERS[r.kind]===kind))&&
        (!q||[r.source,r.destination,r.source_name,r.destination_name,r.receipt,...r.markets].some(v=>String(v||'').toLowerCase().includes(q))));
      const chunk=match.slice(page*pageSize,(page+1)*pageSize);
      list.replaceChildren();nav.replaceChildren();
      note.textContent=match.length+' recorded movements'+(match.length?' · '+(page*pageSize+1)+'–'+(page*pageSize+chunk.length):'');
      for(const r of chunk){
        const li=el('li');
        const a=el('a',r.kind+(r.amount&&r.unit?' · '+r.amount+' '+r.unit:''));a.href=r.receipt;a.target='_blank';a.rel='noopener noreferrer';
        const name=k=>report.exchanges?.[k]?report.exchanges[k]+' · '+k:k;
        li.append(a,el('div',name(r.source)+(r.destination?' → '+name(r.destination):''),'mono'),
          el('div',r.markets.join(' · ')+(r.time?' · '+when(r.time):''),'muted'));
        if(r.detail)li.append(el('p',r.detail,'note'));
        list.append(li);
      }
      if(page>0)nav.append(btn('Previous',()=>{page--;draw();}));
      if((page+1)*pageSize<match.length)nav.append(btn('Next',()=>{page++;draw();}));
    }
    const reset=()=>{page=0;draw();};
    layer.addEventListener('change',reset);token.addEventListener('change',reset);search.addEventListener('input',reset);
    for(const e of ['keydown','keyup'])search.addEventListener(e,event=>event.stopPropagation());
    const top=el('div',null,'row');top.append(btn('Wallets & holder coverage',showDirectory));
    frame(el('h2','All tracking'),top,
      el('p','All receipt-backed records in the available snapshots. Most movement feeds are rolling samples, not full ledger history. The map draws fewer routes so it stays usable. Exchange receipts stop at the exchange.','note'),
      row,note,list,nav);draw();
  }
  function showDirectory(){
    if(!graph)return;
    const nodes=[el('h2','Wallets'+(market===ALL?'':' · '+market)),el('p','Tap a wallet building or a route. Activations are funding links, not proof of shared ownership.','muted')];
    const filters=el('div',null,'row');
    if(loadEcoRanks&&primary.length)filters.append(btn(market!==ALL&&preferred.has(market)?'Top holders & traders':'Ecosystem leaders',
      market!==ALL&&preferred.has(market)?()=>openEco(market):showEcoHome));
    const rail=btn('Funding rails only',()=>{perspective=perspective==='funding'?'links':'funding';rebuild();showDirectory();});
    rail.setAttribute('aria-pressed',String(perspective==='funding'));filters.append(rail);
    if(perspective==='trades'){
      filters.append(btn('← Wallet links',()=>{perspective='links';rebuild();showDirectory();}));
      nodes.push(el('p','Green buy: pool → wallet. Pink sell: wallet → pool. Cyan: verified LP deposit, not current LP ownership. Swap arrows follow the token, not the XRP.','note'));
    }
    if(perspective==='chicken-funding'){
      filters.append(btn('← Observed wallets',()=>void showChickenActors()));
      nodes.push(el('p','First-funding links in the CHICKEN sample. The arrows do not identify an owner.','note'));
    }
    if(perspective==='funding')nodes.push(el('p','Gold rail runs from the funding wallet to the wallet it first activated.','note'));
    for(const w of graph.wallets.values())if(w.role==='service'&&graph.routes.some(r=>r.from===w.key||r.to===w.key))filters.append(btn(w.label+' ↗',()=>select(w.key)));
    if(featured.length)filters.append(btn('Clear category highlight',()=>{featured=[];rebuild();showDirectory();}));
    nodes.push(filters);
    if(allMode){
      const head=el('div',null,'row');head.append(btn('All recorded movements',showAllMovements));
      nodes.push(head);
    }
    const holders=el('div',null,'row');
    if(market!==ALL){
      if(canRank(market))holders.append(btn(market+' leaderboards',()=>showDistrictRanks(market)));
      if(market==='CHICKEN'&&loadHolders)holders.append(btn('Observed wallets & funding',()=>void showChickenActors()),btn('Also held by CHICKEN wallets',()=>void showChickenOverlap()),btn('Exchange deposits',()=>void showChickenExchanges()));
      if(holderMarkets.has(market))holders.append(btn('All '+market+' holders',()=>void showHolders(market)));
      holders.append(btn('Major buys & sells',()=>showTrades(market)),btn('Wallet categories',()=>showCategories(market)),
        btn('AMM connections',()=>{perspective='trades';selected=null;featured=[];rebuild();showDirectory();}));
    }
    if(market===ALL&&holderMarkets.size){
      const picker=el('select');picker.setAttribute('aria-label','Token holder directory');
      for(const m of holderMarkets){if(primary.length&&!preferred.has(m))continue;const opt=el('option',m==='XRPyro'?'XRPyro (PYRO)':m);opt.value=m;picker.append(opt);}
      for(const ev of ['keydown','keyup'])picker.addEventListener(ev,e=>e.stopPropagation());
      holders.append(picker,btn('All holders',()=>void showHolders(picker.value)),btn('Major buys & sells',()=>showTrades(picker.value)),btn('Wallet categories',()=>showCategories(picker.value)));
    }
    if(holders.childElementCount)nodes.push(holders);
    if(market!==ALL)nodes.push(el('p',marketFreshness(report,market).label,'muted'));
    const find=el('input');find.type='search';find.placeholder='Find by label or address';find.value=query;find.setAttribute('aria-label',find.placeholder);
    for(const ev of ['keydown','keyup'])find.addEventListener(ev,e=>e.stopPropagation());
    const ul=el('ul');
    const fill=()=>{ul.replaceChildren();const keys=[...new Set(graph.sites.map(s=>s.key))];
      for(const k of keys.filter(k=>!query||k.toLowerCase().includes(query)||nameOf(k).toLowerCase().includes(query)).slice(0,60)){const li=el('li');li.append(btn(nameOf(k)+(graph.wallets.get(k).markets.length>1?' · '+graph.wallets.get(k).markets.length+' districts':''),()=>{select(k);goTo(k);}));ul.append(li);}};
    find.addEventListener('input',()=>{query=find.value.trim().toLowerCase();fill();});fill();
    const unplaced=[...graph.wallets.keys()].filter(k=>!graph.sites.some(s=>s.key===k)).length;
    nodes.push(find,ul);
    if(loadPnl){
      const addressInput=el('input');addressInput.type='search';addressInput.placeholder='XRPL address for token P&L';addressInput.setAttribute('aria-label',addressInput.placeholder);addressInput.maxLength=35;
      const scan=btn('Look up token P&L',()=>{const key=addressInput.value.trim();if(/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(key))showWalletPnl(key,'XRPL wallet');});
      scan.disabled=true;
      addressInput.addEventListener('input',()=>{scan.disabled=!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(addressInput.value.trim());});
      for(const type of ['keydown','keyup'])addressInput.addEventListener(type,e=>{e.stopPropagation();if(type==='keydown'&&e.key==='Enter'&&!scan.disabled)scan.click();});
      const lookup=el('div',null,'row');lookup.append(addressInput,scan);nodes.splice(nodes.indexOf(find),0,lookup);
    }
    if(unplaced)nodes.push(el('p',unplaced+' tracked wallets have no free building plot here and are listed only in their routes.','muted'));
    if(allMode)nodes.splice(2,0,allCoverage());
    for(const token of archives.keys())nodes.splice(2,0,btn(token+' · Imported ledger history',()=>showLedgerArchive(token)));
    frame(...nodes);
  }
  // Use the same movement-preserving arrival for a specific building.
  function goTo(key,m){
    if(!world)return false;
    const s=graph.sites.find(x=>x.key===key&&(!m||x.market===m))||graph.sites.find(x=>x.key===key);
    return !!s&&!!city.jumpWalletDistrict?.({x:s.x,z:s.z,inner:s.size+2.2,outer:s.size+26});
  }
  // ---- world ----
  // ?walletcity=list: kill switch for the 3D layer (cards and receipts only; the City and its AMM rails stay untouched).
  const listOnly=new URLSearchParams(location.search).get('walletcity')==='list';
  const ready=(async()=>{
    try{
      if(listOnly)throw Error('list mode');
      world=createWalletWorld(city,{onSelect:(id,hit)=>select(id,hit),onDistrict:loadDistrictRanks?showDistrictRanks:undefined,launchByIssue});
      graph=await world.open(reportForFocus(report,market),market);
      if(closed){world.close();return;}
      if(!phone)showDirectory();
    }catch{
      world?.close();world=null;graph=cityGraph(reportForFocus(report,market),{focus:market});
      traceBtn.hidden=true;
      showDirectory();
      card.insertBefore(el('p',listOnly?'List view (3D wallet layer off).':'3D is unavailable right now. Tracked wallets and routes are listed below.','muted'),card.children[2]);
    }
  })();
  const check=setInterval(()=>{if((isCurrent&&!isCurrent())||blocked())close();},1000);
  const onHide=()=>close();addEventListener('pagehide',onHide,{once:true});
  function close(){
    if(closed)return;closed=true;setWalletHologramScope(null,false);clearInterval(check);removeEventListener('pagehide',onHide);
    world?.close();world=null;graph=null;
    hud.remove();card.remove();style.remove();document.body.classList.remove('wallet-city-on');
    onClose?.();
  }
  if(/[?&]debug=1(&|$)/.test(location.search)){
    // Test hook (debug only): drives the same UI paths a tap would. Cleared on close.
    window.__walletCity={ready,get graph(){return graph;},get world(){return world;},select,goTo,close,
      state:()=>({open:!closed,selected,market,routes:graph?.routes.length||0,sites:graph?.sites.length||0,trace:!!world?.traceSet}),
      siteScreen:key=>{const s=graph?.sites.find(x=>x.key===key);return s&&world?{...world.screenOf(s.x,s.h*.5,s.z),site:s}:null;}};
    const done=()=>{if(window.__walletCity?.close===close)delete window.__walletCity;};
    const prev=onClose;onClose=()=>{done();prev?.();};
  }
  return close;
}
