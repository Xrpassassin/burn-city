import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { walkingIntent } from '../js/walking-input.mjs';
import { createWalkingPad } from '../js/walking-pad.mjs';
import { createCityStick, rightYawLook, stationControlsMode } from '../js/walk-controls.mjs';   // the City's stick, » run and look (Dec 9, 2026; ?stationcontrols=classic = old)
import { PORTS, SERVICES, TILE, walkStation, nearbyService } from './pilot-station-core.mjs';

const STATION_LAYER = 17;
const h = TILE / 2, top = 3.65;
const FURNITURE = new URL('../assets/estates-kit/furniture/', import.meta.url);
const props = [
  ['desk', 'exchange', 1, 1.95, -.4], ['desk', 'outfit', 1, -1.92, -.45],
  ['lounge-sofa', 'cantina', 1.12, 1.86, -.5], ['table-coffee', 'cantina', 1, 1.9, .85],
  ['plant-potted', 'vista', .9, -1.74, -.55], ['lounge-chair', 'vista', 1, 1.6, -.5],
];
const keys = new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','q','e','f','shift']);
const styles = `
body.bc-orbital-port #bcSpaceHud .top,body.bc-orbital-port #bcSpaceHud .bot,body.bc-orbital-port #bcSpRoam{display:none!important}
#bcPortWalk[hidden],#bcPortWalk [hidden]{display:none!important}
#bcPortWalk{position:fixed;inset:0;z-index:46;pointer-events:none;font:600 13px/1.35 system-ui;color:#ecf9ff}
#bcPortWalk .walk-look{position:absolute;inset:0;pointer-events:auto;touch-action:none;cursor:grab}
#bcPortWalk .walk-look:active{cursor:grabbing}
#bcPortWalk .walk-head{position:absolute;top:max(12px,env(safe-area-inset-top));left:12px;padding:9px 13px;background:#0e1925ed;border-left:3px solid var(--port-accent);border-radius:5px}
#bcPortWalk .walk-head strong{display:block;color:var(--port-accent);font-size:18px;letter-spacing:.04em}
#bcPortWalk .walk-head small{display:block}
#bcPortWalk .walk-map{position:absolute;right:12px;top:max(12px,env(safe-area-inset-top));display:grid;gap:2px;padding:8px;background:#0e1925ed;border:1px solid #56778888;border-radius:5px}
#bcPortWalk .walk-map i{width:14px;height:14px;font:800 9px/14px monospace;text-align:center;font-style:normal;color:#dcefff;background:#2e414e}
#bcPortWalk .walk-map i.you{color:#081620;background:var(--port-accent)}
#bcPortWalk .walk-center{position:absolute;left:50%;top:50%;width:5px;height:5px;border-radius:50%;background:#f5fcffbb;box-shadow:0 0 8px #defdff;transform:translate(-50%,-50%)}
#bcPortWalk .walk-interact{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom) + 72px);transform:translateX(-50%);pointer-events:auto;min-height:46px;width:max-content;max-width:calc(100vw - 30px);padding:8px 14px;background:#0e1f2d;color:#effcff;border:1px solid var(--port-accent);border-radius:8px;font:inherit;touch-action:manipulation}
#bcPortWalk .walk-guide{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom) + 18px);transform:translateX(-50%);max-width:calc(100vw - 22px);width:max-content;background:#0d1522da;border-radius:6px;padding:5px 8px;text-align:center;margin:0}
#bcPortWalk .walk-log{position:absolute;left:50%;top:calc(env(safe-area-inset-top) + 105px);transform:translateX(-50%);width:min(500px,calc(100vw - 28px));background:#101d28f0;border-top:2px solid var(--port-accent);padding:10px;border-radius:6px;box-sizing:border-box;margin:0}
#bcPortWalk .walk-look + div[aria-label="Walk around the station"]{left:max(12px,env(safe-area-inset-left))!important;bottom:calc(env(safe-area-inset-bottom) + 25px)!important;pointer-events:auto}
#bcPortWalk.cityc .walk-interact{bottom:calc(env(safe-area-inset-bottom) + 62px)}
@media(pointer:coarse){#bcPortWalk .walk-map i{width:11px;height:11px;font-size:8px;line-height:11px}#bcPortWalk .walk-guide,#bcPortWalk .walk-interact{left:auto;right:10px;transform:none;max-width:calc(100vw - 145px);text-align:right}}
`;
function el(tag, cls, text = '') {
  const n = document.createElement(tag); n.className = cls; if (text) n.textContent = text; return n;
}
const place = (o,x,y,z)=>{o.position.set(x,y,z);return o;};
function box(gx, gy, gz, x, y, z, list) {
  list.push(new THREE.BoxGeometry(gx,gy,gz).translate(x,y,z));
}
function sign(line1, line2, color) {
  const c=document.createElement('canvas'); c.width=512;c.height=152;
  const p=c.getContext('2d'); p.fillStyle='#0b1723';p.fillRect(0,0,c.width,c.height);
  p.fillStyle=color;p.fillRect(0,0,c.width,5);p.fillRect(12,21,4,98);
  p.font='700 48px system-ui';p.fillStyle='#e7f6fa';p.fillText(line1.toUpperCase(),32,66);
  p.font='700 22px monospace';p.fillStyle=color;p.fillText(line2,35,111);
  const tx=new THREE.CanvasTexture(c);tx.colorSpace=THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(2.65,.79),new THREE.MeshBasicMaterial({map:tx,toneMapped:false}));
}
function windowPanel(color) {
  const c=document.createElement('canvas');c.width=512;c.height=256;
  const x=c.getContext('2d');x.fillStyle='#071322';x.fillRect(0,0,512,256);
  for(let i=0;i<120;i++){x.fillStyle=i%6?'#6380a2':'#eefaff';x.fillRect((i*409+37)%512,(i*i*91+135)%256,i%6?1:2,i%6?1:2);}
  const grad=x.createRadialGradient(320,258,20,320,258,188);grad.addColorStop(0,'#122431');grad.addColorStop(.84,'#1a5269');grad.addColorStop(.97,color);grad.addColorStop(1,'#7cc8f500');
  x.fillStyle=grad;x.beginPath();x.arc(320,258,188,0,Math.PI*2);x.fill();
  const tx=new THREE.CanvasTexture(c);tx.colorSpace=THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(4.5,2.24),new THREE.MeshBasicMaterial({map:tx,toneMapped:false}));
}
function createDeck(port, loader) {
  const root = new THREE.Group(), floor=[], plates=[], shade=[], glow=[], trim=[];
  const coords = new Set(port.cells.map(c=>c.x+':'+c.z));
  const mats = [
    [floor,new THREE.MeshStandardMaterial({color:0x303943,metalness:.25,roughness:.65})],
    [plates,new THREE.MeshStandardMaterial({color:port.plates,metalness:.32,roughness:.64})],
    [shade,new THREE.MeshStandardMaterial({color:0x202936,metalness:.35,roughness:.72})],
    [glow,new THREE.MeshBasicMaterial({color:port.accent,toneMapped:false})],
    [trim,new THREE.MeshStandardMaterial({color:0x8b7958,metalness:.15,roughness:.55})],
  ];
  for (const c of port.cells) {
    const x=c.x*TILE,z=c.z*TILE;
    box(TILE-.015,.16,TILE-.015,x,-.108,z,floor);
    box(TILE,.15,TILE,x,top,z,shade);
    box(TILE*.67,.018,1.67,x,-.016,z,shade);
    box(.045,.028,TILE-.26,x,-.016,z,trim);
    for(const dx of [-1,1]) {
      box(.07,.045,TILE*.64,x+dx*1.24,top-.12,z,glow);
      box(.09,.14,TILE*.86,x+dx*2.24,top-.095,z,plates);
      if(!coords.has((c.x+dx)+':'+c.z)) {
        box(.14,top,TILE,x+dx*h,top/2,z,plates);
        box(.13,.56,TILE,x+dx*(h-.12),.37,z,shade);
        box(.12,.045,TILE*.93,x+dx*(h-.12),1.16,z,trim);
        for (const k of [-1,1]) box(.26,top,.15,x+dx*(h-.06),top/2,z+k*2.79,shade);
      }
      if(!coords.has(c.x+':'+(c.z+dx))) {
        box(TILE,top,.14,x,top/2,z+dx*h,plates);
        box(TILE,.56,.13,x,.37,z+dx*(h-.12),shade);
        box(TILE*.93,.045,.12,x,1.16,z+dx*(h-.12),trim);
      }
    }
    if(c.glyph==='+') {
      for(const dx of [-1,1]) box(.17,.017,1.05,x+dx*1.84,-.012,z,trim);
      if ((c.x + c.z) % 2) box(.17,.12,2.9,x,top-.11,z,shade);
    }
  }
  for (const neg of [-1,1]) {
    const hatch=port.terminals.airlock;
    box(.225,2.63,.18,hatch.x+neg*1.16,1.31,hatch.z-.86,glow);
    box(.29,2.74,.22,hatch.x+neg*1.37,1.37,hatch.z-.86,shade);
  }
  const hatch=port.terminals.airlock;
  box(2.31,.08,.19,hatch.x,2.58,hatch.z-.86,glow);
  box(2.85,.23,.18,hatch.x,2.83,hatch.z-.86,shade);
  box(2.2,2.5,.16,hatch.x,1.25,hatch.z-.92,shade);
  box(.72,.04,.36,hatch.x,1.28,hatch.z-.72,glow);
  const vista=port.terminals.vista, vx=Math.round(vista.x/TILE), vz=Math.round(vista.z/TILE);
  const wall=[[0,1],[0,-1],[1,0],[-1,0]].find(([dx,dz])=>!coords.has((vx+dx)+':'+(vz+dz)));
  if(wall){
    const [dx,dz]=wall, x=vx*TILE+dx*(h-.13), z=vz*TILE+dz*(h-.13), yaw=Math.atan2(-dx,-dz);
    const pane=place(windowPanel(port.accent),x,1.76,z);pane.rotation.y=yaw;root.add(pane);
    const header=place(sign('Observation','VIEWING GALLERY',port.accent),x-dx*.02,3.02,z-dz*.02);
    header.rotation.y=yaw;root.add(header);
  }
  for(const [i,t] of Object.values(port.terminals).entries()) {
    if(t.id==='vista')continue;
    const name=SERVICES[t.id][0];
    const s=sign(name,t.id==='airlock' ? '01 / FLIGHT DECK' : `0${i+1} / ${port.mark.split('/')[1].trim()}`,port.accent);
    root.add(place(s,t.x,2.8,t.z+(t.id==='airlock'?-.81:-1.08)));
    if (!['airlock','vista'].includes(t.id)) {
      // Service kiosks stay off the centerline and never occupy the adjacent walkable tile.
      box(.84,1.04,.42,t.x-.99,.52,t.z-.34,shade);
      box(.79,.30,.055,t.x-.99,1.10,t.z-.095,glow);
      box(.1,.022,.63,t.x-.52,-.023,t.z+.14,trim);
      box(.1,.022,.63,t.x+.52,-.023,t.z+.14,trim);
    }
  }
  // Colour-coded, baked batches rather than a new light source per panel.
  for(const [parts,m] of mats) {
    const geom=mergeGeometries(parts);
    if(geom)root.add(new THREE.Mesh(geom,m));
    parts.forEach(p=>p.dispose());
  }
  const sky = new THREE.HemisphereLight(0xe4eeff,0x8f9caa,1.45), key=new THREE.DirectionalLight(0xcaebff,1);
  place(key,8,14,3);root.add(sky,key);
  root.traverse(o=>o.layers.set(STATION_LAYER));
  let furnitureLoaded=0;
  const loading=Promise.allSettled(props.map(async ([model,id,scale,dx,dz])=>{
    const t=port.terminals[id];
    const gltf=await loader(model);
    const o=gltf.clone(true);o.scale.setScalar(scale);o.rotation.y=dx>0 ? -.7 : .75;
    place(o,t.x+dx,0,t.z+dz);
    o.traverse(n=>n.layers.set(STATION_LAYER));root.add(o);furnitureLoaded++;
  }));
  return {root,loading,get furnitureLoaded(){return furnitureLoaded;}};
}
export function createStationWalk({scene,camera,onAction}) {
  const style=el('style','');style.textContent=styles;document.head.append(style);
  const hud=el('div','');hud.id='bcPortWalk';hud.hidden=true;
  const area=el('div','walk-look'),head=el('div','walk-head'),name=el('strong',''),zone=el('small','');
  head.append(name,zone);hud.append(area);
  const cityc=stationControlsMode(location.search)==='city';
  const coarseNow=typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches;
  let pad;
  if(cityc){   // the City's pad + » Run at the City's spots; touch screens only, like createWalkingPad
    const cs=createCityStick(hud,{label:'Walk around the station',id:'bcPortStick',runId:'bcPortRun'});hud.classList.add('cityc');
    pad={get vector(){return cs.vector;},get run(){return cs.run;},reset:()=>cs.reset(),setVisible:v=>cs.setVisible(!!v&&coarseNow),set:(x,y)=>cs.set(x,y),setRun:on=>cs.setRun(on),city:true};
    cs.setVisible(false);
  } else pad=createWalkingPad(hud,{label:'Walk around the station',radius:47});
  const mini=el('div','walk-map'),dot=el('div','walk-center');
  mini.setAttribute('aria-hidden','true');mini.title='D: docking airlock · E: Exchange · O: Outfit · C: Cantina · W: wing · V: view';dot.setAttribute('aria-hidden','true');
  const act=el('button','walk-interact'),hint=el('p','walk-guide'),log=el('p','walk-log');
  act.type='button';act.hidden=true;log.hidden=true;log.setAttribute('role','status');
  const coarse=matchMedia('(pointer: coarse)').matches;
  hint.textContent=coarse?(cityc?'Left stick to walk · » run · drag to look':'Left stick to walk · drag to look'):'WASD to walk · drag or Q/E to look · F to interact';
  hud.append(head,mini,dot,act,hint,log);document.body.append(hud);
  const cache=new Map(), assets=new Map(), loader=new GLTFLoader(), pressed=new Set(), dots=new Map();
  const load=(model)=>{
    if(!assets.has(model))assets.set(model,loader.loadAsync(new URL(model+'.glb',FURNITURE).href).then(x=>x.scene));
    return assets.get(model);
  };
  let deck=null,port=null,portId=null,pos=null,pitch=0,view=null,blocked=false,drag=null,near=null,cellKey='',noticeTime=0;
  const clear=()=>{pressed.clear();pad.reset();drag=null;};
  addEventListener('blur',clear);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
  function interact() {
    if(!port||!near||blocked)return;
    clear(); if(near.id==='vista'){log.textContent=port.log;log.hidden=false;noticeTime=7;return;}
    onAction(near.id);
  }
  act.addEventListener('click',e=>{e.stopPropagation();interact();if(e.detail)act.blur();});
  addEventListener('keydown',e=>{
    if(!port||blocked||e.altKey||e.metaKey||e.ctrlKey||e.target.closest?.('input,textarea,select,[contenteditable]'))return;
    const key=e.key.toLowerCase();if(!keys.has(key))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(key==='f'){if(!e.repeat)interact();return;}
    pressed.add(key);
  },true);
  addEventListener('keyup',e=>pressed.delete(e.key.toLowerCase()),true);
  area.addEventListener('pointerdown',e=>{
    if(!port||blocked||drag||e.pointerType==='mouse'&&!([0,2].includes(e.button)))return;
    try{area.setPointerCapture(e.pointerId);}catch{}
    e.preventDefault();drag={id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  area.addEventListener('contextmenu',e=>e.preventDefault());
  area.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    if(cityc){const d=rightYawLook(e.clientX-drag.x,e.clientY-drag.y,e.pointerType==='mouse'?'mouse':'touch');pos.yaw+=d.yaw;pitch=Math.max(-1,Math.min(1,pitch+d.pitch));}   // City rate + direction
    else{pos.yaw+=(e.clientX-drag.x)*.009;pitch=Math.max(-1,Math.min(1,pitch-(e.clientY-drag.y)*.006));}
    drag.x=e.clientX;drag.y=e.clientY;
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])area.addEventListener(event,e=>{if(drag?.id===e.pointerId)drag=null;});
  function panel(show) {
    blocked=!!show;clear();
    if(port){hud.hidden=blocked;pad.setVisible(!blocked);}
  }
  function enter(id) {
    if(port || !Object.hasOwn(PORTS,id))return false;
    const p=PORTS[id];
    if(!cache.has(id))cache.set(id,createDeck(p,load));
    deck=cache.get(id);scene.add(deck.root);
    view={mask:camera.layers.mask,near:camera.near,far:camera.far,fov:camera.fov};
    camera.layers.set(STATION_LAYER);camera.near=.045;camera.far=100;camera.fov=68;camera.updateProjectionMatrix();
    port=p;portId=id;pos={...p.start};pitch=0;blocked=false;near=null;cellKey='';noticeTime=0;dots.clear();
    hud.style.setProperty('--port-accent',p.accent);name.textContent=p.title;zone.textContent=p.mark;
    mini.replaceChildren();
    p.cells.forEach(c=>{
      const box=el('i','',c.glyph==='+'?'':c.glyph);box.style.gridArea=`${c.z+1}/${c.x+1}`;
      dots.set(c.x+':'+c.z,box);mini.append(box);
    });
    log.hidden=true;hud.hidden=false;document.body.classList.add('bc-orbital-port');pad.setVisible(true);clear();frame(0);return true;
  }
  function leave() {
    if(!port)return;
    scene.remove(deck.root);document.body.classList.remove('bc-orbital-port');port=null;portId=null;deck=null;hud.hidden=true;pad.setVisible(false);clear();
    camera.layers.mask=view.mask;camera.near=view.near;camera.far=view.far;camera.fov=view.fov;camera.updateProjectionMatrix();
    view=null;blocked=false;near=null;
  }
  function frame(dt) {
    if(!port)return;
    if(!blocked){
      pos.yaw+=(Number(pressed.has('e'))-Number(pressed.has('q')))*dt*1.8;
      pos=walkStation(port,pos,walkingIntent(pressed,pad.vector,pressed.has('shift')||!!pad.run),dt);
      const prior=near?.id;near=nearbyService(port,pos.x,pos.z);
      if(prior!==near?.id || !!near===act.hidden) {
        act.hidden=!near;
        act.textContent=near ? SERVICES[near.id][1]+(coarse?'':' · F') : '';
      }
      const k=Math.round(pos.x/TILE)+':'+Math.round(pos.z/TILE);
      if(k!==cellKey){dots.get(cellKey)?.classList.remove('you');dots.get(k)?.classList.add('you');cellKey=k;}
      if(noticeTime>0&&(noticeTime-=dt)<=0)log.hidden=true;
    }
    const y=1.63;
    camera.position.set(pos.x,y,pos.z);
    camera.lookAt(pos.x+Math.sin(pos.yaw)*Math.cos(pitch),y+Math.sin(pitch),pos.z-Math.cos(pos.yaw)*Math.cos(pitch));
    camera.updateMatrixWorld();
  }
  return {enter,leave,frame,panel,focusInteract(){if(!act.hidden)act.focus({preventScroll:true});},get active(){return !!port;},
    stats:()=>port?{id:portId,x:pos.x,z:pos.z,yaw:pos.yaw,pitch,controls:cityc?'city':'classic',near:near?.id||null,modelsLoaded:deck.furnitureLoaded,modal:blocked}:null,
    stick:(x,y)=>{if(pad.city){pad.set(x,y);return true;}return false;},run:on=>{if(pad.city){pad.setRun(on);return true;}return false;}};
}
