import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createSpaceGof } from './space-gof.mjs';
import { CAP, capitalPose, newBattle } from '../client/space/capital-core.mjs';
import { CINDER_BEATS, CINDER_CYCLE, CINDER_PREVIEW_RATE, cinderLanes, cinderSample, cinderScene } from '../client/js/cinder-batteries-core.mjs';

test('a shared arcade outcome follows the token burn rate, with no changes to battle state', () => {
  const at = Date.UTC(2026, 11, 11, 21);
  const battle = Object.freeze(newBattle('burn-drift', 'league', at));
  const scene = { ...cinderScene(battle, at, CAP.idleMs), lanes: [{ name: 'BURN', rate: CINDER_PREVIEW_RATE }] };
  assert.equal(scene.lanes[0].rate, 966364);
  assert.equal(cinderSample(scene, at), null);
  assert.equal(cinderSample(scene, scene.until), null);
  let cleared = 0, n = 0;
  for (let round = 0; round < 20000; round++) {
    for (const start of CINDER_BEATS) {
      const t = at + round * CINDER_CYCLE + start + 1;
      const cue = { ...scene, until: t + 100 };
      const viewport1 = cinderSample(cue, t), viewport2 = cinderSample(cue, t + 40);
      assert.equal(viewport1.cleared, viewport2.cleared);
      assert.equal(viewport1.index, viewport2.index);
      assert.equal(cinderSample({ ...cue, lanes: [{ name:'IMM',rate:0 }] }, t).cleared, false);
      assert.equal(cinderSample({ ...cue, lanes: [{ name:'XRPyro',rate:1000000 }] }, t).cleared, true);
      if (viewport1.cleared) cleared++;
      n++;
    }
  }
  assert.ok(Math.abs(cleared / n - CINDER_PREVIEW_RATE / 1e6) < .004);
  assert.equal(cinderScene({ ...battle, s: 'burn-moon' }, at, CAP.idleMs), null);
  assert.equal(cinderScene({ ...battle, ph: 'down' }, at, CAP.idleMs), null);
  assert.equal(cinderScene(battle, at + CAP.idleMs, CAP.idleMs), null);
});

test('pilots and street guests get the same small cue; closed and expired never write', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cinder-')), file = join(dir, 'space-gof.json');
  let t = Date.UTC(2026, 11, 11, 21);
  const raw = JSON.stringify({ players: {}, cap: { b: { 'burn-drift': newBattle('burn-drift', 'league', t) } } });
  writeFileSync(file, raw);
  const burn = {
    issuer: 'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd', currency:'4255524E00000000000000000000000000000000', issuer_keys_disabled:true,
    supply_reconciliation:{ token_key:'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd-4255524E00000000000000000000000000000000',
      status:'verified', method:'fixed_issuance_supply_v1', issued:'1000000000000000', t_ms:t, ledger_index:108923136, ledger_hash:'A'.repeat(64),
      evidence:{issuer_verified:true,launch_supply_verified:true,escrow_reconciled:true,no_excluded_wallets:true},burned_pct:96.6364 },
  };
  const imm = {
    issuer:'rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP',currency:'IMM',issuer_keys_disabled:true,
    supply_reconciliation:{ token:'IMM',issuer:'rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP',currency:'IMM',status:'verified',
      method:'verified_launch_vs_outstanding_v1',ledger_index:108923136,t_ms:t,ledger_hash:'A'.repeat(64),
      launch_ledger:98700012,issuance_hash:'B'.repeat(64),removed_pct:12.5 },
  };
  assert.deepEqual(cinderLanes({BURN:burn,IMM:imm,XRPyro:{...imm,issuer_keys_disabled:false}},t).map(a=>[a.name,a.rate]),
    [['BURN',966364],['IMM',125000]]);
  assert.deepEqual(cinderLanes({IMM:{...imm,issuer_keys_disabled:false},UNKNOWN:burn},t),[]);
  assert.deepEqual(cinderLanes({BURN:burn},t+6*3600e3+1),[]);
  const g = createSpaceGof({ file, now: () => t, cinderSupply: () => ({BURN:burn,IMM:imm}) });
  const prev = Object.fromEntries(['SPACE_GOF','SPACE_WAR','SPACE_CAPSHIPS','SPACE_CINDER_SHOW'].map(k => [k, process.env[k]]));
  const read = async (method, guest) => {
    const result={};
    await g.handle({ method, headers: { 'x-bc-guest': guest } }, result, new URL('http://local/api/space/gof/cinder'), {
      json: (res, code, payload) => Object.assign(res, { code, payload }),
      who: () => assert.fail('cue must not load identity'), body: () => assert.fail('cue must not decode body'),
    });
    return result;
  };
  try {
    for (const k of ['SPACE_GOF','SPACE_WAR','SPACE_CAPSHIPS','SPACE_CINDER_SHOW']) process.env[k]='1';
    const street=await read('GET','street42'), orbit=await read('GET','orbit42');
    assert.equal(street.code, 200);
    assert.deepEqual(street, orbit);
    assert.deepEqual(Object.keys(street.payload.scene).sort(), ['at','id','lanes','until']);
    assert.equal(street.payload.scene.lanes[0].rate, 966364);
    assert.equal(cinderSample(street.payload.scene,t+1700).district,'BURN');
    assert.equal(cinderSample(street.payload.scene,t+4300).district,'IMM');
    burn.supply_reconciliation.burned_pct=95;
    assert.equal((await read('GET','street42')).payload.scene.lanes[0].rate,966364,'lock evidence for a visual wave');
    t += CINDER_CYCLE;
    assert.equal((await read('GET','street42')).payload.scene.lanes[0].rate,950000,'new wave may use refreshed evidence');
    assert.equal((await read('POST','street42')).code, 405);
    process.env.SPACE_CINDER_SHOW='0';
    assert.equal((await read('GET','street42')).payload.scene, null);
    process.env.SPACE_CINDER_SHOW='1';
    t += CAP.idleMs;
    assert.equal((await read('GET','street42')).payload.scene, null);
    g.flush();
    assert.equal(readFileSync(file,'utf8'),raw);
  } finally {
    for (const [k,v] of Object.entries(prev)) if (v===undefined) delete process.env[k]; else process.env[k]=v;
    rmSync(dir,{recursive:true,force:true});
  }
});

test('active Iron Drift pilots share one safe debris result with both views and late arrivals', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cinder-shared-')), file = join(dir, 'space-gof.json');
  const at = Date.UTC(2026, 11, 11, 21);
  let t = at;
  writeFileSync(file, JSON.stringify({ players: {}, cap: { b: { 'burn-drift': newBattle('burn-drift', 'league', at) } } }));
  const burn = {
    issuer:'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd',currency:'4255524E00000000000000000000000000000000',issuer_keys_disabled:true,
    supply_reconciliation:{token_key:'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd-4255524E00000000000000000000000000000000',
      status:'verified',method:'fixed_issuance_supply_v1',issued:'1000000000000000',t_ms:at,ledger_index:108923136,ledger_hash:'A'.repeat(64),
      evidence:{issuer_verified:true,launch_supply_verified:true,escrow_reconciled:true,no_excluded_wallets:true},burned_pct:96.6364},
  };
  const env = ['SPACE_GOF','SPACE_WAR','SPACE_CAPSHIPS','SPACE_CINDER_SHOW','SPACE_CINDER_SHARED_ASSIST'];
  const prev = Object.fromEntries(env.map(k => [k, process.env[k]]));
  try {
    for (const k of env) process.env[k]='1';
    const g = createSpaceGof({file, now:() => t, cinderSupply:() => ({BURN:burn})});
    const call = async (guest, payload) => {
      const res={};
      await g.handle({method:payload?'POST':'GET',headers:{'x-bc-guest':guest}}, res,
        new URL('http://local/api/space/gof'+(payload?'':'/cinder')), {
          json:(r,code,data)=>Object.assign(r,{code,...data}), body:async()=>payload, who:()=>null, ip:'local-test',
        });
      return res;
    };
    const sync = {op:'war-cap',sector:'burn-drift',...capitalPose('burn-drift')};
    const pilot='active-pilot', wing='wing-pilot', guest='watch-guest';
    assert.equal((await call(pilot,sync)).ok,true);
    assert.equal((await call(wing,sync)).ok,true);
    const before=g.tagOf({guest:pilot});
    const start=(await call(guest)).scene;
    const assist={op:'cinder-assist',id:start.id,round:start.assistRound};
    assert.equal((await call(guest,assist)).reason,'join_battle');
    assert.equal((await call(pilot,{...assist,round:1})).reason,'wave_unavailable');
    process.env.SPACE_CINDER_SHARED_ASSIST='0';
    assert.equal((await call(pilot,assist)).reason,'wave_unavailable');
    process.env.SPACE_CINDER_SHARED_ASSIST='1';
    const results=await Promise.all([call(pilot,assist),call(wing,assist)]);
    assert.equal(results.filter(r=>r.ok).length,1);
    assert.equal(results.find(r=>!r.ok).reason,'already_queued');
    const queued=results.find(r=>r.ok).scene;
    assert.equal(queued.assistBeat,2,'skip barrage and leave time for the warning');
    t=at+CINDER_BEATS[2]+500;
    const street=(await call(guest)).scene, orbit=(await call(pilot)).scene, late=(await call('late-guest')).scene;
    assert.deepEqual(street,orbit); assert.deepEqual(orbit,late);
    assert.equal(cinderSample(street,t).guided,true);
    assert.equal(cinderSample(street,at+CINDER_BEATS[1]+500).guided,undefined,'barrage untouched');
    assert.equal(cinderSample(street,t).cleared,cinderSample(start,t).cleared,'baseline verified odds remain unchanged');
    assert.equal(g.tagOf({guest:pilot}),before);
    t=at+CINDER_CYCLE+1;
    assert.equal((await call(guest)).scene.assistBeat,null);
    assert.equal((await call(pilot,{...assist,round:1})).reason,'join_battle','stale participant cannot vote');
    await call(pilot,sync);
    t+=6800;
    assert.equal((await call(pilot,{...sync,x:1e8})).reason,'too_far');
    assert.equal((await call(pilot,{...assist,round:1})).reason,'join_battle','rejected sync never refreshes eligibility');
    g.flush();
    assert.ok(!readFileSync(file,'utf8').includes('assistBeat'),'no new persistent state');
  } finally {
    for (const [k,v] of Object.entries(prev)) if (v===undefined) delete process.env[k]; else process.env[k]=v;
    rmSync(dir,{recursive:true,force:true});
  }
});
