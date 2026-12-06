import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {loadModel} from './city-street-models.mjs';
import {ASSIGN} from './citybuildings2-core.mjs';
import {buildPlayerWalker,poseWalker} from './walker.js';
import {MOTION,createMotion,stepGait,speedFor,turnToward} from './player-motion.mjs';
import {ALL,districtGraph} from './wallet-city-core.mjs';

const palette={proceeds:0x58efb4,payment:0x9aafff,activation:0xffce77,token:0xc189ff,liquidity:0x69def5};
const css=`
.wallet-city{position:fixed;inset:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;border:0;padding:0;color:#f2f6ff;background:#0b121f;font:16px system-ui;overflow:auto}
.wallet-city::backdrop{background:transparent}
.wallet-city.shared-city,.wallet-city.shared-city .wc-world{background:transparent}.wallet-city:not(.shared-city) .wc-world{min-height:160px}.wallet-city.shared-city nav,.wallet-city.shared-city .wc-disclaimer{background:#132033}
.wallet-city *, .wallet-city *::before{box-sizing:border-box}
.wallet-city h1,.wallet-city h2,.wallet-city p{margin:0;color:inherit}
.wallet-city header{display:flex;gap:12px;flex-wrap:wrap;justify-content:space-between;align-items:baseline;padding:max(12px,env(safe-area-inset-top)) 18px 12px;background:#132033;border-bottom:1px solid #354b68}
.wallet-city header h1{font-size:clamp(24px,4vw,42px);letter-spacing:-.035em}
.wallet-city small,.wallet-city .wc-walk{position:absolute;bottom:48px;left:8px;right:8px;display:flex;justify-content:center;gap:4px}.wallet-city .wc-walk[hidden]{display:none}.wallet-city .wc-disclaimer{color:#bcd0e8}
.wallet-city button{font:inherit;color:inherit;background:#1d304a;border:1px solid #496381;border-radius:8px;padding:9px 12px;min-height:42px;cursor:pointer}
.wallet-city button[aria-pressed=true]{border-color:#7cf6c4;background:#144538}
.wallet-city button:focus-visible,.wallet-city a:focus-visible{outline:3px solid #9bf6d0;outline-offset:2px}
.wallet-city nav{padding:9px 17px;display:flex;gap:7px;flex-wrap:wrap}.wallet-city input{min-height:42px;max-width:100%;border-radius:8px;padding:8px 10px;border:1px solid #496381;background:#102234;color:#fff}
.wallet-city .wc-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(255px,330px);height:calc(100dvh - 145px);min-height:370px}
.wallet-city .wc-world{position:relative;margin:0;overflow:hidden;min-height:310px;background:radial-gradient(ellipse,#20354c,#0b121f)}
.wallet-city canvas{display:block;width:100%;height:100%;touch-action:none}
.wallet-city .wc-tags{pointer-events:none;position:absolute;inset:0;overflow:hidden}
.wallet-city .wc-tags span{position:absolute;transform:translate(-50%,-100%);background:#101827db;color:#eaf5ff;border-radius:6px;padding:3px 6px;white-space:nowrap;font-size:12px}
.wallet-city .wc-tags span[data-market]{color:#ffe1b5;font-size:16px;font-weight:750}
.wallet-city aside{padding:14px 15px;overflow:auto;border-left:1px solid #354b68;background:#142135}
.wallet-city aside h2{font-size:19px;margin:8px 0}
.wallet-city .wc-instructions{font-size:13px;color:#c2d5e9;line-height:1.4}
.wallet-city .wc-list{display:grid;gap:6px;margin:10px 0}
.wallet-city .wc-list button{text-align:left;overflow-wrap:anywhere}
.wallet-city .wc-links{list-style:none;margin:6px 0;padding:0}
.wallet-city .wc-links li{margin-bottom:10px;padding:8px 0;border-top:1px solid #364e69;line-height:1.4;font-size:14px}
.wallet-city a{color:#9cd5ff}.wallet-city .wc-route{display:inline-block;font-weight:750}.wallet-city .wc-hint{position:absolute;left:12px;bottom:12px;color:#e9f1ff;background:#101827c9;padding:7px;border-radius:8px;font-size:12px}
.wallet-city .wc-walk{position:absolute;bottom:48px;left:8px;right:8px;display:flex;justify-content:center;gap:4px}.wallet-city .wc-walk[hidden]{display:none}.wallet-city .wc-disclaimer{padding:10px 16px;font-size:13px;line-height:1.45}
@media(max-width:740px){.wallet-city .wc-split{height:auto;grid-template-columns:1fr}.wallet-city .wc-world{height:max(320px,48dvh)}.wallet-city aside{border-left:0;border-top:1px solid #354b68;overflow:visible}.wallet-city .wc-tags span:not([data-market]){display:none}}
`;
const el=(tag,value,cls)=>{const x=document.createElement(tag);if(value!=null)x.textContent=value;if(cls)x.className=cls;return x;};
const xrp=x=>Number(x).toLocaleString('en-US',{maximumFractionDigits:6})+' XRP';
const quantity=(e)=>e.raw?e.raw+' '+e.unit:e.weight?xrp(e.weight):'';
const material=(color,emissive=color)=>new THREE.MeshStandardMaterial({color,emissive,emissiveIntensity:.19,roughness:.62,metalness:.18});
function makeView(holder,onSelect,city){
  if(!city?.privateLayer||!city?.R?.domElement)throw Error('Shared city renderer is not ready');
  const screen=city.R.domElement;
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x0c1422);scene.fog=new THREE.FogExp2(0x111c2d,.007);
  const camera=new THREE.PerspectiveCamera(46,1,.1,420);
  const controls=new OrbitControls(camera,holder);controls.enableDamping=true;controls.minDistance=19;controls.maxDistance=150;controls.maxPolarAngle=Math.PI*.475;
  scene.add(new THREE.HemisphereLight(0xbad7ff,0x454050,2.35));
  const sun=new THREE.DirectionalLight(0xffdbc1,2.65);sun.position.set(15,38,22);scene.add(sun);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(210,210),new THREE.MeshStandardMaterial({color:0x1a2335,roughness:1}));
  ground.rotation.x=-Math.PI/2;ground.position.y=-.035;scene.add(ground);
  const streets=new THREE.Group();scene.add(streets);
  const sharedRoad=city.streetMaterial?.clone?.();
  const asphalt=sharedRoad||material(0x242e3e,0x000000);
  const stripe=sharedRoad?null:new THREE.MeshBasicMaterial({color:0x8097ae,transparent:true,opacity:.57});
  const roadLayout=new THREE.BufferGeometry();
  const roadX=[],roadUV=[],roadJ=[],index=[];
  // Coordinates are metres across/along, exactly as in BURN City's road surface shader.
  for(let x=-96;x<=96;x+=16)for(const cross of [false,true]){
    const k=roadX.length/3;
    for(const [a,b] of [[4.8,0],[-4.8,0],[4.8,180],[-4.8,180]]){
      roadX.push(cross?b-90:x+a,cross?.09:.08,cross?x+a:b-90);
      roadUV.push(a,b);roadJ.push(99,99,0,0);
    }
    if(cross)index.push(k,k+1,k+2,k+1,k+3,k+2);else index.push(k,k+2,k+1,k+1,k+2,k+3);
    if(stripe){const mark=new THREE.Mesh(new THREE.BoxGeometry(.055,.019,180),stripe);
      mark.position.set(cross?0:x,.11,cross?x:0);if(cross)mark.rotation.y=Math.PI/2;streets.add(mark);}
  }
  roadLayout.setAttribute('position',new THREE.Float32BufferAttribute(roadX,3));roadLayout.setAttribute('uv',new THREE.Float32BufferAttribute(roadUV,2));
  roadLayout.setAttribute('aj',new THREE.Float32BufferAttribute(roadJ,4));roadLayout.setIndex(index);roadLayout.computeVertexNormals();
  streets.add(new THREE.Mesh(roadLayout,asphalt));
  const labels=el('div',null,'wc-tags');labels.setAttribute('aria-hidden','true');holder.append(labels);
  let group, display=[], pickable=[],beams=[], pointer=null, radius=50, disposed=false, onFoot=false, buildings=[], walk=new Set();
  const avatar=buildPlayerWalker({lite:!!city.MOBILE});avatar.visible=false;scene.add(avatar);
  const gait=createMotion(), facing=new THREE.Vector3(), delta=new THREE.Vector3(), feet=new THREE.Vector3();
  const events=new AbortController(), pending=new Map();
  function template(name){if(!pending.has(name))pending.set(name,loadModel(name,city.TIER==='low').catch(()=>null));return pending.get(name);}
  const vector=new THREE.Vector3(),two=new THREE.Vector2(),ray=new THREE.Raycaster();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  function release(g){
    const geometry=new Set(),mats=new Set();
    g?.traverse(o=>{if(o.geometry)geometry.add(o.geometry); if(o.material){for(const m of Array.isArray(o.material)?o.material:[o.material])mats.add(m);}});
    geometry.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());
  }
  function reset(){
    onFoot=false;walk.clear();avatar.visible=false;controls.enablePan=true;
    controls.minDistance=19;controls.maxPolarAngle=Math.PI*.475;
    camera.position.set(radius*.74,radius*.85,radius*.88);controls.target.set(0,1,0);controls.update();
  }
  function street(){
    onFoot=true;avatar.visible=true;controls.enablePan=false;
    const near=buildings.find(o=>o.x>0&&o.z>0);feet.set(near?near.x-8:0,0,near?near.z+8:0);avatar.position.copy(feet);
    controls.minDistance=3;controls.maxPolarAngle=Math.PI*.485;
    controls.target.copy(feet).add(new THREE.Vector3(0,1.65,0));
    camera.position.copy(feet).add(new THREE.Vector3(2,2.8,5.8));controls.update();
  }
  function step(key,on=true){if(!onFoot)return;if(on)walk.add(key);else walk.delete(key);}
  function walking(dt,t){
    if(!onFoot)return;
    const z=Number(walk.has('w'))-Number(walk.has('s')),x=Number(walk.has('d'))-Number(walk.has('a'));
    camera.getWorldDirection(facing);facing.y=0;facing.normalize();
    delta.set(facing.x*z-facing.z*x,0,facing.z*z+facing.x*x);
    const strength=Math.min(1,delta.length()),run=walk.has('shift');
    delta.normalize().multiplyScalar(speedFor(run)*dt*strength);
    if(strength>.01){
      avatar.rotation.y=turnToward(avatar.rotation.y,Math.atan2(-delta.x,-delta.z),dt);
      if(Math.abs(feet.x+delta.x)>84||buildings.some(o=>Math.abs(feet.x+delta.x-o.x)<o.radius&&Math.abs(feet.z-o.z)<o.radius))delta.x=0;
      if(Math.abs(feet.z+delta.z)>84||buildings.some(o=>Math.abs(feet.x+delta.x-o.x)<o.radius&&Math.abs(feet.z+delta.z-o.z)<o.radius))delta.z=0;
      feet.add(delta);controls.target.add(delta);camera.position.add(delta);avatar.position.copy(feet);
    }
    stepGait(gait,dt,strength,run);poseWalker(avatar,gait.phase,gait.amp,t,run,speedFor(run)*strength);
  }
  function makeNode(n){
    const height=n.role==='issuer'?12:n.role==='service'?7:3+Math.min(10,Math.log1p(n.weight)*1.15)+(n.key.charCodeAt(n.key.length-1)%5)*.65;
    const w=n.role==='issuer'?4.7:n.role==='service'?4.4:2.75+(n.key.charCodeAt(4)%4)*.45;
    const b=new THREE.Group();b.position.set(n.x,0,n.z);group.add(b);
    buildings.push({x:n.x,z:n.z,radius:w*.73});
    const base=new THREE.Mesh(new THREE.BoxGeometry(w+1.05,.33,w+1.05),material(0x34445b,0x000000));base.position.y=.16;b.add(base);
    const body=new THREE.Mesh(new THREE.BoxGeometry(w,height,w),material(n.color));body.position.y=height/2+.34;body.userData.cityKey=n.key;b.add(body);pickable.push(body);
    const edgeLines=new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry),new THREE.LineBasicMaterial({color:n.color,transparent:true,opacity:.8}));body.add(edgeLines);
    const bands=new THREE.MeshBasicMaterial({color:n.color,transparent:true,opacity:.66});
    for(let y=.8;y<height;y+=1.56){const ring=new THREE.Mesh(new THREE.BoxGeometry(w+.045,.12,w+.045),bands);ring.position.y=y+.36;b.add(ring);}
    if(n.role==='issuer'){
      const cap=new THREE.Mesh(new THREE.CylinderGeometry(.2,1.1,2.5,6),material(n.color));cap.position.y=height+1.59;b.add(cap);
    }
    const market=Object.keys(n.assets)[0], id=ASSIGN[market]?.[0]||['b7','b10','b11','b6'][n.key.charCodeAt(4)%4||0];
    const owner=group;
    template(id).then(model=>{
      if(!model||disposed||owner!==group)return;
      const geometry=(city.MOBILE?model.lod1:model.lod0).clone(), mat=model.mat.clone();
      // Leave the shared template and its textures untouched so main-city buildings can reuse them.
      const mesh=new THREE.Mesh(geometry,mat), footprint=w*.68/Math.max(.01,model.dims.rXZ);
      mesh.scale.set(footprint,height/Math.max(.01,model.dims.H),footprint);
      mesh.position.y=.34;b.add(mesh);mesh.userData.cityKey=n.key;
      body.visible=false;pickable=pickable.filter(o=>o!==body);pickable.push(mesh);
      for(const child of b.children){if(child!==base&&child!==body&&child!==mesh)child.visible=false;}
    });
    const tag=el('span',n.label);if(n.role==='issuer')tag.dataset.market='';labels.append(tag);
    display.push({tag,point:new THREE.Vector3(n.x,height+1.4+(n.role==='issuer'?2:0),n.z)});
  }
  function renderGraph(graph){
    if(group){scene.remove(group);release(group);}
    labels.replaceChildren();display=[];pickable=[];beams=[];buildings=[];group=new THREE.Group();scene.add(group);
    const nodes=new Map(graph.nodes.map(n=>[n.key,n]));
    radius=Math.max(43,...graph.nodes.map(n=>Math.hypot(n.x,n.z)+23));
    graph.nodes.forEach(makeNode);
    for(const [i,e] of graph.edges.entries()){
      const a=nodes.get(e.from),b=nodes.get(e.to);if(!a||!b)continue;
      const dx=b.x-a.x,dz=b.z-a.z,dist=Math.hypot(dx,dz);if(dist<1)continue;
      const start=new THREE.Vector3(a.x+dx/dist*2,1.25,a.z+dz/dist*2),end=new THREE.Vector3(b.x-dx/dist*2,1.25,b.z-dz/dist*2);
      const bend=(i%5-2)*1.35;
      const mid=new THREE.Vector3((a.x+b.x)/2-dz/dist*bend,2.35+Math.min(3.4,dist*.11), (a.z+b.z)/2+dx/dist*bend);
      const curve=new THREE.QuadraticBezierCurve3(start,mid,end);
      const tint=palette[e.kind]||palette.payment;
      const relative=graph.edges.filter(other=>other.unit===e.unit&&other.kind!=='activation').reduce((m,other)=>Math.max(m,other.weight),1);
      const size=e.kind==='activation'?.085:.095+.37*Math.sqrt(Math.min(1,e.weight/relative));
      const rail=new THREE.Mesh(new THREE.TubeGeometry(curve,20,size,5,false),new THREE.MeshBasicMaterial({color:tint,transparent:true,opacity:.85}));rail.userData.cityKey=e.id;pickable.push(rail);group.add(rail);
      const arrow=new THREE.Mesh(new THREE.ConeGeometry(size*2.6,.65+size,6),new THREE.MeshBasicMaterial({color:tint}));
      arrow.position.copy(curve.getPoint(.91));arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),curve.getTangent(.91).normalize());group.add(arrow);
      if(!reduced&&e.kind!=='activation'){
        const marker=new THREE.Mesh(new THREE.SphereGeometry(Math.max(.17,size*.85),7,5),new THREE.MeshBasicMaterial({color:tint}));group.add(marker);beams.push({curve,marker,phase:(i*.233)%1});
      }
    }
  }
  const resize=()=>{const r=screen.getBoundingClientRect();if(r.width&&r.height){camera.aspect=r.width/r.height;camera.updateProjectionMatrix();}};
  const observer=new ResizeObserver(resize);observer.observe(screen);resize();
  holder.addEventListener('pointerdown',e=>{pointer=[e.clientX,e.clientY];},{signal:events.signal});
  holder.addEventListener('pointerup',e=>{
    if(!pointer||Math.hypot(pointer[0]-e.clientX,pointer[1]-e.clientY)>5){pointer=null;return;}pointer=null;
    const rect=screen.getBoundingClientRect();if(!rect.width||!rect.height)return;
    two.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);ray.setFromCamera(two,camera);
    const hit=ray.intersectObjects(pickable,false)[0];if(hit)onSelect(hit.object.userData.cityKey);
  },{signal:events.signal});
  addEventListener('blur',()=>walk.clear(),{signal:events.signal});
  const draw=(dt,t)=>{
    if(sharedRoad?.uniforms?.t)sharedRoad.uniforms.t.value=t;
    walking(dt,t);controls.update();camera.updateMatrixWorld();
    for(const b of beams)b.marker.position.copy(b.curve.getPoint((t*.18+b.phase)%1));
    const rect=screen.getBoundingClientRect(),box=holder.getBoundingClientRect();
    for(const o of display){
      vector.copy(o.point).project(camera);
      const x=rect.left-box.left+(vector.x+1)*rect.width/2,y=rect.top-box.top+(1-vector.y)*rect.height/2;
      const visible=vector.z>=-1&&vector.z<=1&&x>0&&x<box.width&&y>0&&y<box.height;
      o.tag.hidden=!visible;if(visible){o.tag.style.left=x+'px';o.tag.style.top=y+'px';}
    }
  };
  const dispose=()=>{disposed=true;events.abort();observer.disconnect();controls.dispose();
    avatar.userData?.defaultAvatar?.dispose?.();scene.remove(avatar);release(scene);};
  reset();const exit=city.privateLayer.mount({scene,camera,frame:draw});if(!exit){dispose();throw Error('Another city district is active');}
  return {renderGraph,reset,street,step,dispose(){exit();dispose();}};
}

export function openWalletCity(report,{onClose,isCurrent}={}){
  const dlg=el('dialog',null,'wallet-city'),style=el('style',css);dlg.setAttribute('aria-labelledby','walletCityTitle');dlg.append(style);
  const hdr=el('header'),title=el('h1','Wallet City');title.id='walletCityTitle';
  const back=el('button','← Return to BURN City');back.type='button';hdr.append(title);if(report.as_of){const snapshot=new Date(report.as_of);if(!isNaN(snapshot))hdr.append(el('small','Ecosystem snapshot: '+snapshot.toLocaleString()));}hdr.append(back);dlg.append(hdr);
  const menu=el('nav');menu.setAttribute('aria-label','Token district');dlg.append(menu);
  const split=el('div',null,'wc-split'),world=el('div',null,'wc-world'),aside=el('aside');split.append(world,aside);dlg.append(split);
  const foot=el('p','Private ledger snapshot. Rails show recorded wallet-to-wallet movements. An activation does not prove common ownership. A later XRP transfer does not prove where the proceeds came from.','wc-disclaimer');dlg.append(foot);
  document.body.append(dlg);dlg.showModal();
  let closed=false,market=ALL,selected=null,graph,scene,query='';
  try {scene=makeView(world,key=>{selected=key;renderAside();},window.__city);dlg.classList.add('shared-city');world.append(el('div','Drag to look · pinch to zoom · WASD in street view','wc-hint'));}
  catch{world.replaceChildren(el('p','3D is unavailable on this device. The same wallets and routes are listed below.','wc-hint'));}
  const complete=()=>{
    if(closed)return;closed=true;clearInterval(check);scene?.dispose();dlg.remove();onClose?.();
  };
  const check=setInterval(()=>{if(isCurrent&&!isCurrent())close();},1000);
  const close=()=>{if(dlg.open)dlg.close();complete();};
  const tokenList=[ALL,...Object.keys(report.markets||{})].slice(0,13);
  const navs=tokenList.map(n=>{
    const b=el('button',n);b.type='button';b.addEventListener('click',()=>{market=n;selected=null;render();});menu.append(b);return b;
  });
  const find=el('input');find.type='search';find.placeholder='Find wallet by label or address';find.setAttribute('aria-label',find.placeholder);find.oninput=()=>{query=find.value.trim().toLowerCase();renderAside();};menu.append(find);
  const reset=el('button','Aerial view');reset.type='button';reset.onclick=()=>scene?.reset();menu.append(reset);
  const street=el('button','Street level');street.type='button';street.onclick=()=>{scene?.street(); street.focus();};menu.append(street);
  const walk=el('div',null,'wc-walk');walk.hidden=true;walk.setAttribute('role','group');walk.setAttribute('aria-label','Street movement');
  for(const [key,name] of [['a','Left'],['w','Forward'],['s','Back'],['d','Right']]){const b=el('button',name);b.type='button';b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);scene?.step(key,true);};b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>scene?.step(key,false);walk.append(b);}world.append(walk);
  reset.onclick=()=>{scene?.reset();walk.hidden=true;};
  street.onclick=()=>{scene?.street();walk.hidden=false;street.focus();};
  if(!scene){reset.hidden=true;street.hidden=true;}
  function render(){
    graph=districtGraph(report,market);
    navs.forEach((b,i)=>b.setAttribute('aria-pressed',String(tokenList[i]===market)));
    scene?.renderGraph(graph);scene?.reset();renderAside();
  }
  function renderAside(){
    const map=new Map(graph.nodes.map(n=>[n.key,n])), n=map.get(selected), route=graph.edges.find(e=>e.id===selected);
    const head=el('h2',n?n.label:route?'Wallet route':'Wallet directory');
    const instruction=el('p',n?n.key:route?'Verified ledger receipt for this route.':'Tap a wallet building or glowing route to inspect it.','wc-instructions');
    aside.replaceChildren(head,instruction);
    const coverage=report.markets?.[market];if(coverage?.scope_label)aside.append(el('p',coverage.scope_label,'wc-instructions'));if(coverage?.movement_only){aside.append(el('p',`Ledger ${coverage.last_ledger} · ${coverage.wallets_scanned} wallets scanned · ${coverage.wallet_histories_complete} complete histories · ${coverage.observed_transfers} observed transfers`,'wc-instructions'));}
    if(n)for(const [asset,m] of Object.entries(n.assets||{})){const bits=[];if(m.balance)bits.push(m.balance+' '+asset+' held');if(Number(m.turnover)>0)bits.push(xrp(m.turnover)+' observed XRP AMM turnover'); if(m.lpEvents)bits.push(m.lpEvents+' LP events');if(Number.isFinite(Number(m.net)))bits.push(xrp(m.net)+' net swaps (not profit)');if(bits.length)aside.append(el('p',bits.join(' · '),'wc-instructions'));}
    const list=el('div',null,'wc-list');
    for(const b of graph.nodes.filter(v=>!query||v.label.toLowerCase().includes(query)||v.key.toLowerCase().includes(query))){const x=el('button',b.label);x.type='button';x.setAttribute('aria-pressed',String(selected===b.key));x.onclick=()=>{selected=b.key===selected?null:b.key;renderAside();[...aside.querySelectorAll('button')].find(v=>v.textContent===b.label)?.focus();};list.append(x);}
    if(!n&&!route){aside.append(list);return;}
    const edges=route?[route]:graph.edges.filter(e=>e.from===selected||e.to===selected);
    const routes=el('ul',null,'wc-links');
    for(const e of edges){
      const li=el('li'), label=el('span',e.label,'wc-route');label.style.color='#'+(palette[e.kind]||palette.payment).toString(16).padStart(6,'0');
      const text=el('p',map.get(e.from).label+' → '+map.get(e.to).label+(quantity(e)?' · '+quantity(e):''));
      li.append(label,text);
      if(e.bound)li.append(el('p','At least '+xrp(e.bound)+' traced to the sale.'));
      if(e.detail)li.append(el('p',e.detail,'wc-instructions'));
      if(e.receipt){const a=el('a','Open ledger receipt');a.href=e.receipt;a.target='_blank';a.rel='noopener noreferrer';li.append(a);}
      routes.append(li);
    }
    aside.append(routes,list);
  }
  back.onclick=close;dlg.addEventListener('close',complete,{once:true});
  dlg.addEventListener('keydown',e=>{
    e.stopPropagation();const k=e.key.toLowerCase();
    if(scene&&e.target!==find&&['w','a','s','d','shift'].includes(k)){e.preventDefault();scene.step(k,true);}
  });
  dlg.addEventListener('keyup',e=>{e.stopPropagation();scene?.step(e.key.toLowerCase(),false);});
  addEventListener('pagehide',close,{once:true,signal:(()=>{const c=new AbortController();dlg.addEventListener('close',()=>c.abort(),{once:true});return c.signal;})()});
  render();back.focus();return close;
}
