// ── SCORING / RUN STATS ───────────────────────────────────────
import { gameState as state } from '../core/state.js';

export const scoreEl=document.getElementById('score');

export function addScore(points){
  state.score+=points;
  scoreEl.textContent=String(Math.round(state.score));
}

export const runStats={kills:0,shots:0,hits:0,startedAt:0,maxCombo:0,damageTaken:0,pausedAccum:0,pauseStarted:0};
export function resetRunStats(){
  runStats.kills=0;runStats.shots=0;runStats.hits=0;runStats.startedAt=performance.now();
  runStats.maxCombo=0;runStats.damageTaken=0;runStats.pausedAccum=0;runStats.pauseStarted=0;
}
export function beginRunPauseClock(){
  if(!runStats.pauseStarted) runStats.pauseStarted=performance.now();
}
export function endRunPauseClock(){
  if(runStats.pauseStarted){
    runStats.pausedAccum+=performance.now()-runStats.pauseStarted;
    runStats.pauseStarted=0;
  }
}
export function runElapsed(){
  const now=performance.now();
  const paused=runStats.pausedAccum+(runStats.pauseStarted?now-runStats.pauseStarted:0);
  return Math.max(0,(now-runStats.startedAt-paused)/1000);
}
export function fmtTime(s){ const m=Math.floor(s/60),ss=Math.floor(s%60); return `${m}:${ss.toString().padStart(2,'0')}`; }
