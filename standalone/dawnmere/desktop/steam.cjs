// Optional Steamworks bridge (achievements), OFF unless the game runs with DV_STEAM=1 or --steam AND the
// `steamworks.js` package (MIT, github.com/ceifa/steamworks.js) has been added next to this file with the real App ID.
// Nothing here is loaded in the default build. Achievement API names in Steamworks must match the ids in shell/shell.js ACH.
'use strict';
let client = null;
const wanted = () => process.env.DV_STEAM === '1' || process.argv.includes('--steam');
function init() {
  if (!wanted()) return false;
  try {
    const sw = require('steamworks.js');
    const appId = +(process.env.DV_STEAM_APPID || 0) || undefined;   // undefined: read steam_appid.txt / launched from Steam
    client = sw.init(appId);
    try { sw.electronEnableSteamOverlay(); } catch (e) { }
    console.log('[steam] ready as', client.localplayer.getName());
    return true;
  } catch (e) { console.warn('[steam] not available:', e.message); client = null; return false; }
}
function achievement(id) { if (!client) return false; try { return client.achievement.activate(id); } catch (e) { return false; } }
module.exports = { wanted, init, achievement };
