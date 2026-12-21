// ── SFX ───────────────────────────────────────────────────────
import { ETYPES } from '../config.js';
import { audio, audioVolume, SFX_FILES, sfxBuffers, getSfxCache } from './audio.js';

export const sfxCd={ step:0, door:0, laugh:0, approach:0 };

import { player } from '../player/player.js';

// «Стерео-направление» врага без PannerNode/listener: pan = sin(угол до врага - угол взгляда)
function panFor(ex,ez){
  if(!player) return 0;
  const dx=ex-player.x, dz=ez-player.z;
  const a=Math.atan2(dx,dz); // world: +x вправо от экрана, +z от камеры
  const pan=Math.sin(a-player.angle);
  return Math.max(-1,Math.min(1,pan));
}
// Спектральный «фильтр дальности/грязи»: далёкий или mudded враг звучит глуше.
function filterFor(dist,mudded){
  const d=Math.max(0,Math.min(1,(dist||0)/22));
  const hp=7000-d*6400; // 7000 → 600
  const m=(mudded>0)?0.35:1;
  return Math.max(500,hp*m);
}
function playSfxPos(name,vol,rate,dist,ex,ez,mudded){
  if(!audio.ok||!audio.ctx||!sfxBuffers[name]) return;
  if(audio.ctx.state==='suspended') audio.ctx.resume().catch(()=>{});
  const ctx=audio.ctx;
  const s=ctx.createBufferSource();
  s.buffer=sfxBuffers[name];
  s.playbackRate.value=rate;
  const g=ctx.createGain();
  g.gain.value=Math.min(1,vol*audioVolume.sfx);
  const pan=ctx.createStereoPanner();
  pan.pan.value=panFor(ex,ez);
  const lp=ctx.createBiquadFilter();
  lp.type='lowpass'; lp.frequency.value=filterFor(dist,mudded);
  s.connect(lp); lp.connect(pan); pan.connect(g); g.connect(audio.masterGain);
  s.start(0);
}

export function playSfx(name,vol=1,rate=1){
  if(!audio.ok) return;
  if(audio.ctx&&sfxBuffers[name]){
    if(audio.ctx.state==='suspended') audio.ctx.resume().catch(()=>{});
    const s=audio.ctx.createBufferSource();
    s.buffer=sfxBuffers[name];
    s.playbackRate.value=rate;
    const g=audio.ctx.createGain();
    g.gain.value=Math.min(1,vol*audioVolume.sfx);
    s.connect(g); g.connect(audio.masterGain);
    s.start(0);
    return;
  }
  if(audio.ctx) return; // Web Audio активен, но буфер ещё грузится — пропускаем
  const src=SFX_FILES[name]; if(!src) return;
  const cache=getSfxCache();
  if(!cache[name]){const a=new Audio(src);a.preload='auto';cache[name]=a;}
  const a=cache[name].cloneNode();
  a.volume=Math.min(1,vol);
  a.playbackRate=rate;
  a.play().catch(()=>{});
}

export function sfxShoot(){playSfx('shoot',.85);}
export function sfxHit(){playSfx('hit',.7);}
export function sfxKill(){playSfx('kill',.8);}
export function sfxReload(){playSfx('reload',.75);}
export function sfxHurt(){playSfx('hurt',.9);}
export function sfxStep(){playSfx('step',.85);}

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

export function sfxEnemyStomp(dist,type='grunt',ex=null,ez=null){
  const vol=enemyStompVolume(dist,type);
  if(vol<0.06) return;
  if(ex!=null&&ez!=null) playSfxPos('enemy_stomp',vol,.97+Math.random()*.06,dist,ex,ez,false);
  else playSfx('enemy_stomp',vol,.97+Math.random()*.06);
}
export function sfxEnemyAttack(gap=.7,ex=null,ez=null){
  if(!audio.ok) return;
  if(sfxCd.laugh>0) return;
  sfxCd.laugh=gap;
  if(ex!=null&&ez!=null) playSfxPos('enemy_attack',.9,.97+Math.random()*.05,Math.hypot(ex-player.x,ez-player.z)||0,ex,ez,false);
  else playSfx('enemy_attack',.9);
}
export function sfxEnemyApproach(vol=.4,gap=.35,ex=null,ez=null){
  if(!audio.ok) return;
  if(sfxCd.approach>0) return;
  sfxCd.approach=gap;
  const v=Math.max(.25,Math.min(.7,vol*.65));
  if(ex!=null&&ez!=null) playSfxPos('enemy_attack',v,.97+Math.random()*.05,Math.hypot(ex-player.x,ez-player.z)||0,ex,ez,false);
  else playSfx('enemy_attack',v);
}
export function sfxDoorOpen(vol=.75,ex=null,ez=null){
  if(!audio.ok||sfxCd.door>0) return;
  sfxCd.door=.35;
  if(ex!=null&&ez!=null) playSfxPos('door',vol,1,Math.hypot(ex-player.x,ez-player.z)||0,ex,ez,false);
  else playSfx('door',vol);
}

export function sfxMoonImpact(){
  if(!audio.ctx||!audio.masterGain) return;
  if(audio.ctx.state==='suspended') audio.ctx.resume().catch(()=>{});
  const ctx=audio.ctx, tt=ctx.currentTime;
  const g=ctx.createGain();
  g.gain.setValueAtTime(0.0001,tt);
  g.gain.exponentialRampToValueAtTime(1.0,tt+.02);
  g.gain.exponentialRampToValueAtTime(0.0001,tt+1.6);
  g.connect(audio.masterGain);
  // Низкочастотный бум — основа удара
  const o=ctx.createOscillator();
  o.type='sine';
  o.frequency.setValueAtTime(90,tt);
  o.frequency.exponentialRampToValueAtTime(28,tt+1.2);
  const o2=ctx.createOscillator();
  o2.type='sawtooth';
  o2.frequency.setValueAtTime(45,tt);
  o2.frequency.exponentialRampToValueAtTime(16,tt+1.4);
  const lp=ctx.createBiquadFilter();
  lp.type='lowpass'; lp.frequency.value=220; lp.Q.value=2;
  const g2=ctx.createGain(); g2.gain.value=.5;
  o.connect(lp); o2.connect(lp); lp.connect(g2); g2.connect(g);
  o.start(tt); o.stop(tt+1.7);
  o2.start(tt); o2.stop(tt+1.7);
  // Короткий верхний удар для ощущения удара о поверхность
  const o3=ctx.createOscillator();
  o3.type='square';
  o3.frequency.setValueAtTime(180,tt);
  o3.frequency.exponentialRampToValueAtTime(40,tt+.35);
  const g3=ctx.createGain();
  g3.gain.setValueAtTime(.5,tt);
  g3.gain.exponentialRampToValueAtTime(.0001,tt+.4);
  const lp3=ctx.createBiquadFilter();
  lp3.type='lowpass'; lp3.frequency.value=500;
  o3.connect(lp3); lp3.connect(g3); g3.connect(audio.masterGain);
  o3.start(tt); o3.stop(tt+.45);
}

export function sfxWarpIn(dist,ex=null,ez=null){
  if(!audio.ctx||!audio.masterGain) return;
  const ctx=audio.ctx;
  const tt=ctx.currentTime;
  const vol=Math.max(.05,.38*(1-Math.min(1,dist/18)));
  const g=ctx.createGain();
  g.gain.setValueAtTime(0.0001,tt);
  g.gain.linearRampToValueAtTime(vol,tt+.05);
  g.gain.exponentialRampToValueAtTime(0.0001,tt+.5);
  const pan=ctx.createStereoPanner();
  pan.pan.value=(ex!=null&&ez!=null)?panFor(ex,ez):0;
  const lp=ctx.createBiquadFilter();
  lp.type='lowpass'; lp.frequency.value=filterFor(dist,false);
  g.connect(audio.masterGain);
  const o=ctx.createOscillator();
  o.type='sawtooth';
  o.frequency.setValueAtTime(120,tt);
  o.frequency.exponentialRampToValueAtTime(900,tt+.35);
  const o2=ctx.createOscillator();
  o2.type='sine';
  o2.frequency.setValueAtTime(260,tt);
  o2.frequency.exponentialRampToValueAtTime(1500,tt+.32);
  o.connect(lp); o2.connect(lp); lp.connect(pan); pan.connect(g);
  o.start(tt); o.stop(tt+.52);
  o2.start(tt); o2.stop(tt+.52);
}
