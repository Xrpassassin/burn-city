// Execute the actual citylife builder with real Three geometries, but a minimal
// canvas/DOM and deterministic road fixture. This guards integration errors
// before expensive GPU tests; browser tests independently verify real pixels.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';

const threeRoot=new URL('../client/vendor/three/',import.meta.url);
const hook=registerHooks({
  resolve(specifier,context,next){
    if(specifier==='three')specifier=new URL('build/three.module.min.js',threeRoot).href;
    else if(specifier.startsWith('three/addons/'))specifier=new URL('examples/jsm/'+specifier.slice('three/addons/'.length),threeRoot).href;
    return next(specifier,context);
  },
});
const THREE=await import('three');
const addEventListener=()=>{};
const texts=[];
function canvas(){
  const result={width:0,height:0,ownerDocument:document};
  const context=new Proxy({
    canvas:result,
    getImageData:(x,y,w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),
    putImageData:(pixels,x,y)=>{assert.deepEqual([pixels.width,pixels.height,x,y],[488,35,524,1511]);},
    measureText:text=>({width:text.length*18}),
    createLinearGradient:()=>({addColorStop(){}}),
    fillText:(text,...args)=>texts.push({text,args}),
  },{get:(target,key)=>key in target?target[key]:()=>{}});
  return Object.assign(result,{getContext:()=>context});
}
function fixture(){
  const streets=[[-180,0,180,0],[-180,80,180,80],[-180,-80,180,-80],[0,-180,0,180],[80,-180,80,180],[-80,-180,-80,180]].map(([x,z,x1,z1])=>({type:'line',a:{x,z},b:{x:x1,z:z1}}));
  return {S:new THREE.Scene(),TIER:'low',streets,colliders:[{x:900,z:900,r:1}],groundAt:()=>0,P:{pos:new THREE.Vector3(1000,0,1000),onGround:true},getMode:()=> 'explore',N:{}};
}
test('actual citylife builder completes with both default and civic sign paths',async()=>{
  const timer=globalThis.setTimeout,oldWarn=console.warn;
  globalThis.window={__ready:true,__cityScene:'xrpl',__cityRoom:'xrpl',addEventListener};
  globalThis.document={hidden:false,createElement:tag=>{assert.equal(tag,'canvas');return canvas();},querySelector:()=>null,addEventListener};
  globalThis.location={search:'?civicsim=1'};
  globalThis.requestAnimationFrame=()=>0;
  // The deferred ad texture download is native GPU/HTTP coverage elsewhere;
  // leave it queued rather than making media requests in this CPU test.
  globalThis.setTimeout=()=>0;
  const warnings=[];
  console.warn=(...args)=>warnings.push(args.map(String).join(' '));
  try{
    const {civicPrecinctChannel:channel}=await import('../client/js/civic-precinct-channel.mjs');
    const socket={};
    channel.start('xrpl',socket);
    assert.equal(channel.accept(socket,{t:'w',room:'xrpl',civic:{version:1,lastSeq:0,revision:0,updatedAt:0,districts:[{id:'civic-plaza',strain:0,condition:'calm'}]}}),true);
    for(const enabled of [false,true]){
      texts.length=0;window.__interactors=[];
      window.__city=fixture();location.search=enabled?'?civicsim=1':'';
      await import('../client/js/citylife.js?civic-build='+enabled);
      const L=window.__cityLife;
      assert.deepEqual(warnings,[],'builder completes without caught citylife errors');
      assert.equal(L.ready,true);assert.ok(L.counts?.drawCalls>0);
      assert.equal(typeof L.update,'function');
      assert.deepEqual(L.shops.map(s=>s.id),['mart','smoke','disp','coffee','arcade']);
      assert.ok(window.__city.S.getObjectByName('shop-furniture:coffee'),'fitout group registered by completed citylife build');
      assert.ok(L.police,'existing station was physically constructed');
      assert.ok(window.__city.S.getObjectByName('citylife').children.some(m=>m.isMesh&&m.material===L.signMat),'original merged sign atlas is bound to scene');
      assert.equal(texts.some(x=>x.text==='PLAZA · CALM'),enabled,'only preview paints accepted calm bulletin');
      assert.equal(window.__interactors.length,enabled?1:0,'only the placed XRPL preview registers the existing USE hook');
      if(enabled){
        const {civicBulletinPoint}=await import('../client/js/civic-precinct-chronicle.mjs');
        const near={...civicBulletinPoint(L.police),y:0};
        assert.equal(window.__interactors[0](near)?.label,'Read City Pulse · Precinct 1');
        assert.equal(window.__interactors[0]({...near,y:10}),null);
        window.__cityWanted={active:true};assert.equal(window.__interactors[0](near),null);delete window.__cityWanted;
        window.__cityScene='solana';assert.equal(window.__interactors[0](near),null);window.__cityScene='xrpl';
      }
    }
    for(const tier of ['low','medium']){
      const build=async off=>{
        const city=window.__city=fixture();
        city.TIER=tier;
        location.search=off?'?stationbays=0':'';
        await import('../client/js/citylife.js?station-test='+tier+off);
        const {police,fire,ems,taken,counts,ready}=window.__cityLife;
        assert(ready&&police&&fire&&ems);
        const group=city.S.getObjectByName('citylife');
        const overlays=group.children.filter(m=>m.name==='station-bay-paint');
        const meshes=group.children.filter(m=>m.isMesh&&!overlays.includes(m));
        return {layout:{police,fire,ems,taken,counts,colliders:city.colliders,streets:city.streets},
          overlays,meshes,vertices:meshes.map(m=>m.geometry.attributes.position.count)};
      };
      const old=await build(true),updated=await build(false);
      const counts={...old.layout.counts,drawCalls:old.layout.counts.drawCalls+1};
      assert.deepEqual(updated.layout,{...old.layout,counts},'same station doors, dispatch poses, roads, claims and colliders');
      assert.equal(old.overlays.length,0);
      assert.equal(updated.overlays.length,1);
      const [overlay]=updated.overlays,m=overlay.material;
      assert(m.vertexColors&&m.depthTest&&m.depthWrite&&!m.transparent&&m.polygonOffset);
      assert.deepEqual([m.polygonOffsetFactor,m.polygonOffsetUnits],[-2,-4]);
      assert.equal(overlay.geometry.groups.length,0);
      assert.equal(overlay.geometry.attributes.position.count,4*4*6);
      assert.equal(updated.vertices.length,old.vertices.length);
      const delta=updated.vertices.map((n,i)=>n-old.vertices[i]).filter(Boolean);
      assert.deepEqual(delta,[4*14*36],'only the merged buildings gain 14 boxes per bay');
      const changed=updated.vertices.findIndex((n,i)=>n!==old.vertices[i]);
      assert(!updated.meshes[changed].material.polygonOffset);
      assert(m!==updated.meshes[changed].material);
      for(const kind of ['fire','ems']){
        const station=updated.layout[kind], paint=new THREE.Color(kind==='fire'?0xe7b552:0xeee9d8);
        for(const bay of station.bays){
          const p=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),tint=new THREE.Color();
          let painted=0,panes=0;
          let far=0,near=0;
          for(const mesh of [updated.meshes[changed],overlay]){
            const {position,color,normal}=mesh.geometry.attributes;
            for(let i=0;i<position.count;i++){
              p.fromBufferAttribute(position,i);
              p.x-=bay.x;p.z-=bay.z;p.applyAxisAngle(up,-bay.yaw);
              if(Math.abs(p.x)>3.3||Math.abs(p.z)>4.51)continue;
              const hex=tint.fromBufferAttribute(color,i).getHex();
              if(hex===paint.getHex()){
                assert(Math.abs(p.x)>1.9&&p.y>.05&&p.y<.08&&Math.abs(p.z)<4);
                assert(mesh===overlay&&Math.abs(p.y-.07)<1e-6&&normal.getY(i)>.999);
                if(Math.abs(p.z-3.75)<.001)far++;
                if(Math.abs(p.z+3.75)<.001)near++;
                painted++;
              }else if(hex===0x192a33){
                assert(p.z< -4.4&&p.y>1.8&&p.y<2.8);
                panes++;
              }
            }
          }
          assert.deepEqual([far,near],[6,12],'two full 7.5m edge lines');
          assert.deepEqual([painted,panes],[4*6,4*36]);
        }
      }
      console.log(tier,updated.layout.counts.drawCalls,delta);
    }
    assert.deepEqual(warnings,[]);
  }finally{
    console.warn=oldWarn;globalThis.setTimeout=timer;hook.deregister();
    delete globalThis.window;delete globalThis.document;delete globalThis.location;delete globalThis.requestAnimationFrame;
  }
});
