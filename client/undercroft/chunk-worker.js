// Module worker: builds one Dawnmere chunk off the main thread.
import { buildChunkData } from './dawnmere-gen.mjs';
onmessage = e => {
  const { cx, cz, tier, lod, id } = e.data || {};
  try {
    const data = buildChunkData(cx, cz, tier, lod || 0);
    postMessage({ id, ok: true, data }, [data.heights.buffer, data.biomes.buffer]);
  } catch (err) {
    postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
