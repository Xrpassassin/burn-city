// Personal Starline pods. No timetable: any rider leaves in their own car.
export const BAYS = 4;

export function bayLocal(index) {
  const i = Math.max(0, Math.min(BAYS - 1, index | 0));
  return { x: -4.5 + i * 3, y: 1.2, z: 2.6 };
}

// states[i] is null, 'local', or 'remote'. A full row recycles a remote bay
// so a player is never stuck waiting. The local rider's bay is kept.
export function claimBay(states, { prefer, protect } = {}) {
  const row = Array.isArray(states) ? states : [];
  if (Number.isInteger(prefer) && prefer >= 0 && prefer < BAYS && row[prefer] == null) return prefer;
  for (let i = 0; i < BAYS; i++) if (row[i] == null) return i;
  for (let i = 0; i < BAYS; i++) if (row[i] !== 'local' && i !== protect) return i;
  return protect === 0 ? 1 : 0;
}

// Offset from the parked bay. Depart climbs out toward the gate; arrive is the reverse.
export function flightOffset(op, u) {
  const e = Math.min(1, Math.max(0, u));
  const s = e * e * (3 - 2 * e);
  const along = op === 'arrive' ? 1 - s : s;
  return { x: 0, y: 16 * along * along, z: -72 * along };
}

// Cosmetic presence payload. Rejects anything that is not a short depart/arrive.
export function starlineEvent(raw) {
  if (!raw || (raw.op !== 'depart' && raw.op !== 'arrive')) return null;
  if (!Number.isInteger(raw.bay) || raw.bay < 0 || raw.bay >= BAYS) return null;
  if (typeof raw.dest !== 'string' || !/^[a-z0-9:-]{1,32}$/.test(raw.dest)) return null;
  return { op: raw.op, bay: raw.bay, dest: raw.dest };
}
