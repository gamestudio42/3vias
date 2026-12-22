import * as THREE from 'three';
import { buildCar, type VehicleKind } from './game/car';
import { Crew } from './game/crew';
import { buildFigure, FIGURE_SCALE, UNIFORM } from './game/effects';

/**
 * Development page (pnpm dev → /showroom.html?k=patrol): one vehicle in the four
 * orthographic views of a blueprint (side, top, front, rear), to set the model
 * against the owner's references in docs/referencias/. Kinds: patrol, hatch,
 * sedan, van, suv, truck, bus, moto; carroforte; figura, an officer beside a civilian;
 * and povo, a crowd. With &p=1, one large three-quarter view instead (&a= turns it, in degrees).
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
const crowd = (): { root: THREE.Group; length: number } => {
  const root = new THREE.Group();
  const shirts = ['#f2d24a', '#c23b2e', '#3a7a4a', '#f2efe6', '#4a6ea8', '#8a4a7a', '#d8782a', '#2b2b2e'];
  for (let n = 0; n < 24; n += 1) {
    const figure = buildFigure(n === 0 ? UNIFORM : shirts[n % shirts.length]!, { seed: `povo ${n}` });
    figure.position.set(((n % 8) - 3.5) * 1.1, 0.75 * FIGURE_SCALE, Math.floor(n / 8) * -1.6 + 1.6);
    root.add(figure);
  }
  return { root, length: 6 };
};
const wrecker = (kind as string) === 'guincho';
const car =
  (kind as string) === 'figura'
    ? people()
    : (kind as string) === 'povo'
    ? crowd()
    : wrecker
      ? buildCar({ kind: 'dually', color: '#22305a', tow: true })
      : (kind as string) === 'carroforte'
        ? buildCar({ kind: 'patrol', color: '#e6b422', armoured: true, number: '27' })
        : buildCar({ kind, number: '01', color: kind === 'patrol' || kind === 'policeMoto' ? '#22305a' : kind === 'dually' ? '#e3d6b4' : '#c23b2e', accent: '#f2efe6' });
scene.add(car.root);
// &gente=1: with its people in (game/crew.ts); &tomba=1 as a hard frontal hit leaves them after `tomba` seconds.
if ('seats' in car && new URLSearchParams(location.search).has('gente')) {
  const shirts = ['#f2d24a', '#e85a3a', '#f4f1e8', '#5aa8e8', '#e88ac0', '#3a7a4a', '#4a6ea8'];
  const crew = new Crew(car, car.seats.map((_, seat) => ({ seat, shirt: kind === 'patrol' ? UNIFORM : shirts[seat % shirts.length]!, seed: `passageiro ${seat}`, belt: seat === 0 })));
  const wait = Number(new URLSearchParams(location.search).get('tomba') ?? 0);
  crew.update(0.01, 0, 0, true);
  if (wait) {
    crew.jolt(11, 2);
    for (let t = 0; t < wait; t += 0.01) crew.update(0.01, 0, 0, true);
  }
}

const span = Math.max(car.length, 3) * 0.6;
const views: { eye: THREE.Vector3; up: THREE.Vector3; x: number; y: number; w: number; h: number; size: number }[] = [
  { eye: new THREE.Vector3(20, 1, 0), up: new THREE.Vector3(0, 1, 0), x: 0, y: height / 2, w: width * 0.6, h: height / 2, size: span },
  { eye: new THREE.Vector3(0, 20, 0), up: new THREE.Vector3(1, 0, 0), x: 0, y: 0, w: width * 0.6, h: height / 2, size: span },
  { eye: new THREE.Vector3(0, 1, 20), up: new THREE.Vector3(0, 1, 0), x: width * 0.6, y: height / 2, w: width * 0.2, h: height / 2, size: 1.4 },
  { eye: new THREE.Vector3(0, 1, -20), up: new THREE.Vector3(0, 1, 0), x: width * 0.8, y: height / 2, w: width * 0.2, h: height / 2, size: 1.4 },
];
renderer.setScissorTest(true);
const query = new URLSearchParams(location.search);
const large = (): void => {
  const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 100);
  const turn = (Number(query.get('a') ?? 35) * Math.PI) / 180;
  const away = car.length * 1.75 * Number(query.get('z') ?? 1);
  camera.position.set(Math.sin(turn) * away, 1.2 + away * 0.18, Math.cos(turn) * away);
  camera.lookAt(0, 1, 0);
  renderer.setClearColor('#b9c4c9');
  renderer.setViewport(0, 0, width, height);
  renderer.setScissor(0, 0, width, height);
  renderer.clear();
  renderer.render(scene, camera);
};
const draw = (): void => (query.has('p') ? large() : views.forEach(drawView));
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
