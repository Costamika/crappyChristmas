// ── HAPTICS (мобильная вибрация) ──────────────────────────────
export function vibrate(ms){ try{ if(navigator.vibrate) navigator.vibrate(ms); }catch(e){} }
