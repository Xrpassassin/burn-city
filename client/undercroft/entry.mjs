// How the Ruin of Vael Ithren page starts, from its URL. Pure, testable in node.
//   ?entry=vale  : the Undercroft's Descent Gate (the RPG's main entrance): straight into Dawnmere Vale at the stair-mouth spawn,
//                  never the tutorial ruin. The tutorial save is left as it is (not marked done, not reset), so the Ember Stair still
//                  offers it later. A new hero still makes a character first. Leaving comes back to the gate (?crossroads=vale).
//   ?world=1     : resume in Dawnmere at the saved spot (set after climbing out of the ruin, kept across reloads).
//   otherwise    : the ruin (the Ember Stair), with the guided tutorial until it is done or skipped (?tut resets it).
export function entryPlan(search, save) {
  const Q = search instanceof URLSearchParams ? search : new URLSearchParams(search || '');
  const gate = Q.get('entry') === 'vale', vale = gate || Q.has('world');
  const resetTut = Q.has('tut') && !vale;
  const tut = save && save.tutorial, tutOpen = resetTut || !tut || !(tut.done || tut.skipped);
  return {
    vale,                                  // start in the open world
    gate,                                  // came through the Descent Gate
    spawn: gate && !Q.get('poi') ? 'mouth' : vale ? 'saved' : 'ruin',
    resetTut,                              // ?tut only rewinds the tutorial when we are starting in the ruin
    guide: !vale && tutOpen,               // run the tutorial overlay
    back: gate ? 'vale' : 'ruin',          // ?crossroads=<back> when the hero climbs out to the Ember Crossroads
  };
}
