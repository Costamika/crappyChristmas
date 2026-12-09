// ── MENU (оверлей: сложность, фулскрин, старт) ───────────────
import { DIFFICULTY, difficulty, setDifficulty } from '../progression/difficulty.js';
import { isTouchUI } from '../engine/viewport.js';
import { onResize } from '../engine/renderer.js';
import { updateBestLabel } from './leaderboard.js';
import { storageGet, storageSet } from '../services/storage.js';
import { startGame } from '../main.js';

let _fsGuard=0;
export function getFsGuard(){ return _fsGuard; }

function selectDifficulty(key){
  setDifficulty(key);
  storageSet('dcx3d_diff',key);
  document.querySelectorAll('.diff-btn').forEach(b=>b.classList.toggle('sel',b.dataset.diff===key));
  updateBestLabel();
  if(window.__lbSyncTab) window.__lbSyncTab(difficulty.key);
}
document.querySelectorAll('.diff-btn').forEach(b=>{
  b.addEventListener('click',()=>selectDifficulty(b.dataset.diff));
});
(function initDifficulty(){
  let saved='normal';
  saved=storageGet('dcx3d_diff')||'normal';
  if(!DIFFICULTY[saved]) saved='normal';
  selectDifficulty(saved);
})();


document.getElementById('ol-btn').addEventListener('click',()=>{
  enterFullscreen();
  startGame().catch(e=>console.error(e));
});

function inFullscreen(){
  return !!(document.fullscreenElement||document.webkitFullscreenElement);
}
function enterFullscreen(){
  if(!isTouchUI) return;
  if(document.documentElement.classList.contains('standalone')) return;
  if(inFullscreen()) return;
  const el=document.documentElement;
  _fsGuard=performance.now();
  try{
    if(el.requestFullscreen){
      const p=el.requestFullscreen({navigationUI:'hide'});
      if(p&&p.catch) p.catch(()=>{});
    } else if(el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  }catch(e){}
}
function toggleFullscreen(){
  try{
    if(inFullscreen()){
      if(document.exitFullscreen) document.exitFullscreen();
      else if(document.webkitExitFullscreen) document.webkitExitFullscreen();
    } else enterFullscreen();
  }catch(e){}
}
function syncFsBtn(){
  const b=document.getElementById('fs-btn');
  if(!b) return;
  b.title=inFullscreen()?'Выйти из полного экрана':'Полный экран';
}
document.getElementById('fs-btn').addEventListener('click',e=>{e.stopPropagation();toggleFullscreen();});
document.getElementById('fs-btn').addEventListener('touchstart',e=>{e.preventDefault();e.stopPropagation();toggleFullscreen();},{passive:false});
document.addEventListener('fullscreenchange',()=>{syncFsBtn();onResize();});
document.addEventListener('webkitfullscreenchange',()=>{syncFsBtn();onResize();});
