// node server/store.test.js  - save() is atomic + fsynced, keeps a .bak, never leaves a half-written file
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-store-')); process.env.DATA_DIR = dir;
const S = require('./store');
const real = { fsync: fs.fsyncSync, rename: fs.renameSync }, calls = [];
fs.fsyncSync = fd => { calls.push('fsync'); return real.fsync(fd); };
fs.renameSync = (a, b) => { calls.push('rename'); return real.rename(a, b); };
S.save('t.json', { a: 1 }); S.save('t.json', { a: 2, big: 'x'.repeat(300000) });
fs.fsyncSync = real.fsync; fs.renameSync = real.rename;
assert(calls.indexOf('fsync') !== -1 && calls.indexOf('fsync') < calls.indexOf('rename'), 'file is fsynced BEFORE the rename: ' + calls.join(','));
assert.strictEqual(S.load('t.json', null).a, 2); assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 't.json.bak'), 'utf8')).a, 1, '.bak holds the previous good copy');
assert(!fs.existsSync(path.join(dir, 't.json.tmp')), 'no temp file left behind');
// a crash mid-write only ever leaves the .tmp: the live file is untouched and still loads
fs.writeFileSync(path.join(dir, 't.json.tmp'), '{"a":3,"trunc'); assert.strictEqual(S.load('t.json', null).a, 2);
// a throwing write leaves the old file intact
const orig = fs.writeFileSync; fs.writeFileSync = () => { throw new Error('disk full'); };
assert.throws(() => S.save('t.json', { a: 4 }), /disk full/); fs.writeFileSync = orig; assert.strictEqual(S.load('t.json', null).a, 2);
fs.rmSync(dir, { recursive: true, force: true }); console.log('store ok');
