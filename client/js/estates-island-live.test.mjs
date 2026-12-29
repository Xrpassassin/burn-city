import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installEstatesIslandLive, islandMoveDelta, ISLAND_SPAWN } from './estates-island-live.mjs';

assert.equal(typeof installEstatesIslandLive, 'function');
assert.deepEqual(ISLAND_SPAWN,{x:-10,y:0.1,z:188},'arrivals land near the estate-side end of the bridge');
assert(ISLAND_SPAWN.x >= -210 && ISLAND_SPAWN.x <= 0 && ISLAND_SPAWN.z >= 183 && ISLAND_SPAWN.z <= 193,'spawn remains on the traversable connecting deck');
const straight=islandMoveDelta({dt:1/60,yaw:0,moveX:1,moveZ:0},4.5);
const diagonal=islandMoveDelta({dt:1/60,yaw:0,moveX:1,moveZ:1},4.5);
assert(Math.abs(Math.hypot(straight.x,straight.z)-Math.hypot(diagonal.x,diagonal.z))<1e-10,'diagonal travel must not be faster');
const resume=islandMoveDelta({dt:5,yaw:0,moveX:1,moveZ:0},7.2);
assert(Math.hypot(resume.x,resume.z)<=0.720000001,'resume after a background pause must not jump across island');
const idle=islandMoveDelta({dt:1,yaw:0,moveX:0,moveZ:0},7.2);
assert.equal(Math.hypot(idle.x,idle.z),0,'idle input must not drift');

for (const bad of [
  {dt:NaN,yaw:0,moveX:1,moveZ:0},
  {dt:Infinity,yaw:0,moveX:1,moveZ:0},
  {dt:1/60,yaw:NaN,moveX:1,moveZ:0},
  {dt:1/60,yaw:0,moveX:Infinity,moveZ:0},
  {dt:1/60,yaw:0,moveX:1e308,moveZ:1e308}
]) {
  assert.deepEqual(islandMoveDelta(bad,4.5),{x:0,y:0,z:0},'invalid input must not move avatar');
}
assert.deepEqual(islandMoveDelta({dt:1/60,yaw:0,moveX:1,moveZ:0},-1),{x:0,y:0,z:0},'negative speed must not move avatar');

const app = await readFile(new URL('./app.js', import.meta.url), 'utf8');
const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
assert(app.includes("import { installEstatesIslandLive } from './estates-island-live.mjs';"), 'app imports live integration');
assert(app.includes('window.__estatesIslandLive.tick(dt,f,s,run)'), 'live controller is called from explore frame loop');
assert(app.includes('cityGate:ESTATE.islandEntrance'), 'walk-up entry uses the actual Estates sign');
const estate = await readFile(new URL('./estate.js', import.meta.url), 'utf8');
assert(estate.includes("sx.fillText('ENTER HERE'"), 'the city gateway identifies the island entrance');
assert(estate.includes('bridgeStart.clone().addScaledVector(dir,bridgeLength/2)'), 'entry is halfway across the city bridge');
assert(estate.includes('v1:bridgeLength/2+5'), 'city-side walkway reaches the halfway entrance');
{ // distance glitch: the city ground (polygonOffset -2) must never paint over the city-view island disc
  const isl=estate.match(/const islandGround=new THREE\.Mesh\([^;]*polygonOffsetFactor:(-?[\d.]+),polygonOffsetUnits:(-?[\d.]+)/);
  const gnd=app.match(/const groundMat=new THREE\.ShaderMaterial\(\{[^]*?polygonOffsetFactor:(-?[\d.]+),polygonOffsetUnits:(-?[\d.]+)/);
  assert(isl&&gnd, 'island disc and city ground both declare polygon offsets');
  assert(+isl[1] < +gnd[1] && +isl[2] < +gnd[2], 'island disc pulls harder toward the camera than the city ground');
  assert(!/islandGround=new THREE\.Mesh\([^;]*MeshLambertMaterial/.test(estate), 'island disc is lit like the other City props');
}
assert(app.includes('sky.userData.estatesKeep=true'), 'city sky remains visible in Estates');
assert(app.includes('if(es.inCityIsland?.(x,z))return true'), 'the city-view island blocks physical walking entry');
assert(app.includes('if(es&&es.inCityIsland?.(x,z))'), 'switching from flight cannot land on the city-view island');
await import('./estates-arrival.test.mjs');
const live = await readFile(new URL('./estates-island-live.mjs', import.meta.url), 'utf8');
// showPanel binds action.run directly as a click listener. An event passed
// as the destination would leave the arrival curtain up indefinitely.
assert(live.includes("label:'Enter Estates Island',primary:true,run:()=>enterIsland()"), 'gate click enters without a property destination');
assert(live.includes("label:'Retry entry',primary:true,run:typeof destinationPropertyId==='string'?()=>teleportToProperty(destinationPropertyId):()=>enterIsland()"), 'retry preserves only an explicit property destination');
assert(live.includes('exitPressed:edge'), 'keyboard interaction edge reaches the exit-gate controller');
assert(live.includes('Math.hypot(player.pos.x-gate.x,player.pos.z-gate.z)'), 'entry proximity follows the configured sign');
assert(live.includes("await leaseRequest('enter',{clientId})"), 'island activation requests server admission');
assert(live.includes("leaseRequest('heartbeat',{leaseToken:token})"), 'active admission is refreshed');
assert(live.includes("leaseRequest('leave',{leaseToken:token},true)"), 'exit releases the admission');
assert(live.indexOf("await leaseRequest('enter',{clientId})") < live.indexOf('active=true; root.visible=true'), 'the island is revealed only after admission');
assert(live.includes('window.__cityNet?.setPaused(true)'), 'entry pauses city presence');
assert(live.includes('window.__cityNet?.setPaused(false)'), 'exit resumes city presence');
assert(live.includes('connectPresence(leaseToken,admission.instanceId)'), 'admitted visitors connect to island presence');
assert(live.includes("exitButton.addEventListener('click',()=>flightSession?endHelicopterFlight(true):secretSession?leaveSecretInterior():leaveIsland())"), 'return button exits active flight or private room before returning to island');
assert(live.includes("returnToCity(){if(disposed)return false;if(!active)return cancelTrip();leaveIsland();return true;}"), 'explicit city exit remains available regardless of mode');
assert(live.includes("skyline.name='estates-city-horizon'"), 'island has a city-facing horizon');
assert(live.includes('stopPresence();'), 'island presence is closed on release');
assert(live.includes('active=false; root.visible=false; hidePanel(); controllerRef.dispose();'), 'exit hides island and disposes active controller');
assert(live.includes('root.visible = false'), 'island should be hidden in city');
assert(live.includes('active=true; root.visible=true'), 'entering island must reveal scene');
assert(live.includes('enterFromCity(){'), 'city landmark must expose entry action');
assert(app.includes("if(u.kind==='estate' && window.__estatesIslandLive?.enterFromCity)"), 'city Estates landmark routes to island');
assert(!live.includes('active=false; hidePanel(); controller.dispose();'), 'stale controller disposal regression');
assert(live.includes('check purchase availability'), 'home inspection describes availability rather than claiming ownership');
assert(live.includes('Private homes are for their owners and invited guests.'), 'private access is explained without inferring ownership from a catalog record');
assert(live.includes('updateLandmarkInteraction(edge,Boolean(result.property))'), 'public landmark interactions are checked in the live exploration loop');
assert(live.includes('showLandmarkDetails(nearest)'), 'pressing E opens a landmark detail panel');
assert(live.includes('onPreview:itemId=>renderer.previewUpgrade(property.propertyId,itemId)'), 'Tycoon shop has a real in-world 3D preview callback');
assert(live.includes('mountEstateFreeStyle(panel,property.propertyId'), 'estate inspection includes the free home-style picker');
assert(live.includes('void refreshFreeStyles();'), 'shared island periodically refreshes verified free styles');
assert(live.includes('stylePreviewProperty=null;stylePreview=null;applyAppearance()'), 'closing inspection clears local free style preview');
assert(live.includes('renderer.clearUpgradePreview();directoryCleanup?.()'), 'closing property inspection clears all non-owned ghost upgrades');
assert(live.includes('no ownership or transaction is implied'), 'landmark interactions cannot imply ownership or a live transaction');
assert(live.includes('if(property.confirmedInteraction){showLotInspection(property);return;}'), 'E-key interaction opens the lot inspection directly');
assert.equal((live.match(/onPropertyPrompt:property=>\{lastProperty=property;lastLandmarkId=null;showLotPrompt\(property\);\}/g)||[]).length,2,'initial and recreated island controllers share the same lot prompt behavior');
assert.equal((live.match(/if\(event\.confirmedInteraction\)\{leaveIsland\(\);return;\}/g) || []).length, 2, 'both initial and recreated controllers honor confirmed keyboard exit');
assert(app.includes('installEstatesIslandLive({THREE,scene:S,player:P,avatar,camera:C'), 'integration receives real host objects');
assert(sw.includes("'js/estates-island-live.mjs'"), 'service worker precaches live integration');
assert(/const VERSION = 'bc-v\d+-/.test(sw), 'service worker cache version is set');   // exact number moves with every merge
console.log('estates-island-live: host wiring smoke tests passed');

assert(/mountEstatePurchase\(panel,property\.propertyId,\{api:apiBase[,}]/.test(live), 'mapped island lot inspection includes the server-backed purchase panel');

// Exercise the same startup control flow against deferred HTTP read fixtures.
await import('./estates-startup-reads.test.mjs');
