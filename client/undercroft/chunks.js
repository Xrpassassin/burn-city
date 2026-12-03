// Stream Dawnmere chunks in a Chebyshev ring around the player; dispose GPU resources on unload.
import * as W from './dawnmere-gen.mjs';

export class ChunkStream {
  constructor({ tier, build, onLoad, onUnload }) {
    this.tier = tier || 'medium';
    this.build = build;
    this.onLoad = onLoad;
    this.onUnload = onUnload;
    this.loaded = new Map();
    this.pending = new Map();
    this._id = 1;
    this.worker = null;
    try {
      this.worker = new Worker(new URL('./chunk-worker.js' + (W.VALE2 ? '' : '?vale2=0'), import.meta.url), { type: 'module' });   // the worker reads ?vale2 from its own URL
      this.worker.onmessage = ev => this._recv(ev.data);
      this.worker.onerror = () => { this._killWorker(); };
    } catch (e) { this.worker = null; }
  }
  _killWorker() {
    try { this.worker && this.worker.terminate(); } catch (e) { }
    this.worker = null;
  }
  setCenter(x, z) {
    const [cx, cz] = W.chunkOf(x, z);
    const r = W.loadRadius(this.tier);
    const want = new Set();
    for (const [x0, z0, d] of W.chunksInRadius(cx, cz, r)) {
      const k = W.chunkKey(x0, z0);
      want.add(k);
      if (!this.loaded.has(k) && !this.pending.has(k)) this._request(x0, z0, 0);
    }
    for (const k of [...this.loaded.keys()]) if (!want.has(k)) this._drop(k);
    for (const [k, p] of [...this.pending]) if (!want.has(k)) { p.cancelled = true; this.pending.delete(k); }
    this.cx = cx; this.cz = cz;
  }
  _request(cx, cz, lod) {
    const k = W.chunkKey(cx, cz), id = this._id++;
    const job = { id, cx, cz, lod, cancelled: false };
    this.pending.set(k, job);
    if (this.worker) this.worker.postMessage({ id, cx, cz, tier: this.tier, lod });
    else queueMicrotask(() => this._recv({ id, ok: true, data: W.buildChunkData(cx, cz, this.tier, lod) }));
  }
  _recv(msg) {
    if (!msg) return;
    let job = null;
    for (const p of this.pending.values()) if (p.id === msg.id) job = p;
    if (!job) return;
    this.pending.delete(W.chunkKey(job.cx, job.cz));
    if (job.cancelled) return;
    if (!msg.ok || !msg.data) {
      const data = W.buildChunkData(job.cx, job.cz, this.tier, job.lod);
      return this._commit(job, data);
    }
    this._commit(job, msg.data);
  }
  _commit(job, data) {
    const k = W.chunkKey(job.cx, job.cz);
    if (this.loaded.has(k)) this._drop(k);
    const built = this.build(data);
    this.loaded.set(k, { data, built });
    this.onLoad && this.onLoad(k, data, built);
  }
  _drop(k) {
    const rec = this.loaded.get(k);
    if (!rec) return;
    this.loaded.delete(k);
    this.onUnload && this.onUnload(k, rec.data, rec.built);
  }
  dispose() {
    for (const k of [...this.loaded.keys()]) this._drop(k);
    this.pending.clear();
    this._killWorker();
  }
}
