import * as THREE from 'three';
import { gameState as state } from '../core/state.js';
import { renderer } from '../engine/renderer.js';

export function makeTexCanvas(w,h,fn){const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;}

export function drawGiftBox(ctx,w,h,wrap,ribbon){
  ctx.fillStyle=wrap; ctx.fillRect(2,2,w-4,h-4);
  ctx.strokeStyle='#282018'; ctx.lineWidth=2; ctx.strokeRect(2,2,w-4,h-4);
  ctx.fillStyle=ribbon;
  ctx.fillRect(w/2-8,0,16,h);
  ctx.fillRect(0,h/2-8,w,16);
  ctx.beginPath(); ctx.ellipse(w/2-20,14,12,10,0,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(w/2+20,14,12,10,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#dc2020'; ctx.beginPath(); ctx.ellipse(w/2,20,10,8,0,0,Math.PI*2); ctx.fill();
}

export function drawIglooBlock(ctx,x,y,bw,bh){
  ctx.fillStyle='#2a5078'; ctx.strokeStyle='#1e3a5c'; ctx.lineWidth=1.5;
  ctx.beginPath();
  ctx.moveTo(x+2,y+bh-2);
  ctx.lineTo(x+2,y+5);
  ctx.arc(x+bw/2,y+5,bw/2-3,Math.PI,0);
  ctx.lineTo(x+bw-2,y+bh-2);
  ctx.closePath();
  ctx.fillStyle='#b8daf0'; ctx.fill(); ctx.stroke();
  ctx.fillStyle='rgba(235,248,255,.85)';
  ctx.beginPath();
  ctx.arc(x+bw/2,y+6,bw/3.2,Math.PI,0);
  ctx.fill();
  ctx.fillStyle='rgba(200,230,255,.5)';
  ctx.beginPath();
  ctx.ellipse(x+bw/2,y+bh*.65,bw*.22,bh*.18,0,0,Math.PI*2);
  ctx.fill();
}

export function drawIcyStone(ctx,w,h){
  ctx.fillStyle='#6a98c0'; ctx.fillRect(0,0,w,h);
  const bw=36,bh=22;
  for(let row=0;row<h/bh+1;row++){
    const off=row%2?bw/2:0;
    for(let col=-1;col<w/bw+2;col++){
      drawIglooBlock(ctx,col*bw+off+1,row*bh+1,bw-2,bh-2);
    }
  }
  const garRow=(y)=>{
    ctx.strokeStyle='#d0e4f8'; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(8,y+10,w-16,y+10,0,Math.PI); ctx.stroke();
    ['#ff2222','#00ff55','#ffee00','#3399ff','#ff44dd','#ff8800'].forEach((cl,i)=>{
      const gx=22+i*38;
      ctx.fillStyle='rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(gx,y+12,10,0,Math.PI*2); ctx.fill();
      ctx.fillStyle=cl; ctx.beginPath(); ctx.arc(gx,y+12,7,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(gx-2,y+10,3,0,Math.PI*2); ctx.fill();
    });
  };
  garRow(10); garRow(h-30);
}

export const stoneTex = makeTexCanvas(256,256,(ctx,w,h)=>{drawIcyStone(ctx,w,h);});

export const windowTex = makeTexCanvas(256,256,(ctx,w,h)=>{
  drawIcyStone(ctx,w,h);
  const cx=w/2, cy=h/2+4;
  const g=ctx.createRadialGradient(cx,cy,8,cx,cy,90);
  g.addColorStop(0,'rgba(255,160,50,.98)'); g.addColorStop(.4,'rgba(255,120,30,.75)'); g.addColorStop(1,'rgba(255,80,10,0)');
  ctx.fillStyle=g; ctx.fillRect(40,40,w-80,h-80);
  ctx.fillStyle='#4a3020'; ctx.fillRect(42,48,w-84,h-68);
  ctx.fillStyle='#ffd878'; ctx.fillRect(56,62,w-112,h-96);
  ctx.fillStyle='#4a3020'; ctx.fillRect(cx-3,62,6,h-96); ctx.fillRect(56,cy-3,w-112,6);
  ctx.strokeStyle='#1a7838'; ctx.lineWidth=6; ctx.beginPath(); ctx.arc(cx,cy,w/2-24,0,Math.PI*2); ctx.stroke();
  ctx.fillStyle='#f5faff'; ctx.fillRect(48,h-32,w-96,14);
});

const iceBaseC = document.createElement('canvas'); iceBaseC.width = iceBaseC.height = 256;
const iceBaseCtx = iceBaseC.getContext('2d');
iceBaseCtx.fillStyle = '#6aa0c8'; iceBaseCtx.fillRect(0, 0, 256, 256);
for (let iy = 0; iy < 256; iy += 28) {
  for (let ix = 0; ix < 256; ix += 28) {
    const s = 205 + Math.random() * 40;
    iceBaseCtx.fillStyle = `rgb(${s - 25 | 0},${s + 15 | 0},${Math.min(255, s + 55) | 0})`;
    iceBaseCtx.fillRect(ix + 1, iy + 1, 25, 25);
    iceBaseCtx.strokeStyle = '#e8f8ff'; iceBaseCtx.lineWidth = 1;
    iceBaseCtx.strokeRect(ix + 1, iy + 1, 25, 25);
    iceBaseCtx.strokeStyle = '#f8fcff'; iceBaseCtx.beginPath();
    iceBaseCtx.moveTo(ix + 4, iy + 4); iceBaseCtx.lineTo(ix + 20, iy + 14); iceBaseCtx.stroke();
  }
}
for (let i = 0; i < 6; i++) {
  const x = 20 + i * 40;
  iceBaseCtx.fillStyle = '#e8f4ff'; iceBaseCtx.beginPath();
  iceBaseCtx.moveTo(x, 0); iceBaseCtx.lineTo(x + 8, 0);
  iceBaseCtx.lineTo(x + 4, 14 + Math.random() * 10); iceBaseCtx.closePath(); iceBaseCtx.fill();
}
export const iceTex = makeTexCanvas(256, 256, (ctx) => { ctx.drawImage(iceBaseC, 0, 0); });

export const pillarTex = makeTexCanvas(128,256,(ctx,w,h)=>{
  drawGiftBox(ctx,w,h,'#207838','#cc1122');
  ctx.strokeStyle='#60c878'; ctx.lineWidth=3;
  ctx.beginPath(); ctx.moveTo(8,16); ctx.lineTo(20,40); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(w-12,h-16); ctx.lineTo(w-24,h-40); ctx.stroke();
});

export const floorTex = makeTexCanvas(256,256,(ctx,w,h)=>{
  for(let y=0;y<h;y+=6){
    const wave=6*Math.sin(y*.42);
    const shade=170+state.wave+Math.random()*12;
    ctx.fillStyle=`rgb(${shade-40|0},${shade-15|0},${shade+20|0})`;
    ctx.fillRect(0,y,w,6);
  }
  for(let i=0;i<28;i++){
    ctx.fillStyle='rgba(175,200,228,.55)';
    ctx.beginPath();
    ctx.ellipse(Math.random()*w,Math.random()*h,8+Math.random()*18,3+Math.random()*7,Math.random()*Math.PI,0,Math.PI*2);
    ctx.fill();
  }
  for(let i=0;i<20;i++){
    ctx.fillStyle='rgba(220,235,248,.7)';
    ctx.beginPath();
    ctx.ellipse(Math.random()*w,Math.random()*h,5+Math.random()*12,2+Math.random()*5,0,0,Math.PI*2);
    ctx.fill();
  }
});

const iceFloorBaseC = document.createElement('canvas'); iceFloorBaseC.width = iceFloorBaseC.height = 256;
const iceFloorBaseCtx = iceFloorBaseC.getContext('2d');
for (let y = 0; y < 256; y += 5) {
  const wave = 10 * Math.sin(y * 0.5) + 5 * Math.sin(y * 0.19);
  const b = 238 + Math.random() * 5;
  iceFloorBaseCtx.fillStyle = `rgb(${b - 10 | 0},${b - 5 | 0},${b + 20 | 0})`;
  iceFloorBaseCtx.fillRect(0, y, 256, 5);
}
for (let i = 0; i < 42; i++) {
  iceFloorBaseCtx.fillStyle = `rgba(255,255,255,${0.45 + Math.random() * 0.45})`;
  iceFloorBaseCtx.beginPath();
  iceFloorBaseCtx.ellipse(Math.random() * 256, Math.random() * 256, 5 + Math.random() * 16, 2 + Math.random() * 6, Math.random() * Math.PI, 0, Math.PI * 2);
  iceFloorBaseCtx.fill();
}
for (let i = 0; i < 18; i++) {
  iceFloorBaseCtx.fillStyle = 'rgba(220,240,255,.55)';
  iceFloorBaseCtx.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2);
}
export const iceFloorTex = makeTexCanvas(256, 256, (ctx) => { ctx.drawImage(iceFloorBaseC, 0, 0); });

let iceSparkleT = 0;
let iceSparkleAccum = 0;
const ICE_SPARKLE_INTERVAL = 1000 / 15; // ~15 Гц — достаточно для блеска, экономит CPU и релоад текстуры
function drawIceSparkle(ctx, w, h, t, cell, density, maxAlpha) {
  const thr = density * 65536;
  for (let iy = 0; iy < h; iy += cell) {
    for (let ix = 0; ix < w; ix += cell) {
      const hx = ((ix * 738561 + iy * 123457) * 2654435761) >>> 0;
      const h1 = ((hx >>> 16) ^ hx) & 0xffff;
      if (h1 < thr) {
        const br = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 6 + (ix - iy) * 0.13));
        const s = Math.max(2, 3 + Math.sin(t * 4 + ix) * 4);
        ctx.fillStyle = `rgba(255,255,255,${br * maxAlpha})`;
        ctx.fillRect(ix + (cell - s) * 0.5 | 0, iy + (cell - s) * 0.5 | 0, s, s);
      }
    }
  }
}
export function updateIceTextures(dt) {
  iceSparkleAccum += dt * 1000;
  if (iceSparkleAccum < ICE_SPARKLE_INTERVAL) return;
  iceSparkleAccum -= ICE_SPARKLE_INTERVAL;
  iceSparkleT += ICE_SPARKLE_INTERVAL / 1000;
  const c1 = iceTex.image; const ctx1 = c1.getContext('2d');
  ctx1.drawImage(iceBaseC, 0, 0);
  drawIceSparkle(ctx1, 256, 256, iceSparkleT, 24, 0.012, 0.9);
  iceTex.needsUpdate = true;
  const c2 = iceFloorTex.image; const ctx2 = c2.getContext('2d');
  ctx2.drawImage(iceFloorBaseC, 0, 0);
  drawIceSparkle(ctx2, 256, 256, iceSparkleT, 16, 0.009, 0.85);
  iceFloorTex.needsUpdate = true;
}

export function latLonToXY(lon,lat,w,h){
  return[((lon/(Math.PI*2))+.5)*w,(.5-lat/Math.PI)*h];
}

export function skyHash(i){
  let h=(i*2654435761|0)>>>0;
  h=((h>>16)^h)*0x45d9f3b>>>0;
  h=((h>>16)^h)*0x45d9f3b>>>0;
  return(h>>16)^h;
}

export function makeEquirectSkyCanvas(w=1024,h=512){
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  const ctx=c.getContext('2d');
  const bg=ctx.createLinearGradient(0,0,0,h);
  bg.addColorStop(0,'#101e48');
  bg.addColorStop(.4,'#0c1838');
  bg.addColorStop(.72,'#091428');
  bg.addColorStop(1,'#070f1e');
  ctx.fillStyle=bg;
  ctx.fillRect(0,0,w,h);
  const zen=ctx.createRadialGradient(w/2,0,0,w/2,0,h*.7);
  zen.addColorStop(0,'#1a2860aa');
  zen.addColorStop(.5,'#0e1c4088');
  zen.addColorStop(1,'transparent');
  ctx.fillStyle=zen;
  ctx.fillRect(0,0,w,h);
  for(let i=0;i<2500;i++){
    const x=skyHash(i)%w, y=skyHash(i+9999)%(h>>1);
    ctx.globalAlpha=.018+((skyHash(i*3)%100)/4000);
    ctx.fillStyle='#7090c8';
    ctx.fillRect(x,y,1,1);
  }
  const GOLDEN=Math.PI*(3-Math.sqrt(5));
  for(let i=0;i<1700;i++){
    const t=(i+.5)/1700;
    const lat=Math.asin(1-t*t);
    const lon=(GOLDEN*i)%(Math.PI*2)-Math.PI;
    const[px,py]=latLonToXY(lon,lat,w,h);
    const h1=skyHash(i), h2=skyHash(i+50000);
    const bright=h1%28<1;
    ctx.globalAlpha=bright?.88:.32+(h2%700)/900;
    const s=bright?2+(h1%2):1;
    ctx.fillStyle=h1%19===0?'#c8e0ff':(h1%31===0?'#fff4d8':'#ffffff');
    ctx.fillRect((px+w)%w,py,s,s);
    if(bright){
      ctx.globalAlpha=.1;
      ctx.fillStyle='#fff';
      ctx.beginPath();
      ctx.arc((px+w)%w+s*.5,py+s*.5,s*1.8,0,Math.PI*2);
      ctx.fill();
    }
  }
  ctx.globalAlpha=1;
  const moonLon=.68*Math.PI, moonLat=.62;
  const[mx,my]=latLonToXY(moonLon,moonLat,w,h);
  const mr=h*.1;
  const glow=ctx.createRadialGradient(mx,my,mr*.1,mx,my,mr*1.6);
  glow.addColorStop(0,'#fff4c8'); glow.addColorStop(.3,'#ffdd8866'); glow.addColorStop(1,'transparent');
  ctx.fillStyle=glow; ctx.beginPath(); ctx.arc(mx,my,mr*1.6,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#f2e6b8';
  ctx.beginPath(); ctx.arc(mx,my,mr,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#e0d0a0';
  ctx.beginPath(); ctx.arc(mx-mr*.26,my-mr*.1,mr*.18,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(mx+mr*.2,my+mr*.16,mr*.13,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#d8c890';
  ctx.beginPath(); ctx.arc(mx+mr*.06,my-mr*.28,mr*.08,0,Math.PI*2); ctx.fill();
  return c;
}


export function setupPixelTex(tex,repeat){
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.NearestFilter;
  tex.minFilter=THREE.NearestFilter;
  tex.colorSpace=THREE.SRGBColorSpace;
  if(repeat) tex.repeat.set(repeat[0],repeat[1]);
  return tex;
}

export function setupSpriteTex(tex){
  tex.wrapS=tex.wrapT=THREE.ClampToEdgeWrapping;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.colorSpace=THREE.SRGBColorSpace;
  return tex;
}

export function setupWallTex(tex){
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.anisotropy=Math.min(4, renderer.capabilities.getMaxAnisotropy());
  tex.colorSpace=THREE.SRGBColorSpace;
  return tex;
}

export function canvasFromImage(img){
  const c=document.createElement('canvas');
  c.width=img.width; c.height=img.height;
  c.getContext('2d').drawImage(img,0,0);
  return c;
}
