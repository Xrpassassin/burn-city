import * as THREE from 'three';
import {trustedServer,DEFAULT_SERVER} from './trusted-server.mjs';

const BURN=Object.freeze({name:'BURN',issuer:'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd',currency:'4255524E00000000000000000000000000000000'});
const FACES=Object.freeze([
 {id:'hour',title:'HOURLY',window:'Last hour',color:'#78f9e1',count:12},
 {id:'day',title:'DAILY',window:'Last 24 hours',color:'#f9ac68',count:24},
 {id:'week',title:'WEEKLY',window:'Last 7 days',color:'#c6acff',count:7}
]);
const NATIVE=Object.freeze({xrpl:'XRP',solana:'SOL',sui:'SUI',ethereum:'ETH',base:'ETH'});
const nativeAsset=city=>Object.hasOwn(NATIVE,city)?{name:NATIVE[city],city}:null;
const quoteOf=a=>a?.city?'USD':'XRP';
const sourceOf=a=>a?.city?'Coinbase Exchange':'xrpl.to';
const key=a=>a?.city?'native:'+a.city:a?.issuer+'-'+a?.currency;
const valid=a=>a?.city?nativeAsset(a.city)?.name===a.name:typeof a?.name==='string'&&typeof a.issuer==='string'&&/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a.issuer)&&
 typeof a.currency==='string'&&/^(?:[!-~]{3}|[0-9A-F]{40})$/.test(a.currency)&&a.currency!=='XRP';
const format=n=>typeof n==='number'&&Number.isFinite(n)&&n>0?(n<0.0001||n>=100000?n.toExponential(3):Number(n.toPrecision(6)).toLocaleString('en-US',{maximumSignificantDigits:6})):'—';
const time=t=>Number.isFinite(t)?new Date(t).toISOString().slice(11,16)+' UTC':'—';
const safeTitle=s=>String(s||'').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,27);
const NOW=()=>Date.now();
let walletScope=null,notify=()=>{},openPanel=()=>{};
export function setWalletHologramScope(asset,active=true){walletScope=active?(valid(asset)?asset:BURN):null;notify();}
export function openMarketHologram(){openPanel();}
function fromCity(c){
 const city=window.__cityScene;
 if(city&&city!=='xrpl'&&nativeAsset(city))return nativeAsset(city);
 const n=window.__infoU?.node;
 if(n?.key&&c?.E?.nodes?.some(x=>x.key===n.key)){
  const m=/^(r[1-9A-HJ-NP-Za-km-z]{24,34})-(.+)$/.exec(n.key);
  if(m){const a={name:n.name,issuer:m[1],currency:m[2]};if(valid(a))return a;}
 }
 return nativeAsset('xrpl');
}
export function candleSeries(raw,face,expectedQuote='XRP'){
 if(!raw||raw.quote!==expectedQuote)return [];
 const xs=raw.series?.[face.id]?.bars;
 if(!Array.isArray(xs)||xs.length!==face.count)return [];
 return xs.map(r=>Array.isArray(r)&&r.length===6&&r.every(Number.isFinite)&&r[3]>0&&r[2]>=Math.max(r[1],r[4])&&r[3]<=Math.min(r[1],r[4])&&r[5]>=0?r:null);
}
function draw(canvas,face,asset,data,status,quote){
 const g=canvas.getContext('2d'), w=canvas.width,h=canvas.height;
 if(!g)return;
 const bar=candleSeries(data,face,quoteOf(asset)), valid=bar.filter(Boolean);
 g.clearRect(0,0,w,h);
 g.fillStyle='#071327';g.fillRect(5,5,w-10,h-10);
 g.strokeStyle=face.color;g.lineWidth=4;g.strokeRect(6,6,w-12,h-12);
 g.textBaseline='middle';g.font='700 25px system-ui';g.fillStyle=face.color;g.fillText(face.title+' · '+face.window,20,31,w-40);
 g.fillStyle='#edf7ff';g.font='700 34px system-ui';g.fillText(safeTitle(asset.name)+' / '+quoteOf(asset),20,68,w-40);
 if(quote){
  g.textAlign='right';g.font='600 16px system-ui';g.fillStyle='#b0e9de';
  g.fillText('City quote '+format(quote.value)+' XRP',w-20,69,Math.floor(w*.44));g.textAlign='left';
 }
 const L=84,R=w-20,T=105,B=h-52;
 if(valid.length){
  const min=Math.min(...valid.map(x=>x[3])),max=Math.max(...valid.map(x=>x[2]));
  const pad=Math.max((max-min)*.09, max*1e-5),y=v=>B-(v-min+pad)/(max-min+pad*2)*(B-T);
  g.font='15px ui-monospace,monospace';g.fillStyle='#b7cde9';g.fillText(format(max),17,T+4,64);g.fillText(format(min),17,B-3,64);
  for(let i=0;i<=4;i++){const gy=T+(B-T)*i/4;g.strokeStyle='#203650';g.lineWidth=1;g.beginPath();g.moveTo(L,gy);g.lineTo(R,gy);g.stroke();}
  const cell=(R-L)/bar.length;
  for(let i=0;i<bar.length;i++){
   const row=bar[i];if(!row)continue;
   const [,o,hi,lo,c,v]=row,x=L+(i+.5)*cell,up=c>=o;
   g.strokeStyle=g.fillStyle=v===0?'#8198b1':up?'#62efae':'#ff868f';g.lineWidth=1.5;
   g.beginPath();g.moveTo(x,y(hi));g.lineTo(x,y(lo));g.stroke();
   const half=Math.min(cell*.28,11);
   g.fillRect(x-half,Math.min(y(o),y(c)),half*2,Math.max(2,Math.abs(y(o)-y(c))));
  }
  g.fillStyle='#bacce1';g.font='15px system-ui';g.fillText( face.id==='week'?'7 days ago':face.id==='day'?'24h ago':'60m ago',L,B+17);
  g.textAlign='right';g.fillText('Latest',R,B+17);g.textAlign='left';
 }else{
  g.font='500 21px system-ui';g.fillStyle='#cfe0f6';g.fillText(status||'No observed price bars in this window.',20,(T+B)/2,w-40);
 }
 g.fillStyle='#bed1e8';g.font='14px system-ui';
 const stamp=data?.last_trade_bucket?time(data.last_trade_bucket):'no trade recorded';
 const footer=valid.length?(status?status+' · ':'')+'Last trade bar '+stamp+' · Data by '+sourceOf(asset):'Data by '+sourceOf(asset);
 g.fillText(footer,20,h-17,w-40);
}
const el=(tag,txt)=>{
 const d=document.createElement(tag);if(txt)d.textContent=txt;return d;
};
export function installMarketHologram({menu,opener,closeMenu,read=defaultRead,now=NOW}={}){
 if(new URLSearchParams(location.search).get('hologram')==='0')return ()=>{};
 let selected=0,visible=true,modal=null,scene=null,group=null,panels=[],scope=BURN,shownKey='',next=0,ctrl=null,data=null,status='',epoch=0,quote=null,probeAt=0,rotateAt=0;
 let disposed=false;
 try{visible=localStorage.getItem('bc.chart-hologram')!=='off';}catch{}
 const menuButton=el('button','◈');menuButton.id='marketHologramBtn';menuButton.type='button';menuButton.dataset.l='Market Hologram';
 menuButton.setAttribute('role','menuitem');menuButton.setAttribute('aria-label','Market Hologram');
 const canvases=FACES.map(()=>Object.assign(el('canvas'),{width:640,height:360}));
 const mini=el('canvas');mini.width=640;mini.height=360;mini.setAttribute('aria-label','Selected price chart');
 const baseStyle={color:'#e7f6ff',background:'#101f36',border:'1px solid #6896bd',borderRadius:'8px',minHeight:'36px',padding:'5px 9px',font:'inherit'};
 const metrics=el('p'), credit=el('a');
 credit.target='_blank';credit.rel='noopener noreferrer';credit.style.color='#9ae5ff';
 const choose=[];
 function repaint(){
  FACES.forEach((f,i)=>{draw(canvases[i],f,scope,data,status,quote);if(panels[i])panels[i].texture.needsUpdate=true;});
  if(modal){
   draw(mini,FACES[selected],scope,data,status,quote);
   metrics.textContent=safeTitle(scope.name)+' / '+quoteOf(scope)+' · Last indexed close '+format(data?.last_close)+
    (data?.fetched_at?' · Fetched '+time(data.fetched_at):'')+(data?.stale?' · Cached snapshot':'')+(quote?' · City quote '+format(quote.value)+' XRP':'')+(status?' · '+status:'');
   credit.textContent='Data by '+sourceOf(scope);credit.href=scope.city?'https://exchange.coinbase.com':'https://xrpl.to';
   choose.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
  }
 }
 function removeWorld(){
  if(!group)return;
  group.removeFromParent();for(const {mesh,texture} of panels){mesh.geometry.dispose();mesh.material.dispose();texture.dispose();}
  panels=[];group=null;scene=null;
 }
 function makeWorld(c){
  removeWorld();scene=c.S;group=new THREE.Group();group.name='Personal market chart hologram';
  group.frustumCulled=false;
  const phone=c.MOBILE||matchMedia('(max-width:740px)').matches,width=phone?2.7:4.25,height=width*360/640;
  for(let i=0;i<FACES.length;i++){
   const angle=i*Math.PI*2/3,radius=width/(2*Math.sqrt(3));
   const texture=new THREE.CanvasTexture(canvases[i]);texture.colorSpace=THREE.SRGBColorSpace;texture.minFilter=THREE.LinearFilter;texture.generateMipmaps=false;
   const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,opacity:.92,depthWrite:false,toneMapped:false,fog:false});
   const mesh=new THREE.Mesh(new THREE.PlaneGeometry(width,height),material);
   mesh.position.set(Math.sin(angle)*radius,0,Math.cos(angle)*radius);mesh.rotation.y=angle;
   mesh.name=FACES[i].title+' price face';mesh.raycast=()=>{};group.add(mesh);panels.push({mesh,texture});
  }
  group.visible=false;scene.add(group);repaint();
 }
 function refresh(){
  const last=now(),current=key(scope);
  if(ctrl||last<next||!valid(scope)||document.hidden)return;
  const a=scope, serial=epoch, controller=ctrl=new AbortController();
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]);
  next=last+600000;
  void Promise.resolve().then(()=>read(a,signal)).then(result=>{
   if(disposed||serial!==epoch||current!==key(scope)||signal.aborted)return;
   if(!result||result.quote!==quoteOf(a)||(a.city?(result.city!==a.city||result.name!==a.name):(result.issuer!==a.issuer||result.currency!==a.currency)))throw Error('price_unavailable');
   data=result;
   status=result.latest_bucket==null?'No price history':result.stale||now()-result.fetched_at>600000||now()-result.latest_bucket>900000?'Cached price history':'';
   repaint();
  }).catch(()=>{
   if(disposed||serial!==epoch||controller.signal.aborted)return;
   next=now()+120000;status=data?'Refresh unavailable · cached chart':'Price history unavailable';repaint();
  }).finally(()=>{if(ctrl===controller)ctrl=null;});
 }
 function cancelRead(){if(ctrl){ctrl.abort();ctrl=null;next=0;}}
 function updateScope(c){
  const a=walletScope||fromCity(c),id=key(a);
  if(id===shownKey)return;
  shownKey=id;epoch++;cancelRead();data=null;status='Loading price history…';next=0;scope=a;quote=null;probeAt=0;repaint();
 }
 const front=new THREE.Vector3(),target=new THREE.Vector3();
 function tick(dt=1/60){
  if(disposed)return;
  const c=window.__city;
  const active=visible&&!document.hidden&&c?.S&&c?.P?.pos&&c?.C&&c.getMode?.()==='explore'&&!window.__cityPaused&&!window.__burnTowerOpen&&!window.__estatesIslandLive?.active;
  if(!active&&group)group.visible=false;
  if(document.hidden||!active&&!modal){cancelRead();return;}
  updateScope(c);
  const t=now();
  if(t>=probeAt){
   probeAt=t+5000;
   const raw=c?.E?.ts, stamp=typeof raw==='string'?Date.parse(raw.replace(' ','T')+(raw.includes('Z')||/[+-]\d\d:\d\d$/.test(raw)?'':'Z')):NaN;
   const n=!scope.city&&c?.E?.live&&stamp<=t+60000&&t-stamp<180000?c.E.nodes?.find(n=>n.key===shownKey):null;
   const value=typeof n?.price_xrp==='number'&&Number.isFinite(n.price_xrp)&&n.price_xrp>0?n.price_xrp:null;
   if(value!==(quote?.value??null)){quote=value?{value,stamp}:null;repaint();}
  }
  if(active&&!modal&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   if(!rotateAt)rotateAt=t+16000;
   if(t>=rotateAt){rotateAt=t+16000;selected=(selected+1)%FACES.length;}
  }else rotateAt=t+16000;
  refresh();
  if(!active)return;
  if(scene!==c.S)makeWorld(c);
  const backwards=c.C.position;
  c.C.getWorldDirection(front);front.y=0;if(front.lengthSq()<.01)front.set(0,0,-1);front.normalize();
  const phone=c.MOBILE||matchMedia('(max-width:740px)').matches,side=phone?2.7:3.8,lead=phone?9:10;
  target.copy(c.P.pos).addScaledVector(front,lead);target.x-=front.z*side;target.z+=front.x*side;target.y+=phone?2.25:3.3;
  const alpha=1-Math.exp(-Math.max(0,Math.min(.1,dt))*5);
  if(!group.visible||group.position.distanceToSquared(target)>625)group.position.copy(target);
  else group.position.lerp(target,alpha);
  const angle=Math.atan2(backwards.x-group.position.x,backwards.z-group.position.z)-selected*Math.PI*2/3+(phone?0:.18);
  group.rotation.y+=Math.atan2(Math.sin(angle-group.rotation.y),Math.cos(angle-group.rotation.y))*alpha;
  group.visible=true;
 }
 function closePanel(){
  if(!modal)return;
  modal.remove();modal=null;choose.length=0;opener?.focus();
 }
 function show(){
  if(disposed)return;
  if(modal){closePanel();return;}
  if(document.pointerLockElement)document.exitPointerLock?.();
  closeMenu?.();
  dispatchEvent(new CustomEvent('bc:navigation-open',{detail:{id:'market-hologram'}}));
  modal=el('section');modal.id='marketHologramPanel';modal.setAttribute('role','dialog');modal.setAttribute('aria-label','Market Hologram');
  Object.assign(modal.style,{boxSizing:'border-box',position:'fixed',zIndex:99,top:'max(10px,env(safe-area-inset-top))',
   right:'max(10px,env(safe-area-inset-right))',width:'min(440px,calc(100vw - 20px))',maxHeight:'min(660px,calc(100dvh - 20px))',
   overflow:'auto',background:'#081629',border:'1px solid #5ac7db',borderRadius:'12px',color:'#eef7ff',padding:'12px',font:'14px system-ui',boxShadow:'0 14px 50px #0009'});
  const heading=el('b','Personal market hologram'), controls=el('div');controls.style.cssText='display:flex;gap:5px;flex-wrap:wrap;margin:8px 0';
  function button(label,fn){const b=el('button',label);b.type='button';Object.assign(b.style,baseStyle);b.addEventListener('click',fn);return b;}
  for(const [i,f] of FACES.entries()){const b=button(f.title,()=>{selected=i;rotateAt=now()+16000;repaint();});choose.push(b);controls.append(b);}
  const toggle=button(visible?'Hide follower':'Show follower',()=>{
   visible=!visible;toggle.textContent=visible?'Hide follower':'Show follower';
   try{localStorage.setItem('bc.chart-hologram',visible?'on':'off');}catch{}
   if(!visible&&group)group.visible=false;
  });
  const close=button('Close',closePanel);
  controls.append(toggle,close);
  Object.assign(mini.style,{width:'100%',height:'auto',display:'block'});
  metrics.setAttribute('aria-live','polite');
  modal.append(heading,controls,mini,metrics,credit);document.body.append(modal);
  modal.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape')closePanel();});
  modal.addEventListener('keyup',e=>e.stopPropagation());
  close.focus();tick();repaint();
 }
 const changed=()=>{updateScope(window.__city);if(modal)tick();};
 const other=e=>{if(e.detail?.id!=='market-hologram'&&modal)closePanel();};
 notify=changed;openPanel=show;
 (window.__preRender=window.__preRender||[]).push(tick);
 addEventListener('bc:navigation-open',other);
 menuButton.addEventListener('click',show);menu?.append(menuButton);
 function stop(){
  if(disposed)return;disposed=true;notify=()=>{};openPanel=()=>{};cancelRead();removeWorld();closePanel();menuButton.remove();
  removeEventListener('bc:navigation-open',other);removeEventListener('pagehide',stop);
  const i=window.__preRender.indexOf(tick);if(i>=0)window.__preRender.splice(i,1);
 }
 addEventListener('pagehide',stop,{once:true});
 return stop;
}
async function defaultRead(asset,signal){
 const host=trustedServer(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)?location.origin:DEFAULT_SERVER,DEFAULT_SERVER,location);
 const query=new URLSearchParams(asset.city?{city:asset.city}:{issuer:asset.issuer,currency:asset.currency});
 const r=await fetch(host+'/api/market-hologram?'+query,{credentials:'omit',cache:'no-store',redirect:'error',signal});
 if(!r.ok)throw Error('chart_unavailable');
 return r.json();
}
