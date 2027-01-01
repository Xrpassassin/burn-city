'use strict';
// No keys, transaction service, or write calls. Default verified mainnet read endpoint only.
const {execFileSync}=require('node:child_process');
const {readBurnPlan}=require('../server/estate-black-kyc3-burn-plan');
readBurnPlan(async (method,params)=>{
 const args=['--fail','--silent','--show-error','--retry','2','--max-time','12','-H','Content-Type: application/json','-d',JSON.stringify({method,params:[params]}),'https://xrplcluster.com'];
 const r=JSON.parse(execFileSync('curl',args,{encoding:'utf8',maxBuffer:8*1024*1024})).result;
 if(r?.status!=='success'&&r?.error)throw Error('xrpl_'+r.error);
 return r;
}).then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(e.message);process.exitCode=1;});
