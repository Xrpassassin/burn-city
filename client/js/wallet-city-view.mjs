// More → Wallet City: BURN City's own world with a private, client-local wallet layer.
// The report arrives only from the signed, allowlisted /api/wallet-city/report request (wallet-city-entry.mjs)
// and lives in this closure; it is never written to storage, presence, chat or the public scene graph
// beyond the local layer that close() removes. Leaving, signing out or switching wallet restores the city.
import {ALL,ROUTE_KINDS,routeNote,marketFreshness,cityGraph} from './wallet-city-core.mjs';
import {createWalletWorld} from './wallet-city-world.mjs';

const css=`
.wcity-hud{position:fixed;z-index:58;left:16px;top:calc(env(safe-area-inset-top) + 238px);width:300px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:flex-start;padding:6px 8px;border-radius:12px;background:#0d1626e8;border:1px solid #3b5576;color:#eef5ff;font:13px/1.25 system-ui,sans-serif;box-shadow:0 6px 24px #0008}
.wcity-hud b{font-size:14px;letter-spacing:.02em;color:#bfe0ff}
.wcity-hud button,.wcity-hud select,.wcity-card button,.wcity-card input{font:inherit;color:inherit;background:#1b2c45;border:1px solid #4a6587;border-radius:8px;padding:5px 9px;min-height:34px;cursor:pointer}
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
.wcity-card .row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.wc-tags{position:fixed;inset:0;pointer-events:none;z-index:57;overflow:hidden}
.wc-tags span{position:absolute;left:0;top:0;white-space:nowrap;font:11px/1.2 system-ui,sans-serif;padding:2px 6px;border-radius:6px;background:#0c1424d0;color:#e6f1ff}
.wc-tags span.d{color:#ffe1b5;font-weight:700;font-size:12px}.wc-tags span.shared{border:1px solid #ff7ae0}.wc-tags span.sel{background:#4a1f45;border:1px solid #ff9be9}
body.wallet-city-on #labels .lockLbl{visibility:hidden}
@media(max-width:740px){.wcity-hud{left:8px;width:auto;max-width:calc(100vw - 150px);top:calc(env(safe-area-inset-top) + 108px);font-size:12px;gap:4px;padding:4px 5px;flex-wrap:nowrap}
 .wcity-hud b,.wcity-hud .wc-legend,.wcity-hud .muted{display:none}
 .wcity-hud button,.wcity-hud select{min-height:32px;padding:3px 6px;white-space:nowrap}.wcity-hud select{max-width:96px}
 .wcity-card{left:8px;right:8px;width:auto;top:auto;bottom:calc(env(safe-area-inset-bottom) + 178px);max-height:30dvh}}
`;
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
const btn=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',e=>{e.stopPropagation();fn(e);});return b;};
const hex=n=>'#'+n.toString(16).padStart(6,'0');
const when=iso=>{const d=new Date(iso);return isNaN(d)?'':d.toLocaleString();};
const amount=r=>r.raw?(Number(r.raw).toLocaleString('en-US',{maximumFractionDigits:8})+' '+r.unit):'amount not recorded';
const blocked=()=>!!(window.__burnTowerOpen||window.__estatesIslandLive?.active||window.__boat?.active||window.__wildsTravelLocked?.());

export function openWalletCity(report,{onClose,isCurrent}={}){
  const city=window.__city;
  if(!city?.S||!city?.R||blocked())throw Error('BURN City is busy');
  const style=el('style',css);document.head.append(style);
  const hud=el('div',null,'wcity-hud');hud.setAttribute('role','region');hud.setAttribute('aria-label','Wallet City');hud.id='walletCityHud';
  const card=el('aside',null,'wcity-card');card.hidden=true;card.id='walletCityCard';card.setAttribute('aria-live','polite');
  document.body.append(hud,card);document.body.classList.add('wallet-city-on');
  let closed=false,selected=null,world=null,graph=null,market=ALL,query='';
  const markets=Object.keys(report.markets||{}).slice(0,12);
  // ---- HUD ----
  const title=el('b','Wallet City');
  const pick=el('select');pick.setAttribute('aria-label','Filter by token');
  for(const m of [ALL,...markets]){const o=el('option',m===ALL?'All tokens':m+' · '+marketFreshness(report,m).state);o.value=m;pick.append(o);}
  const phone=matchMedia('(max-width:740px)').matches;
  const traceBtn=btn(phone?'Trace':'Trace wallet',()=>{if(!selectedWallet()||!world)return;const on=!world.traceSet;world.trace(on?selectedWallet():null);traceBtn.setAttribute('aria-pressed',String(on));if(selected)showSelected();});
  traceBtn.disabled=true;traceBtn.setAttribute('aria-pressed','false');
  const dirBtn=btn(phone?'List':'Wallets',()=>{selected=null;world?.select(null);showDirectory();});
  const back=btn(phone?'✕ Exit':'← BURN City',()=>close());back.setAttribute('aria-label','Leave Wallet City');back.id='walletCityExit';
  const legend=el('div',null,'wc-legend');
  for(const k of ['xrp','token','activation','proceeds','liquidity']){const s=el('span');const i=el('i');i.style.background=hex(ROUTE_KINDS[k].color);i.style.color=hex(ROUTE_KINDS[k].color);if(k==='activation')i.className='dash';s.append(i,ROUTE_KINDS[k].name);legend.append(s);}
  {const s=el('span');const i=el('i');i.style.background='#ff7ae0';s.append(i,'same wallet in several districts');legend.append(s);}
  const asOf=report.as_of?el('span',(report.refresh_source==='validated_hourly'?'Refreshed ':'Snapshot ')+when(report.as_of),'muted'):null;
  hud.append(title,pick,traceBtn,dirBtn,back);if(asOf){asOf.style.fontSize='11px';hud.append(asOf);}hud.append(legend);
  pick.addEventListener('change',()=>{market=pick.value;selected=null;traceBtn.setAttribute('aria-pressed','false');graph=world?world.setFocus(market):cityGraph(report,{focus:market});showDirectory();});
  for(const ev of ['keydown','keyup'])pick.addEventListener(ev,e=>e.stopPropagation());
  // ---- selection ----
  const selectedWallet=()=>selected&&!selected.startsWith('route:')?selected:null;
  function select(id){selected=id;world?.select(id);traceBtn.disabled=!selectedWallet();showSelected();}
  function showSelected(){
    if(!selected)return showDirectory();
    if(selected.startsWith('route:')){const r=graph.routes.find(x=>x.id===selected);return r?showRoute(r):showDirectory();}
    showWallet(selected);
  }
  function frame(...nodes){
    const x=btn('×',()=>{card.hidden=true;selected=null;world?.select(null);traceBtn.disabled=true;},'x');x.setAttribute('aria-label','Close');
    card.replaceChildren(x,...nodes);card.hidden=false;
  }
  const nameOf=key=>graph?.wallets.get(key)?.label||key;
  function routeButton(r,dir){
    const other=dir==='out'?r.to:r.from;
    const b=btn((dir==='out'?'→ ':'← ')+nameOf(other)+' · '+amount(r)+' · '+r.label,()=>select(r.id));
    b.style.borderLeft='4px solid '+hex(ROUTE_KINDS[r.kind].color);b.dataset.route=r.id;b.dataset.dir=dir;return b;
  }
  function showWallet(key){
    const w=graph.wallets.get(key);if(!w)return showDirectory();
    const nodes=[el('h2',w.label),el('p',key,'mono'),el('p',w.role==='issuer'?'Token issuer':w.role==='service'?'Service or exchange wallet (by its recorded name)':'Wallet','muted')];
    if(w.markets.length>1)nodes.push(el('p','Same wallet in '+w.markets.length+' districts: '+w.markets.join(', ')+'. One address, shown as a building in each district (pink crown).','note'));
    for(const [m,a] of Object.entries(w.assets)){
      const bits=[];if(a.balance)bits.push(a.balance+' '+m+' held');if(Number(a.turnover)>0)bits.push(a.turnover+' XRP observed AMM turnover');if(a.lpEvents)bits.push(a.lpEvents+' LP events');if(a.net!=null)bits.push(a.net.toLocaleString('en-US',{maximumFractionDigits:6})+' XRP net swaps (not profit)');
      nodes.push(el('p',m+': '+(bits.join(' · ')||'tracked')+' · '+marketFreshness(report,m).label,'muted'));
    }
    const out=graph.routes.filter(r=>r.from===key),inn=graph.routes.filter(r=>r.to===key);
    if(out.length){nodes.push(el('p','Outgoing routes')); const ul=el('ul');out.forEach(r=>{const li=el('li');li.append(routeButton(r,'out'));ul.append(li);});nodes.push(ul);}
    if(inn.length){nodes.push(el('p','Incoming routes')); const ul=el('ul');inn.forEach(r=>{const li=el('li');li.append(routeButton(r,'in'));ul.append(li);});nodes.push(ul);}
    if(!out.length&&!inn.length)nodes.push(el('p',market===ALL?'No recorded routes for this wallet.':'No recorded routes in this token filter.','muted'));
    const row=el('div',null,'row');
    if(world){row.append(btn(world.traceSet?'Clear trace':'Trace this wallet',()=>{const on=!world.traceSet;world.trace(on?key:null);traceBtn.setAttribute('aria-pressed',String(on));showWallet(key);}));
    row.append(btn('Walk here',()=>goTo(key)));nodes.push(row);}
    frame(...nodes);
  }
  function showRoute(r){
    const head=el('h2');const chip=el('span',null,'chip');chip.style.background=hex(ROUTE_KINDS[r.kind].color);head.append(chip,r.label);
    const from=btn(nameOf(r.from),()=>select(r.from)),to=btn(nameOf(r.to),()=>select(r.to));to.dataset.dest='1';
    const path=el('p');path.append(from,document.createTextNode(' → '),to);
    const fresh=marketFreshness(report,r.market);
    const nodes=[head,path,el('p',amount(r)+' · '+r.market+' district'),
      el('p',r.time?'Validated '+when(r.time):'Time not recorded in this snapshot','muted'),
      el('p',fresh.label,'muted'),el('p',routeNote(r.kind),'note')];
    if(r.bound)nodes.push(el('p','At least '+r.bound.toLocaleString('en-US')+' XRP traced to the sale (historical dataset).','muted'));
    if(r.detail)nodes.push(el('p',r.detail,'muted'));
    if(r.receipt){const a=el('a','Open verified ledger receipt ↗');a.href=r.receipt;a.target='_blank';a.rel='noopener noreferrer';a.className='wc-receipt';nodes.push(el('p',null)) ;nodes[nodes.length-1].append(a);}
    else nodes.push(el('p','No verified receipt for this route.','muted'));
    const row=el('div',null,'row');row.append(btn((world?'Follow to ':'Show ')+nameOf(r.to),()=>{goTo(r.to,r.market);select(r.to);}));nodes.push(row);
    frame(...nodes);
  }
  function showDirectory(){
    if(!graph)return;
    const nodes=[el('h2','Wallets'+(market===ALL?'':' · '+market)),el('p','Tap a wallet building or a route. Activations are funding links, not proof of shared ownership.','muted')];
    if(market!==ALL)nodes.push(el('p',marketFreshness(report,market).label,'muted'));
    const find=el('input');find.type='search';find.placeholder='Find by label or address';find.value=query;find.setAttribute('aria-label',find.placeholder);
    for(const ev of ['keydown','keyup'])find.addEventListener(ev,e=>e.stopPropagation());
    const ul=el('ul');
    const fill=()=>{ul.replaceChildren();const keys=[...new Set(graph.sites.map(s=>s.key))];
      for(const k of keys.filter(k=>!query||k.toLowerCase().includes(query)||nameOf(k).toLowerCase().includes(query)).slice(0,60)){const li=el('li');li.append(btn(nameOf(k)+(graph.wallets.get(k).markets.length>1?' · '+graph.wallets.get(k).markets.length+' districts':''),()=>{select(k);goTo(k);}));ul.append(li);}};
    find.addEventListener('input',()=>{query=find.value.trim().toLowerCase();fill();});fill();
    const unplaced=[...graph.wallets.keys()].filter(k=>!graph.sites.some(s=>s.key===k)).length;
    nodes.push(find,ul);if(unplaced)nodes.push(el('p',unplaced+' tracked wallets have no free building plot here and are listed only in their routes.','muted'));
    frame(...nodes);
  }
  // Stand the player next to a wallet building (in its district for that token when there is one).
  function goTo(key,m){
    if(!world)return;const s=graph.sites.find(x=>x.key===key&&(!m||x.market===m))||graph.sites.find(x=>x.key===key);if(!s||!city.P)return;
    const exp=document.querySelector('#btns [data-m="explore"]');if(exp&&city.getMode?.()!=='explore')exp.click();
    for(let i=0;i<12;i++){const a=i/12*Math.PI*2,x=s.x+Math.cos(a)*(s.size+2.2),z=s.z+Math.sin(a)*(s.size+2.2);
      if(city.colliders.every(c=>Math.hypot(c.x-x,c.z-z)>c.r+.6)){city.P.pos.set(x,0,z);if(city.P.vel)city.P.vel.set(0,0,0);if(city.avatar)city.avatar.rotation.y=Math.atan2(-(s.x-x),-(s.z-z));break;}}
  }
  // ---- world ----
  // ?walletcity=list: kill switch for the 3D layer (cards and receipts only; the City and its AMM rails stay untouched).
  const listOnly=new URLSearchParams(location.search).get('walletcity')==='list';
  const ready=(async()=>{
    try{
      if(listOnly)throw Error('list mode');
      world=createWalletWorld(city,{onSelect:id=>select(id)});
      graph=await world.open(report,market);
      if(closed){world.close();return;}
      const exp=document.querySelector('#btns [data-m="explore"]');if(exp&&city.getMode?.()!=='explore')exp.click();
      if(!phone)showDirectory();
    }catch{
      world?.close();world=null;graph=cityGraph(report,{focus:market});
      traceBtn.hidden=true;
      showDirectory();
      card.insertBefore(el('p',listOnly?'List view (3D wallet layer off).':'3D is unavailable right now. Tracked wallets and routes are listed below.','muted'),card.children[2]);
    }
  })();
  const check=setInterval(()=>{if((isCurrent&&!isCurrent())||blocked())close();},1000);
  const onHide=()=>close();addEventListener('pagehide',onHide,{once:true});
  function close(){
    if(closed)return;closed=true;clearInterval(check);removeEventListener('pagehide',onHide);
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
