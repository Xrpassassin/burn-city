import {ECO_COLORS} from './wallet-city-eco-view.mjs';
// Wallet City inside the live BURN City scene: the same world, camera, lights and walker, with a
// client-local layer of wallet buildings and directional wallet routes in place of the AMM rails.
// Nothing here is added to presence, chat or any request: the layer is local three.js objects only,
// and close() removes and disposes every object, hook and collider it added.
// Draws: 6 instanced meshes (bodies, crowns, shared markers, route segments, arrows, moving lights)
// + 1 line set for the selected wallet's "same wallet" links. Unlit parts use MeshBasicMaterial;
// bodies use one MeshStandardMaterial with the city's existing lights (no new light, no light slot).
import * as THREE from 'three';
import {ROUTE_KINDS,cityGraph,traceWallet,anchorFor} from './wallet-city-core.mjs';
import {heldBuildingPairs} from './wallet-city-held-links.mjs';
import {ammMachineGeometries} from './wallet-city-amm-machine.mjs';

// AMM objects the City names at build time (app.js). Bridges/terminals come from __city.bridges.
const AMM_NAMES=new Set(['promoted-rails','promoted-rail-cores','AMM verified permanent LP gold core','AMM swirls','AMM swirl sparks','AMM pool ships','AMM pool ship lights','AMM forever plaques']);
const SEG=14;                         // segments per route arc (one instance each)
const ROLE={wallet:0x7fb2ee,issuer:0xffb873,service:0x66d1bb};
const SHARED=0xff7ae0;
export function cityAnchors(city){
  return (city?.E?.nodes||[]).filter(n=>n?.pos&&typeof n.key==='string'&&n.key.includes('-')&&n.name!=='XRP')
    .map(n=>({key:n.key,name:n.name,x:n.pos.x,z:n.pos.z,w:(n.w||4)*(n.sxz||1),r:n.distR||30,h:Number.isFinite(n.top)?n.top:(n.h||0)}));
}
export function xrpPortalHub(city){
  const xrp=(city?.E?.nodes||[]).find(n=>n?.name==='XRP'&&n.pos);
  return xrp?{x:xrp.pos.x,z:xrp.pos.z,w:(xrp.w||4)*(xrp.sxz||1)}:null;
}
// Placement test on the City's own roads, colliders (towers, blocks, props), lake and landmarks.
export function freeSpotTest(city,anchors){
  const cell=10,grid=new Map(),key=(i,j)=>i*65536+j;
  for(const c of city?.colliders||[]){
    if(!(c?.r>0))continue;
    for(let i=Math.floor((c.x-c.r)/cell);i<=Math.floor((c.x+c.r)/cell);i++)for(let j=Math.floor((c.z-c.r)/cell);j<=Math.floor((c.z+c.r)/cell);j++){
      const k=key(i,j);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(c);
    }
  }
  const onRoad=typeof window!=='undefined'&&window.__onRoad,est=typeof window!=='undefined'&&window.__estate;
  return (x,z,r)=>{
    for(const a of anchors)if(Math.hypot(x-a.x,z-a.z)<a.w*2.05+r+2)return false;
    for(let i=Math.floor((x-r-2)/cell);i<=Math.floor((x+r+2)/cell);i++)for(let j=Math.floor((z-r-2)/cell);j<=Math.floor((z+r+2)/cell);j++){
      for(const c of grid.get(key(i,j))||[])if(Math.hypot(c.x-x,c.z-z)<c.r+r+1.2)return false;
    }
    if(onRoad&&onRoad(x,z,r*1.05+1))return false;
    if(est?.inLake?.(x,z)||est?.inCityIsland?.(x,z))return false;
    return true;
  };
}
// Lit-window grid (one small canvas texture): wallet buildings read as buildings at night too.
function windowTexture(){
  if(typeof document==='undefined')return null;
  const c=document.createElement('canvas');c.width=32;c.height=64;const g=c.getContext('2d');
  g.fillStyle='#000';g.fillRect(0,0,32,64);
  for(let y=3;y<62;y+=6)for(let x=3;x<30;x+=7){const k=((x*7+y*13)%11)/11;g.fillStyle=`rgba(255,240,210,${.25+.6*k})`;g.fillRect(x,y,4,3);}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.magFilter=THREE.NearestFilter;return t;
}
const unitBox=()=>{const g=new THREE.BoxGeometry(1,1,1);g.translate(0,.5,0);return g;};
export function createWalletWorld(city,{onSelect=()=>{},onDistrict,launchByIssue,debug=false}={}){
  const {S,C,R}=city;
  const anchors=cityAnchors(city),isFree=freeSpotTest(city,anchors);
  const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  const group=new THREE.Group();group.name='wallet-city (client-local)';
  const mats={
    body:new THREE.MeshStandardMaterial({color:0xffffff,emissive:0xbfe2ff,emissiveIntensity:.85,emissiveMap:windowTexture(),roughness:.5,metalness:.3}),
    sink:new THREE.MeshBasicMaterial({color:0x08091b}),
    fissure:new THREE.MeshBasicMaterial({color:0xa18af3,toneMapped:false}),
    ghost:new THREE.MeshBasicMaterial({color:0x9bd5ff,transparent:true,opacity:.23,depthWrite:false,toneMapped:false}),
    ghostMemorial:new THREE.MeshBasicMaterial({color:0xffbd66,transparent:true,opacity:.76,depthWrite:false,toneMapped:false}),
    ghostWire:new THREE.MeshBasicMaterial({color:0xc3edff,transparent:true,opacity:.52,depthWrite:false,wireframe:true,toneMapped:false}),
    crown:new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false}),
    machineCase:new THREE.MeshStandardMaterial({color:0x424957,metalness:.62,roughness:.46,emissive:0x141218}),
    machineMetal:new THREE.MeshStandardMaterial({color:0xa3a7a9,metalness:.75,roughness:.33,emissive:0x211b18}),
    machineCore:new THREE.MeshBasicMaterial({color:0xff8d45,side:THREE.DoubleSide,toneMapped:false}),
    portalRing:new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false}),
    portalGlass:new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide,transparent:true,opacity:.42,depthWrite:false,toneMapped:false}),
    shared:new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false}),
    seg:new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.9,depthWrite:false,toneMapped:false}),
    arrow:new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false}),
    glow:new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false}),
    link:new THREE.LineDashedMaterial({color:0xbfa2ff,dashSize:3.5,gapSize:2.4,transparent:true,opacity:.95,depthWrite:false}),
  };
  const geos={box:unitBox(),sink:new THREE.CircleGeometry(1,11).rotateX(-Math.PI/2),crown:new THREE.BoxGeometry(1,.35,1),ember:new THREE.OctahedronGeometry(1,0),halo:new THREE.TorusGeometry(1,.07,5,16).rotateX(Math.PI/2),portalRing:new THREE.TorusGeometry(1,.10,8,32),portalGlass:new THREE.CircleGeometry(.89,32),portalHit:new THREE.SphereGeometry(1,10,8),shared:new THREE.OctahedronGeometry(1,0),seg:new THREE.BoxGeometry(1,1,1),arrow:new THREE.ConeGeometry(1,2.2,8).rotateX(Math.PI/2),glow:new THREE.SphereGeometry(1,8,6),pick:new THREE.BoxGeometry(1,1,1)};
  const machineGeo=ammMachineGeometries();
  let report=null,meshes=null,graph=null,curves=[],selection=null,selectionMarket=null,trace=null,spotlight=null,colliderAdds=[],focus='All markets',trailSteps=0,trailStart=0,lastT=0;
  const hidden=[];let active=true;
  const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),v=new THREE.Vector3(),v2=new THREE.Vector3(),sc=new THREE.Vector3(),col=new THREE.Color(),Z=new THREE.Vector3(0,0,1);
  function hideAmm(){
    const add=o=>{if(o&&!hidden.some(h=>h[0]===o))hidden.push([o,o.visible]);};
    for(const b of city.bridges||[]){add(b.group);add(b.term);}
    for(const o of S.children)if(AMM_NAMES.has(o.name))add(o);
    for(const [o] of hidden)o.visible=false;
  }
  function restoreAmm(){for(const [o,vis] of hidden)o.visible=vis;hidden.length=0;}
  function clearMeshes(){
    if(!meshes)return;
    for(const m of Object.values(meshes)){group.remove(m);if(m.isInstancedMesh)m.dispose();}
    meshes.link?.geometry?.dispose();
    meshes=null;
    for(const c of colliderAdds){const i=city.colliders.indexOf(c);if(i>=0)city.colliders.splice(i,1);}
    colliderAdds=[];
  }
  const siteById=new Map();
  function arc(a,b,i){
    const A=new THREE.Vector3(a.x,a.h+(a.role==='service'?0:.6),a.z),B=new THREE.Vector3(b.x,b.h+(b.role==='service'?0:.6),b.z),d=Math.hypot(b.x-a.x,b.z-a.z)||1;
    const bend=((i%5)-2)*1.4,M=new THREE.Vector3((a.x+b.x)/2-(b.z-a.z)/d*bend,Math.max(A.y,B.y)+3+Math.min(40,d*.14),(a.z+b.z)/2+(b.x-a.x)/d*bend);
    // Stay above every tower the arc passes over (top + 3 m), like the City's own rails.
    for(let it=0;it<5;it++){
      let need=0;const cu=new THREE.QuadraticBezierCurve3(A,M,B);
      for(let k=1;k<16;k++){cu.getPoint(k/16,v);for(const t of anchors){if(Math.hypot(v.x-t.x,v.z-t.z)<t.w*1.2+1.5)need=Math.max(need,t.h+3-v.y);}}
      if(need<=0)break;M.y+=need*1.25;
    }
    return new THREE.QuadraticBezierCurve3(A,M,B);
  }
  function build(nextFocus){
    focus=nextFocus;clearMeshes();siteById.clear();
    graph=cityGraph(report,{anchors,isFree,focus,exchangeHub:xrpPortalHub(city)});indexDistrictTowers();
    const sites=graph.sites,routes=graph.routes;
    trailSteps=routes.reduce((n,r)=>Number.isInteger(r.trailStep)?Math.max(n,r.trailStep+1):n,0);trailStart=lastT;
    for(const s of sites){siteById.set(s.id,s);if((s.role!=='wallet'&&s.role!=='issuer')||s.sinkhole)continue;const c={x:s.x,z:s.z,r:s.size*.75,h:s.h};city.colliders.push(c);colliderAdds.push(c);}
    const buildings=sites.filter(s=>s.role!=='service'&&s.role!=='pool'),portals=sites.filter(s=>s.role==='service'),pools=sites.filter(s=>s.role==='pool');
    const n=Math.max(1,buildings.length),nr=Math.max(1,routes.length);
    const body=new THREE.InstancedMesh(geos.box,mats.body,n),crown=new THREE.InstancedMesh(geos.crown,mats.crown,n);
    const portalRing=new THREE.InstancedMesh(geos.portalRing,mats.portalRing,Math.max(1,portals.length));
    const portalGlass=new THREE.InstancedMesh(geos.portalGlass,mats.portalGlass,Math.max(1,portals.length));
    const portalHit=new THREE.InstancedMesh(geos.portalHit,mats.glow,Math.max(1,portals.length));
    portalRing.name='Exchange portal frames';portalGlass.name='Exchange portal glass';portalHit.visible=false;
    portalRing.count=portalGlass.count=portalHit.count=portals.length;
    const up=new THREE.Vector3(0,1,0);
    portals.forEach((s,i)=>{
      m4.compose(v.set(s.x,s.h,s.z),q.setFromAxisAngle(up,s.yaw),sc.set(s.size*.84,s.size,s.size*.84));
      portalRing.setMatrixAt(i,m4);portalGlass.setMatrixAt(i,m4);
      portalRing.setColorAt(i,col.setHex(0x78ffd9));portalGlass.setColorAt(i,col.setHex(0x286b77));
      m4.compose(v,q.identity(),sc.set(s.size*.9,s.size,s.size*.9));portalHit.setMatrixAt(i,m4);
    });
    const machineCase=new THREE.InstancedMesh(machineGeo.case,mats.machineCase,Math.max(1,pools.length));
    const machineMetal=new THREE.InstancedMesh(machineGeo.metal,mats.machineMetal,Math.max(1,pools.length));
    const machineCore=new THREE.InstancedMesh(machineGeo.core,mats.machineCore,Math.max(1,pools.length));
    const machinePick=new THREE.InstancedMesh(geos.portalHit,mats.glow,Math.max(1,pools.length));
    machineCase.name='Floating AMM furnace machines';machinePick.visible=false;
    const machines=[machineCase,machineMetal,machineCore,machinePick];
    for(const m of machines)m.count=pools.length;
    pools.forEach((s,i)=>{
      const hub=graph.districts.find(d=>d.market===s.market);
      const yaw=hub?Math.atan2(hub.x-s.x,hub.z-s.z):0;
      m4.compose(v.set(s.x,s.h,s.z),q.setFromAxisAngle(up,yaw),sc.setScalar(1.1));
      for(const m of [machineCase,machineMetal,machineCore])m.setMatrixAt(i,m4);
      machineCore.setColorAt(i,col.setHex(0xffca90));
      m4.compose(v,q.identity(),sc.set(4.5,2.3,3.5));machinePick.setMatrixAt(i,m4);
    });
    body.count=crown.count=buildings.length;
    const embers=buildings.filter(s=>s.burnTier>0),halos=embers.filter(s=>s.burnTier>=2);
    const ember=new THREE.InstancedMesh(geos.ember,mats.crown,Math.max(1,embers.length));
    const halo=new THREE.InstancedMesh(geos.halo,mats.crown,Math.max(1,halos.reduce((n,s)=>n+(s.burnTier===3?2:1),0)));
    ember.name='Prometheus Crowns';halo.name='Prometheus Crown fire rings';ember.count=embers.length;
    embers.forEach((s,i)=>{
      m4.compose(v.set(s.x,s.h+.8+s.burnTier*.3,s.z),q.identity(),sc.set(.35+s.burnTier*.16,.6+s.burnTier*.53,.35+s.burnTier*.16));
      ember.setMatrixAt(i,m4);ember.setColorAt(i,col.setHex(s.burnTier===3?0xffe091:0xff862f));
    });
    let haloCount=0;
    for(const s of halos)for(let level=0;level<s.burnTier-1;level++){
      const radius=s.size*(.59+level*.14);
      m4.compose(v.set(s.x,s.h+1.14+level*.86,s.z),q.identity(),sc.set(radius,radius,radius));
      halo.setMatrixAt(haloCount,m4);halo.setColorAt(haloCount++,col.setHex(level?0xffc66d:0xff6631));
    }
    halo.count=haloCount;
    const cemetery=buildings.filter(s=>s.sinkhole),ghostSites=buildings.filter(s=>s.ghostHeight>0&&s.burnTier<2),memorials=buildings.filter(s=>s.ghostHeight>0&&s.burnTier>=2);
    const sink=new THREE.InstancedMesh(geos.sink,mats.sink,Math.max(1,cemetery.length));
    const rim=new THREE.InstancedMesh(geos.halo,mats.fissure,Math.max(1,cemetery.length));
    const ghosts=new THREE.InstancedMesh(geos.box,mats.ghost,Math.max(1,ghostSites.length));
    const ghostWire=new THREE.InstancedMesh(geos.box,mats.ghostWire,Math.max(1,ghostSites.length));
    const ghostMemorials=new THREE.InstancedMesh(geos.box,mats.ghostMemorial,Math.max(1,memorials.length));
    ghostMemorials.name='Gold burn memorial towers';ghostMemorials.count=memorials.length;
    sink.name='Verified wallet sell-out sinkholes';ghosts.name='Today-price ghost towers';
    sink.count=rim.count=cemetery.length;ghosts.count=ghostWire.count=ghostSites.length;
    cemetery.forEach((s,i)=>{
      m4.compose(v.set(s.x,.08,s.z),q.identity(),sc.set(s.size*.83,1,s.size*.66));sink.setMatrixAt(i,m4);
      m4.compose(v.set(s.x,.11,s.z),q.identity(),sc.set(s.size*.82,.56,s.size*.65));rim.setMatrixAt(i,m4);
    });
    ghostSites.forEach((s,i)=>{
      m4.compose(v.set(s.x,s.burnTier?s.h+1:.45,s.z),q.identity(),sc.set(s.size*.75,s.ghostHeight,s.size*.75));
      ghosts.setMatrixAt(i,m4);ghostWire.setMatrixAt(i,m4);
    });
    memorials.forEach((s,i)=>{
      m4.compose(v.set(s.x,s.h+1,s.z),q.identity(),sc.set(s.size*.75,s.ghostHeight,s.size*.75));ghostMemorials.setMatrixAt(i,m4);
    });
    const sharedSites=sites.filter(s=>s.shared),shared=new THREE.InstancedMesh(geos.shared,mats.shared,Math.max(1,sharedSites.length));
    const seg=new THREE.InstancedMesh(geos.seg,mats.seg,(nr+routes.filter(r=>r.kind==='activation').length)*SEG),arrow=new THREE.InstancedMesh(geos.arrow,mats.arrow,nr*2),glow=new THREE.InstancedMesh(geos.glow,mats.glow,nr);
    const pick=new THREE.InstancedMesh(geos.pick,mats.glow,nr*SEG);pick.visible=false;   // fat, never drawn: easy taps on thin routes
    body.name='wallet-buildings';seg.name='wallet-routes';
    buildings.forEach((s,i)=>{
      m4.compose(v.set(s.x,0,s.z),q.identity(),sc.set(s.sinkhole?0:s.size,s.h,s.sinkhole?0:s.size));body.setMatrixAt(i,m4);
      body.setColorAt(i,col.setHex((s.burnTier>=2?0xd49a59:s.sinkhole?0x56576b:s.role==='pool'?0x38dfcf:ROLE[s.role]||ROLE.wallet)).multiplyScalar(.85));
      m4.compose(v.set(s.x,s.h-.2,s.z),q.identity(),sc.setScalar(s.sinkhole?0:1).multiply(v2.set(s.size*1.08,1,s.size*1.08)));crown.setMatrixAt(i,m4);
      crown.setColorAt(i,col.setHex(s.rankRole?ECO_COLORS[s.rankRole]:s.shared?SHARED:s.soldOut?0x9ea5be:s.role==='pool'?0x2af1cf:(ROLE[s.role]||ROLE.wallet)));
    });
    sharedSites.forEach((s,i)=>{m4.compose(v.set(s.x,s.h+1.8,s.z),q.identity(),sc.set(.8,1.1,.8));shared.setMatrixAt(i,m4);shared.setColorAt(i,col.setHex(SHARED));});
    shared.count=sharedSites.length;
    const ranked=buildings.filter(s=>s.rankRole),rankMarks=new THREE.InstancedMesh(geos.shared,mats.shared,Math.max(1,ranked.length*2));
    rankMarks.name='Ecosystem ranking markers';let rankCount=0;
    for(const s of ranked){
      const markers=s.rankRole==='both'?['holder','trader']:[s.rankRole];
      markers.forEach((type,i)=>{
        m4.compose(v.set(s.x+(markers.length===2?(i?0.65:-0.65):0),s.h+1.45,s.z),q.identity(),sc.set(.43,.65,.43));
        rankMarks.setMatrixAt(rankCount,m4);rankMarks.setColorAt(rankCount++,col.setHex(ECO_COLORS[type]));
      });
    }
    rankMarks.count=rankCount;
    curves=routes.map((r,i)=>{
      const a=siteById.get(r.fromSite),b=siteById.get(r.toSite);
      return arc(r.kind==='lpHolding'?{...a,h:a.h+3}:a,b,i);
    });
    meshes={body,crown,portalRing,portalGlass,portalHit,machineCase,machineMetal,machineCore,machinePick,ember,halo,sink,rim,ghosts,ghostWire,ghostMemorials,shared,rankMarks,seg,arrow,glow,pick,link:new THREE.LineSegments(new THREE.BufferGeometry(),mats.link)};
    meshes.link.name='Same-wallet holding links (not transactions)';
    meshes.link.frustumCulled=false;
    for(const m of [body,crown,portalRing,portalGlass,portalHit,...machines,ember,halo,sink,rim,ghosts,ghostWire,ghostMemorials,shared,rankMarks,seg,arrow,glow,pick]){m.frustumCulled=false;}
    seg.renderOrder=0;glow.renderOrder=1;
    paintRoutes();
    group.add(body,crown,portalRing,portalGlass,portalHit,...machines,ember,halo,sink,rim,ghosts,ghostWire,ghostMemorials,shared,rankMarks,seg,arrow,glow,pick,meshes.link);
    return graph;
  }
  function routeColor(r){
    const lit=spotlight?(spotlight.has(r.from)||spotlight.has(r.to)):!trace||trace.routes.has(r.id),sel=selection===r.id;
    col.setHex(ROUTE_KINDS[r.kind].color);
    if(sel)col.lerp(new THREE.Color(0xffffff),.45);else if(!lit)col.multiplyScalar(.16);
    return col;
  }
  function paintRoutes(){
    if(!meshes)return;
    const {seg,arrow,glow,pick}=meshes,routes=graph.routes;
    let fundingCount=0;
    routes.forEach((r,i)=>{
      const cu=curves[i],w=r.width*(selection===r.id?1.6:1),funding=r.kind==='activation';
      const bank=funding?(routes.length+fundingCount++)*SEG:0;
      for(let k=0;k<SEG;k++){
        cu.getPoint(k/SEG,v);cu.getPoint((k+1)/SEG,v2);const len=v.distanceTo(v2);
        q.setFromUnitVectors(Z,v2.clone().sub(v).normalize());
        const mid=v.clone().add(v2).multiplyScalar(.5);
        const index=i*SEG+k;
        m4.compose(mid,q,sc.set(2.2,2.2,len));pick.setMatrixAt(index,m4);
        if(funding){
          // Two golden runners; arrows retain funding direction.
          const dx=v2.x-v.x,dz=v2.z-v.z,scale=.52/Math.max(1e-6,Math.hypot(dx,dz));
          const a=mid.clone().addScaledVector(v.set(-dz,0,dx),scale);
          const b=mid.clone().addScaledVector(v,-scale);
          const thickness=Math.max(.16,w);
          m4.compose(a,q,sc.set(thickness,thickness,len*1.03));seg.setMatrixAt(index,m4);
          m4.compose(b,q,sc.set(thickness,thickness,len*1.03));seg.setMatrixAt(bank+k,m4);seg.setColorAt(bank+k,routeColor(r));
        }else{
          m4.compose(mid,q,sc.set(w,w*.55,len*1.02));seg.setMatrixAt(index,m4);
        }
        seg.setColorAt(index,routeColor(r));
      }
      for(let j=0;j<2;j++){
        const t=j?.86:.5;cu.getPoint(t,v);q.setFromUnitVectors(Z,cu.getTangent(t,v2).normalize());
        const s=r.kind==='lpHolding'?0:Math.max(.32,w*1.5);m4.compose(v,q,sc.set(s,s,s));arrow.setMatrixAt(i*2+j,m4);arrow.setColorAt(i*2+j,routeColor(r));
      }
      glow.setColorAt(i,routeColor(r));
    });
    seg.count=(routes.length+fundingCount)*SEG;pick.count=routes.length*SEG;arrow.count=routes.length*2;glow.count=routes.length;
    for(const m of [seg,arrow,glow,pick]){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
    if(!routes.length){seg.count=arrow.count=glow.count=pick.count=0;}
    moveLights(lastT);
    paintSites();
  }
  function paintSites(){
    if(!meshes)return;
    const {body,link}=meshes,key=selection&&!selection.startsWith('route:')?selection:null,pts=[];
    graph.sites.filter(s=>s.role!=='service'&&s.role!=='pool').forEach((s,i)=>{
      const on=spotlight?spotlight.has(s.key):!trace||trace.wallets.has(s.key);
      col.setHex((s.burnTier>=2?0xd49a59:s.sinkhole?0x56576b:s.role==='pool'?0x38dfcf:ROLE[s.role]||ROLE.wallet)).multiplyScalar(s.key===key?1.35:on?.85:.3);body.setColorAt(i,col);
    });
    if(body.instanceColor)body.instanceColor.needsUpdate=true;
    const {portalRing,portalGlass}=meshes;
    graph.sites.filter(s=>s.role==='service').forEach((s,i)=>{
      const on=spotlight?spotlight.has(s.key):!trace||trace.wallets.has(s.key);
      portalRing.setColorAt(i,col.setHex(s.key===key?0xb9fff0:0x78ffd9).multiplyScalar(on?1:.35));
      portalGlass.setColorAt(i,col.setHex(s.key===key?0x498f9b:0x286b77).multiplyScalar(on?1:.28));
    });
    if(portalRing.instanceColor)portalRing.instanceColor.needsUpdate=true;
    if(portalGlass.instanceColor)portalGlass.instanceColor.needsUpdate=true;
    graph.sites.filter(s=>s.role==='pool').forEach((s,i)=>{
      meshes.machineCore.setColorAt(i,col.setHex(s.key===key?0xfff4cc:0xffca90));
    });
    if(meshes.machineCore.instanceColor)meshes.machineCore.instanceColor.needsUpdate=true;
    // Static violet roof-to-roof arcs share no arrows, pulse, or receipt with money routes.
    const pairs=key?heldBuildingPairs(graph,key,selectionMarket):[];
    for(const [i,[a,b]] of pairs.entries()){
      const curve=arc({...a,h:a.h+1.9},{...b,h:b.h+1.9},i);
      const sample=curve.getPoints(32);
      for(let n=1;n<sample.length;n++)pts.push(sample[n-1],sample[n]);
    }
    link.geometry.dispose();link.geometry=new THREE.BufferGeometry().setFromPoints(pts);link.computeLineDistances();link.visible=pts.length>0;
  }
  function moveLights(t){
    if(!meshes)return;
    const {glow}=meshes;
    const cycle=trailSteps?Math.max(0,t-trailStart)/1.8%trailSteps:0;
    graph.routes.forEach((r,i)=>{
      const step=Number.isInteger(r.trailStep);
      const u=reduced?.7:step?cycle%1:((t*(r.kind==='activation'?.08:.16)+i*.137)%1);curves[i].getPoint(u,v);
      const s=r.kind==='lpHolding'?0:step&&!reduced?(Math.floor(cycle)===r.trailStep?Math.max(.4,r.width*1.5):0):Math.max(.22,r.width*.95);
      m4.compose(v,q.identity(),sc.set(s,s,s));glow.setMatrixAt(i,m4);
    });
    glow.instanceMatrix.needsUpdate=true;
  }
  // Tap: buildings first, then routes (through the fat invisible proxy).
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
  let towerMarkets=new Map(),towerTargets=[];
  function indexDistrictTowers(){
    towerMarkets=new Map();towerTargets=[];
    if(!onDistrict)return;
    for(const d of graph.districts){
      if(focus!=='All markets'&&focus!==d.market)continue;
      const anchor=anchorFor(report,d.market,anchors);
      if(anchor)towerMarkets.set(anchor.key,d.market);
    }
    for(const [k,id] of launchByIssue||[])if(!towerMarkets.has(k))towerMarkets.set(k,id);
    towerTargets=(city.pick||[]).filter(o=>towerMarkets.has(o.userData?.node?.key)&&!o.userData?.lot);
  }
  function pickAt(clientX,clientY){
    if(!meshes)return null;
    const rect=R.domElement.getBoundingClientRect();
    ndc.set((clientX-rect.left)/rect.width*2-1,-(clientY-rect.top)/rect.height*2+1);ray.setFromCamera(ndc,C);
    group.updateMatrixWorld(true);
    const [b]=ray.intersectObjects([meshes.body,meshes.portalHit,meshes.machinePick,meshes.sink,meshes.ghosts,meshes.ghostMemorials],false),r=ray.intersectObject(meshes.pick,false)[0];
    const t=ray.intersectObjects(towerTargets.filter(o=>o.parent?.visible!==false),false)[0];
    if(t&&t.distance<Math.min(b?.distance??Infinity,r?.distance??Infinity))
      return {type:'district',market:towerMarkets.get(t.object.userData.node.key)};
    if(b&&(!r||b.distance<=r.distance+1)){
      const site=graph.sites.filter(s=>b.object===meshes.portalHit?s.role==='service':
        b.object===meshes.machinePick?s.role==='pool':b.object===meshes.sink?s.sinkhole:b.object===meshes.ghosts?s.ghostHeight>0&&s.burnTier<2:b.object===meshes.ghostMemorials?s.ghostHeight>0&&s.burnTier>=2:s.role!=='service'&&s.role!=='pool')[b.instanceId];
      if(site)return {type:'wallet',key:site.key,site};
    }
    if(r){const route=graph.routes[Math.floor(r.instanceId/SEG)];return route?{type:'route',route}:null;}
    return null;
  }
  const tapHook=e=>{
    if(!active)return false;const hit=pickAt(e.clientX,e.clientY);if(!hit)return false;
    if(hit.type==='district')onDistrict(hit.market);
    else onSelect(hit.type==='wallet'?hit.key:hit.route.id,hit);return true;
  };
  const nearHook=(p,bd)=>{
    if(!active||!graph)return null;let best=null,d0=Math.min(bd??9,7);
    for(const s of graph.sites){if(s.role==='service'||s.role==='pool')continue;const d=Math.hypot(p.x-s.x,p.z-s.z)-s.size*.7;if(d<d0){d0=d;best=s;}}
    if(onDistrict)for(const d of graph.districts){
      if(!d.anchored||focus!=='All markets'&&d.market!==focus)continue;
      const distance=Math.abs(Math.hypot(p.x-d.x,p.z-d.z)-d.inner);
      if(distance<d0&&(!best||distance<d0-1))return {label:d.market+' wallet leaderboards',act:()=>onDistrict(d.market)};
    }
    if(!best)return null;const w=graph.wallets.get(best.key);
    return {label:'Inspect wallet '+(w?.label||best.key),act:()=>onSelect(best.key,{type:'wallet',key:best.key,site:best})};
  };
  const mmHook=(mm,s)=>{
    if(!active||!graph)return;
    for(const site of graph.sites){mm.fillStyle=site.role==='service'?'#78ffd9':site.role==='pool'?'#ffad62':site.rankRole?'#'+ECO_COLORS[site.rankRole].toString(16):site.shared?'#ff7ae0':'#9cc8ff';mm.fillRect(site.x*s-1.5,site.z*s-1.5,3,3);}
  };
  // Per-frame: keep the AMM layer hidden, move route lights, place labels.
  const tags=document.createElement('div');tags.className='wc-tags';tags.setAttribute('aria-hidden','true');document.body.append(tags);
  const tagPool=[];
  function tagAt(i){if(!tagPool[i]){const s=document.createElement('span');tags.append(s);tagPool[i]=s;}return tagPool[i];}
  function labels(){
    if(!graph)return;
    const rect=R.domElement.getBoundingClientRect(),cam=C.position,want=[];
    for(const d of graph.districts){if(focus!=='All markets'&&d.market!==focus)continue;
      want.push({x:d.x,y:d.anchored?3:6,z:d.z+(d.anchored?d.inner:0),text:d.market+' wallets · '+(d.anchored?'':'no BURN City landmark · ')+d.fresh.label,cls:'d',dist:Math.hypot(d.x-cam.x,d.z-cam.z)});}
    for(const s of graph.sites.filter(s=>s.role==='service')){
      want.push({x:s.x,y:s.h+s.size,z:s.z,text:graph.wallets.get(s.key).label+' · …'+s.key.slice(-6),cls:'d',dist:Math.hypot(s.x-cam.x,s.z-cam.z)});
    }
    const key=selection&&!selection.startsWith('route:')?selection:null;
    const near=graph.sites.map(s=>({s,dist:Math.hypot(s.x-cam.x,s.z-cam.z)})).filter(o=>o.s.role!=='service'&&(o.dist<70||o.s.key===key)).sort((a,b)=>a.dist-b.dist).slice(0,9);
    for(const {s,dist} of near){const w=graph.wallets.get(s.key);want.push({x:s.x,y:s.h+s.ghostHeight+2.6,z:s.z,text:(w?.label||s.key)+(s.soldOut?' · Sold out':'')+(s.shared?' · same wallet in '+w.markets.length+' districts':''),cls:s.key===key?'w sel':s.shared?'w shared':'w',dist});}
    let used=0;
    for(const o of want){
      if(o.dist>(o.cls==='d'?900:90))continue;
      v.set(o.x,o.y,o.z).project(C);if(v.z>1||Math.abs(v.x)>1.02||Math.abs(v.y)>1.02)continue;
      const el=tagAt(used++);if(el.textContent!==o.text)el.textContent=o.text;el.className=o.cls;el.hidden=false;
      el.style.transform=`translate(${(rect.left+(v.x+1)/2*rect.width).toFixed(1)}px,${(rect.top+(1-v.y)/2*rect.height).toFixed(1)}px) translate(-50%,-100%)`;
    }
    for(let i=used;i<tagPool.length;i++)tagPool[i].hidden=true;
  }
  const frame=(dt,t)=>{if(!active)return;for(const [o] of hidden)if(o.visible)o.visible=false;if(!reduced)moveLights(t);lastT=t;labels();};
  const hooks=[['__tapHooks',tapHook],['__nearHooks',nearHook],['__mmHooks',mmHook],['__preRender',frame]];
  for(const [k,f] of hooks)(window[k]=window[k]||[]).unshift(f);
  async function warm(){
    // Compile the layer's programs against the City's lights before it shows (no mid-session links).
    // compile() only links programs for visible objects: show every part (the selection links too) while warming.
    group.visible=true;const rt0=R.getRenderTarget(),was=meshes?Object.values(meshes).map(m=>[m,m.visible]):[];
    for(const [m] of was)m.visible=true;
    if(meshes&&!meshes.link.geometry.attributes.position)meshes.link.geometry.setFromPoints([new THREE.Vector3(),new THREE.Vector3(0,1,0)]);
    try{R.setRenderTarget(city.comp?.readBuffer||null);const job=R.compileAsync?R.compileAsync(group,C,S):R.compile(group,C,S);R.setRenderTarget(rt0);await Promise.race([job,new Promise(r=>setTimeout(r,4000))]);}
    catch{R.setRenderTarget(rt0);}
    for(const [m,v] of was)m.visible=v;
  }
  return {
    async open(data,initialFocus){
      report=data;build(initialFocus);hideAmm();await warm();if(active)S.add(group);return graph;
    },
    setFocus(f,data=report){report=data;selection=null;selectionMarket=null;trace=null;spotlight=null;build(f);return graph;},
    select(id,fromMarket=null){selection=id||null;selectionMarket=fromMarket;paintRoutes();},
    spotlight(keys){spotlight=keys?.length?new Set(keys):null;trace=null;paintRoutes();},
    trace(key){spotlight=null;trace=key?traceWallet(graph,key):null;paintRoutes();return trace;},
    get graph(){return graph;},get focus(){return focus;},get traceSet(){return trace;},
    site(key){return graph?.sites.find(s=>s.key===key)||null;},
    curve(routeId){const i=graph?.routes.findIndex(r=>r.id===routeId);return i>=0?curves[i]:null;},
    screenOf(x,y,z){v.set(x,y,z).project(C);const r=R.domElement.getBoundingClientRect();return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height,onScreen:v.z<1&&Math.abs(v.x)<1&&Math.abs(v.y)<1};},
    pickAt,
    close(){
      if(!active)return;active=false;
      for(const [k,f] of hooks){const a=window[k];const i=a?a.indexOf(f):-1;if(i>=0)a.splice(i,1);}
      clearMeshes();S.remove(group);restoreAmm();tags.remove();
      for(const g of [...Object.values(geos),...Object.values(machineGeo)])g.dispose();mats.body.emissiveMap?.dispose();for(const m of Object.values(mats))m.dispose();
      graph=null;curves=[];report=null;
    },
  };
}
