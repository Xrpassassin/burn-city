import * as THREE from 'three';
import { previewCivilizations, civilization } from './universe-catalog.mjs';
import { readHome,saveHome,cityShareUrl } from './universe-entry.mjs';
import { layoutUniverse } from './universe-layout.mjs';

const ORIGIN=Object.freeze({x:-610,z:525});
const usd=n=>n==null?'Not available':new Intl.NumberFormat(undefined,{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:3}).format(n);
const valid=(s,id)=>s?.chain===id && !!s.native?.id && Array.isArray(s.projects) && Array.isArray(s.pools) && s.projects.length<=50 && s.pools.length<=100;
export function makeUniversePreview({scene,camera,canvas,colliders,streetMaterial,focus,blocked=()=>false,includeWaveTwo=false,notice=null,fetcher=fetch,canDepart=()=>false,depart=()=>false,ownCity=null,handoff=null}) {
 let active=null, request=null, panel=null, back=null, starlineGuide=null;
 const HOME='xrpl', foot={x:ORIGIN.x,z:ORIGIN.z+65};
 let destinations=previewCivilizations(includeWaveTwo);
 const button=(text,cb,parent)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=cb;parent.append(b);return b};
 const line=(text,parent,tag='p')=>{const p=document.createElement(tag);p.textContent=text;parent.append(p);return p};
 const ray=new THREE.Raycaster(), coord=new THREE.Vector2();
 function tap(e){
  if(!active || blocked())return false;
  const box=canvas.getBoundingClientRect();
  coord.set((e.clientX-box.left)/box.width*2-1,-(e.clientY-box.top)/box.height*2+1);
  ray.setFromCamera(coord,camera);
  const hits=ray.intersectObjects(active.batches.filter(b=>b.parent===active.root && b!==active.rail && b!==active.decor),false);
  if(!hits.length)return false;
  const h=hits[0], record=h.object.userData.rows[h.instanceId];
  if(!record)return false;
  showTower(record);return true;
 }
 function showTower(t){
  if(!active||!t)return;
  panel.hidden=false;
  const detail=panel.querySelector('[data-universe-detail]'); detail.replaceChildren();
  const heading=line(t.name,detail,'h3');
  if(t.logo){const logo=new Image(26,26);logo.alt='';logo.referrerPolicy='no-referrer';logo.src=t.logo;heading.prepend(logo);}
  line(t.native?'Native currency landmark':`#${t.rank} · ${t.symbol}`,detail);
  line('Circulating market cap (global): '+usd(t.marketCapUsd),detail);
  line('Indexed pool depth: '+usd(t.liquidityUsd),detail);
  line('Token price: '+usd(t.priceUsd),detail);
  if(t.marketObservedAt)line('Market data: '+new Date(t.marketObservedAt).toLocaleString(),detail);
  line('Burn and LP lock evidence: not available',detail);
  const routes=active.layout.rails.filter(r=>r.a===t||r.b===t);
  for(const rail of routes.slice(0,8)){
   line(`${(rail.a===t?rail.b:rail.a).symbol}${rail.wrappedNative?' (via '+rail.wrappedNative+')':''} · ${usd(rail.liquidityUsd)} depth · ${usd(rail.volume24hUsd)} traded (24h)`,detail);
  }
 }
 function dispose(){
  if(!active)return;
  const a=active;active=null;
  scene.remove(a.root);
  for(const m of a.batches)m.dispose();
  for(const g of a.geometries)g.dispose();
  for(const m of a.materials)m.dispose();
  for(const c of a.colliders){const i=colliders.indexOf(c);if(i>=0)colliders.splice(i,1);}
 }
 function construct(config,snapshot){
  const root=new THREE.Group();root.name='universe:'+config.id;
  const layout=layoutUniverse(snapshot,ORIGIN);
  const geometries=[new THREE.BoxGeometry(1,1,1),new THREE.CylinderGeometry(.5,.5,1,12),new THREE.CylinderGeometry(.35,.55,1,6)];
  const materials=[new THREE.MeshStandardMaterial({metalness:.65,roughness:.43}),new THREE.MeshBasicMaterial({toneMapped:false}),new THREE.MeshStandardMaterial({color:({sui:0x13334e,ethereum:0x222735,base:0x092742})[config.id]||0x251640,metalness:.36,roughness:.65})];
  const pad=new THREE.Mesh(geometries[1],materials[2]);pad.scale.set(445,.1,445);pad.position.set(ORIGIN.x,-.03,ORIGIN.z);root.add(pad);
  const promenade=new THREE.Mesh(geometries[0],streetMaterial||materials[2]);promenade.scale.set(18,.09,85);promenade.position.set(ORIGIN.x,.04,ORIGIN.z+63);root.add(promenade);
  const rig=new THREE.Object3D(), batches=[], owned=[];
  function batch(rows,geometry,material,write){
   if(!rows.length)return;
   const inst=new THREE.InstancedMesh(geometry,material,rows.length);
   inst.userData.rows=rows;rows.forEach((r,i)=>{
    rig.position.set(0,0,0);rig.rotation.set(0,0,0);rig.scale.set(1,1,1);
    const color=write(r,rig);rig.updateMatrix();inst.setMatrixAt(i,rig.matrix);inst.setColorAt(i,color);
   });inst.computeBoundingSphere();root.add(inst);batches.push(inst);return inst;
  }
  const primary=new THREE.Color(config.color), accent=new THREE.Color(config.accent);
  const native=layout.towers[0];
  const body=(t,o)=>{o.position.set(t.x,t.h/2,t.z);if(t.native&&config.waveTwo)o.rotation.y=Math.PI/4;o.scale.set(2*t.w,t.h,2*t.w);return t.native?accent:primary.clone().lerp(accent,(t.rank%7)/16).multiplyScalar(t.liquidityUsd==null?.6:1)};
  batch([native],geometries[config.waveTwo?0:2],materials[0],body);
  // Shared primitives, different coastlines: Sui's stepped aquamarine basins
  // surround the landing walk. Solana gets an elevated neon colonnade.
  const scenery=Array.from({length:config.id==='sui'?12:16},(_,i)=>i);
  const decor=batch(scenery,geometries[config.id==='sui'?1:0],materials[0],(i,o)=>{
   const a=i/6*Math.PI*2;
   if(config.id==='sui'){
    const outer=i>=6; const r=outer?168:145;
    o.position.set(ORIGIN.x+Math.cos(a)*r,outer?.08:.04,ORIGIN.z+Math.sin(a)*r);
    o.scale.set(outer?31:43,outer?.26:.19,outer?31:43);
    return primary.clone().lerp(accent,outer?.6:.27);
   }
   if(config.waveTwo){
    const j=i%8, ring=i>=8, r=ring?179:25, theta=j*Math.PI/4+(ring?.24:0);
    const h=config.id==='ethereum'?(ring?6:21):(ring?2:4);
    o.position.set(ORIGIN.x+Math.cos(theta)*r,h/2,ORIGIN.z+Math.sin(theta)*r);
    o.rotation.y=Math.PI/4+theta;
    o.scale.set(h>6?2:5,h,h>6?2:5);
    return i%2===0?accent:primary;
   }
   o.position.set(ORIGIN.x+(i%2===0?-12:12),3+i%5,ORIGIN.z+31+Math.floor(i/2)*8);
   o.scale.set(.8,6+(i%5)*2,.8);
   return i%2===0?accent:primary;
  });
  const districts=[];
  for(let sector=0;sector<6;sector++){
   const rows=layout.towers.slice(1).filter(t=>{
    const theta=Math.atan2(t.z-ORIGIN.z,t.x-ORIGIN.x);
    return Math.floor((theta+Math.PI)/(Math.PI/3))%6===sector;
   });
   const mesh=batch(rows,geometries[({sui:1,ethereum:2})[config.id]??0],materials[0],body);
   const crown=batch(rows,geometries[0],materials[1],(t,o)=>{
    o.position.set(t.x,t.h+.25,t.z);
    if(config.id==='ethereum'){o.rotation.y=Math.PI/4;o.scale.set(t.w*.92,.85,t.w*.92);}
    else if(config.id==='base')o.scale.set(t.w*1.63,.36,t.w*.46);
    else o.scale.set(t.w*1.45,.5,t.w*1.45);
    return accent;
   });
   if(mesh){const mid=mesh.boundingSphere.center.clone();mid.y=0;districts.push({mid,mesh,crown});}
  }
  for(const t of layout.towers){const c={x:t.x,z:t.z,r:t.w,h:t.h};owned.push(c);colliders.push(c);}
  const rail=batch(layout.rails,geometries[1],materials[1],(r,o)=>{
   const start=new THREE.Vector3(r.a.x,Math.min(r.a.h*.45,20),r.a.z),end=new THREE.Vector3(r.b.x,Math.min(r.b.h*.45,20),r.b.z);
   const delta=end.clone().sub(start);o.position.copy(start).lerp(end,.5);
   o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.clone().normalize());
   o.scale.set(r.width,delta.length(),r.width);
   return r.heat==null?new THREE.Color(0x8390a1):new THREE.Color(0x447aff).lerp(new THREE.Color(0xff533f),r.heat);
  });
  if(rail) batches.splice(batches.indexOf(rail),1);
  scene.add(root);
  return {config,root,layout,geometries,materials,batches:[...batches,...(rail?[rail]:[])],colliders:owned,districts,decor,rail};
 }
 function attachPanel(){
  if(panel)return;
  const style=document.createElement('style');style.textContent=`
   #universe-preview{position:fixed;z-index:50;right:12px;bottom:max(82px,calc(env(safe-area-inset-bottom) + 60px));width:min(310px,calc(100vw - 24px));max-height:min(55vh,540px);overflow:auto;background:#101224f5;border:1px solid #a6a1ff7d;color:#f1f5ff;border-radius:12px;padding:12px;font:13px/1.35 system-ui;box-sizing:border-box}
   #universe-preview h2,#universe-preview h3{margin:4px 0 10px}#universe-preview h3 img{vertical-align:middle;margin-right:8px}#universe-preview p{margin:5px 0}
   #universe-preview button,#universe-toggle{font:600 13px system-ui;min-height:36px;padding:6px 9px;background:#28294b;color:#f5f6ff;border:1px solid #807ccc;border-radius:7px;cursor:pointer;margin:2px}
   #universe-toggle{position:fixed;right:12px;bottom:max(42px,calc(env(safe-area-inset-bottom) + 18px));z-index:50}
   body.touch:is(.mExplore,.mFly) #universe-toggle{right:calc(env(safe-area-inset-right,0px) + 12px);bottom:calc(env(safe-area-inset-bottom,0px) + 186px);min-height:44px}
   body.touch:is(.mExplore,.mFly) #universe-preview{right:calc(env(safe-area-inset-right,0px) + 12px);bottom:calc(env(safe-area-inset-bottom,0px) + 236px);max-height:min(46vh,calc(100dvh - env(safe-area-inset-bottom,0px) - 244px))}
   @media (max-height:420px){body.touch:is(.mExplore,.mFly) #universe-preview{top:54px;bottom:auto;max-height:calc(100dvh - 94px)}}
   #universe-preview input{box-sizing:border-box;width:100%;background:#101625;color:#f5f6ff;padding:7px}
   #universe-preview select{width:100%;max-height:200px;margin-top:6px;background:#101625;color:#f5f6ff;padding:7px;font:inherit}
   #universe-toggle{display:none!important}
   #universe-preview[hidden],.bc-space #universe-preview,.bc-space #universe-toggle,.bc-starline-ride #universe-preview,.bc-starline-ride #universe-toggle{display:none}`;
  document.head.append(style);
  panel=document.createElement('section');panel.id='universe-preview';panel.setAttribute('aria-label','BURN Universe pilot');
  panel.hidden=true;document.body.append(panel);
  button('Universe',()=>{panel.hidden=!panel.hidden;},document.body).id='universe-toggle';
 }
 function render(message){
  attachPanel();panel.replaceChildren();
  line(active?.config.label||civilization(ownCity)?.label||'BURN Universe',panel,'h2');
  if(active)line(active.config.planet+' · '+active.config.system,panel);
  const status=line(message,panel);status.setAttribute('role','status');
  if(!ownCity)for(const c of destinations){
   const b=button(c.label,()=>void land(c.id),panel);
   b.disabled=c.id===active?.config.id||(!active&&c.id===HOME);
  }
  if(starlineGuide)button('Walk to Starline',()=>{if(!blocked()){starlineGuide();panel.hidden=true;}},panel);
  if(ownCity&&canDepart(ownCity))button('Launch to orbit',()=>{if(!blocked())depart(ownCity);},panel);
  button('Hide',()=>{panel.hidden=true;},panel);
  const cityId=active?.config.id||ownCity||HOME;
  const home=line('Home on this browser: '+(civilization(readHome())?.label||'BURN City'),panel);
  home.dataset.universeHome='';
  function setHome(id){
   if(!saveHome(id)){home.textContent='This browser could not save your home city.';return;}
   home.textContent='Home on this browser: '+destinations.find(c=>c.id===id).label;
  }
  button('Set as home',()=>setHome(cityId),panel);
  button('Reset home',()=>setHome(HOME),panel);
  button('Copy city link',async()=>{
   const url=cityShareUrl(location.href,cityId);
   if(!url)return;
   const share=url;
   const field=panel.querySelector('[data-universe-link]')||document.createElement('input');
   field.dataset.universeLink='';field.readOnly=true;field.setAttribute('aria-label','City link');
   field.value=share;panel.append(field);
   try{
    await navigator.clipboard.writeText(share);
    if(field.isConnected)status.textContent='City link copied.';
   }catch{
    field.focus();field.select();
    if(field.isConnected)status.textContent='Select and copy this city link.';
   }
  },panel);
  if(active){
   button('Walk the district',()=>{if(!blocked())focus(foot,'walk');},panel);
   if(canDepart(active.config.id))button('Launch to orbit',()=>{if(!blocked())depart(active.config.id);},panel);
   button('Refresh data',()=>void land(active.config.id,{move:false,refresh:true}),panel);
   const select=document.createElement('select');select.setAttribute('aria-label','Inspect project');
   const prompt=new Option('Inspect a landmark…','');prompt.disabled=true;prompt.selected=true;select.add(prompt);
   for(const t of active.layout.towers)select.add(new Option((t.native?'Native · ':'#'+t.rank+' · ')+t.name,t.id));
   select.onchange=()=>showTower(active.layout.towers.find(t=>t.id===select.value));panel.append(select);
  }
  const detail=document.createElement('div');detail.dataset.universeDetail='';panel.append(detail);
  line('Same game menu and account. No new-chain payments.',panel);
  panel.hidden=false;
 }
 async function land(id,{move=true,refresh=false,arriveOnFoot=false}={}){
  if(handoff?.(id))return {ok:true,left:true};
  const c=destinations.find(c=>c.id===id);
  if(!c||blocked())return {ok:false,reason:'unavailable'};
  if(active?.config.id===id&&!refresh)return {ok:true};
  request?.abort();request=null;
  if(id===HOME){
   dispose();if(back&&move)focus(back,'restore');back=null;render('Back in BURN City.');return {ok:true};
  }
  const token=new AbortController();request=token;
  render('Loading indexed market data for '+c.label+'…');
  try{
   const response=await fetcher('/api/universe/market?city='+id,{signal:AbortSignal.any([token.signal,AbortSignal.timeout(10000)])});
   if(!response.ok)throw Error('unavailable');
   const data=await response.json();
   if(token.signal.aborted||request!==token)return {ok:false,reason:'superseded'};
   if(!valid(data,id)||blocked())throw Error('unavailable');
   if(!back)back=focus(null,'capture');
   dispose();active=construct(c,data);
   if(move)focus(arriveOnFoot?foot:ORIGIN,arriveOnFoot?'walk':'orbit');
   render(`${active.layout.towers.length-1} indexed projects · ${active.layout.rails.length} observed pools. ${data.stale?'Cached':'As of'} ${new Date(data.asOf).toLocaleString()}. Not a chain-wide ranking.${data.partial?' Provider returned only '+data.poolPagesRead+' pool page(s).':''}`);
   if(arriveOnFoot)panel.hidden=true;
   return {ok:true,id};
  }catch{
   if(!token.signal.aborted&&request===token)render(c.label+' is unavailable. '+(active?'You stayed in '+active.config.label+'.':'You’re in BURN City.'));
   return {ok:false,reason:token.signal.aborted?'superseded':'metrics-unavailable'};
  }finally{if(request===token)request=null;}
 }
 function tick(){
  if(!active)return;
  const {root,districts,rail}=active, x=camera.position.x,z=camera.position.z;
  for(const {mid,mesh,crown} of districts){
   const distance=Math.hypot(mid.x-x,mid.z-z);
   const show=camera.position.y>48||distance<(mesh.parent?180:155);
   if(show&&!mesh.parent)root.add(mesh,crown);
   if(!show&&mesh.parent)root.remove(mesh,crown);
  }
  if(rail)rail.visible=Math.hypot(x-ORIGIN.x,z-ORIGIN.z)<450;
 }
 render(notice||'Choose a civilization to preview its surface.');
 panel.hidden=!notice;
 return Object.freeze({land,tap,tick,setStarlineGuide(fn,waveTwo){starlineGuide=fn;if(waveTwo)destinations=previewCivilizations(true);const hidden=panel.hidden;render(panel.querySelector('[role=status]')?.textContent||'');panel.hidden=hidden;},close(){request?.abort();request=null;dispose();back=null;panel.hidden=true;},get state(){return active?{id:active.config.id,projects:active.layout.towers.length-1,rails:active.layout.rails.length,geometries:active.geometries.length}:null;}});
}
