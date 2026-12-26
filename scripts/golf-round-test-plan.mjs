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
