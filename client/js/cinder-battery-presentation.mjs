// Original fictional, non-functional airport defense prop. Model units are
// purely artistic, independent of any real-world system or mechanism.
// No collision, action authority, targeting, projectile or gameplay logic.
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export function buildCinderBatteryArt(T){
 const fixed=new T.Group(),moving=new T.Group(),fx=new T.Group();
 fixed.name='Cinder Guardian · sculpted base';moving.name='Cinder Guardian · fictional emitter';fx.name='Cinder Guardian · cosmetic streaks';
 const base=new Map(),head=new Map(),materials={
  shell:new T.MeshStandardMaterial({color:0x9aa8a7,roughness:.6,metalness:.42}),
  dark:new T.MeshStandardMaterial({color:0x28343b,roughness:.66,metalness:.48}),
  steel:new T.MeshStandardMaterial({color:0x596a72,roughness:.48,metalness:.68}),
  trim:new T.MeshStandardMaterial({color:0x926c37,roughness:.65,metalness:.4}),
  indicator:new T.MeshBasicMaterial({color:0x84e5ed,toneMapped:false}),
 };
 function add(batch,mat,geo,x,y,z,rx=0,ry=0,rz=0){
  geo.rotateX(rx);geo.rotateY(ry);geo.rotateZ(rz);geo.translate(x,y,z);
  const g=geo.index?geo.toNonIndexed():geo;if(g!==geo)geo.dispose();
  if(!batch.has(mat))batch.set(mat,[]);batch.get(mat).push(g);
 }
 const box=(b,m,w,h,d,x,y,z,rx=0,ry=0,rz=0)=>add(b,m,new T.BoxGeometry(w,h,d),x,y,z,rx,ry,rz);
 const ring=(b,m,t,r,h,x,y,z)=>add(b,m,new T.CylinderGeometry(t,r,h,12),x,y,z);
 // Exactly the existing circular pad footprint, enriched with contrasting
 // chamfered-looking stacked forms, recessed maintenance panels and trim.
 ring(base,'dark',4.55,5,.25,0,.125,0);
 ring(base,'steel',4.5,4.55,.44,0,.47,0);
 ring(base,'shell',4.2,4.5,.17,0,.775,0);
 ring(base,'dark',2.7,3,.36,0,1.02,0);
 for(const s of [-1,1]){
  box(base,'dark',1.8,.24,.95,s*2.7,.86,2.1);
  box(base,'shell',1.65,.13,.83,s*2.7,1.045,2.1);
  box(base,'trim',.16,.12,.7,s*3.5,1.13,2.1);
  box(base,'dark',.75,.48,1.2,s*2.4,.95,-2.1);
 }
 box(base,'indicator',2.1,.12,.05,0,.55,4.49);
 // Deliberately fictional sealed energy pod and abstract clustered glowing
 // apertures, no functional barrels or replica weapon components.
 ring(head,'dark',2.35,2.55,.5,0,.08,0);
 box(head,'shell',3.5,1.95,2.6,0,1.12,-.35);
 box(head,'dark',3.7,.43,2.7,0,.25,-.35);
 box(head,'steel',2.7,.5,2.15,0,2.24,-.35);
 add(head,'shell',new T.SphereGeometry(1.05,16,10,0,Math.PI*2,0,Math.PI*.6),0,2.52,-.35);
 box(head,'dark',2.95,.38,.13,0,1.57,1.0);
 box(head,'indicator',2.5,.11,.05,0,1.58,1.09);
 for(const s of [-1,1]){
  box(head,'dark',.14,1.08,1.7,s*1.83,1.09,-.42);
  for(let i=0;i<5;i++)box(head,'steel',.19,.095,1.39,s*1.90,.75+i*.17,-.42);
  box(head,'trim',.21,.15,.85,s*1.8,.43,0.4);
 }
 add(head,'steel',new T.CylinderGeometry(1.18,1.31,.78,12),0,1.04,1.23,Math.PI/2);
 add(head,'dark',new T.CylinderGeometry(1.02,1.02,.09,12),0,1.04,1.66,Math.PI/2);
 for(let i=0;i<5;i++){const a=i*Math.PI*2/5;add(head,'indicator',new T.CircleGeometry(.20,10),.54*Math.cos(a),1.04+.54*Math.sin(a),1.72);}
 box(head,'indicator',.21,.21,.055,0,1.04,1.73);
 function finish(batch,root){for(const [name,geos] of batch){const merged=mergeGeometries(geos,false);geos.forEach(g=>g.dispose());if(merged){const mesh=new T.Mesh(merged,materials[name]);mesh.name='cinder-art-'+name;root.add(mesh);}}}
 finish(base,fixed);finish(head,moving);
 // Decorative game streaks: fixed local composition from the pod, no
 // target, aim inputs, physical path, velocity, hit or simulation.
 const streakMat=new T.MeshBasicMaterial({color:0xffb55b,transparent:true,opacity:0,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending});
 const flashMat=new T.MeshBasicMaterial({color:0xffde9a,transparent:true,opacity:0,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending});
 const flash=new T.Mesh(new T.SphereGeometry(.85,10,8),flashMat);flash.position.set(0,1.35,2);fx.add(flash);
 for(const [x,y,z,len] of [[-.55,2.3,4.3,4.2],[.4,2.6,5.2,4.8],[.1,3,7.2,3.6]]){
  const m=new T.Mesh(new T.BoxGeometry(.11,.11,len),streakMat);m.position.set(x,y,z);m.rotation.x=-.24;fx.add(m);
 }
 fx.visible=false;moving.add(fx);
 function setBurst(f,reduced=false){
  const amount=Math.max(0,Math.min(1,f));fx.visible=amount>0;
  streakMat.opacity=amount*(reduced?.34:.78);flashMat.opacity=amount*(reduced?.3:.7);
  flash.scale.setScalar(.7+amount*.5);
 }
 return {fixed,moving,fx,setBurst};
}

// One short original synthetic game Foley cue. It is deliberately not a
// recording or reproduction of actual weapon firing timings. Use the
// city's already-unlocked AudioContext/master and existing mute control.
export function rotaryFoley(sampleRate){
 if(!Number.isFinite(sampleRate)||sampleRate<8000||sampleRate>192000)throw Error('invalid audio rate');
 const n=Math.floor(sampleRate*.48),out=new Float32Array(n);let s=0x1a2b3c4d,low=0;
 for(let i=0;i<n;i++){const t=i/sampleRate;s^=s<<13;s^=s>>>17;s^=s<<5;
  const noise=(s>>>0)/2147483648-1;low+=.13*(noise-low);
  const env=Math.min(1,t/.036)*Math.min(1,(.48-t)/.11);
  const buzz=Math.sin(2*Math.PI*(67*t+22*t*t))*.22;
  const grain=(.65+.35*Math.sin(2*Math.PI*(25*t+6*t*t))) * (.57*low+.15*noise+buzz);
  out[i]=Math.tanh(grain*1.6)*env*.72;
 }
 return out;
}
export function createCinderFoley({city=()=>globalThis.__city,visible=()=>!globalThis.document?.hidden,clock=()=>performance.now()}={}){
 let buffer=null,context=null,node=null,last=-Infinity;
 const allowed=()=>{try{const c=city(),a=c?.audio?.();return visible()&&c?.soundOn?.()===true&&a?.on===true&&a?.AC?.state==='running'&&a.master?a:null;}catch{return null;}};
 function stop(){if(!node)return;try{node.stop();}catch{}node=null;}
 function trigger(){
  const a=allowed(),now=clock();if(!a||!Number.isFinite(now)||now-last<950)return false;
  try {stop();const AC=a.AC;
   if(!buffer||context!==AC){context=AC;const samples=rotaryFoley(AC.sampleRate);buffer=AC.createBuffer(1,samples.length,AC.sampleRate);buffer.copyToChannel(samples,0);}
   const src=AC.createBufferSource(),gain=AC.createGain();src.buffer=buffer;gain.gain.value=.16;src.connect(gain);gain.connect(a.master);
   src.onended=()=>{src.disconnect();gain.disconnect();if(node===src)node=null;};
   node=src;last=now;src.start();return true;
  }catch{stop();return false;}
 }
 return {trigger,update:()=>{if(!allowed())stop();},stop};
}


// Sky event artwork only. The existing game event supplies visibility,
// transform and fade; these meshes do not calculate aim, hits or trajectories.
export function buildCinderSkyArt(T){
 const coreGeo=new T.CylinderGeometry(.19,.34,1,5),haloGeo=new T.CylinderGeometry(.38,.74,1.12,6);
 const coreMat=new T.MeshBasicMaterial({color:0xffe6ad,toneMapped:false,fog:false});
 const haloMat=new T.MeshBasicMaterial({color:0xffa13c,transparent:true,opacity:.32,toneMapped:false,fog:false,depthWrite:false,blending:T.AdditiveBlending});
 const traces=Array.from({length:3},()=>{
  const group=new T.Group(),core=new T.Mesh(coreGeo,coreMat),halo=new T.Mesh(haloGeo,haloMat);
  group.name='Cinder sky · decorative glow';group.add(core,halo);group.visible=false;return group;
 });
 // Fixed starburst composition for a pre-existing cleared scene. No physical
 // particle velocities or interaction; a single scale/fade animates the art.
 const pointsGeo=new T.BufferGeometry(),positions=[],colors=[];
 const amber=new T.Color(0xffa14b),cream=new T.Color(0xffe5bc);
 for(let i=0;i<18;i++){
  const angle=i*2.399963229728653,rad=.48+(i%5)*.13;
  positions.push(Math.cos(angle)*rad,(i%4-1.5)*.28,Math.sin(angle)*rad);
  const color=i%3===0?cream:amber;colors.push(color.r,color.g,color.b);
 }
 pointsGeo.setAttribute('position',new T.Float32BufferAttribute(positions,3));pointsGeo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 // A tiny original radial alpha sprite avoids blocky square sparks.
 const pixel=new Uint8Array(16*16*4);
 for(let y=0;y<16;y++)for(let x=0;x<16;x++){const r=Math.hypot((x-7.5)/7.5,(y-7.5)/7.5),i=(y*16+x)*4;pixel[i]=pixel[i+1]=pixel[i+2]=255;pixel[i+3]=Math.round(255*Math.pow(Math.max(0,1-r),1.5));}
 const sprite=new T.DataTexture(pixel,16,16,T.RGBAFormat);sprite.needsUpdate=true;sprite.minFilter=T.LinearFilter;sprite.magFilter=T.LinearFilter;
 const dotsMat=new T.PointsMaterial({size:4.5,map:sprite,vertexColors:true,transparent:true,opacity:0,depthWrite:false,toneMapped:false,fog:false,blending:T.AdditiveBlending});
 const sparks=new T.Points(pointsGeo,dotsMat);sparks.name='Cinder sky · decorative cleared sparks';sparks.visible=false;
 function setBreakup(active,progress,reduced=false){
  const f=Math.max(0,Math.min(1,Number.isFinite(progress)?progress:0));
  sparks.visible=active&&!reduced&&f<1;
  sparks.scale.setScalar(4+18*f);dotsMat.opacity=sparks.visible?.87*(1-f):0;
 }
 return {traces,sparks,setBreakup};
}
