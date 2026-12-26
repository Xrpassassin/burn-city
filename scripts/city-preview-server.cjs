'use strict';
// CI-only launch of the actual local multiplayer server against the checked-in
// ECO snapshot. Geometry-dependent browser tests must not race public price,
// discovery, or promotion updates. Production still runs the normal server.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
assert.equal(process.env.DRY_RUN, 'true', 'preview requires dry-run');
assert.ok(process.env.DATA_DIR && process.env.PORT && !process.env.FLY_APP_NAME,
  'preview requires isolated local server');
assert.deepEqual(fs.readdirSync(process.env.DATA_DIR), [], 'preview requires fresh empty data directory');
assert.equal(process.env.BURN_JOB_IN_SERVER, 'false');
assert.equal(process.env.XRPL_WSS, 'ws://127.0.0.1:1');
// These existing kill switches avoid external refreshes while exercising the
// real server, routes, WebSockets, blockers, and gameplay authorities unchanged.
Object.assign(process.env, {
  ECO_NO_WS: '1', AMM_LOCK: '0', MEMES_PROMOTE: '0', MEMES_CIRCLE: '0',
  LAUNCHPAD_LIVE: '0', LOGOS: '0',
});
const Eco = require('../server/eco');
// The disabled promo startup still calls applyPromoted([]), which recomputes
// the unvalidated snapshot in a microtask. Skip startup itself in this fixture.
require('../server/memes-promote').start = () => false;
const status = Eco.status;
Eco.start = () => Eco._boot();
Eco.status = () => ({ ...status(), fixture: 'committed-city-snapshot' });
require('../server/server');
