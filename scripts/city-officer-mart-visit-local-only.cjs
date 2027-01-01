'use strict';
// Test-only fail-closed egress guard for the local native mart proof. The
// existing preview already freezes ECO; its market-hologram kill switch is
// also required because local browser endpoints can proxy external data.
// Never load this file in ordinary or production server startup.
const assert=require('node:assert/strict');
assert.equal(process.env.DRY_RUN,'true');
assert.equal(process.env.BURN_JOB_IN_SERVER,'false');
assert.equal(process.env.MARKET_HOLOGRAM,'0');
assert.equal(process.env.XRPL_WSS,'ws://127.0.0.1:1');
assert.ok(process.env.DATA_DIR&&process.env.PORT&&!process.env.FLY_APP_NAME);
const loopback=new Set(['127.0.0.1','localhost','::1','[::1]']);
function deny(kind){
 process.stderr.write('[mart-preview] forbidden non-loopback '+kind+'; exiting before network I/O\n');
 process.exit(86);
}
function urlCheck(raw,kind){
 let u;try{u=new URL(raw);}catch{deny(kind);}
 if(!['http:','https:'].includes(u.protocol)||!loopback.has(u.hostname)||u.username||u.password)deny(kind);
}
function optsCheck(opts,kind){
 if(opts?.socketPath)deny(kind);
 const host=opts?.hostname??opts?.host??'localhost';
 // Node request options can be a hostname or host:port.
 if(typeof host!=='string'||!loopback.has(host)&&!loopback.has(host.replace(/:\d+$/,'')))deny(kind);
}
const realFetch=global.fetch;
global.fetch=function(input,options){
 urlCheck(typeof input==='string'||input instanceof URL?input:input?.url,'fetch');
 // A local redirect must not open a new unsolicited destination internally.
 return realFetch.call(this,input,{...options,redirect:'error'});
};
for(const name of ['node:http','node:https']){
 const mod=require(name);
 for(const op of ['request','get']){
  const original=mod[op];
  mod[op]=function(input,...args){
   if(typeof input==='string'||input instanceof URL){urlCheck(input,name+'.'+op);if(args[0]&&typeof args[0]==='object')optsCheck(args[0],name+'.'+op);}
   else optsCheck(input,name+'.'+op);
   return original.call(this,input,...args);
  };
 }
}
console.log('[mart-preview] egress guard active: loopback only, external chart disabled');
