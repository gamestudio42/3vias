import * as THREE from 'three';
import { onLand, ps1Material } from '../render/ps1';

/** How high it flies, m: under the camera (38 m), and off to one side of whoever it follows. */
const HIGH = 13;
const ASIDE = -8;
const FAST = 62;

/**
 * The police helicopter that backs up a special chase (owner, 22/12), "Gavião": it flies by itself,
 * over whoever runs, with a searchlight at night. The one the player pilots comes later.
 */
export class Helicopter {
  readonly root = new THREE.Group();
  private readonly rotor = new THREE.Group();
  private readonly tail = new THREE.Group();
  private readonly pool: THREE.Mesh;
  private readonly beacon: THREE.Mesh;
  private vx = 0;
  private vz = 0;
  /** Who it follows, a frame ago: how fast they go. */
  private last: { x: number; z: number } | null = null;
  private time = 0;
  /** Going home: gone once far enough. */
  leaving = false;

  constructor(
    private readonly scene: THREE.Scene,
    public x: number,
    public z: number,
    private heading: number,
  ) {
    const part = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, to: THREE.Object3D = this.root): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ps1Material(color));
      mesh.position.set(x, y, z);
      to.add(mesh);
      return mesh;
    };
    // The cabin, its glass nose, the boom and the fin: navy and white like the patrols.
    part(1.7, 1.5, 3.2, '#22305a', 0, 0, 0);
    part(1.72, 0.3, 3.22, '#f2efe6', 0, -0.1, 0);
    part(1.5, 1.0, 1.0, '#3e6270', 0, 0.05, 1.9);
    part(0.9, 0.5, 1.6, '#3a3f4a', 0, 0.95, -0.2);
    part(0.42, 0.42, 4.4, '#22305a', 0, 0.35, -3.7);
    part(0.12, 1.3, 0.8, '#f2efe6', 0, 0.9, -5.8);
    part(1.5, 0.1, 0.5, '#f2efe6', 0, 0.4, -5.2);
    for (const side of [-1, 1]) {
      part(0.12, 0.12, 3.4, '#8a8e92', side * 0.95, -1.25, 0.2);
      for (const along of [-0.8, 1]) part(0.08, 0.6, 0.08, '#8a8e92', side * 0.9, -0.95, along);
    }
    this.rotor.position.set(0, 1.4, -0.1);
    part(9.6, 0.06, 0.34, '#2a2c30', 0, 0, 0, this.rotor);
    part(0.34, 0.06, 9.6, '#2a2c30', 0, 0, 0, this.rotor);
    this.tail.position.set(0.25, 0.9, -5.9);
    part(0.05, 1.5, 0.16, '#2a2c30', 0, 0, 0, this.tail);
    this.root.add(this.rotor, this.tail);
    this.beacon = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.2, 0.25), onLand(new THREE.MeshBasicMaterial({ color: '#ff2020', fog: false })));
    this.beacon.position.set(0, -0.85, -0.4);
    this.root.add(this.beacon);
    // The searchlight, as the bright patch it makes on the road.
    this.pool = new THREE.Mesh(new THREE.CircleGeometry(6.5, 20).rotateX(-Math.PI / 2), onLand(new THREE.MeshBasicMaterial({ color: '#fff6d8', transparent: true, opacity: 0.32, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false })));
    this.pool.renderOrder = 5;
    scene.add(this.root, this.pool);
  }

  /** `over`: who it follows; null, it goes off the way it is heading. (The materials put everything on the land's own height.) */
  update(dt: number, over: { x: number; z: number; heading: number } | null, dark: boolean): void {
    this.time += dt;
    const to = over
      ? { x: over.x + Math.cos(over.heading) * ASIDE - Math.sin(over.heading) * 5, z: over.z - Math.sin(over.heading) * ASIDE - Math.cos(over.heading) * 5 }
      : { x: this.x + Math.sin(this.heading) * 80, z: this.z + Math.cos(this.heading) * 80 };
    const [dx, dz] = [to.x - this.x, to.z - this.z];
    const gap = Math.hypot(dx, dz);
    // Their own speed, and what closes the gap on top of it.
    const run = over && this.last && dt > 0 ? { x: (over.x - this.last.x) / dt, z: (over.z - this.last.z) / dt } : { x: 0, z: 0 };
    // (Another one to follow is a jump, not a speed.)
    if (Math.hypot(run.x, run.z) > FAST) run.x = run.z = 0;
    this.last = over && { x: over.x, z: over.z };
    let [wx, wz] = [run.x + dx * 0.9, run.z + dz * 0.9];
    const fast = Math.max(1, Math.hypot(wx, wz) / FAST);
    [wx, wz] = [wx / fast, wz / fast];
    const ease = Math.min(1, dt * 1.8);
    this.vx += (wx - this.vx) * ease;
    this.vz += (wz - this.vz) * ease;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const want = over && gap < 25 ? over.heading : Math.atan2(dx, dz);
    const turn = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
    this.heading += turn * Math.min(1, dt * 2);
    this.root.position.set(this.x, HIGH + Math.sin(this.time * 1.3) * 0.4, this.z);
    this.root.rotation.set(Math.min(0.3, Math.hypot(this.vx, this.vz) * 0.006), this.heading, -turn * 0.4, 'YXZ');
    this.rotor.rotation.y += dt * 31;
    this.tail.rotation.x += dt * 40;
    this.beacon.visible = Math.floor(this.time * 2.5) % 2 === 0;
    this.pool.visible = dark && !!over;
    if (over) this.pool.position.set(over.x, 0.3, over.z);
  }

  remove(): void {
    this.scene.remove(this.root, this.pool);
  }
}
