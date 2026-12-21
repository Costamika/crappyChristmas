// ── PRINCESS ──────────────────────────────────────────────────
import * as THREE from 'three';
import { gameState as state } from '../core/state.js';
import { player } from '../player/player.js';
import { camera } from '../engine/camera.js';
import { scene } from '../engine/scene.js';
import { SPAWN_ZONES } from '../world/map.js';
import { isWalkable, findFloorSpot } from '../world/collision.js';
import { MUD_COLORS } from '../config.js';
import { makeSpriteMesh, PRINCESS_SCALE } from '../enemies/enemy.js';
import { showMsg } from './hud.js';
import { losClear } from '../main.js';

export let princess=null;
const _mvFwd=new THREE.Vector3(), _pndc=new THREE.Vector3(), _toPrincess=new THREE.Vector3();
const PRINCESS_LINES={
  enemyKilled:['Ура!','Так им!','Молодец!','💪'],
  playerHurt:['Держись!','Осторожно!','Ай!'],
  mudHit:['ТЫ ЧТО?!','ГРЯЗНУЛЯ!','😱 НЕТ!'],
  mudFull:['ВСЁ ГРЯЗНО!','ТЫ МЕНЯ ОБЛЕЛ!','😱 Я ОКРУЖЕНА ГРЯЗЬЮ!'],
  playerNear:['Не подходи!','Отойди!','Эй!'],
};
const princessSpeechEl=document.getElementById('princess-speech');
let princessSpeechT=0,princessNearT=0;
export function princessTakeHit(){
  if(!princess||state.phase!=='play') return false;
  princess.mudHits=(princess.mudHits||0)+1;
  princess.hitFlash=0.35;
  princess.mudded=2; princess.scared=1;
  if(princess.sprite.material) princess.sprite.material.color.setHex(0xff69b4);
  const reached=princess.mudHits>=princess.maxMudHits;
  if(reached){
    princess.fullyMudded=true;
    princessSay('mudFull');
    // Финальное попадание — дополнительные пятна, чтобы принцесса была вся в грязи
    if(!princess.mudSplats) princess.mudSplats=[];
    for(let i=0;i<8;i++){
      princess.mudSplats.push({
        xOff:(Math.random()-.5)*.9,
        yOff:.05+Math.random()*.85,
        r:.10+Math.random()*.16,
        life:6+Math.random()*4,
        maxLife:10,
        color:MUD_COLORS[i%MUD_COLORS.length],
        drip:Math.random()<.5,
        dripH:.05+Math.random()*.12,
      });
    }
    if(princess.mudSplats.length>26) princess.mudSplats.splice(0,princess.mudSplats.length-26);
    princess._mudDirty=true;
  }
  return reached;
}

export function princessUpdateFlash(dt){
  if(!princess) return;
  if(princess.hitFlash>0){
    princess.hitFlash=Math.max(0,princess.hitFlash-dt);
    if(princess.hitFlash<=0&&princess.sprite.material){
      // После вспышки возвращаем обычный цвет; в полностью облитом состоянии — бурый оттенок
      princess.sprite.material.color.setHex(princess.fullyMudded?0x8b5e3c:0xffffff);
    }
  }
}

export function princessSay(key){
  if(!princess||!princessSpeechEl) return;
  const lines=PRINCESS_LINES[key];
  if(!lines) return;
  princessSpeechEl.textContent=lines[Math.floor(Math.random()*lines.length)];
  princessSpeechEl.style.display='block';
  princessSpeechEl.style.opacity='1';
  princessSpeechT=2.2;
}

export function spawnPrincess(){
  _mvFwd.set(0,0,-1).applyEuler(camera.rotation);
  _mvFwd.y=0;
  if(_mvFwd.lengthSq()>1e-6) _mvFwd.normalize();
  else _mvFwd.set(0,0,-1);
  let px=player.x+_mvFwd.x*9;
  let pz=player.z+_mvFwd.z*9;
  if(!isWalkable(px,pz,.4)){
    const spot=findFloorSpot(px,pz,.4);
    px=spot.x; pz=spot.z;
    if(Math.hypot(px-player.x,pz-player.z)<8){
      for(const z of SPAWN_ZONES){
        if(Math.hypot(z.x-player.x,z.z-player.z)>8&&isWalkable(z.x,z.z,.4)){px=z.x;pz=z.z;break;}
      }
    }
  }
  const sprite=makeSpriteMesh('princess');
  sprite.scale.set(PRINCESS_SCALE[0],PRINCESS_SCALE[1],1);
  sprite.position.set(px,.7,pz);
  scene.add(sprite);
  const pLight=new THREE.PointLight(0xff69b4,2.2,10);
  pLight.position.set(px,1.5,pz);
  scene.add(pLight);
  const ring=new THREE.Mesh(
    new THREE.RingGeometry(0.5,0.62,28),
    new THREE.MeshBasicMaterial({color:0xff69b4,transparent:true,opacity:0.4,side:THREE.DoubleSide})
  );
  ring.rotation.x=-Math.PI/2;
  ring.position.set(px,0.03,pz);
  scene.add(ring);
  princess={x:px,z:pz,sprite,light:pLight,ring,mudded:0,scared:0,fleeAngle:0,wanderAngle:Math.random()*Math.PI*2,wanderTimer:2,bobPhase:0,mudHits:0,maxMudHits:3,hitFlash:0,fullyMudded:false,mudSplats:[],tintBase:null};
  princessNearT=0;
  document.getElementById('wave-txt').textContent='👸 ПРИНЦЕССА';
  showMsg('👸 ПРИНЦЕССА! ДОГОНИ И ОБЛЕЙ ГРЯЗЬЮ! 💩');
}

export function updatePrincessHUD(){
  const el=document.getElementById('princess-hint');
  if(!el||!princess||state.phase!=='play'){if(el)el.style.display='none';return;}
  const dist=Math.hypot(princess.x-player.x,princess.z-player.z);
  const hits=princess.mudHits||0;
  const max=princess.maxMudHits||3;
  const progress=hits+'/'+max;
  if(hits>=max){
    el.textContent='👸 ОБЛИТА ('+progress+')! Подойди вплотную';
  }else if(princess.mudded>0){
    el.textContent='👸 ОБЛИТА ('+progress+')! Подойди ближе ('+dist.toFixed(0)+'м)';
  }else if(hits>0){
    el.textContent='👸 Принцесса '+dist.toFixed(0)+'м — попадания '+progress;
  }else{
    el.textContent='👸 Принцесса '+dist.toFixed(0)+'м — облей грязью!';
  }
  el.style.display='block';
}

export function updatePrincessMarker(){
  const el=document.getElementById('princess-marker');
  if(!el||!princess||state.phase!=='play'){if(el)el.style.display='none';return;}
  _pndc.set(princess.x,0.85,princess.z);
  _pndc.project(camera);
  const onScreen=_pndc.z<1&&Math.abs(_pndc.x)<0.92&&Math.abs(_pndc.y)<0.88;
  if(onScreen&&losClear(player.x,player.z,princess.x,princess.z)){el.style.display='none';return;}
  const dx=princess.x-player.x, dz=princess.z-player.z;
  _mvFwd.set(0,0,-1).applyEuler(camera.rotation);
  _mvFwd.y=0; _mvFwd.normalize();
  _toPrincess.set(dx,0,dz).normalize();
  const rel=Math.atan2(_mvFwd.x*_toPrincess.z-_mvFwd.z*_toPrincess.x, _mvFwd.dot(_toPrincess));
  const W=window.innerWidth, H=window.innerHeight, m=48;
  el.style.display='block';
  el.style.left=(W/2+Math.sin(rel)*Math.min(W*.4-m,H*.35-m))+'px';
  el.style.top=(H/2-Math.cos(rel)*Math.min(W*.4-m,H*.35-m))+'px';
  el.style.color=princess.mudded>0?'#8B5E3C':'#ff69b4';
}
export function resetPrincess(){
  if(princess){
    princess.mudHits=0; princess.hitFlash=0;
    princess.fullyMudded=false;
    if(princess.mudSplats) princess.mudSplats.length=0;
    scene.remove(princess.sprite);scene.remove(princess.light);
    // Освобождаем эксклюзивные ресурсы принцессы (не общие текстуры ENEMY_TEX)
    if(princess.sprite.material) princess.sprite.material.dispose();
    if(princess.sprite.userData?.mudTex) princess.sprite.userData.mudTex.dispose();
    if(princess.ring){
      scene.remove(princess.ring);
      princess.ring.geometry.dispose();
      if(princess.ring.material) princess.ring.material.dispose();
    }
    princess=null;
  }
}
export function resetPrincessSpeech(){
  princessSpeechT=0; princessNearT=0;
  if(princessSpeechEl) princessSpeechEl.style.display='none';
}
export function tickPrincessNear(dist,dt){
  if(dist>=5) return;
  princessNearT-=dt;
  if(princessNearT<=0){
    princessNearT=3+Math.random()*2;
    princessSay('playerNear');
  }
}
export function updatePrincessSpeech(dt){
  if(princessSpeechT>0){
    princessSpeechT-=dt;
    if(princessSpeechEl&&princess){
      _pndc.set(princess.x,1.4,princess.z).project(camera);
      const sx=((_pndc.x+1)/2)*window.innerWidth;
      const sy=((1-_pndc.y)/2)*window.innerHeight-60;
      princessSpeechEl.style.left=sx+'px';
      princessSpeechEl.style.top=sy+'px';
      princessSpeechEl.style.transform='translate(-50%,-100%)';
      if(princessSpeechT<0.5) princessSpeechEl.style.opacity=String(princessSpeechT/0.5);
      if(princessSpeechT<=0) princessSpeechEl.style.display='none';
    }
  }
}
