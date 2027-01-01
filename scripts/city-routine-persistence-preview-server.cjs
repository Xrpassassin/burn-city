'use strict';
// Local restart-only fixture. Unlike the normal fresh-directory preview,
// this accepts only an explicitly marked, dedicated temporary test folder.
// Run the same real server and checked-in ECO snapshot on both processes.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
assert.equal(process.env.DRY_RUN,'true');
assert.equal(process.env.BURN_JOB_IN_SERVER,'false');
assert.equal(process.env.XRPL_WSS,'ws://127.0.0.1:1');
assert.ok(process.env.DATA_DIR&&process.env.PORT&&!process.env.FLY_APP_NAME);
const dir=fs.realpathSync(process.env.DATA_DIR);
assert.equal(path.dirname(dir),fs.realpathSync(os.tmpdir()));
assert.match(path.basename(dir),/^aion-routine-restart-[A-Za-z0-9]{6}$/);
assert.equal(fs.readFileSync(path.join(dir,'.isolated-routine-test'),'utf8'),'isolated-aion-routine-restart\n');
Object.assign(process.env,{ECO_NO_WS:'1',AMM_LOCK:'0',MEMES_PROMOTE:'0',MEMES_CIRCLE:'0',LAUNCHPAD_LIVE:'0',LOGOS:'0'});
const Eco=require('../server/eco'),status=Eco.status;
require('../server/memes-promote').start=()=>false;
Eco.start=()=>Eco._boot();Eco.status=()=>({...status(),fixture:'committed-city-snapshot'});
require('../server/server');
