// ── MUSIC (процедурная, Web Audio) ────────────────────────────
// Атмосферный эмбиент в коридорах, боевой трек на волнах, тяжёлый на боссе.
// Всё через masterGain — mute и оверлеи глушат музыку заодно.
import { audio, audioVolume } from './audio.js';
import { gameState as state } from '../core/state.js';
import { aliveEnemyCount } from '../enemies/ai.js';

let musicGain=null, musicMode='none', musicTimer=null, musicStep=0, musicNextTime=0, musicCalmT=0;
const MUSIC_LOOKAHEAD=0.12, MUSIC_TICK=25;
const mtf=m=>440*Math.pow(2,(m-69)/12);
const MSCALE=[57,60,62,64,65,67,69,72]; // A-minor-ish

function initMusic(){
  if(!audio.ctx||musicGain) return;
  musicGain=audio.ctx.createGain();
  musicGain.gain.value=0.0001;
  musicGain.connect(audio.masterGain);
}
function musicTone(freq,t,dur,type,vol){
  if(!audio.ctx) return;
  const o=audio.ctx.createOscillator(),g=audio.ctx.createGain();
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
  if(!audio.ctx) return;
  const o=audio.ctx.createOscillator(),g=audio.ctx.createGain();
  o.type='sine'; o.frequency.value=freq;
  g.gain.setValueAtTime(0.0001,t);
  g.gain.linearRampToValueAtTime(vol,t+.006);
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g); g.connect(musicGain);
  o.start(t); o.stop(t+dur+.02);
}
function musicKick(t){
  if(!audio.ctx) return;
  const o=audio.ctx.createOscillator(),g=audio.ctx.createGain();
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
  if(!audio.ctx||musicMode==='none') return;
  const bpm=musicMode==='boss'?150:musicMode==='combat'?124:76;
  const sd=60/bpm/4;
  while(musicNextTime<audio.ctx.currentTime+MUSIC_LOOKAHEAD){
    scheduleMusicStep(musicStep,musicNextTime,sd);
    musicNextTime+=sd;
    musicStep=(musicStep+1)%32;
  }
}
export function startMusic(mode){
  if(!audio.ctx) return;
  initMusic();
  if(musicMode===mode&&musicTimer) return;
  musicMode=mode;
  const now=audio.ctx.currentTime;
  const target=(mode==='boss'?.4:mode==='combat'?.32:.24)*audioVolume.music;
  musicGain.gain.cancelScheduledValues(now);
  musicGain.gain.setValueAtTime(Math.max(0.0001,musicGain.gain.value),now);
  musicGain.gain.linearRampToValueAtTime(target,now+1.2);
  if(!musicTimer){
    musicNextTime=now+.1;
    musicTimer=setInterval(musicScheduler,MUSIC_TICK);
  }
}
export function stopMusic(){
  musicMode='none';
  if(musicGain){
    const now=audio.ctx.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setValueAtTime(Math.max(0.0001,musicGain.gain.value),now);
    musicGain.gain.linearRampToValueAtTime(0.0001,now+.7);
  }
  if(musicTimer){clearInterval(musicTimer);musicTimer=null;}
}
export function updateMusicState(dt){
  if(!audio.ctx||state.phase!=='play') return;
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
export function applyMusicVolume(){
  if(musicGain&&musicMode!=='none'&&audio.ctx){
    const now=audio.ctx.currentTime;
    const target=(musicMode==='boss'?.4:musicMode==='combat'?.32:.24)*audioVolume.music;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setValueAtTime(Math.max(0.0001,musicGain.gain.value),now);
    musicGain.gain.linearRampToValueAtTime(Math.max(0.0001,target),now+.2);
  }
}

// Сердцебиение при низком HP — независимо от музыки, через masterGain
let heartT=0;
export function resetHeartbeat(){ heartT=0; }
export function tickHeartbeat(dt,hp){
  heartT-=dt;
  if(heartT<=0){ musicHeartbeat(); heartT=hp<=12?.62:.9; }
}
function musicHeartbeat(){
  if(!audio.ctx) return;
  const t=audio.ctx.currentTime;
  const thump=(tt,v)=>{
    const o=audio.ctx.createOscillator(),g=audio.ctx.createGain();
    o.type='sine';
    o.frequency.setValueAtTime(80,tt);
    o.frequency.exponentialRampToValueAtTime(40,tt+.14);
    g.gain.setValueAtTime(v,tt);
    g.gain.exponentialRampToValueAtTime(0.0001,tt+.16);
    o.connect(g); g.connect(audio.masterGain);
    o.start(tt); o.stop(tt+.18);
  };
  thump(t,.5); thump(t+.22,.32);
}
