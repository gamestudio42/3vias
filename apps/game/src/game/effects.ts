import * as THREE from 'three';
import { ps1Material, onLand } from '../render/ps1';

export { buildFigure, FIGURE_SCALE, RIG, UNIFORM, type Look } from './figure';

const SKIDS = 4000;
const SOFT = 500;
const GLOW = 500;

/** What a particle is: it sets colour, motion and how it grows. */
export type PuffKind = 'smoke' | 'dust' | 'engine' | 'fire' | 'spark' | 'glass';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  age: number;
  life: number;
  size: number;
  /** Grows as it lives (smoke) or shrinks (fire, sparks). */
  grows: boolean;
}

const COLORS: Record<PuffKind, readonly string[]> = {
  smoke: ['#c9c9c4', '#b8b8b2'],
  dust: ['#a08a62', '#8f7a55'],
  engine: ['#6a6a66', '#7d7d78', '#585854'],
  fire: ['#ff8a1e', '#ffb02e', '#ff5a10', '#ffd65a'],
  spark: ['#fff0a0', '#ffd24a', '#ffffff'],
  glass: ['#cfe6ee', '#a9cbd8', '#e8f4f8'],
};

/**
 * A pool of particles drawn as one InstancedMesh. Smoke and dust are lit and
 * fogged like the world; fire and sparks glow (unlit), so they read at night.
 */
class Pool {
  readonly mesh: THREE.InstancedMesh;
  private readonly state: Particle[] = [];
  private next = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scale = new THREE.Vector3();
  private readonly position = new THREE.Vector3();
  private readonly color = new THREE.Color();

  constructor(material: THREE.Material, size: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, size);
    this.mesh.frustumCulled = false;
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let index = 0; index < size; index += 1) {
      this.mesh.setMatrixAt(index, hidden);
      this.mesh.setColorAt(index, this.color.set('#ffffff'));
      this.state.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, gravity: 0, age: 1, life: 1, size: 0, grows: true });
    }
  }

  emit(particle: Omit<Particle, 'age'>, color: string): void {
    const index = this.next;
    this.next = (this.next + 1) % this.state.length;
    const state = this.state[index];
    if (!state) return;
    Object.assign(state, particle, { age: 0 });
    this.mesh.setColorAt(index, this.color.set(color));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    this.state.forEach((p, index) => {
      if (p.age >= p.life) return;
      p.age += dt;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05 && p.vy < 0) {
        p.y = 0.05;
        p.vy *= -0.3;
        p.vx *= 0.5;
        p.vz *= 0.5;
      }
      const t = Math.min(1, p.age / p.life);
      const s = p.age >= p.life ? 0 : p.grows ? p.size * (0.6 + t * 1.8) * (1 - t * t) : p.size * (1 - t);
      this.euler.set(index * 0.7 + p.age * 2, index, 0);
      this.quaternion.setFromEuler(this.euler);
      this.matrix.compose(this.position.set(p.x, p.y, p.z), this.quaternion, this.scale.set(s, s, s));
      this.mesh.setMatrixAt(index, this.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    for (const p of this.state) p.age = p.life;
  }
}

/**
 * Tyre marks on the road, and smoke, dust, engine smoke, fire and sparks. Marks
 * are a ring buffer of flat quads drawn as a flat layer over the paint.
 */
export class Effects {
  private readonly skids: THREE.InstancedMesh;
  private nextSkid = 0;
  private readonly soft: Pool;
  private readonly glow: Pool;
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3(1, 1, 1);
  private readonly stainScale = new THREE.Vector3(1, 1, 1);
  private readonly position = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene) {
    const mark = new THREE.PlaneGeometry(0.24, 0.55);
    mark.rotateX(-Math.PI / 2);
    const markMaterial = ps1Material('#ffffff');
    markMaterial.transparent = true;
    markMaterial.opacity = 0.55;
    markMaterial.depthWrite = false;
    this.skids = new THREE.InstancedMesh(mark, markMaterial, SKIDS);
    this.skids.renderOrder = -5;
    this.skids.frustumCulled = false;
    this.skids.count = 0;
    scene.add(this.skids);

    this.soft = new Pool(ps1Material('#ffffff'), SOFT);
    this.glow = new Pool(onLand(new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false })), GLOW);
    scene.add(this.soft.mesh, this.glow.mesh);
  }

  /** Lets another camera layer (the dash's miniature) see the smoke and the fire. */
  showOn(layer: number): void {
    this.soft.mesh.layers.enable(layer);
    this.glow.mesh.layers.enable(layer);
  }

  /** A tyre mark at a wheel's ground point, along the vehicle's heading. */
  skid(x: number, z: number, heading: number, dirt: boolean): void {
    const index = this.nextSkid;
    this.nextSkid = (this.nextSkid + 1) % SKIDS;
    this.quaternion.setFromAxisAngle(this.up, heading);
    this.matrix.compose(this.position.set(x, 0.06, z), this.quaternion, this.scale);
    this.skids.setMatrixAt(index, this.matrix);
    this.skids.setColorAt(index, this.color.set(dirt ? '#5a4632' : '#141414'));
    this.skids.count = Math.max(this.skids.count, index + 1);
    this.skids.instanceMatrix.needsUpdate = true;
    if (this.skids.instanceColor) this.skids.instanceColor.needsUpdate = true;
  }

  /** A dark patch of spilt fuel or oil on the road, `size` across (shares the tyre marks' budget). */
  stain(x: number, z: number, size: number): void {
    const index = this.nextSkid;
    this.nextSkid = (this.nextSkid + 1) % SKIDS;
    this.quaternion.setFromAxisAngle(this.up, Math.random() * Math.PI);
    this.matrix.compose(this.position.set(x, 0.061, z), this.quaternion, this.stainScale.set(size / 0.24, 1, size / 0.55));
    this.skids.setMatrixAt(index, this.matrix);
    this.skids.setColorAt(index, this.color.set('#1a1620'));
    this.skids.count = Math.max(this.skids.count, index + 1);
    this.skids.instanceMatrix.needsUpdate = true;
    if (this.skids.instanceColor) this.skids.instanceColor.needsUpdate = true;
  }

  /**
   * One particle at (x, y, z). `vx`, `vz` carry the vehicle's motion so smoke
   * and sparks trail behind it. `size` scales the puff.
   */
  puff(kind: PuffKind, x: number, y: number, z: number, vx = 0, vz = 0, size = 1): void {
    const colors = COLORS[kind];
    const color = colors[Math.floor(Math.random() * colors.length)] ?? '#ffffff';
    const jitter = (amount: number): number => (Math.random() - 0.5) * amount;
    switch (kind) {
      case 'spark':
        this.glow.emit(
          {
            x,
            y,
            z,
            vx: vx * 0.6 + jitter(8),
            vy: 1.5 + Math.random() * 4,
            vz: vz * 0.6 + jitter(8),
            gravity: 18,
            life: 0.25 + Math.random() * 0.35,
            size: 0.07 + Math.random() * 0.06,
            grows: false,
          },
          color,
        );
        return;
      case 'glass':
        // Shards: thrown forward and up, they fall, bounce and glint on the road.
        this.soft.emit(
          {
            x,
            y,
            z,
            vx: vx * 0.7 + jitter(5),
            vy: 1.5 + Math.random() * 3,
            vz: vz * 0.7 + jitter(5),
            gravity: 18,
            life: 1.4 + Math.random() * 1.2,
            size: 0.08 + Math.random() * 0.08,
            grows: false,
          },
          color,
        );
        return;
      case 'fire':
        this.glow.emit(
          {
            x: x + jitter(0.8),
            y,
            z: z + jitter(0.8),
            vx: vx * 0.3 + jitter(0.6),
            vy: 1.8 + Math.random() * 2.2,
            vz: vz * 0.3 + jitter(0.6),
            gravity: 0,
            life: 0.45 + Math.random() * 0.45,
            size: size * (0.7 + Math.random() * 0.6),
            grows: false,
          },
          color,
        );
        return;
      default: {
        const engine = kind === 'engine';
        this.soft.emit(
          {
            x: x + jitter(0.4),
            y,
            z: z + jitter(0.4),
            vx: vx * 0.2 + jitter(0.5),
            vy: (engine ? 2.6 : 0.6) + Math.random() * 0.8,
            vz: vz * 0.2 + jitter(0.5),
            gravity: 0,
            life: (engine ? 2.2 : 0.9) + Math.random() * 0.8,
            size: size * (engine ? 0.35 + Math.random() * 0.3 : 0.5 + Math.random() * 0.5),
            grows: true,
          },
          color,
        );
      }
    }
  }

  update(dt: number): void {
    this.soft.update(dt);
    this.glow.update(dt);
  }

  clear(): void {
    this.skids.count = 0;
    this.nextSkid = 0;
    this.soft.clear();
    this.glow.clear();
  }
}

/**
 * The same figure sitting astride a motorcycle: thighs forward along the tank, shins down
 * to the footpegs, arms reaching to the bars (forward is +z). The hips are at the bottom
 * of the torso, so the figure is placed with them on the seat.
 */
export function seatRider(figure: THREE.Group): void {
  const [, , armR, armL, legR, legL] = figure.children;
  for (const leg of [legR, legL]) {
    if (!leg) continue;
    leg.rotation.set(-1.35, 0, leg.position.x < 0 ? 0.12 : -0.12);
    (leg.userData.joint as THREE.Object3D | undefined)?.rotation.set(1.45, 0, 0);
  }
  for (const arm of [armR, armL]) {
    if (!arm) continue;
    // The hands on the grips: the arms nearly straight, down to the bars.
    arm.rotation.set(-0.98, 0, arm.position.x < 0 ? -0.02 : 0.02);
    (arm.userData.joint as THREE.Object3D | undefined)?.rotation.set(-0.06, 0, 0);
  }
  // Leaning a little over the tank, looking ahead.
  const [head] = figure.children;
  if (head) head.rotation.x = 0.15;
}

