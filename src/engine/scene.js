import * as THREE from 'three';
export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c2848);
scene.fog = new THREE.Fog(0x1a4880, 8, 40);

// Зональные палитры — единый источник цвета сцены (фон/туман/гемисвет).
// Меняются только существующие свойства сцены: 0 новых источников света/мешей/draw calls.
// Слои «пол/стены» красятся текстурами отдельно — здесь только свет/атмосфера.
const ZONE_PALETTES = {
  palace:   { bg:0x0c2848, fog:0x1a4880, hemi:0x6699cc }, // pmz<7  замокёрзший дворец
  barracks: { bg:0x10243a, fog:0x224166, hemi:0x7fb2e0 }, // pmz<14 ледяные казармы
  market:   { bg:0x1a2030, fog:0x4a3828, hemi:0xffb366 }, // pmz<21 рождественский рынок
  prison:   { bg:0x141c2a, fog:0x35556a, hemi:0x88aacc }, // pmz<28 тюрьма
  boss:     { bg:0x2a0d18, fog:0x6a1f2b, hemi:0xff6a44 }, // pmz>=28 камера босса
};

let _currentZone=null;
export function setZone(pmz){
  let key;
  if(pmz<7) key='palace';
  else if(pmz<14) key='barracks';
  else if(pmz<21) key='market';
  else if(pmz<28) key='prison';
  else key='boss';
  if(key===_currentZone) return false;
  _currentZone=key;
  const p=ZONE_PALETTES[key];
  scene.background.set(p.bg);
  scene.fog.color.set(p.fog);
  return true;
}
export function zoneNameByPmz(pmz){
  if(pmz<7) return '❄ Замёрзший дворец';
  if(pmz<14) return '🧊 Ледяные казармы';
  if(pmz<21) return '🎄 Рождественский рынок';
  if(pmz<28) return '⛓ Тюрьма Северного полюса';
  return '☠ Камера Мега-Санты';
}
export function resetZone(){ _currentZone=null; }
