// Local-only practice session. This never touches wallet, server,
// ownership or token storage. The fixed-step practice engine scores every hole.
import {HOLES,FOUR_HOLES,FIVE_HOLES,SIX_HOLES,SEVEN_HOLES,EIGHT_HOLES,NINE_HOLES} from './course.mjs';
import {createPractice,WINDS} from './physics.mjs';
export const ROUND_BEST_KEY='bc-golf-round-ember-v1';
export const ROUND_PAR=HOLES.reduce((n,h)=>n+h.par,0);
export const ROUND4_BEST_KEY='bc-golf-round-ember-v2-four';
export const ROUND5_BEST_KEY='bc-golf-round-ember-v3-five';
export const ROUND6_BEST_KEY='bc-golf-round-ember-v4-six';
export const ROUND7_BEST_KEY='bc-golf-round-ember-v5-seven';
export const ROUND8_BEST_KEY='bc-golf-round-ember-v6-eight';
export const ROUND9_BEST_KEY='bc-golf-round-ember-v7-nine';
const coursesFor=(extended,five,six,seven,eight,nine)=>nine===true?NINE_HOLES:eight===true?EIGHT_HOLES:seven===true?SEVEN_HOLES:six===true?SIX_HOLES:five===true?FIVE_HOLES:extended===true?FOUR_HOLES:HOLES;
const bestKey=(extended,five,six,seven,eight,nine)=>nine===true?ROUND9_BEST_KEY:eight===true?ROUND8_BEST_KEY:seven===true?ROUND7_BEST_KEY:six===true?ROUND6_BEST_KEY:five===true?ROUND5_BEST_KEY:extended===true?ROUND4_BEST_KEY:ROUND_BEST_KEY;
const sum=(rows,k)=>rows.reduce((n,row)=>n+row[k],0);
export function createRound({windOffset=0,extended=false,five=false,six=false,seven=false,eight=false,nine=false}={}){
  const courses=coursesFor(extended,five,six,seven,eight,nine);
  let index=0,game;
  const holes=[],offset=Number.isSafeInteger(windOffset)?((windOffset%WINDS.length)+WINDS.length)%WINDS.length:0;
  const newGame=()=>createPractice({course:courses[index],wind:WINDS[(index+offset)%WINDS.length]});
  game=newGame();
  function capture(){
    const s=game.state,h=courses[index];
    if(s.phase!=='holed'||holes.length!==index||!Number.isSafeInteger(s.strokes)||s.strokes<1)return false;
    holes.push(Object.freeze({id:h.id,hole:h.hole,par:h.par,strokes:s.strokes,penalties:s.penalties}));return true;
  }
  function next(){
    // A premature/double next cannot skip an untouched hole. Recording occurs
    // only after a real cup collision in the current physics engine.
    capture();
    if(game.state.phase!=='holed'||holes.length!==index+1||index===courses.length-1)return false;
    index++;game=newGame();return true;
  }
  function snapshot(){
    const complete=holes.length===courses.length;
    const finishedTotal=sum(holes,'strokes'),playedPar=sum(holes,'par');
    const total=finishedTotal+(holes.length===index?game.state.strokes:0);
    return {index,hole:courses[index].hole,par:sum(courses,'par'),holes:holes.map(h=>({...h})),total,finishedTotal,playedPar,complete};
  }
  return Object.freeze({get game(){return game},get course(){return courses[index]},capture,next,snapshot});
}
export function readRoundBest(storage,{extended=false,five=false,six=false,seven=false,eight=false,nine=false}={}){
  const courses=coursesFor(extended,five,six,seven,eight,nine);
  try{const n=JSON.parse(storage?.getItem(bestKey(extended,five,six,seven,eight,nine))||'null');return Number.isSafeInteger(n)&&n>=courses.length?n:null}catch{return null}
}
export function saveRoundBest(storage,score,{extended=false,five=false,six=false,seven=false,eight=false,nine=false}={}){
  const courses=coursesFor(extended,five,six,seven,eight,nine);
  const rows=score?.holes;
  if(!score?.complete||!Array.isArray(rows)||rows.length!==courses.length||!rows.every((r,i)=>r.id===courses[i].id&&r.par===courses[i].par&&Number.isSafeInteger(r.strokes)&&r.strokes>0&&Number.isSafeInteger(r.penalties)&&r.penalties>=0&&r.penalties<r.strokes))return false;
  const total=sum(rows,'strokes');
  if(!Number.isSafeInteger(total)||score.total!==total)return false;
  try{const old=readRoundBest(storage,{extended,five,six,seven,eight,nine});if(old!==null&&old<=total)return false;storage.setItem(bestKey(extended,five,six,seven,eight,nine),JSON.stringify(total));return true}catch{return false}
}
