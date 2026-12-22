import * as THREE from 'three';
import type { CarModel } from '../game/car';
import { ps1Material, useLand } from '../render/ps1';

/** One of the vehicles in the row. */
export interface PickerCar {
  /** The maker and the model, both invented. */
  maker: string;
  name: string;
  /** What it is: "compacto", "ônibus". */
  type: string;
  build(color: string): CarModel;
}

/** Radians per second each vehicle turns on its spot. */
const TURN = 0.45;
/** Room between the circles two neighbours turn in, m. */
const GAP = 0.5;

/**
 * The race's choice of car (owner, 21/12): every vehicle side by side, turning slowly, the view
 * sliding along the row to the chosen one. Drawn by the game's own renderer in place of the
 * world, so it has the same PS1 picture; built the first time it opens.
 */
export class CarPicker {
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  private row: { scene: THREE.Scene; spots: { root: THREE.Object3D; color: string; x: number; reach: number; roof: number }[] } | null = null;
  /** Where the view is along the row, how much it takes in and how high it looks, all easing. */
  private at: { x: number; reach: number; roof: number } | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly cars: readonly PickerCar[],
  ) {}

  private build(color: string): NonNullable<CarPicker['row']> {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1d1f24');
    scene.add(new THREE.HemisphereLight('#dfe6f0', '#5a5248', 1.5));
    const sun = new THREE.DirectionalLight('#fff0d0', 2);
    sun.position.set(4, 7, 9);
    scene.add(sun);
    let x = 0;
    const spots = this.cars.map((car, n) => {
      const model = car.build(color);
      const reach = Math.hypot(model.length, model.width) / 2;
      if (n > 0) x += reach + GAP;
      model.root.position.set(x, 0, 0);
      // Each a little further round than the last, so the row does not turn as one.
      model.root.rotation.y = 0.6 + n * 0.5;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(reach, reach, 0.06, 28), ps1Material('#3a3d44'));
      disc.position.set(x, -0.03, 0);
      scene.add(model.root, disc);
      const spot = { root: model.root, color, x, reach, roof: model.roof };
      x += reach;
      return spot;
    });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(x + 120, 0.1, 80), ps1Material('#26282e'));
    floor.position.set(x / 2, -0.12, 0);
    scene.add(floor);
    return { scene, spots };
  }

  /** Another colour on one of them: built again, turned as it was. */
  private repaint(n: number, color: string): void {
    const { scene, spots } = this.row!;
    const spot = spots[n]!;
    const { root } = this.cars[n]!.build(color);
    root.position.copy(spot.root.position);
    root.rotation.y = spot.root.rotation.y;
    spot.root.removeFromParent();
    spot.root.traverse((part) => (part as Partial<THREE.Mesh>).geometry?.dispose());
    scene.add(root);
    spot.root = root;
    spot.color = color;
  }

  /** The chosen one in the middle, all in the given colour. */
  draw(dt: number, chosen: number, color: string, aspect: number): void {
    const { scene, spots } = (this.row ??= this.build(color));
    // The one looked at changes at once, the others one a frame, the nearest first.
    if (spots[chosen]!.color !== color) this.repaint(chosen, color);
    else {
      const stale = spots.map((_, n) => n).filter((n) => spots[n]!.color !== color);
      if (stale.length > 0) this.repaint(stale.reduce((a, b) => (Math.abs(b - chosen) < Math.abs(a - chosen) ? b : a)), color);
    }
    for (const spot of spots) spot.root.rotation.y += TURN * dt;
    const goal = spots[chosen]!;
    this.at ??= { x: goal.x, reach: goal.reach, roof: goal.roof };
    const ease = 1 - Math.exp(-7 * dt);
    this.at.x += (goal.x - this.at.x) * ease;
    this.at.reach += (goal.reach - this.at.reach) * ease;
    this.at.roof += (goal.roof - this.at.roof) * ease;
    const { x, reach, roof } = this.at;
    // The chosen one's circle takes under half the width, so the neighbours show at the sides;
    // on a narrow window it still keeps clear of the name below.
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const away = reach + Math.max((reach * 2.1) / (half * aspect), (roof * 1.9) / half);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(x, roof * 0.5 + away * 0.24, away);
    // Aimed below the car, which lifts it above the panel.
    this.camera.lookAt(x, roof * 0.5 - away * half * 0.24, 0);
    // Drawn apart from the world: not lifted by the land under the origin.
    useLand(false);
    this.renderer.render(scene, this.camera);
    useLand(true);
  }
}
