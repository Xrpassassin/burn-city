'use strict';
const {test} = require('node:test');
const {strict:assert} = require('node:assert');
const {publicModes,handlePublicModeGate} = require('../server/public-mode-gates');
const production = {FLY_APP_NAME:'burn-city-game'};
function request(path, modes=publicModes(production), method='GET') {
  const req={method}, out={};
  const res={writeHead(status,headers){Object.assign(out,{status,headers});},end(body){out.body=body;}};
  const json=(_,status,body)=>Object.assign(out,{status,body});
  out.handled=handlePublicModeGate({req,res,url:new URL(path,'http://test'),json,headers:{},modes});
  return out;
}
test('reopen either game independently without touching developer defaults',()=>{
  assert.deepEqual(publicModes(production),{homefront:false,blacktide:false,'eternal-grind':false});
  assert.deepEqual(publicModes({}),{homefront:true,blacktide:true,'eternal-grind':true});
  assert.deepEqual(publicModes({...production,HOMEFRONT_PUBLIC:'1'}),{homefront:true,blacktide:false,'eternal-grind':false});
  assert.deepEqual(publicModes({...production,BLACKTIDE_PUBLIC:'1'}),{homefront:false,blacktide:true,'eternal-grind':false});
  assert.deepEqual(request('/api/experience-availability').body,{homefront:false,blacktide:false,'eternal-grind':false});
});
test('direct and encoded game pages are paused even with an existing entry link',()=>{
  for(const p of ['/arena/homefront.html?from=city','/arena/%68omefront.html','/arena/x%2f..%2fhomefront.html','/blacktide','/blacktide/','/blacktide/index.html']){
    const out=request(p);assert.equal(out.status,503,p);assert.equal(out.headers['cache-control'],'no-store');assert.match(out.body,/Return to BURN City/);
  }
  assert.equal(request('/blacktide/',undefined,'HEAD').body,undefined);
});
test('blocks authenticated and guest game routes without blocking Roost, training, or Zombies',()=>{
  for(const p of ['/api/homefront','/api/homefront/guest/start','/api/homefront/world/move-input','/api/bt/world','/api/bt/buy']){
    const out=request(p,undefined,'POST');assert.equal(out.status,503,p);assert.equal(out.body.error,'mode_paused');
  }
  for(const p of ['/','/health','/api/roost-flock','/api/roost-feed','/arena/?mode=zombie','/arena/flight-lobby.html','/arena/homefront-credits.html','/js/chicken-run.mjs','/undercroft/','/api/space/gof']){
    assert.equal(request(p).handled,false,p);
  }
});

test('production pauses direct Eternal Grind entry without deleting it',()=>{
 assert.equal(request('/dungeon/').status,503);
 assert.equal(request('/dungeon/index.html').status,503);
 assert.equal(request('/dungeon/',publicModes({...production,ETERNAL_GRIND_PUBLIC:'1'})).handled,false);
});
