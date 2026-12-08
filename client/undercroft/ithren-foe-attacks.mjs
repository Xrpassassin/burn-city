// Shared attack timing: no renderer or client state.
export const ATK = {
  skeleton: [{ clip: '1H_Melee_Attack_Slice_Diagonal', wind: .42, hit: .52, end: 1.05, reach: 2.25, arc: .75, m: 1 }, { clip: '1H_Melee_Attack_Chop', wind: .5, hit: .62, end: 1.15, reach: 2.3, arc: .55, m: 1.2 }],
  minion: [{ clip: '1H_Melee_Attack_Stab', wind: .3, hit: .4, end: .85, reach: 2, arc: .6, m: 1 }],
  draugr: [{ clip: '1H_Melee_Attack_Chop', wind: .48, hit: .6, end: 1.2, reach: 2.35, arc: .7, m: 1.15 }, { clip: '1H_Melee_Attack_Slice_Horizontal', wind: .4, hit: .52, end: 1.05, reach: 2.3, arc: .9, m: 1 }],
  boss: [{ clip: '2H_Melee_Attack_Chop', wind: .62, hit: .78, end: 1.55, reach: 3.1, arc: .55, m: 1.15, n: 'cleave' }, { clip: '2H_Melee_Attack_Slice', wind: .5, hit: .64, end: 1.4, reach: 3.2, arc: 1.3, m: .85, n: 'sweep' }, { clip: '2H_Melee_Attack_Spin', wind: .55, hit: .78, end: 1.6, reach: 3.4, arc: 3.2, m: 1.05, n: 'spin' }],
  spider: [{ clip: 'Attack', wind: .28, hit: .42, end: .85, reach: 1.7, arc: 1.4, m: 1 }, { clip: 'Jump', wind: .22, hit: .4, end: .9, reach: 2.1, arc: 2, m: 1.15, n: 'leap' }],
  rat: [{ clip: 'Attack', wind: .2, hit: .32, end: .7, reach: 1.3, arc: 1.6, m: 1 }],
  wolf: [{ clip: 'Attack', wind: .24, hit: .36, end: .8, reach: 1.9, arc: 1.3, m: 1 }, { clip: 'Attack', wind: .2, hit: .34, end: .78, reach: 2.5, arc: 1, m: 1.2, n: 'lunge' }],
  boar: [{ clip: 'Attack', wind: .34, hit: .5, end: 1.05, reach: 2, arc: 1.2, m: 1.2, n: 'gore' }],
  // Dawnmere 2 (vale-mmo): folk foes; clip names map to the UAL clips in hero.js CLIP
  brigand: [{ clip: '1H_Melee_Attack_Chop', wind: .4, hit: .52, end: 1.05, reach: 2.25, arc: .7, m: 1.1 }, { clip: '1H_Melee_Attack_Slice_Horizontal', wind: .34, hit: .46, end: .95, reach: 2.2, arc: .95, m: .95 }],
  cutthroat: [{ clip: '1H_Melee_Attack_Slice_Diagonal', wind: .3, hit: .42, end: .85, reach: 2, arc: .8, m: .9 }],
  chief: [{ clip: '2H_Melee_Attack_Chop', wind: .6, hit: .76, end: 1.5, reach: 3, arc: .6, m: 1.2, n: 'cleave' }, { clip: '2H_Melee_Attack_Slice', wind: .48, hit: .62, end: 1.35, reach: 3, arc: 1.25, m: .9, n: 'sweep' }, { clip: '2H_Melee_Attack_Spin', wind: .5, hit: .74, end: 1.55, reach: 3.2, arc: 3.2, m: 1, n: 'spin' }],
  alpha: [{ clip: 'Attack', wind: .26, hit: .38, end: .82, reach: 2.2, arc: 1.3, m: 1 }, { clip: 'Attack', wind: .22, hit: .36, end: .8, reach: 2.9, arc: 1, m: 1.25, n: 'lunge' }],
  thornmother: [{ clip: 'Attack', wind: .5, hit: .66, end: 1.25, reach: 3.6, arc: 1.2, m: 1, n: 'bite' }, { clip: 'Jump', wind: .4, hit: .62, end: 1.3, reach: 4.4, arc: 2.2, m: 1.3, n: 'pounce', leap: true }],
};
