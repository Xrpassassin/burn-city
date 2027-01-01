// Test-only native player inputs, measured in the real deterministic physics.
import {ROUND7_PLAN,ROUND7_TOTAL} from './golf-slatewater-plan.mjs';
export const DUNES_SAFE=[['driver',-10,90,'neutral'],['sw',-1,94,'neutral'],['putter',1.25,43,'neutral']];
export const DUNES_DIRECT=[['driver',3,100,'neutral'],['putter',-.5,70,'neutral']];
export const DUNES_TRAPPED=['driver',-5,95,'neutral'];
export const ROUND8_PLAN=[...ROUND7_PLAN,DUNES_SAFE],ROUND8_TOTAL=ROUND7_TOTAL+DUNES_SAFE.length;
