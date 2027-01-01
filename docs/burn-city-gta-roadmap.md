# BURN City GTA roadmap

Four gameplay steps for INFAMOUS in the existing city room. Health, shields, and car claims stay server-owned. Nothing here is a launch schedule.

## 1. Citywide fights with server-side walls

The whole city is the fight area. The room builds one blocker layout from the same district and building placement the client uses, at a fixed density that does not follow the graphics tier. Its version is a hash of those placement inputs rounded to the next lower power of two, so a doubled figure or a new district makes a stale client spectate until it reports the new version. A smaller market tick does not move a wall. Open ground inside the city bounds is in play. Buildings block shots and steps, including buildings a low tier does not draw. Shop doorways stay open. Passive players are immune everywhere.

## 2. Police and wanted levels

City patrol already marks heat. This step adds police you can meet on the street: characters with their own health, who can attack, and who you can talk to, rob, or hire. The room stays authoritative for those outcomes. Talking does not opt a bystander into a fight.

## 3. Crime bosses and a server-run economy

Crime bosses hand out jobs. Shops and markets sell and buy through the room, with in-game money the server tracks. A client can ask to trade. It cannot set a price, a balance, or a stock count.

## 4. Full INFAMOUS

At the top wanted level, a military base answers. Helicopters and jets enter the city response. Players who reach that heat can use military vehicles. The room still owns who is in the fight and what those vehicles do.
