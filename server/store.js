// Tiny append-only JSON store (swap for SQLite/Redis if you scale). Survives restarts on a volume.
const fs = require('fs'), path = require('path'), C = require('./config');
fs.mkdirSync(C.DATA_DIR, { recursive: true });
const f = n => path.join(C.DATA_DIR, n);
function load(n, d) {
  const p = f(n); let raw;
  try { raw = fs.readFileSync(p, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return d; console.error('[store] cannot read', n, e.message); raw = null; }
  if (raw !== null) { try { return JSON.parse(raw); } catch { console.error('[store] CORRUPT', n); } }
  try { const v = JSON.parse(fs.readFileSync(p + '.bak', 'utf8')); console.error('[store] recovered', n, 'from .bak'); return v; } catch {}
  // unrecoverable: keep the bad file for inspection and pause payouts so counters can't silently reset
  try { if (raw !== null) fs.renameSync(p, p + '.corrupt-' + Date.now()); if (n !== 'pause.json') fs.writeFileSync(f('pause.json'), JSON.stringify({ paused: true, reason: 'store_corrupt:' + n, t: Date.now() })); } catch {}
  console.error('[store] UNRECOVERABLE', n, '- payouts paused');
  return d;
}
// Atomic + durable: write a temp file, fsync it, rename over the target, then fsync the directory so the rename itself
// survives a crash/power loss. A reader (or a crash) never sees a half-written file; the previous good copy stays in .bak.
function save(n, v) {
  const p = f(n), t = p + '.tmp', data = JSON.stringify(v);
  const fd = fs.openSync(t, 'w');
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { fs.copyFileSync(p, p + '.bak'); } catch {}
  fs.renameSync(t, p);
  try { const dfd = fs.openSync(path.dirname(p), 'r'); try { fs.fsyncSync(dfd); } finally { fs.closeSync(dfd); } } catch {}   // directory fsync is best-effort (not supported on every FS)
}
function append(n, line) { fs.appendFileSync(f(n), JSON.stringify(line) + '\n'); }
module.exports = { load, save, append, file: f };
