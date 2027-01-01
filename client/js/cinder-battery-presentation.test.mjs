// Cosmetic geometry and sound budgets only, no real-world weapon testing.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {buildCinderBatteryArt,buildCinderSkyArt,rotaryFoley,createCinderFoley} from './cinder-battery-presentation.mjs';
test('original sealed game prop stays within existing pad and bounded material batches',()=>{
 const a=buildCinderBatteryArt(T);a.fixed.updateMatrixWorld(true);a.moving.updateMatrixWorld(true);
 const box=new T.Box3().setFromObject(a.fixed),size=box.getSize(new T.Vector3());
 assert.ok(Math.abs(size.x-10)<.0001&&Math.abs(size.z-10)<.0001);assert.ok(box.min.y>=-1e-6);
 assert.equal(a.fixed.children.length,5);assert.equal(a.moving.children.filter(n=>n.isMesh).length,5);
 assert.equal(a.fx.visible,false);assert.ok(a.fx.children.length<=4);
 for(const root of [a.fixed,a.moving])root.traverse(m=>{if(m.isMesh)assert.ok([...m.geometry.attributes.position.array].every(Number.isFinite));});
 a.setBurst(.8,false);assert.equal(a.fx.visible,true);const bright=a.fx.children[0].material.opacity;
 a.setBurst(.8,true);assert.ok(a.fx.children[0].material.opacity<bright);
 a.setBurst(0,false);assert.equal(a.fx.visible,false);
});
test('game foley is deterministic, bounded under half a second, no clipping or abrupt edges',()=>{
 const a=rotaryFoley(48000),b=rotaryFoley(48000);assert.deepEqual(a,b);assert.equal(a.length,23040);
 assert.equal(a[0],0);assert.ok(Math.abs(a.at(-1))<.001);
 const peak=Math.max(...a.map(Math.abs));assert.ok(peak>.18&&peak<.9);
 assert.throws(()=>rotaryFoley(-1),/invalid audio rate/);
});
test('existing unlocked master only, mute and hidden stop cue, bounded cooldown and reuse',()=>{
 let on=false,visible=true,time=1000,started=0,stopped=0,buffers=0,connections=0;
 const master={},fake={state:'running',sampleRate:48000,createBuffer(){buffers++;return {copyToChannel(){}}},createGain(){return {gain:{value:0},connect(dest){assert.equal(dest,master);connections++;},disconnect(){}}},createBufferSource(){return {connect(){},disconnect(){},start(){started++;},stop(){stopped++;this.onended?.();}}}};
 const c={soundOn:()=>on,audio:()=>({AC:fake,on,master})};
 const f=createCinderFoley({city:()=>c,visible:()=>visible,clock:()=>time});
 assert.equal(f.trigger(),false);on=true;assert.equal(f.trigger(),true);assert.equal(started,1);assert.equal(f.trigger(),false);
 on=false;f.update();assert.equal(stopped,1);time+=1200;on=true;assert.equal(f.trigger(),true);assert.equal(buffers,1);assert.equal(connections,2);
 visible=false;f.update();assert.equal(stopped,2);assert.equal(f.trigger(),false);
});

test('fixed decorative sky streaks and starburst are pooled, bounded, and reduced-motion safe',()=>{
 const a=buildCinderSkyArt(T);assert.equal(a.traces.length,3);
 assert.ok(a.traces.every(m=>m.children.length===2&&!m.visible));
 assert.ok(a.traces.every(m=>m.children[0].geometry===a.traces[0].children[0].geometry&&m.children[1].material===a.traces[0].children[1].material));
 assert.equal(a.sparks.geometry.attributes.position.count,18);assert.equal(a.sparks.visible,false);
 a.setBreakup(true,.25,false);assert.equal(a.sparks.visible,true);assert.ok(a.sparks.material.opacity>0&&a.sparks.material.opacity<=.87);
 a.setBreakup(true,.25,true);assert.equal(a.sparks.visible,false);
 a.setBreakup(false,.25,false);assert.equal(a.sparks.visible,false);
 a.setBreakup(true,1,false);assert.equal(a.sparks.visible,false);assert.equal(a.sparks.material.opacity,0);
});
