// Deterministic, real shots from each authored tee with the fixed per-hole
// breeze. Used only by CPU and browser tests; never imported by the game.
export const ROUND_PLAN=[
 [['5i',0,95,'roll'],['putter',-2.25,38,'neutral']],
 [['7i',1,88,'check'],['putter',-7,20,'neutral']],
 [['5w',-12,90,'neutral'],['8i',0,78,'neutral'],['putter',-2.25,33,'neutral']]
];
export const ROUND_TOTAL=7;

// Copper Ridge's broad left fairway, the uphill split and real green slope:
// measured driver lay-up, backspun approach, then a slope-aware short putt.
export const ROUND4_PLAN=[...ROUND_PLAN,[['driver',-10,88,'neutral'],['8i',0,90,'backspin'],['putter',0,28,'neutral']]];
export const ROUND4_TOTAL=10;

// Downhill first landing on the narrow fairway, an actual roll between the
// flank bunkers, then a slope-aware putt across the green.
export const ROUND5_PLAN=[...ROUND4_PLAN,[['4h',.5,94,'neutral'],['putter',1,40,'neutral']]];
export const ROUND5_TOTAL=12;

// River Reach: conservative dry lay-up, approach, then a slope-aware putt.
export const ROUND6_PLAN=[...ROUND5_PLAN,[['driver',-10,88,'neutral'],['3i',-1,80,'check'],['putter',-2.25,38,'neutral']]];
export const ROUND6_TOTAL=15;
export const RIVER_CROSS_PLAN=[['driver',0,100,'neutral'],['8i',3,62,'check'],['putter',-3,36,'neutral']];
