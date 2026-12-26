// Replicas driven only by shard snapshots. Never run Enemy.update() here:
// that would independently hit players, roll spawns, and award defeat loot.
import {ROSTER,RARES} from './vale-mmo.mjs';
const VALID=new Set(['idle','patrol','chase','engaged','leash','wind','dead']);
const ID=/^[a-z0-9:_]{1,48}$/;
export function createIthrenFoes(G, spawn) {
 const enemies=new Map(), credits=new Map();
 const remove=e=>{e.dispose();const i=G.enemies.indexOf(e);if(i>=0)G.enemies.splice(i,1);if(G.worldBoss===e)G.worldBoss=null;};
 function clear(){
  for(const e of enemies.values())remove(e);
  enemies.clear();credits.clear();
 }
 function sync(rows) {
  if(!Array.isArray(rows)||!G.vale||G.deep?.inside)return;
  const present=new Set();
  for(const r of rows.slice(0,40)){
   if(!r||!ID.test(r.id)||!VALID.has(r.s)||!Number.isSafeInteger(r.gen)||r.gen<=0||
      ![r.x,r.z,r.yaw,r.hp,r.max].every(Number.isFinite)||r.hp<0||r.max<r.hp||r.max<=0||
      !Object.hasOwn(G.R.ENEMY,r.k))continue;
   present.add(r.id);
   let e=enemies.get(r.id);
   if(e&&e.netGen!==r.gen){remove(e);enemies.delete(r.id);e=null;}
   if(!e){
    if(r.s==='dead'||ROSTER[r.k]&&!G.mmActor)continue;
    e=spawn(r);e.netId=r.id;e.netGen=r.gen;e.netFx=r.fx;enemies.set(r.id,e);
   }
   const old=e.netState;
   e.netX=r.x;e.netZ=r.z;e.netYaw=r.yaw;e.netState=r.s;
   e.hp=r.hp;e.max=r.max;e.aggro=['wind','chase','engaged'].includes(r.s);
   if(r.fx!==e.netFx){e.a.hit(0xffffff);e.netFx=r.fx;}
   if(r.s==='dead'&&e.alive){e.alive=false;e.state='dead';e.a.play('Death_A',{once:true,force:true});if(e.aura)e.aura.visible=false;}
   else if(e.alive){
    e.state=r.s==='wind'?'attack':r.s;
    if(old!==r.s){
     const clip=r.s==='wind'&&typeof r.clip==='string'?r.clip:r.s==='patrol'?'Walking_A':
       r.s==='chase'||r.s==='leash'?'Running_A':'Idle';
     e.a.play(clip,{once:r.s==='wind',fade:.12,force:true});
     if(r.s==='wind')e.a.hit(0xff7a30,1.6);
    }
   }
   if(r.k==='thornmother'){if(e.aggro&&e.alive)G.worldBoss=e;else if(G.worldBoss===e)G.worldBoss=null;}
  }
  for(const [id,e] of enemies)if(!present.has(id)){remove(e);enemies.delete(id);}
 }
 function award(event) {
  const e=enemies.get(event.id);
  if(!e||G.deep?.inside||e.netGen!==event.gen||e.k!==event.k||(credits.get(event.id)||0)>=event.gen)return;
  credits.set(event.id,event.gen);G.onEnemyDeath(e);
 }
 function tick(e,dt) {
  const smooth=1-Math.exp(-dt*14), d=e.netYaw-e.yaw;
  e.t+=dt;
  e.x+=(e.netX-e.x)*smooth;e.z+=(e.netZ-e.z)*smooth;e.yaw+=Math.atan2(Math.sin(d),Math.cos(d))*smooth;
  e.y=G.vale.heightAt(e.x,e.z)+(e.k==='wraith'?.35+Math.sin(e.t*2+e.x)*.12:0);
  e.a.root.position.set(e.x,e.y,e.z);e.a.root.rotation.y=e.yaw;e.a.update(dt);
 }
 function finish(e,r) {
  if(r.rare&&Object.hasOwn(RARES,r.rare)){
   const q=RARES[r.rare];e.rare=r.rare;e.st={...e.st,n:q.title,xp:Math.round(e.st.xp*q.xp)};
   e.elite={named:true,title:q.n};e.a.root.scale.multiplyScalar(q.scale);
  }else if(ROSTER[r.k]?.boss||ROSTER[r.k]?.named)e.elite={named:true,title:e.st.n};
 }
 return {sync,clear,tick,award,finish};
}
