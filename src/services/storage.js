// ── SAFE localStorage ACCESS ─────────────────────────────────
export function storageGet(key){
  try{ return localStorage.getItem(key); }catch(e){ return null; }
}
export function storageSet(key,value){
  try{ localStorage.setItem(key,value); return true; }catch(e){ return false; }
}
export function storageGetJSON(key,fallback){
  try{
    const raw=localStorage.getItem(key);
    return raw?JSON.parse(raw):fallback;
  }catch(e){ return fallback; }
}
export function storageSetJSON(key,value){
  return storageSet(key,JSON.stringify(value));
}
