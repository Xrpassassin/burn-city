import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, pickTarget, run } from '../scripts/release-promote.mjs';

const cr = (name, status = 'completed', conclusion = 'success', extra = {}) => ({ name, status, conclusion: status === 'completed' ? conclusion : null, ...extra });

test('classify: Vercel and this job are ignored, red/pending detected', () => {
  assert.equal(classify([cr('a'), cr('b', 'completed', 'skipped'), cr('Vercel', 'completed', 'failure')]).state, 'green');
  assert.equal(classify([cr('a'), cr('x', 'completed', 'failure')]).state, 'red');
  assert.equal(classify([cr('a'), cr('x', 'completed', 'cancelled')]).state, 'red');
  assert.equal(classify([cr('a'), cr('x', 'in_progress')]).state, 'pending');
  assert.equal(classify([cr('release-promote', 'in_progress'), cr('a')]).state, 'green');
  assert.equal(classify([cr('deploy', 'in_progress', null, { app: { slug: 'vercel' } })]).state, 'none');
  assert.equal(classify([cr('own', 'in_progress', null, { details_url: 'https://github.com/o/r/actions/runs/777/job/1' })], { runId: '777' }).state, 'none');
  assert.equal(classify([]).state, 'none');
  assert.equal(classify([cr('x', 'completed', 'failure'), cr('y', 'in_progress')]).state, 'red', 'red wins over pending');
});

test('pickTarget: newest green ahead of release; never goes back', () => {
  assert.equal(pickTarget([{ sha: 'c', state: 'pending' }, { sha: 'b', state: 'green' }, { sha: 'a', state: 'release' }], 'a'), 'b');
  assert.equal(pickTarget([{ sha: 'c', state: 'red' }, { sha: 'b', state: 'red' }, { sha: 'a', state: 'release' }], 'a'), null);
  assert.equal(pickTarget([{ sha: 'c', state: 'green' }, { sha: 'b', state: 'release' }], 'b'), 'c');
  assert.equal(pickTarget([{ sha: 'a', state: 'release' }], 'a'), null);
});

function fakeGitHub({ commits, runs, release, ancestor = true }) {
  const calls = [];
  const f = async (url, init = {}) => {
    const p = url.replace('https://api.github.com/repos/o/r', ''), m = init.method || 'GET'; calls.push(m + ' ' + p);
    const J = (s, b) => ({ status: s, text: async () => JSON.stringify(b) });
    if (p.startsWith('/commits?')) return J(200, commits.map(sha => ({ sha, commit: { committer: { date: '2020-01-01T00:00:00Z' } } })));
    let mm;
    if ((mm = p.match(/^\/commits\/(\w+)\/check-runs/))) { const r = runs[mm[1]] || []; return J(200, { total_count: r.length, check_runs: r }); }
    if (p === '/git/ref/heads/release') return release.sha ? J(200, { object: { sha: release.sha } }) : J(404, {});
    if (p.startsWith('/compare/')) return J(200, { status: ancestor ? 'ahead' : 'diverged' });
    if (m === 'PATCH' && p === '/git/refs/heads/release') { const b = JSON.parse(init.body); assert.equal(b.force, false, 'never force'); release.sha = b.sha; return J(200, {}); }
    if (m === 'POST' && p === '/git/refs') { release.sha = JSON.parse(init.body).sha; return J(201, {}); }
    throw Error('unexpected ' + m + ' ' + p);
  };
  return { f, calls };
}
const env = { GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', RELEASE_WAIT_MIN: '0' }, quiet = () => {};

test('run: promotes newest green, skips red head, never force', async () => {
  const release = { sha: 'a1' };
  const g = fakeGitHub({ commits: ['c3', 'c2', 'c1', 'a1'], release, runs: { c3: [cr('t', 'completed', 'failure')], c2: [cr('t'), cr('Vercel', 'completed', 'failure')], c1: [cr('t')] } });
  const r = await run({ fetchImpl: g.f, env, log: quiet, now: () => Date.now() });
  assert.equal(r.moved, 'c2'); assert.equal(release.sha, 'c2'); assert.equal(r.headState, 'red');
});

test('run: creates release on first run; does nothing when already current; refuses non-fast-forward', async () => {
  let release = { sha: null };
  let g = fakeGitHub({ commits: ['c2', 'c1'], release, runs: { c2: [cr('t')], c1: [cr('t')] } });
  assert.equal((await run({ fetchImpl: g.f, env, log: quiet })).moved, 'c2'); assert.equal(release.sha, 'c2');
  g = fakeGitHub({ commits: ['c2', 'c1'], release, runs: { c2: [cr('t')] } });
  assert.equal((await run({ fetchImpl: g.f, env, log: quiet })).moved, null);
  release = { sha: 'zz' }; g = fakeGitHub({ commits: ['c2', 'c1'], release, runs: { c2: [cr('t')] }, ancestor: false });
  assert.equal((await run({ fetchImpl: g.f, env, log: quiet })).moved, null); assert.equal(release.sha, 'zz');
});

test('run: waits for a pending head, then promotes it', async () => {
  const release = { sha: 'a1' }, runs = { c2: [cr('t', 'in_progress')], c1: [cr('t')] };
  const g = fakeGitHub({ commits: ['c2', 'c1', 'a1'], release, runs });
  let t = 0, slept = 0;
  const r = await run({ fetchImpl: g.f, env: { ...env, RELEASE_WAIT_MIN: '30' }, log: quiet, now: () => t, sleep: async ms => { slept++; t += ms; if (slept === 2) runs.c2 = [cr('t')]; } });
  assert.equal(r.moved, 'c2'); assert.equal(release.sha, 'c2'); assert.ok(slept >= 2);
});

test('run: keeps waiting for an older pending commit even when the newest one is red', async () => {
  const release = { sha: 'a1' }, runs = { c2: [cr('t', 'completed', 'failure')], c1: [cr('t', 'in_progress')] };
  const g = fakeGitHub({ commits: ['c2', 'c1', 'a1'], release, runs });
  let t = 0, slept = 0;
  const r = await run({ fetchImpl: g.f, env: { ...env, RELEASE_WAIT_MIN: '30' }, log: quiet, now: () => t, sleep: async ms => { slept++; t += ms; if (slept === 2) runs.c1 = [cr('t')]; } });
  assert.equal(r.moved, 'c1'); assert.equal(release.sha, 'c1'); assert.ok(slept >= 2);
});
