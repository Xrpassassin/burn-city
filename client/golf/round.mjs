// Local-only three-hole practice session. This never touches wallet, server,
// ownership or token storage. The fixed-step practice engine scores every hole.
import {HOLES} from './course.mjs';
import {createPractice,WINDS} from './physics.mjs';
export const ROUND_BEST_KEY='bc-golf-round-ember-v1';
export const ROUND_PAR=HOLES.reduce((n,h)=>n+h.par,0);
const sum=(rows,k)=>rows.reduce((n,row)=>n+row[k],0);
export function createRound({windOffset=0}={}){
  let index=0,game;
  const holes=[],offset=Number.isSafeInteger(windOffset)?((windOffset%WINDS.length)+WINDS.length)%WINDS.length:0;
  const newGame=()=>createPractice({course:HOLES[index],wind:WINDS[(index+offset)%WINDS.length]});
  game=newGame();
  function capture(){
    const s=game.state,h=HOLES[index];
    if(s.phase!=='holed'||holes.length!==index||!Number.isSafeInteger(s.strokes)||s.strokes<1)return false;
    holes.push(Object.freeze({id:h.id,hole:h.hole,par:h.par,strokes:s.strokes,penalties:s.penalties}));return true;
  }
  function next(){
    // A premature/double next cannot skip an untouched hole. Recording occurs
    // only after a real cup collision in the current physics engine.
    capture();
    if(game.state.phase!=='holed'||holes.length!==index+1||index===HOLES.length-1)return false;
    index++;game=newGame();return true;
  }
  function snapshot(){
    const complete=holes.length===HOLES.length;
    const finishedTotal=sum(holes,'strokes'),playedPar=sum(holes,'par');
    const total=finishedTotal+(holes.length===index?game.state.strokes:0);
    return {index,hole:HOLES[index].hole,par:ROUND_PAR,holes:holes.map(h=>({...h})),total,finishedTotal,playedPar,complete};
  }
  return Object.freeze({get game(){return game},get course(){return HOLES[index]},capture,next,snapshot});
}
export function readRoundBest(storage){
  try{const n=JSON.parse(storage?.getItem(ROUND_BEST_KEY)||'null');return Number.isSafeInteger(n)&&n>=HOLES.length?n:null}catch{return null}
}
export function saveRoundBest(storage,score){
  const rows=score?.holes;
  if(!score?.complete||!Array.isArray(rows)||rows.length!==HOLES.length||!rows.every((r,i)=>r.id===HOLES[i].id&&r.par===HOLES[i].par&&Number.isSafeInteger(r.strokes)&&r.strokes>0&&Number.isSafeInteger(r.penalties)&&r.penalties>=0&&r.penalties<r.strokes))return false;
  const total=sum(rows,'strokes');
  if(!Number.isSafeInteger(total)||score.total!==total)return false;
  try{const old=readRoundBest(storage);if(old!==null&&old<=total)return false;storage.setItem(ROUND_BEST_KEY,JSON.stringify(total));return true}catch{return false}
}
