'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-wardrobe-'));
process.env.DATA_DIR = dir;
process.env.XAMAN_API_KEY = 'test';
const { Wallet } = require('xrpl');
const regular = Wallet.generate().classicAddress;
const other = Wallet.generate().classicAddress;
const configured = Wallet.generate().classicAddress;
process.env.TREASURY_ADDRESS = Wallet.generate().classicAddress;
process.env.JETPACK_FREE_CITY = configured;
const Pay = require('../server/payments');
const Wardrobe = require('../server/avatar-wardrobe');
const Looks = require('../server/player-look');
const { WARDROBE, FREE_HUMAN_LOOKS, FREE_WOLF_LOOKS, wardrobeItem, SKIN_PRICE_DROPS } = require('../client/js/wardrobe-catalog.mjs');

async function main() {
  const owner = 'rNbR4Gw9d9JRLdkb4rAhkWDcJyKRk39FoA';
  for (const account of [configured, owner,
    'rpUaH8G4H1o1np8YBDHZMHGYJwyoR6EgST', 'rDtUEMFVDi3K7TUQAQLi6xxa1WCer84dcA']) {
    assert.equal(Wardrobe.state(account).owned.length, WARDROBE.length + Number(account === owner));
    assert.equal(Wardrobe.state(account).selected, 'human');
  }
  const dad = 'rpUaH8G4H1o1np8YBDHZMHGYJwyoR6EgST';
  assert.equal(Wardrobe.state(dad).exempt, true, 'restored complimentary jetpack UI message');
  assert.equal(Wardrobe.state(dad).owned.length, WARDROBE.length, 'existing free wardrobe retained');
  assert(Wardrobe.state(owner).owned.includes('hover-mage'));
  assert(Wardrobe.equip(owner, 'hover-mage'));
  assert.equal(Wardrobe.equipped(owner), 'hover-mage');
  assert.equal(Looks.authorizedPm('m', owner), 'm');
  assert.equal(Pay.newPurchase(owner, 'character_hover-mage'), null);
  for (const account of [configured, regular, null]) {
    assert.equal(Wardrobe.equip(account, 'hover-mage'), false);
    assert.equal(Wardrobe.equip(account, 'gas-mask-guy'), false);
    assert.equal(Looks.authorizedPm('m', account), 'h');
    assert.equal(Looks.authorizedPm('g', account), 'h');
  }
  assert.equal(Looks.authorizedPm('g', owner), 'h');
  const Jetpack = require('../server/jetpack');
  Jetpack._db().prepare('INSERT INTO jp_grants VALUES(?,?,?,?,?)').run(other, 'city', 'paid', null, Date.now());
  assert(Jetpack.ownsCity(other));
  assert.equal(Wardrobe.state(other).exempt, false);
  assert.deepEqual(Wardrobe.state(regular).owned, [...FREE_HUMAN_LOOKS, ...FREE_WOLF_LOOKS].map(({ id }) => id));
  assert.equal(FREE_HUMAN_LOOKS.length, 6);
  for (const { id, wire } of FREE_HUMAN_LOOKS) {
    assert(Wardrobe.canEquip(null, id));
    assert(Wardrobe.equip(regular, id));
    assert.equal(Wardrobe.state(regular).selected, id);
    assert.equal(Looks.authorizedPm(wire, null), wire);
    assert.equal(Pay.newPurchase(regular, wardrobeItem(id)), null, 'free looks are not purchasable');
  }
  assert(Wardrobe.equip(regular, 'human'));
  assert.equal(Wardrobe.equip(regular, 'ashenborn'), false);
  assert.equal(Looks.authorizedPm('ash', regular), 'h');
  assert.equal(Looks.authorizedPm('ash', configured), 'ash');
  assert.equal(Looks.authorizedPm('ash', null), 'h');
  assert.equal(Wardrobe.equip(null, 'human'), false);

  const sid = Pay.newPurchase(regular, 'character_ashenborn');
  assert.equal(Pay.newPurchase(regular, 'character_ashenborn'), sid);
  const hash = 'A'.repeat(64);
  const tx = { ...Pay.txJsonFor(sid), Account: regular };
  const amount = String(SKIN_PRICE_DROPS);
  assert.equal(tx.Amount, amount);
  const result = { validated: true, tx_json: tx, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: '2100000' } };
  Pay._ledger = async () => ({ request: async () => ({ result }) });
  assert.equal((await Pay.verify(sid, hash)).ok, false);
  assert.equal(Wardrobe.equipped(regular), 'human');
  result.meta.delivered_amount = amount;
  assert((await Pay.verify(sid, hash)).ok);
  assert.equal(Wardrobe.equipped(regular), 'ashenborn', 'settlement equips even if checkout was closed');
  assert(Wardrobe.equip(regular, 'human'));
  assert((await Pay.verify(sid, hash)).ok);
  assert.equal(Wardrobe.equipped(regular), 'human', 'rechecking a payment never resets equipment');
  assert(Wardrobe.equip(regular, 'ashenborn'));
  assert.equal(Wardrobe.state(regular).selected, 'ashenborn');
  assert.equal(Looks.authorizedPm('ash', regular), 'ash');
  assert.equal(Looks.authorizedPm('ash', other), 'h');
  const emoteSid = Pay.newPurchase(regular, 'emote_moonwalk');
  assert.equal(Pay.newPurchase(regular, 'emote_moonwalk'), emoteSid);
  const emoteHash = 'B'.repeat(64);
  result.tx_json = { ...Pay.txJsonFor(emoteSid), Account: regular };
  assert.equal(result.tx_json.Amount, '500000');
  result.meta.delivered_amount = '499999';
  assert.equal((await Pay.verify(emoteSid, emoteHash)).ok, false);
  result.meta.delivered_amount = '500000';
  assert.equal((await Pay.verify(emoteSid, emoteHash)).ok, true);
  assert.equal((await Pay.verify(emoteSid, emoteHash)).ok, true);
  assert.deepEqual(Wardrobe.state(regular).emotes, ['moonwalk']);
  assert.deepEqual(Wardrobe.state(other).emotes, []);
  assert.equal(Wardrobe.equipped(regular), 'ashenborn', 'an emote purchase keeps the equipped character');
  console.log('Wardrobe: free jetpack exemptions, exact 2 XRP payment, ownership, equipment and presence passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => fs.rmSync(dir, { force: true, recursive: true }));
