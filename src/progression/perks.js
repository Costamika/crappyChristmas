// ── PERKS (улучшения, регенерация HP) ─────────────────────────
import { PERKS } from '../config.js';
import { gameState as state } from '../core/state.js';
import { player, ammoState, BASE_RELOAD_TIME, BASE_PLAYER_SPEED } from '../player/player.js';
import { renderer } from '../engine/renderer.js';
import { input, releasePointerLock } from '../input/input.js';
import { isMobileDevice } from '../engine/viewport.js';
import { eprojs, removeEnemyProjectile } from '../enemies/enemy.js';
import { difficulty } from './difficulty.js';
import { beginRunPauseClock, endRunPauseClock } from './scoring.js';
import { resetCombo } from '../combat/damage.js';
import { restartLoop } from '../main.js';
import { updateHPUI, updateAmmoUI, syncBombBtn } from '../ui/hud.js';
import { setAudioMuted } from '../audio/audio.js';

export const activePerks=new Set();

export function showPerkChoice(onDone){
  const pool=PERKS.filter(p=>!activePerks.has(p.id));
  if(!pool.length){
    if(onDone) onDone();
    return;
  }
  state.perkAfterCallback=onDone;
  beginRunPauseClock();
  resetCombo();
  state.phase='perk';
  setAudioMuted(true);
  renderer.setAnimationLoop(null);
  releasePointerLock();
  input.isShooting=false; input.mouseFwd=false; input.mouseLook=false;
  eprojs.forEach(p=>removeEnemyProjectile(p)); eprojs.length=0;
  const choices=pool.sort(()=>Math.random()-.5).slice(0,Math.min(3,pool.length));
  const box=document.getElementById('perk-choices');
  box.innerHTML='';
  for(const p of choices){
    const btn=document.createElement('button');
    btn.style.cssText='background:#1a2844;color:#fff;border:2px solid #ffdd44;padding:14px 18px;max-width:200px;cursor:pointer;font-family:VT323,monospace;font-size:16px;text-align:left;';
    const desc=p.id==='hp_regen'?`+5 HP каждые 10 сек (до ${difficulty.regenFloor})`:p.desc;
    btn.innerHTML=`<div style="font-size:20px;color:#ffdd44;margin-bottom:6px;">${p.label}</div><div style="color:#aaa;font-size:14px;">${desc}</div>`;
    btn.onclick=()=>applyPerk(p.id);
    box.appendChild(btn);
  }
  document.getElementById('perk-overlay').style.display='flex';
}

export function applyPerk(id){
  activePerks.add(id);
  document.getElementById('perk-overlay').style.display='none';
  if(id==='reload_speed') ammoState.RELOAD_TIME=BASE_RELOAD_TIME*0.6;
  if(id==='ammo_up'){ammoState.MAX_AMMO+=4;ammoState.ammo=ammoState.MAX_AMMO;updateAmmoUI();}
  if(id==='speed_boost') player.speed=BASE_PLAYER_SPEED*1.2;
  endRunPauseClock();
  state.phase='play';
  syncBombBtn();
  setAudioMuted(false);
  restartLoop();
  if(!isMobileDevice && !input.mouseLocked){
    const c=document.getElementById('c');
    if(c&&c.requestPointerLock) c.requestPointerLock();
  }
  const cb=state.perkAfterCallback;
  state.perkAfterCallback=null;
  if(cb) cb();
}

export function tickHpRegen(dt){
  if(!activePerks.has('hp_regen')) return;
  state.hpRegenTimer-=dt;
  if(state.hpRegenTimer<=0){
    state.hpRegenTimer=10;
    const cap=difficulty.regenFloor;
    if(player.hp<cap){player.hp=Math.min(cap,player.hp+5);updateHPUI();}
  }
}
