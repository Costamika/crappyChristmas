import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import { isMobileDevice, maxDPR, viewSize } from './viewport.js';
import { scene } from './scene.js';
import { camera } from './camera.js';

export const renderer = new THREE.WebGLRenderer({canvas:document.getElementById('c'), antialias:false});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,maxDPR));
{
  const vs=viewSize();
  renderer.setSize(vs.w, vs.h);
}
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;

export const postfx = { composer:null, bloomPass:null, crtPass:null, bloomEnabled:false, crtEnabled:false };

export function onResize(){
  const vs=viewSize();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,maxDPR));
  renderer.setSize(vs.w, vs.h);
  camera.aspect = vs.w/vs.h;
  camera.updateProjectionMatrix();
  if(postfx.composer){
    postfx.composer.setPixelRatio(Math.min(window.devicePixelRatio,maxDPR));
    postfx.composer.setSize(vs.w, vs.h);
    updateCrtRes();
  }
}
let _resizeT=0;
export function onResizeDebounced(){ clearTimeout(_resizeT); _resizeT=setTimeout(onResize,80); }
window.addEventListener('resize', onResizeDebounced);
window.addEventListener('orientationchange', ()=>setTimeout(onResize,300));
if(window.visualViewport){
  visualViewport.addEventListener('resize', onResizeDebounced);
  visualViewport.addEventListener('scroll', ()=>{ window.scrollTo(0,0); });
}

let ctxLost=false;
let contextRestoredHandler=null;
export function setContextRestoredHandler(fn){ contextRestoredHandler=fn; }
renderer.domElement.addEventListener('webglcontextlost', e=>{
  e.preventDefault();
  ctxLost=true;
  renderer.setAnimationLoop(null);
},false);
renderer.domElement.addEventListener('webglcontextrestored', ()=>{
  ctxLost=false;
  onResize();
  if(contextRestoredHandler) contextRestoredHandler();
},false);

try{
  const savedBloom=localStorage.getItem('xmas3d_bloom');
  postfx.bloomEnabled = savedBloom!==null ? savedBloom==='1' : !isMobileDevice;
}catch(e){ postfx.bloomEnabled=!isMobileDevice; }
try{
  const savedCrt=localStorage.getItem('xmas3d_crt');
  postfx.crtEnabled = savedCrt!==null ? savedCrt==='1' : !isMobileDevice;
}catch(e){ postfx.crtEnabled=!isMobileDevice; }

const CRTShader={
  uniforms:{
    tDiffuse:{value:null},
    uRes:{value:new THREE.Vector2(1,1)},
    uTime:{value:0},
    uVignette:{value:1.0},
    uScanline:{value:1.0},
    uDither:{value:1.0},
  },
  vertexShader:`varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader:`
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uTime, uVignette, uScanline, uDither;
    float rand(vec2 c){ return fract(sin(dot(c,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec3 col=texture2D(tDiffuse,vUv).rgb;
      float sl=sin(vUv.y*uRes.y*3.14159)*0.5+0.5;
      col*=1.0-uScanline*0.10*sl;
      col*=1.0-uScanline*0.03*sin(uTime*8.0+vUv.y*120.0);
      vec2 d=vUv-0.5;
      float vig=smoothstep(0.85,0.35,dot(d,d)*2.2);
      col*=mix(1.0,vig,uVignette*0.9);
      float dz=(rand(vUv*uRes+uTime)-0.5)*uDither*(1.0/128.0);
      col+=dz;
      gl_FragColor=vec4(col,1.0);
    }
  `,
};

export function initComposer(){
  try{
    postfx.composer=new EffectComposer(renderer);
    postfx.composer.addPass(new RenderPass(scene,camera));
    const res=new THREE.Vector2(window.innerWidth,window.innerHeight);
    postfx.bloomPass=new UnrealBloomPass(res, 0.55, 0.5, 0.82);
    postfx.composer.addPass(postfx.bloomPass);
    postfx.composer.addPass(new OutputPass());
    postfx.crtPass=new ShaderPass(CRTShader);
    postfx.composer.addPass(postfx.crtPass);
    postfx.composer.setPixelRatio(Math.min(window.devicePixelRatio,maxDPR));
    postfx.composer.setSize(window.innerWidth,window.innerHeight);
    updateCrtRes();
  }catch(e){ postfx.composer=null; postfx.bloomPass=null; postfx.crtPass=null; postfx.bloomEnabled=false; postfx.crtEnabled=false; }
}
export function updateCrtRes(){
  if(!postfx.crtPass) return;
  const dpr=Math.min(window.devicePixelRatio,maxDPR);
  postfx.crtPass.uniforms.uRes.value.set(window.innerWidth*dpr,window.innerHeight*dpr);
}
export function anyPostFx(){ return (postfx.bloomEnabled||postfx.crtEnabled)&&!!postfx.composer; }
