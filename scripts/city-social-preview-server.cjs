'use strict';
// Local-only native test clock seam. The test changes *only the schedule
// minute*, not room time, route validation, positions, revisions, or WebSocket
// authority. A real server and renderer execute the normal production classes.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
assert.equal(process.env.DRY_RUN,'true');
assert.ok(process.env.DATA_DIR&&process.env.PORT&&!process.env.FLY_APP_NAME);
assert.equal(process.env.CITY_SHARED_RESIDENT_SOCIAL,'1');
const file=process.env.SOCIAL_CLOCK_FILE;
assert.ok(file&&path.isAbsolute(file)&&file.startsWith('/tmp/'),'isolated test minute path required');
const social=require('../server/city-resident-social');
const make=social.makeSocialVisit;
social.makeSocialVisit=options=>make({...options,minute:()=>{
  const value=Number(fs.readFileSync(file,'utf8').trim());
  assert.ok(Number.isInteger(value)&&value>=0&&value<1440);
  return value;
}});
require('./city-preview-server.cjs');
