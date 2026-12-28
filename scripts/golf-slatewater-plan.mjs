// Tests only: full natural playthroughs in the exact Earth physics.
import {ROUND6_PLAN} from './golf-round-test-plan.mjs';
export const VALE_LAYUP=[
 ['driver',-8,96,'neutral'],['3w',0,86,'neutral'],['9i',-1.5,97,'neutral'],['putter',-5.25,25,'neutral']
];
export const VALE_CARRY=[
 ['driver',10,96,'neutral'],['driver',-.5,80,'roll'],['putter',-3.25,29,'neutral']
];
export const VALE_WATER=['driver',10,90,'neutral'];
export const ROUND7_PLAN=[...ROUND6_PLAN,VALE_LAYUP],ROUND7_TOTAL=19;
