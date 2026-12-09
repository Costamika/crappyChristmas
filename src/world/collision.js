import { mapBlocked, worldToMap, cellFree, CS } from './map.js';

export function isWalkable(x,z,r=.35){return !mapBlockedR(x,z,r);}

export function findFloorSpot(px,pz,r=.5){
  const{mx,mz}=worldToMap(px,pz);
  for(let rad=0;rad<10;rad++){
    for(let dz=-rad;dz<=rad;dz++) for(let dx=-rad;dx<=rad;dx++){
      if(Math.abs(dx)!==rad&&Math.abs(dz)!==rad) continue;
      if(!cellFree(mx+dx,mz+dz)) continue;
      const wx=(mx+dx)*CS+CS/2, wz=(mz+dz)*CS+CS/2;
      if(!mapBlockedR(wx,wz,r)) return {x:wx,z:wz};
    }
  }
  return {x:16*CS+CS/2,z:16*CS+CS/2};
}

export function resolveSpawnPos(x,z,r){
  let sx=x+(Math.random()-.5)*1.0, sz=z+(Math.random()-.5)*1.0;
  if(!mapBlockedR(sx,sz,r)) return {x:sx,z:sz};
  return findFloorSpot(x,z,r);
}

// ── ENEMY MOVEMENT WITH SLIDING COLLISION ────────────────────
export function moveEnemy(e, dx, dz){
  const R=e.r*.7;
  // Try full move
  if(!mapBlockedR(e.x+dx, e.z+dz, R)){
    e.x+=dx; e.z+=dz; return;
  }
  // Slide along X
  if(!mapBlockedR(e.x+dx, e.z, R)){
    e.x+=dx; return;
  }
  // Slide along Z
  if(!mapBlockedR(e.x, e.z+dz, R)){
    e.z+=dz; return;
  }
  // Stuck in wall — snap to nearest free tile
  if(mapBlockedR(e.x,e.z,R)){
    const spot=findFloorSpot(e.x,e.z,R);
    e.x=spot.x; e.z=spot.z;
  }
}

export function mapBlockedR(x,z,R){
  if(mapBlocked(x,z)) return true;
  if(mapBlocked(x-R,z-R)) return true;
  if(mapBlocked(x+R,z-R)) return true;
  if(mapBlocked(x-R,z+R)) return true;
  if(mapBlocked(x+R,z+R)) return true;
  if(R>.35){
    if(mapBlocked(x,z-R)) return true;
    if(mapBlocked(x,z+R)) return true;
    if(mapBlocked(x-R,z)) return true;
    if(mapBlocked(x+R,z)) return true;
  }
  return false;
}
