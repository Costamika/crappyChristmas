export const isMobileDevice=/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
export const isTouchUI=isMobileDevice||((navigator.maxTouchPoints||0)>1 && window.matchMedia('(pointer: coarse), (hover: none)').matches)||window.matchMedia('(hover: none) and (pointer: coarse)').matches;
if(isTouchUI) document.documentElement.classList.add('touch-ui');
if(window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone) document.documentElement.classList.add('standalone');
export const maxDPR=isMobileDevice?1.0:1.5;
export function viewSize(){
  const vv=window.visualViewport;
  return {
    w:Math.max(1,Math.round((vv&&vv.width)||window.innerWidth)),
    h:Math.max(1,Math.round((vv&&vv.height)||window.innerHeight))
  };
}
