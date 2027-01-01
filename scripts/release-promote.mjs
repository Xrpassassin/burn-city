// Green-only deploys: fast-forward the 'release' branch to the newest main commit whose CI is finished and green.
// The game server (scripts/boot.sh) follows 'release', so a merge that breaks CI never goes live.
//   - a commit is GREEN when it has >= 1 check run, none is pending, and every one concluded success/neutral/skipped
//   - Vercel (it fails on main too) and this job itself are ignored
//   - only ever fast-forwards (never force): if release is not an ancestor of the target nothing is moved
//   - newest-first: if the newest main commit is still running, an older green commit that is ahead of release is promoted now
//     and the job keeps waiting (up to RELEASE_WAIT_MIN minutes) for the newest one
// Env: GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID, RELEASE_BRANCH (release), MAIN_BRANCH (main), RELEASE_WAIT_MIN (0), RELEASE_DRY_RUN
import { pathToFileURL } from 'node:url';

export const OK = new Set(['success', 'neutral', 'skipped']);
export const IGNORED_NAME = /vercel|^release-promote$/i;

// runs: GitHub check_run objects for ONE commit -> { state: 'green' | 'red' | 'pending' | 'none', total, red: [names], pending: [names] }
export function classify(runs, { runId = '', ignore = IGNORED_NAME } = {}) {
  const used = runs.filter(r => !(ignore.test(r.name || '') || ignore.test(r.app?.slug || '') || (runId && String(r.details_url || '').includes('/actions/runs/' + runId + '/'))));
  const pending = used.filter(r => r.status !== 'completed').map(r => r.name);
  const red = used.filter(r => r.status === 'completed' && !OK.has(r.conclusion)).map(r => r.name);
  const state = !used.length ? 'none' : red.length ? 'red' : pending.length ? 'pending' : 'green';
  return { state, total: used.length, red, pending };
}

// commits: newest first, [{ sha, state, ageMin }]; releaseIdx: index of the current release commit in the list (or -1 = older / unknown)
export function pickTarget(commits, releaseSha) {
  for (const c of commits) { if (c.sha === releaseSha) return null; if (c.state === 'green') return c.sha; }
  return null;
}

export async function run({ fetchImpl = fetch, env = process.env, sleep = ms => new Promise(r => setTimeout(r, ms)), now = () => Date.now(), log = console.log } = {}) {
  const repo = env.GITHUB_REPOSITORY, main = env.MAIN_BRANCH || 'main', rel = env.RELEASE_BRANCH || 'release', dry = !!env.RELEASE_DRY_RUN;
  const deadline = now() + (+env.RELEASE_WAIT_MIN || 0) * 60000;
  const api = async (path, init = {}) => {
    const r = await fetchImpl('https://api.github.com/repos/' + repo + path, { ...init, headers: { accept: 'application/vnd.github+json', authorization: 'Bearer ' + env.GITHUB_TOKEN, 'x-github-api-version': '2022-11-28', 'content-type': 'application/json', ...(init.headers || {}) } });
    const text = await r.text(); let body; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    return { status: r.status, body };
  };
  const checkRuns = async sha => { const all = []; for (let page = 1; page <= 10; page++) { const r = await api('/commits/' + sha + '/check-runs?per_page=100&page=' + page); if (r.status !== 200) throw Error('check-runs ' + r.status); all.push(...r.body.check_runs); if (all.length >= r.body.total_count) break; } return all; };
  let moved = null;
  for (;;) {
    const cl = await api('/commits?sha=' + main + '&per_page=12'); if (cl.status !== 200) throw Error('commits ' + cl.status);
    const rr = await api('/git/ref/heads/' + rel); const releaseSha = rr.status === 200 ? rr.body.object.sha : null;
    const commits = [];
    for (const c of cl.body) {
      if (c.sha === releaseSha) { commits.push({ sha: c.sha, state: 'release' }); break; }
      const k = classify(await checkRuns(c.sha), { runId: env.GITHUB_RUN_ID });
      const ageMin = (now() - Date.parse(c.commit?.committer?.date || 0)) / 60000;
      if (k.state === 'none' && ageMin < 5) k.state = 'pending';   // check runs not created yet
      commits.push({ sha: c.sha, state: k.state, red: k.red, pending: k.pending });
    }
    log('main:', commits.map(c => c.sha.slice(0, 7) + '=' + c.state).join(' '), '| release:', releaseSha ? releaseSha.slice(0, 7) : '(none)');
    let target = pickTarget(commits, releaseSha);
    if (!target && !releaseSha) target = commits.find(c => c.state === 'green')?.sha || null;   // first ever promotion
    if (target && target !== releaseSha) {
      let ff = true;
      if (releaseSha) { const cmp = await api('/compare/' + releaseSha + '...' + target); ff = cmp.status === 200 && ['ahead', 'identical'].includes(cmp.body.status); }
      if (!ff) log('release is not an ancestor of', target.slice(0, 7), '- not moving it');
      else if (dry) log('[dry-run] would move', rel, '->', target.slice(0, 7));
      else {
        const w = releaseSha ? await api('/git/refs/heads/' + rel, { method: 'PATCH', body: JSON.stringify({ sha: target, force: false }) }) : await api('/git/refs', { method: 'POST', body: JSON.stringify({ ref: 'refs/heads/' + rel, sha: target }) });
        if (w.status !== 200 && w.status !== 201) throw Error('update ref ' + w.status + ' ' + JSON.stringify(w.body).slice(0, 200));
        moved = target; log('release ->', target); 
      }
    }
    const head = commits[0], waiting = commits.some(c => c.state === 'pending');   // any commit ahead of release still running
    if (waiting && now() < deadline) { await sleep(60000); continue; }
    if (head.state === 'red') log('newest main commit is red:', (head.red || []).join(', '));
    return { moved, head: head.sha, headState: head.state };
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) run().then(r => { console.log(JSON.stringify(r)); }).catch(e => { console.error('release-promote failed:', e.message); process.exit(1); });
