import assert from 'node:assert/strict';
import {test} from 'node:test';
import {probeJoey} from './connection.mjs';
const address='rLNaPoKeeBjZe2qs6x52yVPZpZ8td4dc6w';
const injected=request=>({request,on(){}});
test('explicit connection requests no signature and returns only the public address',async()=>{
 const calls=[];
 const joey=injected(async input=>(calls.push(input),{accounts:[{address}],chain:'xrpl:0',networkId:0}));
 assert.deepEqual(await probeJoey({xrpl:{joey}}),{status:'connected',address});
 assert.deepEqual(calls,[{method:'connect',params:{name:'BURN City local connection test',chain:'xrpl:0'}}]);
});
test('prefers the typed connection and distinguishes cancel, missing, and empty',async()=>{
 const joey=injected(()=>assert.fail('generic method should not be called'));
 joey.connect=async()=>{throw {code:4001}};
 assert.deepEqual(await probeJoey({joey}),{status:'cancelled'});
 assert.deepEqual(await probeJoey({}),{status:'missing'});
 joey.connect=async()=>({accounts:[]});
 assert.deepEqual(await probeJoey({joey}),{status:'no-account'});
});
test('fails closed on wrong or inconsistent network, or malformed address',async()=>{
 for(const result of [{chain:'xrpl:1',accounts:[address]},
   {chain:'xrpl:0',networkId:1,accounts:[address]}, {accounts:[address]}]) {
  assert.deepEqual(await probeJoey({joey:injected(async()=>result)}),{status:'wrong-network'});
 }
 assert.deepEqual(await probeJoey({joey:injected(async()=>({accounts:['not an address'],chain:'xrpl:0'}))}),{status:'no-account'});
});
