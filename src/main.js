import {ETYPES,CORPSE_LIFE,CORPSE_FALL,COMBO_WINDOW,PERKS,FLOOR_Y,MUD_COLORS} from './config.js';
import { gameState as state } from './core/state.js';
import { input, keyHeld, clearAllInputState, releasePointerLock, initInput } from './input/input.js';
import { player, BASE_MAX_AMMO, BASE_RELOAD_TIME, BASE_PLAYER_SPEED, ammoState } from './player/player.js';
import * as THREE from 'three';
import { renderer, onResize, postfx, initComposer, anyPostFx, setContextRestoredHandler } from './engine/renderer.js';
import { scene } from './engine/scene.js';
import { camera } from './engine/camera.js';
import { isMobileDevice, isTouchUI, viewSize } from './engine/viewport.js';
import { MW, MH, CS, ICE_ZONE_MZ0, ICE_ZONE_MZ1, tileIdx, tileRaw, mapAt, mapBlocked, isBlocking,
  doorOpen, secretsRev, elfHouseRev, SPAWN_ZONES, elfHouseMeshes,
  ELF_HOUSE_MX, ELF_HOUSE_MZ, ELF_HOUSE_IDX, ELF_HOUSE_HITS_NEEDED, ELF_HOUSE_ELF_COUNT, ELF_HOUSE_ROOF_SCALE, SECRET_WEAPON_MX, SECRET_WEAPON_MZ } from './world/map.js';
import { mapBlockedR, isWalkable, findFloorSpot } from './world/collision.js';
import { elfHouseWinMat, elfHouseDeco, updateSky, assetsReady, loadTextures,
  secretMeshes, doorMeshes, doorList, garlandData, garlandMesh, _garlandXform, _garlandColor } from './world/geometry.js';
import { enemies, eprojs, ENEMY_BASE_Y, makeSpriteMesh, PRINCESS_SCALE, syncPrincessMud, syncEnemyMud,
  clearSpawnFx, trimCorpses, removeCorpse, removeEnemyProjectile, addEnemyMudSplats } from './enemies/enemy.js';
import { updateEnemies, aliveEnemyCount } from './enemies/ai.js';
import { spawnWave, spawnEnemyAt, finishBossSpawn } from './enemies/spawn.js';
let _fsGuard=0;
setContextRestoredHandler(()=>{ if(state.phase==='play'){ last=performance.now(); renderer.setAnimationLoop(loop); } });

// ══════════════════════════════════════════════════════════════
//  ДЕРЬМОВОЕ РОЖДЕСТВО 3D — Three.js FPS Engine
// ══════════════════════════════════════════════════════════════

const xhairEl=document.getElementById('xhair');
const scoreEl=document.getElementById('score');
export const bossFillEl=document.getElementById('boss-fill');
export const bossWrapEl=document.getElementById('boss-wrap');
const ammoNumEl=document.getElementById('ammo-num');
const _ammoLblEl=document.getElementById('ammo-lbl');
let _lastAmmoLblDual=null;
const _raycaster=new THREE.Raycaster();
const _screenCenter=new THREE.Vector2(0,0);
const _raySprites=[];

let dualMud=false, secretWeaponTaken=false, secretWeaponPickup=null;
let elfHouseHits=0, elfHouseBroken=false;

// ── LIGHTING ──────────────────────────────────────────────────
const hemiLight=new THREE.HemisphereLight(0x6699cc,0x1a3058,0.58);
scene.add(hemiLight);
const ambient = new THREE.AmbientLight(0x3a5888,0.48);
scene.add(ambient);
const moonFill=new THREE.DirectionalLight(0x88bbee,0.28);
moonFill.position.set(-8,14,10);
scene.add(moonFill);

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

// Снегопад (InstancedMesh)
const SNOW_COUNT=350;
const snowGeo=new THREE.SphereGeometry(0.04,3,3);
const snowMat=new THREE.MeshBasicMaterial({color:0xf0f8ff,transparent:true,opacity:0.75,fog:false});
const snowMesh=new THREE.InstancedMesh(snowGeo,snowMat,SNOW_COUNT);
snowMesh.frustumCulled=false;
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
  for(let i=0;i<SNOW_COUNT;i++){
    const s=snowData[i];
    s.y+=s.vy*dt;
    s.x+=s.vx*dt+Math.sin(t*0.7+s.phase)*0.008;
    s.z+=s.vz*dt+Math.cos(t*0.5+s.phase)*0.006;
    if(s.y<-0.4){
      s.y=4.5+Math.random()*1.5;
      s.x=player.x+(Math.random()-0.5)*28;
      s.z=player.z+(Math.random()-0.5)*28;
    }
    _snowMtx.makeTranslation(s.x,s.y,s.z);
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

const _moveFwd=new THREE.Vector3(), _moveRight=new THREE.Vector3(), _upY=new THREE.Vector3(0,1,0), _princessNdc=new THREE.Vector3(), _toPrincess=new THREE.Vector3();
function playerMoveBasis(){
  const sin=Math.sin(player.angle), cos=Math.cos(player.angle);
  _moveFwd.set(-sin,0,-cos);
  _moveRight.set(cos,0,-sin);
}

export function sfxWarpIn(dist){
  if(!audioCtx||!masterGain) return;
  const tt=audioCtx.currentTime;
  const vol=Math.max(.05,.38*(1-Math.min(1,dist/18)));
  const g=audioCtx.createGain();
  g.gain.setValueAtTime(0.0001,tt);
  g.gain.linearRampToValueAtTime(vol,tt+.05);
  g.gain.exponentialRampToValueAtTime(0.0001,tt+.5);
  g.connect(masterGain);
  const o=audioCtx.createOscillator();
  o.type='sawtooth';
  o.frequency.setValueAtTime(120,tt);
  o.frequency.exponentialRampToValueAtTime(900,tt+.35);
  const o2=audioCtx.createOscillator();
  o2.type='sine';
  o2.frequency.setValueAtTime(260,tt);
  o2.frequency.exponentialRampToValueAtTime(1500,tt+.32);
  o.connect(g); o2.connect(g);
  o.start(tt); o.stop(tt+.52);
  o2.start(tt); o2.stop(tt+.52);
}
let mudParticles=[];
let princess=null;
export const activePerks=new Set();
let _simStamp=0;
function bumpGameRun(){state.gameRunId++;}

// ── HAPTICS (мобильная вибрация) ──────────────────────────────
function vibrate(ms){ try{ if(navigator.vibrate) navigator.vibrate(ms); }catch(e){} }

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
try{ tutSeen=localStorage.getItem('dcx3d_tutseen')==='1'; }catch(e){}
const tutEl=()=>document.getElementById('tutorial');
function endTutorial(){
  tutActive=false;
  const el=tutEl(); if(el) el.classList.remove('on');
  tutSeen=true;
  try{ localStorage.setItem('dcx3d_tutseen','1'); }catch(e){}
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

// ── DIFFICULTY & PROGRESSION ──────────────────────────────────
const DIFFICULTY={
  easy:  {key:'easy',  label:'ЛЕГКО', ehp:0.75, edmg:0.7,  espeed:0.9,  countMul:0.8, playerArmor:40, regenFloor:75},
  normal:{key:'normal',label:'НОРМА', ehp:1.0,  edmg:1.0,  espeed:1.0,  countMul:1.0, playerArmor:25, regenFloor:60},
  hard:  {key:'hard',  label:'АД',    ehp:1.35, edmg:1.35, espeed:1.12, countMul:1.25,playerArmor:15, regenFloor:45},
};
export let difficulty=DIFFICULTY.normal;
const HS_KEY='dcx3d_highscores_v1';
function loadHighscores(){
  try{ return JSON.parse(localStorage.getItem(HS_KEY))||{}; }catch(e){ return {}; }
}
function saveHighscore(diffKey,rec){
  try{
    const all=loadHighscores();
    const prev=all[diffKey]||{score:0,wave:0,time:0,kills:0};
    const better=(rec.score>prev.score);
    if(better) all[diffKey]=rec;
    localStorage.setItem(HS_KEY,JSON.stringify(all));
    return better;
  }catch(e){ return false; }
}
// Статистика текущего забега (время без паузы/экрана перков)
const runStats={kills:0,shots:0,hits:0,startedAt:0,maxCombo:0,damageTaken:0,pausedAccum:0,pauseStarted:0};
function resetRunStats(){
  runStats.kills=0;runStats.shots=0;runStats.hits=0;runStats.startedAt=performance.now();
  runStats.maxCombo=0;runStats.damageTaken=0;runStats.pausedAccum=0;runStats.pauseStarted=0;
}
function beginRunPauseClock(){
  if(!runStats.pauseStarted) runStats.pauseStarted=performance.now();
}
function endRunPauseClock(){
  if(runStats.pauseStarted){
    runStats.pausedAccum+=performance.now()-runStats.pauseStarted;
    runStats.pauseStarted=0;
  }
}
function runElapsed(){
  const now=performance.now();
  const paused=runStats.pausedAccum+(runStats.pauseStarted?now-runStats.pauseStarted:0);
  return Math.max(0,(now-runStats.startedAt-paused)/1000);
}
function fmtTime(s){ const m=Math.floor(s/60),ss=Math.floor(s%60); return `${m}:${ss.toString().padStart(2,'0')}`; }

// ── ONLINE LEADERBOARD (PHP + SQLite backend) ─────────────────
const LB={
  url:'stats.php',
  nameKey:'dcx3d_name',
  localKey:'dcx3d_localboard_v1',
  enabled:true,
};
let lbSubmitToken=0;
function lbGetName(){
  try{ return localStorage.getItem(LB.nameKey)||''; }catch(e){ return ''; }
}
function lbSetName(n){
  try{ localStorage.setItem(LB.nameKey,(n||'').slice(0,16)); }catch(e){}
}
function lbLocalLoad(){
  try{
    const d=JSON.parse(localStorage.getItem(LB.localKey)||'{}');
    return {easy:Array.isArray(d.easy)?d.easy:[],normal:Array.isArray(d.normal)?d.normal:[],hard:Array.isArray(d.hard)?d.hard:[]};
  }catch(e){ return {easy:[],normal:[],hard:[]}; }
}
function lbLocalInsert(rec){
  const data=lbLocalLoad();
  const diff=rec.diff||'normal';
  const row={
    name:rec.name,score:rec.score|0,wave:rec.wave|0,kills:rec.kills|0,
    acc:rec.acc|0,combo:rec.combo|0,time:rec.time|0,won:rec.won?1:0,
    ts:(Date.now()/1000)|0,
  };
  const arr=(data[diff]||[]).concat(row);
  arr.sort((a,b)=>b.score-a.score||a.ts-b.ts);
  data[diff]=arr.slice(0,20);
  try{ localStorage.setItem(LB.localKey,JSON.stringify(data)); }catch(e){}
  const rank=data[diff].findIndex(r=>r.ts===row.ts&&r.name===row.name&&r.score===row.score)+1;
  return {ok:true,rank,rows:data[diff].slice(0,20),local:true};
}
async function lbSubmit(rec){
  if(!LB.enabled) return lbLocalInsert(rec);
  try{
    const res=await fetch(`${LB.url}?action=submit`,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(rec),
    });
    let j=null;
    try{ j=await res.json(); }catch(_){}
    if(res.status===429||(j&&j.err==='rate')) return {ok:false,err:'rate',status:429};
    if(j&&j.err==='sig') return {ok:false,err:'sig',status:res.status||403};
    if(res.ok&&j&&j.ok) return j;
  }catch(e){}
  return lbLocalInsert(rec);
}
async function lbFetchTop(diff,limit=20){
  const localRows=()=> (lbLocalLoad()[diff]||[]).slice(0,limit);
  if(!LB.enabled) return {ok:true,rows:localRows(),local:true};
  try{
    const res=await fetch(`${LB.url}?action=top&diff=${encodeURIComponent(diff)}&limit=${limit}`);
    let j=null;
    try{ j=await res.json(); }catch(_){}
    if(res.ok&&j&&j.ok) return {ok:true,rows:j.rows||[]};
  }catch(e){}
  return {ok:true,rows:localRows(),local:true};
}


function resetCombo(){
  if(state.comboCount>0){
    state.comboCount=0;state.comboTimer=0;state.comboMul=1;
    document.getElementById('combo-hud').style.display='none';
  }
}

let hurtSfxCD=0;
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

function killEnemy(e){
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
  }
  state.killWatchdog=0;
  if(princess) princessSay('enemyKilled');
  if(e.type==='boss'){state.bossAlive=false;bossWrapEl.style.display='none';triggerHitStop(.28);vibrate([60,40,120]);}
  flashHit('#ffdd4444');
  addShake(e.type==='boss'?.2:.1);
  sfxKill();
  for(let i=0;i<6;i++) spawnMudParticle(e.x,FLOOR_Y+.05,e.z,0x6B3A1A,.35);
}

// ── AUDIO ─────────────────────────────────────────────────────
// Web Audio API: мгновенный старт, дешёвые одновременные звуки, надёжная разблокировка iOS.
// HTMLAudio — фолбэк, если Web Audio недоступен.
let audioOk=false, stepTimer=0;
const SFX_FILES={shoot:'sounds/shoot.wav',hit:'sounds/hit.wav',kill:'sounds/kill.wav',reload:'sounds/reload.wav',hurt:'sounds/player_hit.wav',door:'sounds/door.wav',step:'sounds/step.wav',enemy_attack:'sounds/enemy_attack.wav',enemy_stomp:'sounds/enemy_stomp.wav'};
let doorSfxCD=0, enemyLaughCD=0, enemyApproachCD=0;
const sfxCache={};
let audioCtx=null, masterGain=null;
const sfxBuffers={};
function loadSfxBuffer(name){
  if(!audioCtx) return;
  fetch(SFX_FILES[name]).then(r=>r.arrayBuffer())
    .then(b=>audioCtx.decodeAudioData(b))
    .then(buf=>{sfxBuffers[name]=buf;})
    .catch(()=>{});
}
function unlockAudio(){
  if(audioOk){ if(audioCtx&&audioCtx.state==='suspended') audioCtx.resume().catch(()=>{}); return; }
  audioOk=true;
  try{
    const AC=window.AudioContext||window.webkitAudioContext;
    if(AC){
      audioCtx=new AC();
      masterGain=audioCtx.createGain();
      masterGain.gain.value=1;
      masterGain.connect(audioCtx.destination);
      for(const n in SFX_FILES) loadSfxBuffer(n);
      if(audioCtx.state==='suspended') audioCtx.resume().catch(()=>{});
    }
  }catch(e){ audioCtx=null; }
  if(!audioCtx) playSfx('step',.01);
}
let userMuted=false, overlayMuted=false;
function applyMuteState(){ if(masterGain) masterGain.gain.value=(userMuted||overlayMuted)?0:1; }
function setAudioMuted(m){ overlayMuted=m; applyMuteState(); }
function toggleUserMute(){
  userMuted=!userMuted;
  applyMuteState();
  const b=document.getElementById('mute-btn');
  if(b) b.textContent=userMuted?'🔇':'🔊';
}
function playSfx(name,vol=1,rate=1){
  if(!audioOk) return;
  if(audioCtx&&sfxBuffers[name]){
    if(audioCtx.state==='suspended') audioCtx.resume().catch(()=>{});
    const s=audioCtx.createBufferSource();
    s.buffer=sfxBuffers[name];
    s.playbackRate.value=rate;
    const g=audioCtx.createGain();
    g.gain.value=Math.min(1,vol*sfxVolume);
    s.connect(g); g.connect(masterGain);
    s.start(0);
    return;
  }
  if(audioCtx) return; // Web Audio активен, но буфер ещё грузится — пропускаем
  const src=SFX_FILES[name]; if(!src) return;
  if(!sfxCache[name]){const a=new Audio(src);a.preload='auto';sfxCache[name]=a;}
  const a=sfxCache[name].cloneNode();
  a.volume=Math.min(1,vol);
  a.playbackRate=rate;
  a.play().catch(()=>{});
}
function sfxShoot(){playSfx('shoot',.85);}
function sfxHit(){playSfx('hit',.7);}
function sfxKill(){playSfx('kill',.8);}
function sfxReload(){playSfx('reload',.75);}
function sfxHurt(){playSfx('hurt',.9);}
function sfxStep(){playSfx('step',.85);}
function enemyStompVolume(dist,type){
  const cfg=ETYPES[type]||ETYPES.grunt;
  const far=(cfg.shootR?(cfg.shootR)+2:(cfg.aggroRange||5.5))+3;
  if(dist>far) return 0;
  const near=1.0;
  const t=1-Math.max(0,Math.min(1,(dist-near)/(far-near)));
  const base=0.52+t*t*0.48;
  const mul=type==='boss'?1.12:type==='elite'?1.06:1;
  return Math.min(1,base*mul);
}

export function sfxEnemyStomp(dist,type='grunt'){
  const vol=enemyStompVolume(dist,type);
  if(vol<0.06) return;
  playSfx('enemy_stomp',vol,.97+Math.random()*.06);
}
export function sfxEnemyAttack(gap=.7){
  if(!audioOk) return;
  if(enemyLaughCD>0) return;
  enemyLaughCD=gap;
  playSfx('enemy_attack',.9);
}
export function sfxEnemyApproach(vol=.4,gap=.35){
  if(!audioOk) return;
  if(enemyApproachCD>0) return;
  enemyApproachCD=gap;
  playSfx('enemy_attack',Math.max(.25,Math.min(.7,vol*.65)));
}
function sfxDoorOpen(vol=.75){
  if(!audioOk||doorSfxCD>0) return;
  doorSfxCD=.35;
  playSfx('door',vol);
}
document.body.addEventListener('pointerdown',unlockAudio,{passive:true});

// ── MUSIC (процедурная, Web Audio) ────────────────────────────
// Атмосферный эмбиент в коридорах, боевой трек на волнах, тяжёлый на боссе.
// Всё через masterGain — mute и оверлеи глушат музыку заодно.
let musicGain=null, musicMode='none', musicTimer=null, musicStep=0, musicNextTime=0, musicCalmT=0;
const MUSIC_LOOKAHEAD=0.12, MUSIC_TICK=25;
const mtf=m=>440*Math.pow(2,(m-69)/12);
const MSCALE=[57,60,62,64,65,67,69,72]; // A-minor-ish
function initMusic(){
  if(!audioCtx||musicGain) return;
  musicGain=audioCtx.createGain();
  musicGain.gain.value=0.0001;
  musicGain.connect(masterGain);
}
function musicTone(freq,t,dur,type,vol){
  if(!audioCtx) return;
  const o=audioCtx.createOscillator(),g=audioCtx.createGain();
  o.type=type; o.frequency.value=freq;
  const a=Math.min(0.03,dur*.3), r=Math.min(dur*.5,.25);
  g.gain.setValueAtTime(0.0001,t);
  g.gain.linearRampToValueAtTime(vol,t+a);
  g.gain.setValueAtTime(vol,t+dur-r);
  g.gain.linearRampToValueAtTime(0.0001,t+dur);
  o.connect(g); g.connect(musicGain);
  o.start(t); o.stop(t+dur+.02);
}
function musicBell(freq,t,dur,vol){
  if(!audioCtx) return;
  const o=audioCtx.createOscillator(),g=audioCtx.createGain();
  o.type='sine'; o.frequency.value=freq;
  g.gain.setValueAtTime(0.0001,t);
  g.gain.linearRampToValueAtTime(vol,t+.006);
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g); g.connect(musicGain);
  o.start(t); o.stop(t+dur+.02);
}
function musicKick(t){
  if(!audioCtx) return;
  const o=audioCtx.createOscillator(),g=audioCtx.createGain();
  o.type='sine';
  o.frequency.setValueAtTime(140,t);
  o.frequency.exponentialRampToValueAtTime(45,t+.12);
  g.gain.setValueAtTime(.16,t);
  g.gain.exponentialRampToValueAtTime(0.0001,t+.18);
  o.connect(g); g.connect(musicGain);
  o.start(t); o.stop(t+.2);
}
function scheduleMusicStep(step,t,sd){
  const mode=musicMode;
  if(mode==='explore'){
    if(step%16===0){
      const chords=[[45,52,60],[41,48,57]];
      const ch=chords[(step/16)|0];
      ch.forEach(m=>musicTone(mtf(m),t,sd*15,'sine',.07));
      ch.forEach(m=>musicTone(mtf(m)*1.004,t,sd*15,'triangle',.04));
      musicTone(mtf(33),t,sd*15,'sine',.1);
    }
    if(step%8===4&&Math.random()<.55){
      const m=MSCALE[2+((Math.random()*5)|0)];
      musicBell(mtf(m+12),t,sd*6,.1);
    }
  } else if(mode==='combat'){
    const bass=[45,45,52,48,45,45,53,52];
    if(step%2===0) musicTone(mtf(bass[(step/2)%bass.length]-12),t,sd*1.8,'sawtooth',.12);
    const arp=[57,60,64,60,57,64,67,64];
    musicTone(mtf(arp[step%arp.length]),t,sd*.9,'square',.045);
    if(step%4===0) musicKick(t);
  } else if(mode==='boss'){
    const bass=[45,45,46,45,52,51,45,44];
    if(step%2===0) musicTone(mtf(bass[(step/2)%bass.length]-12),t,sd*1.6,'sawtooth',.14);
    if(step%4===0) musicKick(t);
    if(step%8===2||step%8===6){
      musicTone(mtf(45),t,sd*2,'square',.055);
      musicTone(mtf(51),t,sd*2,'square',.045); // тритон — тревога
    }
    const arp=[69,72,75,72];
    musicTone(mtf(arp[step%arp.length]),t,sd*.8,'sawtooth',.028);
  }
}
function musicScheduler(){
  if(!audioCtx||musicMode==='none') return;
  const bpm=musicMode==='boss'?150:musicMode==='combat'?124:76;
  const sd=60/bpm/4;
  while(musicNextTime<audioCtx.currentTime+MUSIC_LOOKAHEAD){
    scheduleMusicStep(musicStep,musicNextTime,sd);
    musicNextTime+=sd;
    musicStep=(musicStep+1)%32;
  }
}
function startMusic(mode){
  if(!audioCtx) return;
  initMusic();
  if(musicMode===mode&&musicTimer) return;
  musicMode=mode;
  const now=audioCtx.currentTime;
  const target=(mode==='boss'?.4:mode==='combat'?.32:.24)*musicVolume;
  musicGain.gain.cancelScheduledValues(now);
  musicGain.gain.setValueAtTime(Math.max(0.0001,musicGain.gain.value),now);
  musicGain.gain.linearRampToValueAtTime(target,now+1.2);
  if(!musicTimer){
    musicNextTime=now+.1;
    musicTimer=setInterval(musicScheduler,MUSIC_TICK);
  }
}
function stopMusic(){
  musicMode='none';
  if(musicGain){
    const now=audioCtx.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setValueAtTime(Math.max(0.0001,musicGain.gain.value),now);
    musicGain.gain.linearRampToValueAtTime(0.0001,now+.7);
  }
  if(musicTimer){clearInterval(musicTimer);musicTimer=null;}
}
function updateMusicState(dt){
  if(!audioCtx||state.phase!=='play') return;
  let want='explore';
  if(state.bossAlive) want='boss';
  else if(aliveEnemyCount()>0) want='combat';
  const rank={none:0,explore:0,combat:1,boss:2};
  if(rank[want]>=rank[musicMode]){
    musicCalmT=0;
    if(want!==musicMode) startMusic(want);
  } else {
    musicCalmT+=dt;
    if(musicCalmT>4){ musicCalmT=0; startMusic(want); }
  }
}
// Сердцебиение при низком HP — независимо от музыки, через masterGain
let heartT=0;
function musicHeartbeat(){
  if(!audioCtx) return;
  const t=audioCtx.currentTime;
  const thump=(tt,v)=>{
    const o=audioCtx.createOscillator(),g=audioCtx.createGain();
    o.type='sine';
    o.frequency.setValueAtTime(80,tt);
    o.frequency.exponentialRampToValueAtTime(40,tt+.14);
    g.gain.setValueAtTime(v,tt);
    g.gain.exponentialRampToValueAtTime(0.0001,tt+.16);
    o.connect(g); g.connect(masterGain);
    o.start(tt); o.stop(tt+.18);
  };
  thump(t,.5); thump(t+.22,.32);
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

function burstSnowHit(x,z){
  spawnSnowPuff(x,z);
  spawnProjTrail(x,FLOOR_Y+.12,z);
}

function spawnMudParticle(x,y,z,color=0x6B3A1A,life=0.5){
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

// ── LIGHTWEIGHT VFX ───────────────────────────────────────────
let xhairPulseT=0, flFlickerPhase=0;
const snowPuffs=[], floorDrips=[];
const snowPuffPool=[], floorDripPool=[];
const MAX_SNOW_PUFFS=4, MAX_FLOOR_DRIPS=8;
const snowPuffGeo=new THREE.SphereGeometry(.1,4,4);
const snowPuffMat=new THREE.MeshBasicMaterial({color:0xe8f4ff,transparent:true,opacity:.5,depthWrite:false,fog:false});
const floorDripGeo=new THREE.CircleGeometry(1,6);
const floorDripMat=new THREE.MeshBasicMaterial({color:0x4a2a10,transparent:true,opacity:.45,depthWrite:false,side:THREE.DoubleSide});
function pulseXhair(){
  xhairPulseT=.14;
  xhairEl.classList.add('hit-pulse');
}

// ── FLOATING DAMAGE NUMBERS + HIT-STOP + KILLSTREAK ───────────
const dmgNums=[];
const MAX_DMG_NUMS=24;
const _dmgNdc=new THREE.Vector3();
function spawnDmgNumber(x,y,z,amount,crit){
  dmgNums.push({x,y,z,amount:Math.round(amount),life:0.85,maxLife:0.85,crit:!!crit,vy:34+Math.random()*10,dx:(Math.random()-.5)*24});
  if(dmgNums.length>MAX_DMG_NUMS) dmgNums.shift();
}
function updateDmgNumbers(dt){
  for(let i=dmgNums.length-1;i>=0;i--){
    const d=dmgNums[i];
    d.life-=dt;
    if(d.life<=0) dmgNums.splice(i,1);
  }
}
function drawDmgNumbers(){
  if(!dmgNums.length) return;
  const ctx=fxCtx, W=fxCanvas.width, H=fxCanvas.height;
  ctx.save();
  ctx.textAlign='center'; ctx.textBaseline='middle';
  for(const d of dmgNums){
    _dmgNdc.set(d.x,d.y,d.z).project(camera);
    if(_dmgNdc.z>1) continue;
    const t=d.life/d.maxLife;
    const rise=(1-t)*d.vy;
    const sx=((_dmgNdc.x+1)/2)*W+d.dx*(1-t);
    const sy=((1-_dmgNdc.y)/2)*H-rise;
    ctx.globalAlpha=Math.min(1,t*1.6);
    const size=d.crit?30:22;
    ctx.font=`bold ${size}px Oswald, sans-serif`;
    ctx.lineWidth=4; ctx.strokeStyle='#000';
    ctx.fillStyle=d.crit?'#ffcc22':'#fff2d8';
    const txt=d.crit?`${d.amount}!`:`${d.amount}`;
    ctx.strokeText(txt,sx,sy);
    ctx.fillText(txt,sx,sy);
  }
  ctx.restore();
}

// Hit-stop (кратковременное замедление времени для «сочности»)
let hitStopT=0;
export function triggerHitStop(dur){ hitStopT=Math.max(hitStopT,dur); }

// Killstreak-объявления
const KILLSTREAK_MSG={4:'💩 ДВОЙНОЕ!',6:'💩 ТРОЙНОЕ!',9:'☠ БОЙНЯ!',13:'☠ БЕСПРЕДЕЛ!',18:'🔥 ЛЕГЕНДА!'};
let ksEl=null;
function announceKillstreak(count){
  const msg=KILLSTREAK_MSG[count];
  if(!msg) return;
  if(!ksEl) ksEl=document.getElementById('killstreak');
  if(!ksEl) return;
  ksEl.textContent=msg;
  ksEl.classList.remove('ks-pop');
  void ksEl.offsetWidth;
  ksEl.classList.add('ks-pop');
}

function pulseBossBar(){
  const el=document.getElementById('boss-bg');
  el.classList.remove('boss-hit');
  void el.offsetWidth;
  el.classList.add('boss-hit');
}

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
let _lastVigLow=null, _lastWarmOp='', _lastIceOp='';
function updateScreenFx(dt,pmx,pmz){
  const hr=player.hp/player.maxHp;
  const low=hr<.35;
  if(low!==_lastVigLow){ _vigEl.classList.toggle('low-hp',low); _lastVigLow=low; }
  _vigEl.style.opacity=low?String(.7+.3*(1-hr/.35)):'1';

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

  if(xhairPulseT>0){
    xhairPulseT-=dt;
    if(xhairPulseT<=0) xhairEl.classList.remove('hit-pulse');
  }

  flFlickerPhase+=dt;
  const flick=.93+.07*Math.sin(flFlickerPhase*11)+.03*Math.sin(flFlickerPhase*23.7);
  flashlight.intensity=FL_BASE_INTENSITY*flick;
}

function clearLightVfx(){
  xhairPulseT=0;
  xhairEl.classList.remove('hit-pulse');
  _vigEl.classList.remove('low-hp');
  _warmEdgeEl.style.opacity='0';
  _iceTintEl.style.opacity='0';
  _lastVigLow=null; _lastWarmOp=''; _lastIceOp='';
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
let pickups=[];
const wallSplats=[];
const wallSplatPool=[];
const MAX_WALL_SPLATS=60;
const wallSplatGeo=new THREE.PlaneGeometry(1,1);
const MUD_HEX=['#3a1a08','#4a2208','#5C3A1A','#6B3A1A','#8B5E3C'];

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
    scene.remove(secretWeaponPickup.sprite);
    if(secretWeaponPickup.ring) scene.remove(secretWeaponPickup.ring);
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
    if(p.sprite) scene.remove(p.sprite);
    if(p.ring) scene.remove(p.ring);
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
      updateHPUI(); sfxHit();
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
    mmStaticDirty=true;
    sfxDoorOpen(.8);
    const mx=near%MW, mz=(near/MW)|0;
    const mesh=doorMeshes[near];
    if(mesh&&!mesh.userData.particles){mesh.userData.particles=true;spawnDoorParticles(mx,mz);}
  }
}

function updateDoors(dt){
  if(doorSfxCD>0) doorSfxCD-=dt;
  for(let i=0;i<doorList.length;i++){
    const dr=doorList[i];
    const idx=dr.idx, mesh=dr.mesh;
    const d=Math.hypot(dr.wx-player.x,dr.wz-player.z);
    if(d<2.4*CS&&doorOpen[idx]<1){
      const t=doorOpen[idx];
      if(t<.02){
        sfxDoorOpen(.65);
        if(mesh&&!mesh.userData.particles){mesh.userData.particles=true;spawnDoorParticles(dr.mx,dr.mz);}
      }
      const prev=t;
      doorOpen[idx]=Math.min(1,t+(1-t)*dt*4.5);
      if(prev<=.5&&doorOpen[idx]>.5) mmStaticDirty=true;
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

function addWallSplats(hit){
  if(!hit) return;
  const n=4+(Math.random()*5|0);
  const wx=hit.mx*CS, wz=hit.mz*CS;
  for(let i=0;i<n;i++){
    const r=(.035+Math.random()*.1)*CS;
    const y=.15+(.12+Math.random()*.78)*1.8;
    const wallX=Math.min(.96,Math.max(.04,hit.wallX+(Math.random()-.5)*.18));
    const col=parseInt(MUD_HEX[(i+Math.random()*2|0)%MUD_HEX.length].slice(1),16);
    const s=acquireWallSplat();
    s.mat.color.setHex(col);
    s.mat.opacity=.88;
    s.mesh.scale.set(r*2,r*2,1);
    const eps=.03;
    if(hit.side===0){
      s.mesh.position.set(wx+(mxSide(hit.mx,player.x)?CS+eps:-eps),y,wz+wallX*CS);
      s.mesh.rotation.y=mxSide(hit.mx,player.x)?-Math.PI/2:Math.PI/2;
    } else {
      s.mesh.position.set(wx+wallX*CS,y,wz+(mzSide(hit.mz,player.z)?CS+eps:-eps));
      s.mesh.rotation.y=mzSide(hit.mz,player.z)?0:Math.PI;
    }
    const life=5+Math.random()*5;
    wallSplats.push({mesh:s.mesh,mat:s.mat,life,maxLife:10});
  }
  while(wallSplats.length>MAX_WALL_SPLATS){
    releaseWallSplat(wallSplats.shift());
  }
}
function acquireWallSplat(){
  let s=wallSplatPool.pop();
  if(!s){
    const mat=new THREE.MeshBasicMaterial({transparent:true,opacity:.88,side:THREE.DoubleSide,depthWrite:false});
    const mesh=new THREE.Mesh(wallSplatGeo,mat);
    scene.add(mesh);
    s={mesh,mat};
  }
  s.mesh.visible=true;
  return s;
}
function releaseWallSplat(s){
  if(!s) return;
  s.mesh.visible=false;
  wallSplatPool.push({mesh:s.mesh,mat:s.mat||s.mesh.material});
}
function mxSide(mx,px){return mx*CS+CS/2<px;}
function mzSide(mz,pz){return mz*CS+CS/2<pz;}

function updateWallSplats(dt){
  for(let i=wallSplats.length-1;i>=0;i--){
    const s=wallSplats[i];
    s.life-=dt;
    const mat=s.mat||s.mesh.material;
    mat.opacity=Math.max(0,s.life/s.maxLife*.88);
    if(s.life<=0){releaseWallSplat(s);wallSplats.splice(i,1);}
  }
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
  state.score+=50;
  scoreEl.textContent=String(Math.round(state.score));
  if(mx===SECRET_WEAPON_MX&&mz===SECRET_WEAPON_MZ){
    showMsg('🕵 СЕКРЕТ! +50 — ВТОРОЙ ГРЯЗЕМЁТ ВНУТРИ!');
    revealSecretWeapon();
  } else showMsg('🕵 СЕКРЕТНАЯ СТЕНА! +50');
  mmStaticDirty=true;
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
  mmStaticDirty=true;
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
  mmStaticDirty=true;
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
  sfxEnemyAttack(1.15);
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
let _xhairOn=false, _xhairCD=0;
function updateXhairHighlight(dt){
  _xhairCD-=dt;
  if(_xhairCD>0) return;
  _xhairCD=.08; // ~12.5 Гц — достаточно для прицела, без raycast каждый кадр
  const on=enemyInCrosshair();
  if(on!==_xhairOn){ _xhairOn=on; xhairEl.classList.toggle('on-target',on); }
}

function doShoot(){
  if(state.phase!=='play'||ammoState.ammo<=0||ammoState.reloading||shootCooldown>0) return;
  ammoState.ammo--; shootCooldown=dualMud?.09:.12; weaponKick=1; muzzleFlash=.18;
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
        const wasMud=princess.mudded>0;
        princess.mudded=2; princess.scared=1; princess.hitFlash=.14;
        addEnemyMudSplats(princess);
        syncPrincessMud(princess);
        if(!wasMud&&princess.mudded>0) princessSay('mudHit');
        flashHit('#ff69b444');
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
      e.hp-=dmg; e.mudded=3; e.stunned=.2; e.hitFlash=.14;
      spawnDmgNumber(e.x,ENEMY_BASE_Y+.4,e.z,dmg,dmgMul>1.4);
      addEnemyMudSplats(e);
      syncEnemyMud(e);
      if(activePerks.has('mud_aoe')){
        const aoeKilled=[];
        for(let ai=0;ai<enemies.length;ai++){
          const o=enemies[ai];
          if(o.dead||o===e) continue;
          if(Math.hypot(o.x-e.x,o.z-e.z)<2.5){
            o.hp-=dmg*.45; o.mudded=2; o.stunned=.15; o.hitFlash=.1;
            syncEnemyMud(o);
            if(o.hp<=0) aoeKilled.push(o);
          }
        }
        for(const o of aoeKilled) killEnemy(o);
      }
      for(let i=0;i<8;i++) spawnMudParticle(e.x,.4+Math.random()*.3,e.z,i%2?0x6B3A1A:0x8B5E3C,.45);
      flashHit('#8B5E3C55');
      pulseXhair();
      if(e.type==='boss'&&e.hp<wasHp) pulseBossBar();
      if(e.hp<=0) killEnemy(e);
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
const MUD_BOMB_COST=3;
let mudBombCD=0;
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
    e.hp-=dmg; e.mudded=3; e.stunned=.35; e.hitFlash=.18;
    spawnDmgNumber(e.x,ENEMY_BASE_Y+.5,e.z,dmg,true);
    addEnemyMudSplats(e); syncEnemyMud(e);
    for(let j=0;j<6;j++) spawnMudParticle(e.x,.4+Math.random()*.4,e.z,0x6B3A1A,.5);
    anyHit=true;
    runStats.hits++;
    if(e.hp<=0) aoeKilled.push(e);
  }
  for(const e of aoeKilled) killEnemy(e);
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

function addShake(amt){camShake=Math.min(1,camShake+amt);}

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

function spawnIceSteam(){
  if(iceSteam.length>=MAX_ICE_STEAM) return;
  const px=player.x+(Math.random()-.5)*5;
  const pz=player.z+(Math.random()-.5)*5;
  const baseScale=.85+Math.random()*.5;
  const mesh=acquireIceSteam();
  mesh.scale.setScalar(baseScale);
  mesh.position.set(px,2.8+Math.random()*.6,pz);
  const maxLife=1.4+Math.random()*.5;
  mesh.userData={
    vy:-(.7+Math.random()*.5),
    vx:(Math.random()-.5)*.35,
    vz:(Math.random()-.5)*.35,
    life:maxLife,
    maxLife,
    baseScale,
  };
  iceSteam.push(mesh);
}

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
  const busy=firing||mudStream.length||muzzleSteam.length||camShake>.01||dmgNums.length;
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

// Настройки (сохраняются)
let mouseSens=1.0, sfxVolume=1.0, musicVolume=1.0;
try{
  const s=JSON.parse(localStorage.getItem('dcx3d_settings')||'{}');
  if(typeof s.sens==='number') mouseSens=Math.max(.3,Math.min(2.5,s.sens));
  if(typeof s.sfx==='number') sfxVolume=Math.max(0,Math.min(1,s.sfx));
  if(typeof s.music==='number') musicVolume=Math.max(0,Math.min(1,s.music));
}catch(e){}
function saveSettings(){
  try{ localStorage.setItem('dcx3d_settings',JSON.stringify({sens:mouseSens,sfx:sfxVolume,music:musicVolume})); }catch(e){}
}

const bombBtn=document.getElementById('bomb-btn');
function syncBombBtn(){
  if(!bombBtn) return;
  const ok=state.phase==='play'&&!ammoState.reloading&&mudBombCD<=0&&ammoState.ammo>=MUD_BOMB_COST;
  bombBtn.style.opacity=ok?'1':'.4';
}
bombBtn.addEventListener('touchstart',e=>{e.preventDefault();doMudBomb();},{passive:false});
document.getElementById('reload-btn').addEventListener('touchstart',e=>{e.preventDefault();doReload();},{passive:false});
document.getElementById('door-btn').addEventListener('touchstart',e=>{
  e.preventDefault();
  if(state.phase==='play') tryOpenDoor();
},{passive:false});
document.getElementById('mute-btn').addEventListener('click',e=>{e.stopPropagation();toggleUserMute();});
document.getElementById('mute-btn').addEventListener('touchstart',e=>{e.preventDefault();e.stopPropagation();toggleUserMute();},{passive:false});

// ── PRINCESS ──────────────────────────────────────────────────
const PRINCESS_LINES={
  enemyKilled:['Ура!','Так им!','Молодец!','💪'],
  playerHurt:['Держись!','Осторожно!','Ай!'],
  mudHit:['ТЫ ЧТО?!','ГРЯЗНУЛЯ!','😱 НЕТ!'],
  playerNear:['Не подходи!','Отойди!','Эй!'],
};
const princessSpeechEl=document.getElementById('princess-speech');
let princessSpeechT=0,princessNearT=0;
function princessSay(key){
  if(!princess||!princessSpeechEl) return;
  const lines=PRINCESS_LINES[key];
  if(!lines) return;
  princessSpeechEl.textContent=lines[Math.floor(Math.random()*lines.length)];
  princessSpeechEl.style.display='block';
  princessSpeechEl.style.opacity='1';
  princessSpeechT=2.2;
}

function spawnPrincess(){
  _moveFwd.set(0,0,-1).applyEuler(camera.rotation);
  _moveFwd.y=0;
  if(_moveFwd.lengthSq()>1e-6) _moveFwd.normalize();
  else _moveFwd.set(0,0,-1);
  let px=player.x+_moveFwd.x*9;
  let pz=player.z+_moveFwd.z*9;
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
  princess={x:px,z:pz,sprite,light:pLight,ring,mudded:0,scared:0,fleeAngle:0,wanderAngle:Math.random()*Math.PI*2,wanderTimer:2,bobPhase:0};
  princessNearT=0;
  document.getElementById('wave-txt').textContent='👸 ПРИНЦЕССА';
  showMsg('👸 ПРИНЦЕССА! ДОГОНИ И ОБЛЕЙ ГРЯЗЬЮ! 💩');
}

function updatePrincessHUD(){
  const el=document.getElementById('princess-hint');
  if(!el||!princess||state.phase!=='play'){if(el)el.style.display='none';return;}
  const dist=Math.hypot(princess.x-player.x,princess.z-player.z);
  if(princess.mudded>0){
    el.textContent=dist<2.5?'👸 СПАСИ!':'👸 ОБЛИТА! Подойди ближе ('+dist.toFixed(0)+'м)';
  }else{
    el.textContent='👸 Принцесса '+dist.toFixed(0)+'м — облей грязью!';
  }
  el.style.display='block';
}

function updatePrincessMarker(){
  const el=document.getElementById('princess-marker');
  if(!el||!princess||state.phase!=='play'){if(el)el.style.display='none';return;}
  _princessNdc.set(princess.x,0.85,princess.z);
  _princessNdc.project(camera);
  const onScreen=_princessNdc.z<1&&Math.abs(_princessNdc.x)<0.92&&Math.abs(_princessNdc.y)<0.88;
  if(onScreen&&losClear(player.x,player.z,princess.x,princess.z)){el.style.display='none';return;}
  const dx=princess.x-player.x, dz=princess.z-player.z;
  _moveFwd.set(0,0,-1).applyEuler(camera.rotation);
  _moveFwd.y=0; _moveFwd.normalize();
  _toPrincess.set(dx,0,dz).normalize();
  const rel=Math.atan2(_moveFwd.x*_toPrincess.z-_moveFwd.z*_toPrincess.x, _moveFwd.dot(_toPrincess));
  const W=window.innerWidth, H=window.innerHeight, m=48;
  el.style.display='block';
  el.style.left=(W/2+Math.sin(rel)*Math.min(W*.4-m,H*.35-m))+'px';
  el.style.top=(H/2-Math.cos(rel)*Math.min(W*.4-m,H*.35-m))+'px';
  el.style.color=princess.mudded>0?'#8B5E3C':'#ff69b4';
}

function finishRun(won){
  const t=runElapsed();
  const acc=runStats.shots>0?Math.round(runStats.hits/runStats.shots*100):0;
  const rec={score:state.score,wave:state.wave,time:t,kills:runStats.kills,acc,maxCombo:runStats.maxCombo,won,diff:difficulty.key};
  const isRecord=saveHighscore(difficulty.key,rec);
  const st=document.getElementById('ol-stats');
  st.style.display='block';
  st.innerHTML=
    `☠ Убийств: <b>${runStats.kills}</b> &nbsp;·&nbsp; 🎯 Точность: <b>${acc}%</b><br>`+
    `💩 Макс. комбо: <b>×${runStats.maxCombo}</b> &nbsp;·&nbsp; ⏱ Время: <b>${fmtTime(t)}</b><br>`+
    `🩸 Урона получено: <b>${Math.round(runStats.damageTaken)}</b>`+
    (isRecord?`<br><span style="color:#2ec95a">🏆 НОВЫЙ РЕКОРД!</span>`:'');
  updateBestLabel();
  // Отправка в онлайн-таблицу рекордов (не блокирует UI)
  submitToLeaderboard({score:state.score,wave:Math.min(99,state.wave),kills:runStats.kills,acc,maxCombo:runStats.maxCombo,time:t,won},st,st.innerHTML);
}

async function submitToLeaderboard(r,statEl,baseHtml){
  if(!LB.enabled||r.score<=0) return;
  const submitId=++lbSubmitToken;
  const name=lbGetName()||'АНОН';
  const payload={
    diff:difficulty.key,name,
    score:Math.round(r.score),wave:Math.round(r.wave),kills:Math.round(r.kills),
    acc:Math.round(r.acc),combo:Math.round(r.maxCombo),time:Math.round(r.time),
    won:r.won?1:0,
  };
  const resp=await lbSubmit(payload);
  if(submitId!==lbSubmitToken) return; // устаревший ответ (новый финиш/рестарт)
  if(resp&&resp.ok){
    const rankTxt=resp.local
      ?(resp.rank>0?`💾 Локально: <b style="color:#ffdd66">#${resp.rank}</b>`:'💾 Сохранено на этом компьютере')
      :(resp.rank>0?`🌍 Место в мире: <b style="color:#ffdd66">#${resp.rank}</b>`:'🌍 Результат отправлен');
    statEl.innerHTML=baseHtml+`<br><span style="color:#7fd0ff">${rankTxt}</span>`;
  } else {
    const err=resp&&resp.err;
    const msg=err==='rate'?'⏳ Слишком часто — подожди пару секунд'
      :err==='sig'?'⚠ Ошибка подписи (секрет на сервере?)'
      :(resp&&resp.status===403)?'⚠ Сервер отклонил запрос (403)'
      :'⚠ Не удалось отправить онлайн';
    statEl.innerHTML=baseHtml+`<br><span style="color:#ffaa66">${msg}</span>`;
  }
}

function winGame(){
  bumpGameRun();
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

// ── HUD HELPERS ───────────────────────────────────────────────
function updateHPUI(){
  document.getElementById('hp-fill').style.width=(player.hp/player.maxHp*100)+'%';
  document.getElementById('armor-fill').style.width=(player.armor/player.maxArmor*100)+'%';
  document.getElementById('hp-num').textContent=Math.max(0,Math.ceil(player.hp));
  document.getElementById('armor-num').textContent=Math.max(0,Math.ceil(player.armor));
  drawPortrait();
}
function updateAmmoUI(){ammoNumEl.textContent=ammoState.ammo;syncBombBtn();}
let msgT=null;
export function showMsg(txt){const b=document.getElementById('msg');b.textContent=txt;b.style.opacity='1';if(msgT)clearTimeout(msgT);msgT=setTimeout(()=>b.style.opacity='0',2300);}
function flashHit(color){const el=document.getElementById('hit');el.style.background=color;setTimeout(()=>el.style.background='transparent',90);}

// Portrait
const pCanvas=document.getElementById('portrait'), pCtx=pCanvas.getContext('2d');
function drawPortrait(){
  pCtx.fillStyle='#0a1420'; pCtx.fillRect(0,0,56,56);
  const hr=player.hp/player.maxHp;
  pCtx.fillStyle=hr>.5?'#d4956a':hr>.25?'#c07040':'#a04030';
  pCtx.beginPath(); pCtx.ellipse(28,24,15,18,0,0,Math.PI*2); pCtx.fill();
  pCtx.fillStyle='#c8a030'; pCtx.fillRect(13,11,30,9);
  pCtx.fillStyle='#111'; pCtx.fillRect(15,21,11,6); pCtx.fillRect(30,21,11,6);
  pCtx.strokeStyle='#444'; pCtx.lineWidth=1.5;
  if(hr>.5){pCtx.beginPath();pCtx.arc(28,34,5,.2,Math.PI-.2);pCtx.stroke();}
  else if(hr>.25){pCtx.beginPath();pCtx.moveTo(22,33);pCtx.lineTo(34,33);pCtx.stroke();}
  else{pCtx.beginPath();pCtx.arc(28,36,5,Math.PI+.2,-.2);pCtx.stroke();pCtx.fillStyle='#cc0000';pCtx.fillRect(26,15,3,9);}
  pCtx.fillStyle='#334'; pCtx.fillRect(5,42,46,18);
  pCtx.fillStyle='#880000'; pCtx.beginPath(); pCtx.ellipse(28,13,17,7,0,0,Math.PI*2); pCtx.fill();
}

// Minimap
const mmCanvas=document.getElementById('mm'), mmCtx=mmCanvas.getContext('2d');
const MM_CS=2;
const mmStaticCanvas=document.createElement('canvas');
mmStaticCanvas.width=64; mmStaticCanvas.height=64;
const mmStaticCtx=mmStaticCanvas.getContext('2d');
let mmStaticDirty=true;
function buildMinimapStatic(){
  mmStaticCtx.fillStyle='#050d14';
  mmStaticCtx.fillRect(0,0,MW*MM_CS,MH*MM_CS);
  for(let mz=0;mz<MH;mz++) for(let mx=0;mx<MW;mx++){
    const c=mapAt(mx,mz);
    const idx=tileIdx(mx,mz);
    if(c===5&&secretsRev[idx]) continue;
    if(c===3&&elfHouseRev[idx]) continue;
    if(c===6&&doorOpen[idx]>.5){mmStaticCtx.fillStyle='#0d1a28';mmStaticCtx.fillRect(mx*MM_CS,mz*MM_CS,MM_CS-1,MM_CS-1);continue;}
    mmStaticCtx.fillStyle=c===1?'#3a5a8a':c===2?'#1a5520':c===3?'#5a3a10':c===4?'#1a4a6a':c===5?'#3a1a5a':c===6?'#5a3820':'#0d1a28';
    mmStaticCtx.fillRect(mx*MM_CS,mz*MM_CS,MM_CS-1,MM_CS-1);
  }
  mmStaticDirty=false;
}
function drawMinimap(){
  if(mmStaticDirty) buildMinimapStatic();
  mmCtx.drawImage(mmStaticCanvas,0,0);
  mmCtx.font='7px sans-serif'; mmCtx.textAlign='center'; mmCtx.textBaseline='middle';
  for(const p of pickups){
    if(p.taken) continue;
    const px=p.x/CS*MM_CS+MM_CS/2, pz=p.z/CS*MM_CS+MM_CS/2;
    mmCtx.fillStyle='#0008';
    mmCtx.beginPath(); mmCtx.arc(px,pz,3.5,0,Math.PI*2); mmCtx.fill();
    mmCtx.fillStyle=p.type==='health'?'#ff6666':p.type==='armor'?'#66aaff':'#ddaa44';
    mmCtx.fillText(p.type==='health'?'♥':p.type==='armor'?'◆':'●',px,pz+1);
  }
  mmCtx.font='6px sans-serif';
  mmCtx.fillStyle='#c8a040';
  for(let i=0;i<doorList.length;i++){
    const dr=doorList[i];
    if(doorOpen[dr.idx]>.5) continue;
    mmCtx.fillText('▐',dr.mx*MM_CS+MM_CS/2,dr.mz*MM_CS+MM_CS/2+1);
  }
  mmCtx.fillStyle='#ff4444';
  for(const e of enemies){
    if(e.dead) continue;
    const mx=e.x/CS,mz=e.z/CS;mmCtx.beginPath();mmCtx.arc(mx*MM_CS,mz*MM_CS,1.5,0,Math.PI*2);mmCtx.fill();
  }
  if(princess){mmCtx.fillStyle='#ff69b4';const mx=princess.x/CS,mz=princess.z/CS;mmCtx.beginPath();mmCtx.arc(mx*MM_CS,mz*MM_CS,3,0,Math.PI*2);mmCtx.fill();}
  if(!elfHouseBroken){
    mmCtx.fillStyle='#ffaa44';
    mmCtx.font='9px sans-serif';
    mmCtx.textAlign='center';
    mmCtx.fillText('★',ELF_HOUSE_MX*MM_CS+MM_CS/2,ELF_HOUSE_MZ*MM_CS+MM_CS/2+1);
  }
  const pmx=player.x/CS, pmz=player.z/CS;
  mmCtx.fillStyle='#44ff44'; mmCtx.beginPath(); mmCtx.arc(pmx*MM_CS,pmz*MM_CS,2.5,0,Math.PI*2); mmCtx.fill();
  mmCtx.strokeStyle='#44ff44'; mmCtx.lineWidth=1;
  mmCtx.beginPath(); mmCtx.moveTo(pmx*MM_CS,pmz*MM_CS);
  _moveFwd.set(0,0,-1).applyEuler(camera.rotation);
  _moveFwd.y=0;
  if(_moveFwd.lengthSq()>1e-6) _moveFwd.normalize();
  else _moveFwd.set(0,0,-1);
  mmCtx.lineTo((pmx+_moveFwd.x*2.5)*MM_CS,(pmz+_moveFwd.z*2.5)*MM_CS);
  mmCtx.stroke();
}

// ── ZONE + WAVE FLAVOR ────────────────────────────────────────
function zoneSpeedMul(pmz){return(pmz>=ICE_ZONE_MZ0&&pmz<ICE_ZONE_MZ1)?0.9:1;}
function zoneKillBonus(pmz){return(pmz>=14&&pmz<21)?1:0;}
function zoneHint(pmz){
  if(pmz>=ICE_ZONE_MZ0&&pmz<ICE_ZONE_MZ1) return ' — скользко (−10% скорости)';
  if(pmz>=14&&pmz<21) return ' — +1 очко за убийство';
  return '';
}
function showPerkChoice(onDone){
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

function applyPerk(id){
  activePerks.add(id);
  document.getElementById('perk-overlay').style.display='none';
  if(id==='reload_speed') ammoState.RELOAD_TIME=BASE_RELOAD_TIME*0.6;
  if(id==='ammo_up'){ammoState.MAX_AMMO+=4;ammoState.ammo=ammoState.MAX_AMMO;updateAmmoUI();}
  if(id==='speed_boost') player.speed=BASE_PLAYER_SPEED*1.2;
  endRunPauseClock();
  state.phase='play';
  syncBombBtn();
  setAudioMuted(false);
  last=performance.now();
  renderer.setAnimationLoop(loop);
  if(!isMobileDevice && !input.mouseLocked){
    const c=document.getElementById('c');
    if(c&&c.requestPointerLock) c.requestPointerLock();
  }
  const cb=state.perkAfterCallback;
  state.perkAfterCallback=null;
  if(cb) cb();
}

// ── UPDATE ────────────────────────────────────────────────────
let last=0;
function update(dt){
  if(state.phase!=='play') return;
  _simStamp++;

  // Zone
  const pmx=Math.floor(player.x/CS), pmz=Math.floor(player.z/CS);
  let zoneName='';
  if(pmz<7) zoneName='❄ ЗАМЁРЗШИЙ ДВОРЕЦ';
  else if(pmz<14) zoneName='🧊 ЛЕДЯНЫЕ КАЗАРМЫ';
  else if(pmz<21) zoneName='🎄 РОЖДЕСТВЕНСКИЙ РЫНОК';
  else if(pmz<28) zoneName='⛓ ТЮРЬМА СЕВЕРНОГО ПОЛЮСА';
  else zoneName='☠ КАМЕРА МЕГА-САНТЫ';
  if(zoneName!==state.lastZone){state.lastZone=zoneName;showMsg(zoneName+zoneHint(pmz));}

  if(state.comboTimer>0){
    state.comboTimer-=dt;
    if(state.comboTimer<=0) resetCombo();
  }

  updateMusicState(dt);
  updateDmgNumbers(dt);
  updateTutorial(dt);
  // Сердцебиение при критическом HP
  if(player.hp>0&&player.hp<=25){
    heartT-=dt;
    if(heartT<=0){ musicHeartbeat(); heartT=player.hp<=12?.62:.9; }
  } else heartT=0;
  if(activePerks.has('hp_regen')){
    state.hpRegenTimer-=dt;
    if(state.hpRegenTimer<=0){
      state.hpRegenTimer=10;
      const cap=difficulty.regenFloor;
      if(player.hp<cap){player.hp=Math.min(cap,player.hp+5);updateHPUI();}
    }
  }

  // Weapon + FX
  mudJetPhase+=dt*6;
  if(shootCooldown>0) shootCooldown-=dt;
  if(weaponKick>0) weaponKick=Math.max(0,weaponKick-dt*8);
  if(muzzleFlash>0) muzzleFlash=Math.max(0,muzzleFlash-dt*2.2);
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
  if(input.isShooting) doShoot();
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
  updateSnowPuffs(dt);
  updateFloorDrips(dt);
  updateScreenFx(dt,pmx,pmz);

  const wpnAnimating=input.isShooting||weaponKick>.04||ammoState.reloading||muzzleFlash>0;
  if(wpnAnimating||ammoState.ammo!==_lastWpnAmmo||dualMud!==_lastWpnDual){
    drawWeaponCanvas(weaponKick);
    weaponTex.needsUpdate=true;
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
  if(dualMud!==_lastAmmoLblDual){ _ammoLblEl.textContent=dualMud?'ГРЯЗЬ ×2':'ГРЯЗЬ'; _lastAmmoLblDual=dualMud; }
  const wpnGeom=getWeaponGeom();
  drawFxOverlay(wpnGeom);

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
  camera.rotation.x=player.pitch;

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
    stepTimer-=dt;
    if(stepTimer<=0){
      sfxStep();
      stepTimer=.34;
      spawnSnowPuff(player.x+(Math.random()-.5)*.25,player.z+(Math.random()-.5)*.25);
    }
  }else stepTimer=0;

  const shakeX=(Math.random()-.5)*camShake*.08, shakeY=(Math.random()-.5)*camShake*.04;
  camera.position.set(player.x+shakeX,.5+player.bobY+shakeY,player.z+(Math.random()-.5)*camShake*.08);
  updateSky(dt);

  updateDoors(dt);
  updatePickups();
  updateSecretWeapon();
  updateWallSplats(dt);

  if(enemyLaughCD>0) enemyLaughCD-=dt;
  if(enemyApproachCD>0) enemyApproachCD-=dt;
  if(hurtSfxCD>0) hurtSfxCD-=dt;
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
    if(pdist<5){
      princessNearT-=dt;
      if(princessNearT<=0){
        princessNearT=3+Math.random()*2;
        princessSay('playerNear');
      }
    }
    if(princess.hitFlash>0) princess.hitFlash=Math.max(0,princess.hitFlash-dt);
    syncPrincessMud(princess);
    princess.sprite.position.set(princess.x,.7+Math.sin(princess.bobPhase)*.05,princess.z);
    princess.light.position.set(princess.x,1.5,princess.z);
    if(princess.ring){
      princess.ring.position.set(princess.x,0.03,princess.z);
      princess.ring.material.opacity=princess.mudded>0?0.15:0.35+Math.sin(princess.bobPhase)*0.1;
    }
    if(pdist<2.5&&princess.mudded>0){winGame();return;}
  }

  updatePrincessHUD();
  updatePrincessMarker();
  if(princessSpeechT>0){
    princessSpeechT-=dt;
    if(princessSpeechEl&&princess){
      _princessNdc.set(princess.x,1.4,princess.z).project(camera);
      const sx=((_princessNdc.x+1)/2)*window.innerWidth;
      const sy=((1-_princessNdc.y)/2)*window.innerHeight-60;
      princessSpeechEl.style.left=sx+'px';
      princessSpeechEl.style.top=sy+'px';
      princessSpeechEl.style.transform='translate(-50%,-100%)';
      if(princessSpeechT<0.5) princessSpeechEl.style.opacity=String(princessSpeechT/0.5);
      if(princessSpeechT<=0) princessSpeechEl.style.display='none';
    }
  }
  updateSnow(dt);
  updateXhairHighlight(dt);
  drawDmgNumbers();
  drawMinimap();
}

// ── GAME STATE ────────────────────────────────────────────────
let starting=false;
async function startGame(){
  if(starting) return;
  starting=true;
  try{
    if(!assetsReady) await loadTextures();
  }catch(err){ console.error(err); starting=false; return; }
  try{
  bumpGameRun();
  lbSubmitToken++;
  unlockAudio();
  setAudioMuted(false);
  clearAllInputState();
  [...enemies].forEach(e=>removeCorpse(e));
  enemies.length=0;
  eprojs.forEach(p=>removeEnemyProjectile(p));
  eprojs.length=0;
  mudParticles.forEach(p=>releaseMudMesh(p)); mudParticles=[];
  wallSplats.forEach(s=>releaseWallSplat(s)); wallSplats.length=0;
  doorOpen.fill(0); secretsRev.fill(0); elfHouseRev.fill(0); doorSfxCD=0; enemyLaughCD=0; enemyApproachCD=0;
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
  if(princess){
    scene.remove(princess.sprite);scene.remove(princess.light);
    if(princess.ring) scene.remove(princess.ring);
    princess=null;
  }
  document.getElementById('princess-hint').style.display='none';
  document.getElementById('princess-marker').style.display='none';
  state.score=0;state.wave=1;state.waveSpawning=false;state.waveActive=false;state.bossSpawned=false;state.bossAlive=false;state.bossPending=false;
  state.comboCount=0;state.comboTimer=0;state.comboMul=1;
  activePerks.clear();
  ammoState.MAX_AMMO=BASE_MAX_AMMO; ammoState.RELOAD_TIME=BASE_RELOAD_TIME;
  player.speed=BASE_PLAYER_SPEED;
  state.hpRegenTimer=10;
  state.killWatchdog=0; hurtSfxCD=0;
  princessSpeechT=0; princessNearT=0;
  if(princessSpeechEl) princessSpeechEl.style.display='none';
  document.getElementById('combo-hud').style.display='none';
  document.getElementById('perk-overlay').style.display='none';
  mmStaticDirty=true;
  snowMesh.visible=true;
  ammoState.ammo=ammoState.MAX_AMMO;ammoState.reloading=false;shootCooldown=0;input.isShooting=false;input.mouseFwd=false;input.mouseLook=false;weaponKick=0;
  mudStream=[];muzzleSteam.length=0;iceSteam.forEach(m=>releaseIceSteam(m));iceSteam.length=0;
  clearLightVfx();
  muzzleFlash=0;camShake=0;mudJetPhase=0;tankDripT=0;state.lastZone='';stepTimer=0;flFlickerPhase=0;
  dmgNums.length=0; hitStopT=0; heartT=0; mudBombCD=0;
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

function endGame(){
  bumpGameRun();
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

// ── Difficulty selector + highscore на оверлее ────────────────
function updateBestLabel(){
  const el=document.getElementById('ol-best');
  if(!el) return;
  const all=loadHighscores();
  const rec=all[difficulty.key];
  if(rec&&rec.score>0){
    el.innerHTML=`🏆 Рекорд (${difficulty.label}): <b style="color:#ffdd66">${rec.score}</b> · волна ${rec.wave} · ${fmtTime(rec.time||0)}`;
  } else {
    el.innerHTML=`Рекордов на «${difficulty.label}» пока нет — стань первым!`;
  }
}
function selectDifficulty(key){
  difficulty=DIFFICULTY[key]||DIFFICULTY.normal;
  try{ localStorage.setItem('dcx3d_diff',key); }catch(e){}
  document.querySelectorAll('.diff-btn').forEach(b=>b.classList.toggle('sel',b.dataset.diff===key));
  updateBestLabel();
  if(window.__lbSyncTab) window.__lbSyncTab(difficulty.key);
}
document.querySelectorAll('.diff-btn').forEach(b=>{
  b.addEventListener('click',()=>selectDifficulty(b.dataset.diff));
});
(function initDifficulty(){
  let saved='normal';
  try{ saved=localStorage.getItem('dcx3d_diff')||'normal'; }catch(e){}
  if(!DIFFICULTY[saved]) saved='normal';
  selectDifficulty(saved);
})();

// ── LEADERBOARD UI (меню) ─────────────────────────────────────
(function initLeaderboardUI(){
  const nameInput=document.getElementById('ol-name');
  const toggle=document.getElementById('lb-toggle');
  const panel=document.getElementById('lb-panel');
  const list=document.getElementById('lb-list');
  const status=document.getElementById('lb-status');
  const tabs=[...document.querySelectorAll('.lb-tab')];
  if(!nameInput||!toggle||!panel) return;
  let lbDiff=difficulty.key, loadToken=0;

  nameInput.value=lbGetName();
  nameInput.addEventListener('input',()=>lbSetName(nameInput.value));

  function esc(s){ return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function setTab(d){
    lbDiff=d;
    tabs.forEach(t=>t.classList.toggle('sel',t.dataset.diff===d));
    loadBoard(d);
  }
  async function loadBoard(d){
    const my=++loadToken;
    list.innerHTML='';
    status.textContent='Загрузка…';
    const resp=await lbFetchTop(d,20);
    if(my!==loadToken) return; // пришёл ответ на устаревший запрос
    if(!resp||!resp.ok){
      const err=resp&&resp.err;
      status.textContent=err==='rate'?'⏳ Подожди и обнови'
        :(resp&&resp.status===403)?'⚠ Сервер отклонил (403 / .htaccess?)'
        :'⚠ Онлайн-таблица недоступна (нужен PHP-хостинг)';
      return;
    }
    const rows=resp.rows||[];
    if(resp.local) status.textContent=rows.length?'Офлайн-таблица (этот компьютер)':'Офлайн: пока пусто — стань первым!';
    else if(!rows.length){ status.textContent='Пока пусто — стань первым!'; return; }
    else status.textContent='';
    if(!rows.length) return;
    list.innerHTML=rows.map((r,i)=>{
      const cls=i===0?'lb-top1':i===1?'lb-top2':i===2?'lb-top3':'';
      const crown=r.won?' 👑':'';
      return `<div class="lb-row ${cls}"><span class="lb-rank">${i+1}</span>`+
        `<span class="lb-nm">${esc(r.name)}${crown}</span>`+
        `<span class="lb-sc">${r.score}<span class="lb-meta"> · в${r.wave} · ${fmtTime(r.time||0)}</span></span></div>`;
    }).join('');
  }
  toggle.addEventListener('click',()=>{
    const open=panel.style.display==='flex';
    panel.style.display=open?'none':'flex';
    toggle.textContent=open?'🌍 ТАБЛИЦА РЕКОРДОВ':'🌍 СКРЫТЬ ТАБЛИЦУ';
    if(!open) setTab(difficulty.key);
  });
  tabs.forEach(t=>t.addEventListener('click',()=>setTab(t.dataset.diff)));
  // Если панель открыта — синхронизируем вкладку с выбором сложности
  window.__lbSyncTab=(d)=>{ if(panel.style.display==='flex') setTab(d); };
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

// ── PAUSE MENU + SETTINGS ─────────────────────────────────────
function syncSettingsUI(){
  const sens=document.getElementById('set-sens'),sfx=document.getElementById('set-sfx'),mus=document.getElementById('set-music');
  if(sens){sens.value=mouseSens;document.getElementById('set-sens-val').textContent=mouseSens.toFixed(1);}
  if(sfx){sfx.value=sfxVolume;document.getElementById('set-sfx-val').textContent=Math.round(sfxVolume*100)+'%';}
  if(mus){mus.value=musicVolume;document.getElementById('set-music-val').textContent=Math.round(musicVolume*100)+'%';}
  const bl=document.getElementById('set-bloom');
  if(bl){bl.value=postfx.bloomEnabled?1:0;document.getElementById('set-bloom-val').textContent=postfx.bloomEnabled?'ВКЛ':'ВЫКЛ';}
  const cr=document.getElementById('set-crt');
  if(cr){cr.value=postfx.crtEnabled?1:0;document.getElementById('set-crt-val').textContent=postfx.crtEnabled?'ВКЛ':'ВЫКЛ';}
}
function pauseGame(){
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
function resumeGame(){
  if(state.phase!=='paused') return;
  document.getElementById('pause-overlay').style.display='none';
  endRunPauseClock();
  setAudioMuted(false);
  state.phase='play';
  last=performance.now();
  syncBombBtn();
  // Если пауза прервала intro босса — доспавним сейчас
  if(state.bossPending&&!state.bossAlive) finishBossSpawn();
  renderer.setAnimationLoop(loop);
  if(!isMobileDevice&&!input.mouseLocked){
    const c=document.getElementById('c');
    if(c&&c.requestPointerLock) c.requestPointerLock();
  }
}
function quitToMenu(){
  bumpGameRun();
  endRunPauseClock();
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
(function bindSettings(){
  const sens=document.getElementById('set-sens'),sfx=document.getElementById('set-sfx'),mus=document.getElementById('set-music');
  sens.addEventListener('input',()=>{mouseSens=parseFloat(sens.value);document.getElementById('set-sens-val').textContent=mouseSens.toFixed(1);saveSettings();});
  sfx.addEventListener('input',()=>{sfxVolume=parseFloat(sfx.value);document.getElementById('set-sfx-val').textContent=Math.round(sfxVolume*100)+'%';saveSettings();});
  mus.addEventListener('input',()=>{musicVolume=parseFloat(mus.value);document.getElementById('set-music-val').textContent=Math.round(musicVolume*100)+'%';if(musicGain&&musicMode!=='none'){const now=audioCtx.currentTime;const target=(musicMode==='boss'?.4:musicMode==='combat'?.32:.24)*musicVolume;musicGain.gain.cancelScheduledValues(now);musicGain.gain.setValueAtTime(Math.max(0.0001,musicGain.gain.value),now);musicGain.gain.linearRampToValueAtTime(Math.max(0.0001,target),now+.2);}saveSettings();});
  const bl=document.getElementById('set-bloom');
  if(bl) bl.addEventListener('input',()=>{
    postfx.bloomEnabled=parseFloat(bl.value)>=1 && !!postfx.composer;
    document.getElementById('set-bloom-val').textContent=postfx.bloomEnabled?'ВКЛ':'ВЫКЛ';
    try{ localStorage.setItem('xmas3d_bloom',postfx.bloomEnabled?'1':'0'); }catch(e){}
  });
  const cr=document.getElementById('set-crt');
  if(cr) cr.addEventListener('input',()=>{
    postfx.crtEnabled=parseFloat(cr.value)>=1 && !!postfx.crtPass;
    document.getElementById('set-crt-val').textContent=postfx.crtEnabled?'ВКЛ':'ВЫКЛ';
    try{ localStorage.setItem('xmas3d_crt',postfx.crtEnabled?'1':'0'); }catch(e){}
  });
})();

function loop(ts){
  let dt=Math.min((ts-last)/1000,.05); last=ts;
  if(hitStopT>0){
    hitStopT-=dt;
    dt*=.25; // замедление времени для «сочности» киллов
  }
  update(dt);
  if(anyPostFx()){
    if(postfx.bloomPass) postfx.bloomPass.enabled=postfx.bloomEnabled;
    if(postfx.crtPass){ postfx.crtPass.enabled=postfx.crtEnabled; if(postfx.crtEnabled) postfx.crtPass.uniforms.uTime.value=ts*0.001; }
    postfx.composer.render();
  }else{
    renderer.render(scene,camera);
  }
}
initComposer();
initInput({
  getMouseSens:()=>mouseSens,
  getFsGuard:()=>_fsGuard,
  doShoot, doReload, doMudBomb, tryOpenDoor,
  pauseGame, resumeGame, toggleUserMute,
});
