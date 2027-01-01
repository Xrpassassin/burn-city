// QA-only original legal player shots, measured by canonical fixed-step physics.
import {ROUND8_PLAN,ROUND8_TOTAL} from './golf-saltwind-plan.mjs';
export const ALDER_SAFE=[['driver',16,75,'neutral'],['3w',-.5,95,'backspin'],['putter',-6.25,24,'neutral']];
export const ALDER_DIRECT=[['driver',1,98,'neutral'],['6i',-.25,60,'backspin']];
export const ALDER_WATER=['driver',0,90,'neutral'];
export const ROUND9_PLAN=[...ROUND8_PLAN,ALDER_SAFE],ROUND9_TOTAL=ROUND8_TOTAL+ALDER_SAFE.length;
