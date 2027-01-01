// Isolated real renderer proof: not production, not city admission, and not
// an in-game movement or authority test. Same public manifest, renderer and
// road materials; fixed synthetic weather uniform values and camera.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
const base=new URL(process.argv[2]).origin,shots=process.env.ESTATES_ROAD_SHOTS;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{for(const [label,w,h,mobile,q] of [['desktop',960,640,false,'medium'],['phone',390,844,true,'low']]){
 const page=await browser.newPage({viewport:{width:w,height:h},hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
 await page.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base||req.method()!=='GET')return r.abort();if(u.pathname!=='/estates-road-fixture.html')return r.continue();return r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js","three/addons/":"/vendor/three/examples/jsm/"}}</script><body style="margin:0">'});});
 await page.goto(base+'/estates-road-fixture.html?q='+q);
 const proof=await page.evaluate(async({mobile,q})=>{
  const T=await import('three'),{buildEstatesIslandScene}=await import('/js/estates-island-scene.mjs'),{createEstatesIslandRenderer}=await import('/js/estates-island-renderer.mjs'),{installEstatesRoadArt,ESTATES_SHARED_BRIDGE_ART}=await import('/js/estates-road-art.mjs');
  const catalog=await fetch('/data/estate-catalog.json').then(r=>r.json()),manifest=buildEstatesIslandScene({catalog,seed:20261024});
  const scene=new T.Scene();scene.background=new T.Color(0xadc6d0);const sun=new T.DirectionalLight(0xffebd8,2.1);sun.position.set(0,9,4);scene.add(sun,new T.HemisphereLight(0xfff9e8,0x799065,1.6));
  const R=new T.WebGLRenderer({preserveDrawingBuffer:true,antialias:false});R.setSize(innerWidth,innerHeight);R.toneMapping=T.ACESFilmicToneMapping;document.body.appendChild(R.domElement);
  const C=new T.PerspectiveCamera(mobile?65:51,innerWidth/innerHeight,.1,900);
  const U={day:{value:.85},wet:{value:0},t:{value:100},storm:{value:0},flash:{value:0},sunD:{value:new T.Vector3(.25,1,.1).normalize()}};
  const roadArt={U,low:q==='low',query:new URLSearchParams()};
  const view=createEstatesIslandRenderer({THREE:T,scene,manifest,roadArt});
  const ids=['road-main-north-south','road-main-east-west','road-east-loop','road-west-loop','primary-bridge'];
  // Use original exact live bridge cap dimensions from the source. This
  // fixture tests their shader only, not admission or navigation.
  const stone=new T.MeshStandardMaterial({color:0x343b42,roughness:.82});assertTrue(installEstatesRoadArt(stone,U,ESTATES_SHARED_BRIDGE_ART,roadArt));
  for(const [id,x,y,z,w,h,d] of [['estates-city-bridge-deck',-105,.12,188,210,.34,10],['estates-island-connector-deck',0,.16,173.5,10,.34,29],['estates-gate-sign',-205,7.3,188,.45,.8,7.2]]){
   const m=new T.Mesh(new T.BoxGeometry(w,h,d),stone);m.position.set(x,y,z);m.name=id;view.root.add(m);ids.push(id);
  }
  function assertTrue(v){if(!v)throw Error('art install failed');}
  const objects=ids.map(id=>view.root.getObjectByName(id));if(objects.some(o=>!o))throw Error('missing road');
  const mats=objects.map(m=>{const old=m.material.clone();old.onBeforeCompile=T.Material.prototype.onBeforeCompile;old.customProgramCacheKey=T.Material.prototype.customProgramCacheKey;return {m,live:m.material,old,coverage:new T.MeshBasicMaterial({color:0xff00ff,side:m.material.side})}});
  const rt=new T.WebGLRenderTarget(innerWidth,innerHeight,{depthBuffer:true}),W=rt.width,H=rt.height,images=[],stats=[];
  const select=k=>{for(const x of mats){x.m.material=k==='old'?x.old:k==='coverage'?x.coverage:x.live;x.m.visible=k!=='blank';}};
  const raw=k=>{select(k);R.setRenderTarget(rt);R.info.reset();R.render(scene,C);const b=new Uint8Array(W*H*4);R.readRenderTargetPixels(rt,0,0,W,H,b);return b;};
  const read=(k,label)=>{select(k);R.setRenderTarget(null);R.info.reset();R.render(scene,C);images.push([label,R.domElement.toDataURL('image/png').split(',')[1]]);return {draws:R.info.render.calls,tris:R.info.render.triangles,geometries:R.info.memory.geometries,textures:R.info.memory.textures};};
  const d=(a,b,i)=>Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
  try{
   for(const [day,wet,weather] of [[.85,0,'day'],[.04,0,'night'],[.85,1,'rain']]){
    U.day.value=day;U.wet.value=wet;U.storm.value=wet*.65;sun.intensity=day*2;scene.background.setRGB(.08+day*.65,.1+day*.65,.16+day*.65);
    for(const [name,x,z] of [['bridge',0,161],['junction',0,8]]){
     C.position.set(x+(mobile?9:15),mobile?15:12,z+(mobile?17:21));C.lookAt(x,0,z);C.updateMatrixWorld(true);scene.updateMatrixWorld(true);
     raw('old');raw('live');const old=read('old',name+'-'+weather+'-old'),now=read('live',name+'-'+weather+'-live');
     const blank=raw('blank'),cov=raw('coverage'),a=raw('old'),b=raw('live'),repeat=raw('live');let inside=0,changed=0,outside=0,repeatDelta=0;
     for(let i=0;i<a.length;i+=4){const hit=d(blank,cov,i)>1,delta=d(a,b,i);if(hit){inside++;changed+=delta>0;}else outside+=delta>0;repeatDelta+=d(b,repeat,i)>0;}
     stats.push({name,weather,old,now,inside,changed,outside,repeatDelta});
    }
   }
   return {images,stats,programs:R.info.programs.length,lotCount:manifest.lots.length};
  }finally{select('live');for(const x of mats){x.old.dispose();x.coverage.dispose();}rt.dispose();view.dispose();R.dispose();}
 },{mobile,q});
 for(const [name,s] of proof.images)if(shots)writeFileSync(shots+'/'+label+'-fixture-'+name+'.png',Buffer.from(s,'base64'));
 delete proof.images;console.log(label,JSON.stringify(proof));assert.deepEqual(errors,[]);
 for(const p of proof.stats){assert.ok(p.inside>300&&p.changed>200);assert.equal(p.outside,0);assert.equal(p.repeatDelta,0);assert.deepEqual(p.old,p.now);}
 await page.close();
}}finally{await browser.close();}
