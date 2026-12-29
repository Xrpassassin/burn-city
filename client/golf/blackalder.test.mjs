import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {BLACK_ALDER_REACH as h,EIGHT_HOLES,NINE_HOLES,modelFor,bearing,distance} from './course.mjs';
import {createPractice,FIXED_DT,WINDS} from './physics.mjs';
import {courseGroundArt,alderTerrainAxes,ART_WIDTH,ART_HEIGHT} from './course-art.mjs';
import {createRound,readRoundBest,saveRoundBest,ROUND8_BEST_KEY,ROUND9_BEST_KEY} from './round.mjs';
import {predict,projection} from './hole-map.mjs';
import {golfLaunchUrl} from './return.mjs';
import {ROUND9_PLAN,ROUND9_TOTAL,ALDER_SAFE,ALDER_DIRECT,ALDER_WATER} from '../../scripts/golf-blackalder-plan.mjs';
const m=modelFor(h);
function play(g,c,[id,a,p,spin]){
 assert.ok(g.start(id,bearing(g.state.ball,c.pin)+a,p,{spin}));
 for(let i=0;i<3800&&['swing','moving'].includes(g.state.phase);i++)g.advance(FIXED_DT);
 assert.ok(['ready','holed'].includes(g.state.phase));return g.state;
}
test('ninth extends catalog; all eight previous terrain/lie/slope/texture samplers unchanged',()=>{
 assert.deepEqual(NINE_HOLES.slice(0,8),EIGHT_HOLES);assert.equal(NINE_HOLES[8],h);
 const hashes=['86fe01545a1d8578e31e01b9f61e7a0f5fbf11c1681119db74e8d9d420269ea7','ab5029d28a896d653917f8948cdabf8e816bd0750bab40b0b9981021dc99e24c','9805fa7c79c090181695ec85a4f1b0cad50d233e4e857e76b8c24112f9872c0c','0fbbd3d46fd0640311c23c6533cb51940573d8d00b6265976b4722389181f530','1f471180ba4f48f2af507f098dec87e10b17487e6518621ce8d1ee75e28d5289','261a1c4508189b3390c3404d1814b3b9d74ac978e9840103c9af8371b5f08a96','13b18ccc0d7677e245fb2f2959e4a82be689c6aabd97da41225c30959f4a481c','5ab7206abca0a8559b162b8105c7c0a8101ce07708ecc9183255c11c93477778'];
 for(const [i,c] of EIGHT_HOLES.entries()){
  const mm=modelFor(c),b=c.bounds,s=[];
  for(let j=0;j<51;j++)for(let k=0;k<31;k++){const x=b.minX+(b.maxX-b.minX)*k/30,z=b.minZ+(b.maxZ-b.minZ)*j/50;s.push([mm.surfaceAt(x,z),...[mm.heightAt(x,z),...mm.slopeAt(x,z)].map(v=>Math.round(v*1e7))]);}
  const t=courseGroundArt(c);assert.equal(createHash('sha256').update(JSON.stringify(s)).update(t.pixels).update(t.lies).digest('hex'),hashes[i]);
 }
 assert.throws(()=>modelFor({...h}),/Unknown authored golf hole/);
});
test('real water shoreline, dry tee/green, tree guide and bounded mesh parity',()=>{
 assert.equal(h.hole,9);assert.equal(h.par,4);assert.ok(distance(h.tee,h.pin)>257&&distance(h.tee,h.pin)<258);
 assert.equal(m.surfaceAt(h.tee.x,h.tee.z),'tee');assert.equal(m.surfaceAt(h.pin.x,h.pin.z),'green');
 for(const s of h.bunkers)assert.equal(m.surfaceAt(s.x,s.z),'sand');
 assert.equal(m.surfaceAt(-10,100),'water');assert.equal(m.heightAt(-10,100),h.waterLevel);
 assert.equal(m.surfaceAt(-15,250),'water');assert.equal(m.surfaceAt(h.guide.x,h.guide.z),'rough');
 for(const dx of [-2.4,0,2.4])for(const dz of [-2.4,0,2.4])assert.equal(m.surfaceAt(h.guide.x+dx,h.guide.z+dz),'rough');
 const eye=m.heightAt(h.tee.x,h.tee.z)+1.7,top=m.heightAt(h.guide.x,h.guide.z)+9.5;
 for(let i=1;i<100;i++){const t=i/100;assert.ok(m.heightAt(h.tee.x+(h.guide.x-h.tee.x)*t,h.tee.z+(h.guide.z-h.tee.z)*t)<eye+(top-eye)*t);}
 const art=courseGroundArt(h),b=h.bounds,names=['rough','fairway','green','tee','sand','water'],{x:xs,z:zs}=alderTerrainAxes(h),counts=Object.fromEntries(names.map(n=>[n,0]));
 const lookup=(a,x)=>{let lo=0,hi=a.length-1;while(hi-lo>1){const i=(lo+hi)>>1;if(a[i]<=x)lo=i;else hi=i;}return[a[lo],a[hi]]};
 assert.deepEqual([xs[0],xs.at(-1),zs[0],zs.at(-1)],[b.minX,b.maxX,b.minZ,b.maxZ]);
 let max=0,sum=0;const {project,world}=projection(b);
 for(let j=0;j<ART_HEIGHT;j++)for(let i=0;i<ART_WIDTH;i++){
  const x=b.minX+(i+.5)*(b.maxX-b.minX)/ART_WIDTH,z=b.minZ+(j+.5)*(b.maxZ-b.minZ)/ART_HEIGHT,k=j*ART_WIDTH+i,lie=m.surfaceAt(x,z),y=m.heightAt(x,z);
  assert.equal(names[art.lies[k]],lie);assert.ok(y>h.baseY&&Number.isFinite(y));counts[lie]++;
  const [X,XX]=lookup(xs,x),[Z,ZZ]=lookup(zs,z),u=(x-X)/(XX-X),v=(z-Z)/(ZZ-Z);
  const ry=u+v<=1?(1-u-v)*m.heightAt(X,Z)+u*m.heightAt(XX,Z)+v*m.heightAt(X,ZZ):(u+v-1)*m.heightAt(XX,ZZ)+(1-v)*m.heightAt(XX,Z)+(1-u)*m.heightAt(X,ZZ),err=Math.abs(y-ry);max=Math.max(max,err);sum+=err;
  if(i%19===0&&j%29===0){const [xx,zz]=world(...project({x,z}));assert.ok(Math.abs(xx-x)<1e-8&&Math.abs(zz-z)<1e-8);}
 }
 assert.ok(counts.fairway>25000&&counts.water>30000&&counts.sand>1000);assert.equal(art.pixels.byteLength,524288);
 assert.ok(max<.035&&sum/(ART_WIDTH*ART_HEIGHT)<.0015,JSON.stringify({max,sum}));
 const tris=(xs.length-1)*(zs.length-1)*2;assert.ok(tris<=113000);console.log('Black Alder ground mapped',counts,tris,max,sum/(ART_WIDTH*ART_HEIGHT));
});
test('actual wide outside and aggressive carry have real observed risk and shorter approach',()=>{
 const make=()=>createPractice({course:h,wind:WINDS[2]}),safe=make(),direct=make(),water=make();
 for(const [g,p] of [[safe,ALDER_SAFE[0]],[direct,ALDER_DIRECT[0]],[water,ALDER_WATER]]){
  const [club,aim,power,spin]=p,before=structuredClone(g.state),estimate=predict(h,g.state,{club,aim,power,spin});assert.deepEqual(g.state,before);
  play(g,h,p);assert.deepEqual(estimate.bounce,g.state.shot.firstLanding);
  if(g===water){assert.ok(estimate.water&&g.state.shot.waterHazard);assert.deepEqual(estimate.water,g.state.shot.waterHazard);assert.equal(estimate.end,null);assert.equal(g.state.penalties,1);assert.equal(g.state.strokes,2);assert.deepEqual(g.state.ball,before.ball);}
  else {assert.deepEqual(estimate.end,{x:g.state.ball.x,z:g.state.ball.z});assert.equal(g.state.penalties,0);assert.equal(m.surfaceAt(g.state.ball.x,g.state.ball.z),'fairway');}
 }
 assert.ok(distance(safe.state.ball,h.pin)-distance(direct.state.ball,h.pin)>100);
 for(const [g,plan] of [[safe,ALDER_SAFE],[direct,ALDER_DIRECT]]){for(const p of plan.slice(1))play(g,h,p);assert.equal(g.state.phase,'holed');assert.equal(g.state.strokes,plan.length);}
 const distro=(a,p)=>{const counts={};let sum=0;for(const da of [-1,-.5,0,.5,1])for(const dp of [-2,-1,0,1,2]){const g=make();play(g,h,['driver',a+da,Math.min(100,p+dp),'neutral']);const lie=g.state.penalties?'water':m.surfaceAt(g.state.ball.x,g.state.ball.z);counts[lie]=(counts[lie]||0)+1;sum+=distance(g.state.ball,h.pin);}return{counts,mean:sum/25}};
 const safeDist=distro(16,75),directDist=distro(1,98);assert.deepEqual(safeDist.counts,{fairway:25});
 assert.ok(directDist.counts.water>=2&&directDist.counts.fairway>=10&&safeDist.mean-directDist.mean>35,JSON.stringify({safeDist,directDist}));
 console.log('50 actual nearby tee shots safe/direct',safeDist,directDist);
});
test('front nine real scoring, independent best scope, no premature save; prior format preserved',()=>{
 const old=new Map([[ROUND8_BEST_KEY,'22']]),storage={getItem:k=>old.get(k)||null,setItem:(k,v)=>old.set(k,v)},opts={nine:true},r=createRound(opts);
 assert.equal(r.snapshot().par,34);assert.equal(readRoundBest(storage,opts),null);
 for(const [i,c] of NINE_HOLES.entries()){assert.equal(r.course,c);assert.equal(r.next(),false);for(const shot of ROUND9_PLAN[i])play(r.game,c,shot);assert.equal(r.game.state.phase,'holed');assert.equal(r.capture(),true);assert.equal(r.capture(),false);if(i<8){assert.equal(saveRoundBest(storage,r.snapshot(),opts),false);assert.equal(r.next(),true);}}
 const result=r.snapshot();assert.equal(result.complete,true);assert.equal(result.total,ROUND9_TOTAL);assert.equal(r.next(),false);assert.equal(saveRoundBest(storage,result,{eight:true}),false);
 assert.equal(saveRoundBest(storage,result,opts),true);assert.equal(readRoundBest(storage,opts),ROUND9_TOTAL);assert.equal(readRoundBest(storage,{eight:true}),22);assert.equal(old.get(ROUND9_BEST_KEY),String(ROUND9_TOTAL));assert.equal(createRound({eight:true}).snapshot().par,30);
 assert.equal(new URL(golfLaunchUrl('https://city.example/?golf=1&round=9')).searchParams.get('round'),'9');
 assert.equal(new URL(golfLaunchUrl('https://city.example/?golf=1&round=10')).searchParams.has('round'),false);
});
