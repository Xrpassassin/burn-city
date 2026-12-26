import {register} from 'node:module';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
register('./golf-three-loader.mjs',import.meta.url);
const THREE=await import('three'),{Hero}=await import('../client/undercroft/hero.js'),{golfPose,actualPalm}=await import('../client/golf/rig-pose.mjs');
const {COURSE,COPPER_RIDGE,CYPRESS_HOLLOW,modelFor,heightAt}=await import('../client/golf/course.mjs');
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
async function realSkeleton(sex){
 const data=await readFile(new URL('../client/undercroft/assets/models/folk/folk_'+sex+'.glb',import.meta.url));
 const json=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)).toString());
 const children=json.nodes.map(()=>new THREE.Bone()), parent=new Map();
 for(let i=0;i<children.length;i++){const n=json.nodes[i],o=children[i];o.name=n.name||'';if(n.translation)o.position.fromArray(n.translation);if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.scale)o.scale.fromArray(n.scale);
  for(const c of n.children||[]){o.add(children[c]);parent.set(c,i)}
 }
 // The first GLB Head belongs to the same base-character skeleton cloned by Hero.
 const head=json.nodes.findIndex(n=>n.name==='Head');let id=head;
 while(parent.has(id))id=parent.get(id);
 const group=children[id],hero=Object.create(Hero.prototype);
 hero.root=new THREE.Group();hero.model=new THREE.Group();hero.root.add(hero.model);hero.model.add(group);
 hero.bones={};group.traverse(b=>{if(b.name)hero.bones[b.name]=b});
 for(const n of ['upperarm_l','lowerarm_l','hand_l','upperarm_r','lowerarm_r','hand_r','spine_02','Head','foot_l','foot_r'])assert.ok(hero.bones[n],n);
 const holder=new THREE.Group();holder.add(hero.root);holder.updateMatrixWorld(true);
 const rest=new Map(Object.values(hero.bones).map(b=>[b,b.quaternion.clone()]));return {holder,hero,rest};
}
let maxGrip=0, maxFootDrift=0,minHead=99,minKnee=180,maxKnee=0,samples=0;
for(const sex of ['m','f']){
 const {holder,hero,rest}=await realSkeleton(sex);let sexGrip=0;
 const cases=[...([COURSE.tee,{x:1,z:82},{x:4,z:129}].map(origin=>({origin,terrain:heightAt}))),...([COPPER_RIDGE.tee,{x:-13.29848,z:169.06611},{x:23.76593,z:231.28146}].map(origin=>({origin,terrain:modelFor(COPPER_RIDGE).heightAt}))),...([CYPRESS_HOLLOW.tee,{x:-8.856900758244159,z:157.31793895722276}].map(origin=>({origin,terrain:modelFor(CYPRESS_HOLLOW).heightAt})))];
 for(const {origin,terrain} of cases)for(const angle of [0,35,180,-120])for(const kind of ['5i','putter']){
   golfPose(holder,hero,rest,origin,angle,0,kind,terrain);
   const f0=['foot_l','foot_r'].map(n=>hero.bones[n].getWorldPosition(V()));
   for(let frame=0;frame<=110;frame++){
    const t=frame/100,{head,axis,top,bottom}=golfPose(holder,hero,rest,origin,angle,t,kind,terrain);
    assert.ok([...head.toArray(),...axis.toArray()].every(Number.isFinite));assert.ok(Math.abs(axis.length()-1)<1e-6);
    const h=hero.bones.Head.getWorldPosition(V());minHead=Math.min(minHead,h.y-terrain(h.x,h.z));
    const foot=['foot_l','foot_r'].map(n=>hero.bones[n].getWorldPosition(V()));maxFootDrift=Math.max(maxFootDrift,...foot.map((p,i)=>p.distanceTo(f0[i])));
    samples++;
    for(const side of ['l','r']){
      const u=hero.bones['thigh_'+side].getWorldPosition(V()),k=hero.bones['calf_'+side].getWorldPosition(V()),f=hero.bones['foot_'+side].getWorldPosition(V());
      const flex=180-u.sub(k).angleTo(f.sub(k))*180/Math.PI;minKnee=Math.min(minKnee,flex);maxKnee=Math.max(maxKnee,flex);
    }
    const err=Math.max(actualPalm(hero,'l').distanceTo(top),actualPalm(hero,'r').distanceTo(bottom));maxGrip=Math.max(maxGrip,err);sexGrip=Math.max(sexGrip,err);
    if(frame===55)assert.ok(Math.hypot(head.x-origin.x,head.z-origin.z)<.051,'club face behind real ball at impact');
   }
 }
 console.log(sex,'max hand-to-grip gap',sexGrip);
}
console.log({samples,maxGrip,maxFootDrift,minHead,minKnee,maxKnee});
assert.ok(maxGrip<.05,'both actual hands stay within 5cm of rigid club grip');
assert.ok(maxFootDrift<1e-5,'feet remain planted across swing');
assert.ok(minHead>1.2&&minHead<1.8,'golfer head remains plausible above terrain');

assert.ok(minKnee>10&&maxKnee<70,'knees bend without exaggerated squat or lock');
