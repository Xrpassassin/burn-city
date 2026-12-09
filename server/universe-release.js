'use strict';

// This is the first public web pilot, not a general rollout. An explicit
// environment override always wins, including "0" for emergency shutdown.
function universeRelease(env = process.env) {
  const webPilot = env.FLY_APP_NAME === 'burn-city-game' && env.DRY_RUN !== 'true';
  const enabled = (value, fallback = false) => value === '1' || (value === undefined && fallback);
  const pilot = enabled(env.BURN_UNIVERSE_PILOT, webPilot);
  const rail = pilot && enabled(env.BURN_UNIVERSE_RAIL, webPilot);
  const waveTwo = pilot && enabled(env.BURN_UNIVERSE_WAVE_TWO);
  const landingCities = pilot ? ['solana', 'sui', ...(waveTwo ? ['ethereum', 'base'] : [])] : [];
  return {
    pilot,
    waveTwo,
    routes: {
      landingCities,
      railCities: rail ? ['xrpl', ...landingCities] : [],
    },
  };
}

module.exports = { universeRelease };
