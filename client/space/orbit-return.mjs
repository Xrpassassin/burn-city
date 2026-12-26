import { SECTOR, sectorAt } from './war-core.mjs';

const KEY = 'bc.space.surface-return.v1';
const TTL = 2 * 60 * 60 * 1000;
const idOK = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
const fields = ['x','y','z','yaw','pitch','speed'];
const storageForThisTab = () => { try { return globalThis.sessionStorage; } catch { return null; } };
export const orbitStorage = storageForThisTab;

function poseFor(sectorId, flight) {
  const sector = SECTOR[sectorId];
  if (!sector || !flight || !fields.every(k => Number.isFinite(flight[k])) ||
      sectorAt(sector.system, flight)?.id !== sectorId ||
      Math.abs(flight.pitch) > Math.PI / 2 || flight.speed < 0 || flight.speed > 5000) return null;
  return Object.fromEntries(fields.map(k => [k, k === 'yaw' ? flight[k] % (Math.PI * 2) : flight[k]]));
}

export function beginOrbitDescent(storage, sectorId, flight, now = Date.now(), random = globalThis.crypto) {
  const pose = poseFor(sectorId, flight);
  if (!pose || !storage || !Number.isFinite(now)) return null;
  try {
    const id = Array.from(random.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('');
    storage.setItem(KEY, JSON.stringify({ id, at:now, phase:'surface', sectorId, pose }));
    return id;
  } catch { return null; }
}

function read(storage, id, now) {
  if (!idOK(id) || !Number.isFinite(now)) return null;
  try {
    const row = JSON.parse(storage?.getItem(KEY) || 'null');
    if (!row || row.id !== id || !Number.isFinite(row.at) || now < row.at ||
        now - row.at > TTL || !poseFor(row.sectorId, row.pose)) return null;
    return row;
  } catch { return null; }
}
export const canRequestOrbitReturn = (storage, id, sectorId, now = Date.now()) => {
  const row = read(storage, id, now);
  return row?.phase === 'surface' && row.sectorId === sectorId;
};
export function requestOrbitReturn(storage, id, sectorId, now = Date.now()) {
  const row = read(storage, id, now);
  if (row?.phase !== 'surface' || row.sectorId !== sectorId) return false;
  try { storage.setItem(KEY, JSON.stringify({ ...row, phase:'orbit' })); return true; } catch { return false; }
}
export function consumeOrbitReturn(storage, id, now = Date.now()) {
  const row = read(storage, id, now);
  if (row?.phase !== 'orbit') return null;
  try { storage.removeItem(KEY); } catch { return null; }
  return { sectorId:row.sectorId, system:SECTOR[row.sectorId].system, pose:poseFor(row.sectorId, row.pose) };
}
