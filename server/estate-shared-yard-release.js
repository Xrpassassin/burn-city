'use strict';
// Scope the default to the actual game app. Isolated previews must opt in;
// an explicit override always permits shutting yards off without touching sales.
function sharedEstateYardsEnabled({env=process.env,network,dryRun}={}){
 const override=env.ESTATES_SHARED_YARDS_ENABLED;
 if(override!==undefined)return override==='1';
 return env.FLY_APP_NAME==='burn-city-game'&&network==='mainnet'&&dryRun===false;
}
module.exports={sharedEstateYardsEnabled};
