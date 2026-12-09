// ── HIGHSCORES + ONLINE LEADERBOARD ───────────────────────────
import { gameState as state } from '../core/state.js';
import { difficulty } from '../progression/difficulty.js';
import { runStats, runElapsed, fmtTime } from '../progression/scoring.js';

// ── PROGRESSION: HIGH SCORES ─────────────────────────────────
const HS_KEY='dcx3d_highscores_v1';
function loadHighscores(){
  try{ return JSON.parse(localStorage.getItem(HS_KEY))||{}; }catch(e){ return {}; }
}
function saveHighscore(diffKey,rec){
  try{
    const all=loadHighscores();
    const prev=all[diffKey]||{score:0,wave:0,time:0,kills:0};
    const better=(rec.score>prev.score);
    if(better) all[diffKey]=rec;
    localStorage.setItem(HS_KEY,JSON.stringify(all));
    return better;
  }catch(e){ return false; }
}
// ── ONLINE LEADERBOARD (PHP + SQLite backend) ─────────────────
const LB={
  url:'stats.php',
  nameKey:'dcx3d_name',
  localKey:'dcx3d_localboard_v1',
  enabled:true,
};
let lbSubmitToken=0;
export function bumpLbSubmitToken(){ lbSubmitToken++; }
function lbGetName(){
  try{ return localStorage.getItem(LB.nameKey)||''; }catch(e){ return ''; }
}
function lbSetName(n){
  try{ localStorage.setItem(LB.nameKey,(n||'').slice(0,16)); }catch(e){}
}
function lbLocalLoad(){
  try{
    const d=JSON.parse(localStorage.getItem(LB.localKey)||'{}');
    return {easy:Array.isArray(d.easy)?d.easy:[],normal:Array.isArray(d.normal)?d.normal:[],hard:Array.isArray(d.hard)?d.hard:[]};
  }catch(e){ return {easy:[],normal:[],hard:[]}; }
}
function lbLocalInsert(rec){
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
  try{ localStorage.setItem(LB.localKey,JSON.stringify(data)); }catch(e){}
  const rank=data[diff].findIndex(r=>r.ts===row.ts&&r.name===row.name&&r.score===row.score)+1;
  return {ok:true,rank,rows:data[diff].slice(0,20),local:true};
}
async function lbSubmit(rec){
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
async function lbFetchTop(diff,limit=20){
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

export function finishRun(won){
  const t=runElapsed();
  const acc=runStats.shots>0?Math.round(runStats.hits/runStats.shots*100):0;
  const rec={score:state.score,wave:state.wave,time:t,kills:runStats.kills,acc,maxCombo:runStats.maxCombo,won,diff:difficulty.key};
  const isRecord=saveHighscore(difficulty.key,rec);
  const st=document.getElementById('ol-stats');
  st.style.display='block';
  st.innerHTML=
    `☠ Убийств: <b>${runStats.kills}</b> &nbsp;·&nbsp; 🎯 Точность: <b>${acc}%</b><br>`+
    `💩 Макс. комбо: <b>×${runStats.maxCombo}</b> &nbsp;·&nbsp; ⏱ Время: <b>${fmtTime(t)}</b><br>`+
    `🩸 Урона получено: <b>${Math.round(runStats.damageTaken)}</b>`+
    (isRecord?`<br><span style="color:#2ec95a">🏆 НОВЫЙ РЕКОРД!</span>`:'');
  updateBestLabel();
  // Отправка в онлайн-таблицу рекордов (не блокирует UI)
  submitToLeaderboard({score:state.score,wave:Math.min(99,state.wave),kills:runStats.kills,acc,maxCombo:runStats.maxCombo,time:t,won},st,st.innerHTML);
}

async function submitToLeaderboard(r,statEl,baseHtml){
  if(!LB.enabled||r.score<=0) return;
  const submitId=++lbSubmitToken;
  const name=lbGetName()||'АНОН';
  const payload={
    diff:difficulty.key,name,
    score:Math.round(r.score),wave:Math.round(r.wave),kills:Math.round(r.kills),
    acc:Math.round(r.acc),combo:Math.round(r.maxCombo),time:Math.round(r.time),
    won:r.won?1:0,
  };
  const resp=await lbSubmit(payload);
  if(submitId!==lbSubmitToken) return; // устаревший ответ (новый финиш/рестарт)
  if(resp&&resp.ok){
    const rankTxt=resp.local
      ?(resp.rank>0?`💾 Локально: <b style="color:#ffdd66">#${resp.rank}</b>`:'💾 Сохранено на этом компьютере')
      :(resp.rank>0?`🌍 Место в мире: <b style="color:#ffdd66">#${resp.rank}</b>`:'🌍 Результат отправлен');
    statEl.innerHTML=baseHtml+`<br><span style="color:#7fd0ff">${rankTxt}</span>`;
  } else {
    const err=resp&&resp.err;
    const msg=err==='rate'?'⏳ Слишком часто — подожди пару секунд'
      :err==='sig'?'⚠ Ошибка подписи (секрет на сервере?)'
      :(resp&&resp.status===403)?'⚠ Сервер отклонил запрос (403)'
      :'⚠ Не удалось отправить онлайн';
    statEl.innerHTML=baseHtml+`<br><span style="color:#ffaa66">${msg}</span>`;
  }
}

export function updateBestLabel(){
  const el=document.getElementById('ol-best');
  if(!el) return;
  const all=loadHighscores();
  const rec=all[difficulty.key];
  if(rec&&rec.score>0){
    el.innerHTML=`🏆 Рекорд (${difficulty.label}): <b style="color:#ffdd66">${rec.score}</b> · волна ${rec.wave} · ${fmtTime(rec.time||0)}`;
  } else {
    el.innerHTML=`Рекордов на «${difficulty.label}» пока нет — стань первым!`;
  }
}

// ── LEADERBOARD UI (меню) ─────────────────────────────────────
(function initLeaderboardUI(){
  const nameInput=document.getElementById('ol-name');
  const toggle=document.getElementById('lb-toggle');
  const panel=document.getElementById('lb-panel');
  const list=document.getElementById('lb-list');
  const status=document.getElementById('lb-status');
  const tabs=[...document.querySelectorAll('.lb-tab')];
  if(!nameInput||!toggle||!panel) return;
  let lbDiff=difficulty.key, loadToken=0;

  nameInput.value=lbGetName();
  nameInput.addEventListener('input',()=>lbSetName(nameInput.value));

  function esc(s){ return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function setTab(d){
    lbDiff=d;
    tabs.forEach(t=>t.classList.toggle('sel',t.dataset.diff===d));
    loadBoard(d);
  }
  async function loadBoard(d){
    const my=++loadToken;
    list.innerHTML='';
    status.textContent='Загрузка…';
    const resp=await lbFetchTop(d,20);
    if(my!==loadToken) return; // пришёл ответ на устаревший запрос
    if(!resp||!resp.ok){
      const err=resp&&resp.err;
      status.textContent=err==='rate'?'⏳ Подожди и обнови'
        :(resp&&resp.status===403)?'⚠ Сервер отклонил (403 / .htaccess?)'
        :'⚠ Онлайн-таблица недоступна (нужен PHP-хостинг)';
      return;
    }
    const rows=resp.rows||[];
    if(resp.local) status.textContent=rows.length?'Офлайн-таблица (этот компьютер)':'Офлайн: пока пусто — стань первым!';
    else if(!rows.length){ status.textContent='Пока пусто — стань первым!'; return; }
    else status.textContent='';
    if(!rows.length) return;
    list.innerHTML=rows.map((r,i)=>{
      const cls=i===0?'lb-top1':i===1?'lb-top2':i===2?'lb-top3':'';
      const crown=r.won?' 👑':'';
      return `<div class="lb-row ${cls}"><span class="lb-rank">${i+1}</span>`+
        `<span class="lb-nm">${esc(r.name)}${crown}</span>`+
        `<span class="lb-sc">${r.score}<span class="lb-meta"> · в${r.wave} · ${fmtTime(r.time||0)}</span></span></div>`;
    }).join('');
  }
  toggle.addEventListener('click',()=>{
    const open=panel.style.display==='flex';
    panel.style.display=open?'none':'flex';
    toggle.textContent=open?'🌍 ТАБЛИЦА РЕКОРДОВ':'🌍 СКРЫТЬ ТАБЛИЦУ';
    if(!open) setTab(difficulty.key);
  });
  tabs.forEach(t=>t.addEventListener('click',()=>setTab(t.dataset.diff)));
  // Если панель открыта — синхронизируем вкладку с выбором сложности
  window.__lbSyncTab=(d)=>{ if(panel.style.display==='flex') setTab(d); };
})();
