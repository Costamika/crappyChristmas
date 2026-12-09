// ── INPUT (клавиатура, мышь, pointer-lock, тач-зоны, экранные кнопки) ──
import { gameState as state } from '../core/state.js';
import { player } from '../player/player.js';
import { isTouchUI } from '../engine/viewport.js';

// Разделяемое состояние ввода (мутируется и отсюда, и из main.js)
export const input={
  keys:{},
  mouseLocked:false, mouseFwd:false, mouseLook:false, mouseLastX:0,
  isShooting:false,
  jId:null, jDx:0, jDy:0,
  lId:null, lLastX:0, lLastY:0, lookHoldX:null,
};

const GKEYS=new Set(['w','a','s','d','e','r','f','p',' ','arrowup','arrowdown','arrowleft','arrowright']);
const GKEY_CODES=new Set(['KeyW','KeyA','KeyS','KeyD','KeyE','KeyR','KeyF','KeyP','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);

function bindKey(e,down){
  input.keys[e.key.toLowerCase()]=down;
  if(e.code) input.keys[e.code]=down;
}
export function keyHeld(...names){return names.some(n=>input.keys[n]);}
function isTypingTarget(e){
  const t=e.target;
  if(!t) return false;
  const tag=t.tagName;
  return tag==='INPUT'||tag==='TEXTAREA'||t.isContentEditable;
}

// DOM-элементы тач-зон создаются в index.html; захватываем при init
let jZone=null,jBase=null,jKnob=null,lookZone=null;

function joyRadius(){return Math.max(28,(jBase.offsetWidth||120)*.36);}
export function resetJoyBase(){
  if(!jBase||!jZone) return;
  jZone.classList.remove('held');
  jBase.style.left='';
  jBase.style.top='';
  jBase.style.bottom='';
}
function placeJoyBase(t){
  const zr=jZone.getBoundingClientRect();
  const half=(jBase.offsetWidth||120)/2;
  let x=t.clientX-zr.left-half;
  let y=t.clientY-zr.top-half;
  x=Math.max(4,Math.min(zr.width-half*2-4,x));
  y=Math.max(4,Math.min(zr.height-half*2-4,y));
  jBase.style.left=x+'px';
  jBase.style.top=y+'px';
  jBase.style.bottom='auto';
  jZone.classList.add('held');
}
function updJoy(t){
  const r=jBase.getBoundingClientRect();
  const JM=joyRadius();
  let dx=t.clientX-(r.left+r.width/2),dy=t.clientY-(r.top+r.height/2);
  const l=Math.sqrt(dx*dx+dy*dy);
  if(l>JM){dx=dx/l*JM;dy=dy/l*JM;}
  input.jDx=dx/JM;input.jDy=dy/JM;
  jKnob.style.transform=`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
}
function clampPitch(p){return Math.max(-.45,Math.min(.85,p));}

export function clearAllInputState(){
  for(const kk in input.keys) delete input.keys[kk];
  input.isShooting=false; input.mouseFwd=false; input.mouseLook=false;
  input.jId=null; input.jDx=0; input.jDy=0; input.lId=null; input.lookHoldX=null;
  if(jKnob) jKnob.style.transform='translate(-50%,-50%)';
  resetJoyBase();
}
export function releasePointerLock(){
  if(document.pointerLockElement) document.exitPointerLock();
  input.isShooting=false; input.mouseFwd=false; input.mouseLook=false;
}

// deps: { getMouseSens, getFsGuard, doShoot, doReload, doMudBomb, tryOpenDoor, pauseGame, resumeGame, toggleUserMute }
export function initInput(deps){
  document.addEventListener('keydown',e=>{
    if(isTypingTarget(e)) return; // не мешаем вводу в текстовые поля (имя и т.п.)
    bindKey(e,true);
    const k=e.key.toLowerCase();
    if(GKEYS.has(k)||GKEY_CODES.has(e.code)) e.preventDefault();
    if(k==='p'||e.code==='KeyP'){
      if(!e.repeat){ if(state.phase==='play') deps.pauseGame(); else if(state.phase==='paused') deps.resumeGame(); }
      return;
    }
    if(state.phase!=='play') return;
    if(e.repeat) return;
    if(k==='r'||e.code==='KeyR') deps.doReload();
    if(k==='e'||e.code==='KeyE') deps.tryOpenDoor();
    if(k==='f'||e.code==='KeyF') deps.doMudBomb();
    if(k===' '||e.code==='Space') input.isShooting=true; // update() handles the actual shooting each frame
  });
  document.addEventListener('keyup',e=>{
    if(isTypingTarget(e)) return;
    bindKey(e,false);
    const k=e.key.toLowerCase();
    if(k===' '||e.code==='Space') input.isShooting=false;
  });
  document.getElementById('c').addEventListener('click',()=>{
    if(isTouchUI) return;
    if(state.phase==='play'&&!input.mouseLocked) document.getElementById('c').requestPointerLock();
  });
  document.addEventListener('pointerlockchange',()=>{
    input.mouseLocked=document.pointerLockElement===document.getElementById('c');
    document.getElementById('lock-hint').style.opacity=(input.mouseLocked||isTouchUI)?'0':'1';
    if(!input.mouseLocked){input.isShooting=false;input.mouseFwd=false;input.mouseLook=false;}
  });
  document.addEventListener('pointerlockerror',()=>{
    input.mouseLocked=false;
    const lh=document.getElementById('lock-hint');
    if(lh&&!isTouchUI){lh.style.opacity='1';}
  });
  window.addEventListener('blur',()=>{ clearAllInputState(); });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      if(performance.now()-deps.getFsGuard()<1200) return;
      clearAllInputState();
      if(state.phase==='play') deps.pauseGame();
    }
  });
  window.addEventListener('pagehide',()=>{ clearAllInputState(); if(state.phase==='play') deps.pauseGame(); });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&document.pointerLockElement) releasePointerLock();
  });
  document.addEventListener('mousemove',e=>{
    if(state.phase!=='play') return;
    if(input.mouseLocked){
      player.angle-=e.movementX*.0018*deps.getMouseSens();
      player.pitch=Math.max(-.45,Math.min(.85,player.pitch-e.movementY*.0015*deps.getMouseSens()));
    } else if(input.mouseLook){
      player.angle-=(e.clientX-input.mouseLastX)*.0018*deps.getMouseSens();
      input.mouseLastX=e.clientX;
    }
  });
  document.getElementById('c').addEventListener('mousedown',e=>{
    if(state.phase!=='play') return;
    if(e.button===0){
      input.mouseLook=true; input.mouseLastX=e.clientX;
      if(input.mouseLocked){input.isShooting=true;deps.doShoot();}
      else document.getElementById('c').requestPointerLock();
    }
    if(e.button===2){
      e.preventDefault();
      input.mouseFwd=true; input.mouseLook=true; input.mouseLastX=e.clientX;
      if(!input.mouseLocked) document.getElementById('c').requestPointerLock();
    }
  });
  window.addEventListener('mouseup',e=>{
    if(e.button===0) input.isShooting=false;
    if(e.button===2) input.mouseFwd=false;
    if(e.button===0||e.button===2) input.mouseLook=input.mouseLocked;
  });
  document.addEventListener('contextmenu',e=>{if(state.phase==='play')e.preventDefault();});

  // Touch
  jZone=document.getElementById('joy-zone');jBase=document.getElementById('joy-base');jKnob=document.getElementById('joy-knob');
  jZone.addEventListener('touchstart',e=>{
    if(input.jId!==null) return;
    const t=e.changedTouches[0];
    input.jId=t.identifier;
    placeJoyBase(t);
    updJoy(t);
    e.preventDefault();
  },{passive:false});
  document.addEventListener('touchmove',e=>{for(const t of e.changedTouches)if(t.identifier===input.jId)updJoy(t);},{passive:true});
  document.addEventListener('touchend',e=>{for(const t of e.changedTouches)if(t.identifier===input.jId){input.jId=null;input.jDx=0;input.jDy=0;jKnob.style.transform='translate(-50%,-50%)';resetJoyBase();}},{passive:true});
  document.addEventListener('touchcancel',e=>{for(const t of e.changedTouches)if(t.identifier===input.jId){input.jId=null;input.jDx=0;input.jDy=0;jKnob.style.transform='translate(-50%,-50%)';resetJoyBase();}},{passive:true});
  lookZone=document.getElementById('look-zone');
  lookZone.addEventListener('touchstart',e=>{
    if(state.phase!=='play'||input.lId!==null) return;
    const t=e.changedTouches[0];
    input.lId=t.identifier; input.lLastX=t.clientX; input.lLastY=t.clientY; input.lookHoldX=t.clientX;
    e.preventDefault();
  },{passive:false});
  document.addEventListener('touchmove',e=>{
    for(const t of e.changedTouches){
      if(t.identifier!==input.lId) continue;
      const dx=t.clientX-input.lLastX, dy=t.clientY-input.lLastY;
      const flick=Math.hypot(dx,dy)>22?1.28:1;
      player.angle-=dx*.0058*deps.getMouseSens()*flick;
      const pitchMul=Math.abs(dx)>Math.abs(dy)*1.55?.0011:.0036;
      player.pitch=clampPitch(player.pitch-dy*pitchMul*deps.getMouseSens());
      input.lLastX=t.clientX; input.lLastY=t.clientY; input.lookHoldX=t.clientX;
    }
  },{passive:true});
  document.addEventListener('touchend',e=>{for(const t of e.changedTouches)if(t.identifier===input.lId){input.lId=null;input.lookHoldX=null;}},{passive:true});
  document.addEventListener('touchcancel',e=>{for(const t of e.changedTouches)if(t.identifier===input.lId){input.lId=null;input.lookHoldX=null;}},{passive:true});
  document.getElementById('fire-btn').addEventListener('touchstart',e=>{e.preventDefault();input.isShooting=true;deps.doShoot();},{passive:false});
  document.getElementById('fire-btn').addEventListener('touchend',e=>{e.preventDefault();input.isShooting=false;},{passive:false});
  document.getElementById('fire-btn').addEventListener('touchcancel',e=>{e.preventDefault();input.isShooting=false;},{passive:false});
  document.getElementById('bomb-btn').addEventListener('touchstart',e=>{e.preventDefault();deps.doMudBomb();},{passive:false});
  document.getElementById('reload-btn').addEventListener('touchstart',e=>{e.preventDefault();deps.doReload();},{passive:false});
  document.getElementById('door-btn').addEventListener('touchstart',e=>{
    e.preventDefault();
    if(state.phase==='play') deps.tryOpenDoor();
  },{passive:false});
  document.getElementById('mute-btn').addEventListener('click',e=>{e.stopPropagation();deps.toggleUserMute();});
  document.getElementById('mute-btn').addEventListener('touchstart',e=>{e.preventDefault();e.stopPropagation();deps.toggleUserMute();},{passive:false});
}
