'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
assert.equal(process.env.DRY_RUN,'true','isolated dry-run only');
assert.ok(process.env.DATA_DIR&&process.env.PORT&&!process.env.FLY_APP_NAME,'fresh local server only');
assert.deepEqual(fs.readdirSync(process.env.DATA_DIR),[],'fresh DB only');
assert.equal(process.env.BURN_JOB_IN_SERVER,'false');
assert.equal(process.env.XRPL_WSS,'ws://127.0.0.1:1');
for(const key of ['TREASURY_SEED','XAMAN_API_KEY','XAMAN_API_SECRET','XUMM_API_KEY','XUMM_API_SECRET'])
 assert.ok(!process.env[key],key+' not permitted in this fixture');
Object.assign(process.env,{ECO_NO_WS:'1',AMM_LOCK:'0',MEMES_PROMOTE:'0',MEMES_CIRCLE:'0',LAUNCHPAD_LIVE:'0',LOGOS:'0',
 REQUEST_AUDIT:'0',WALLET_CITY_AUTO_REFRESH:'0'});
const Eco=require('../server/eco');
require('../server/memes-promote').start=()=>false;
const status=Eco.status;
Eco.start=()=>Eco._boot();
Eco.status=()=>({...status(),fixture:'committed-city-snapshot'});
// Same gameplay default identity as fly.toml; actual payment dry mode,
// committed data and isolated DB remain set. Existing citywide flags are
// explicit in this local fixture because actual dry-run must not admit them
// solely from a spoofed app name. No resident/routine/civic flags are set here.
process.env.FLY_APP_NAME='burn-city-game';
require('../server/server');
