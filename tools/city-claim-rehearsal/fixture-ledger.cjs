'use strict';

// Offline rehearsal only: a row is a synthetic entitlement, not live inventory.
const {DatabaseSync} = require('node:sqlite');
const {rehearse} = require('./rehearsal.cjs');

function openFixtureLedger(path, routes) {
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS fixture_claim (
        chain TEXT NOT NULL, tx TEXT NOT NULL, operation TEXT NOT NULL,
        quote TEXT NOT NULL UNIQUE, player TEXT NOT NULL, item TEXT NOT NULL,
        PRIMARY KEY (chain, tx, operation)
      ) STRICT
    `);
    // One atomic insert reserves the proof and quote and records the grant.
    const insert = db.prepare(`
      INSERT INTO fixture_claim (chain, tx, operation, quote, player, item)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING
    `);
    const lookup = db.prepare('SELECT chain, player, item FROM fixture_claim WHERE quote = ?');
    const {examine} = rehearse(routes, c =>
      insert.run(c.chain,c.tx,c.operation,c.quote,c.player,c.item).changes === 1);
    return {
      examine,
      lookup: quote => lookup.get(quote),
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
module.exports = {openFixtureLedger};
