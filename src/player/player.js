// ── PLAYER (позиция, угол, HP, броня, патроны, перезарядка) ──
import { CS } from '../world/map.js';

export const player={
  x:16*CS+CS/2, z:19*CS+CS/2,
  angle:0, pitch:0,
  hp:100, maxHp:100,
  armor:25, maxArmor:25,
  speed:7, rotSpeed:2.2,
  bobPhase:0, bobY:0, bobAmp:0,
};

export const BASE_MAX_AMMO=8, BASE_RELOAD_TIME=1.5, BASE_PLAYER_SPEED=7;

// Изменяемое состояние боезапаса (MAX_AMMO и RELOAD_TIME меняются перками и сбросом забега)
export const ammoState={
  MAX_AMMO:BASE_MAX_AMMO,
  RELOAD_TIME:BASE_RELOAD_TIME,
  ammo:BASE_MAX_AMMO,
  reloading:false,
  reloadT:0,
};
