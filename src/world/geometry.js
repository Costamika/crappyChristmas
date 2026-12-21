import * as THREE from 'three';
import { scene } from '../engine/scene.js';
import { camera } from '../engine/camera.js';
import { MW, MH, CS, ICE_ZONE_Z0, ICE_ZONE_ZLEN, ICE_ZONE_MZ0, ICE_ZONE_MZ1, tileRaw, tileIdx, mapAt,
         ELF_HOUSE_IDX, ELF_HOUSE_MX, ELF_HOUSE_MZ, ELF_HOUSE_ROOF_SCALE, elfHouseMeshes } from './map.js';
import { stoneTex, windowTex, iceTex, pillarTex, floorTex, iceFloorTex,
         makeTexCanvas, drawGiftBox, setupPixelTex, setupSpriteTex, setupWallTex } from './textures.js';

export const wallMats={
  1: new THREE.MeshLambertMaterial({map:stoneTex,color:0xdcecf8}),
  2: new THREE.MeshLambertMaterial({map:pillarTex,color:0xe8f4ff}),
  3: new THREE.MeshLambertMaterial({map:windowTex,emissiveMap:windowTex,color:0xffffff,emissive:new THREE.Color(0xff7722),emissiveIntensity:1.05}),
  4: new THREE.MeshLambertMaterial({map:iceTex,color:0xd0e8f8,emissiveMap:iceTex,emissive:new THREE.Color(0xffffff),emissiveIntensity:0}),
};
export const elfHouseWinMat=new THREE.MeshLambertMaterial({
  map:windowTex,emissiveMap:windowTex,
  color:0xfff4e0,emissive:new THREE.Color(0xffaa33),emissiveIntensity:1.65,
});
export const elfHouseDeco={bulbs:[],roof:null,ring:null};
export const floorMat = new THREE.MeshLambertMaterial({map:floorTex,color:0xdcecf8});
floorTex.repeat.set(MW,MH);
export const iceFloorMat = new THREE.MeshLambertMaterial({map:iceFloorTex,color:0xf8fcff,emissiveMap:iceFloorTex,emissive:new THREE.Color(0xffffff),emissiveIntensity:0});
iceFloorTex.repeat.set(MW,ICE_ZONE_MZ1-ICE_ZONE_MZ0);

let iceMoonT = 0;
export function updateIceEmissive(dt){
  iceMoonT += dt;
  const moonPulse = 0.2 + 0.5 * (0.5 + 0.5 * Math.sin(iceMoonT * 1.8));
  const intensity = 0.05 + moonPulse * 0.8;
  wallMats[4].emissiveIntensity = intensity;
  iceFloorMat.emissiveIntensity = intensity;
}
scene.background=new THREE.Color(0x0c2848);
const SKY_RADIUS=55;
const moonLat=.62, moonLon=.68*Math.PI;
const skyUniforms={
  uTime:{value:0},
  uMoonDir:{value:new THREE.Vector3(
    Math.cos(moonLat)*Math.sin(moonLon),
    Math.sin(moonLat),
    Math.cos(moonLat)*Math.cos(moonLon)
  ).normalize()},
};
const skyMat=new THREE.ShaderMaterial({
  uniforms:skyUniforms,
  side:THREE.BackSide,
  depthWrite:false,
  depthTest:true,
  fog:false,
  vertexShader:`
    varying vec3 vDir;
    void main(){
      vec4 wp=modelMatrix*vec4(position,1.0);
      vDir=normalize(wp.xyz-cameraPosition);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
    }`,
  fragmentShader:`
    uniform float uTime;
    uniform vec3 uMoonDir;
    varying vec3 vDir;
    float hash(vec3 p){
      return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);
    }
    float starCell(vec3 d,float scale,float thresh,float szMul,float gain){
      vec3 p=d*scale;
      vec3 id=floor(p);
      vec3 f=fract(p)-0.5;
      float b=0.0;
      for(int i=-1;i<=1;i++)
      for(int j=-1;j<=1;j++)
      for(int k=-1;k<=1;k++){
        vec3 cell=id+vec3(float(i),float(j),float(k));
        float h=hash(cell);
        if(h>thresh){
          vec3 o=vec3(hash(cell+1.3),hash(cell+4.1),hash(cell+7.2))-0.5;
          float dist=length(f-o-vec3(float(i),float(j),float(k)));
          float sz=(0.022+h*0.028)*szMul;
          float tw=0.6+0.4*sin(uTime*(1.0+h*6.0)+h*40.0);
          b+=smoothstep(sz,0.0,dist)*tw*gain*(0.45+h*0.55);
        }
      }
      return b;
    }
    float stars(vec3 d){
      float b=starCell(d,115.0,0.955,1.0,1.1);
      b+=starCell(d,80.0,0.88,0.65,0.55);
      b+=step(0.992,hash(floor(d*140.0)))*0.2;
      return b;
    }
    void main(){
      vec3 d=normalize(vDir);
      float up=d.y;
      vec3 zenith=vec3(0.04,0.10,0.34);
      vec3 horizon=vec3(0.10,0.22,0.48);
      vec3 col=mix(horizon,zenith,pow(max(up,0.0),0.55));
      col+=vec3(0.06,0.10,0.22)*pow(max(up,0.0),2.5);
      if(up>-0.02){
        float s=stars(d);
        col+=vec3(s*1.35)*vec3(0.92,0.95,1.0);
        float w=hash(floor(d*90.0));
        col+=vec3(s*w*0.1)*vec3(1.0,0.94,0.78);
      }
      float ang=acos(clamp(dot(d,uMoonDir),-1.0,1.0));
      float disk=smoothstep(0.1,0.075,ang);
      float glow=smoothstep(0.3,0.09,ang)*0.4;
      vec3 moon=vec3(0.95,0.86,0.58);
      col=mix(col,moon,disk);
      col+=moon*glow;
      gl_FragColor=vec4(col,1.0);
    }`,
});
const skySphere=new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS,40,28),skyMat);
skySphere.frustumCulled=false;
skySphere.renderOrder=-1000;
scene.add(skySphere);
let skyTime=0;
export function updateSky(dt){
  skySphere.position.copy(camera.position);
  skyTime+=dt;
  skyUniforms.uTime.value=skyTime;
}


export let assetsReady=false;
const ENEMY_TEX_PATH={elf:'textures/evilelf.png'};
const TEX_CACHE_V='5';
export const ENEMY_TEX={};
const texLoader=new THREE.TextureLoader();

let _texLoadPromise=null;
export function loadTextures(){
  if(_texLoadPromise) return _texLoadPromise;
  _texLoadPromise=(async()=>{
    try{
      const [wStone,wPillar,wWindow,wIce,wDoor,wGift,floor]=await Promise.all([
        texLoader.loadAsync('textures/wall_stone.png'),
        texLoader.loadAsync('textures/wall_pillar.png'),
        texLoader.loadAsync('textures/wall_window.png'),
        texLoader.loadAsync('textures/wall_ice.png'),
        texLoader.loadAsync('textures/wall_door.png'),
        texLoader.loadAsync('textures/wall_gift.png'),
        texLoader.loadAsync(`textures/floor_snow2.png?v=${TEX_CACHE_V}`),
      ]);
      setupWallTex(wStone); setupWallTex(wIce);
      setupPixelTex(wPillar); setupPixelTex(wWindow);
      setupPixelTex(wDoor); setupPixelTex(wGift);
      setupWallTex(floor);
      floor.repeat.set(MW,MH);
      doorMat.map=wDoor;
      wallMats[1].map=wStone;
      wallMats[2].map=wPillar;
      wallMats[3].map=wWindow;
      wallMats[1].color.set(0xb8d8f0);
      wallMats[2].color.set(0xe8f4ff);
      wallMats[3].emissiveMap=wWindow;
      wallMats[3].emissive=new THREE.Color(0xff7722);
      wallMats[3].emissiveIntensity=1.05;
      elfHouseWinMat.map=wWindow;
      elfHouseWinMat.emissiveMap=wWindow;
      wallMats[4].map=wIce;
      wallMats[4].emissiveMap=wIce;
      wallMats[4].color.set(0xa8d0f0);
      secretMat.map=wGift;
      secretMat.color.set(0xffffff);
      secretMat.emissive=new THREE.Color(0x332208);
      secretMat.emissiveIntensity=.25;
      floorMat.map=floor;
      floorMat.color.set(0xc8dcf0);
      const iceFloorMap=wIce.clone();
      setupWallTex(iceFloorMap);
      iceFloorMap.repeat.set(MW,ICE_ZONE_MZ1-ICE_ZONE_MZ0);
      iceFloorMat.map=iceFloorMap;
      iceFloorMat.emissiveMap=iceFloorMap;
      iceFloorMat.color.set(0xf8fcff);
      scene.fog.color.set(0x1a4880);
      for(const t of ['grunt','carrot','elf','elite','boss','princess']){
        const url=(ENEMY_TEX_PATH[t]||`textures/enemy_${t}.png`)+`?v=${TEX_CACHE_V}`;
        const raw=await texLoader.loadAsync(url);
        ENEMY_TEX[t]=(t==='elf'||t==='princess')?setupSpriteTex(raw):setupPixelTex(raw);
      }
      assetsReady=true;
    }catch(err){
      console.warn('textures/: PNG unavailable, procedural fallback',err);
      assetsReady=true;
    }
  })();
  return _texLoadPromise;
}
loadTextures();

// Floor (небо — skySphere, крутится при повороте героя)
const floorGeo = new THREE.PlaneGeometry(MW*CS,MH*CS);
const floor = new THREE.Mesh(floorGeo,floorMat);
floor.rotation.x=-Math.PI/2; floor.position.set(MW*CS/2,-0.5,MH*CS/2); scene.add(floor);
const iceFloorGeo = new THREE.PlaneGeometry(MW*CS,ICE_ZONE_ZLEN);
const iceFloor = new THREE.Mesh(iceFloorGeo,iceFloorMat);
iceFloor.rotation.x=-Math.PI/2;
iceFloor.position.set(MW*CS/2,-0.499,ICE_ZONE_Z0+ICE_ZONE_ZLEN/2);
scene.add(iceFloor);

// Walls, doors, secret panels
const giftTexCanvas=makeTexCanvas(64,64,(ctx,w,h)=>{drawGiftBox(ctx,w,h,'#c8a028','#cc1122');});
const doorTexCanvas=makeTexCanvas(64,64,(ctx,w,h)=>{
  ctx.fillStyle='#8c1818'; ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#6a1010'; ctx.fillRect(6,4,52,56);
  ctx.fillStyle='#c8a040'; ctx.fillRect(4,3,56,5); ctx.fillRect(4,h-7,56,5);
  ctx.strokeStyle='#1a6828'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(w/2,18,12,0,Math.PI*2); ctx.stroke();
  ctx.fillStyle='#cc2020'; ctx.beginPath(); ctx.arc(w/2,18,4,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#c8a040'; ctx.beginPath(); ctx.arc(50,32,4,0,Math.PI*2); ctx.fill();
});
setupPixelTex(doorTexCanvas);
const secretMat=new THREE.MeshLambertMaterial({map:giftTexCanvas,color:0xffffff,emissive:new THREE.Color(0x332208),emissiveIntensity:.25});
let doorMat=new THREE.MeshLambertMaterial({map:doorTexCanvas});
export const secretMeshes={}, doorMeshes={}, doorList=[];
const wallGeo=new THREE.BoxGeometry(CS,2,CS);
const wallBuckets={1:[],2:[],3:[],4:[]};
const _wallXform=new THREE.Matrix4();
for(let mz=0;mz<MH;mz++) for(let mx=0;mx<MW;mx++){
  const cell=tileRaw(mx,mz);
  if(cell===0) continue;
  const idx=tileIdx(mx,mz);
  const wx=mx*CS+CS/2, wz=mz*CS+CS/2;
  if(cell===5){
    const mesh=new THREE.Mesh(wallGeo,secretMat);
    mesh.position.set(wx,.5,wz);
    scene.add(mesh);
    secretMeshes[idx]=mesh;
    continue;
  }
  if(cell===6){
    const mesh=new THREE.Mesh(wallGeo,doorMat);
    mesh.position.set(wx,.5,wz);
    scene.add(mesh);
    doorMeshes[idx]=mesh;
    doorList.push({idx,mx,mz,wx,wz,mesh});
    continue;
  }
  if(cell===3&&ELF_HOUSE_IDX.has(idx)){
    const mesh=new THREE.Mesh(wallGeo,elfHouseWinMat);
    mesh.position.set(wx,.5,wz);
    scene.add(mesh);
    elfHouseMeshes[idx]=mesh;
    continue;
  }
  const t=(cell>=1&&cell<=4)?cell:1;
  wallBuckets[t].push(wx,wz);
}
for(const type of [1,2,3,4]){
  const coords=wallBuckets[type];
  const n=coords.length>>1;
  if(!n) continue;
  const im=new THREE.InstancedMesh(wallGeo,wallMats[type],n);
  for(let i=0;i<n;i++){
    _wallXform.makeTranslation(coords[i*2],.5,coords[i*2+1]);
    im.setMatrixAt(i,_wallXform);
  }
  im.instanceMatrix.needsUpdate=true;
  scene.add(im);
}

// Гирлянды на стенах (лампочки у потолка, со стороны коридора) — один InstancedMesh
const garlandColors=[0xff3333,0x33ff66,0xffee22,0x44aaff,0xff55cc,0xff9900];
const bulbGeo=new THREE.SphereGeometry(0.075,4,4);
export const garlandData=[]; // {x,y,z,baseColor:THREE.Color,phase}
let garlandIdx=0;
for(let mz=0;mz<MH;mz++) for(let mx=0;mx<MW;mx++){
  if(mapAt(mx,mz)!==1||(mx+mz)%4) continue;
  const wx=mx*CS+CS/2, wz=mz*CS+CS/2;
  const faces=[
    {dx:-1,dz:0, ox:-CS/2+0.06, oz:0, alongZ:true},
    {dx:1,dz:0, ox:CS/2-0.06, oz:0, alongZ:true},
    {dx:0,dz:-1, ox:0, oz:-CS/2+0.06, alongZ:false},
    {dx:0,dz:1, ox:0, oz:CS/2-0.06, alongZ:false},
  ];
  for(const f of faces){
    if(tileRaw(mx+f.dx,mz+f.dz)!==0) continue;
    const col=garlandColors[garlandIdx%garlandColors.length];
    garlandIdx++;
    garlandData.push({
      x:f.alongZ?wx+f.ox:wx, y:1.38, z:f.alongZ?wz:wz+f.oz,
      baseColor:new THREE.Color(col), phase:Math.random()*6.28
    });
  }
}
export const garlandMesh=new THREE.InstancedMesh(bulbGeo,new THREE.MeshBasicMaterial({color:0xffffff}),garlandData.length||1);
export const _garlandXform=new THREE.Matrix4();
export const _garlandColor=new THREE.Color();
if(garlandData.length){
  for(let i=0;i<garlandData.length;i++){
    const g=garlandData[i];
    _garlandXform.makeTranslation(g.x,g.y,g.z);
    garlandMesh.setMatrixAt(i,_garlandXform);
    garlandMesh.setColorAt(i,g.baseColor);
  }
  garlandMesh.instanceMatrix.needsUpdate=true;
  scene.add(garlandMesh);
}

// Декор эльфийского домика (рынок) — ярче обычных окон
{
  const hx=ELF_HOUSE_MX*CS+CS/2, hz=ELF_HOUSE_MZ*CS+CS/2;
  const roofC=document.createElement('canvas'); roofC.width=128; roofC.height=128;
  const rctx=roofC.getContext('2d');
  const rg=rctx.createRadialGradient(64,64,4,64,64,60);
  rg.addColorStop(0,'#ffdd66ff'); rg.addColorStop(.45,'#ff883366'); rg.addColorStop(1,'transparent');
  rctx.fillStyle=rg; rctx.beginPath(); rctx.arc(64,64,60,0,Math.PI*2); rctx.fill();
  rctx.font='bold 60px sans-serif'; rctx.textAlign='center'; rctx.textBaseline='middle';
  rctx.fillStyle='#fff8d0'; rctx.fillText('★',64,72);
  rctx.font='bold 28px sans-serif'; rctx.fillText('🧝',64,32);
  const roofTex=new THREE.CanvasTexture(roofC);
  roofTex.magFilter=roofTex.minFilter=THREE.NearestFilter;
  const roofSpr=new THREE.Sprite(new THREE.SpriteMaterial({map:roofTex,transparent:true,depthWrite:false,fog:false}));
  roofSpr.scale.set(ELF_HOUSE_ROOF_SCALE,ELF_HOUSE_ROOF_SCALE,1);
  roofSpr.position.set(hx,2.25,hz);
  scene.add(roofSpr);
  elfHouseDeco.roof=roofSpr;
  const ring=new THREE.Mesh(
    new THREE.RingGeometry(.5,.68,20),
    new THREE.MeshBasicMaterial({color:0xffbb44,transparent:true,opacity:.38,side:THREE.DoubleSide,depthWrite:false,fog:false})
  );
  ring.rotation.x=-Math.PI/2;
  ring.position.set(hx,-.47,hz);
  scene.add(ring);
  elfHouseDeco.ring=ring;
  const elfBulbCols=[0xff3333,0x33ff66,0xffee22,0xff55cc];
  [[0,-1],[0,1],[-1,0],[1,0]].forEach(([dx,dz],i)=>{
    const b=new THREE.Mesh(bulbGeo,new THREE.MeshBasicMaterial({color:elfBulbCols[i]}));
    b.position.set(hx+dx*CS*.82,1.44,hz+dz*CS*.82);
    b.userData={baseColor:new THREE.Color(elfBulbCols[i]),phase:Math.random()*6.28,baseScale:1.2};
    scene.add(b);
    elfHouseDeco.bulbs.push(b);
  });
}
