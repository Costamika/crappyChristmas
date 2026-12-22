import {ETYPES,FLOOR_Y,MUD_COLORS,MUD_BOMB_COST} from './config.js';
import { gameState as state } from './core/state.js';
import { storageGet, storageSet } from './services/storage.js';
import { input, keyHeld, clearAllInputState, releasePointerLock, initInput } from './input/input.js';
import { player, BASE_MAX_AMMO, BASE_RELOAD_TIME, BASE_PLAYER_SPEED, ammoState } from './player/player.js';
import * as THREE from 'three';
import { updateIceTextures, makeTexCanvas } from './world/textures.js';
import { renderer, onResize, postfx, initComposer, anyPostFx, setContextRestoredHandler } from './engine/renderer.js';
import { scene } from './engine/scene.js';
import { setZone } from './engine/scene.js';
import { camera } from './engine/camera.js';
import { isMobileDevice, isTouchUI, viewSize } from './engine/viewport.js';
import { MW, MH, CS, tileIdx, tileRaw, mapAt, mapBlocked, isBlocking,
  doorOpen, secretsRev, elfHouseRev, SPAWN_ZONES, elfHouseMeshes,
  ELF_HOUSE_MX, ELF_HOUSE_MZ, ELF_HOUSE_IDX, ELF_HOUSE_HITS_NEEDED, ELF_HOUSE_ELF_COUNT, ELF_HOUSE_ROOF_SCALE, SECRET_WEAPON_MX, SECRET_WEAPON_MZ } from './world/map.js';
import { mapBlockedR, isWalkable, findFloorSpot } from './world/collision.js';
import { elfHouseWinMat, elfHouseDeco, updateSky, setMoonSkyT, assetsReady, loadTextures, updateIceEmissive,
  secretMeshes, doorMeshes, doorList, garlandData, garlandMesh, _garlandXform, _garlandColor } from './world/geometry.js';
import { enemies, eprojs, makeSpriteMesh, PRINCESS_SCALE, syncPrincessMud, syncEnemyMud,
  removeEnemyProjectile, addEnemyMudSplats } from './enemies/enemy.js';
import { triggerHitStop, applyHitStop, clearHitStop, updateDmgNumbers, drawDmgNumbers, clearDmgNumbers, dmgNumbersActive, addWallSplats, updateWallSplats, clearWallSplats, removeCorpse } from './combat/effects.js';
import { killEnemy, playerHurt, resetCombo, tickHurtSfxCD, resetHurtSfxCD, applyEnemyDamage } from './combat/damage.js';
import { updateEnemies, aliveEnemyCount } from './enemies/ai.js';
import { spawnWave, spawnEnemyAt, finishBossSpawn, updateSpawnQueue, clearSpawnQueue } from './enemies/spawn.js';
import { difficulty } from './progression/difficulty.js';
import { addScore, runStats, resetRunStats, beginRunPauseClock, endRunPauseClock, runElapsed, fmtTime } from './progression/scoring.js';
import { zoneSpeedMul, zoneHint, updateWaveProgression } from './progression/waves.js';
import { activePerks, tickHpRegen } from './progression/perks.js';
import { unlockAudio, setAudioMuted, toggleUserMute } from './audio/audio.js';
import { sfxCd, playSfx, sfxShoot, sfxHit, sfxReload, sfxStep, sfxEnemyAttack, sfxDoorOpen, sfxMoonImpact } from './audio/sfx.js';
import { startMusic, stopMusic, updateMusicState, tickHeartbeat, resetHeartbeat } from './audio/music.js';
import { xhairEl, bombBtn, updateHPUI, updateAmmoUI, showMsg, flashHit, pulseBossBar, pulseXhair, syncBombBtn, drawMinimap, markMinimapDirty, markMinimapDynamicDirty, tickXhairPulse, clearXhairPulse, setAmmoLabel } from './ui/hud.js';
import { princess, princessSay, princessTakeHit, princessUpdateFlash, updatePrincessHUD, updatePrincessMarker, updatePrincessSpeech, tickPrincessNear, resetPrincess, resetPrincessSpeech, spawnPrincess } from './ui/princess.js';
import { finishRun, bumpLbSubmitToken } from './ui/leaderboard.js';
import { pauseGame, resumeGame, getMouseSens, mouseSens } from './ui/pause.js';
import { getFsGuard } from './ui/menu.js';
import { perfBeginFrame, perfEndFrame, perfBeginSection, perfEndSection } from './perf.js';
setContextRestoredHandler(()=>{ if(state.phase==='play'){ last=performance.now(); renderer.setAnimationLoop(loop); } });

// ══════════════════════════════════════════════════════════════
//  ДЕРЬМОВОЕ РОЖДЕСТВО 3D — Three.js FPS Engine
// ══════════════════════════════════════════════════════════════

let _lastAmmoLblDual=null;
const _raycaster=new THREE.Raycaster();
const _moonRaycaster=new THREE.Raycaster();
const _screenCenter=new THREE.Vector2(0,0);
const _raySprites=[];

let dualMud=false, secretWeaponTaken=false, secretWeaponPickup=null;
let elfHouseHits=0;
export let elfHouseBroken=false;

// ── LIGHTING ──────────────────────────────────────────────────
const hemiLight=new THREE.HemisphereLight(0x6699cc,0x1a3058,0.58);
scene.add(hemiLight);
const ambient = new THREE.AmbientLight(0x3a5888,0.48);
scene.add(ambient);
const moonFill=new THREE.DirectionalLight(0x88bbee,0.28);
moonFill.position.set(-8,14,10);
scene.add(moonFill);

// Меш луны на небе — можнострелять, заляпывается грязью
const moonGeo=new THREE.SphereGeometry(1.6,24,24);
const moonMat=new THREE.MeshBasicMaterial({color:0xf5e6cc,fog:false});
const moonMesh=new THREE.Mesh(moonGeo,moonMat);
moonMesh.position.set(40,38,26);
moonMesh.userData.isMoon=true;
scene.add(moonMesh);

// Свечение луны (следит за ней при падении)
{
  const c=document.createElement('canvas'); c.width=c.height=128;
  const cx=c.getContext('2d');
  const g=cx.createRadialGradient(64,64,8,64,64,64);
  g.addColorStop(0,'rgba(245,230,204,0.85)');
  g.addColorStop(0.35,'rgba(200,210,255,0.35)');
  g.addColorStop(1,'rgba(120,150,255,0)');
  cx.fillStyle=g; cx.fillRect(0,0,128,128);
  const glowTex=new THREE.CanvasTexture(c);
  const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,fog:false}));
  glow.scale.set(10,10,1);
  moonMesh.add(glow);
  moonMesh.userData.glow=glow;
}

// Состояние луны
let moonHits=0, moonMaxHits=5, moonFalling=false, moonImpacted=false;
let moonFallIgnoreMsg=false;
let moonFallSpeed=0, moonFallAccel=3, moonFallStartY=38;
const MOON_SURFACE_Y=1.6;
const MAX_MOON_SPLATS=24;
let moonSplatMesh=null, moonSplatGeo=null, moonSplatMat=null;
let moonShockwave=null, moonImpactLightT=0, moonFallWarnT=0, moonImpactT=0;
const _moonSplatMtx=new THREE.Object3D();

function ensureMoonSplats(){
  if(moonSplatMesh) return moonSplatMesh;
  // Одна общая геометрия/материал и InstancedMesh на все пятна запуска.
  moonSplatGeo=new THREE.SphereGeometry(.22,8,8);
  moonSplatMat=new THREE.MeshBasicMaterial({color:0x4a2b1a});
  moonSplatMesh=new THREE.InstancedMesh(moonSplatGeo,moonSplatMat,MAX_MOON_SPLATS);
  moonSplatMesh.count=0;
  moonSplatMesh.frustumCulled=false;
  moonMesh.add(moonSplatMesh);
  return moonSplatMesh;
}

function addMoonSplat(x,y,z){
  // После старта падения новые пятна не создаются
  if(moonFalling||moonImpacted) return;
  const m=ensureMoonSplats();
  if(m.count>=MAX_MOON_SPLATS) return;
  const i=m.count++;
  // Локальные координаты: меш луны движется как ребёнок сцены, без поворота/масштаба
  _moonSplatMtx.position.set(
    x-moonMesh.position.x,
    y-moonMesh.position.y,
    z-moonMesh.position.z
  );
  _moonSplatMtx.updateMatrix();
  m.setMatrixAt(i,_moonSplatMtx.matrix);
  m.instanceMatrix.needsUpdate=true;
}

const moonTintEl=(function(){
  const el=document.createElement('div');
  el.id='moon-tint';
  el.style.cssText='position:absolute;inset:0;pointer-events:none;opacity:0;z-index:12;background:radial-gradient(ellipse at center,transparent 35%,rgba(255,20,20,.55) 100%);transition:opacity .35s;';
  const hud=document.getElementById('hud');
  if(hud) hud.appendChild(el);
  return el;
})();

function resetMoon(){
  moonHits=0; moonFalling=false; moonImpacted=false; moonFallSpeed=0; moonFallStartY=38;
  moonMesh.position.set(40,38,26);
  moonMesh.visible=true;
  moonMat.color.setHex(0xf5e6cc);
  const glow=moonMesh.userData.glow;
  if(glow){
    glow.scale.set(10,10,1);
    glow.material.opacity=.9;
    glow.material.color.setHex(0xffffff);
  }
  if(moonSplatMesh){
    moonMesh.remove(moonSplatMesh);
    moonSplatGeo.dispose();
    moonSplatMat.dispose();
    moonSplatMesh=null; moonSplatGeo=null; moonSplatMat=null;
  }
  // Ударная волна/вспышка не должны переживать рестарт
  if(moonShockwave){
    scene.remove(moonShockwave);
    moonShockwave=null;
  }
  moonShockwaveT=0;
  moonImpactLightT=0;
  muzzleLight.intensity=0;
  muzzleLight.visible=false;
  if(muzzleLight.parent===scene) camera.add(muzzleLight);
  moonFallWarnT=0;
  moonImpactT=0;
  moonFallSpeed=0;
  moonFallIgnoreMsg=false;
  moonFill.intensity=0.28;
  moonFill.color.setHex(0x88bbee);
  hemiLight.color.setHex(0x6699cc);
  ambient.color.setHex(0x3a5888);
  scene.fog.color.setHex(0x1a4880);
  setMoonSkyT(0);
  const mh=document.getElementById('moon-hud');
  if(mh){mh.style.display='none';mh.style.color='';mh.style.textShadow='';}
  const mt=document.getElementById('moon-tint');
  if(mt) mt.style.opacity='0';
}

// ── MOON IMPACT / APOCALYPSE ─────────────────────────────────
function spawnMoonShockwave(x,z){
  if(!moonShockwave){
    moonShockwave=new THREE.Mesh(
      new THREE.RingGeometry(.85,1.0,32),
      new THREE.MeshBasicMaterial({color:0xffaa66,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending,fog:false})
    );
    moonShockwave.rotation.x=-Math.PI/2;
    scene.add(moonShockwave);
  }
  moonShockwave.position.set(x,FLOOR_Y+.06,z);
  moonShockwave.scale.setScalar(.6);
  moonShockwave.material.opacity=.95;
  moonShockwaveT=.7;
}
let moonShockwaveT=0;
function updateMoonShockwave(dt){
  if(!moonShockwave) return;
  moonShockwaveT-=dt;
  const t=1-Math.max(0,moonShockwaveT)/.7;
  moonShockwave.scale.setScalar(.6+t*20);
  moonShockwave.material.opacity=.95*(1-t);
  if(moonShockwaveT<=0){
    moonShockwave.visible=false;
    moonShockwave=null;
  }
}
function setMoonImpactLight(x,z,on){
  if(on){
    if(muzzleLight.parent!==scene) scene.add(muzzleLight);
    muzzleLight.position.set(x,2.0,z);
    muzzleLight.color.setHex(0xffaa55);
    muzzleLight.distance=22;
    muzzleLight.decay=1.8;
    muzzleLight.intensity=40;
    muzzleLight.visible=true;
    moonImpactLightT=.65;
  }else{
    muzzleLight.intensity=0;
    muzzleLight.visible=false;
    if(muzzleLight.parent===scene) camera.add(muzzleLight);
  }
}
function updateMoonImpactLight(dt){
  if(moonImpactLightT<=0) return;
  moonImpactLightT-=dt;
  const k=Math.max(0,moonImpactLightT/.65);
  muzzleLight.intensity=40*k*k;
  if(moonImpactLightT<=0) setMoonImpactLight(muzzleLight.position.x,muzzleLight.position.z,false);
}
function spawnMoonImpactDust(x,z){
  for(let i=0;i<46;i++){
    const a=Math.random()*Math.PI*2;
    const r=Math.random()*2.4;
    spawnMudParticle(
      x+Math.cos(a)*r,
      FLOOR_Y+.15+Math.random()*1.6,
      z+Math.sin(a)*r,
      Math.random()<.5?0x6B3A1A:0x8B5E3C,
      .7+Math.random()*1.2
    );
  }
  spawnMudSplash(x,z);
}
function triggerMoonImpact(){
  if(moonImpacted) return;
  moonImpacted=true;
  moonFalling=false;
  const x=moonMesh.position.x, z=moonMesh.position.z;
  flashHit('#ff7744cc');
  addShake(1.15);
  triggerHitStop(.08);
  spawnMoonShockwave(x,z);
  spawnMoonImpactDust(x,z);
  setMoonImpactLight(x,z,true);
  moonImpactT=1.15;
  moonFallWarnT=0;
  showMsg('💥 ЛУНА УПАЛА! АПОКАЛИПСИС!');
  sfxMoonImpact();
  state.phase='impact';
}

const xmasColors=[0xff4444,0x44ff88,0xffdd44,0x5599ff,0xff66bb];
const lightPositions=[[16,16],[8,24],[24,24],[16,5]];
const decorBulbs=[];
lightPositions.forEach(([mx,mz],i)=>{
  const col=xmasColors[i%xmasColors.length];
  const g=new THREE.Mesh(new THREE.SphereGeometry(.1,4,4),new THREE.MeshBasicMaterial({color:col}));
  g.position.set(mx*CS+CS/2,1.35,mz*CS+CS/2);
  g.userData.baseColor=new THREE.Color(col);
  g.userData.phase=Math.random()*6.28;
  g.userData.baseScale=1;
  // Настоящий источник света у гирлянды — небольшой радиус, мягко подсвечивает стены
  const gl=new THREE.PointLight(col,1.1,5.5,2);
  gl.position.copy(g.position);
  scene.add(gl);
  g.userData.light=gl;
  scene.add(g);
  decorBulbs.push(g);
});

// Player flashlight (+ мягкое свечение в луче, видно и на небе)
const FL_BASE_INTENSITY=2.85;
const flashlight=new THREE.SpotLight(0xfff8e8,FL_BASE_INTENSITY,20,Math.PI/5,.42,1.15);
flashlight.position.set(0,.3,0);
camera.add(flashlight);
const flTarget=new THREE.Object3D();
flTarget.position.set(0,0,-1);
camera.add(flTarget);
flashlight.target=flTarget;
const flGlowGeo=new THREE.ConeGeometry(.38,2.4,8,1,true);
flGlowGeo.translate(0,-1.2,0);
flGlowGeo.rotateX(-Math.PI/2);
const flGlow=new THREE.Mesh(
  flGlowGeo,
  new THREE.MeshBasicMaterial({color:0xfff4d8,transparent:true,opacity:.11,depthWrite:false,side:THREE.DoubleSide})
);
flGlow.position.set(0,.3,0);
camera.add(flGlow);
// Muzzle-flash light (единственный, переиспользуемый — вспыхивает только при выстреле)
const muzzleLight=new THREE.PointLight(0xffb060,0,7,1.8);
muzzleLight.position.set(0.3,-0.1,-0.6);
muzzleLight.visible=false;
camera.add(muzzleLight);
scene.add(camera);

// Зональное освещение (без новых источников — только смена цветов существующих)
function applyZoneLighting(pmz){
  let hemi=0x6699cc, amb=0x3a5888, fill=0x88bbee, fog=0x1a4880;
  if(pmz<7){hemi=0x6699cc;amb=0x3a5888;fill=0x88bbee;fog=0x1a4880;}
  else if(pmz<14){hemi=0x7fb2e0;amb=0x224166;fill=0x4488cc;fog=0x0d2a4a;}
  else if(pmz<21){hemi=0xffb366;amb=0x4a3828;fill=0xcc8844;fog=0x2a1a08;}
  else if(pmz<28){hemi=0x88aacc;amb=0x35556a;fill=0x6688aa;fog=0x1a1a2a;}
  else {hemi=0xff6a44;amb=0x6a1f2b;fill=0xcc4444;fog=0x2a0808;}
  hemiLight.color.setHex(hemi);
  ambient.color.setHex(amb);
  moonFill.color.setHex(fill);
  scene.fog.color.setHex(fog);
}

// Снегопад (InstancedMesh)
const SNOW_COUNT=220;
const snowGeo=new THREE.SphereGeometry(0.04,3,3);
const snowMat=new THREE.MeshBasicMaterial({color:0xf0f8ff,transparent:true,opacity:0.75,fog:false});
const snowMesh=new THREE.InstancedMesh(snowGeo,snowMat,SNOW_COUNT);
snowMesh.frustumCulled=true;
scene.add(snowMesh);
const snowData=[];
const _snowMtx=new THREE.Matrix4();
for(let i=0;i<SNOW_COUNT;i++){
  snowData.push({
    x:Math.random()*MW*CS,
    y:0.5+Math.random()*4.5,
    z:Math.random()*MH*CS,
    vy:-(0.4+Math.random()*0.6),
    vx:(Math.random()-0.5)*0.15,
    vz:(Math.random()-0.5)*0.15,
    phase:Math.random()*Math.PI*2,
  });
}
function updateSnow(dt){
  const t=performance.now()*0.001;
  const windX=Math.sin(t*0.5)*0.03;
  for(let i=0;i<SNOW_COUNT;i++){
    const s=snowData[i];
    s.y+=s.vy*dt;
    s.x+=s.vx*dt+windX+Math.sin(t*0.7+s.phase)*0.008;
    s.z+=s.vz*dt+Math.cos(t*0.5+s.phase)*0.006;
    if(s.y<-0.4){
      s.y=4.5+Math.random()*1.5;
      s.x=player.x+(Math.random()-0.5)*28;
      s.z=player.z+(Math.random()-0.5)*28;
    }
    const sx=0.3+0.9*(0.5+0.5*Math.sin(t*2.5+s.phase*1.7));
    _snowMtx.makeTranslation(s.x,s.y,s.z);
    _snowMtx.scale(sx,sx,sx);
    snowMesh.setMatrixAt(i,_snowMtx);
  }
  snowMesh.instanceMatrix.needsUpdate=true;
}
function resetSnowAroundPlayer(){
  for(let i=0;i<SNOW_COUNT;i++){
    const s=snowData[i];
    s.x=player.x+(Math.random()-0.5)*28;
    s.y=0.5+Math.random()*4.5;
    s.z=player.z+(Math.random()-0.5)*28;
  }
}

const _moveFwd=new THREE.Vector3(), _moveRight=new THREE.Vector3(), _upY=new THREE.Vector3(0,1,0);
function playerMoveBasis(){
  const sin=Math.sin(player.angle), cos=Math.cos(player.angle);
  _moveFwd.set(-sin,0,-cos);
  _moveRight.set(cos,0,-sin);
}

let mudParticles=[];
let _simStamp=0;
export function bumpGameRun(){state.gameRunId++;}

// ── TUTORIAL (подсказки на первой волне) ──────────────────────
const tutorialSteps=[
  {msg:'🖱 Двигайся на WASD, целься мышью',t:3.5},
  {msg:'💩 ЛКМ или ПРОБЕЛ — стрелять грязью',t:3.5},
  {msg:'🔥 Клавиша F — грязевая бомба (3 заряда)',t:4},
  {msg:'⚡ Убивай подряд — растёт комбо ×2',t:4},
];
const tutorialStepsTouch=[
  {msg:'📱 Левая половина экрана — ходьба',t:3.6},
  {msg:'👉 Правая половина — свайп: поворот и взгляд вверх/вниз',t:4.2},
  {msg:'💩 Огонь, 💣 бомба (3 заряда). У края экрана камера крутится сама',t:4.2},
  {msg:'⚡ Убивай подряд — растёт комбо ×2',t:3.6},
];
let tutStep=-1,tutTimer=0,tutActive=false,tutSeen=false;
tutSeen=storageGet('dcx3d_tutseen')==='1';
const tutEl=()=>document.getElementById('tutorial');
function endTutorial(){
  tutActive=false;
  const el=tutEl(); if(el) el.classList.remove('on');
  tutSeen=true;
  storageSet('dcx3d_tutseen','1');
}
function startTutorial(){
  if(tutSeen) return;
  tutActive=true; tutStep=-1; tutTimer=1.0;
}
function updateTutorial(dt){
  if(!tutActive) return;
  tutTimer-=dt;
  if(tutTimer>0) return;
  tutStep++;
  const steps=isTouchUI?tutorialStepsTouch:tutorialSteps;
  if(tutStep>=steps.length){ endTutorial(); return; }
  const el=tutEl(); if(!el){ tutActive=false; return; }
  el.textContent=steps[tutStep].msg;
  el.classList.add('on');
  tutTimer=steps[tutStep].t;
}

// ── MUD PARTICLES ─────────────────────────────────────────────
const mudGeo=new THREE.SphereGeometry(.06,4,4);
const iceSteamGeo=new THREE.SphereGeometry(.14,4,4);
const iceSteamMat=new THREE.MeshBasicMaterial({color:0xe8f4ff,transparent:true,opacity:.62,depthWrite:false,fog:false});
const MAX_ICE_STEAM=16;
const MUD_PARTICLE_COLORS=[0x3a1a08,0x4a2208,0x5c3a1a,0x6b3a1a,0x8b5e3c,0x7a4a20];
const mudParticleMats=MUD_PARTICLE_COLORS.map(c=>new THREE.MeshBasicMaterial({color:c,transparent:true,depthWrite:false}));
const MUD_PARTICLE_MAT_IDX=new Map(MUD_PARTICLE_COLORS.map((c,i)=>[c,i]));
const MAX_MUD_PARTICLES=140;
const mudPool=[];
const iceSteamPool=[];
const iceSteam=[];

function acquireMudMesh(matIdx){
  let mesh=mudPool.pop();
  if(!mesh){
    mesh=new THREE.Mesh(mudGeo,mudParticleMats[matIdx]);
    scene.add(mesh);
  }else{
    mesh.material=mudParticleMats[matIdx];
  }
  mesh.visible=true;
  return mesh;
}
function releaseMudMesh(mesh){
  mesh.visible=false;
  mudPool.push(mesh);
}

function acquireIceSteam(){
  let mesh=iceSteamPool.pop();
  if(!mesh){
    mesh=new THREE.Mesh(iceSteamGeo,iceSteamMat);
    scene.add(mesh);
  }
  mesh.visible=true;
  return mesh;
}
function releaseIceSteam(mesh){
  mesh.visible=false;
  iceSteamPool.push(mesh);
}

function spawnProjTrail(x,y,z){
  if(iceSteam.length>=MAX_ICE_STEAM) return;
  const baseScale=.3+Math.random()*.18;
  const mesh=acquireIceSteam();
  mesh.scale.setScalar(baseScale);
  mesh.position.set(x,y,z);
  const maxLife=.45+Math.random()*.2;
  mesh.userData={vy:-.12,vx:(Math.random()-.5)*.2,vz:(Math.random()-.5)*.2,life:maxLife,maxLife,baseScale};
  iceSteam.push(mesh);
}

function burstSnowHit(x,z){
  spawnSnowPuff(x,z);
  spawnProjTrail(x,FLOOR_Y+.12,z);
}

export function spawnMudParticle(x,y,z,color=0x6B3A1A,life=0.5){
  const mi=MUD_PARTICLE_MAT_IDX.has(color)?MUD_PARTICLE_MAT_IDX.get(color):3;
  const mesh=acquireMudMesh(mi);
  mesh.position.set(x,y,z);
  const spd=1+Math.random()*3;
  const ang=Math.random()*Math.PI*2, elv=Math.random()*Math.PI*.5;
  const baseScale=.7+Math.random()*.45;
  mesh.scale.setScalar(baseScale);
  mesh.userData={
    vx:Math.cos(ang)*Math.cos(elv)*spd,
    vy:Math.sin(elv)*spd+1,
    vz:Math.sin(ang)*Math.cos(elv)*spd,
    life,maxLife:life,baseScale
  };
  mudParticles.push(mesh);
  if(mudParticles.length>MAX_MUD_PARTICLES){
    releaseMudMesh(mudParticles.shift());
  }
}

// Взрывная грязь (mud_aoe): круглый спрайт-всплеск с затуханием
const MUD_SPLASH_TEX = makeTexCanvas(64,64,(ctx,w,h)=>{
  const g=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2*0.9);
  g.addColorStop(0,'rgba(255,220,180,.9)');
  g.addColorStop(.4,'rgba(200,140,90,.35)');
  g.addColorStop(1,'rgba(92,58,26,0)');
  ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
});
const MUD_SPLASH_MAT = new THREE.SpriteMaterial({map:MUD_SPLASH_TEX,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false});
const mudSplashPool=[], mudSplashes=[];
const MAX_MUD_SPLASHES=16;
function acquireMudSplash(){ const s=mudSplashPool.pop()||new THREE.Sprite(MUD_SPLASH_MAT); scene.add(s); return s; }
function releaseMudSplash(s){ mudSplashPool.push(s); scene.remove(s); }
export function spawnMudSplash(x,z){
  const s=acquireMudSplash();
  s.position.set(x,FLOOR_Y+.05,z);
  s.scale.setScalar(2.2);
  s.material.opacity=1;
  s.userData={life:.22,maxLife:.22};
  mudSplashes.push(s);
  if(mudSplashes.length>MAX_MUD_SPLASHES){ releaseMudSplash(mudSplashes.shift()); }
}

// ── LIGHTWEIGHT VFX ───────────────────────────────────────────
let flFlickerPhase=0;
const snowPuffs=[], floorDrips=[];
const snowPuffPool=[], floorDripPool=[];
const MAX_SNOW_PUFFS=4, MAX_FLOOR_DRIPS=8;
const snowPuffGeo=new THREE.SphereGeometry(.1,4,4);
const snowPuffMat=new THREE.MeshBasicMaterial({color:0xe8f4ff,transparent:true,opacity:.5,depthWrite:false,fog:false});
const floorDripGeo=new THREE.CircleGeometry(1,6);
const floorDripMat=new THREE.MeshBasicMaterial({color:0x4a2a10,transparent:true,opacity:.45,depthWrite:false,side:THREE.DoubleSide});

function spawnSnowPuff(x,z){
  while(snowPuffs.length>=MAX_SNOW_PUFFS){
    const old=snowPuffs.shift();
    old.visible=false;
    snowPuffPool.push(old);
  }
  let m=snowPuffPool.pop();
  if(!m){
    m=new THREE.Mesh(snowPuffGeo,snowPuffMat);
    scene.add(m);
  }
  m.visible=true;
  const baseS=.25+Math.random()*.2;
  m.position.set(x,FLOOR_Y+.03,z);
  m.scale.setScalar(baseS);
  m.userData={life:.32,maxLife:.32,vx:(Math.random()-.5)*1.2,vz:(Math.random()-.5)*1.2,vy:.25+Math.random()*.2,baseS};
  snowPuffs.push(m);
}

function spawnFloorDrip(x,z){
  while(floorDrips.length>=MAX_FLOOR_DRIPS){
    const old=floorDrips.shift();
    old.mesh.visible=false;
    floorDripPool.push(old.mesh);
  }
  let mesh=floorDripPool.pop();
  if(!mesh){
    mesh=new THREE.Mesh(floorDripGeo,floorDripMat);
    mesh.rotation.x=-Math.PI/2;
    scene.add(mesh);
  }
  mesh.visible=true;
  mesh.position.set(x,FLOOR_Y+.015,z);
  mesh.scale.setScalar(.05);
  mesh.userData={life:.75,maxLife:.75};
  floorDrips.push({mesh});
}

function spawnPickupBurst(x,z,color){
  for(let i=0;i<12;i++){
    const ang=i/12*Math.PI*2+Math.random()*.4;
    const spd=1.6+Math.random()*1.6;
    spawnMudParticle(
      x+Math.sin(ang)*.05,.35,z+Math.cos(ang)*.05,
      color, .38+Math.random()*.12
    );
    const p=mudParticles[mudParticles.length-1];
    if(p){
      p.userData.vx=Math.sin(ang)*spd;
      p.userData.vy=.8+Math.random()*.6;
      p.userData.vz=Math.cos(ang)*spd;
    }
  }
}

function updateSnowPuffs(dt){
  for(let i=snowPuffs.length-1;i>=0;i--){
    const m=snowPuffs[i], u=m.userData;
    u.life-=dt;
    m.position.x+=u.vx*dt; m.position.z+=u.vz*dt;
    m.position.y+=u.vy*dt; u.vy-=dt*1.8;
    const a=Math.max(0,u.life/u.maxLife);
    m.scale.setScalar(u.baseS*(.5+a));
    if(u.life<=0){m.visible=false;snowPuffPool.push(m);snowPuffs.splice(i,1);}
  }
}

function updateFloorDrips(dt){
  for(let i=floorDrips.length-1;i>=0;i--){
    const d=floorDrips[i], u=d.mesh.userData;
    u.life-=dt;
    const t=1-u.life/u.maxLife;
    const s=.05+t*.14;
    d.mesh.scale.set(s,s,s);
    if(u.life<=0){d.mesh.visible=false;floorDripPool.push(d.mesh);floorDrips.splice(i,1);}
  }
}

const _vigEl=document.getElementById('vig');
const _warmEdgeEl=document.getElementById('warm-edge');
const _iceTintEl=document.getElementById('ice-tint');
let _lastVigLow=null, _lastWarmOp='', _lastIceOp='', _lastPrisonOp='', _lastBossOp='';
function updateScreenFx(dt,pmx,pmz){
  const hr=player.hp/player.maxHp;
  const low=hr<.35;
  if(low!==_lastVigLow){ _vigEl.classList.toggle('low-hp',low); _lastVigLow=low; }
  if(low){
    const pulse=0.7+0.3*Math.abs(Math.sin(performance.now()*0.006));
    _vigEl.style.opacity=String(0.7+0.3*pulse*(1-hr/0.35));
  } else {
    _vigEl.style.opacity='1';
  }

  let warm=0;
  for(let dz=-2;dz<=2;dz++) for(let dx=-2;dx<=2;dx++){
    if(tileRaw(pmx+dx,pmz+dz)!==3) continue;
    const wx=(pmx+dx)*CS+CS/2, wz=(pmz+dz)*CS+CS/2;
    const d=Math.hypot(player.x-wx,player.z-wz);
    warm=Math.max(warm,Math.max(0,1-d/(CS*2.4)));
  }
  const warmOp=String(warm*.5);
  if(warmOp!==_lastWarmOp){ _warmEdgeEl.style.opacity=warmOp; _lastWarmOp=warmOp; }

  const iceOp=(pmz>=8&&pmz<14)?'.75':'0';
  if(iceOp!==_lastIceOp){ _iceTintEl.style.opacity=iceOp; _lastIceOp=iceOp; }

  // Тюрьма — тёмная тревожная дымка; камера босса — красная угроза
  let prisonOp='0', bossOp='0';
  if(pmz>=21&&pmz<28) prisonOp=String(.45+.15*Math.abs(Math.sin(performance.now()*0.003)));
  if(pmz>=28) bossOp=String(.35+.15*Math.abs(Math.sin(performance.now()*0.004)));
  const _prisEl=document.getElementById('prison-tint');
  const _bossEl=document.getElementById('boss-tint');
  if(_prisEl){if(prisonOp!==_lastPrisonOp){_prisEl.style.opacity=prisonOp;_lastPrisonOp=prisonOp;}}
  if(_bossEl){if(bossOp!==_lastBossOp){_bossEl.style.opacity=bossOp;_lastBossOp=bossOp;}}

  tickXhairPulse(dt);

  flFlickerPhase+=dt;
  const flick=.93+.07*Math.sin(flFlickerPhase*11)+.03*Math.sin(flFlickerPhase*23.7);
  flashlight.intensity=FL_BASE_INTENSITY*flick;
}

function clearLightVfx(){
  clearXhairPulse();
  _vigEl.classList.remove('low-hp');
  _warmEdgeEl.style.opacity='0';
  _iceTintEl.style.opacity='0';
  _lastVigLow=null; _lastWarmOp=''; _lastIceOp=''; _lastPrisonOp=''; _lastBossOp='';
  document.getElementById('boss-bg').classList.remove('boss-hit');
  flashlight.intensity=FL_BASE_INTENSITY;
  snowPuffs.forEach(m=>{m.visible=false;snowPuffPool.push(m);}); snowPuffs.length=0;
  floorDrips.forEach(d=>{d.mesh.visible=false;floorDripPool.push(d.mesh);}); floorDrips.length=0;
}

// ── PICKUPS, DOORS, WALL SPLATS ───────────────────────────────
const PICKUP_DEFS=[
  {x:4.5,z:4.5,type:'health'},{x:27.5,z:4.5,type:'armor'},
  {x:8.5,z:12.5,type:'ammo'},{x:23.5,z:12.5,type:'health'},
  {x:5.5,z:19.5,type:'ammo'},{x:26.5,z:19.5,type:'armor'},
  {x:16.5,z:25.5,type:'health'},
];
export let pickups=[];

const PICKUP_GLOW={health:0xff4444,armor:0x4488ff,ammo:0xcc8833};

function makePickupSprite(type){
  const c=document.createElement('canvas'); c.width=64; c.height=64;
  const ctx=c.getContext('2d');
  const glow=type==='health'?'#ff4444':type==='armor'?'#4488ff':'#cc8833';
  const grd=ctx.createRadialGradient(32,32,4,32,32,30);
  grd.addColorStop(0,glow+'ff');
  grd.addColorStop(.45,glow+'aa');
  grd.addColorStop(1,'transparent');
  ctx.fillStyle=grd; ctx.beginPath(); ctx.arc(32,32,30,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#1118'; ctx.beginPath(); ctx.arc(32,32,22,0,Math.PI*2); ctx.fill();
  ctx.font='bold 30px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillStyle='#fff';
  ctx.fillText(type==='health'?'❤':type==='armor'?'🛡':'💩',32,33);
  const tex=new THREE.CanvasTexture(c);
  tex.magFilter=tex.minFilter=THREE.NearestFilter;
  const spr=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
  spr.scale.set(.75,.75,1);
  return spr;
}

function makeSecretWeaponSprite(){
  const c=document.createElement('canvas'); c.width=96; c.height=96;
  const ctx=c.getContext('2d');
  const grd=ctx.createRadialGradient(48,48,6,48,48,44);
  grd.addColorStop(0,'#ffaa44ff'); grd.addColorStop(.5,'#cc662288'); grd.addColorStop(1,'transparent');
  ctx.fillStyle=grd; ctx.beginPath(); ctx.arc(48,48,44,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#2a1810'; ctx.fillRect(28,38,40,36);
  ctx.fillStyle='#5C3A1A'; ctx.fillRect(32,42,28,22);
  ctx.fillStyle='#888'; ctx.fillRect(58,44,22,8);
  ctx.fillStyle='#333'; ctx.beginPath(); ctx.arc(78,48,6,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#4a2208'; ctx.beginPath(); ctx.arc(78,48,3,0,Math.PI*2); ctx.fill();
  ctx.font='bold 22px sans-serif'; ctx.textAlign='center'; ctx.fillText('💩',48,28);
  const tex=new THREE.CanvasTexture(c);
  tex.magFilter=tex.minFilter=THREE.NearestFilter;
  const spr=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,fog:false}));
  spr.scale.set(1.1,1.1,1);
  return spr;
}

function initSecretWeapon(){
  if(secretWeaponPickup){
    scene.remove(secretWeaponPickup.sprite); if(secretWeaponPickup.sprite.material?.map) secretWeaponPickup.sprite.material.map.dispose(); if(secretWeaponPickup.sprite.material) secretWeaponPickup.sprite.material.dispose();
    if(secretWeaponPickup.ring){ scene.remove(secretWeaponPickup.ring); secretWeaponPickup.ring.geometry.dispose(); if(secretWeaponPickup.ring.material) secretWeaponPickup.ring.material.dispose(); }
  }
  const wx=SECRET_WEAPON_MX*CS+CS/2, wz=SECRET_WEAPON_MZ*CS+CS/2;
  const sprite=makeSecretWeaponSprite();
  sprite.position.set(wx,.5,wz);
  sprite.visible=false;
  scene.add(sprite);
  const ring=new THREE.Mesh(
    new THREE.RingGeometry(.45,.55,18),
    new THREE.MeshBasicMaterial({color:0xff8833,transparent:true,opacity:.45,side:THREE.DoubleSide,depthWrite:false,fog:false})
  );
  ring.rotation.x=-Math.PI/2;
  ring.position.set(wx,.05,wz);
  ring.visible=false;
  scene.add(ring);
  secretWeaponPickup={sprite,ring,bob:0,wx,wz};
}

function revealSecretWeapon(){
  if(secretWeaponTaken||!secretWeaponPickup) return;
  secretWeaponPickup.sprite.visible=true;
  secretWeaponPickup.ring.visible=true;
}

function resetSecretWeapon(){
  secretWeaponTaken=false;
  dualMud=false;
  document.getElementById('ammo-lbl').textContent='ГРЯЗЬ';
  initSecretWeapon();
}

function updateSecretWeapon(){
  if(secretWeaponTaken||!secretWeaponPickup||!secretWeaponPickup.sprite.visible) return;
  const p=secretWeaponPickup;
  p.bob+=.05;
  const by=.45+Math.sin(p.bob)*.1;
  const pulse=.95+Math.sin(p.bob*.6)*.12;
  p.sprite.position.y=by;
  p.sprite.scale.set(1.1*pulse,1.1*pulse,1);
  if(p.ring){
    p.ring.position.y=.05;
    p.ring.material.opacity=.3+Math.sin(p.bob)*.2;
    p.ring.rotation.z=p.bob*.25;
  }
  if(Math.hypot(player.x-p.wx,player.z-p.wz)<.85){
    secretWeaponTaken=true;
    dualMud=true;
    scene.remove(p.sprite);
    if(p.ring) scene.remove(p.ring);
    secretWeaponPickup=null;
    spawnPickupBurst(p.wx,p.wz,0xff8833);
    ammoState.ammo=ammoState.MAX_AMMO; ammoState.reloading=false; ammoState.reloadT=0;
    document.getElementById('reload-txt').style.display='none';
    updateAmmoUI();
    showMsg('💩💩 ДВОЙНОЙ ГРЯЗЕМЁТ!');
    sfxHit(); flashHit('#ff883366'); addShake(.12);
  }
}

function spawnDoorParticles(mx,mz){
  const wx=mx*CS+CS/2, wz=mz*CS+CS/2;
  for(let i=0;i<10;i++){
    spawnMudParticle(wx,.6+Math.random()*.5,wz,0x6B3A1A,.4+Math.random()*.3);
    const p=mudParticles[mudParticles.length-1];
    if(p){
      const spd=.8+Math.random()*2;
      const ang=Math.random()*Math.PI*2;
      p.userData.vx=Math.sin(ang)*spd;
      p.userData.vy=.5+Math.random()*1.2;
      p.userData.vz=Math.cos(ang)*spd;
    }
  }
}

function initPickups(){
  pickups.forEach(p=>{
    if(p.sprite){ scene.remove(p.sprite); if(p.sprite.material?.map) p.sprite.material.map.dispose(); if(p.sprite.material) p.sprite.material.dispose(); }
    if(p.ring){ scene.remove(p.ring); p.ring.geometry.dispose(); if(p.ring.material) p.ring.material.dispose(); }
  });
  pickups=PICKUP_DEFS.map(p=>{
    const wx=p.x*CS, wz=p.z*CS;
    const sprite=makePickupSprite(p.type);
    sprite.position.set(wx,.4,wz);
    scene.add(sprite);
    const ring=new THREE.Mesh(
      new THREE.RingGeometry(.35,.42,16),
      new THREE.MeshBasicMaterial({color:PICKUP_GLOW[p.type],transparent:true,opacity:.35,side:THREE.DoubleSide,depthWrite:false})
    );
    ring.rotation.x=-Math.PI/2;
    ring.position.set(wx,.04,wz);
    scene.add(ring);
    return{x:wx,z:wz,type:p.type,sprite,ring,taken:false,bob:Math.random()*6};
  });
}

function updatePickups(){
  for(const p of pickups){
    if(p.taken) continue;
    p.bob+=.05;
    const by=.35+Math.sin(p.bob)*.08;
    const pulse=.75+Math.sin(p.bob*.5)*.1;
    p.sprite.position.y=by;
    p.sprite.scale.set(pulse,pulse,1);
    if(p.ring){
      p.ring.position.set(p.x,.04,p.z);
      p.ring.material.opacity=.25+Math.sin(p.bob)*.15;
      p.ring.rotation.z=p.bob*.3;
    }
    if(Math.hypot(player.x-p.x,player.z-p.z)<.9){
      p.taken=true;
      markMinimapDynamicDirty();
      scene.remove(p.sprite);
      if(p.ring) scene.remove(p.ring);
      spawnPickupBurst(p.x,p.z,PICKUP_GLOW[p.type]);
      if(p.type==='health'){
        player.hp=Math.min(player.maxHp,player.hp+30);
        showMsg('❤ +30 HP');
      } else if(p.type==='armor'){
        player.armor=Math.min(player.maxArmor,player.armor+20);
        showMsg('🛡 +20 БРОНЯ');
      } else {
        ammoState.ammo=Math.min(ammoState.MAX_AMMO,ammoState.ammo+4);
        updateAmmoUI();
        showMsg('💩 +4 ГРЯЗЬ');
      }
      updateHPUI(); sfxHit(); addShake(.03);
      flashPickupVig();
    }
  }
}

let _pickupVigT=null;
function flashPickupVig(){
  const el=document.getElementById('pickup-vig');
  if(!el) return;
  el.classList.remove('on');
  void el.offsetWidth;
  el.classList.add('on');
  if(_pickupVigT) clearTimeout(_pickupVigT);
  _pickupVigT=setTimeout(()=>el.classList.remove('on'),560);
}

function tryOpenDoor(){
  let near=null, nearD=99;
  for(let mz=0;mz<MH;mz++) for(let mx=0;mx<MW;mx++){
    if(tileRaw(mx,mz)!==6) continue;
    const d=Math.hypot(mx*CS+CS/2-player.x,mz*CS+CS/2-player.z);
    if(d<2.8*CS&&d<nearD){nearD=d;near=tileIdx(mx,mz);}
  }
  if(near!==null&&doorOpen[near]<.92){
    doorOpen[near]=1;
    markMinimapDirty();
    const mx=near%MW, mz=(near/MW)|0;
    sfxDoorOpen(.8,mx*CS+CS/2,mz*CS+CS/2);
    const mesh=doorMeshes[near];
    if(mesh&&!mesh.userData.particles){mesh.userData.particles=true;spawnDoorParticles(mx,mz);}
  }
}

function updateDoors(dt){
  if(sfxCd.door>0) sfxCd.door-=dt;
  for(let i=0;i<doorList.length;i++){
    const dr=doorList[i];
    const idx=dr.idx, mesh=dr.mesh;
    const d=Math.hypot(dr.wx-player.x,dr.wz-player.z);
    if(d<2.4*CS&&doorOpen[idx]<1){
      const t=doorOpen[idx];
      if(t<.02){
        sfxDoorOpen(.65,dr.mx*CS+CS/2,dr.mz*CS+CS/2);
        if(mesh&&!mesh.userData.particles){mesh.userData.particles=true;spawnDoorParticles(dr.mx,dr.mz);}
      }
      const prev=t;
      doorOpen[idx]=Math.min(1,t+(1-t)*dt*4.5);
      if(prev<=.5&&doorOpen[idx]>.5) markMinimapDirty();
    }
    if(mesh) mesh.position.y=.5+doorOpen[idx]*2.2;
  }
}

function castShootWall(maxDist=20){
  return getAimWallHit();
}

function castShootWallFrom(ox,oz,dx,dz,maxDist=20){
  const len=Math.hypot(dx,dz)||1;
  dx/=len; dz/=len;
  const rdx=dx/CS, rdz=dz/CS;
  const px=ox/CS, pz=oz/CS;
  let mx=Math.floor(px), mz=Math.floor(pz);
  const stepX=rdx>0?1:-1, stepZ=rdz>0?1:-1;
  const dX=Math.abs(1/(rdx||1e-6)), dZ=Math.abs(1/(rdz||1e-6));
  let sdX=(rdx>0?(mx+1-px):(px-mx))*dX;
  let sdZ=(rdz>0?(mz+1-pz):(pz-mz))*dZ;
  let side=0;
  for(let s=0;s<120;s++){
    if(sdX<sdZ){sdX+=dX;mx+=stepX;side=0;}
    else{sdZ+=dZ;mz+=stepZ;side=1;}
    const t=tileRaw(mx,mz);
    if(t===0) continue;
    if(!isBlocking(mx,mz)) continue;
    let dist=side===0?(sdX-dX):(sdZ-dZ);
    if(dist*CS>maxDist) return null;
    let wallX;
    if(side===0) wallX=pz+dist*rdz;
    else wallX=px+dist*rdx;
    wallX-=Math.floor(wallX);
    return {mx,mz,side,wt:t,wallX,dist:Math.max(.05,dist*CS)};
  }
  return null;
}

function tryRevealSecretFromHit(hit){
  if(!hit||hit.wt!==5||hit.dist>12) return;
  const mx=hit.mx, mz=hit.mz;
  const idx=tileIdx(mx,mz);
  if(secretsRev[idx]) return;
  secretsRev[idx]=1;
  if(secretMeshes[idx]) secretMeshes[idx].visible=false;
  const sx=mx*CS+CS/2, sz=mz*CS+CS/2;
  for(let i=0;i<8;i++) spawnMudParticle(sx,.5,sz,0x6B3A1A,.6);
  addScore(50);
  if(mx===SECRET_WEAPON_MX&&mz===SECRET_WEAPON_MZ){
    showMsg('🕵 СЕКРЕТ! +50 — ВТОРОЙ ГРЯЗЕМЁТ ВНУТРИ!');
    revealSecretWeapon();
  } else showMsg('🕵 СЕКРЕТНАЯ СТЕНА! +50');
  markMinimapDirty();
  sfxHit(); flashHit('#ffdd4466');
}

function setElfHouseDecoVisible(v){
  if(elfHouseDeco.roof) elfHouseDeco.roof.visible=v;
  if(elfHouseDeco.ring) elfHouseDeco.ring.visible=v;
  for(const b of elfHouseDeco.bulbs) b.visible=v;
}

function resetElfHouse(){
  elfHouseHits=0;
  elfHouseBroken=false;
  elfHouseRev.fill(0);
  for(const idx in elfHouseMeshes){
    if(elfHouseMeshes[idx]) elfHouseMeshes[idx].visible=true;
  }
  setElfHouseDecoVisible(true);
  elfHouseWinMat.emissiveIntensity=1.65;
  markMinimapDirty();
}

function breakElfHouse(){
  if(elfHouseBroken) return;
  elfHouseBroken=true;
  const cx=ELF_HOUSE_MX*CS+CS/2, cz=ELF_HOUSE_MZ*CS+CS/2;
  for(const idx in elfHouseMeshes){
    if(elfHouseMeshes[idx]) elfHouseMeshes[idx].visible=false;
    elfHouseRev[idx]=1;
  }
  setElfHouseDecoVisible(false);
  markMinimapDirty();
  spawnDoorParticles(ELF_HOUSE_MX,ELF_HOUSE_MZ);
  spawnDoorParticles(ELF_HOUSE_MX-1,ELF_HOUSE_MZ);
  spawnDoorParticles(ELF_HOUSE_MX+1,ELF_HOUSE_MZ);
  for(let i=0;i<24;i++){
    const ang=Math.random()*Math.PI*2;
    const r=.3+Math.random()*1.4;
    spawnMudParticle(cx+Math.sin(ang)*r,.4+Math.random()*1.2,cz+Math.cos(ang)*r,
      Math.random()<.5?0xff7722:0x6B3A1A,.55+Math.random()*.35);
  }
  addShake(.28);
  flashHit('#ff772288');
  showMsg('🧝 ДОМИК РАЗЛЕТЕЛСЯ! ЭЛЬФЫ В АТАКЕ!');
  sfxEnemyAttack(1.15,cx,cz);
  for(let i=0;i<ELF_HOUSE_ELF_COUNT;i++){
    const a=(i/ELF_HOUSE_ELF_COUNT)*Math.PI*2+Math.random()*.5;
    spawnEnemyAt('elf',cx+Math.sin(a)*1.05,cz+Math.cos(a)*1.0,{aggro:true});
  }
}

function checkElfHouseShot(hit){
  if(!hit||hit.wt!==3||elfHouseBroken) return;
  if(!ELF_HOUSE_IDX.has(tileIdx(hit.mx,hit.mz))) return;
  elfHouseHits++;
  if(elfHouseHits>=ELF_HOUSE_HITS_NEEDED){
    breakElfHouse();
    return;
  }
  if(elfHouseHits===7) showMsg('🪟 Домик трещит... ещё чуть-чуть!');
  else if(elfHouseHits===4) showMsg('🪟 Окна дрожат...');
  sfxHit();
}

// ── SHOOTING ──────────────────────────────────────────────────
let shootCooldown=0;
let weaponBob=0, weaponKick=0;
let cameraKick=0;

function raycastWallDist(ox,oz,dx,dz,maxDist=20){
  const hit=castShootWallFrom(ox,oz,dx,dz,maxDist);
  return hit?hit.dist:maxDist;
}

const _losCache=new Map();
let _losStamp=-1, _aimHitStamp=-1, _aimHit=null;

export function losClear(ox,oz,tx,tz){
  const dist=Math.hypot(tx-ox,tz-oz);
  if(dist<0.05) return true;
  const k=(ox*2|0)+','+(oz*2|0)+','+(tx*2|0)+','+(tz*2|0);
  if(_losStamp===_simStamp){
    const c=_losCache.get(k);
    if(c!==undefined) return c;
  }else{
    _losCache.clear();
    _losStamp=_simStamp;
  }
  const ok=losClearDda(ox,oz,tx,tz);
  _losCache.set(k,ok);
  return ok;
}

function losClearDda(ox,oz,tx,tz){
  const x0=ox/CS, z0=oz/CS, x1=tx/CS, z1=tz/CS;
  let mx=Math.floor(x0), mz=Math.floor(z0);
  const emx=Math.floor(x1), emz=Math.floor(z1);
  if(mx===emx&&mz===emz) return true;
  const rdx=x1-x0, rdz=z1-z0;
  const stepX=rdx>0?1:-1, stepZ=rdz>0?1:-1;
  const dX=Math.abs(1/(rdx||1e-12)), dZ=Math.abs(1/(rdz||1e-12));
  let sdX=(rdx>0?(mx+1-x0):(x0-mx))*dX;
  let sdZ=(rdz>0?(mz+1-z0):(z0-mz))*dZ;
  for(let s=0;s<64;s++){
    if(sdX<sdZ){sdX+=dX;mx+=stepX;}
    else{sdZ+=dZ;mz+=stepZ;}
    if(mx===emx&&mz===emz) return true;
    if(isBlocking(mx,mz)) return false;
  }
  return true;
}

function getAimWallHit(){
  if(_aimHitStamp===_simStamp) return _aimHit;
  _aimHitStamp=_simStamp;
  _moveFwd.set(0,0,-1).applyEuler(camera.rotation);
  _moveFwd.y=0;
  if(_moveFwd.lengthSq()<1e-6) _moveFwd.set(0,0,-1);
  else _moveFwd.normalize();
  _aimHit=castShootWallFrom(player.x,player.z,_moveFwd.x,_moveFwd.z,20);
  return _aimHit;
}

function shootWallDist(){
  const h=getAimWallHit();
  return h?h.dist:20;
}

function enemyInCrosshair(){
  _raySprites.length=0;
  for(let i=0;i<enemies.length;i++) if(!enemies[i].dead) _raySprites.push(enemies[i].sprite);
  if(!_raySprites.length) return false;
  _raycaster.setFromCamera(_screenCenter,camera);
  _raycaster.far=20;
  const hits=_raycaster.intersectObjects(_raySprites);
  if(!hits.length) return false;
  return hits[0].distance<shootWallDist()-0.05;
}
let _xhairOn=false, _xhairCD=0, _xhairPrinOn=false, _moonOn=false;
function updateXhairHighlight(dt){
  _xhairCD-=dt;
  if(_xhairCD>0) return;
  _xhairCD=.08; // ~12.5 Гц — достаточно для прицела, без raycast каждый кадр
  const on=enemyInCrosshair();
  let prinOn=false;
  if(princess&&princess.sprite&&princess.mudded<=0){
    _raycaster.setFromCamera(_screenCenter,camera);
    _raycaster.far=18;
    const hits=_raycaster.intersectObjects([princess.sprite]);
    prinOn=hits.length>0&&hits[0].distance<shootWallDist()-0.05;
  }
  let moonOn=false;
  if(!on&&!prinOn){
    _moonRaycaster.setFromCamera(_screenCenter,camera);
    _moonRaycaster.far=Infinity;
    const mh=_moonRaycaster.intersectObject(moonMesh,false);
    moonOn=mh.length>0;
  }
  if(on!==_xhairOn){ _xhairOn=on; xhairEl.classList.toggle('on-target',on); }
  if(prinOn!==_xhairPrinOn){ _xhairPrinOn=prinOn; xhairEl.classList.toggle('on-princess',prinOn); }
  if(moonOn!==_moonOn){ _moonOn=moonOn; xhairEl.classList.toggle('on-moon',moonOn); }
}

function doShoot(){
  if(state.phase!=='play'||ammoState.ammo<=0||ammoState.reloading||shootCooldown>0) return;
  ammoState.ammo--; shootCooldown=dualMud?.09:.12; weaponKick=1; muzzleFlash=.18;
  cameraKick=Math.min(1,cameraKick+(dualMud?0.12:0.08));
  runStats.shots++;
  addShake(dualMud?.07:.05);
  updateAmmoUI();
  sfxShoot();
  if(dualMud) playSfx('shoot',.7);

  _moveFwd.set(0,0,-1).applyEuler(camera.rotation);
  const dirX=_moveFwd.x, dirY=_moveFwd.y, dirZ=_moveFwd.z;
  const wpn=getWeaponGeom();
  const pCount=mudStream.length>80?2:4;
  spawnMuzzleSteam(wpn.nx,wpn.ny,dualMud?3:4);
  addMudParticles(wpn.nx,wpn.ny,wpn.W/2,wpn.H/2,pCount);
  if(dualMud&&wpn.nx2){
    spawnMuzzleSteam(wpn.nx2,wpn.ny2,2);
    addMudParticles(wpn.nx2,wpn.ny2,wpn.W/2,wpn.H/2,pCount);
  }
  const partN=dualMud?22:16;
  for(let i=0;i<partN;i++){
    const d=i/16*.65;
    const px=player.x+dirX*d*5+(Math.random()-.5)*.35;
    const py=.4+dirY*d*2.2+(Math.random()-.5)*.18;
    const pz=player.z+dirZ*d*5+(Math.random()-.5)*.35;
    spawnMudParticle(px,py,pz,i%2?0x6B3A1A:0x8B5E3C,.35+d*.45);
  }

  const raycaster=_raycaster;
  raycaster.setFromCamera(_screenCenter,camera);
  raycaster.far=20;
  const wallDist=shootWallDist();
  let hitTarget=false;

  if(princess){
    const d=Math.hypot(princess.x-player.x,princess.z-player.z);
    if(d<18&&losClear(player.x,player.z,princess.x,princess.z)){
      const hits=raycaster.intersectObjects([princess.sprite]);
      if(hits.length>0&&hits[0].distance<wallDist-0.05){
        hitTarget=true;
        runStats.hits++;
        princessTakeHit();
        addEnemyMudSplats(princess);
        syncPrincessMud(princess);
        flashHit('#ff69b466');
        sfxHit();
        for(let i=0;i<6;i++) spawnMudParticle(princess.x,.5,princess.z,0x8B5E3C,.4);
      }
    }
  }

  _raySprites.length=0;
  for(let i=0;i<enemies.length;i++) if(!enemies[i].dead) _raySprites.push(enemies[i].sprite);
  const hits=raycaster.intersectObjects(_raySprites);
  if(!hitTarget&&hits.length>0&&hits[0].distance<wallDist-0.05){
    const e=enemies.find(en=>en.sprite===hits[0].object);
    if(e&&losClear(player.x,player.z,e.x,e.z)){
      hitTarget=true;
      runStats.hits++;
      const wasHp=e.hp;
      const base=30+state.wave*3;
      const dmgMul=(e.mudded>0?1.5:1)*(dualMud?1.35:1);
      const dmg=base*dmgMul;
      applyEnemyDamage(e,dmg,{stun:.2,hitFlash:.14,mudDur:3,crit:dmgMul>1.4,dmgNumY:.4});
      if(activePerks.has('mud_aoe')){
        const aoeKilled=[];
        for(let ai=0;ai<enemies.length;ai++){
          const o=enemies[ai];
          if(o.dead||o===e) continue;
          if(Math.hypot(o.x-e.x,o.z-e.z)<2.5){
            o.hp-=dmg*.45; o.mudded=2; o.stunned=.15; o.hitFlash=.1;
            syncEnemyMud(o);
            for(let ai2=0;ai2<4;ai2++) spawnMudParticle(o.x,.4+Math.random()*.4,o.z,0x6B3A1A,.4);
            if(o.hp<=0) aoeKilled.push(o);
          }
        }
        for(const o of aoeKilled) killEnemy(o);
        markMinimapDynamicDirty();
        spawnMudSplash(e.x,e.z);
      }
      for(let i=0;i<8;i++) spawnMudParticle(e.x,.4+Math.random()*.3,e.z,i%2?0x6B3A1A:0x8B5E3C,.45);
      if(dmgMul>1.4){ for(let i=0;i<5;i++) spawnMudParticle(e.x,.5+Math.random()*.4,e.z,0xffd27a,.22+Math.random()*.15); spawnIceSteamFor(e); }
      flashHit('#8B5E3C55');
      pulseXhair();
      if(e.type==='boss'&&e.hp<wasHp) pulseBossBar();
      if(e.hp<=0){ killEnemy(e); markMinimapDynamicDirty(); }
    }
  }

  // Луна — стреляй в неё, заляпается грязью (отдельный дальний луч)
  if(!hitTarget){
    const mRay=_moonRaycaster;
    mRay.setFromCamera(_screenCenter,camera);
    mRay.far=Infinity;
    const moonHitsArr=mRay.intersectObject(moonMesh,false);
    if(moonHitsArr.length>0){
      if(moonFalling||moonImpacted){
        // После старта падения попадания не создают объекты и не меняют состояние события
        hitTarget=true;
        if(!moonFallIgnoreMsg){
          showMsg('🌑 Луна уже падает... Апокалипсис не останавливается!');
          moonFallIgnoreMsg=true;
        }
      }else{
        hitTarget=true;
        runStats.hits++;
        moonHits++;
        const mh=moonHitsArr[0];
        const mx=mh.point.x, my=mh.point.y, mz=mh.point.z;
        flashHit('#f5e6cc55');
        sfxHit();
        for(let i=0;i<8;i++) spawnMudParticle(mx,my,mz,0x8B5E3C,.5);
        for(let i=0;i<5;i++) spawnMudParticle(mx,my,mz,0x6B3A1A,.4);
        addMoonSplat(mx,my,mz);
        if(moonHits>=moonMaxHits&&!moonFalling&&!moonImpacted){
          moonFalling=true;
          moonFallStartY=moonMesh.position.y;
          moonFallIgnoreMsg=false;
          showMsg('🌑 ЛУНА ПОЧЕРНЕЛА... ОНА ПАДАЕТ!');
        }
      }
    }
  }

  if(!hitTarget){
    const wallHit=getAimWallHit();
    tryRevealSecretFromHit(wallHit);
    checkElfHouseShot(wallHit);
    addWallSplats(wallHit);
  }

  if(ammoState.ammo===0) doReload();
}

function doReload(){
  if(state.phase!=='play'||ammoState.reloading||ammoState.ammo===ammoState.MAX_AMMO) return;
  ammoState.reloading=true; ammoState.reloadT=ammoState.RELOAD_TIME;
  sfxReload();
  document.getElementById('reload-txt').style.display='block';
  syncBombBtn();
}

// Альт-огонь: грязевая бомба — тратит 3 заряда, мощный AoE-залп по врагам в конусе
export let mudBombCD=0;
function doMudBomb(){
  if(state.phase!=='play'||ammoState.reloading||mudBombCD>0) return;
  if(ammoState.ammo<MUD_BOMB_COST){ showMsg('💩 НУЖНО 3 ЗАРЯДА!'); return; }
  ammoState.ammo-=MUD_BOMB_COST; updateAmmoUI();
  mudBombCD=2.2;
  syncBombBtn();
  weaponKick=1.6; muzzleFlash=.32; addShake(.22);
  runStats.shots++;
  sfxShoot(); playSfx('shoot',.8,.7);
  triggerHitStop(.06);
  flashHit('#8B5E3C77');
  _moveFwd.set(0,0,-1).applyEuler(camera.rotation);
  _moveFwd.y=0; if(_moveFwd.lengthSq()>1e-6) _moveFwd.normalize();
  const fx=_moveFwd.x, fz=_moveFwd.z;
  // визуал: густой залп грязи вперёд
  for(let i=0;i<40;i++){
    const d=i/40*2.2;
    const spread=(Math.random()-.5)*1.1;
    const px=player.x+fx*d*3-fz*spread;
    const pz=player.z+fz*d*3+fx*spread;
    spawnMudParticle(px,.35+Math.random()*.6,pz,i%2?0x6B3A1A:0x8B5E3C,.4+Math.random()*.4);
  }
  const wpn=getWeaponGeom();
  spawnMuzzleSteam(wpn.nx,wpn.ny,8);
  // урон по конусу перед игроком
  let anyHit=false;
  const aoeKilled=[];
  for(let i=0;i<enemies.length;i++){
    const e=enemies[i];
    if(e.dead) continue;
    const ex=e.x-player.x, ez=e.z-player.z;
    const ed=Math.hypot(ex,ez);
    if(ed>9) continue;
    const dotp=ed>0?(ex*fx+ez*fz)/ed:1;
    if(dotp<.35) continue; // ~70° конус
    if(!losClear(player.x,player.z,e.x,e.z)) continue;
    const falloff=1-ed/9*.5;
    const dmg=(70+state.wave*4)*falloff*(e.mudded>0?1.3:1);
    applyEnemyDamage(e,dmg,{stun:.35,hitFlash:.18,mudDur:3,crit:true,dmgNumY:.5});
    for(let j=0;j<6;j++) spawnMudParticle(e.x,.4+Math.random()*.4,e.z,0x6B3A1A,.5);
    anyHit=true;
    runStats.hits++;
    if(e.hp<=0) aoeKilled.push(e);
  }
  for(const e of aoeKilled) killEnemy(e);
  markMinimapDynamicDirty();
  if(anyHit){ pulseXhair(); sfxHit(); }
  if(ammoState.ammo===0) doReload();
}

// ── WEAPON + FX (Doom-style гряземёт) ─────────────────────────
const fxCanvas=document.getElementById('fx');
const fxCtx=fxCanvas.getContext('2d');
let _fxDirty=false;
function resizeFx(){
  fxCanvas.width=window.innerWidth;
  fxCanvas.height=window.innerHeight;
}
resizeFx();
let _resizeFxT=0;
window.addEventListener('resize',()=>{clearTimeout(_resizeFxT);_resizeFxT=setTimeout(resizeFx,120);});
window.addEventListener('orientationchange',()=>setTimeout(resizeFx,300));

let mudStream=[], mudJetPhase=0, muzzleFlash=0, camShake=0, tankDripT=0;
const MAX_MUD_STREAM=100;
const muzzleSteam=[];

export function addShake(amt){camShake=Math.min(1,camShake+amt);}

function getWeaponGeom(){
  const W=fxCanvas.width, H=fxCanvas.height;
  const kick=weaponKick;
  const bob=kick*H*.055+Math.sin(player.bobPhase)*H*.012;
  const sway=Math.cos(player.bobPhase*.5)*W*.01;
  const ww=Math.min(W*(dualMud?.5:.58),dualMud?330:380);
  const wh=ww*.72;
  const wx=dualMud?W*.56-ww*.44+sway:W*.52-ww*.44+sway;
  const wy=H-wh*.12+bob;
  const nx=wx+ww*.88;
  const ny=wy+wh*.38;
  const g={W,H,wx,wy,ww,wh,nx,ny};
  if(dualMud){
    g.wx2=W*.52-ww*1.38+sway;
    g.nx2=g.wx2+ww*.88;
    g.ny2=ny;
  }
  return g;
}

function trimMudStream(){
  if(mudStream.length>MAX_MUD_STREAM) mudStream.splice(0,mudStream.length-MAX_MUD_STREAM);
}

function addMudParticles(nx,ny,tx,ty,count,splat=false){
  const dx=tx-nx, dy=ty-ny;
  const len=Math.hypot(dx,dy)||1;
  const dirX=dx/len, dirY=dy/len;
  for(let i=0;i<count;i++){
    const t=splat?Math.random():i/Math.max(1,count-1);
    const spread=(1-t)*(splat?65:52);
    const px=nx+dx*t+(Math.random()-.5)*spread;
    const py=ny+dy*t+(Math.random()-.5)*spread;
    const speed=splat?60+Math.random()*120:200+Math.random()*280;
    mudStream.push({
      x:px,y:py,
      vx:dirX*speed+(Math.random()-.5)*(splat?90:50),
      vy:dirY*speed+(Math.random()-.5)*(splat?90:50)+12,
      r:splat?5+Math.random()*14:2+(1-t)*11+Math.random()*6,
      life:splat?.4+Math.random()*.35:.18+Math.random()*.22,
      maxLife:splat?.55:.35,
      color:MUD_COLORS[(i+Math.random()*3|0)%MUD_COLORS.length],
      isSplat:splat,
    });
  }
  trimMudStream();
}

function spawnMuzzleSteam(nx,ny,n=3){
  for(let i=0;i<n;i++){
    muzzleSteam.push({
      x:nx+(Math.random()-.5)*18,y:ny+(Math.random()-.5)*12,
      vx:(Math.random()-.5)*25,vy:-30-Math.random()*40,
      life:.35+Math.random()*.25,maxLife:.5,
      r:8+Math.random()*14,
    });
  }
}

function spawnIceSteamAt(x,z){
  if(iceSteam.length>=MAX_ICE_STEAM) return;
  const baseScale=.85+Math.random()*.5;
  const mesh=acquireIceSteam();
  mesh.scale.setScalar(baseScale);
  mesh.position.set(x,2.2+Math.random()*.6,z);
  const maxLife=1.1+Math.random()*.4;
  mesh.userData={vy:-(.5+Math.random()*.4),vx:(Math.random()-.5)*.28,vz:(Math.random()-.5)*.28,life:maxLife,maxLife,baseScale};
  iceSteam.push(mesh);
}
function spawnIceSteam(){ spawnIceSteamAt(player.x+(Math.random()-.5)*5,player.z+(Math.random()-.5)*5); }
function spawnIceSteamFor(e){ if(e&&e.mudded>0) spawnIceSteamAt(e.x,e.z); }

function drawMudJet(wpn,nxUse,nyUse){
  const firing=input.isShooting||weaponKick>.04||muzzleFlash>0;
  if(!firing) return;
  const nx=nxUse??wpn.nx, ny=nyUse??wpn.ny;
  const{ww,wh,W,H}=wpn;
  const tx=W/2+Math.sin(mudJetPhase*.7)*4;
  const ty=H/2+Math.sin(mudJetPhase*1.1)*3;
  const power=Math.min(1.15,(input.isShooting?.95:0)+weaponKick*1.1+muzzleFlash*4);
  const wob=t=>Math.sin(mudJetPhase*2.8+t*5)*((1-t)*16+6);
  const spreadNear=wh*.3, spreadMid=W*.11, spreadFar=W*.2;
  const ctx=fxCtx;
  ctx.save();
  ctx.globalAlpha=.42*power;
  const outer=ctx.createLinearGradient(nx,ny,tx,ty);
  outer.addColorStop(0,'rgba(45,22,8,.85)');
  outer.addColorStop(.45,'rgba(90,55,25,.55)');
  outer.addColorStop(1,'rgba(55,30,10,0)');
  ctx.fillStyle=outer;
  ctx.beginPath();
  ctx.moveTo(nx,ny-spreadNear);
  ctx.bezierCurveTo(nx+(tx-nx)*.35+wob(.35),ny+(ty-ny)*.35-spreadMid,nx+(tx-nx)*.7+wob(.7),ny+(ty-ny)*.7-spreadMid*.6,tx+spreadFar+wob(1),ty);
  ctx.lineTo(tx-spreadFar+wob(1.1),ty);
  ctx.bezierCurveTo(nx+(tx-nx)*.7-wob(.72),ny+(ty-ny)*.7+spreadMid*.6,nx+(tx-nx)*.35-wob(.38),ny+(ty-ny)*.35+spreadMid,nx,ny+spreadNear);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha=.78*power;
  const core=ctx.createLinearGradient(nx,ny,tx,ty);
  core.addColorStop(0,'#3a1a08');
  core.addColorStop(.18,'#6B3A1A');
  core.addColorStop(.45,'#9a6840');
  core.addColorStop(.75,'#6B4420');
  core.addColorStop(1,'rgba(50,28,10,0)');
  ctx.fillStyle=core;
  ctx.beginPath();
  ctx.moveTo(nx,ny-spreadNear*.45);
  ctx.quadraticCurveTo(nx+(tx-nx)*.5+wob(.5)*.6,ny+(ty-ny)*.5-spreadMid*.35,tx+spreadFar*.45,ty);
  ctx.lineTo(tx-spreadFar*.45,ty);
  ctx.quadraticCurveTo(nx+(tx-nx)*.5-wob(.52)*.6,ny+(ty-ny)*.5+spreadMid*.35,nx,ny+spreadNear*.45);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha=.55*power;
  ctx.lineCap='round';
  for(let i=0;i<4;i++){
    const off=(i-1.5)*5;
    ctx.strokeStyle=i%2?'#5C3A1A':'#8B5E3C';
    ctx.lineWidth=3+power*4-i*.4;
    ctx.beginPath();
    ctx.moveTo(nx,ny+off*.3);
    ctx.bezierCurveTo(nx+(tx-nx)*.4+wob(.4)+off,ny+(ty-ny)*.4+off*.5,nx+(tx-nx)*.75+wob(.8),ny+(ty-ny)*.75+off*.3,tx+off*.4,ty);
    ctx.stroke();
  }
  if(muzzleFlash>0){
    ctx.globalAlpha=muzzleFlash/.18*.85;
    const fsz=wh*.22;
    ctx.fillStyle='#8B5E3C';
    for(let i=0;i<7;i++){
      const fa=(i/7)*Math.PI*2+mudJetPhase;
      ctx.beginPath();
      ctx.ellipse(nx+Math.cos(fa)*fsz*.35,ny+Math.sin(fa)*fsz*.35,fsz*.3,fsz*.12,fa,0,Math.PI*2);
      ctx.fill();
    }
    ctx.fillStyle='#4a2208';
    ctx.beginPath();
    ctx.arc(nx,ny,fsz*.22,0,Math.PI*2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFxOverlay(wpn){
  const ctx=fxCtx;
  const W=wpn.W, H=wpn.H;
  const firing=input.isShooting||weaponKick>.04||muzzleFlash>0;
  // dmgNums рисуются на этом же canvas (drawDmgNumbers) и живут дольше струи —
  // держим канвас «грязным», пока есть цифры, иначе последняя зависает на экране
  const busy=firing||mudStream.length||muzzleSteam.length||camShake>.01||dmgNumbersActive();
  // Idle: ничего не рисуем — избегаем full-screen clearRect каждый кадр
  if(!busy){
    if(_fxDirty){ ctx.clearRect(0,0,fxCanvas.width,fxCanvas.height); _fxDirty=false; }
    return;
  }
  _fxDirty=true;
  ctx.clearRect(0,0,fxCanvas.width,fxCanvas.height);
  if(camShake>.01){
    ctx.save();
    ctx.translate((Math.random()-.5)*camShake*W*.035,(Math.random()-.5)*camShake*H*.035);
  }
  drawMudJet(wpn);
  if(dualMud&&wpn.nx2) drawMudJet(wpn,wpn.nx2,wpn.ny2);
  for(const p of mudStream){
    const a=p.life/p.maxLife;
    ctx.globalAlpha=a*(p.isSplat?.85:.7);
    ctx.fillStyle=p.color;
    ctx.beginPath();
    ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
    ctx.fill();
  }
  for(const s of muzzleSteam){
    const a=s.life/s.maxLife;
    ctx.globalAlpha=a*.35;
    ctx.fillStyle='#88aa66';
    ctx.beginPath();
    ctx.arc(s.x,s.y,s.r*a,0,Math.PI*2);
    ctx.fill();
  }
  ctx.globalAlpha=1;
  if(camShake>.01) ctx.restore();
}

const weaponCanvas=document.createElement('canvas');
weaponCanvas.width=512; weaponCanvas.height=384;
function drawWeaponCanvas(kick=0){
  const ctx=weaponCanvas.getContext('2d'), w=512, h=384;
  ctx.clearRect(0,0,w,h);
  const firing=input.isShooting||kick>.05;
  const slosh=Math.sin(mudJetPhase*.9)*w*.012;
  const fillLvl=ammoState.reloading?(1-ammoState.reloadT/ammoState.RELOAD_TIME):ammoState.ammo/ammoState.MAX_AMMO;
  // Многокадровость: recoil-pump при выстреле + просадка/тряска при перезарядке
  const reloadProg=ammoState.reloading?1-ammoState.reloadT/ammoState.RELOAD_TIME:0;
  const reloadDip=ammoState.reloading?Math.sin(reloadProg*Math.PI)*22:0;           // ствол уходит вниз в середине reload
  const reloadShake=ammoState.reloading?Math.sin(reloadProg*Math.PI*7)*3*Math.sin(reloadProg*Math.PI):0;
  const pumpBack=kick*14;                                                // pump-action: механизм отходит назад
  const wx=w*.08+reloadShake, wy=h*.22+kick*10+reloadDip, ww=w*.88, wh=h*.62;
  const nx=wx+ww*.86, ny=wy+wh*.38;
  const tankX=wx+ww*.1, tankY=wy+wh*.42;

  ctx.fillStyle='#1a1a1a';
  ctx.beginPath(); ctx.roundRect(tankX-ww*.02,tankY-wh*.12,ww*.3,wh*.64,14); ctx.fill();
  ctx.strokeStyle='#444'; ctx.lineWidth=2; ctx.stroke();
  const tankH=wh*.5;
  const mudTop=tankY+wh*.48-fillLvl*tankH;
  const tg=ctx.createLinearGradient(tankX,tankY,tankX,tankY+wh*.5);
  tg.addColorStop(0,'#7a4a22'); tg.addColorStop(.5,'#5C3A1A'); tg.addColorStop(1,'#3a1a08');
  ctx.fillStyle=tg;
  ctx.beginPath(); ctx.roundRect(tankX+ww*.02,mudTop,ww*.24,tankY+wh*.48-mudTop+2,8); ctx.fill();
  ctx.fillStyle='rgba(200,220,255,.12)';
  ctx.beginPath(); ctx.roundRect(tankX+ww*.04,tankY-wh*.08,ww*.08,wh*.52,6); ctx.fill();
  ctx.font='bold 11px VT323,monospace';
  ctx.fillStyle='#cc8833';
  ctx.fillText('💩 SEWER',tankX+ww*.04,tankY-wh*.02);
  ctx.fillStyle='#aa2222';
  ctx.font='9px VT323,monospace';
  ctx.fillText('ОПАСНО',tankX+ww*.04,tankY+wh*.02);

  ctx.fillStyle='#222';
  ctx.beginPath(); ctx.arc(tankX+ww*.26,tankY-wh*.04,ww*.04,0,Math.PI*2); ctx.fill();
  const gauge=kick*.8+.2;
  ctx.strokeStyle='#cc3333'; ctx.lineWidth=2;
  ctx.beginPath();
  ctx.arc(tankX+ww*.26,tankY-wh*.04,ww*.028,-Math.PI*.75,-Math.PI*.75+gauge*Math.PI*1.1);
  ctx.stroke();

  ctx.strokeStyle='#555'; ctx.lineWidth=ww*.04; ctx.lineCap='round';
  ctx.beginPath();
  ctx.moveTo(tankX+ww*.22,tankY+wh*.02);
  ctx.quadraticCurveTo(wx+ww*.4,wy+wh*.2,wx+ww*.55,wy+wh*.35);
  ctx.stroke();

  const barGrad=ctx.createLinearGradient(wx,wy+wh*.28,wx,wy+wh*.55);
  barGrad.addColorStop(0,'#777'); barGrad.addColorStop(.5,'#444'); barGrad.addColorStop(1,'#222');
  ctx.fillStyle=barGrad;
  ctx.beginPath(); ctx.roundRect(wx+ww*.46-pumpBack,wy+wh*.3,ww*.36,wh*.22,8); ctx.fill();
  for(let r=0;r<3;r++){
    ctx.strokeStyle='#666'; ctx.lineWidth=2;
    ctx.strokeRect(wx+ww*.5+r*ww*.09-pumpBack,wy+wh*.28,ww*.05,wh*.26);
  }

  ctx.fillStyle='#c8956a';
  ctx.beginPath(); ctx.roundRect(wx+ww*.5,wy+wh*.52,ww*.1,wh*.32,6); ctx.fill();
  ctx.fillStyle='#b08050';
  ctx.beginPath(); ctx.roundRect(wx+ww*.36,wy+wh*.58,ww*.18,wh*.28,8); ctx.fill();
  ctx.fillStyle='#cc0000';
  ctx.fillRect(wx+ww*.38,wy+wh*.62,ww*.14,4);

  ctx.fillStyle='#333';
  ctx.beginPath();
  ctx.moveTo(wx+ww*.76,wy+wh*.26);
  ctx.lineTo(wx+ww*.84,wy+wh*.54);
  ctx.lineTo(nx+ww*.02,ny+wh*.08);
  ctx.lineTo(nx+ww*.02,ny-wh*.08);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle='#1a1a1a';
  ctx.beginPath(); ctx.ellipse(nx,ny,wh*.1,wh*.14,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#4a2208';
  ctx.beginPath(); ctx.ellipse(nx,ny,wh*.06,wh*.08,0,0,Math.PI*2); ctx.fill();

  // Муззл-флэш у сопла (яркая вспышка канализационного газа при выстреле)
  if(muzzleFlash>0){
    const mf=Math.min(1,muzzleFlash/.18);
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    const fr=wh*(.16+mf*.34);
    const fg=ctx.createRadialGradient(nx,ny,0,nx,ny,fr);
    fg.addColorStop(0,`rgba(255,246,210,${.9*mf})`);
    fg.addColorStop(.4,`rgba(255,170,60,${.7*mf})`);
    fg.addColorStop(1,'rgba(120,80,20,0)');
    ctx.fillStyle=fg;
    ctx.beginPath(); ctx.arc(nx,ny,fr,0,Math.PI*2); ctx.fill();
    // короткие лучи
    ctx.strokeStyle=`rgba(255,220,120,${.55*mf})`;
    ctx.lineWidth=2.5; ctx.lineCap='round';
    const spikes=6, seed=(mudJetPhase*3|0);
    for(let i=0;i<spikes;i++){
      const a=i/spikes*Math.PI*2+seed*.7;
      const len=fr*(.7+((i+seed)%3)*.22);
      ctx.beginPath(); ctx.moveTo(nx,ny);
      ctx.lineTo(nx+Math.cos(a)*len,ny+Math.sin(a)*len); ctx.stroke();
    }
    ctx.restore();
  }

  if(!firing||Math.sin(mudJetPhase*2)<-.15){
    ctx.fillStyle='#5C3A1A';
    ctx.beginPath(); ctx.ellipse(nx+2,ny+wh*.12,ww*.015,ww*.03,0,0,Math.PI*2); ctx.fill();
  }
  if(ammoState.ammo>0&&Math.sin(mudJetPhase*1.3)<-.85){
    ctx.fillStyle='#6B3A1A';
    ctx.beginPath(); ctx.ellipse(tankX+ww*.12,tankY+wh*.5+slosh,ww*.012,ww*.025,0,0,Math.PI*2); ctx.fill();
  }
}
drawWeaponCanvas(0);
const weaponTex=new THREE.CanvasTexture(weaponCanvas);
let _lastWpnAmmo=-1,_lastWpnDual=null;
weaponTex.magFilter=weaponTex.minFilter=THREE.NearestFilter;
const weaponSprite=new THREE.Sprite(new THREE.SpriteMaterial({map:weaponTex,transparent:true,depthTest:false,depthWrite:false}));
weaponSprite.scale.set(0.42,0.27,1);
weaponSprite.center.set(0.52,0.36);
weaponSprite.position.set(0.48,-0.22,-0.55);
camera.add(weaponSprite);
const weaponSprite2=new THREE.Sprite(new THREE.SpriteMaterial({map:weaponTex,transparent:true,depthTest:false,depthWrite:false}));
weaponSprite2.scale.set(0.38,0.25,1);
weaponSprite2.center.set(0.52,0.36);
weaponSprite2.position.set(0.18,-0.22,-0.55);
weaponSprite2.visible=false;
camera.add(weaponSprite2);
initSecretWeapon();

bombBtn.addEventListener('touchstart',e=>{e.preventDefault();doMudBomb();},{passive:false});
document.getElementById('reload-btn').addEventListener('touchstart',e=>{e.preventDefault();doReload();},{passive:false});
document.getElementById('door-btn').addEventListener('touchstart',e=>{
  e.preventDefault();
  if(state.phase==='play') tryOpenDoor();
},{passive:false});
document.getElementById('mute-btn').addEventListener('click',e=>{e.stopPropagation();toggleUserMute();});
document.getElementById('mute-btn').addEventListener('touchstart',e=>{e.preventDefault();e.stopPropagation();toggleUserMute();},{passive:false});

function winGame(){
  if(state.phase!=='play') return;
  bumpGameRun();
  clearSpawnQueue();
  state.phase='won';
  stopMusic();
  setAudioMuted(true);
  snowMesh.visible=false;
  document.getElementById('perk-overlay').style.display='none';
  renderer.setAnimationLoop(loop);
  releasePointerLock();
  document.getElementById('princess-hint').style.display='none';
  document.getElementById('princess-marker').style.display='none';
  const ol=document.getElementById('overlay'); ol.style.display='flex';
  document.body.classList.remove('playing');
  document.getElementById('ol-title').innerHTML='ПОБЕДА!<span>ПРИНЦЕССА СПАСЕНА 💩</span>';
  document.getElementById('ol-sub').textContent='«ТЫ ТАКОЙ ДЕРЬМОВЫЙ... НО ТЫ МОЙ ГЕРОЙ!»';
  const sc=document.getElementById('ol-score'); sc.style.display='block';
  sc.textContent=`СЧЁТ: ${state.score}  |  ВОЛНА: ${state.wave}`;
  document.getElementById('ol-btn').textContent='▶ ИГРАТЬ СНОВА';
  finishRun(true);
}

// ── UPDATE ────────────────────────────────────────────────────
let last=0;
export function restartLoop(){ last=performance.now(); renderer.setAnimationLoop(loop); }
function updateMudParticles(dt){
  for(let i=mudParticles.length-1;i>=0;i--){
    const p=mudParticles[i];
    const u=p.userData;
    p.position.x+=u.vx*dt; p.position.y+=u.vy*dt; p.position.z+=u.vz*dt;
    u.vy-=8*dt; // gravity
    u.life-=dt;
    const fade=Math.max(0,u.life/u.maxLife);
    p.scale.setScalar((u.baseScale||1)*fade);
    if(u.life<=0){releaseMudMesh(p);mudParticles.splice(i,1);}
  }
}
function updateMudSplashes(dt){
  for(let i=mudSplashes.length-1;i>=0;i--){
    const s=mudSplashes[i]; const u=s.userData;
    u.life-=dt; const fade=Math.max(0,u.life/u.maxLife);
    s.material.opacity=fade*.9;
    s.scale.setScalar(2.2*fade+0.4);
    if(u.life<=0){releaseMudSplash(s);mudSplashes.splice(i,1);}
  }
}

function update(dt){
  if(state.phase==='impact'){
    if(camShake>0) camShake*=Math.pow(.02,dt);
    updateMoonShockwave(dt);
    updateMoonImpactLight(dt);
    updateMudParticles(dt);
    updateMudSplashes(dt);
    moonImpactT-=dt;
    updateMoonHUD();
    if(moonImpactT<=0) apocalypse();
    return;
  }
  if(state.phase!=='play') return;
  _simStamp++;

  // Zone
  const pmx=Math.floor(player.x/CS), pmz=Math.floor(player.z/CS);
  setZone(pmz);
  let zoneName='';
  if(pmz<7) zoneName='❄ ЗАМЁРЗШИЙ ДВОРЕЦ';
  else if(pmz<14) zoneName='🧊 ЛЕДЯНЫЕ КАЗАРМЫ';
  else if(pmz<21) zoneName='🎄 РОЖДЕСТВЕНСКИЙ РЫНОК';
  else if(pmz<28) zoneName='⛓ ТЮРЬМА СЕВЕРНОГО ПОЛЮСА';
  else zoneName='☠ КАМЕРА МЕГА-САНТЫ';
  if(zoneName!==state.lastZone){state.lastZone=zoneName;showMsg(zoneName+zoneHint(pmz));applyZoneLighting(pmz);}

  if(state.comboTimer>0){
    state.comboTimer-=dt;
    if(state.comboTimer<=0) resetCombo();
  }

  updateMusicState(dt);
  updateDmgNumbers(dt);
  updateTutorial(dt);
  // Сердцебиение при критическом HP
  if(player.hp>0&&player.hp<=25){
    tickHeartbeat(dt,player.hp);
  } else resetHeartbeat();
  tickHpRegen(dt);

  // Weapon + FX
  mudJetPhase+=dt*6;
  if(shootCooldown>0) shootCooldown-=dt;
  if(weaponKick>0) weaponKick=Math.max(0,weaponKick-dt*8);
  if(muzzleFlash>0) muzzleFlash=Math.max(0,muzzleFlash-dt*2.2);
  if(cameraKick>0) cameraKick=Math.max(0,cameraKick-dt*7);
  // Муззл-флэш освещает окружение (стены/врагов) — один переиспользуемый источник
  if(muzzleFlash>0){
    const mi=Math.min(1,muzzleFlash/.18);
    muzzleLight.visible=true;
    muzzleLight.intensity=mi*4.5*(0.85+Math.random()*0.3);
  }else if(muzzleLight.visible){
    muzzleLight.visible=false;
    muzzleLight.intensity=0;
  }
  if(camShake>0) camShake*=Math.pow(.02,dt);
  if(input.isShooting&&doShoot()) return;
  if(input.isShooting&&ammoState.ammo>0&&!ammoState.reloading){
    const dripRate=mudStream.length>100?18:mudStream.length>60?35:55;
    if(Math.random()<dt*dripRate){
      const wpn=getWeaponGeom();
      addMudParticles(wpn.nx,wpn.ny,wpn.W/2,wpn.H/2,mudStream.length>100?1:2);
      if(dualMud&&wpn.nx2) addMudParticles(wpn.nx2,wpn.ny2,wpn.W/2,wpn.H/2,1);
      spawnMuzzleSteam(wpn.nx,wpn.ny,1);
      if(dualMud&&wpn.nx2) spawnMuzzleSteam(wpn.nx2,wpn.ny2,1);
    }
    if(Math.random()<dt*10){
      _moveFwd.set(0,0,-1).applyEuler(camera.rotation);
      _moveFwd.y=0;
      if(_moveFwd.lengthSq()>1e-6) _moveFwd.normalize();
      const dist=1.1+Math.random()*2.2;
      spawnFloorDrip(player.x+_moveFwd.x*dist+(Math.random()-.5)*.4,player.z+_moveFwd.z*dist+(Math.random()-.5)*.4);
    }
  }
  if(ammoState.reloading){ammoState.reloadT-=dt;if(ammoState.reloadT<=0){ammoState.reloading=false;ammoState.ammo=ammoState.MAX_AMMO;document.getElementById('reload-txt').style.display='none';updateAmmoUI();}}
  tankDripT-=dt;
  if(ammoState.ammo>0&&!ammoState.reloading&&!input.isShooting&&tankDripT<=0){
    tankDripT=2.5+Math.random()*3;
  }
  for(let i=mudStream.length-1;i>=0;i--){
    const p=mudStream[i];
    p.x+=p.vx*dt; p.y+=p.vy*dt;
    p.vy+=(p.isSplat?110:65)*dt;
    p.vx*=.9; p.vy*=.9;
    p.life-=dt;
    if(p.life<=0) mudStream.splice(i,1);
  }
  for(let i=muzzleSteam.length-1;i>=0;i--){
    const s=muzzleSteam[i];
    s.x+=s.vx*dt; s.y+=s.vy*dt; s.life-=dt;
    if(s.life<=0) muzzleSteam.splice(i,1);
  }
  for(let i=iceSteam.length-1;i>=0;i--){
    const m=iceSteam[i];
    m.position.y+=m.userData.vy*dt;
    m.position.x+=m.userData.vx*dt;
    m.position.z+=m.userData.vz*dt;
    m.userData.life-=dt;
    const fade=m.userData.life/m.userData.maxLife;
    m.scale.setScalar(m.userData.baseScale*Math.max(0,fade*.85));
    if(m.userData.life<=0||m.position.y<.05){releaseIceSteam(m);iceSteam.splice(i,1);}
  }
  const pmzIce=Math.floor(player.z/CS);
  if(pmzIce>=8&&pmzIce<14&&Math.random()<dt*2.2) spawnIceSteam();
  const garT=performance.now()*.001;
  if(garlandData.length){
    for(let i=0;i<garlandData.length;i++){
      const g=garlandData[i];
      const f=.82+.38*Math.sin(garT*3.8+g.phase);
      const tw=.88+.18*Math.sin(garT*5.5+g.phase*1.7);
      _garlandXform.makeScale(tw,tw,tw);
      _garlandXform.setPosition(g.x,g.y,g.z);
      garlandMesh.setMatrixAt(i,_garlandXform);
      _garlandColor.copy(g.baseColor).multiplyScalar(f);
      garlandMesh.setColorAt(i,_garlandColor);
    }
    garlandMesh.instanceMatrix.needsUpdate=true;
    if(garlandMesh.instanceColor) garlandMesh.instanceColor.needsUpdate=true;
  }
  for(const b of decorBulbs){
    const f=.78+.32*Math.sin(garT*3.2+b.userData.phase);
    const tw=(b.userData.baseScale||1)*(.9+.14*Math.sin(garT*4.8+b.userData.phase*1.4));
    b.material.color.copy(b.userData.baseColor).multiplyScalar(f);
    b.scale.setScalar(tw);
    if(b.userData.light) b.userData.light.intensity=1.1*f;
  }
  if(!elfHouseBroken){
    const hp=.55+.45*Math.sin(garT*2.4);
    elfHouseWinMat.emissiveIntensity=1.45+.35*hp;
    if(elfHouseDeco.roof){
      const rs=.9+.14*Math.sin(garT*3.1);
      elfHouseDeco.roof.scale.set(ELF_HOUSE_ROOF_SCALE*rs,ELF_HOUSE_ROOF_SCALE*rs,1);
      elfHouseDeco.roof.material.opacity=.82+.18*Math.sin(garT*2.8);
    }
    if(elfHouseDeco.ring){
      elfHouseDeco.ring.material.opacity=.26+.24*Math.sin(garT*2.2);
      elfHouseDeco.ring.rotation.z=garT*.35;
    }
    for(const b of elfHouseDeco.bulbs){
      const f=.88+.38*Math.sin(garT*4.2+b.userData.phase);
      b.material.color.copy(b.userData.baseColor).multiplyScalar(f);
      b.scale.setScalar((b.userData.baseScale||1)*(.9+.14*Math.sin(garT*5+b.userData.phase)));
    }
  }
  // Секретные стены слабо пульсуют, пока не открыты
  for(const idx in secretMeshes){
    const m=secretMeshes[idx];
    if(m&&!secretsRev[parseInt(idx,10)]){
      m.material.emissiveIntensity=0.25+0.15*Math.abs(Math.sin(garT*3));
    }
  }
  updateSnowPuffs(dt);
  updateFloorDrips(dt);
  updateScreenFx(dt,pmx,pmz);

  const wpnAnimating=input.isShooting||weaponKick>.04||ammoState.reloading||muzzleFlash>0;
  if(wpnAnimating||ammoState.ammo!==_lastWpnAmmo||dualMud!==_lastWpnDual){
    perfBeginSection('weaponDraw'); drawWeaponCanvas(weaponKick);
    weaponTex.needsUpdate=true; perfEndSection();
    _lastWpnAmmo=ammoState.ammo; _lastWpnDual=dualMud;
  }
  const bobAmp=player.bobAmp||0;
  const wBob=Math.sin(player.bobPhase)*.028*bobAmp-weaponKick*.04;
  const wSway=Math.sin(player.bobPhase*.5)*.03*bobAmp;
  if(dualMud){
    weaponSprite.position.set(0.62+wSway,-0.22+wBob,-0.55);
    weaponSprite.scale.set(0.38,0.25,1);
    weaponSprite2.visible=true;
    weaponSprite2.position.set(0.22-wSway*.8,-0.22+wBob,-0.55);
  } else {
    weaponSprite.position.set(0.48+wSway,-0.22+wBob,-0.55);
    weaponSprite.scale.set(0.42,0.27,1);
    weaponSprite2.visible=false;
  }
  if(dualMud!==_lastAmmoLblDual){ setAmmoLabel(dualMud?'ГРЯЗЬ ×2':'ГРЯЗЬ'); _lastAmmoLblDual=dualMud; }
  perfBeginSection('weapon'); const wpnGeom=getWeaponGeom();
  drawFxOverlay(wpnGeom); perfEndSection();

  // Поворот (стрелки — для клавиатуры без мыши)
  if(input.keys['arrowleft']) player.angle+=player.rotSpeed*dt;
  if(input.keys['arrowright']) player.angle-=player.rotSpeed*dt;
  if(input.lId!==null && input.lookHoldX!=null){
    const w=viewSize().w;
    const edge=Math.min(52,w*.14);
    if(input.lookHoldX>w-edge) player.angle-=2.15*dt*mouseSens;
  }

  camera.rotation.order='YXZ';
  camera.rotation.y=player.angle;
  camera.rotation.x=player.pitch+cameraKick*0.06;

  const spd=player.speed*zoneSpeedMul(pmz)*dt;
  let moveFwd=0, moveStr=0;
  if(keyHeld('w','KeyW','arrowup')||input.mouseFwd) moveFwd+=1;
  if(keyHeld('s','KeyS','arrowdown')) moveFwd-=1;
  if(keyHeld('a','KeyA')) moveStr-=1;
  if(keyHeld('d','KeyD')) moveStr+=1;
  if(input.jDx||input.jDy){moveFwd+=-input.jDy; moveStr+=input.jDx;}

  let dx=0,dz=0;
  if(moveFwd||moveStr){
    playerMoveBasis();
    dx+=(_moveFwd.x*moveFwd+_moveRight.x*moveStr)*spd;
    dz+=(_moveFwd.z*moveFwd+_moveRight.z*moveStr)*spd;
  }

  const PR=0.35;
  if(!mapBlockedR(player.x+dx,player.z,PR)) player.x+=dx;
  if(!mapBlockedR(player.x,player.z+dz,PR)) player.z+=dz;

  const moving=dx||dz;
  player.bobPhase+=moving?dt*7:0;
  player.bobY=moving?Math.sin(player.bobPhase)*.06:player.bobY*.85;
  player.bobAmp=(player.bobAmp||0)+((moving?1:0)-(player.bobAmp||0))*Math.min(1,dt*8);
  if(moving){
    sfxCd.step-=dt;
    if(sfxCd.step<=0){
      sfxStep();
      sfxCd.step=.34;
      spawnSnowPuff(player.x+(Math.random()-.5)*.25,player.z+(Math.random()-.5)*.25);
    }
  }else sfxCd.step=0;

  const shakeX=(Math.random()-.5)*camShake*.08, shakeY=(Math.random()-.5)*camShake*.04;
  camera.position.set(player.x+shakeX,.5+player.bobY+shakeY,player.z+(Math.random()-.5)*camShake*.08);

  updateDoors(dt);
  updatePickups();
  updateSecretWeapon();
  updateWallSplats(dt);

  if(sfxCd.laugh>0) sfxCd.laugh-=dt;
  if(sfxCd.approach>0) sfxCd.approach-=dt;
  tickHurtSfxCD(dt);
  if(mudBombCD>0){ mudBombCD-=dt; if(mudBombCD<=0) syncBombBtn(); }

  // Enemies
  if(updateEnemies(dt)) return;

  // Enemy projectiles
  for(let i=eprojs.length-1;i>=0;i--){
    const p=eprojs[i];
    p.x+=p.vx*dt; p.z+=p.vz*dt; p.life-=dt;
    p.y=.5+Math.sin(p.life*9+p.spin)*.025;
    if(p.mesh) p.mesh.position.set(p.x,p.y,p.z);
    if(p.shell){p.shell.position.set(p.x,p.y,p.z);p.shell.rotation.y+=dt*5;}
    if(p.glow) p.glow.position.set(p.x,p.y,p.z);
    p.trailT-=dt;
    if(p.trailT<=0){p.trailT=.11;spawnProjTrail(p.x,p.y,p.z);}
    if(p.life<=0||mapBlocked(p.x,p.z)){
      burstSnowHit(p.x,p.z);
      removeEnemyProjectile(p);
      eprojs.splice(i,1); continue;
    }
    if(Math.hypot(p.x-player.x,p.z-player.z)<.6){
      if(playerHurt(p.dmg,'#aaddff55',.14,.5)) return;
      burstSnowHit(p.x,p.z);
      removeEnemyProjectile(p);
      eprojs.splice(i,1);
    }
  }

  // Mud particles
  updateMudParticles(dt);

  // Взрывные брызги грязи
  updateMudSplashes(dt);

  // Watchdog: если враги живы, но никто не убит долго — подтянуть застрявшего к игроку
  const aliveN=aliveEnemyCount();
  if(aliveN>0 && !state.waveSpawning && state.phase==='play'){
    state.killWatchdog+=dt;
    if(state.killWatchdog>12){
      state.killWatchdog=0;
      let far=null,farD=-1;
      for(let i=0;i<enemies.length;i++){
        const e=enemies[i];
        if(e.dead) continue;
        const d=Math.hypot(e.x-player.x,e.z-player.z);
        const reachable=d<3||losClear(player.x,player.z,e.x,e.z);
        if(!reachable && d>farD){farD=d;far=e;}
      }
      if(far){
        const spot=SPAWN_ZONES
          .map(z=>({z,d:Math.hypot(z.x-player.x,z.z-player.z)}))
          .filter(o=>o.d>6&&o.d<16&&isWalkable(o.z.x,o.z.z,far.r*.85))
          .sort((a,b)=>a.d-b.d)[0];
        if(spot){far.x=spot.z.x;far.z=spot.z.z;far.aggroed=true;}
      }
    }
  } else {
    state.killWatchdog=0;
  }

  updateWaveProgression();
  updateSpawnQueue(dt);

  // Princess
  if(princess){
    const pdx=player.x-princess.x, pdz=player.z-princess.z, pdist=Math.hypot(pdx,pdz);
    princess.bobPhase+=dt*3;
    if(pdist<11){
      princess.fleeAngle+=(Math.random()-.5)*dt*3;
      const fa=Math.atan2(-pdx,-pdz)+princess.fleeAngle;
      const sp=3*(1-pdist/11*.3)*dt;
      const nx=princess.x+Math.sin(fa)*sp, nz=princess.z+Math.cos(fa)*sp;
      const pR=.35;
      if(!mapBlockedR(nx,princess.z,pR)) princess.x=nx;
      if(!mapBlockedR(princess.x,nz,pR)) princess.z=nz;
      princess.scared=Math.min(1,princess.scared+dt*3);
    } else {
      princess.scared=Math.max(0,princess.scared-dt*2);
      princess.wanderTimer-=dt;
      if(princess.wanderTimer<=0){princess.wanderAngle+=Math.PI/2*(Math.floor(Math.random()*4)-1.5);princess.wanderTimer=1.5+Math.random()*2;}
      const wx=princess.x+Math.sin(princess.wanderAngle)*1.5*dt, wz=princess.z+Math.cos(princess.wanderAngle)*1.5*dt;
      const pR=.35;
      if(!mapBlockedR(wx,princess.z,pR)) princess.x=wx;
      if(!mapBlockedR(princess.x,wz,pR)) princess.z=wz;
    }
    tickPrincessNear(pdist,dt);
    princessUpdateFlash(dt);
    syncPrincessMud(princess);
    princess.sprite.position.set(princess.x,.7+Math.sin(princess.bobPhase)*.05,princess.z);
    princess.light.position.set(princess.x,1.5,princess.z);
    if(princess.ring){
      princess.ring.position.set(princess.x,0.03,princess.z);
      princess.ring.material.opacity=princess.mudded>0?0.15:0.35+Math.sin(princess.bobPhase)*0.1;
    }
    if(pdist<2.5&&princess.mudHits>=princess.maxMudHits){winGame();return;}
  }

  // ЛУНА ПАДАЕТ — апокалипсис
  let moonT=0;
  if(moonFalling&&state.phase==='play'){
    moonFallSpeed+=moonFallAccel*dt;
    moonMesh.position.y-=moonFallSpeed*dt;
    moonT=Math.min(1,(moonFallStartY-moonMesh.position.y)/moonFallStartY);

    // Постепенное усиление свечения луны
    const glow=moonMesh.userData.glow;
    if(glow){
      const gs=10+moonT*16;
      glow.scale.set(gs,gs,1);
      glow.material.opacity=Math.min(1,.9+moonT*.25);
    }
    moonMat.color.setRGB(1,.97-moonT*.25,.9-moonT*.35);

    // Красная подсветка мира: существующие источники/туман, без новых световых источников
    moonFill.intensity=.28+moonT*2.8;
    moonFill.color.setRGB(1,.35-moonT*.2,.35-moonT*.25);
    hemiLight.color.setHex(0x662222);
    ambient.color.setHex(0x551111);
    scene.fog.color.setHex(0x330000);

    // Нарастающая экранная тряска
    if(Math.random()<dt*(6+moonT*22)) addShake(.04+moonT*.12);

    // Предупреждение о катастрофе с обратным отсчётом
    moonFallWarnT-=dt;
    if(moonFallWarnT<=0){
      const secs=Math.max(0,(moonMesh.position.y-MOON_SURFACE_Y)/Math.max(.1,moonFallSpeed));
      showMsg(moonT>.75?'☠ АПОКАЛИПСИС ЧЕРЕЗ '+Math.ceil(secs)+'с!':'⚠ ЛУНА ПАДАЕТ... АПОКАЛИПСИС ЧЕРЕЗ '+Math.ceil(secs)+'с');
      moonFallWarnT=2.2;
    }

    const tintOp=(.16+moonT*.55)*(.92+.08*Math.sin(performance.now()*.02));
    if(moonTintEl.style.opacity!==String(tintOp)) moonTintEl.style.opacity=String(tintOp);

    if(moonMesh.position.y<=MOON_SURFACE_Y){
      moonFalling=false;
      triggerMoonImpact();
    }
  }
  updateSky(dt,moonT);

  updatePrincessHUD();
  updateMoonHUD();
  updatePrincessMarker();
  updatePrincessSpeech(dt);
  perfBeginSection('snow'); if(state.phase==='play') updateSnow(dt); perfEndSection();
  if(state.phase==='play'){ updateIceTextures(dt); updateIceEmissive(dt); }
  perfBeginSection('xhair'); updateXhairHighlight(dt); perfEndSection();
  perfBeginSection('dmgNum'); drawDmgNumbers(fxCtx,fxCanvas.width,fxCanvas.height); perfEndSection();
  perfBeginSection('minimap'); drawMinimap(); perfEndSection();
}

function updateMoonHUD(){
  const el=document.getElementById('moon-hud');
  if(!el) return;
  if(state.phase==='impact'||moonImpacted){
    el.style.display='block';
    const txt='💥 АПОКАЛИПСИС!';
    if(el.textContent!==txt){ el.textContent=txt; el.style.color='#ff4444'; el.style.textShadow='0 0 12px #ff2222'; }
    return;
  }
  if(moonFalling){
    el.style.display='block';
    const secs=Math.max(0,(moonMesh.position.y-MOON_SURFACE_Y)/Math.max(.1,moonFallSpeed));
    const txt=`🌑 ЛУНА ПАДАЕТ... АПОКАЛИПСИС ЧЕРЕЗ ${Math.ceil(secs)}с`;
    if(el.textContent!==txt){ el.textContent=txt; el.style.color='#ff6644'; el.style.textShadow='0 0 12px #ff2222'; }
    return;
  }
  if(moonHits>0){
    el.style.display='block';
    const txt=`🌑 Луна: ${moonHits}/${moonMaxHits}`;
    if(el.textContent!==txt){ el.textContent=txt; el.style.color=''; el.style.textShadow=''; }
  } else {
    el.style.display='none';
  }
}

// ── GAME STATE ────────────────────────────────────────────────
let starting=false;
export async function startGame(){
  if(starting) return;
  starting=true;
  try{
    if(!assetsReady) await loadTextures();
  }catch(err){ console.error(err); starting=false; return; }
  try{
  bumpGameRun();
  bumpLbSubmitToken();
  unlockAudio();
  setAudioMuted(false);
  clearAllInputState();
  [...enemies].forEach(e=>removeCorpse(e));
  enemies.length=0;
  eprojs.forEach(p=>removeEnemyProjectile(p));
  eprojs.length=0;
  mudParticles.forEach(p=>releaseMudMesh(p)); mudParticles=[];
  mudSplashes.forEach(s=>releaseMudSplash(s)); mudSplashes.length=0;
  clearWallSplats();
  doorOpen.fill(0); secretsRev.fill(0); elfHouseRev.fill(0); sfxCd.door=0; sfxCd.laugh=0; sfxCd.approach=0;
  for(const idx in secretMeshes) if(secretMeshes[idx]) secretMeshes[idx].visible=true;
  resetElfHouse();
  for(const idx in doorMeshes){
    if(doorMeshes[idx]){
      doorMeshes[idx].position.y=.5;
      doorMeshes[idx].userData.particles=false;
    }
  }
  initPickups();
  resetSecretWeapon();
  resetPrincess();
  resetMoon();
  document.getElementById('princess-hint').style.display='none';
  document.getElementById('princess-marker').style.display='none';
  state.score=0;state.wave=1;state.waveSpawning=false;state.waveActive=false;state.bossSpawned=false;state.bossAlive=false;state.bossPending=false;
  state.comboCount=0;state.comboTimer=0;state.comboMul=1;
  activePerks.clear();
  ammoState.MAX_AMMO=BASE_MAX_AMMO; ammoState.RELOAD_TIME=BASE_RELOAD_TIME;
  player.speed=BASE_PLAYER_SPEED;
  state.hpRegenTimer=10;
  state.killWatchdog=0; resetHurtSfxCD();
  resetPrincessSpeech();
  document.getElementById('combo-hud').style.display='none';
  document.getElementById('perk-overlay').style.display='none';
  markMinimapDirty();
  snowMesh.visible=true;
  ammoState.ammo=ammoState.MAX_AMMO;ammoState.reloading=false;shootCooldown=0;input.isShooting=false;input.mouseFwd=false;input.mouseLook=false;weaponKick=0;
  mudStream=[];muzzleSteam.length=0;iceSteam.forEach(m=>releaseIceSteam(m));iceSteam.length=0;
  mudSplashes.forEach(s=>releaseMudSplash(s)); mudSplashes.length=0;
  clearLightVfx();
  muzzleFlash=0;camShake=0;mudJetPhase=0;tankDripT=0;state.lastZone='';sfxCd.step=0;flFlickerPhase=0;
  clearDmgNumbers(); clearHitStop(); resetHeartbeat(); mudBombCD=0;
  tutActive=false; if(tutEl()) tutEl().classList.remove('on');
  fxCtx.clearRect(0,0,fxCanvas.width,fxCanvas.height);
  player.x=16*CS+CS/2; player.z=19*CS+CS/2; player.angle=0; player.pitch=0;
  player.hp=100; player.maxArmor=Math.max(25,difficulty.playerArmor); player.armor=difficulty.playerArmor;
  player.bobPhase=0; player.bobY=0; player.bobAmp=0;
  resetRunStats();
  document.getElementById('overlay').style.display='none';
  document.getElementById('ol-stats').style.display='none';
  document.getElementById('boss-wrap').style.display='none';
  document.getElementById('reload-txt').style.display='none';
  document.getElementById('score').textContent='0';
  document.getElementById('wave-txt').textContent='ВОЛНА 1';
  document.getElementById('ol-score').style.display='none';
  document.getElementById('lock-hint').style.opacity=isTouchUI?'0':'1';
  document.body.classList.add('playing');
  if(!isWalkable(player.x,player.z,.35)){
    const spot=findFloorSpot(player.x,player.z,.35);
    player.x=spot.x; player.z=spot.z;
  }
  updateHPUI(); updateAmmoUI();
  resetSnowAroundPlayer();
  spawnWave(1);
  state.phase='play'; last=performance.now();
  syncBombBtn();
  renderer.setAnimationLoop(loop);
  startMusic('explore');
  startTutorial();
  }finally{
    starting=false;
  }
}

function apocalypse(){
  if(state.phase==='dead') return;
  bumpGameRun();
  clearSpawnQueue();
  state.phase='dead';
  stopMusic();
  setAudioMuted(true);
  snowMesh.visible=false;
  document.getElementById('perk-overlay').style.display='none';
  renderer.setAnimationLoop(loop);
  releasePointerLock();
  const ol=document.getElementById('overlay'); ol.style.display='flex';
  document.body.classList.remove('playing');
  document.getElementById('ol-title').innerHTML='АПОКАЛИПСИС<span>ЛУНА УПАЛА</span>';
  document.getElementById('ol-sub').textContent='☃ СНЕГОВИКИ ПОБЕДИЛИ... НАВСЕГДА ☃';
  const sc=document.getElementById('ol-score'); sc.style.display='block';
  sc.textContent=`СЧЁТ: ${state.score}  |  ВОЛНА: ${state.wave}`;
  document.getElementById('ol-btn').textContent='▶ ЕЩЁ РАЗ';
  finishRun(false);
}

export function endGame(){
  bumpGameRun();
  clearSpawnQueue();
  state.phase='dead';
  stopMusic();
  setAudioMuted(true);
  snowMesh.visible=false;
  document.getElementById('perk-overlay').style.display='none';
  renderer.setAnimationLoop(loop);
  releasePointerLock();
  const ol=document.getElementById('overlay'); ol.style.display='flex';
  document.body.classList.remove('playing');
  document.getElementById('ol-title').innerHTML='ТЫ УМЕР<span>GAME OVER</span>';
  document.getElementById('ol-sub').textContent='☃ СНЕГОВИКИ ПОБЕДИЛИ... ПОКА ☃';
  const sc=document.getElementById('ol-score'); sc.style.display='block';
  sc.textContent=`СЧЁТ: ${state.score}  |  ВОЛНА: ${state.wave}`;
  document.getElementById('ol-btn').textContent='▶ ЕЩЁ РАЗ';
  finishRun(false);
}

function loop(ts){
  perfBeginFrame(ts);
  let dt=Math.min((ts-last)/1000,.05); last=ts;
  dt=applyHitStop(dt); // замедление времени для «сочности» киллов
  update(dt);
  if(anyPostFx()){
    if(postfx.bloomPass) postfx.bloomPass.enabled=postfx.bloomEnabled;
    if(postfx.crtPass){ postfx.crtPass.enabled=postfx.crtEnabled; if(postfx.crtEnabled) postfx.crtPass.uniforms.uTime.value=ts*0.001; }
    // Комбо-вспышка: переиспользуем существующий bloom pass, 0 новых объектов
    if(postfx.bloomPass && postfx.bloomEnabled){
      if(state.comboMul>=2 && comboFlashT<=0) comboFlashT=.5;
      if(comboFlashT>0){ comboFlashT-=dt; postfx.bloomPass.strength=lherm(0.55,.95,Math.min(1,comboFlashT/.5)); if(comboFlashT<=0) postfx.bloomPass.strength=0.55; }
      else postfx.bloomPass.strength=0.55;
    }
    postfx.composer.render();
  }else{
    renderer.render(scene,camera);
  }
  perfEndFrame();
}
let comboFlashT=0;
function lherm(a,b,t){return a+(b-a)*t;}
initComposer();
initInput({
  getMouseSens,
  getFsGuard,
  doShoot, doReload, doMudBomb, tryOpenDoor,
  pauseGame, resumeGame, toggleUserMute,
});

// Test-only debug API (available only with ?debug in the URL).
// It exposes read-only state and camera/position helpers; it does not alter win logic.
if(/[?&]debug\b/.test(location.search)){
  const api={
    get phase(){ return state.phase; },
    get princessHits(){ return princess?princess.mudHits:0; },
    get princessMax(){ return princess?princess.maxMudHits:0; },
    get princess(){ return princess?{x:princess.x,z:princess.z,mudHits:princess.mudHits,mudded:princess.mudded,fullyMudded:!!princess.fullyMudded}:null; },
    get playerPos(){ return {x:player.x,z:player.z}; },
    get moon(){ return { hits:moonHits, falling:moonFalling, impacted:moonImpacted, y:moonMesh.position.y, speed:moonFallSpeed, splats:moonSplatMesh?moonSplatMesh.count:0, hasSplatMesh:!!moonSplatMesh }; },
    get moonPos(){ return {x:moonMesh.position.x,y:moonMesh.position.y,z:moonMesh.position.z}; },
    get impactT(){ return moonImpactT; },
    aimAt(x,y,z){
      const dx=x-player.x, dy=y-.5, dz=z-player.z;
      player.angle=Math.atan2(-dx,-dz);
      player.pitch=Math.atan2(dy,Math.hypot(dx,dz));
      cameraKick=0;
    },
    aimPrincess(){ if(princess) api.aimAt(princess.x,.75,princess.z); },
    aimMoon(){ api.aimAt(moonMesh.position.x,moonMesh.position.y,moonMesh.position.z); },
    shoot(){
      shootCooldown=0;
      ammoState.reloading=false;
      doShoot();
    },
    refill(){ ammoState.ammo=ammoState.MAX_AMMO; ammoState.reloading=false; updateAmmoUI(); },
    setPrincess(x,z){ if(princess){ princess.x=x; princess.z=z; } },
    setMoonY(y){ moonMesh.position.y=y; },
    startPrincessEncounter(){
      clearSpawnQueue();
      for(const e of [...enemies]) removeCorpse(e);
      enemies.length=0;
      eprojs.length=0;
      state.wave=5; state.bossSpawned=true; state.bossAlive=false; state.bossPending=false;
      state.waveActive=false; state.waveSpawning=false;
      document.getElementById('wave-txt').textContent='👸 ПРИНЦЕССА';
      spawnPrincess();
    },
    spawnPrincessDirect(){ spawnPrincess(); return !!princess; },
    async startGame(){ return startGame(); },
    pauseGame(){ return pauseGame(); },
    resumeGame(){ return resumeGame(); },
    resetMoon,
    get shots(){ return runStats.shots; },
    get princessRay(){ return princess?{d:Math.hypot(princess.x-player.x,princess.z-player.z),mudded:princess.mudded,hits:princess.mudHits}:null; },
    get waveState(){ return {wave:state.wave,bossSpawned:state.bossSpawned,bossAlive:state.bossAlive,waveSpawning:state.waveSpawning,waveActive:state.waveActive,bossPending:state.bossPending,phase:state.phase}; },
    get dbgPrincessHit(){ return window.__dbgPrincessHit===true; },
    get dbgShots(){ return window.__dbgShots||0; },
    get ammo(){ return ammoState.ammo; },
    takeHit(){ return princess?princessTakeHit():false; },
    get shots(){ return runStats.shots; },
    forceHUD(){ updatePrincessHUD(); return document.getElementById('princess-hint')?document.getElementById('princess-hint').textContent:''; },
    setPlayerPos(x,z){ player.x=x; player.z=z; },
    get sceneChildCount(){ return scene.children.length; },
    async tryPrincessHit(){ if(!princess) return {missed:true,reason:'no princess'}; api.aimAt(princess.x,.75,princess.z); await new Promise(r=>setTimeout(r,50)); const shots0=runStats.shots,hits0=princess.mudHits; api.shoot(); return {missed:princess.mudHits===hits0,shots:runStats.shots-shots0,hitsBefore:hits0,hitsAfter:princess.mudHits,d:Math.hypot(princess.x-player.x,princess.z-player.z)}; },
  };
  window.__crappyDebug=api;
}
