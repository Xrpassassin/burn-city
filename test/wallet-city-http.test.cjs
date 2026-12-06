'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{createHmac,randomBytes}=require('node:crypto');
const {mkdtempSync,rmSync}=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net');
const {once}=require('node:events');
const A='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',B='rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv',C='rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY';
test('running BURN City serves the report only with one of the two signed wallet sessions',{timeout:20000},async t=>{
  const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const PORT=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const data=mkdtempSync(path.join(os.tmpdir(),'bc-wallet-http-'));
  const secret=randomBytes(32).toString('hex'),marker=randomBytes(12).toString('hex');
  const report={markets:{FIXTURE:{leaders:[{key:A,label:marker,net:3}]}},edges:[]};
  const child=spawn(process.execPath,['server/server.js'],{env:{...process.env,PORT:String(PORT),DATA_DIR:data,TOKEN_SECRET:secret,
    WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B,WALLET_CITY_REPORT_B64:Buffer.from(JSON.stringify(report)).toString('base64'),DRY_RUN:'true',
    XAMAN_API_KEY:'',XAMAN_API_SECRET:'',XUMM_API_KEY:'',XUMM_API_SECRET:'',BURN_JOB_IN_SERVER:'false',NPC_SHARED_MEMORY:'0',NPC_CHAT:'0'},
    stdio:['ignore','pipe','pipe']});
  let log='';for(const s of [child.stdout,child.stderr])s.on('data',x=>{log=(log+x).slice(-8000);});
  const exit=once(child,'exit');
  t.after(async()=>{if(child.exitCode===null){child.kill();await exit;}rmSync(data,{recursive:true,force:true});});
  const base='http://127.0.0.1:'+PORT;let alive=false;
  for(let i=0;i<70;i++){
    try{if((await fetch(base+'/health')).ok){alive=true;break;}}catch{}
    if(child.exitCode!==null)break;await new Promise(r=>setTimeout(r,120));
  }
  assert.ok(alive,log);
  function token(account,exp=Date.now()+60000){
    const p=Buffer.from(JSON.stringify({acct:account,exp})).toString('base64url');
    return p+'.'+createHmac('sha256',secret).update(p).digest('base64url');
  }
  const get=(p,t)=>fetch(base+p,t?{headers:{Authorization:'Bearer '+t}}:undefined);
  for(const acct of [A,B]){
    const r=await get('/api/wallet-city/report',token(acct));assert.equal(r.status,200);
    assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(await r.json(),report);
  }
  for(const [p,k,status] of [['/api/wallet-city/report',undefined,401],['/api/wallet-city/report',token(C),403],['/api/wallet-city/access',token(C),403],['/api/wallet-city/report',token(A,0),401],['/api/wallet-city/report?token='+token(A),undefined,401],['/api/wallet-city/holders?view=wallet&address='+C,undefined,401],['/api/wallet-city/holders?view=wallet&address='+C,token(C),403],['/api/wallet-city/holders?market=BURN',undefined,401],['/api/wallet-city/holders?market=BURN',token(C),403],['/api/wallet-city/holders?market=BURN',token(A),503],['/private/holders/BURN.json',undefined,404],['/private/wallet-city.json',undefined,404]]){
    const r=await get(p,k);assert.equal(r.status,status,p);const body=await r.text();assert.ok(!body.includes(marker));assert.ok(!body.includes(A)&&!body.includes(B));
  }
  const homepage=await get('/');assert.equal(homepage.status,200);assert.ok(!(await homepage.text()).includes(marker));
  const client=await get('/js/wallet-city-view.mjs');assert.equal(client.status,200);assert.ok(!(await client.text()).includes(marker));
});
