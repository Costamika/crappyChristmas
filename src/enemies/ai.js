// ── ENEMY AI (преследование, атаки, рывок, ближний бой) ─────
import { ETYPES, ENEMY_WINDUP } from '../config.js';
import { gameState as state } from '../core/state.js';
import { player } from '../player/player.js';
import { moveEnemy, mapBlockedR, findFloorSpot } from '../world/collision.js';
import { losClear } from '../main.js';
import { showMsg, bossWrapEl, bossFillEl } from '../ui/hud.js';
import { sfxEnemyAttack, sfxEnemyStomp, sfxEnemyApproach } from '../audio/sfx.js';
import { activePerks } from '../progression/perks.js';
import { playerHurt } from '../combat/damage.js';
import { enemies, eprojs, spawnEnemyProjectile, updateEnemySpawnFx, updateEnemyVisual, updateHPBar, syncEnemyMud, updateStunStar } from './enemy.js';
import { updateCorpse, removeCorpse } from '../combat/effects.js';

export function enemyShoots(type){return ETYPES[type]?.shootR!=null;}

export function enemyAggroRange(e){
  if(e.aggroR!=null) return e.aggroR;
  const cfg=ETYPES[e.type];
  if(enemyShoots(e.type)) return (cfg.shootR||16)+2;
  return cfg.aggroRange||5.5;
}

export function aliveEnemyCount(){
  let n=0;
  for(let i=0;i<enemies.length;i++) if(!enemies[i].dead) n++;
  return n;
}


export function kickEnemyStomp(e){
  e._forceStomp=true;
  e._stompReady=true;
}


export function updateEnemies(dt){
  // Enemies
  for(let i=enemies.length-1;i>=0;i--){
    const e=enemies[i];
    if(e.dead){
      updateCorpse(e,dt);
      if(e.corpseLife<=0){
        removeCorpse(e);
        enemies.splice(i,1);
      }
      continue;
    }
    // Материализация (телепорт): пока идёт — враг не двигается и не атакует
    if(e.spawnT>0){
      const sdist=Math.hypot(player.x-e.x,player.z-e.z);
      updateEnemySpawnFx(e,dt,sdist);
      updateHPBar(e);
      continue;
    }
    if(e.hitFlash>0) e.hitFlash=Math.max(0,e.hitFlash-dt);
    if(e.mudded>0)e.mudded-=dt;
    if(e.mudSplats?.length){
      for(let j=e.mudSplats.length-1;j>=0;j--){
        e.mudSplats[j].life-=dt;
        if(e.mudSplats[j].life<=0){e.mudSplats.splice(j,1);e._mudDirty=true;}
      }
    }
    syncEnemyMud(e);
    const edx=player.x-e.x, edz=player.z-e.z, dist=Math.hypot(edx,edz);
    // LOS один раз за кадр — для melee, дальнего огня и визуала
    const eLos=losClear(player.x,player.z,e.x,e.z);
    if(e.stunned>0){
      e.stunned-=dt;
      e.moving=false;
      updateStunStar(e,dt);
      updateEnemyVisual(e,dt,dist,eLos);
      updateHPBar(e);
      continue;
    }
    if(e.stunStar) e.stunStar.visible=false;
    const mudSlow=activePerks.has('mud_slow')?0.18:0.3;
    const spd2=(e.mudded>0?e.speed*mudSlow:e.speed)*dt;
    const ox=e.x, oz=e.z;
    const ar=enemyAggroRange(e);
    if(dist>ar+2.5) e.aggroed=false;

    if(enemyShoots(e.type)){
      const sr=e.cfg.shootR||16;
      if(dist>sr*.35&&dist<sr&&dist>0.05){
        moveEnemy(e, edx/dist*spd2, edz/dist*spd2);
      } else if(dist<sr*.3&&dist>0.05){
        moveEnemy(e, -edx/dist*spd2, -edz/dist*spd2);
      }
      if(dist<sr+2&&eLos&&!e.aggroed){
        e.aggroed=true;
        kickEnemyStomp(e);
        sfxEnemyAttack(1.15,e.x,e.z);
        if(e.shootTimer<ENEMY_WINDUP+.12) e.shootTimer=ENEMY_WINDUP+.12;
      }
      const shotT=e.shootTimer;
      e.shootTimer-=dt;
      if(dist<sr+2&&eLos&&shotT>ENEMY_WINDUP&&e.shootTimer<=ENEMY_WINDUP&&!e.windupLaugh){
        e.windupLaugh=true;
        sfxEnemyAttack(.9,e.x,e.z);
      }
      if(e.shootTimer>ENEMY_WINDUP+.2) e.windupLaugh=false;
      if(e.shootTimer<=0&&dist<sr+2&&eLos){
        const baseCool=e.cfg.shootCool||2;
        const coolMul=(e.type==='boss'&&e.hp<e.maxHp*.5)?0.7:1;
        e.shootTimer=baseCool*coolMul+Math.random();
        e.windupLaugh=false;
        const a=Math.atan2(edx,edz), spread=e.type==='boss'?3:1;
        for(let s=0;s<spread;s++){
          const sa=a+(s-(spread-1)/2)*.15;
          eprojs.push(spawnEnemyProjectile(e.x,.5,e.z,Math.sin(sa)*8,Math.cos(sa)*8,e.dmg2||e.dmg,e.type==='boss'));
        }
      } else if(e.shootTimer<=0&&dist<sr+2&&!eLos){
        // нет LOS — чуть откладываем выстрел, не «стреляем сквозь стену»
        e.shootTimer=.35+Math.random()*.25;
      }
    } else {
      // Рывок (charge) для ближнего боя — grunt/elite резко бросаются на игрока
      if(e.dashCD>0) e.dashCD-=dt;
      if(e.dashT>0){
        e.dashT-=dt;
        const dashSpd=e.speed*e.dashMul*dt;
        if(dist>.5) moveEnemy(e, edx/dist*dashSpd, edz/dist*dashSpd);
      } else {
        if(dist>.5) moveEnemy(e, edx/dist*spd2, edz/dist*spd2);
        if(e.canDash&&e.aggroed&&e.dashCD<=0&&e.mudded<=0&&dist>2.2&&dist<7&&eLos){
          e.dashT=e.type==='elite'?.55:.42;
          e.dashMul=(e.type==='elite'?2.4:3.0)*(e.dashMul||1);
          e.dashCD=e.type==='elite'?4.5:3.2;
          e.hitFlash=.12;
          sfxEnemyApproach(.6,.2,e.x,e.z);
        }
      }
      if(!e.aggroed&&dist<ar){
        e.aggroed=true;
        kickEnemyStomp(e);
        sfxEnemyAttack(1.05,e.x,e.z);
      }
    }

    const eMoved=Math.hypot(e.x-ox,e.z-oz)>.008;
    e.moving=eMoved;
    // Heading (для 8-ракурсной подачи спрайта в стиле Doom)
    if(eMoved){
      e.faceAngle=Math.atan2(e.x-ox,e.z-oz);
    } else if(e.faceAngle===undefined){
      e.faceAngle=Math.atan2(edx,edz);
    }
    if(e.aggroed&&eMoved&&dist<ar+1.5){
      e.chaseSndT=(e.chaseSndT||0)-dt;
      if(e.chaseSndT<=0){
        e.chaseSndT=1.8+Math.random()*1.2;
        const vol=Math.max(.22,(1-dist/(ar+1.5))*.55);
        sfxEnemyApproach(vol,.3,e.x,e.z);
      }
    }
    if(mapBlockedR(e.x,e.z,e.r*.7)){
      const spot=findFloorSpot(e.x,e.z,e.r*.7);
      e.x=spot.x; e.z=spot.z;
    }
    // Melee
    if(dist<(e.cfg.meleeR||1.2)&&eLos){
      if(playerHurt(e.dmg*dt,'#ff000055',.18)) return true;
    }
    updateEnemyVisual(e,dt,dist,eLos);
    updateHPBar(e);
    if(e.type==='boss'){
      if(e.hp<e.maxHp*.5&&!e._rage){
        e._rage=true;
        showMsg('⚠ САНТА В ЯРОСТИ — стреляет чаще!');
      }
      bossWrapEl.style.display='flex';
      bossFillEl.style.width=(e.hp/e.maxHp*100)+'%';
    }
  }
  return false;
}
