import assert from 'node:assert/strict';
import { once } from 'node:events';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import { test } from 'node:test';
import { createHomefrontWar } from '../server/homefront-war.js';

// Use Node's HTTP serializer over an in-memory stream. No listener or save timer.
for (const [method, path, status, action] of [
  ['GET', 'state?owner=pilot', 200],
  ['POST', 'action', 200, { type: 'load_crate', kind: 'shell' }],
  ['POST', 'action', 400, { type: 'unknown' }],
  ['POST', 'action', 429, { type: 'load_crate' }],
  ['GET', 'unknown', 404],
  ['GET', 'action', 404],
  ['POST', 'state', 404],
]) test(method + ' ' + path + ' ' + status, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const war = createHomefrontWar({ dataDir: import.meta.filename }); // file, never a save directory
  const initial = [...war.getState().truck.crates];
  let wire = '', reads = 0, gates = 0;
  const socket = new Duplex({
    read() {},
    write(chunk, enc, cb) { wire += chunk.toString(); cb(); },
  });
  t.after(() => socket.destroy());
  const req = new IncomingMessage(socket);
  req.method = method;
  req.url = '/api/homefront/war/' + path;
  req.httpVersionMajor = req.httpVersionMinor = 1;
  req.push(JSON.stringify(action) ?? '');
  req.push(null);
  req.complete = true;
  const res = new ServerResponse(req);
  res.assignSocket(socket);
  const finished = once(res, 'finish');
  // Like server.js, json sends the response and returns undefined.
  const json = (out, code, data) => {
    const payload = JSON.stringify(data);
    out.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) });
    out.end(payload);
  };
  const handled = await war.handleHttp(req, res, new URL(req.url, 'http://localhost'), {
    json, ip: 'local',
    gate(...args) {
      gates++;
      assert.deepEqual(args, ['hf-war:local', 120, 60000]);
      return status === 429;
    },
    async body() {
      reads++;
      let raw = '';
      for await (const chunk of req) raw += chunk;
      return JSON.parse(raw);
    },
  });
  if (!handled) json(res, 404, { error: 'not_found' });
  await finished;
  assert.equal(handled, status !== 404);
  assert.equal(gates, Number(path === 'action' && method === 'POST'));
  assert.equal(reads, Number(method === 'POST' && [200, 400].includes(status)));
  assert.equal(wire.match(/HTTP\/1\.1 /g)?.length, 1);
  assert(wire.startsWith('HTTP/1.1 ' + status + ' '));
  const data = JSON.parse(wire.split('\r\n\r\n')[1]);
  if (status === 200 && method === 'GET') assert.equal(data.settlement.owner, 'pilot');
  else if (status === 200) {
    assert.equal(data.ok, true);
    assert.deepEqual(data.truck.crates, [...initial, 'shell']);
  } else if (status === 400) assert.deepEqual(data, { ok: false, error: 'unknown_action' });
  else assert.deepEqual(data, { error: status === 429 ? 'slow_down' : 'not_found' });
});
