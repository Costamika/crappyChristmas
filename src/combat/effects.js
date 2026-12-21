// ── COMBAT FX (hit-stop, числа урона, трупы, пятна на стенах) ──
import * as THREE from 'three';
import { MAX_CORPSES, CORPSE_LIFE, CORPSE_FALL, POOP_GROW, FLOOR_Y } from '../config.js';
import { scene } from '../engine/scene.js';
import { camera } from '../engine/camera.js';
import { CS } from '../world/map.js';
import { player } from '../player/player.js';
import { enemies, clearSpawnFx } from '../enemies/enemy.js';

// ── FLOATING DAMAGE NUMBERS ───────────────────────────────────
const dmgNums=[];
const MAX_DMG_NUMS=24;
const _dmgNdc=new THREE.Vector3();
export function spawnDmgNumber(x,y,z,amount,crit,mudded=false){
  dmgNums.push({x,y,z,amount:Math.round(amount),life:0.85,maxLife:0.85,crit:!!crit,mudded:!!mudded,vy:34+Math.random()*10,dx:(Math.random()-.5)*24});
  if(dmgNums.length>MAX_DMG_NUMS) dmgNums.shift();
}
export function updateDmgNumbers(dt){
  for(let i=dmgNums.length-1;i>=0;i--){
    const d=dmgNums[i];
    d.life-=dt;
    if(d.life<=0) dmgNums.splice(i,1);
  }
}
export function clearDmgNumbers(){ dmgNums.length=0; }
export function dmgNumbersActive(){ return dmgNums.length>0; }
export function drawDmgNumbers(ctx,W,H){
  if(!dmgNums.length) return;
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
    ctx.fillStyle=d.crit?'#ffcc22':d.mudded?'#8B5E3C':'#fff2d8';
    const txt=d.crit?`${d.amount}!`:`${d.amount}`;
    ctx.strokeText(txt,sx,sy);
    ctx.fillText(txt,sx,sy);
  }
  ctx.restore();
}

// Hit-stop (кратковременное замедление времени для «сочности»)
let hitStopT=0;
export function triggerHitStop(dur){ hitStopT=Math.max(hitStopT,dur); }
export function applyHitStop(dt){
  if(hitStopT>0){ hitStopT-=dt; return dt*.25; }
  return dt;
}
export function clearHitStop(){ hitStopT=0; }

// ── CORPSES ───────────────────────────────────────────────────
const corpseBlobGeo=new THREE.SphereGeometry(1,6,5);
const corpseBlobMat=new THREE.MeshBasicMaterial({color:0x5c3a1a,depthWrite:false,fog:false});
const vaporMat=new THREE.SpriteMaterial({color:0x5ac83c,transparent:true,opacity:.35,depthWrite:false,fog:false});
const poopLumpGeo=new THREE.SphereGeometry(1,8,6);
const poopPartMats=[
  new THREE.MeshLambertMaterial({color:0x4a2208,fog:false}),
  new THREE.MeshLambertMaterial({color:0x5c3a1a,fog:false}),
  new THREE.MeshLambertMaterial({color:0x3a1a08,fog:false}),
];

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
  if(e.fallMesh){ scene.remove(e.fallMesh); e.fallMesh=null; }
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

// ── WALL SPLATS ───────────────────────────────────────────────
const wallSplats=[];
const wallSplatPool=[];
const MAX_WALL_SPLATS=60;
const wallSplatGeo=new THREE.PlaneGeometry(1,1);
const MUD_HEX=['#3a1a08','#4a2208','#5C3A1A','#6B3A1A','#8B5E3C'];

export function addWallSplats(hit){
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

export function updateWallSplats(dt){
  for(let i=wallSplats.length-1;i>=0;i--){
    const s=wallSplats[i];
    s.life-=dt;
    const mat=s.mat||s.mesh.material;
    mat.opacity=Math.max(0,s.life/s.maxLife*.88);
    if(s.life<=0){releaseWallSplat(s);wallSplats.splice(i,1);}
  }
}

export function clearWallSplats(){
  for(const s of wallSplats) releaseWallSplat(s);
  wallSplats.length=0;
}
