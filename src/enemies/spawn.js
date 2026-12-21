// ── SPAWN (волны, телепорт, босс) ────────────────────────────
import { ETYPES, ENEMY_WINDUP, WAVE_COMP, WAVE_MSG, WAVE_FAR_SPAWN } from '../config.js';
import { gameState as state } from '../core/state.js';
import { scene } from '../engine/scene.js';
import { CS, SPAWN_ZONES, cellFree } from '../world/map.js';
import { resolveSpawnPos, mapBlockedR } from '../world/collision.js';
import { player } from '../player/player.js';
import { showMsg } from '../ui/hud.js';
import { sfxEnemyAttack, sfxWarpIn } from '../audio/sfx.js';
import { difficulty } from '../progression/difficulty.js';
import { enemies, ENEMY_BASE_Y, makeSpriteMesh, setEnemySpriteScale, makeEnemyShadow, makeEnemyAura, makeHPBar, attachSpawnFx } from './enemy.js';
import { enemyShoots, kickEnemyStomp } from './ai.js';

export function spawnEnemyAt(type, x, z, {aggro=false}={}){
  const cfg=ETYPES[type];
  const spawnR=Math.max(0.45,cfg.r*.85);
  const pos=resolveSpawnPos(x,z,spawnR);
  const ex=pos.x, ez=pos.z;
  const sprite=makeSpriteMesh(type);
  setEnemySpriteScale(sprite,type,cfg);
  const shadow=makeEnemyShadow();
  scene.add(shadow);
  let aura=null;
  if(type==='elite'||type==='boss'){
    aura=makeEnemyAura(type);
    scene.add(aura);
  }
  sprite.position.set(ex,ENEMY_BASE_Y,ez);
  scene.add(sprite);
  const hpv=Math.round(cfg.hp*difficulty.ehp);
  const e={
    type,x:ex,z:ez,
    hp:hpv,maxHp:hpv,
    r:cfg.r,speed:cfg.speed*difficulty.espeed,
    reward:cfg.reward,dmg:(cfg.dmg||0)*difficulty.edmg,dmg2:(cfg.dmg2||0)*difficulty.edmg,
    mudded:0,mudSplats:[],stunned:0,hitFlash:0,dead:false,
    fallT:0,corpse:false,corpseLife:0,
    poop:false,poopGrowT:0,poopSeed:0,
    vapors:null,vaporPhase:0,vaporMeshes:null,
    fallMesh:null,poopPile:null,
    shootTimer:(cfg.shootCool||2)+Math.random(),
    canDash:(type==='grunt'||type==='elite'),dashT:0,dashCD:1.5+Math.random()*2,dashMul:1,
    aggroed:!!aggro,windupLaugh:false,chaseSndT:.8+Math.random(),
    bobPhase:Math.random()*Math.PI*2,moving:false,faceAngle:undefined,_dirShade:1,
    _stompIdx:Math.floor(Math.random()*Math.PI*2*1.9/Math.PI),_stompReady:false,
    sprite,shadow,aura,cfg,
    hpBar:makeHPBar(),
    // 1.5 разнообразие через данные (лёгкое ±15%, поведение не трогаем логику — только разброс)
    aggroR:cfg.aggroRange!=null ? cfg.aggroRange*(0.85+Math.random()*.3) : null,
    dashMul:0.9+Math.random()*.2,
  };
  scene.add(e.hpBar);
  enemies.push(e);
  if(aggro){
    kickEnemyStomp(e);
    sfxEnemyAttack(1.05,ex,ez);
    if(enemyShoots(type)) e.shootTimer=ENEMY_WINDUP+.08;
  } else {
    // Эффект телепортации при обычном появлении (не для ambush-спавна)
    attachSpawnFx(e,ex,ez);
    sfxWarpIn(Math.hypot(ex-player.x,ez-player.z),ex,ez);
  }
  return e;
}

export function spawnEnemy(type, preferFar=false){
  const cfg=ETYPES[type];
  const spawnR=Math.max(0.45,cfg.r*.85);
  const valid=SPAWN_ZONES.filter(z=>!mapBlockedR(z.x,z.z,spawnR));
  const pool=valid.length?valid:SPAWN_ZONES.filter(z=>cellFree(Math.floor(z.x/CS),Math.floor(z.z/CS)));
  const shuffled=[...(pool.length?pool:SPAWN_ZONES)].sort(()=>Math.random()-.5);
  const minDist=preferFar?12:8;
  let best=null;
  for(const z of shuffled){
    const d=Math.hypot(z.x-player.x,z.z-player.z);
    if(d>minDist&&!mapBlockedR(z.x,z.z,spawnR)){best=z;break;}
  }
  if(!best){
    let bestDist=-1;
    for(const z of shuffled){
      if(!mapBlockedR(z.x,z.z,spawnR)){
        const d=Math.hypot(z.x-player.x,z.z-player.z);
        if(d>bestDist){bestDist=d;best=z;}
      }
    }
  }
  if(!best) best={x:16*CS+CS/2,z:16*CS+CS/2};
  const pos=resolveSpawnPos(best.x,best.z,spawnR);
  spawnEnemyAt(type,pos.x,pos.z);
}


// ── MANAGED SPAWN QUEUE (паузо-устойчивая очередь появления) ───
let spawnQueue=[];      // {type, preferFar}
let spawnTimer=0;       // мс до следующего спавна
let spawnRunId=0;       // защита от устаревших волн
let spawnActive=false;  // очередь идёт

export function clearSpawnQueue(){
  spawnQueue=[]; spawnTimer=0; spawnActive=false; spawnRunId=0;
  state.waveActive=false; state.waveSpawning=false;
}

export function updateSpawnQueue(dt){
  if(!spawnActive||spawnRunId!==state.gameRunId){
    if(spawnActive) clearSpawnQueue();
    return;
  }
  // Пауза — стопорим очередь, сохраняя остаток времени
  if(state.phase!=='play'){ return; }
  spawnTimer-=dt*1000;
  if(spawnTimer<=0){
    const next=spawnQueue.shift();
    if(next){
      spawnEnemy(next.type,next.preferFar);
      spawnTimer+=400; // текущая задержка между Appearance
    } else {
      spawnActive=false;
      spawnRunId=0;
      state.waveActive=false;
      state.waveSpawning=false;
    }
  }
}

// ── WAVE LOGIC ────────────────────────────────────────────────
export function spawnWave(w){
  clearSpawnQueue();
  const rid=state.gameRunId;
  spawnRunId=rid;
  const counts=WAVE_COMP[w]||{grunt:2+w,elf:Math.max(0,w-1),carrot:Math.floor(w/2),elite:w>3?1:0};
  const allSpawns=[];
  for(const[type,count] of Object.entries(counts)){
    let n=count;
    if(difficulty.countMul!==1) n=Math.max(count>0?1:0,Math.round(count*difficulty.countMul));
    for(let i=0;i<n;i++) allSpawns.push(type);
  }
  // Мини-событие «ОРДА»: на чётных волнах (кроме первой) — доп. волна гру́нтов быстрым потоком
  const horde=(w>=2&&w%2===0);
  if(horde){
    const extra=2+Math.floor(w*difficulty.countMul);
    for(let i=0;i<extra;i++) allSpawns.push('grunt');
  }
  if(allSpawns.length===0){state.waveActive=false;return;}
  spawnQueue=allSpawns.map(type=>({type,preferFar:WAVE_FAR_SPAWN.has(type)}));
  spawnTimer=0;
  spawnActive=true;
  state.waveActive=true;
  state.waveSpawning=false;
  showMsg(WAVE_MSG[w]||`☠ ВОЛНА ${w} НАЧИНАЕТСЯ ☠`);
  if(horde) setTimeout(()=>{ if(state.gameRunId===rid&&state.phase==='play') showMsg('🌊 ОРДА! ДЕРЖИСЬ!'); }, 1400);
}



export function finishBossSpawn(){
  if(!state.bossPending||state.bossSpawned) return;
  state.bossPending=false;
  state.bossSpawned=true;
  state.bossAlive=true;
  spawnEnemy('boss');
  state.waveActive=false;
  state.waveSpawning=false;
}

