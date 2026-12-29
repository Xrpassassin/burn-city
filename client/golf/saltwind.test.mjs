import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {SALTWIND_DUNES as h,SEVEN_HOLES,EIGHT_HOLES,modelFor,bearing,distance} from './course.mjs';
import {createPractice,FIXED_DT,WINDS} from './physics.mjs';
import {courseGroundArt,duneTussocks,ART_WIDTH,ART_HEIGHT} from './course-art.mjs';
import {createRound,readRoundBest,saveRoundBest,ROUND7_BEST_KEY,ROUND8_BEST_KEY} from './round.mjs';
import {predict,projection} from './hole-map.mjs';
import {DUNES_SAFE,DUNES_DIRECT,DUNES_TRAPPED,ROUND8_PLAN,ROUND8_TOTAL} from '../../scripts/golf-saltwind-plan.mjs';
const m=modelFor(h);
const play=(g,course,[id,a,p,spin])=>{
 assert.equal(g.start(id,bearing(g.state.ball,course.pin)+a,p,{spin}),true);
 for(let i=0;i<3800&&['swing','moving'].includes(g.state.phase);i++)g.advance(FIXED_DT);
 assert.ok(['ready','holed'].includes(g.state.phase));return g.state;
};
test('eighth independent catalog; all seven original lie, terrain, slope, texture samples exactly retained',()=>{
 assert.deepEqual(EIGHT_HOLES.slice(0,7),SEVEN_HOLES);assert.equal(EIGHT_HOLES.at(-1),h);
 const hashes=['86fe01545a1d8578e31e01b9f61e7a0f5fbf11c1681119db74e8d9d420269ea7','ab5029d28a896d653917f8948cdabf8e816bd0750bab40b0b9981021dc99e24c','9805fa7c79c090181695ec85a4f1b0cad50d233e4e857e76b8c24112f9872c0c','0fbbd3d46fd0640311c23c6533cb51940573d8d00b6265976b4722389181f530','1f471180ba4f48f2af507f098dec87e10b17487e6518621ce8d1ee75e28d5289','261a1c4508189b3390c3404d1814b3b9d74ac978e9840103c9af8371b5f08a96','13b18ccc0d7677e245fb2f2959e4a82be689c6aabd97da41225c30959f4a481c'];
 for(const [idx,c] of SEVEN_HOLES.entries()){
  const mm=modelFor(c),b=c.bounds,ss=[];
  for(let j=0;j<51;j++)for(let i=0;i<31;i++){const x=b.minX+(b.maxX-b.minX)*i/30,z=b.minZ+(b.maxZ-b.minZ)*j/50;ss.push([mm.surfaceAt(x,z),...[mm.heightAt(x,z),...mm.slopeAt(x,z)].map(v=>Math.round(v*1e7))])}
  const art=courseGroundArt(c);assert.equal(createHash('sha256').update(JSON.stringify(ss)).update(art.pixels).update(art.lies).digest('hex'),hashes[idx]);
  assert.deepEqual(duneTussocks(c),[]);
 }
});
test('actual eighth dogleg slopes, bunkers, surface/terrain mesh parity and bounded art',()=>{
 assert.equal(h.hole,8);assert.equal(h.par,4);assert.ok(distance(h.tee,h.pin)>225&&distance(h.tee,h.pin)<226);
 assert.equal(m.surfaceAt(h.tee.x,h.tee.z),'tee');assert.equal(m.surfaceAt(h.pin.x,h.pin.z),'green');
 for(const s of h.bunkers)assert.equal(m.surfaceAt(s.x,s.z),'sand');
 assert.ok(m.heightAt(-45,78)>2.5&&m.heightAt(18,115)>3.2);
 assert.equal(m.surfaceAt(h.guide.x,h.guide.z),'rough');
 // No higher crest obscures the aiming stake from the tee eye-height.
 const top=m.heightAt(h.guide.x,h.guide.z)+1.62,eye=m.heightAt(h.tee.x,h.tee.z)+1.7;
 for(let i=1;i<100;i++){const t=i/100,x=h.tee.x+(h.guide.x-h.tee.x)*t,z=h.tee.z+(h.guide.z-h.tee.z)*t;assert.ok(m.heightAt(x,z)<eye+(top-eye)*t);}

 const b=h.bounds,art=courseGroundArt(h),names=['rough','fairway','green','tee','sand','water'];
 const {project,world}=projection(b),counts=Object.fromEntries(names.map(n=>[n,0]));let err=0,sum=0;
 for(let j=0;j<ART_HEIGHT;j++)for(let i=0;i<ART_WIDTH;i++){
  const x=b.minX+(i+.5)*(b.maxX-b.minX)/ART_WIDTH,z=b.minZ+(j+.5)*(b.maxZ-b.minZ)/ART_HEIGHT,k=j*ART_WIDTH+i,lie=m.surfaceAt(x,z),y=m.heightAt(x,z);
  assert.equal(names[art.lies[k]],lie);assert.ok(y>h.baseY&&Number.isFinite(y));counts[lie]++;
  const X=b.minX+Math.floor((x-b.minX)/.8)*.8,Z=b.minZ+Math.floor((z-b.minZ)/.8)*.8,XX=Math.min(X+.8,b.maxX),ZZ=Math.min(Z+.8,b.maxZ),u=(x-X)/(XX-X),v=(z-Z)/(ZZ-Z);
  const renderY=u+v<=1?(1-u-v)*m.heightAt(X,Z)+u*m.heightAt(XX,Z)+v*m.heightAt(X,ZZ):(u+v-1)*m.heightAt(XX,ZZ)+(1-v)*m.heightAt(XX,Z)+(1-u)*m.heightAt(X,ZZ);
  const e=Math.abs(y-renderY);err=Math.max(err,e);sum+=e;
  if(i%19===0&&j%29===0){const [xx,zz]=world(...project({x,z}));assert.ok(Math.abs(xx-x)<1e-8&&Math.abs(zz-z)<1e-8);}
 }
 assert.ok(counts.fairway>25000&&counts.sand>1000&&counts.water===0);assert.equal(art.pixels.byteLength,524288);
 assert.ok(err<.035&&sum/(ART_WIDTH*ART_HEIGHT)<.0015);
 const grass=duneTussocks(h);assert.ok(grass.length>100&&grass.length<=250);assert.deepEqual(grass,duneTussocks(h));
 for(const t of grass){assert.equal(t.y,m.heightAt(t.x,t.z));for(const dx of [-1,0,1])for(const dz of [-1,0,1])assert.equal(m.surfaceAt(t.x+dx*1.5,t.z+dz*1.5),'rough');}
 const tris=Math.ceil((b.maxX-b.minX)/.8)*Math.ceil((b.maxZ-b.minZ)/.8)*2;
 assert.ok(tris<91000&&tris+grass.length*27<98000);
 console.log('Saltwind actual terrain pixel counts and mesh error',counts,tris,err,sum/(ART_WIDTH*ART_HEIGHT),'marram clumps',grass.length);
});
test('safe layup and risky direct drive measured in actual physics and honest map prediction',()=>{
 const safe=createPractice({course:h,wind:WINDS[1]}),risk=createPractice({course:h,wind:WINDS[1]}),trap=createPractice({course:h,wind:WINDS[1]});
 for(const [g,shot] of [[safe,DUNES_SAFE[0]],[risk,DUNES_DIRECT[0]],[trap,DUNES_TRAPPED]]){
  const [club,aim,power,spin]=shot,old=structuredClone(g.state),p=predict(h,g.state,{club,aim,power,spin});assert.deepEqual(g.state,old);play(g,h,shot);assert.deepEqual(p.bounce,g.state.shot.firstLanding);assert.deepEqual(p.end,{x:g.state.ball.x,z:g.state.ball.z});assert.equal(g.state.penalties,0);
 }
 assert.equal(m.surfaceAt(safe.state.ball.x,safe.state.ball.z),'fairway');assert.equal(m.surfaceAt(risk.state.ball.x,risk.state.ball.z),'green');assert.equal(m.surfaceAt(trap.state.ball.x,trap.state.ball.z),'sand');
 assert.ok(distance(safe.state.ball,h.pin)-distance(risk.state.ball,h.pin)>35);
 for(const [g,plan] of [[safe,DUNES_SAFE],[risk,DUNES_DIRECT]]){for(const shot of plan.slice(1))play(g,h,shot);assert.equal(g.state.phase,'holed');assert.equal(g.state.strokes,plan.length);}
 const distro=(a,p)=>{const counts={};let d=0;for(const da of [-1,-.5,0,.5,1])for(const dp of [-2,-1,0,1,2]){
  const g=createPractice({course:h,wind:WINDS[1]});play(g,h,['driver',a+da,Math.min(100,p+dp),'neutral']);const lie=g.state.penalties?'penalty':m.surfaceAt(g.state.ball.x,g.state.ball.z);counts[lie]=(counts[lie]||0)+1;d+=distance(g.state.ball,h.pin);
 }return{counts,mean:d/25}};
 const broad=distro(-10,90),direct=distro(3,100);assert.deepEqual(broad.counts,{fairway:25});assert.ok(direct.counts.sand>=8&&direct.counts.green>=1&&broad.mean-direct.mean>20);console.log('50 actual nearby shots, safe vs direct',broad,direct);
});
test('eight-hole native-engine round with independent best scope and no premature save',()=>{
 const stored=new Map([[ROUND7_BEST_KEY,'19']]),storage={getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)},opts={eight:true},r=createRound(opts);
 assert.equal(r.snapshot().par,30);assert.equal(readRoundBest(storage,opts),null);
 for(const [i,c] of EIGHT_HOLES.entries()){assert.equal(r.course,c);assert.equal(r.next(),false);for(const shot of ROUND8_PLAN[i])play(r.game,c,shot);assert.equal(r.game.state.phase,'holed');assert.equal(r.capture(),true);assert.equal(r.capture(),false);if(i<7){assert.equal(saveRoundBest(storage,r.snapshot(),opts),false);assert.equal(r.next(),true);}}
 const s=r.snapshot();assert.equal(r.next(),false);assert.equal(s.complete,true);assert.equal(s.total,ROUND8_TOTAL);assert.equal(saveRoundBest(storage,s,{seven:true}),false);assert.equal(saveRoundBest(storage,s,opts),true);assert.equal(readRoundBest(storage,opts),22);assert.equal(readRoundBest(storage,{seven:true}),19);assert.equal(stored.get(ROUND8_BEST_KEY),'22');
});
