// ── AUDIO CORE ────────────────────────────────────────────────
// Web Audio API: мгновенный старт, дешёвые одновременные звуки, надёжная разблокировка iOS.
// HTMLAudio — фолбэк, если Web Audio недоступен.
import { playSfx } from './sfx.js';

export const audio = { ok:false, ctx:null, masterGain:null };
export const audioVolume = { sfx:1.0, music:1.0 };
let userMuted=false, overlayMuted=false;

export function applyMuteState(){ if(audio.masterGain) audio.masterGain.gain.value=(userMuted||overlayMuted)?0:1; }
export function setAudioMuted(m){ overlayMuted=m; applyMuteState(); }
export function toggleUserMute(){
  userMuted=!userMuted;
  applyMuteState();
  const b=document.getElementById('mute-btn');
  if(b) b.textContent=userMuted?'🔇':'🔊';
}

export const SFX_FILES={shoot:'sounds/shoot.wav',hit:'sounds/hit.wav',kill:'sounds/kill.wav',reload:'sounds/reload.wav',hurt:'sounds/player_hit.wav',door:'sounds/door.wav',step:'sounds/step.wav',enemy_attack:'sounds/enemy_attack.wav',enemy_stomp:'sounds/enemy_stomp.wav'};
export const sfxBuffers={};
const sfxCache={};
export function getSfxCache(){ return sfxCache; }

function loadSfxBuffer(name){
  if(!audio.ctx) return;
  fetch(SFX_FILES[name]).then(r=>r.arrayBuffer())
    .then(b=>audio.ctx.decodeAudioData(b))
    .then(buf=>{sfxBuffers[name]=buf;})
    .catch(()=>{});
}

export function unlockAudio(){
  if(audio.ok){ if(audio.ctx&&audio.ctx.state==='suspended') audio.ctx.resume().catch(()=>{}); return; }
  audio.ok=true;
  try{
    const AC=window.AudioContext||window.webkitAudioContext;
    if(AC){
      audio.ctx=new AC();
      audio.masterGain=audio.ctx.createGain();
      audio.masterGain.gain.value=1;
      audio.masterGain.connect(audio.ctx.destination);
      for(const n in SFX_FILES) loadSfxBuffer(n);
      if(audio.ctx.state==='suspended') audio.ctx.resume().catch(()=>{});
    }
  }catch(e){ audio.ctx=null; }
  if(!audio.ctx) playSfx('step',.01);
}

document.body.addEventListener('pointerdown',unlockAudio,{passive:true});
