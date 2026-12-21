// ── COMBAT DAMAGE (урон игроку, смерть врагов, комбо) ─────────
import { CORPSE_LIFE, CORPSE_FALL, COMBO_WINDOW, FLOOR_Y } from '../config.js';
import { gameState as state } from '../core/state.js';
import { scene } from '../engine/scene.js';
import { player } from '../player/player.js';
import { CS } from '../world/map.js';
import { clearSpawnFx, addEnemyMudSplats, syncEnemyMud, ENEMY_BASE_Y } from '../enemies/enemy.js';
import { triggerHitStop, trimCorpses, spawnDmgNumber } from './effects.js';
import { addShake, spawnMudParticle, endGame } from '../main.js';
import { flashHit, announceKillstreak, bossWrapEl, updateHPUI } from '../ui/hud.js';
import { princessSay, princess } from '../ui/princess.js';
import { vibrate } from '../audio/haptics.js';
import { sfxKill, sfxHurt } from '../audio/sfx.js';
import { runStats, scoreEl } from '../progression/scoring.js';
import { zoneKillBonus } from '../progression/waves.js';

let hurtSfxCD=0;
export function tickHurtSfxCD(dt){ if(hurtSfxCD>0) hurtSfxCD-=dt; }
export function resetHurtSfxCD(){ hurtSfxCD=0; }

export function resetCombo(){
  if(state.comboCount>0){
    state.comboCount=0;state.comboTimer=0;state.comboMul=1;
    document.getElementById('combo-hud').style.display='none';
  }
}

export function playerHurt(dmg,flashColor,shakeAmt,armorMul){
  if(player.armor>0){
    const ad=Math.min(player.armor,dmg*(armorMul??0.6));
    player.armor-=ad;dmg-=ad;
  }
  player.hp=Math.max(0,player.hp-dmg);
  runStats.damageTaken+=dmg;
  flashHit(flashColor); addShake(shakeAmt); updateHPUI();
  if(hurtSfxCD<=0){ sfxHurt(); hurtSfxCD=.35; vibrate(dmg>10?[30,20,30]:20); }
  resetCombo();
  if(princess) princessSay('playerHurt');
  if(player.hp<=0){endGame();return true;}
  return false;
}

export function applyEnemyDamage(e,dmg,{stun=.2,hitFlash=.14,mudDur=3,crit=false,dmgNumY=.4}={}){
  e.hp-=dmg; e.mudded=mudDur; e.stunned=stun; e.hitFlash=hitFlash;
  spawnDmgNumber(e.x,ENEMY_BASE_Y+dmgNumY,e.z,dmg,crit,mudDur>0);
  addEnemyMudSplats(e);
  syncEnemyMud(e);
}

export function killEnemy(e){
  if(e.dead) return;
  if(e.spawnT>0){ e.spawnT=0; clearSpawnFx(e); if(e.sprite) e.sprite.material.opacity=1; }
  e.dead=true;
  e.fallT=CORPSE_FALL;
  e.corpse=false;
  e.corpseLife=CORPSE_LIFE;
  e.poop=false;
  e.poopGrowT=0;
  e.poopSeed=Math.random()*1000;
  e.vaporMeshes=null;
  e.vaporPhase=0;
  e.mudSplats=[];
  e.sprite.visible=false;
  if(e.hpBar) e.hpBar.visible=false;
  if(e.shadow) e.shadow.visible=false;
  if(e.aura) e.aura.visible=false;
  if(e.stunStar){ if(e.stunStar.material) e.stunStar.material.dispose(); scene.remove(e.stunStar); e.stunStar=null; }
  trimCorpses();
  state.comboCount++;
  state.comboTimer=COMBO_WINDOW;
  if(state.comboCount>=3) state.comboMul=2;
  const pmz=Math.floor(player.z/CS);
  const reward=(e.reward+zoneKillBonus(pmz))*state.comboMul;
  state.score+=reward;
  scoreEl.textContent=String(Math.round(state.score));
  runStats.kills++;
  if(state.comboCount>runStats.maxCombo) runStats.maxCombo=state.comboCount;
  announceKillstreak(state.comboCount);
  if(state.comboCount>=3){
    const el=document.getElementById('combo-hud');
    el.style.display='block';
    el.textContent=`💩 МЕСИВО ${state.comboCount}  ×2`;
    addShake(.04);
  }
  state.killWatchdog=0;
  if(princess) princessSay('enemyKilled');
  if(e.type==='boss'){state.bossAlive=false;bossWrapEl.style.display='none';triggerHitStop(.28);vibrate([60,40,120]);}
  flashHit('#ffdd4444');
  addShake(e.type==='boss'?.2:.1);
  sfxKill();
  const deathCount=e.type==='boss'?16:e.type==='elite'?12:10;
  for(let i=0;i<deathCount;i++) spawnMudParticle(e.x,FLOOR_Y+.05,e.z,0x6B3A1A,.35+.1*Math.random());
}
