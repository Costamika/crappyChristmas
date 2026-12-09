// ── DIFFICULTY ────────────────────────────────────────────────
export const DIFFICULTY={
  easy:  {key:'easy',  label:'ЛЕГКО', ehp:0.75, edmg:0.7,  espeed:0.9,  countMul:0.8, playerArmor:40, regenFloor:75},
  normal:{key:'normal',label:'НОРМА', ehp:1.0,  edmg:1.0,  espeed:1.0,  countMul:1.0, playerArmor:25, regenFloor:60},
  hard:  {key:'hard',  label:'АД',    ehp:1.35, edmg:1.35, espeed:1.12, countMul:1.25,playerArmor:15, regenFloor:45},
};
export let difficulty=DIFFICULTY.normal;
export function setDifficulty(key){
  difficulty=DIFFICULTY[key]||DIFFICULTY.normal;
  return difficulty;
}
