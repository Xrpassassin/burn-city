'use strict';
const { BASIC_MODEL, OWNER_LOOK, WARDROBE, freeLook: freeHumanLook, wardrobeModel, wardrobeWire, wardrobeItem } = require('../client/js/wardrobe-catalog.mjs');
const { MOONWALK } = require('../client/js/emote-core.mjs');
const Jetpack = require('./jetpack');
const Pay = require('./payments');

const read = Pay.sdb.prepare('SELECT model FROM equipped_character WHERE acct=?');
const save = Pay.sdb.prepare('INSERT INTO equipped_character VALUES(?,?) ON CONFLICT(acct) DO UPDATE SET model=excluded.model');
const grant = Pay.sdb.prepare('INSERT OR IGNORE INTO owned VALUES(?,?,?,?)');
const premium = WARDROBE.filter(look => !freeHumanLook(look.id));

// Preserve independent legacy wardrobe access, including the deployment's OWNER_ACCT override.
// Paid jetpack grants are deliberately outside this exemption.
function freeWardrobe(acct) {
  return Boolean(acct && (acct === process.env.OWNER_ACCT || Jetpack.isFreeWardrobe(acct)));
}
function unlockExempt(acct) {
  if (!freeWardrobe(acct)) return false;
  const now = Date.now();
  for (const { id } of premium) grant.run(acct, wardrobeItem(id), 'grant:free-city-jetpack', now);
  return true;
}
function canEquip(acct, model) {
  if (model === OWNER_LOOK.id) return acct === (process.env.OWNER_ACCT || Jetpack.DEFAULT_OWNER);
  return Boolean(freeHumanLook(model)) || Boolean(acct && wardrobeModel(model) &&
    (freeWardrobe(acct) || Pay.hasItem(acct, wardrobeItem(model))));
}
function equipped(acct) {
  const model = acct && read.get(acct)?.model;
  return canEquip(acct, model) ? model : BASIC_MODEL;
}
function state(acct) {
  const wardrobeExempt = unlockExempt(acct);
  const exempt = wardrobeExempt && Jetpack.allowsFreeCity(acct); // UI message refers specifically to a free jetpack.
  return { signedIn: Boolean(acct), exempt, selected: equipped(acct), emotes: acct && Pay.hasItem(acct, MOONWALK.item) ? [MOONWALK.id] : [],
    owned: [...WARDROBE, OWNER_LOOK].filter(({ id }) => canEquip(acct, id)).map(({ id }) => id) };
}
function equip(acct, model) {
  if (!acct || !canEquip(acct, model)) return false;
  save.run(acct, model);
  return true;
}
function verifyWire(acct, wire) {
  const look = wire === OWNER_LOOK.wire ? OWNER_LOOK : wardrobeWire(wire);
  if (!look) return wardrobeModel(BASIC_MODEL).wire;
  return canEquip(acct, look.id) ? look.wire : wardrobeModel(BASIC_MODEL).wire;
}
module.exports = { freeWardrobe, canEquip, equipped, state, equip, verifyWire };
