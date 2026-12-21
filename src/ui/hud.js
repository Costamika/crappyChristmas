// ── HUD (здоровье/патроны/сообщения/босс-бар/миникарта) ──────
import * as THREE from 'three';
import { gameState as state } from '../core/state.js';
import { CS, MW, MH, mapAt, tileIdx, doorOpen, secretsRev, elfHouseRev, ELF_HOUSE_MX, ELF_HOUSE_MZ } from '../world/map.js';
import { doorList } from '../world/geometry.js';
import { player, ammoState } from '../player/player.js';
import { camera } from '../engine/camera.js';
import { enemies } from '../enemies/enemy.js';
import { MUD_BOMB_COST } from '../config.js';
import { princess } from './princess.js';
import { pickups, elfHouseBroken, mudBombCD } from '../main.js';

export const xhairEl=document.getElementById('xhair');
export const bossFillEl=document.getElementById('boss-fill');
export const bossWrapEl=document.getElementById('boss-wrap');
const ammoNumEl=document.getElementById('ammo-num');
const _ammoLblEl=document.getElementById('ammo-lbl');
const hpFillEl=document.getElementById('hp-fill');
const armorFillEl=document.getElementById('armor-fill');
const hpNumEl=document.getElementById('hp-num');
const armorNumEl=document.getElementById('armor-num');
let _lastHpInt=-1, _lastArmorInt=-1;
export function setAmmoLabel(t){ _ammoLblEl.textContent=t; }

let xhairPulseT=0;
export function pulseXhair(){
  xhairPulseT=.14;
  xhairEl.classList.add('hit-pulse');
}
export function tickXhairPulse(dt){
  if(xhairPulseT>0){ xhairPulseT-=dt; if(xhairPulseT<=0) xhairEl.classList.remove('hit-pulse'); }
}
export function clearXhairPulse(){ xhairPulseT=0; xhairEl.classList.remove('hit-pulse'); }

const KILLSTREAK_MSG={4:'💩 ДВОЙНОЕ!',6:'💩 ТРОЙНОЕ!',9:'☠ БОЙНЯ!',13:'☠ БЕСПРЕДЕЛ!',18:'🔥 ЛЕГЕНДА!'};
let ksEl=null;
export function announceKillstreak(count){
  const msg=KILLSTREAK_MSG[count];
  if(!msg) return;
  if(!ksEl) ksEl=document.getElementById('killstreak');
  if(!ksEl) return;
  ksEl.textContent=msg;
  ksEl.classList.remove('ks-pop');
  void ksEl.offsetWidth;
  ksEl.classList.add('ks-pop');
}

export function pulseBossBar(){
  const el=document.getElementById('boss-bg');
  el.classList.remove('boss-hit');
  void el.offsetWidth;
  el.classList.add('boss-hit');
}
export const bombBtn=document.getElementById('bomb-btn');
export function syncBombBtn(){
  if(!bombBtn) return;
  const ok=state.phase==='play'&&!ammoState.reloading&&mudBombCD<=0&&ammoState.ammo>=MUD_BOMB_COST;
  bombBtn.style.opacity=ok?'1':'.4';
}

// ── HUD HELPERS ───────────────────────────────────────────────
export function updateHPUI(){
  const hpInt=Math.max(0,Math.ceil(player.hp));
  const armorInt=Math.max(0,Math.ceil(player.armor));
  if(hpInt!==_lastHpInt||armorInt!==_lastArmorInt){
    hpFillEl.style.width=(player.hp/player.maxHp*100)+'%';
    armorFillEl.style.width=(player.armor/player.maxArmor*100)+'%';
    hpNumEl.textContent=hpInt;
    armorNumEl.textContent=armorInt;
    drawPortrait();
    _lastHpInt=hpInt; _lastArmorInt=armorInt;
  }
}
export function updateAmmoUI(){ammoNumEl.textContent=ammoState.ammo;syncBombBtn();}
let msgT=null;
export function showMsg(txt){const b=document.getElementById('msg');b.textContent=txt;b.style.opacity='1';if(msgT)clearTimeout(msgT);msgT=setTimeout(()=>b.style.opacity='0',2300);}
export function flashHit(color){const el=document.getElementById('hit');el.style.background=color;setTimeout(()=>el.style.background='transparent',90);}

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
const _mmFwd=new THREE.Vector3();
const mmStaticCanvas=document.createElement('canvas');
mmStaticCanvas.width=64; mmStaticCanvas.height=64;
const mmStaticCtx=mmStaticCanvas.getContext('2d');
let mmStaticDirty=true;
let mmDynamicDirty=true;
let _mmLastDraw=0;
const MM_INTERVAL=1000/20; // 20 Гц — мини-карта не обязана быть 60 Гц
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
export function drawMinimap(){
  if(performance.now()-_mmLastDraw<MM_INTERVAL) return;
  _mmLastDraw=performance.now();
  if(mmStaticDirty) buildMinimapStatic();
  mmCtx.drawImage(mmStaticCanvas,0,0);
  // Динамический слой (pickups, двери, враги, игрок) перерисовываем только при изменении
  // или во время игры (игрок/враги движутся). В меню/паузе/бездействии — не рисуем лишнего.
  if(state.phase!=='play' && !mmDynamicDirty) return;
  mmDynamicDirty=false;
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
  _mmFwd.set(0,0,-1).applyEuler(camera.rotation);
  _mmFwd.y=0;
  if(_mmFwd.lengthSq()>1e-6) _mmFwd.normalize();
  else _mmFwd.set(0,0,-1);
  mmCtx.lineTo((pmx+_mmFwd.x*2.5)*MM_CS,(pmz+_mmFwd.z*2.5)*MM_CS);
  mmCtx.stroke();
}
export function markMinimapDirty(){ mmStaticDirty=true; mmDynamicDirty=true; _mmLastDraw=0; }
export function markMinimapDynamicDirty(){ mmDynamicDirty=true; _mmLastDraw=0; }
