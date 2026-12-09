export const ETYPES = {
  grunt: {hp:50,speed:3.5,r:.5,reward:10,dmg:15,meleeR:1.2,aggroRange:5.5,color:0xaaccff},
  carrot:{hp:30,speed:2.5,r:.4,reward:20,dmg:12,shootR:16,shootCool:2.2,color:0xffaa44},
  elf:   {hp:25,speed:5.5,r:.4,reward:25,dmg:10,meleeR:1.0,aggroRange:6,shootR:13,shootCool:1.7,dmg2:9,color:0x44aa44},
  elite: {hp:120,speed:2.2,r:.6,reward:40,dmg:25,meleeR:1.3,aggroRange:5,color:0x88ccff},
  boss:  {hp:600,speed:1.5,r:1.2,reward:200,dmg:35,shootR:24,shootCool:1.0,dmg2:22,color:0xff3300},
};

export const MAX_CORPSES = 6;
export const CORPSE_LIFE = 8;
export const CORPSE_FALL = .35;
export const POOP_GROW = .2;
export const ENEMY_WINDUP = .55;

export const COMBO_WINDOW = 8;

export const WAVE_COMP = {
  1:{grunt:4},
  2:{grunt:3,carrot:2,elf:2},
  3:{grunt:2,carrot:3,elf:5},
  4:{grunt:3,carrot:2,elf:3,elite:1},
};

export const WAVE_MSG = {
  1:'☃ ВОЛНА 1 — разминка',
  2:'☃ ВОЛНА 2 — стрелки с дистанции',
  3:'☃ ВОЛНА 3 — эльфийский налёт',
  4:'☃ ВОЛНА 4 — элита в строю',
};

export const WAVE_FAR_SPAWN = new Set(['carrot','elf']);

export const PERKS = [
  {id:'reload_speed',label:'⚡ Быстрая перезарядка',desc:'Время перезарядки −40%'},
  {id:'mud_slow',label:'🐌 Липкая грязь',desc:'Враги в грязи замедляются сильнее'},
  {id:'mud_aoe',label:'💥 Взрывная грязь',desc:'Попадание — всплеск вокруг цели'},
  {id:'hp_regen',label:'❤ Регенерация',desc:'+5 HP каждые 10 сек (до порога сложности)'},
  {id:'ammo_up',label:'💩 Большой бак',desc:'Магазин +4 заряда'},
  {id:'speed_boost',label:'🏃 Адреналин',desc:'Скорость движения +20%'},
];

// Вертикаль снежного пола (plane y=-0.5)
export const FLOOR_Y=-0.48;
export const MUD_COLORS=['#3a1a08','#4a2208','#5C3A1A','#6B3A1A','#8B5E3C','#7a4a20'];

// Грязевая бомба (F): сколько зарядов стоит
export const MUD_BOMB_COST=3;
