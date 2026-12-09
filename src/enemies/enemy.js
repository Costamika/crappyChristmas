// ── ENEMY (спрайты, визуал, трупы, HP-бары, телепорт при спавне) ──
import * as THREE from 'three';
import { MAX_CORPSES, CORPSE_LIFE, CORPSE_FALL, POOP_GROW, FLOOR_Y, MUD_COLORS } from '../config.js';
import { scene } from '../engine/scene.js';
import { camera } from '../engine/camera.js';
import { ENEMY_TEX } from '../world/geometry.js';
import { canvasFromImage } from '../world/textures.js';
import { player } from '../player/player.js';
import { losClear, triggerHitStop, sfxEnemyStomp } from '../main.js';

const _camRight=new THREE.Vector3();
// ── ENEMY SYSTEM ─────────────────────────────────────────────
function makeSpriteCanvas(type){
  const c=document.createElement('canvas'); c.width=128; c.height=192;
  const ctx=c.getContext('2d');
  if(type==='grunt'||type==='carrot'||type==='elite') drawSnowmanCanvas(ctx,type);
  else if(type==='elf') drawElfCanvas(ctx);
  else if(type==='boss') drawBossCanvas(ctx);
  else if(type==='princess') drawPrincessCanvas(ctx,0);
  return c;
}

function drawSnowmanCanvas(ctx,type){
  const w=128,h=192,cx=64;
  // Body
  ctx.fillStyle=type==='elite'?'#aaddff':'#ddeeff';
  ctx.beginPath(); ctx.ellipse(cx,h*.72,36,36,0,0,Math.PI*2); ctx.fill();
  // Head
  ctx.fillStyle='#eef8ff';
  ctx.beginPath(); ctx.ellipse(cx,h*.38,28,28,0,0,Math.PI*2); ctx.fill();
  // Eyes
  ctx.fillStyle=type==='elite'?'#ff0000':'#111';
  ctx.beginPath(); ctx.arc(cx-10,h*.33,5,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx+10,h*.33,5,0,Math.PI*2); ctx.fill();
  // Angry brows
  ctx.strokeStyle='#333'; ctx.lineWidth=3;
  ctx.beginPath(); ctx.moveTo(cx-18,h*.27); ctx.lineTo(cx-4,h*.31); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx+18,h*.27); ctx.lineTo(cx+4,h*.31); ctx.stroke();
  // Buttons
  ctx.fillStyle='#444';
  for(let i=0;i<3;i++){ctx.beginPath();ctx.arc(cx,h*.56+i*12,4,0,Math.PI*2);ctx.fill();}
  // Carrot nose
  if(type==='carrot'){ctx.fillStyle='#ff8800';ctx.beginPath();ctx.arc(cx,h*.38,6,0,Math.PI*2);ctx.fill();}
  // Elite hat
  if(type==='elite'){ctx.fillStyle='#111';ctx.fillRect(cx-22,h*.14,44,22);ctx.fillRect(cx-30,h*.3,60,6);ctx.fillStyle='#aa0000';ctx.fillRect(cx-22,h*.27,44,5);}
  else{// Santa hat
    ctx.fillStyle='#cc0000';ctx.beginPath();ctx.moveTo(cx-22,h*.2);ctx.lineTo(cx,h*-.02);ctx.lineTo(cx+22,h*.2);ctx.closePath();ctx.fill();
    ctx.fillStyle='#fff';ctx.fillRect(cx-26,h*.18,52,7);ctx.beginPath();ctx.arc(cx,h*-.02,7,0,Math.PI*2);ctx.fill();}
}

function drawElfCanvas(ctx){
  const w=128,h=192,cx=64;
  ctx.fillStyle='#225522'; ctx.beginPath(); ctx.ellipse(cx,h*.72,24,34,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#ffcc88'; ctx.beginPath(); ctx.ellipse(cx,h*.42,22,22,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#33aa33'; ctx.beginPath(); ctx.moveTo(cx-18,h*.3); ctx.lineTo(cx,h*.04); ctx.lineTo(cx+18,h*.3); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#ff0000'; ctx.beginPath(); ctx.arc(cx-9,h*.4,5,0,Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(cx+9,h*.4,5,0,Math.PI*2); ctx.fill();
  ctx.strokeStyle='#333'; ctx.lineWidth=2.5; ctx.beginPath(); ctx.arc(cx,h*.49,9,.2,Math.PI-.2); ctx.stroke();
}

function drawBossCanvas(ctx){
  const h=192,cx=64;
  ctx.fillStyle='#cc3300'; ctx.beginPath(); ctx.ellipse(cx,h*.7,58,48,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#ffddcc'; ctx.beginPath(); ctx.ellipse(cx,h*.72,36,32,0,0,Math.PI*2); ctx.fill();
  ctx.strokeStyle='#f5f0e8'; ctx.lineWidth=5; ctx.beginPath(); ctx.arc(cx,h*.78,48,.15,Math.PI-.15); ctx.stroke();
  ctx.fillStyle='#ffbbaa'; ctx.beginPath(); ctx.ellipse(cx,h*.3,38,36,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#fff8f0'; ctx.beginPath(); ctx.ellipse(cx,h*.42,34,28,0,0,Math.PI*2); ctx.fill();
  ctx.strokeStyle='#331100'; ctx.lineWidth=3;
  ctx.beginPath(); ctx.moveTo(cx-18,h*.27); ctx.lineTo(cx-4,h*.31); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx+18,h*.27); ctx.lineTo(cx+4,h*.31); ctx.stroke();
  ctx.fillStyle='#ffee00'; ctx.beginPath(); ctx.arc(cx-14,h*.26,9,0,Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(cx+14,h*.26,9,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#220000'; ctx.beginPath(); ctx.arc(cx-14,h*.26,5,0,Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(cx+14,h*.26,5,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#770000'; ctx.beginPath(); ctx.moveTo(cx-36,h*.1); ctx.lineTo(cx+6,h*-.16); ctx.lineTo(cx+36,h*.1); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#fff8f0'; ctx.fillRect(cx-38,h*.08,76,8); ctx.beginPath(); ctx.arc(cx,h*-.02,7,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#222'; ctx.fillRect(cx-56,h*.62,112,9); ctx.fillStyle='#ffdd44'; ctx.fillRect(cx-8,h*.62,16,9);
}

function drawPrincessCanvas(ctx,scared){
  const h=192,cx=64,sway=scared?Math.sin(Date.now()*.012)*4:0,mud=false;
  if(!mud){
    ctx.globalAlpha=.22; ctx.fillStyle='#ff69b4';
    ctx.beginPath(); ctx.ellipse(cx+sway,h*.55,48,62,0,0,Math.PI*2); ctx.fill();
    ctx.globalAlpha=1;
  }
  ctx.fillStyle='#cc1122'; ctx.beginPath();
  ctx.moveTo(cx-38+sway,h); ctx.quadraticCurveTo(cx+sway,h*.62,cx+38+sway,h); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#ee2233'; ctx.beginPath();
  ctx.moveTo(cx-18+sway,h*.7); ctx.quadraticCurveTo(cx+sway,h*.58,cx+8+sway,h*.85); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#8b0a1a'; ctx.fillRect(cx-15+sway,h*.42,30,32);
  ctx.strokeStyle='#ffcc00'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(cx-15+sway,h*.48); ctx.lineTo(cx+15+sway,h*.48); ctx.stroke();
  ctx.fillStyle='#ffcc88'; ctx.beginPath(); ctx.ellipse(cx+sway,h*.32,20,22,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#e8c040'; ctx.beginPath(); ctx.ellipse(cx+sway,h*.28,23,15,0,0,Math.PI*2); ctx.fill();
  ctx.lineWidth=8; ctx.strokeStyle='#e8c040';
  ctx.beginPath(); ctx.moveTo(cx-20+sway,h*.3); ctx.quadraticCurveTo(cx-28+sway,h*.55,cx-22+sway,h*.7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx+20+sway,h*.3); ctx.quadraticCurveTo(cx+28+sway,h*.55,cx+22+sway,h*.7); ctx.stroke();
  ctx.fillStyle='#ffcc00'; ctx.beginPath();
  ctx.moveTo(cx-15+sway,h*.18); ctx.lineTo(cx-10+sway,h*.1); ctx.lineTo(cx+sway,h*.06);
  ctx.lineTo(cx+10+sway,h*.1); ctx.lineTo(cx+15+sway,h*.18); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#ff2244'; ctx.beginPath(); ctx.arc(cx+sway,h*.08,4,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#442200';
  if(scared>.5){
    ctx.beginPath(); ctx.arc(cx-7+sway,h*.31,5,0,Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(cx+7+sway,h*.31,5,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(cx-6+sway,h*.30,3,0,Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(cx+6+sway,h*.30,3,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='#7a3010'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(cx+sway,h*.38,5,0,Math.PI*2); ctx.stroke();
  }else{
    ctx.beginPath(); ctx.arc(cx-7+sway,h*.32,4,0,Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(cx+7+sway,h*.32,4,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='#7a3010'; ctx.lineWidth=2.5; ctx.beginPath(); ctx.arc(cx+sway,h*.39,5,.2,Math.PI-.2); ctx.stroke();
  }
}

export const SPRITE_W_MUL=4, SPRITE_H_MUL=6, BOSS_VISUAL_MUL=1.12, ENEMY_VISUAL_MUL=0.86, PRINCESS_SCALE=[0.92,1.38];
const ENEMY_CENTER_Y=.42; // ниже pivot — меньше «шапка» над телом
function enemyVisualMul(type){return type==='boss'?BOSS_VISUAL_MUL:ENEMY_VISUAL_MUL;}
export function setEnemySpriteScale(sprite,type,cfg){
  const vm=enemyVisualMul(type);
  if(type==='boss') sprite.scale.set(cfg.r*SPRITE_W_MUL*vm,cfg.r*SPRITE_H_MUL*vm,1);
  else sprite.scale.set(cfg.r*SPRITE_W_MUL*vm,cfg.r*SPRITE_H_MUL*vm,1);
}

export function makeSpriteMesh(type){
  let tex, origCanvas;
  if(ENEMY_TEX[type]){
    tex=ENEMY_TEX[type];
    origCanvas=canvasFromImage(tex.image);
  }else{
    origCanvas=makeSpriteCanvas(type);
    tex=new THREE.CanvasTexture(origCanvas);
    tex.magFilter=THREE.NearestFilter;
    tex.minFilter=THREE.NearestFilter;
    tex.colorSpace=THREE.SRGBColorSpace;
  }
  const mat=new THREE.SpriteMaterial({map:tex,transparent:true,alphaTest:.08,depthWrite:false,fog:true});
  const sprite=new THREE.Sprite(mat);
  sprite.userData.origCanvas=origCanvas;
  sprite.userData.origTex=tex;
  return sprite;
}

export function addEnemyMudSplats(e){
  if(!e.mudSplats) e.mudSplats=[];
  for(let i=0;i<4+(Math.random()*4|0);i++){
    e.mudSplats.push({
      xOff:(Math.random()-.5)*.8,
      yOff:.1+Math.random()*.78,
      r:.07+Math.random()*.14,
      life:4+Math.random()*4,
      maxLife:7,
      color:MUD_COLORS[i%MUD_COLORS.length],
      drip:Math.random()<.4,
      dripH:.04+Math.random()*.1,
    });
  }
  if(e.mudSplats.length>22) e.mudSplats.splice(0,e.mudSplats.length-22);
  e._mudDirty=true;
}

function applyMudToSprite(sprite,amount,splats,hitFlash){
  if(!sprite.userData.origCanvas) return;
  const c=sprite.userData.origCanvas;
  if(amount<=0&&(!splats||!splats.length)&&hitFlash<=0){
    sprite.material.map=sprite.userData.origTex;
    return;
  }
  if(!sprite.userData.mudCanvas){
    sprite.userData.mudCanvas=document.createElement('canvas');
    sprite.userData.mudCanvas.width=c.width;
    sprite.userData.mudCanvas.height=c.height;
    sprite.userData.mudTex=new THREE.CanvasTexture(sprite.userData.mudCanvas);
    sprite.userData.mudTex.magFilter=THREE.NearestFilter;
    sprite.userData.mudTex.minFilter=THREE.NearestFilter;
    sprite.userData.mudTex.colorSpace=THREE.SRGBColorSpace;
  }
  const oc=sprite.userData.mudCanvas;
  const octx=oc.getContext('2d');
  octx.clearRect(0,0,c.width,c.height);
  octx.drawImage(c,0,0);
  const splat=(px,py,rx,ry,col,a,rot)=>{
    octx.globalAlpha=a;
    octx.fillStyle=col;
    octx.beginPath();
    octx.ellipse(px,py,rx,ry,rot||0,0,Math.PI*2);
    octx.fill();
  };
  if(splats?.length){
    for(const s of splats){
      const fade=Math.max(0,s.life/s.maxLife);
      const px=c.width*(.5+s.xOff*.48);
      const py=c.height*(.18+s.yOff*.72);
      const rh=c.height*s.r;
      splat(px,py,rh*.95,rh*.58,s.color,.5*fade+.25,Math.random()*Math.PI);
      splat(px+rh*.1,py+rh*.08,rh*.4,rh*.25,'#2a1205',.35*fade);
      if(s.drip&&fade>.25){
        octx.globalAlpha=fade*.55;
        octx.fillStyle='#4a2208';
        octx.fillRect(px-rh*.12,py+rh*.25,rh*.24,rh*s.dripH*4);
      }
    }
  } else if(amount>0){
    for(let i=0;i<3+amount;i++){
      splat(
        c.width*(.25+Math.random()*.5),c.height*(.3+Math.random()*.45),
        10+Math.random()*18,7+Math.random()*12,
        MUD_COLORS[i%MUD_COLORS.length],.55+Math.random()*.3,Math.random()*Math.PI
      );
    }
  }
  if(amount>0){
    octx.globalAlpha=Math.min(.14,amount*.045);
    octx.fillStyle='#3a1a08';
    octx.fillRect(0,c.height*.28,c.width,c.height*.5);
  }
  if(hitFlash>0){
    octx.globalAlpha=Math.min(.55,hitFlash*3);
    octx.fillStyle='#fff4d8';
    octx.beginPath();
    octx.ellipse(c.width*.5,c.height*.42,c.width*.22,c.height*.18,0,0,Math.PI*2);
    octx.fill();
  }
  octx.globalAlpha=1;
  sprite.userData.mudTex.needsUpdate=true;
  sprite.material.map=sprite.userData.mudTex;
}

export const ENEMY_BASE_Y=.5;
const enemyShadowGeo=new THREE.CircleGeometry(1,12);
const enemyShadowMat=new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.3,depthWrite:false,fog:true});

// ── ЭФФЕКТ ТЕЛЕПОРТАЦИИ ПРИ ПОЯВЛЕНИИ ВРАГА ──────────────────
const ENEMY_SPAWN_DUR=0.9;
const teleRingGeo=new THREE.PlaneGeometry(1,1);
let _teleRingTex=null,_teleBeamTex=null,_teleFlashTex=null;
// Текстуры нейтрально-белые — цвет задаётся через material.color по типу врага
function getTeleRingTex(){
  if(_teleRingTex) return _teleRingTex;
  const c=document.createElement('canvas'); c.width=128; c.height=128;
  const ctx=c.getContext('2d');
  const g=ctx.createRadialGradient(64,64,24,64,64,64);
  g.addColorStop(0,'transparent');
  g.addColorStop(.62,'transparent');
  g.addColorStop(.74,'rgba(255,255,255,.5)');
  g.addColorStop(.85,'rgba(255,255,255,1)');
  g.addColorStop(.93,'rgba(255,255,255,.7)');
  g.addColorStop(1,'transparent');
  ctx.fillStyle=g; ctx.fillRect(0,0,128,128);
  _teleRingTex=new THREE.CanvasTexture(c);
  return _teleRingTex;
}
function getTeleBeamTex(){
  if(_teleBeamTex) return _teleBeamTex;
  const c=document.createElement('canvas'); c.width=64; c.height=64;
  const ctx=c.getContext('2d');
  const g=ctx.createLinearGradient(0,0,64,0);
  g.addColorStop(0,'transparent');
  g.addColorStop(.28,'rgba(255,255,255,.45)');
  g.addColorStop(.42,'rgba(255,255,255,.95)');
  g.addColorStop(.5,'rgba(255,255,255,1)');
  g.addColorStop(.58,'rgba(255,255,255,.95)');
  g.addColorStop(.72,'rgba(255,255,255,.45)');
  g.addColorStop(1,'transparent');
  ctx.fillStyle=g; ctx.fillRect(0,0,64,64);
  _teleBeamTex=new THREE.CanvasTexture(c);
  return _teleBeamTex;
}
// Цвет телепорт-эффекта по типу врага
const TELE_COLORS={
  grunt:0x66c8ff, carrot:0xffaa44, elf:0x55ff77,
  elite:0xff5533, boss:0xff2a2a, princess:0xff8ad0,
};
function teleColor(type){ return TELE_COLORS[type]||0x66c8ff; }
function getTeleFlashTex(){
  if(_teleFlashTex) return _teleFlashTex;
  const c=document.createElement('canvas'); c.width=64; c.height=64;
  const ctx=c.getContext('2d');
  const g=ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(255,255,255,1)');
  g.addColorStop(.4,'rgba(200,240,255,.85)');
  g.addColorStop(.75,'rgba(120,200,255,.35)');
  g.addColorStop(1,'transparent');
  ctx.fillStyle=g; ctx.fillRect(0,0,64,64);
  _teleFlashTex=new THREE.CanvasTexture(c);
  return _teleFlashTex;
}
export function attachSpawnFx(e,x,z){
  e.spawnT=ENEMY_SPAWN_DUR; e.spawnMax=ENEMY_SPAWN_DUR; e.flashT=0;
  const col=teleColor(e.type);
  // fog:false — иначе синий туман съедает эффект на дистанции спавна (8-12 юнитов)
  const ring=new THREE.Mesh(teleRingGeo,new THREE.MeshBasicMaterial({map:getTeleRingTex(),color:col,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));
  ring.rotation.x=-Math.PI/2; ring.position.set(x,FLOOR_Y+.02,z); ring.renderOrder=3;
  scene.add(ring);
  const beam=new THREE.Sprite(new THREE.SpriteMaterial({map:getTeleBeamTex(),color:col,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));
  beam.position.set(x,ENEMY_BASE_Y,z); beam.renderOrder=3;
  scene.add(beam);
  // Вспышка светлее базового цвета (ближе к белому), чтобы «полыхнуло»
  const flashCol=new THREE.Color(col).lerp(new THREE.Color(0xffffff),.55);
  const flash=new THREE.Sprite(new THREE.SpriteMaterial({map:getTeleFlashTex(),color:flashCol,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false,opacity:0}));
  flash.position.set(x,ENEMY_BASE_Y,z); flash.renderOrder=4;
  scene.add(flash);
  e.spawnFx={ring,beam,flash};
  if(e.sprite) e.sprite.material.opacity=0;
}
export function clearSpawnFx(e){
  if(!e.spawnFx) return;
  if(e.spawnFx.ring){scene.remove(e.spawnFx.ring); e.spawnFx.ring.material.dispose();}
  if(e.spawnFx.beam){scene.remove(e.spawnFx.beam); e.spawnFx.beam.material.dispose();}
  if(e.spawnFx.flash){scene.remove(e.spawnFx.flash); e.spawnFx.flash.material.dispose();}
  e.spawnFx=null;
}
export function finishEnemySpawn(e){
  e.spawnT=0;
  clearSpawnFx(e);
  if(e.sprite) e.sprite.material.opacity=1;
}
export function updateEnemySpawnFx(e,dt,dist){
  const wasActive=e.spawnT>0;
  e.spawnT-=dt;
  const p=Math.max(0,e.spawnT/e.spawnMax); // 1→0 (остаток)
  const t=1-p;                              // 0→1 (прогресс)
  const hW=enemyWorldH(e);
  const los=losClear(player.x,player.z,e.x,e.z);
  const vm=enemyVisualMul(e.type);
  const bw=e.r*SPRITE_W_MUL*vm, bh=e.r*SPRITE_H_MUL*vm;
  const pulse=0.75+0.25*Math.sin(t*Math.PI*9); // мерцание луча для «энергии»
  // Спрайт «собирается» из светового столба: узкий→нормальный, снизу вверх, с проявлением
  e.sprite.position.set(e.x,ENEMY_BASE_Y,e.z);
  e.sprite.scale.set(bw*(.45+.55*t), bh*(.35+.65*t), 1);
  e.sprite.center.set(.5, e.type==='boss'?.5:ENEMY_CENTER_Y);
  e.sprite.material.opacity=Math.min(1,t*1.4);
  // Отлив цвета телепорта → норма (белый) по мере сборки
  if(!e._teleCol) e._teleCol=new THREE.Color(teleColor(e.type));
  const cr=e._teleCol;
  e.sprite.material.color.setRGB(cr.r+(1-cr.r)*t, cr.g+(1-cr.g)*t, cr.b+(1-cr.b)*t);
  e.sprite.visible=los;
  if(e.hpBar) e.hpBar.visible=false;
  if(e.spawnFx){
    const {ring,beam,flash}=e.spawnFx;
    if(beam){
      beam.position.set(e.x,ENEMY_BASE_Y+hW*.4,e.z);
      // шире и выше, ярче — не тонет в тумане
      beam.scale.set(hW*1.5*(.55+.45*p)*pulse, hW*3.2, 1);
      beam.material.opacity=Math.min(1,(0.5+0.5*p)*pulse);
      beam.visible=los;
    }
    if(ring){
      const rs=hW*(.7+3.0*t);
      ring.position.set(e.x,FLOOR_Y+.02,e.z);
      ring.scale.set(rs,rs,1);
      ring.material.opacity=p*.95;
      ring.visible=los;
    }
    if(flash){
      // яркая вспышка в самом конце материализации (t≈1)
      const fa=t>.72?(t-.72)/.28:0;
      flash.position.set(e.x,ENEMY_BASE_Y+hW*.25,e.z);
      const fs=hW*(1.4+1.6*fa);
      flash.scale.set(fs,fs,1);
      flash.material.opacity=fa*fa*0.95;
      flash.visible=los&&fa>0;
    }
  }
  if(e.shadow){
    const sa=Math.max(0,.35*(1-dist/14))*t;
    e.shadow.position.set(e.x,FLOOR_Y+.015,e.z);
    e.shadow.scale.set(hW*.38,hW*.1,1);
    e.shadow.material.opacity=sa;
    e.shadow.visible=los&&sa>.02;
  }
  if(wasActive&&e.spawnT<=0){
    if(los) triggerHitStop(0.04); // лёгкий «толчок» на появлении
    finishEnemySpawn(e);
  }
}
let eliteAuraTex=null, bossAuraTex=null;

function getAuraTex(type){
  if(type==='elite'){
    if(!eliteAuraTex){
      const c=document.createElement('canvas'); c.width=64; c.height=64;
      const ctx=c.getContext('2d');
      const g=ctx.createRadialGradient(32,32,0,32,32,32);
      g.addColorStop(0,'rgba(68,136,255,.6)');
      g.addColorStop(.5,'rgba(68,136,255,.22)');
      g.addColorStop(1,'transparent');
      ctx.fillStyle=g; ctx.fillRect(0,0,64,64);
      eliteAuraTex=new THREE.CanvasTexture(c);
    }
    return eliteAuraTex;
  }
  if(!bossAuraTex){
    const c=document.createElement('canvas'); c.width=64; c.height=64;
    const ctx=c.getContext('2d');
    const g=ctx.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0,'rgba(255,34,0,.65)');
    g.addColorStop(.5,'rgba(255,34,0,.25)');
    g.addColorStop(1,'transparent');
    ctx.fillStyle=g; ctx.fillRect(0,0,64,64);
    bossAuraTex=new THREE.CanvasTexture(c);
  }
  return bossAuraTex;
}

function enemyWorldH(e){
  return e.r*SPRITE_H_MUL*enemyVisualMul(e.type);
}

export function makeEnemyShadow(){
  const mesh=new THREE.Mesh(enemyShadowGeo,enemyShadowMat.clone());
  mesh.rotation.x=-Math.PI/2;
  mesh.renderOrder=-2;
  return mesh;
}

export function makeEnemyAura(type){
  const mat=new THREE.SpriteMaterial({map:getAuraTex(type),transparent:true,depthWrite:false,opacity:.25,fog:true});
  const s=new THREE.Sprite(mat);
  s.renderOrder=-1;
  return s;
}

export function updateEnemyVisual(e,dt,dist,losOverride){
  if(e.dead) return;
  const moving=!!e.moving;
  const chase=!!e.aggroed;
  const walkAnim=moving||chase;
  e.bobPhase=(e.bobPhase||0)+dt*(moving?10:chase?8:3);
  const phase=e.bobPhase;
  const hW=enemyWorldH(e);
  const step=Math.sin(phase*1.9);
  const bobY=ENEMY_BASE_Y+(walkAnim?Math.abs(step)*hW*.07:Math.sin(phase)*hW*.03);
  const sway=walkAnim?step*hW*.045:0;
  _camRight.set(1,0,0).applyQuaternion(camera.quaternion);
  _camRight.y=0;
  if(_camRight.lengthSq()>1e-6) _camRight.normalize();
  const sx=e.x+_camRight.x*sway, sz=e.z+_camRight.z*sway;
  const squash=walkAnim?1+step*.05:1;
  const lean=walkAnim?step*.08:0;
  const vm=enemyVisualMul(e.type);
  const bw=e.r*SPRITE_W_MUL*vm, bh=e.r*SPRITE_H_MUL*vm;
  // ── 8-ракурсная подача (Doom-style): зеркалим и затеняем спрайт по углу обзора ──
  const viewerAngle=Math.atan2(player.x-e.x,player.z-e.z); // куда смотреть, чтобы видеть игрока
  let rel=(e.faceAngle||0)-viewerAngle;
  while(rel>Math.PI) rel-=Math.PI*2;
  while(rel<-Math.PI) rel+=Math.PI*2;
  const absRel=Math.abs(rel);            // 0 = смотрит на нас (перёд), PI = отвернулся (спина)
  const sector=Math.round(absRel/(Math.PI/4)); // 0..4 (перёд→бок→спина)
  // Зеркалим левый/правый ракурс, чтобы асимметрия читалась как поворот
  const dirMirror=(sector>=1&&sector<=3)?(rel<0?-1:1):1;
  // Затенение: перёд ярче, спина в тени (боссу тень мягче)
  const backT=Math.min(1,absRel/Math.PI);
  const shadeFloor=e.type==='boss'?.72:.55;
  e._dirShade=1-(1-shadeFloor)*backT;
  e.sprite.position.set(sx,bobY,sz);
  e.sprite.scale.set(bw*(1+Math.abs(lean)*.25)*dirMirror,bh*squash,1);
  e.sprite.center.set(.5+lean*.06,e.type==='boss'?.5:ENEMY_CENTER_Y);
  // Применяем оттенок (mud/hitFlash не трогают material.color — только map)
  if(e.hitFlash>0){
    e.sprite.material.color.setRGB(1,1,1); // при попадании — полная яркость под вспышку
  }else{
    const s=e._dirShade;
    e.sprite.material.color.setRGB(s,s,s*1.02);
  }
  const los=losOverride!==undefined?losOverride:losClear(player.x,player.z,e.x,e.z);
  e.sprite.visible=los;
  if(e.hpBar) e.hpBar.visible=los&&dist<7;
  if(e.shadow){
    const sa=Math.max(0,.35*(1-dist/14));
    e.shadow.position.set(sx,FLOOR_Y+.015,sz);
    e.shadow.scale.set(hW*.38,hW*.1,1);
    e.shadow.material.opacity=sa;
    e.shadow.visible=los&&sa>.02;
  }
  if(e.aura){
    e.aura.position.set(sx,bobY+hW*.08,sz);
    e.aura.scale.set(hW*1.1,hW*1.25,1);
    e.aura.visible=los;
  }
  if(e.stunStar) e.stunStar.visible=los&&e.stunned>0;
  if(chase&&los){
    if(e._forceStomp){
      sfxEnemyStomp(dist,e.type);
      e._forceStomp=false;
    }
    const stompIdx=Math.floor(phase*1.9/Math.PI);
    if(e._stompIdx!==stompIdx){
      if(e._stompReady) sfxEnemyStomp(dist,e.type);
      e._stompIdx=stompIdx;
    }
    e._stompReady=true;
  }else if(!chase){
    e._stompIdx=Math.floor(phase*1.9/Math.PI);
    e._forceStomp=false;
  }
}

const corpseBlobGeo=new THREE.SphereGeometry(1,6,5);
const corpseBlobMat=new THREE.MeshBasicMaterial({color:0x5c3a1a,depthWrite:false,fog:false});
const vaporMat=new THREE.SpriteMaterial({color:0x5ac83c,transparent:true,opacity:.35,depthWrite:false,fog:false});
const poopLumpGeo=new THREE.SphereGeometry(1,8,6);
const poopPartMats=[
  new THREE.MeshLambertMaterial({color:0x4a2208,fog:false}),
  new THREE.MeshLambertMaterial({color:0x5c3a1a,fog:false}),
  new THREE.MeshLambertMaterial({color:0x3a1a08,fog:false}),
];

export const enemies=[];
export const eprojs=[];

function poopRng(seed,n){
  return Math.abs(Math.sin(seed*12.9898+n*78.233)*43758.5453)%1;
}

function corpsePileSize(e){
  const mul=e.type==='boss'?1.15:e.type==='elite'?0.85:0.7;
  return Math.max(0.75,e.r*mul*2.8);
}

function makePoopPile(e){
  const g=new THREE.Group();
  const seed=e.poopSeed||0;
  const ox=(poopRng(seed,0)-.5)*.22;
  const parts=[
    {mat:0,sx:.42,sy:.13,sz:.36,x:ox*.28,y:.13,z:0},
    {mat:1,sx:.32,sy:.2,sz:.3,x:0,y:.2,z:0},
    {mat:2,sx:.5,sy:.08,sz:.42,x:ox*.18,y:.08,z:.06},
  ];
  for(const p of parts){
    const m=new THREE.Mesh(poopLumpGeo,poopPartMats[p.mat]);
    m.position.set(p.x,p.y,p.z);
    m.scale.set(p.sx,p.sy,p.sz);
    g.add(m);
  }
  return g;
}

function spawnStinkVapor(e){
  e.vaporPhase=0;
  const n=e.type==='boss'?4:3;
  e.vaporMeshes=Array.from({length:n},()=>{
    const sprite=new THREE.Sprite(vaporMat.clone());
    scene.add(sprite);
    return{
      sprite,
      xOff:(Math.random()-.5)*.8,
      speed:.3+Math.random()*.35,
      sz:.15+Math.random()*.18,
      phase:Math.random(),
    };
  });
}

export function removeCorpse(e){
  if(e.spawnFx) clearSpawnFx(e);
  if(e.sprite){
    // mudTex — уникальный; origTex из ENEMY_TEX — общий, не dispose
    if(e.sprite.userData?.mudTex){ e.sprite.userData.mudTex.dispose(); e.sprite.userData.mudTex=null; }
    if(e.sprite.material) e.sprite.material.dispose();
    scene.remove(e.sprite); e.sprite=null;
  }
  if(e.hpBar){
    if(e.hpBar.material?.map) e.hpBar.material.map.dispose();
    if(e.hpBar.material) e.hpBar.material.dispose();
    scene.remove(e.hpBar); e.hpBar=null;
  }
  if(e.shadow){ if(e.shadow.material) e.shadow.material.dispose(); scene.remove(e.shadow); e.shadow=null; }
  if(e.aura){ if(e.aura.material) e.aura.material.dispose(); scene.remove(e.aura); e.aura=null; }
  if(e.stunStar){ if(e.stunStar.material) e.stunStar.material.dispose(); scene.remove(e.stunStar); e.stunStar=null; }
  if(e.fallMesh){ scene.remove(e.fallMesh); e.fallMesh=null; } // shared geo/mat
  if(e.poopPile){ scene.remove(e.poopPile); e.poopPile=null; }
  if(e.vaporMeshes){
    e.vaporMeshes.forEach(v=>{ if(v.sprite?.material) v.sprite.material.dispose(); scene.remove(v.sprite); });
    e.vaporMeshes=null;
  }
}

export function trimCorpses(){
  let guard=0;
  while(enemies.filter(x=>x.dead).length>MAX_CORPSES&&guard++<20){
    let victim=null, minKey=Infinity, vIdx=-1;
    for(let i=0;i<enemies.length;i++){
      const c=enemies[i];
      if(!c.dead) continue;
      const key=c.corpse?c.corpseLife:c.fallT;
      if(key<minKey){minKey=key;victim=c;vIdx=i;}
    }
    if(vIdx<0) break;
    removeCorpse(victim);
    enemies.splice(vIdx,1);
  }
}

export function updateCorpse(e,dt){
  const sz=corpsePileSize(e);

  if(e.fallT>0){
    e.fallT=Math.max(0,e.fallT-dt);
    const fallProg=1-e.fallT/CORPSE_FALL;
    if(!e.fallMesh){
      e.fallMesh=new THREE.Mesh(corpseBlobGeo,corpseBlobMat);
      scene.add(e.fallMesh);
    }
    e.fallMesh.visible=true;
    const blobW=sz*(.55+fallProg*.2);
    const blobH=sz*(.35+fallProg*.55);
    e.fallMesh.position.set(e.x,FLOOR_Y+blobH*.5+sz*(1-fallProg)*.35,e.z);
    e.fallMesh.scale.set(blobW,blobH,blobW*.85);
    if(e.fallT<=0){
      e.corpse=true;
      if(!e.poop){
        e.poop=true;
        e.poopGrowT=POOP_GROW;
        spawnStinkVapor(e);
        if(e.fallMesh) e.fallMesh.visible=false;
        if(!e.poopPile){
          e.poopPile=makePoopPile(e);
          scene.add(e.poopPile);
        }
        e.poopPile.visible=true;
      }
    }
    return;
  }

  if(e.poopGrowT>0) e.poopGrowT=Math.max(0,e.poopGrowT-dt);
  const grow=e.poopGrowT>0?1-e.poopGrowT/POOP_GROW:1;
  if(e.poopPile){
    const ps=sz*(.35+grow*.65);
    e.poopPile.position.set(e.x,FLOOR_Y,e.z);
    e.poopPile.scale.set(ps,ps,ps);
    e.poopPile.visible=true;
  }
  if(e.vaporMeshes){
    e.vaporPhase=(e.vaporPhase||0)+dt*.85;
    const dist=Math.hypot(e.x-player.x,e.z-player.z);
    const pileTop=FLOOR_Y+sz*.22;
    for(const v of e.vaporMeshes){
      const rise=(v.phase+e.vaporPhase*v.speed)%1;
      const fade=1-rise;
      v.sprite.visible=dist<16;
      v.sprite.position.set(e.x+v.xOff*sz*.4,pileTop+sz*(.15+rise*1.1),e.z);
      const vs=Math.max(.12,sz*v.sz*.65);
      v.sprite.scale.set(vs,vs*.55,1);
      v.sprite.material.opacity=Math.max(.08,fade*.55);
    }
  }
  e.corpseLife-=dt;
}

export function makeHPBar(){
  const c=document.createElement('canvas'); c.width=64; c.height=8;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#003300'; ctx.fillRect(0,0,64,8);
  ctx.fillStyle='#00ff44'; ctx.fillRect(1,1,62,6);
  const t=new THREE.CanvasTexture(c);
  const mat=new THREE.SpriteMaterial({map:t,depthWrite:false,transparent:true});
  const s=new THREE.Sprite(mat);
  s.scale.set(1.5,.2,1);
  s.userData.canvas=c;
  s.userData.ctx=ctx;
  return s;
}

export function updateHPBar(e){
  if(!e.hpBar) return;
  const pct=Math.max(0,e.hp/e.maxHp);
  const key=Math.floor(pct*24)+'|'+(e.mudded>0?1:0);
  const hy=e.sprite?.position.y??ENEMY_BASE_Y;
  e.hpBar.position.set(e.x,hy+enemyWorldH(e)*.42,e.z);
  if(e._hpKey===key) return;
  e._hpKey=key;
  const ctx=e.hpBar.userData.ctx;
  ctx.clearRect(0,0,64,8);
  ctx.fillStyle='#330000'; ctx.fillRect(0,0,64,8);
  ctx.fillStyle=e.mudded>0?'#8B5E3C':'#00ff44';
  ctx.fillRect(1,1,Math.floor(62*pct),6);
  e.hpBar.material.map.needsUpdate=true;
}

export function syncPrincessMud(p){
  if(!p||!p.sprite) return;
  const amt=p.mudded>0?Math.min(1,p.mudded/2):0;
  if(!p._mudDirty&&p._lastMudAmt===amt&&!(p.hitFlash>0)) return;
  p._lastMudAmt=amt;
  p._mudDirty=false;
  applyMudToSprite(p.sprite,amt,p.mudSplats,p.hitFlash||0);
}

export function syncEnemyMud(e){
  const amt=Math.max(0,e.mudded||0);
  const sn=e.mudSplats?.length||0;
  const hf=Math.ceil((e.hitFlash||0)*20);
  if(!e._mudDirty&&e._mudVis===amt&&e._mudSn===sn&&e._mudHf===hf) return;
  e._mudVis=amt; e._mudSn=sn; e._mudHf=hf; e._mudDirty=false;
  applyMudToSprite(e.sprite,amt,e.mudSplats,e.hitFlash||0);
}

const eprojCoreGeo=new THREE.SphereGeometry(.1,5,4);
const eprojShellGeo=new THREE.SphereGeometry(.14,5,4);
const eprojCoreMat=new THREE.MeshBasicMaterial({color:0xf4faff,fog:true,depthWrite:false});
const eprojShellMat=new THREE.MeshBasicMaterial({color:0xa8cce8,transparent:true,opacity:.4,fog:true,depthWrite:false});
let eprojGlowTex=null, eprojGlowMat=null;
const eprojPool=[];
function getEprojGlowTex(){
  if(eprojGlowTex) return eprojGlowTex;
  const c=document.createElement('canvas'); c.width=64; c.height=64;
  const ctx=c.getContext('2d');
  const g=ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(235,248,255,.9)');
  g.addColorStop(.4,'rgba(170,210,255,.4)');
  g.addColorStop(1,'transparent');
  ctx.fillStyle=g; ctx.fillRect(0,0,64,64);
  eprojGlowTex=new THREE.CanvasTexture(c);
  return eprojGlowTex;
}

function getEprojGlowMat(){
  if(!eprojGlowMat){
    eprojGlowMat=new THREE.SpriteMaterial({map:getEprojGlowTex(),transparent:true,depthWrite:false,fog:true,opacity:.75});
  }
  return eprojGlowMat;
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

export function spawnEnemyProjectile(x,y,z,vx,vz,dmg,boss=false){
  const scl=boss?1.4:1;
  let p=eprojPool.pop();
  if(!p){
    const core=new THREE.Mesh(eprojCoreGeo,eprojCoreMat);
    const shell=new THREE.Mesh(eprojShellGeo,eprojShellMat);
    const glow=new THREE.Sprite(getEprojGlowMat());
    scene.add(core,shell,glow);
    p={mesh:core,shell,glow};
  }
  p.mesh.scale.setScalar(scl);
  p.shell.scale.setScalar(scl);
  p.glow.scale.set(.58*scl,.58*scl,1);
  p.mesh.visible=p.shell.visible=p.glow.visible=true;
  p.x=x; p.y=y; p.z=z; p.vx=vx; p.vz=vz;
  p.life=3; p.dmg=dmg; p.boss=boss; p.trailT=0; p.spin=Math.random()*6.28;
  return p;
}

export function removeEnemyProjectile(p){
  if(p.mesh) p.mesh.visible=false;
  if(p.shell) p.shell.visible=false;
  if(p.glow) p.glow.visible=false;
  eprojPool.push(p);
}

let stunStarTex=null;

function getStunStarTex(){
  if(stunStarTex) return stunStarTex;
  const c=document.createElement('canvas'); c.width=64; c.height=64;
  const ctx=c.getContext('2d');
  ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='bold 18px sans-serif';
  for(let i=0;i<4;i++){
    const a=i/4*Math.PI*2;
    ctx.fillStyle=i%2?'#ffee55':'#ffcc22';
    ctx.fillText('✦',32+Math.cos(a)*16,32+Math.sin(a)*16);
  }
  stunStarTex=new THREE.CanvasTexture(c);
  stunStarTex.magFilter=stunStarTex.minFilter=THREE.NearestFilter;
  return stunStarTex;
}

export function updateStunStar(e,dt){
  if(e.stunned<=0||e.dead){
    if(e.stunStar) e.stunStar.visible=false;
    return;
  }
  if(!e.stunStar){
    const mat=new THREE.SpriteMaterial({map:getStunStarTex(),transparent:true,depthWrite:false,fog:false});
    e.stunStar=new THREE.Sprite(mat);
    e.stunStar.scale.set(.55,.55,1);
    scene.add(e.stunStar);
  }
  e.stunStar.visible=true;
  const t=performance.now()*.001;
  e.stunStar.position.set(e.x,1.12+Math.sin(t*6)*.05,e.z);
  e.stunStar.material.rotation+=dt*5;
}

