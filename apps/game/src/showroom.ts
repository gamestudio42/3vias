import * as THREE from 'three';
import { buildCar, type VehicleKind } from './game/car';
import { buildFigure, FIGURE_SCALE, UNIFORM } from './game/effects';

/**
 * Development page (pnpm dev → /showroom.html?k=patrol): one vehicle in the four
 * orthographic views of a blueprint (side, top, front, rear), to set the model
 * against the owner's references in docs/referencias/. Kinds: patrol, hatch,
 * sedan, van, suv, truck, bus, moto; and figura, an officer beside a civilian.
 */
const kind = (new URLSearchParams(location.search).get('k') ?? 'patrol') as VehicleKind;
const width = 1600;
const height = 900;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(width, height);
renderer.setClearColor('#ffffff');
renderer.autoClear = false;
document.body.style.margin = '0';
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight('#ffffff', '#888888', 2.2));
const sun = new THREE.DirectionalLight('#ffffff', 1.2);
sun.position.set(3, 6, 4);
scene.add(sun);
const people = (): { root: THREE.Group; length: number } => {
  const root = new THREE.Group();
  for (const [shirt, side] of [[UNIFORM, -1], ['#3a7a4a', 1]] as const) {
    const figure = buildFigure(shirt);
    figure.position.set(0, 0.75 * FIGURE_SCALE, side * 0.5);
    root.add(figure);
  }
  return { root, length: 1.6 };
};
const wrecker = (kind as string) === 'guincho';
const car =
  (kind as string) === 'figura'
    ? people()
    : wrecker
      ? buildCar({ kind: 'dually', color: '#22305a', tow: true })
      : buildCar({ kind, color: kind === 'patrol' || kind === 'policeMoto' ? '#22305a' : kind === 'dually' ? '#e3d6b4' : '#c23b2e', accent: '#f2efe6' });
scene.add(car.root);

const span = Math.max(car.length, 3) * 0.6;
const views: { eye: THREE.Vector3; up: THREE.Vector3; x: number; y: number; w: number; h: number; size: number }[] = [
  { eye: new THREE.Vector3(20, 1, 0), up: new THREE.Vector3(0, 1, 0), x: 0, y: height / 2, w: width * 0.6, h: height / 2, size: span },
  { eye: new THREE.Vector3(0, 20, 0), up: new THREE.Vector3(1, 0, 0), x: 0, y: 0, w: width * 0.6, h: height / 2, size: span },
  { eye: new THREE.Vector3(0, 1, 20), up: new THREE.Vector3(0, 1, 0), x: width * 0.6, y: height / 2, w: width * 0.2, h: height / 2, size: 1.4 },
  { eye: new THREE.Vector3(0, 1, -20), up: new THREE.Vector3(0, 1, 0), x: width * 0.8, y: height / 2, w: width * 0.2, h: height / 2, size: 1.4 },
];
renderer.setScissorTest(true);
const draw = (): void => views.forEach(drawView);
// The badges and names come from pictures, which arrive after the first drawing.
THREE.DefaultLoadingManager.onLoad = draw;
draw();
function drawView(view: (typeof views)[number]): void {
  const aspect = view.w / view.h;
  const camera = new THREE.OrthographicCamera(-view.size * aspect, view.size * aspect, view.size, -view.size, 0.1, 100);
  camera.up.copy(view.up);
  camera.position.copy(view.eye);
  camera.lookAt(0, view.eye.y === 20 ? 0 : 1, 0);
  renderer.setViewport(view.x, view.y, view.w, view.h);
  renderer.setScissor(view.x, view.y, view.w, view.h);
  renderer.render(scene, camera);
}
