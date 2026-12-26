'use strict';
// One combat clock per Dawnmere shard. Saves, the tutorial, Hollow Ford's
// personal story camp, and Thornback Deep remain local.
const D = require('../client/undercroft/dawnmere-gen.mjs');
const MM = require('../client/undercroft/vale-mmo.mjs');
const V = require('../client/undercroft/vale-life.mjs');
const {enemyStats} = require('../client/undercroft/rpg-core.mjs');
const {ATK} = require('../client/undercroft/ithren-foe-attacks.mjs');
const NEAR = 122, FRESH = 3500, MAX_HITS = 12;
const ATTACKS = Object.freeze({light:[5.4, 22, 370],heavy:[6.5, 37, 630],shot:[58, 27, 630],fire:[58,35,760]});
const has = (o,k) => Object.hasOwn(o,k);
function definitions() {
 const rows=[];
 const put=(id,k,site,x,z,{ring=V.ringAt(x,z),respawn=240,rare,dawn=false,route=null,ox=0,oz=0}={})=>{
   const R=MM.ROSTER[k],Q=rare&&MM.RARES[rare],lvl=(Q?.lvl||R?.band||[1+V.RINGS[ring].lvl])[0];
   const st=enemyStats(k,lvl), scale=dawn?1:V.RINGS[ring].hp;
   rows.push({id,k,site,x,z,ring,respawn,rare,dawn,route,ox,oz,lvl,max:Math.round(st.hp*scale*(Q?.hp||1)),
     dmg:st.dmg*(Q?.dmg||1)*(dawn?1:V.RINGS[ring].dmg),speed:st.spd||2,reach:st.reach||(R?.model==='wolf'?2.4:1.9),
     aggro:R?.aggroR||14,leash:R?.leash||39,ar:st.ar||0});
 };
 for(let cx=0;cx<D.WORLD_CHUNKS;cx++)for(let cz=0;cz<D.WORLD_CHUNKS;cz++)
   D.enemiesForChunk(cx,cz).forEach((d,i)=>{if(d.home!=='camp')put('wild:'+cx+':'+cz+':'+i,d.k,null,d.x,d.z);});
 for(const [kind,sites] of [['camp',V.CAMPS],['grotto',V.GROTTOS],['patrol',V.PATROLS]])
   for(const s of sites){
     const route=s.path?s:null, [x,z]=route?s.path[0]:[s.x,s.z], ks=V.GROUPS[s.g||s.guard].kinds;
     ks.slice(0,s.size||ks.length).forEach((k,i)=>{
       const a=i/ks.length*Math.PI*2,r=route?2.5:4+(i%2)*3, ox=Math.cos(a)*r,oz=Math.sin(a)*r;
       put('vale:'+s.id+':'+i,k,s.id,x+ox,z+oz,{ring:s.ring,respawn:V.RESPAWN_S,route,ox,oz});
     });
   }
 for(const s of MM.SITES){
   const pos=MM.sitePos(s,0);
   MM.groupSpots(s).forEach(([ox,oz],i)=>{
     const x=pos.x+ox,z=pos.z+oz,ok=D.walkable(x,z);
     put('dawn:'+s.id+':'+i,s.kinds[i],s.id,ok?x:pos.x,ok?z:pos.z,{respawn:s.respawn,rare:s.rare,dawn:true,route:s.path?s:null,ox,oz});
   });
 }
 return rows;
}
let catalog;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const valid=(p,now)=>p.foes&&p.alive&&now-(p.combatSeen||0)<FRESH;
const RANGED={archer:{clip:'1H_Ranged_Shoot',hit:.72,end:1.28,reach:16,arc:.16,m:1},cutthroat:{clip:'1H_Ranged_Shoot',hit:.72,end:1.35,reach:16,arc:.16,m:1},wraith:{clip:'Spellcast_Shoot',hit:.78,end:1.35,reach:13,arc:.22,m:.87}};
const pickAttack=(e,d)=>d>3&&RANGED[e.k]|| (e.k==='thornmother'?ATK.thornmother[e.gen%2]:ATK[e.k]?.[0]||ATK.skeleton[0]);
class FoeWorld {
 constructor({now=Date.now,rng=Math.random,defs=null}={}){
  this.now=now;this.rng=rng;this.born=now();this.last=this.born;
  this.foes = new Map((defs||(catalog??=definitions())).map(d=>[d.id,{...d,hx:d.x,hz:d.z,hp:d.max,y:D.heightAt(d.x,d.z),gen:1,yaw:0,s:'idle',cd:0,fx:0,credits:new Map()}]));
 }
 snapshot(p) {
  if(!p.foes)return [];
  const rows=[];
  for(const e of this.foes.values())if(dist(p,e)<NEAR&&(!e.rare||e.rareUp)&& (e.s!=='dead'||this.last-e.deadAt<4800)){
   rows.push({id:e.id,k:e.k,gen:e.gen,x:+e.x.toFixed(2),z:+e.z.toFixed(2),yaw:+e.yaw.toFixed(3),
    hp:e.hp,max:e.max,lvl:e.lvl,s:e.s,fx:e.fx,site:e.site,dawn:!!e.dawn,rare:e.rare||null,ring:e.ring,clip:e.attack?.clip||null});
  }
  return rows.sort((a,b)=>dist(p,a)-dist(p,b)||a.id.localeCompare(b.id)).slice(0,40);
 }
 hit(p,m,emit,now=this.now()) {
  if(!valid(p,now)||typeof m.id!=='string'||m.id.length>48||!Number.isSafeInteger(m.gen)||
    typeof m.kind!=='string'||!has(ATTACKS,m.kind)||typeof m.damage!=='number'||!Number.isFinite(m.damage)||m.damage<=0)return false;
  const e=this.foes.get(m.id);
  if(!e||e.gen!==m.gen||e.hp<=0||e.s==='leash'||e.rare&&!e.rareUp)return false;
  const [range,max,cd]=ATTACKS[m.kind];
  const d=dist(p,e);
  if(d>range || Math.abs(p.y-e.y)>7) return false;
  if((m.kind==='light'||m.kind==='heavy')&&d>1.35&&Math.abs(Math.atan2(Math.sin(Math.atan2(e.x-p.x,e.z-p.z)-p.yaw),Math.cos(Math.atan2(e.x-p.x,e.z-p.z)-p.yaw)))>2)return false;
  const recent=p.foeHits??=new Map();
  if(p.foeBudget?.end<=now||!p.foeBudget)p.foeBudget={end:now+1000,count:0};
  if(p.foeBudget.count>=MAX_HITS||now<(recent.get(e.id)||0))return false;
  for(const [id,until] of recent)if(until<=now)recent.delete(id);
  recent.set(e.id,now+cd);p.foeBudget.count++;
  const amount=Math.max(1,Math.round(Math.min(max,m.damage)*(1-e.ar)));
  e.hp=Math.max(0,e.hp-amount);e.fx++;
  emit(p,{e:'foe_hit',id:e.id,gen:e.gen,kind:m.kind,amount});
  const record=e.credits.get(p.id)||{damage:0,at:0};
  e.credits.set(p.id,{damage:record.damage+amount,at:now}); e.target=p.id;e.expires=now+12000;
  if(!e.hp){
   e.s='dead';e.deadAt=now;e.attack=null;
   emit(p,{e:'foe_kill',id:e.id,gen:e.gen,k:e.k});
   for(const q of p.shard.live()){
    const c=e.credits.get(q.id);
    if(q!==p&&c&&valid(q,now)&&dist(q,e)<90&&now-c.at<=30000&&c.damage>=Math.max(1,e.max*.08))
      emit(q,{e:'foe_kill',id:e.id,gen:e.gen,k:e.k});
   }
   e.credits.clear();
  }else if(e.s!=='wind')e.s='chase';
  return true;
 }
 step(players,emit,now=this.now()){
  const dt=Math.max(0,Math.min(.22,(now-this.last)/1000));this.last=now;
  const active=players.filter(p=>valid(p,now));
  if(!active.length)return;
  for(const e of this.foes.values()){
   if(e.rare&&e.rareUp==null){e.rareUp=this.rng()<MM.RARES[e.rare].p;e.rareAt=now;}
   if(e.s==='dead'){
    if(now-e.deadAt<e.respawn*1000)continue;
    e.gen++;e.hp=e.max;e.s='idle';e.x=e.hx;e.z=e.hz;e.y=D.heightAt(e.x,e.z);e.fx=0;e.target=null;e.credits.clear();e.cd=now+400;
    if(e.rare){e.rareUp=this.rng()<MM.RARES[e.rare].p;e.rareAt=now;}
   }
   if(e.rare&&!e.rareUp){
    if(now-e.rareAt>=e.respawn*1000){e.rareAt=now;e.rareUp=this.rng()<MM.RARES[e.rare].p;}continue;
   }
   if(e.route){
    const a=MM.sitePos({...e.route,type:'patrol'},(now-this.born)/1000);
    const x=a.x+e.ox,z=a.z+e.oz;
    if(D.walkable(x,z)){e.hx=x;e.hz=z;}
   }
   const near=active.filter(p=>dist(p,e)<(p.id===e.target?e.leash:Math.max(e.aggro,RANGED[e.k]?.reach||15))&&Math.abs(p.y-e.y)<7).sort((a,b)=>dist(e,a)-dist(e,b));
   const q=near.find(p=>p.id===e.target)||near[0];
   if(e.s==='wind'){
    const attack=e.attack;
    if(now>=attack.applyAt&&!attack.hit){
     attack.hit=true;
     for(const p of active){
      const d=dist(p,e),f=Math.atan2(p.x-e.x,p.z-e.z),arc=Math.abs(Math.atan2(Math.sin(f-e.yaw),Math.cos(f-e.yaw)));
      if(d<=attack.reach&&Math.abs(p.y-e.y)<5&&(d<.8||arc<=attack.arc))
       emit(p,{e:'foe_strike',id:e.id,gen:e.gen,damage:attack.damage,x:e.x,z:e.z});
     }
    }
    if(now>=attack.endAt){e.attack=null;e.s='chase';e.cd=now+880;}
    continue;
   }
   if(e.s==='leash'||dist(e,{x:e.hx,z:e.hz})>e.leash||(!q&&e.s==='chase')){
    if(e.s!=='leash'){e.target=null;e.credits.clear();}
    const d=dist(e,{x:e.hx,z:e.hz});
    if(d<=1.1){e.s='idle';e.hp=e.max;}else{e.s='leash';move(e,e.hx,e.hz,dt,e.speed*1.42);e.hp=Math.min(e.max,e.hp+Math.ceil(e.max*.45*dt));}
    continue;
   }
   if(!q){e.s='idle'; if(e.route&&dist(e,{x:e.hx,z:e.hz})>.9){move(e,e.hx,e.hz,dt,e.speed*.7);e.s='patrol';} continue;}
   const d=dist(e,q);e.target=q.id;e.yaw=Math.atan2(q.x-e.x,q.z-e.z);
   if(d<=Math.max(e.reach,RANGED[e.k]?.reach||0)&&now>=e.cd){
    const a=pickAttack(e,d);
    e.s='wind';e.attack={clip:a.clip,reach:Math.max(e.reach,a.reach||0)+.45,arc:a.arc||1.35,damage:Math.round(e.dmg*(a.m||1)),applyAt:now+Math.max(.35,a.hit||.55)*1000,endAt:now+Math.max(.7,a.end||.95)*1000};
   }else{
    e.s=d>e.reach*.9?'chase':'engaged';if(e.s==='chase')move(e,q.x,q.z,dt,e.speed);
   }
  }
 }
}
function move(e,x,z,dt,speed){
 const dx=x-e.x,dz=z-e.z,d=Math.hypot(dx,dz);if(d<.001)return;
 const t=Math.min(1,dt*speed/d);e.yaw=Math.atan2(dx,dz);
 const [a,b]=D.collide(e.x+dx*t,e.z+dz*t,.4,e.x,e.z);e.x=a;e.z=b;e.y=D.heightAt(a,b);
}
module.exports={FoeWorld,definitions};
