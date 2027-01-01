import test from 'node:test';
import assert from 'node:assert/strict';
import { FORECOURT as F, terminalTrip, yieldsAtCrossing } from './airport-forecourt.mjs';

test('every pickup approaches along pavement, circulates east to west and exits in the other lane',()=>{
  for(const stop of F.pickup){
    const {path,stopAt}=terminalTrip(stop);
    assert.deepEqual(path[0],[3,F.entranceZ]);
    assert.deepEqual(path.at(-1),[-3,F.entranceZ]);
    assert.deepEqual(path[stopAt],[stop,F.curbZ-3]);
    assert(path[stopAt-1][0]>stop && path[stopAt+1][0]<stop);
    path.slice(1).forEach(([x,z],i)=>assert(x===path[i][0]||z===path[i][1],'no across-lane diagonals'));
  }
});
test('bollards leave both crossing aisles and the central approach clear',()=>{
  for(const x of [0,...F.crossings]) assert(F.bollards.every(b=>Math.abs(x-b)>4));
});
test('cars yield before the crossing to a nearby walker, not to flying, distant, or passed players',()=>{
  const z=F.curbZ-3, car={x:47,z};
  assert(yieldsAtCrossing(car,-1,{x:42,y:.3,z},z));
  assert(!yieldsAtCrossing(car,-1,{x:42,y:8,z},z));
  assert(!yieldsAtCrossing(car,-1,{x:42,y:.3,z:z+15},z));
  assert(!yieldsAtCrossing({...car,x:40},-1,{x:42,y:.3,z},z));
  assert(!yieldsAtCrossing(car,-1,null,z));
});

test('paint-only car park marks fit exactly within the preexisting lot and real-scale aisles',async()=>{
  const {AIRPORT_PARKING_LOT:L,airportLotPaint,airportLotPaintEnabled}=await import('./airport-forecourt.mjs');
  assert.deepEqual(L,{x:-170,z:-480,w:120,d:60});
  assert.equal(airportLotPaintEnabled(new URLSearchParams()),true);
  assert.equal(airportLotPaintEnabled(new URLSearchParams('airportlot=0')),false);
  const a=airportLotPaint();assert.deepEqual(a,airportLotPaint());
  assert.equal(a.rows.length,6);assert.equal(a.aisles.length,3);assert.equal(a.stalls,216);
  for(const [z0,z1] of a.rows)assert.ok(Math.abs((z1-z0)-5.4)<1e-8);
  for(const [z0,z1] of a.aisles)assert.ok(Math.abs((z1-z0)-7.2)<1e-8);
  assert.ok(a.quads.length<300);
  for(const p of a.quads){
    assert.equal(p.points.length,4);assert.equal(p.color.length,3);
    assert.ok(p.color.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
    for(const [x,z] of p.points)assert.ok(Math.abs(x-L.x)<L.w/2&&Math.abs(z-L.z)<L.d/2);
  }
  assert.ok(a.walk[0]>L.x&&a.walk[1]<L.x+L.w/2);
});

test('lot paint uses subdued scene-linear reflectance, not light-emitting lane strips',async()=>{
  const {airportLotPaint}=await import('./airport-forecourt.mjs');
  const colors=[...new Set(airportLotPaint().quads.map(q=>q.color.join(',')))].sort();
  assert.deepEqual(colors,['0.29,0.29,0.27','0.31,0.22,0.06','0.34,0.34,0.3']);
  for(const q of airportLotPaint().quads)assert.ok(q.color.every(c=>c<=.34));
});

test('airport lot art is default on only in the original city and rollback is exact',async()=>{
  const {airportLotSurfaceEnabled,airportLotSurfaceMaterial}=await import('./airport-forecourt.mjs');
  const THREE=await import('../vendor/three/build/three.module.min.js');
  assert.equal(airportLotSurfaceEnabled(new URLSearchParams(),'xrpl'),true);
  assert.equal(airportLotSurfaceEnabled(new URLSearchParams('airportlotsurface=0'),'xrpl'),false);
  assert.equal(airportLotSurfaceEnabled(new URLSearchParams('airportlotsurface=1'),'sol'),false);
  const rollback=airportLotSurfaceMaterial(THREE,false,{low:true});
  assert.equal(rollback.color.getHex(),0x3a3b40);assert.equal(rollback.map,null);
  assert.equal(rollback.roughness,.95);assert.equal(rollback.emissive.getHex(),0);
  rollback.dispose();
});
test('a tiny repeatable original grayscale texture has restrained fine asphalt variation',async()=>{
  const {AIRPORT_LOT_SURFACE_SIZE:n,AIRPORT_LOT_SURFACE_METRES:period,airportLotSurfacePixels,airportLotSurfaceMaterial}=await import('./airport-forecourt.mjs');
  const THREE=await import('../vendor/three/build/three.module.min.js');
  const a=airportLotSurfacePixels(),b=airportLotSurfacePixels();
  assert.deepEqual(a,b);assert.equal(a.byteLength,65536);assert.equal(n,128);assert.equal(period,4);
  let lo=255,hi=0,total=0,edges=0,inside=0;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const k=4*(y*n+x),v=a[k];
    assert.equal(a[k+1],v);assert.equal(a[k+2],v);assert.equal(a[k+3],255);
    lo=Math.min(lo,v);hi=Math.max(hi,v);total+=v;
    if(x===0)edges+=Math.abs(v-a[4*(y*n+n-1)]);
    if(y===0)edges+=Math.abs(v-a[4*((n-1)*n+x)]);
    if(x===64)inside+=Math.abs(v-a[k-4]);
    if(y===64)inside+=Math.abs(v-a[k-4*n]);
  }
  assert.ok(lo>=182&&hi<=255&&hi-lo>=45);assert.ok(total/(n*n)>218&&total/(n*n)<234);
  assert.ok(edges/(2*n)<inside/(2*n)*1.2+1,'seam no larger than regular texture grain');
  const low=airportLotSurfaceMaterial(THREE,true,{low:true}),high=airportLotSurfaceMaterial(THREE,true);
  assert.equal(low.color.getHex(),0x424349);assert.equal(low.roughness,.95);assert.equal(low.emissive.getHex(),0);
  assert.equal(low.map.image.width,n);assert.equal(low.map.image.height,n);
  assert.deepEqual(low.map.image.data,a);assert.equal(low.map.colorSpace,THREE.SRGBColorSpace);
  assert.deepEqual(low.map.repeat.toArray(),[30,15]);assert.equal(low.map.wrapS,THREE.RepeatWrapping);
  assert.equal(low.map.wrapT,THREE.RepeatWrapping);assert.equal(low.map.minFilter,THREE.LinearMipmapLinearFilter);
  assert.equal(low.map.generateMipmaps,true);assert.equal(low.map.anisotropy,1);
  assert.equal(high.map.anisotropy,4);
  low.map.dispose();high.map.dispose();low.dispose();high.dispose();
});


test('daylight-grade is local diffuse only; night disabled and weather attenuated',async()=>{
  const {airportLotDaylightMix,airportLotSurfaceMaterial}=await import('./airport-forecourt.mjs');
  const THREE=await import('../vendor/three/build/three.module.min.js');
  assert.equal(airportLotDaylightMix(.04,0),0);
  assert.equal(airportLotDaylightMix(.12,0),0);
  assert.equal(airportLotDaylightMix(1,0),.67);
  assert.ok(airportLotDaylightMix(.85,.4)<airportLotDaylightMix(.85,0));
  const U={day:{value:.85},storm:{value:0}};
  const m=airportLotSurfaceMaterial(THREE,true,{low:true,U});
  const shader={uniforms:{},fragmentShader:'#include <common>\n#include <opaque_fragment>'};
  m.onBeforeCompile(shader);
  assert.equal(shader.uniforms.bcLotDay,U.day);assert.equal(shader.uniforms.bcLotStorm,U.storm);
  assert.match(shader.fragmentShader,/outgoingLight=mix\(outgoingLight,diffuseColor.rgb\*\.52,lotMix\)/);
  assert.match(shader.fragmentShader,/smoothstep\(\.12,\.9,bcLotDay\)/);
  assert.equal(m.emissive.getHex(),0);assert.equal(m.roughness,.95);
  assert.equal(m.customProgramCacheKey(),'bc-airport-lot-daylight-v1');
  m.map.dispose();m.dispose();
});

test('straight access adopts canonical asphalt without changing city or airport surface geometry',async()=>{
  const {airportAccessSurfaceEnabled,airportAccessFragment,applyAirportAccessSurface}=await import('./airport-forecourt.mjs');
  const T=await import('../vendor/three/build/three.module.min.js');
  const f='e=a-2.5,lit=; float cl=step(abs(a-.13),.055); abs(a-2.24),.06 ;a-1.25;a-1.25';
  assert.equal(airportAccessSurfaceEnabled(new URLSearchParams(),'xrpl'),true);
  assert.equal(airportAccessSurfaceEnabled(new URLSearchParams('airportaccesssurface=0'),'xrpl'),false);
  assert.equal(airportAccessSurfaceEnabled(new URLSearchParams(),'solana'),false);
  assert.equal(airportAccessFragment(f),'e=a-6.0,lit=; float cl=step(abs(a-.13),.055); abs(a-5.74),.06 ;a-3.0;a-3.0');
  assert.equal(airportAccessFragment(f.replace('a-2.24','a-2.23')),null);
  assert.equal(airportAccessFragment(f+f),null);
  const canonical=new T.ShaderMaterial({side:T.DoubleSide,polygonOffset:true,vertexShader:'attribute vec4 aj;',fragmentShader:f,uniforms:{day:{value:.8},wet:{value:0},storm:{value:0}}});
  const g=new T.PlaneGeometry(12,180);for(let i=0;i<4;i++)g.attributes.uv.setY(i,g.attributes.uv.getY(i)*180/8);
  const m=new T.Mesh(g,new T.MeshStandardMaterial({transparent:true,depthWrite:false}));
  const pos=Array.from(g.attributes.position.array),uvBefore=Array.from(g.attributes.uv.array),old=m.material;
  assert.equal(applyAirportAccessSurface(T,m,canonical,{length:179}),false);
  assert.equal(m.material,old);assert.deepEqual(Array.from(g.attributes.uv.array),uvBefore);
  assert.equal(applyAirportAccessSurface(T,m,canonical),true);
  assert.notEqual(m.material,canonical);assert.equal(canonical.fragmentShader,f);
  assert.equal(canonical.side,T.DoubleSide);assert.equal(canonical.transparent,false);assert.equal(canonical.depthWrite,true);assert.equal(canonical.polygonOffset,true);
  assert.equal(m.material.side,T.FrontSide);assert.equal(m.material.transparent,true);assert.equal(m.material.depthWrite,false);assert.equal(m.material.polygonOffset,false);
  for(const k of ['day','wet','storm'])assert.equal(m.material.uniforms[k],canonical.uniforms[k]);
  canonical.uniforms.wet.value=1;assert.equal(m.material.uniforms.wet.value,1);
  assert.deepEqual(Array.from(g.attributes.position.array),pos);
  assert.deepEqual(Array.from(g.attributes.uv.array),[-6,180,6,180,-6,0,6,0]);
  assert.deepEqual(Array.from(g.attributes.aj.array),Array(16).fill(0));assert.equal(g.index.count,6);
  canonical.dispose();m.material.dispose();g.dispose();
});
