// Authored, fictional BURN City worldbuilding. No payments, gear grants, or Wanted authority.
const shift = (place, activity, say) => Object.freeze({ place, activity, say });
const shifts = Object.freeze({
  jax: Object.freeze([
    shift('district:arcade-right', 'Checking salvage intake', "Half the city thinks a broken drone is trash. I think it’s parts."),
    shift('district:arcade-east', 'Sorting reclaimed gear', "Nia keeps the books. I’m just the one who knows what still sparks."),
    shift('district:arcade-right', 'Closing salvage intake', "Skye gets the good batteries first. Somebody has to keep these cabinets running.")
  ]),
  nia: Object.freeze([
    shift('district:arcade-door', 'Opening the Cinder exchange', "Jax finds it. I decide what’s worth putting on the shelf."),
    shift('district:arcade-near-east', 'Checking the exchange manifest', "If an item has a name scratched into it, somebody’s getting it back."),
    shift('district:arcade-door', 'Reconciling the exchange ledger', "The backroom closes at midnight. The arcade stays open.")
  ])
});
export function cinderShift(id, minute) {
  if (!Object.hasOwn(shifts, id) || !Number.isFinite(minute)) return null;
  const hour = ((minute % 1440) + 1440) % 1440;
  return shifts[id][hour < 720 ? 0 : hour < 1080 ? 1 : 2];
}
export function cinderMarketAvailable(city, flag, npcId) {
  return city === 'xrpl' && flag === '1' && npcId === 'nia';
}

export const CINDER_GEAR = Object.freeze([
  ['Pulse sidearm', 'Sidearm', 'plasma-pistol', 'Compact one-hand raise and cell swap'],
  ['Ember carbine', 'Compact automatic', 'bullpup', 'Compact two-hand carry and quick raise'],
  ['Kiln scattergun', 'Scatter', 'scatter-shotgun', 'Braced stance and deliberate recharge'],
  ['Cinder repeater', 'Heavy', 'heavy-lmg', 'Low carry and slow, weighted raise'],
  ['Longglass', 'Precision', 'marksman', 'Steady shoulder stance and scope transition'],
  ['Vorr salvage lancer', 'Alien energy', 'vorr-lancer', 'Distinct foregrip and discharge pose'],
  ['Arc baton', 'Melee', null, 'Close-range swing and recovery'],
  ['Shield disruptor', 'Gadget', null, 'Arm, toss and return to ready']
].map(([name, category, existingModel, motion]) => Object.freeze({ name, category, existingModel, motion })));

export function addCinderMarket(parent, doc = document) {
  const shelf = doc.createElement('details');
  shelf.className = 'npcc-cinder';
  const title = doc.createElement('summary');
  title.textContent = 'Browse the Cinder Outfitter';
  const note = doc.createElement('p');
  note.textContent = 'Catalog preview · no purchases or equipping';
  const list = doc.createElement('ul');
  for (const gear of CINDER_GEAR) {
    const row = doc.createElement('li');
    const name = doc.createElement('strong');
    name.textContent = gear.name + ' · ' + gear.category;
    const motion = doc.createElement('span');
    motion.textContent = gear.motion + (gear.existingModel ? '' : ' (planned)');
    row.append(name, motion);
    list.append(row);
  }
  shelf.append(title, note, list);
  parent.append(shelf);
}
