// ── PAUSE MENU + SETTINGS ─────────────────────────────────────
import { gameState as state } from '../core/state.js';
import { renderer, postfx } from '../engine/renderer.js';
import { releasePointerLock, input } from '../input/input.js';
import { isMobileDevice } from '../engine/viewport.js';
import { audioVolume, setAudioMuted } from '../audio/audio.js';
import { beginRunPauseClock, endRunPauseClock } from '../progression/scoring.js';
import { resetCombo } from '../combat/damage.js';
import { stopMusic, applyMusicVolume } from '../audio/music.js';
import { finishBossSpawn } from '../enemies/spawn.js';
import { bumpGameRun, restartLoop, startGame } from '../main.js';
import { clearSpawnQueue } from '../enemies/spawn.js';
import { syncBombBtn } from './hud.js';
import { updateBestLabel } from './leaderboard.js';
import { storageGetJSON, storageSetJSON, storageSet } from '../services/storage.js';

// Настройки (сохраняются)
export let mouseSens=1.0;
{
  const s=storageGetJSON('dcx3d_settings',{});
  if(typeof s.sens==='number') mouseSens=Math.max(.3,Math.min(2.5,s.sens));
  if(typeof s.sfx==='number') audioVolume.sfx=Math.max(0,Math.min(1,s.sfx));
  if(typeof s.music==='number') audioVolume.music=Math.max(0,Math.min(1,s.music));
}
function saveSettings(){
  storageSetJSON('dcx3d_settings',{sens:mouseSens,sfx:audioVolume.sfx,music:audioVolume.music});
}
export function getMouseSens(){ return mouseSens; }

function syncSettingsUI(){
  const sens=document.getElementById('set-sens'),sfx=document.getElementById('set-sfx'),mus=document.getElementById('set-music');
  if(sens){sens.value=mouseSens;document.getElementById('set-sens-val').textContent=mouseSens.toFixed(1);}
  if(sfx){sfx.value=audioVolume.sfx;document.getElementById('set-sfx-val').textContent=Math.round(audioVolume.sfx*100)+'%';}
  if(mus){mus.value=audioVolume.music;document.getElementById('set-music-val').textContent=Math.round(audioVolume.music*100)+'%';}
  const bl=document.getElementById('set-bloom');
  if(bl){bl.value=postfx.bloomEnabled?1:0;document.getElementById('set-bloom-val').textContent=postfx.bloomEnabled?'ВКЛ':'ВЫКЛ';}
  const cr=document.getElementById('set-crt');
  if(cr){cr.value=postfx.crtEnabled?1:0;document.getElementById('set-crt-val').textContent=postfx.crtEnabled?'ВКЛ':'ВЫКЛ';}
}
export function pauseGame(){
  if(state.phase!=='play') return;
  beginRunPauseClock();
  resetCombo();
  state.phase='paused';
  renderer.setAnimationLoop(null);
  setAudioMuted(true);
  releasePointerLock();
  syncSettingsUI();
  document.getElementById('pause-overlay').style.display='flex';
}
export function resumeGame(){
  if(state.phase!=='paused') return;
  document.getElementById('pause-overlay').style.display='none';
  endRunPauseClock();
  setAudioMuted(false);
  state.phase='play';
  restartLoop();
  syncBombBtn();
  // Если пауза прервала intro босса — доспавним сейчас
  if(state.bossPending&&!state.bossAlive) finishBossSpawn();
  if(!isMobileDevice&&!input.mouseLocked){
    const c=document.getElementById('c');
    if(c&&c.requestPointerLock) c.requestPointerLock();
  }
}
function quitToMenu(){
  bumpGameRun();
  endRunPauseClock();
  clearSpawnQueue();
  state.bossPending=false;
  stopMusic();
  document.getElementById('pause-overlay').style.display='none';
  state.phase='menu';
  renderer.setAnimationLoop(null);
  const ol=document.getElementById('overlay'); ol.style.display='flex';
  document.body.classList.remove('playing');
  document.getElementById('ol-title').innerHTML='ДЕРЬМОВОЕ<span>РОЖДЕСТВО 3D</span>';
  document.getElementById('ol-sub').textContent='☃ СПАСИ ПРИНЦЕССУ. УСТРОЙ ПРАЗДНИК. НАСРИ ВСЕМ. ☃';
  document.getElementById('ol-score').style.display='none';
  document.getElementById('ol-stats').style.display='none';
  document.getElementById('ol-btn').textContent='▶ НАЧАТЬ';
  updateBestLabel();
}
document.getElementById('pause-btn').addEventListener('click',pauseGame);
document.getElementById('pause-btn').addEventListener('touchstart',e=>{e.preventDefault();pauseGame();},{passive:false});
document.getElementById('resume-btn').addEventListener('click',resumeGame);
document.getElementById('quit-btn').addEventListener('click',quitToMenu);
document.getElementById('restart-btn').addEventListener('click',()=>{
  document.getElementById('pause-overlay').style.display='none';
  state.phase='play';
  startGame().catch(e=>console.error(e));
});
(function bindSettings(){
  const sens=document.getElementById('set-sens'),sfx=document.getElementById('set-sfx'),mus=document.getElementById('set-music');
  sens.addEventListener('input',()=>{mouseSens=parseFloat(sens.value);document.getElementById('set-sens-val').textContent=mouseSens.toFixed(1);saveSettings();});
  sfx.addEventListener('input',()=>{audioVolume.sfx=parseFloat(sfx.value);document.getElementById('set-sfx-val').textContent=Math.round(audioVolume.sfx*100)+'%';saveSettings();});
  mus.addEventListener('input',()=>{audioVolume.music=parseFloat(mus.value);document.getElementById('set-music-val').textContent=Math.round(audioVolume.music*100)+'%';applyMusicVolume();saveSettings();});
  const bl=document.getElementById('set-bloom');
  if(bl) bl.addEventListener('input',()=>{
    postfx.bloomEnabled=parseFloat(bl.value)>=1 && !!postfx.composer;
    document.getElementById('set-bloom-val').textContent=postfx.bloomEnabled?'ВКЛ':'ВЫКЛ';
    storageSet('xmas3d_bloom',postfx.bloomEnabled?'1':'0');
  });
  const cr=document.getElementById('set-crt');
  if(cr) cr.addEventListener('input',()=>{
    postfx.crtEnabled=parseFloat(cr.value)>=1 && !!postfx.crtPass;
    document.getElementById('set-crt-val').textContent=postfx.crtEnabled?'ВКЛ':'ВЫКЛ';
    storageSet('xmas3d_crt',postfx.crtEnabled?'1':'0');
  });
})();
