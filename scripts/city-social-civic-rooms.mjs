// Isolated protocol regression, not a browser claim. The actual city server
// receives ordinary fictional walking/consent/confrontation frames. Both
// previews share the same room and socket while retaining independent flags,
// revisions, packet types, and causality. Never run against a public server.
import assert from 'node:assert/strict';
import {writeFileSync,renameSync} from 'node:fs';
import WebSocket from 'ws';
import {sharedSocialPair} from '../client/js/citizens-core.mjs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382');
assert.equal(origin.protocol,'http:');assert.equal(origin.hostname,'127.0.0.1');assert.ok(origin.port);
const mode=process.argv[3];assert.ok(['both','civic','social'].includes(mode));
const social=mode!=='civic',civic=mode!=='social',ids=['resident-19','resident-123'];
const file=process.env.SOCIAL_CLOCK_FILE;
if(social)assert.ok(file?.startsWith('/tmp/'),'isolated schedule fixture required');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const clients=[];
const pair=m=>ids.map(id=>m?.residents?.find(r=>r[0]===id));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function minute(n){writeFileSync(file+'.next',String(n));renameSync(file+'.next',file);}
function connect(city){
 const ws=new WebSocket(origin.origin.replace(/^http/,'ws')+'/?mode=city&city='+city);
 const c={ws,messages:[],error:null};clients.push(c);
 ws.on('message',data=>c.messages.push(JSON.parse(data)));ws.on('error',e=>{c.error=e;});
 return c;
}
async function find(c,fn,timeout=12000){
 const until=Date.now()+timeout;
 do{
  if(c.error)throw c.error;
  const found=c.messages.find(fn);if(found)return found;
  await delay(35);
 }while(Date.now()<until);
 assert.fail('Missing actual '+mode+' room receipt: '+JSON.stringify(c.messages.slice(-4)));
}
const send=(c,m)=>c.ws.send(JSON.stringify(m));
function checkWelcome(m,city){
 assert.equal(m.room,city);
 assert.equal(m.residentSocial===true,social&&city==='xrpl');
 assert.equal(Object.hasOwn(m,'civic'),civic&&city==='xrpl');
 if(city==='xrpl'){
  assert.deepEqual(m.residents.filter(r=>!ids.includes(r[0])).map(r=>r[0]),['calloway','dex']);
  assert.equal(pair(m).filter(Boolean).length,social?2:0);
  if(social)assert.ok(sharedSocialPair(m.residents));
  if(civic)assert.equal(m.civic.lastSeq,0);
 }else assert.equal(Object.hasOwn(m,'residents'),false);
}
try{
 if(social)minute(0);
 const actor=connect('xrpl'),observer=connect('xrpl'),sol=connect('solana'),sui=connect('sui');
 const [aw,ow,sw,uw]=await Promise.all([actor,observer,sol,sui].map(c=>find(c,m=>m.t==='w')));
 [aw,ow,sw,uw].forEach((m,i)=>checkWelcome(m,['xrpl','xrpl','solana','sui'][i]));
 if(mode!=='both'){
  console.log('Actual independent '+mode+' flag welcome: civic='+civic+' social='+social+'; Solana/Sui excluded.');
 }else{
  assert.deepEqual(pair(aw),pair(ow));assert.deepEqual(aw.civic,ow.civic);
  minute(1272); // 21:12 Arizona, start of the real pair schedule overlap
  const hold=m=>m.t==='s'&&m.residentSocial===true&&pair(m).every(r=>r?.[9]==='meeting');
  const [aHold,oHold]=await Promise.all([find(actor,hold),find(observer,hold)]);
  assert.deepEqual(pair(aHold),pair(oHold));
  const stable=pair(aHold);
  assert.deepEqual(stable.map(r=>[r[0],r[1],r[3],r[5],r[8],r[9]]),[['resident-19',10,60,0,'social','meeting'],['resident-123',11.6,60,0,'social','meeting']]);
  for(const c of [actor,observer]){
   assert.ok(ids.every(id=>c.messages.some(m=>m.t==='s'&&m.residents?.some(r=>r[0]===id&&r[9]==='approach'&&r[5]===1))));
   assert.ok(c.messages.filter(m=>m.t==='civic').every(m=>m.civic.lastSeq===0),'social movement invented no civic incident');
  }
  // The existing ordinary consent and resident guard alone can create a
  // civic event. The pair is already holding and must not be retargeted.
  const layoutV=aw.fightLayout.v;
  const at={x:-7.5,y:0,z:55.2},pose={t:'p',...at,r:0,md:'w',layoutV};
  send(actor,pose);
  await find(observer,m=>m.t==='s'&&m.p.some(r=>r[0]===aw.id&&r[3]===at.x&&r[5]===at.z));
  send(actor,{t:'wanted',op:'street-start',origin:at,layoutV});
  await find(actor,m=>m.t==='wanted'&&m.id===aw.id&&m.active&&m.why==='street-start');
  send(actor,pose);
  await find(actor,m=>m.t==='s'&&m.wanted?.some(r=>r[0]===aw.id&&r[6]===layoutV));
  send(actor,{t:'wanted',op:'resident-confront',npc:'calloway',layoutV});
  const [accepted,ac,oc]=await Promise.all([
   find(actor,m=>m.t==='wanted'&&m.id===aw.id&&m.active&&m.why==='resident-confront'),
   find(actor,m=>m.t==='civic'&&m.civic.lastSeq===1),
   find(observer,m=>m.t==='civic'&&m.civic.lastSeq===1)
  ]);
  assert.equal(accepted.heat,2);
  assert.deepEqual(ac,oc);
  assert.deepEqual(ac.civic.history.map(e=>[e.kind,e.target]),[['resident-confront','calloway']]);
  assert.equal(ac.civic.districts.find(d=>d.id==='civic-plaza').strain,12);
  for(const c of [actor,observer]){
   const after=await find(c,m=>m.t==='s'&&m.wanted?.some(r=>r[0]===aw.id&&r[4]===2)&&m.residents?.some(r=>r[0]==='calloway'&&r[7]==='startled'));
   assert.deepEqual(pair(after),stable,'unrelated fictional incident cannot move or retarget the social pair');
   assert.equal(Object.hasOwn(after,'civic'),false,'civic state never repeated on pose snapshots');
   assert.ok(!Object.hasOwn(c===actor?ac:oc,'residents'),'social rows not copied into civic packets');
  }
  // Actual ordinary schedule resumes within the two checked plaza lanes.
  minute(600);
  const working=m=>m.t==='s'&&m.residentSocial===true&&pair(m).every(r=>r?.[8]==='work'&&r[5]===1);
  const [aWork,oWork]=await Promise.all([find(actor,working),find(observer,working)]);
  assert.deepEqual(pair(aWork),pair(oWork));
  assert.ok(pair(aWork)[0][1]<stable[0][1]&&pair(aWork)[1][1]>stable[1][1]);
  assert.ok(sharedSocialPair(aWork.residents));
  await delay(1100); // preserve the existing ingress envelope before leaving
  send(actor,{t:'wanted',op:'leave'});
  await find(actor,m=>m.t==='wanted'&&m.id===aw.id&&!m.active&&m.why==='leave');
  for(const c of [actor,observer]){
   assert.ok(c.messages.filter(m=>m.t==='civic').every(m=>m.civic.lastSeq<=1),'working schedule invented no additional civic event');
   assert.ok(c.messages.filter(m=>m.t==='s'&&m.residents).every(m=>sharedSocialPair(m.residents)),'paired lanes remained valid');
  }
  assert.ok(!observer.messages.some(m=>m.t==='wanted'&&m.id===ow.id&&m.active),'passive observer stays safe');
  assert.ok([sol,sui].every(c=>c.messages.every(m=>m.t!=='civic'&&m.residentSocial!==true&&!Object.hasOwn(m,'civic'))),'other chains received neither preview');
  console.log('Actual independent concurrent room receipts',JSON.stringify({hold:stable,civic:{seq:ac.civic.lastSeq,history:ac.civic.history,district:ac.civic.districts[0]},work:pair(aWork),passive:true}));
 }
}finally{
 if(social)minute(0);
 for(const c of clients)c.ws.close();
}
