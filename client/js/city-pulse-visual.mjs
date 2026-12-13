import * as THREE from 'three';
import { actionMotion, poseHeldProp, stepRecharge } from '../conquest/weapon-motion.mjs';
import { FX } from '../conquest/weapon-fx.mjs';
import { CITY_PULSE } from './city-pulse-spec.mjs';

export function cityPulseVisual(){
  let model, loading, wanted=false, raised=0, shot=-Infinity, reload=-Infinity,last=0;
  const motion={}, charge={}, scratch=new THREE.Vector3();
  const fx=FX.pistol;
  function load(world){
    loading=import('three/addons/loaders/GLTFLoader.js').then(async ({GLTFLoader})=>{
      const suffix=world.MOBILE||world.TIER==='low'?'-lo':'';
      const g=await new GLTFLoader().loadAsync(new URL('../assets/guns/plasma-pistol'+suffix+'.glb',import.meta.url).href);
      model=g.scene; model.name='infamous-pulse-view';model.visible=false;
      world.S.add(model);
    }).catch(()=>{ /* The HUD remains usable if cosmetic assets fail. */ });
  }
  return {
    fire(now){shot=now;},
    recharge(now){reload=now;},
    frame(world,on,now){
      if(on&&!wanted){raised=now;shot=-Infinity;}
      wanted=on;
      if(!on){if(model)model.visible=false;last=now;return;}
      if(!loading)load(world);
      if(!model)return;
      const dt=Math.min(.1,Math.max(0,(now-last)/1000));last=now;
      stepRecharge(charge,Math.max(0,(reload+CITY_PULSE.reloadMs-now)/1000),CITY_PULSE.reloadMs/1000,true,dt);
      const p=actionMotion({swapAge:(now-raised)/1000,move:0,phase:0,ads:0,
        shotAge:(now-shot)/1000,recovery:fx.rec,recharge:charge},motion);
      if(world.P.fp)poseHeldProp(model,world.C,null,scratch,p,fx,0,true);
      else {
        model.quaternion.copy(world.avatar.quaternion);
        scratch.set(.29,1.21-p.load*.14-p.raise*.18,-.35+fx.kick*p.kick*.52);
        model.position.copy(scratch.applyQuaternion(model.quaternion).add(world.P.pos));
        model.rotateX(fx.lift*p.kick*.66+p.load*.45+p.raise*.5);
        model.rotateZ(p.load*.24+p.settle*.1);
      }
      model.visible=true;
    }
  };
}
