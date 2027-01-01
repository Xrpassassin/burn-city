import * as THREE from 'three';
import { actionMotion, poseHeldProp, stepRecharge } from '../conquest/weapon-motion.mjs';
import { FX } from '../conquest/weapon-fx.mjs';
import { CITY_PULSE } from './city-pulse-spec.mjs';

export function cityPulseVisual({asset='plasma-pistol',effect='pistol',spec=CITY_PULSE}={}){
  let model, loading, wanted=false, raised=0, shot=-Infinity, reload=-Infinity,last=0;
  const motion={}, charge={}, scratch=new THREE.Vector3();
  const fx=FX[effect];
  const remote=new Map();
  const remoteState=now=>({prop:null,raised:now,shot:-Infinity,reload:-Infinity,motion:{},charge:{},last:now});
  function clearRemote(id){const r=remote.get(id);if(r?.prop)r.prop.parent?.remove(r.prop);remote.delete(id);}
  function load(world){
    loading=import('three/addons/loaders/GLTFLoader.js').then(async ({GLTFLoader})=>{
      const suffix=world.MOBILE||world.TIER==='low'?'-lo':'';
      const g=await new GLTFLoader().loadAsync(new URL('../assets/guns/'+asset+suffix+'.glb',import.meta.url).href);
      model=g.scene; model.name=asset==='plasma-pistol'?'infamous-pulse-view':'infamous-lancer-view';model.visible=false;
      world.S.add(model);
    }).catch(()=>{ /* The HUD remains usable if cosmetic assets fail. */ });
  }
  return {
    get localModel(){return model??null;},
    remoteCue(id,kind,now){
      // Server-confirmed presentation cue only; observers never own inventory.
      if(kind!=='lancer-fired'&&kind!=='lancer-reloading')return;
      let r=remote.get(id);
      if(!r&&remote.size<8){r=remoteState(now);remote.set(id,r);}
      if(!r)return;
      if(kind==='lancer-fired')r.shot=now;
      else r.reload=now;
    },
    remoteFrame(world,rows,peers,self,now){
      const selected=new Set();
      if(world)for(const [id,row] of rows){
        if(id===self||row[7]!==spec.id||selected.size>=8)continue;
        const p=peers.get(id);
        if(!p?.g||!p.g.visible||p.md!=='w'||p.cv||p.j||world.P.pos.distanceToSquared(p.g.position)>45*45)continue;
        selected.add(id);
        if(!loading)load(world);
        const body=p.nc?.visible?p.nc:p.wk?.visible?p.wk:null;
        if(!model||!body){const previous=remote.get(id);if(previous?.prop)previous.prop.visible=false;continue;}
        let r=remote.get(id);
        if(!r){r=remoteState(now);remote.set(id,r);}
        if(r.prop?.parent!==p.g){
          r.prop?.parent?.remove(r.prop);
          const prop=model.clone(true);prop.name='infamous-lancer-peer';p.g.add(prop);
          r.prop=prop;r.raised=now;r.last=now;
        }
        const dt=Math.min(.1,Math.max(0,(now-r.last)/1000));r.last=now;
        stepRecharge(r.charge,Math.max(0,(r.reload+spec.reloadMs-now)/1000),spec.reloadMs/1000,true,dt);
        const pose=actionMotion({swapAge:(now-r.raised)/1000,move:0,phase:0,ads:0,shotAge:(now-r.shot)/1000,recovery:fx.rec,recharge:r.charge},r.motion);
        // The ordinary walker faces its local -Z; the NFT model is
        // rotated by pi in city.js. The marker root is translation-only.
        r.prop.rotation.set(0,body.rotation.y+(body===p.nc?Math.PI:0),0);
        scratch.set(.29,1.21-pose.load*.14-pose.raise*.18,-.35+fx.kick*pose.kick*.52);
        r.prop.position.copy(scratch.applyQuaternion(r.prop.quaternion));
        r.prop.rotateX(fx.lift*pose.kick*.66+pose.load*.45+pose.raise*.5);
        r.prop.rotateZ(pose.load*.24+pose.settle*.1);r.prop.visible=true;
      }
      for(const id of remote.keys())if(!selected.has(id))clearRemote(id);
    },
    clearRemotes(){for(const id of remote.keys())clearRemote(id);},
    fire(now){shot=now;},
    recharge(now){reload=now;},
    frame(world,on,now){
      if(on&&!wanted){raised=now;shot=-Infinity;}
      wanted=on;
      if(!on){if(model)model.visible=false;last=now;return;}
      if(!loading)load(world);
      if(!model)return;
      const dt=Math.min(.1,Math.max(0,(now-last)/1000));last=now;
      stepRecharge(charge,Math.max(0,(reload+spec.reloadMs-now)/1000),spec.reloadMs/1000,true,dt);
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
