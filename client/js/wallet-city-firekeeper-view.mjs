import * as THREE from 'three';

const blocked=()=>!!(window.__burnTowerOpen||window.__estatesIslandLive?.active||window.__boat?.active||window.__wildsTravelLocked?.());
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;};
const button=(text,act)=>{const b=el('button',text);b.type='button';b.addEventListener('click',act);return b;};
const css=`
.firekeeper-city{box-sizing:border-box;position:fixed;z-index:58;right:14px;top:calc(env(safe-area-inset-top) + 230px);width:min(344px,calc(100vw - 20px));max-height:min(420px,48dvh);overflow:auto;padding:12px;color:#fff0d5;background:#211425f5;border:1px solid #b47245;border-radius:12px;font:13px/1.4 system-ui,sans-serif;box-shadow:0 6px 22px #0009}
.firekeeper-city header,.firekeeper-city .controls{display:flex;align-items:center;justify-content:space-between;gap:7px;flex-wrap:wrap}.firekeeper-city header strong{font:700 17px Georgia,serif;color:#ffd08a}
.firekeeper-city h2{font-size:16px;margin:7px 0 2px}.firekeeper-city p{margin:5px 0}.firekeeper-city .muted{font-size:12px;color:#d7b6a4}
.firekeeper-city button,.firekeeper-city select{font:inherit;padding:5px 8px;min-height:38px;background:#462839;border:1px solid #bc875d;border-radius:7px;color:#fff1dc}.firekeeper-city button:disabled{opacity:.55}
.firekeeper-entry-status{position:fixed;z-index:1000;left:12px;bottom:calc(env(safe-area-inset-bottom) + 14px);max-width:calc(100vw - 50px);padding:9px 12px;border-radius:8px;background:#201429;color:#ffeccf;font:13px/1.4 system-ui,sans-serif;border:1px solid #ab7049}
@media(max-width:740px){.firekeeper-city{top:auto;left:8px;right:8px;bottom:calc(env(safe-area-inset-bottom) + 154px);width:auto;max-height:39dvh}.firekeeper-city button,.firekeeper-city select{min-height:42px}}
`;

export function openFirekeeperCity(data,{onClose=()=>{},isCurrent=()=>true}={}){
 const city=window.__city;
 if(!city?.S||blocked()||data?.edition!=='firekeeper'||!Array.isArray(data.markets))throw Error('Firekeeper city unavailable');
 const style=el('style',css);document.head.append(style);
 const card=el('aside',null,'firekeeper-city');card.setAttribute('aria-label','Wallet City · Firekeeper Edition');card.id='firekeeperCityCard';
 const header=el('header'),title=el('strong','🔥 Firekeeper Edition');
 const x=button('×',close);x.setAttribute('aria-label','Exit Firekeeper Edition');
 header.append(title,x);
 const controls=el('div',null,'controls'),picker=el('select');picker.setAttribute('aria-label','Firekeeper token district');
 const set=new Map(data.markets.filter(m=>m&&typeof m.market==='string'&&typeof m.issuer==='string'&&typeof m.currency==='string').slice(0,18).map(m=>[m.market,m]));
 const optgroups={ecosystem:el('optgroup'),community:el('optgroup')};
 optgroups.ecosystem.label='BURN ecosystem';optgroups.community.label='Community watch';
 for(const m of set.values()){
  const option=el('option',m.market);option.value=m.market;(optgroups[m.group]||optgroups.ecosystem).append(option);
 }
 for(const group of Object.values(optgroups))if(group.children.length)picker.append(group);
 const walk=button('Visit tower',go);controls.append(picker,walk);
 const detail=el('section');detail.setAttribute('aria-live','polite');
 card.append(header,el('p','Market districts and aggregate activity. Invite-only wallet reports are separate.','muted'),controls,detail);
 document.body.append(card);
 const haloGeo=new THREE.TorusGeometry(1,.032,8,56).rotateX(Math.PI/2);
 const mat=new THREE.MeshBasicMaterial({color:0xffa74d,transparent:true,opacity:.8,depthWrite:false,toneMapped:false});
 const beacon=new THREE.Mesh(haloGeo,mat);beacon.name='Firekeeper district beacon';beacon.visible=false;city.S.add(beacon);
 let stopped=false,anchor=null;
 function render(){
  const m=set.get(picker.value);anchor=null;beacon.visible=false;walk.disabled=true;
  if(!m){detail.replaceChildren(el('p','No market districts available right now.','muted'));return;}
  anchor=(city.E?.nodes||[]).find(n=>n?.key===m.issuer+'-'+m.currency&&Number.isFinite(n.pos?.x)&&Number.isFinite(n.pos?.z));
  const title=el('h2',m.market+' district'),n=m.market_sample;
  const rows=n?[el('p',n.buy_rows+' buys · '+n.sell_rows+' sells · '+n.gross_xrp+' XRP gross in the sample.'),
    el('p','Largest clean XRP-pool trades sampled in the prior 24 hours. Not total market volume. '+(n.complete?'':'Pool history was partial. ')+new Date(n.as_of).toLocaleString(),'muted')]:
    [el('p','No fresh XRP-pool sample in this view.','muted')];
  detail.replaceChildren(title,...rows);
  if(!anchor){detail.append(el('p','This market has no matching tower on the main map.','muted'));return;}
  const top=Number.isFinite(anchor.top)?anchor.top:(anchor.h||1);
  const radius=Math.max(3,(anchor.w||4)*(anchor.sxz||1));
  beacon.scale.setScalar(radius);
  beacon.position.set(anchor.pos.x,top+1.2,anchor.pos.z);
  beacon.visible=true;walk.disabled=!city.P;
 }
 function go(){
  if(!anchor||!city.P||!isCurrent()||blocked())return;
  const explore=document.querySelector('#btns [data-m="explore"]');
  if(explore&&city.getMode?.()!=='explore')explore.click();
  if(city.getMode&&city.getMode()!=='explore')return;
  const {x,z}=anchor.pos;
  const near=Math.max(7,(anchor.w||4)*(anchor.sxz||1)*2.3);
  for(const radius of [near,near+7,near+15])for(let i=0;i<16;i++){
   const a=i*Math.PI/8,tx=x+Math.cos(a)*radius,tz=z+Math.sin(a)*radius;
   if((city.colliders||[]).some(c=>Math.hypot(c.x-tx,c.z-tz)<c.r+.8)||window.__estate?.inLake?.(tx,tz)||window.__estate?.inCityIsland?.(tx,tz))continue;
   city.P.pos.set(tx,0,tz);city.P.vel?.set(0,0,0);
   if(city.avatar)city.avatar.rotation.y=Math.atan2(tx-x,tz-z);
   return;
  }
 }
 function close(){
  if(stopped)return;stopped=true;
  clearInterval(life);removeEventListener('pagehide',close);
  city.S.remove(beacon);haloGeo.dispose();mat.dispose();card.remove();style.remove();onClose();
 }
 picker.addEventListener('change',render);
 for(const event of ['keydown','keyup'])card.addEventListener(event,e=>e.stopPropagation());
 const life=setInterval(()=>{if(blocked()||!isCurrent())close();},1000);
 addEventListener('pagehide',close,{once:true});render();
 return close;
}
