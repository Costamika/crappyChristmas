import * as THREE from 'three';
import { viewSize } from './viewport.js';
export const camera = new THREE.PerspectiveCamera(85, viewSize().w/viewSize().h, 0.1, 120);
camera.position.set(16, 0.5, 16);
