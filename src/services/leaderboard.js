// ── LEADERBOARD DATA LAYER (localStorage + stats.php) ────────
import { storageGet, storageSet, storageGetJSON, storageSetJSON } from './storage.js';

// ── HIGH SCORES (local, per difficulty) ───────────────────────
const HS_KEY='dcx3d_highscores_v1';
export function loadHighscores(){
  return storageGetJSON(HS_KEY,{})||{};
}
export function saveHighscore(diffKey,rec){
  try{
    const all=loadHighscores();
    const prev=all[diffKey]||{score:0,wave:0,time:0,kills:0};
    const better=(rec.score>prev.score);
    if(better) all[diffKey]=rec;
    storageSetJSON(HS_KEY,all);
    return better;
  }catch(e){ return false; }
}

// ── ONLINE LEADERBOARD (PHP + SQLite backend) ─────────────────
export const LB={
  url:'stats.php',
  nameKey:'dcx3d_name',
  localKey:'dcx3d_localboard_v1',
  enabled:true,
};
export function lbGetName(){
  return storageGet(LB.nameKey)||'';
}
export function lbSetName(n){
  storageSet(LB.nameKey,(n||'').slice(0,16));
}
export function lbLocalLoad(){
  const d=storageGetJSON(LB.localKey,{})||{};
  return {easy:Array.isArray(d.easy)?d.easy:[],normal:Array.isArray(d.normal)?d.normal:[],hard:Array.isArray(d.hard)?d.hard:[]};
}
export function lbLocalInsert(rec){
  const data=lbLocalLoad();
  const diff=rec.diff||'normal';
  const row={
    name:rec.name,score:rec.score|0,wave:rec.wave|0,kills:rec.kills|0,
    acc:rec.acc|0,combo:rec.combo|0,time:rec.time|0,won:rec.won?1:0,
    ts:(Date.now()/1000)|0,
  };
  const arr=(data[diff]||[]).concat(row);
  arr.sort((a,b)=>b.score-a.score||a.ts-b.ts);
  data[diff]=arr.slice(0,20);
  storageSetJSON(LB.localKey,data);
  // Ищем нашу запись по всем полям; защита от -1 (не найдено)
  let rank=data[diff].findIndex(r=>r.ts===row.ts&&r.name===row.name&&r.score===row.score);
  if(rank<0) rank=data[diff].length; // fallback: в конец
  rank=rank+1;
  return {ok:true,rank,rows:data[diff].slice(0,20),local:true};
}
export async function lbSubmit(rec){
  if(!LB.enabled) return lbLocalInsert(rec);
  try{
    const res=await fetch(`${LB.url}?action=submit`,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(rec),
    });
    let j=null;
    try{ j=await res.json(); }catch(_){}
    if(res.status===429||(j&&j.err==='rate')) return {ok:false,err:'rate',status:429};
    if(j&&j.err==='sig') return {ok:false,err:'sig',status:res.status||403};
    if(res.ok&&j&&j.ok) return j;
  }catch(e){}
  return lbLocalInsert(rec);
}
export async function lbFetchTop(diff,limit=20){
  const localRows=()=> (lbLocalLoad()[diff]||[]).slice(0,limit);
  if(!LB.enabled) return {ok:true,rows:localRows(),local:true};
  try{
    const res=await fetch(`${LB.url}?action=top&diff=${encodeURIComponent(diff)}&limit=${limit}`);
    let j=null;
    try{ j=await res.json(); }catch(_){}
    if(res.ok&&j&&j.ok) return {ok:true,rows:j.rows||[]};
  }catch(e){}
  return {ok:true,rows:localRows(),local:true};
}
