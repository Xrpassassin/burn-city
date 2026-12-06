'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {mkdtempSync,rmSync,mkdirSync,writeFileSync}=require('node:fs');
const os=require('node:os'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {createWalletCity}=require('../server/wallet-city');
const A='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',B='rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv',C='rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY';
const secret=crypto.randomBytes(32);
const sample={markets:{TEST:{leaders:[{key:A,label:'fixture marker',net:14}]}},edges:[]};
const mac=value=>crypto.createHmac('sha256',secret).update(value).digest('base64url');
function issue(acct,expiry=Date.now()+60000){const p=Buffer.from(JSON.stringify({acct,exp:expiry})).toString('base64url');return p+'.'+mac(p);}
function verify(token){const [p,sig]=token.split('.');if(sig!==mac(p))return null;const obj=JSON.parse(Buffer.from(p,'base64url'));return obj.exp>Date.now()?obj:null;}
test('private Wallet City routes allow exactly two verified sessions and never cache',async t=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'bc-wallet-city-'));
  const env={WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B,WALLET_CITY_REPORT_B64:Buffer.from(JSON.stringify(sample)).toString('base64')};
  const handle=createWalletCity({env,dir,verifyToken:verify});
  const server=http.createServer((req,res)=>{
    const url=new URL(req.url,'http://test');
    const json=(status,body)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));};
    if(!handle(req,res,url,(_,s,b)=>json(s,b)))json(404,{error:'not_found'});
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{server.close();rmSync(dir,{recursive:true,force:true});});
  const base='http://127.0.0.1:'+server.address().port;
  const hit=(sub,auth,opts)=>fetch(base+'/api/wallet-city/'+sub,{headers:auth?{authorization:'Bearer '+auth}:{},...opts});
  for (const route of ['access','report']) {
    for (const [auth,status,error] of [[undefined,401,'sign_in_required'],[issue(C),403,'not_approved'],[issue(A,0),401,'sign_in_required'],['garbage',401,'sign_in_required']]) {
      const r=await hit(route,auth); assert.equal(r.status,status); assert.deepEqual(await r.json(),{error});
    }
    assert.equal((await hit(route+'?acct='+A,issue(C))).status,403);
    assert.equal((await hit(route,issue(A),{method:'POST'})).status,404);
  }
  for(const addr of [A,B]){
    const report=await hit('report',issue(addr));assert.equal(report.status,200);
    assert.match(report.headers.get('cache-control'),/no-store/);assert.deepEqual(await report.json(),sample);
    const access=await hit('access',issue(addr));assert.deepEqual(await access.json(),{allowed:true});
  }
  env.WALLET_CITY_GUEST_ACCOUNT=C;
  assert.equal((await hit('report',issue(C))).status,403);
  env.FLY_APP_NAME='burn-city-game';
  for(const route of ['access','report']){
    assert.equal((await hit(route,issue(C))).status,200);
    assert.equal((await hit(route,issue(C,0))).status,401);
    assert.equal((await hit(route,undefined)).status,401);
  }
  const {isValidClassicAddress}=require('xrpl');
  const D='rrrrrrrrrrrrrrrrrrrrrhoLvTp',E='rrrrrrrrrrrrrrrrrrrrBZbvji',F='rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
  assert.ok([A,B,C,D,E,F].every(isValidClassicAddress));
  env.WALLET_CITY_ADDITIONAL_GUEST_ACCOUNTS=D+','+E;
  for(const addr of [A,B,C,D,E]) assert.equal((await hit('access',issue(addr))).status,200);
  for(const route of ['access','report','holders']){
    assert.equal((await hit(route,issue(F))).status,403);
    assert.equal((await hit(route,issue(D,0))).status,401);
    assert.equal((await hit(route)).status,401);
    assert.notEqual((await hit(route,issue(D))).status,403);
  }
  for(const invalid of [D+','+D,D+','+A,D+','+C,D+',invalid',D+',',Array(9).fill(D).join(',')]){
    env.WALLET_CITY_ADDITIONAL_GUEST_ACCOUNTS=invalid;
    assert.equal((await hit('access',issue(D))).status,403);
    for(const addr of [A,B,C]) assert.equal((await hit('access',issue(addr))).status,200);
  }
  env.WALLET_CITY_ADDITIONAL_GUEST_ACCOUNTS=D+','+E;
  env.FLY_APP_NAME='preview';
  assert.equal((await hit('access',issue(D))).status,403);
  assert.equal((await hit('access',issue(E))).status,403);
  env.FLY_APP_NAME='burn-city-game';
  env.WALLET_CITY_ALLOWED_ACCOUNTS=A+','+A;
  assert.equal((await hit('access',issue(D))).status,403);
  env.WALLET_CITY_ALLOWED_ACCOUNTS=A+','+B;
  delete env.WALLET_CITY_ADDITIONAL_GUEST_ACCOUNTS;
  assert.equal((await hit('access',issue(D))).status,403);
  env.WALLET_CITY_GUEST_ACCOUNT=C+','+A;
  assert.equal((await hit('report',issue(C))).status,403);
  assert.equal((await hit('report',issue(A))).status,200);
  env.WALLET_CITY_GUEST_ACCOUNT=C;
  env.WALLET_CITY_ALLOWED_ACCOUNTS=A+','+A;
  assert.equal((await hit('report',issue(C))).status,403);
  delete env.WALLET_CITY_GUEST_ACCOUNT;
  delete env.FLY_APP_NAME;
  env.WALLET_CITY_ALLOWED_ACCOUNTS=A+','+A;assert.equal((await hit('access',issue(A))).status,403);
  env.WALLET_CITY_ALLOWED_ACCOUNTS=A+','+B+','+C;assert.equal((await hit('report',issue(A))).status,403);
  env.WALLET_CITY_ALLOWED_ACCOUNTS=A+','+B;
  const {gzipSync}=require('node:zlib');
  env.WALLET_CITY_REPORT_B64='gzip:'+gzipSync(Buffer.from(JSON.stringify(sample))).toString('base64');
  assert.deepEqual(await (await hit('report',issue(B))).json(),sample);
  env.WALLET_CITY_REPORT_B64='gzip:'+gzipSync(Buffer.alloc(129*1024)).toString('base64');
  assert.equal((await hit('report',issue(B))).status,404);
  env.WALLET_CITY_REPORT_B64='not valid !';assert.equal((await hit('report',issue(A))).status,404);
  delete env.WALLET_CITY_REPORT_B64;assert.equal((await hit('access',issue(A))).status,404);
  mkdirSync(path.join(dir,'private'));writeFileSync(path.join(dir,'private','wallet-city.json'),JSON.stringify(sample));
  assert.deepEqual(await (await hit('report',issue(B))).json(),sample);
});
test('layout joins shared addresses without merging by label and keeps link types precise',async()=>{
  const {districtGraph,receiptUrl}=await import('../client/js/wallet-city-core.mjs');
  const data={markets:{FIRST:{leaders:[{key:A,label:'same label',net:10}]},SECOND:{leaders:[{key:A,label:'same label',net:20},{key:B,label:'same label',net:3}]}},edges:[{market:'FIRST',source:A,destination:B,kind:'Activation',xrp:1,receipt:'javascript:alert(1)'},{market:'SECOND',source:B,destination:A,kind:'Proceeds traced',xrp:12,minimum_from_sale_xrp:9}]};
  const all=districtGraph(data);assert.equal(all.nodes.length,2);assert.equal(all.nodes.find(n=>n.key===A).weight,20);
  assert.equal(all.edges.find(e=>e.kind==='activation').receipt,'');assert.equal(all.edges.find(e=>e.kind==='proceeds').bound,9);
  assert.equal(districtGraph(data,'FIRST').edges.some(e=>e.kind==='proceeds'),false);
  assert.equal(receiptUrl('https://xrpscan.com.evil/tx/'+'A'.repeat(64)),'');
  assert.equal(receiptUrl('https://xrpscan.com/tx/'+'A'.repeat(64)),'https://xrpscan.com/tx/'+'A'.repeat(64));
});
test('movement district has only wallet buildings and recorded routes, with exact token units',async()=>{
  const {districtGraph}=await import('../client/js/wallet-city-core.mjs');
  const receipt='https://xrpscan.com/tx/'+'A'.repeat(64);
  const e={market:'ONE',source:A,destination:B,kind:'Token transfer',amount:'0.00000000939',unit:'ONE',receipt};
  const w={key:C,label:'issuer fixture',role:'Issuer',balance:'0',turnover_xrp:'0'};
  const report={markets:{ONE:{leaders:[w]},TWO:{leaders:[]}},edges:[e,{...e,market:'TWO'}]};
  const graph=districtGraph(report);
  assert.ok(graph.nodes.every(n=>n.key.startsWith('r')));
  assert.equal(graph.edges.length,1);assert.equal(graph.edges[0].raw,'0.00000000939');
  assert.equal(graph.edges[0].unit,'ONE');assert.equal(graph.edges[0].from,A);assert.equal(graph.edges[0].to,B);
  assert.equal(districtGraph(report,'TWO').edges.length,1);
});
test('private world leases the existing render pass, shares one frame loop and restores on exit',async()=>{
  const {createPrivateCityLayer}=await import('../client/js/city-private-layer.mjs');
  const mainScene={},mainCamera={},other={},depthOfField={enabled:true},pass={scene:mainScene,camera:mainCamera};
  let blocks=false,inputs=0,ticks=0;
  const a=createPrivateCityLayer({pass,mainScene,mainCamera,depthOfField,blocked:()=>blocks,clearInput:()=>++inputs});
  const district={scene:{isScene:true},camera:{isCamera:true},frame:()=>++ticks};
  blocks=true;assert.equal(a.mount(district),null);blocks=false;
  pass.camera=other;assert.equal(a.mount(district),null);pass.camera=mainCamera;
  const exit=a.mount(district);assert.equal(typeof exit,'function');assert.equal(inputs,1);
  assert.equal(a.active,true);assert.equal(pass.scene,district.scene);assert.equal(a.mount(district),null);
  assert.equal(depthOfField.enabled,false);assert.equal(a.tick(.016,1.2),true);assert.equal(ticks,1);
  assert.equal(exit(),true);assert.equal(exit(),false);assert.equal(inputs,2);
  assert.deepEqual(pass,{scene:mainScene,camera:mainCamera});assert.equal(depthOfField.enabled,true);assert.equal(a.tick(1,2),false);
});
