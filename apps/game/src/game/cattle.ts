import * as THREE from 'three';
import { ps1Material } from '../render/ps1';

export const COW_MASS = 450;
export const COW_RADIUS = 0.85;

/** A cow of the boiada crossing the road: slow, heavy, in no hurry. */
export class Cow {
  readonly mesh: THREE.Group;
  x: number;
  z: number;
  heading: number;
  /** A shove from a vehicle, m/s, dying away. */
  vx = 0;
  vz = 0;
  target: { x: number; z: number } | null = null;
  /** Knocked over by a vehicle: the mesh became a piece of debris. */
  down = false;
  private phase = Math.random() * 6;
  private readonly legs: THREE.Mesh[] = [];

  constructor(x: number, z: number, heading: number, spotted: boolean) {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.mesh = new THREE.Group();
    const hide = ps1Material(spotted ? '#efe9dc' : '#8a5a36');
    const patch = ps1Material(spotted ? '#2a2420' : '#6a4228');
    const part = (w: number, h: number, d: number, material: THREE.Material, px: number, py: number, pz: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(px, py, pz);
      this.mesh.add(mesh);
      return mesh;
    };
    part(0.75, 0.75, 1.7, hide, 0, 1.05, 0);
    part(0.5, 0.42, 0.62, patch, 0.14, 1.2, -0.2);
    part(0.5, 0.4, 0.5, patch, -0.14, 1.05, 0.42);
    // The hump, the neck, a head that narrows to the muzzle, ears, horns, eyes; the tail and the udder.
    part(0.34, 0.2, 0.42, hide, 0, 1.5, 0.55);
    part(0.36, 0.46, 0.5, hide, 0, 1.22, 0.98).rotation.x = -0.35;
    part(0.34, 0.36, 0.36, hide, 0, 1.42, 1.28);
    part(0.26, 0.24, 0.24, ps1Material('#c89a88'), 0, 1.33, 1.54);
    const horn = ps1Material('#d8d2c0');
    const dark = ps1Material('#14100e');
    for (const side of [-1, 1]) {
      part(0.2, 0.1, 0.05, patch, side * 0.26, 1.46, 1.16).rotation.z = side * -0.35;
      part(0.05, 0.2, 0.05, horn, side * 0.16, 1.67, 1.18).rotation.z = side * -0.45;
      part(0.02, 0.06, 0.06, dark, side * 0.175, 1.48, 1.36);
      part(0.03, 0.05, 0.02, dark, side * 0.07, 1.36, 1.665);
    }
    part(0.05, 0.7, 0.05, hide, 0, 1.0, -0.88);
    part(0.1, 0.18, 0.08, patch, 0, 0.6, -0.88);
    part(0.3, 0.14, 0.32, ps1Material('#d8a898'), 0, 0.64, -0.4);
    for (const [lx, lz] of [
      [-0.25, 0.6],
      [0.25, 0.6],
      [-0.25, -0.6],
      [0.25, -0.6],
    ] as const) {
      this.legs.push(part(0.15, 0.7, 0.15, patch, lx, 0.35, lz));
    }
    this.sync();
  }

  update(dt: number): void {
    if (this.down) return;
    let wantX = 0;
    let wantZ = 0;
    if (this.target) {
      const dx = this.target.x - this.x;
      const dz = this.target.z - this.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.6) this.target = null;
      else {
        wantX = (dx / distance) * 0.9;
        wantZ = (dz / distance) * 0.9;
      }
    }
    this.vx *= Math.exp(-3 * dt);
    this.vz *= Math.exp(-3 * dt);
    this.x += (wantX + this.vx) * dt;
    this.z += (wantZ + this.vz) * dt;
    const speed = Math.hypot(wantX, wantZ);
    if (speed > 0.1) {
      let turn = Math.atan2(wantX, wantZ) - this.heading;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      this.heading += turn * Math.min(1, dt * 3);
    }
    this.phase += speed * dt * 5;
    this.sync();
  }

  private sync(): void {
    this.mesh.position.set(this.x, 0, this.z);
    this.mesh.rotation.y = this.heading;
    const swing = Math.sin(this.phase) * 0.35;
    this.legs.forEach((leg, index) => {
      leg.rotation.x = index === 0 || index === 3 ? swing : -swing;
    });
  }
}
