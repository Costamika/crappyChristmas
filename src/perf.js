// Lightweight perf meter. Enabled with ?perf in URL; otherwise near-zero cost.
const enabled=typeof location!=='undefined'&&/[?&]perf\b/.test(location.search);
const N=60;
const frameBuf=new Float32Array(N), jsBuf=new Float32Array(N);
let idx=0, lastTs=0, t0=0, el=null, uiCD=0;
export const perf={enabled,fps:0,frameMs:0,jsMs:0};

if(enabled){
  el=document.createElement('div');
  el.id='perf';
  el.style.cssText='position:fixed;top:4px;left:50%;transform:translateX(-50%);z-index:9999;font:11px monospace;color:#0f0;background:#000a;padding:2px 6px;pointer-events:none';
  document.body.appendChild(el);
}

export function beginFrame(ts){
  if(!enabled) return;
  const n=ts||performance.now();
  if(lastTs) frameBuf[idx]=n-lastTs;
  lastTs=n;
  t0=performance.now();
}
export function endFrame(){
  if(!enabled) return;
  jsBuf[idx]=performance.now()-t0;
  idx=(idx+1)%N;
  if(--uiCD>0) return;
  uiCD=15;
  let f=0,j=0;
  for(let i=0;i<N;i++){f+=frameBuf[i];j+=jsBuf[i];}
  perf.frameMs=f/N; perf.jsMs=j/N; perf.fps=perf.frameMs>0?1000/perf.frameMs:0;
  el.textContent=`FPS ${perf.fps.toFixed(1)} | frame ${perf.frameMs.toFixed(2)}ms | js ${perf.jsMs.toFixed(2)}ms`;
}
export { beginFrame as perfBeginFrame, endFrame as perfEndFrame };
