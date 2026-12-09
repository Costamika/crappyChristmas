// ── HIGHSCORES + ONLINE LEADERBOARD ───────────────────────────
import { gameState as state } from '../core/state.js';
import { difficulty } from '../progression/difficulty.js';
import { runStats, runElapsed, fmtTime } from '../progression/scoring.js';

import { loadHighscores, saveHighscore, lbGetName, lbSetName, lbSubmit, lbFetchTop, LB } from '../services/leaderboard.js';

let lbSubmitToken=0;
export function bumpLbSubmitToken(){ lbSubmitToken++; }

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
