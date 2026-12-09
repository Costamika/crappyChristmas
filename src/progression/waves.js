// ── WAVES (зоны, переходы между волнами) ──────────────────────
import { ICE_ZONE_MZ0, ICE_ZONE_MZ1 } from '../world/map.js';
import { gameState as state } from '../core/state.js';
import { spawnWave, finishBossSpawn } from '../enemies/spawn.js';
import { aliveEnemyCount } from '../enemies/ai.js';
import { showMsg } from '../ui/hud.js';
import { spawnPrincess, princess } from '../ui/princess.js';
import { showPerkChoice } from './perks.js';

export function zoneSpeedMul(pmz){return(pmz>=ICE_ZONE_MZ0&&pmz<ICE_ZONE_MZ1)?0.9:1;}
export function zoneKillBonus(pmz){return(pmz>=14&&pmz<21)?1:0;}
export function zoneHint(pmz){
  if(pmz>=ICE_ZONE_MZ0&&pmz<ICE_ZONE_MZ1) return ' — скользко (−10% скорости)';
  if(pmz>=14&&pmz<21) return ' — +1 очко за убийство';
  return '';
}

export function updateWaveProgression(){
  if(aliveEnemyCount()===0 && !state.waveSpawning && !state.waveActive && !princess && !state.bossPending){
    state.waveSpawning=true;
    const rid=state.gameRunId;
    const cw=state.wave;
    if(cw===5&&state.bossSpawned) showMsg('☠ МЕГА-САНТА ПОВЕРЖЕН! ☠');
    else if(cw>0) showMsg(`☃ ВОЛНА ${cw} ПРОЙДЕНА! ☃`);
    setTimeout(()=>{
      if(state.gameRunId!==rid||state.phase!=='play'){state.waveSpawning=false;return;}
      // Домик эльфов / доп. спавн во время паузы между волнами — не скипать их
      if(aliveEnemyCount()>0){state.waveSpawning=false;return;}
      if(cw===5&&state.bossSpawned&&!state.bossAlive){
        spawnPrincess();
        state.waveSpawning=false;
      } else if(cw===4&&!state.bossSpawned&&!state.bossPending){
        state.wave=5;
        state.bossPending=true;
        document.getElementById('wave-txt').textContent='☠ БОСС ☠';
        showMsg('⚠ МЕГА-САНТА ПРИБЛИЖАЕТСЯ ⚠');
        state.waveActive=true;
        setTimeout(()=>{
          if(state.gameRunId!==rid){state.waveActive=false;state.waveSpawning=false;state.bossPending=false;return;}
          // Пауза: оставляем state.bossPending — resumeGame() доспавнит
          if(state.phase!=='play'){state.waveActive=false;state.waveSpawning=false;return;}
          finishBossSpawn();
        },1500);
      } else if(cw<4){
        state.wave++;
        document.getElementById('wave-txt').textContent=`ВОЛНА ${state.wave}`;
        showPerkChoice(()=>{
          if(state.gameRunId!==rid||state.phase!=='play'){state.waveSpawning=false;return;}
          spawnWave(state.wave);
          state.waveSpawning=false;
        });
      } else {
        state.waveSpawning=false;
      }
    },2800);
  }
}
