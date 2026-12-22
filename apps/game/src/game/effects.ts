import * as THREE from 'three';
import { ps1Material, onLand } from '../render/ps1';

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
 * A low-poly person (no gore), PS1 style (owner, 21/12: "revisão pesada nos hominhos").
 * Boxes on a jointed rig: neck, shoulders, elbows, hips and knees, so a step bends the knee
 * and a swing bends the elbow. A small painted face (eyes, brows, mouth, sometimes a
 * moustache), and clothes with their seams, collar, buttons and pocket painted in grey that
 * the shirt's colour tints. Each person differs a little: skin, hair, build, belly.
 *
 * The figure's own first six children are, in order, the head, the torso, the right arm,
 * the left arm, the right leg and the left leg (the figure faces +z; its right is -x).
 * Arms and legs are pivots at the shoulder and hip; each holds `userData.joint`, the elbow
 * or knee pivot, and the arm's joint holds the hand (`userData.hand`) where a gun goes.
 * Thrown through the windscreen in a hard frontal crash, the whole figure tumbles,
 * bounces and slides to a stop, and stays on the road as the victim of the occurrence.
 */
export const FIGURE_SCALE = 1.15;

/** The officers' shirt: a figure in it wears the cap, belt and holster. */
export const UNIFORM = '#c8b27a';
const HAIR = ['#1b1512', '#3a2618', '#5a3a22', '#2a2a2a', '#8a7a60', '#6a6a66'];
const SKIN = ['#e0b08a', '#c99a72', '#b98a68', '#9a6a48', '#7a5034', '#5a3824'];
const TROUSERS = ['#2f3440', '#3a3a3a', '#46504a', '#4a3a2a', '#2a3450', '#6a6050'];

/** Lengths along the limbs, before the figure's scale. */
export const RIG = {
  shoulder: { x: 0.27, y: 0.34 },
  upperArm: 0.27,
  /** The hand's middle, below the elbow. */
  hand: 0.29,
  hip: { x: 0.11, y: -0.15 },
  thigh: 0.31,
  shin: 0.27,
  neck: 0.4,
};

function textureOf(size: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  draw(g);
  const texture = new THREE.CanvasTexture(canvas);
  // Big crisp texels, the PS1 way.
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const faces = new Map<string, THREE.CanvasTexture>();
/** A face 16 texels square: skin, eyes, brows, nose shade, mouth, maybe a moustache. */
function faceTexture(skin: string, hair: string, moustache: boolean, woman: boolean): THREE.CanvasTexture {
  const key = `${skin}${hair}${moustache}${woman}`;
  let texture = faces.get(key);
  if (!texture) {
    texture = textureOf(16, (g) => {
      g.fillStyle = skin;
      g.fillRect(0, 0, 16, 16);
      const shade = new THREE.Color(skin).multiplyScalar(0.78).getStyle();
      // Fringe across the top, brows, eyes with a white, the nose's shadow and the mouth.
      g.fillStyle = hair;
      g.fillRect(0, 0, 16, woman ? 4 : 2);
      g.fillRect(3, 5, 3, 1);
      g.fillRect(10, 5, 3, 1);
      g.fillStyle = '#f2ece0';
      g.fillRect(3, 7, 3, 2);
      g.fillRect(10, 7, 3, 2);
      g.fillStyle = '#1a120c';
      g.fillRect(4, 7, 2, 2);
      g.fillRect(10, 7, 2, 2);
      g.fillStyle = shade;
      g.fillRect(7, 8, 2, 3);
      g.fillRect(0, 14, 16, 2);
      if (moustache) {
        g.fillStyle = hair;
        g.fillRect(5, 11, 6, 2);
      }
      g.fillStyle = woman ? '#9a3a36' : new THREE.Color(skin).multiplyScalar(0.55).getStyle();
      g.fillRect(6, 13, 4, 1);
    });
    faces.set(key, texture);
  }
  return texture;
}

/** Grey detail the cloth's colour tints: white is the cloth itself. */
const shirtDetail = (uniform: boolean): THREE.CanvasTexture =>
  textureOf(16, (g) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#b8b8b8';
    // Collar opening and the button placket.
    g.fillRect(6, 0, 4, 3);
    g.fillRect(7, 3, 2, 13);
    g.fillStyle = '#5a5a5a';
    for (const y of [5, 9, 13]) g.fillRect(7, y, 1, 1);
    // Pockets: two on the uniform, one on a shirt.
    g.fillStyle = '#c8c8c8';
    g.fillRect(2, 4, 4, 1);
    g.fillRect(2, 4, 1, 4);
    g.fillRect(5, 4, 1, 4);
    if (uniform) {
      g.fillRect(10, 4, 4, 1);
      g.fillRect(10, 4, 1, 4);
      g.fillRect(13, 4, 1, 4);
    }
    // Shade at the hem.
    g.fillStyle = '#d8d8d8';
    g.fillRect(0, 15, 16, 1);
  });
let shirtTextures: { plain: THREE.CanvasTexture; uniform: THREE.CanvasTexture } | null = null;
let trouserTexture: THREE.CanvasTexture | null = null;

function hash(text: string): number {
  let h = 7;
  for (const char of text) h = (h * 31 + char.charCodeAt(0)) >>> 0;
  return h;
}

/** How a figure looks; left out, it is drawn at random (an officer's from their name). */
export interface Look {
  seed?: string;
}

export function buildFigure(shirt: THREE.ColorRepresentation, look: Look = {}): THREE.Group {
  const figure = new THREE.Group();
  const officer = shirt === UNIFORM;
  // The same seed gives the same person.
  let state = look.seed ? hash(look.seed) : (Math.random() * 2 ** 32) >>> 0;
  const rand = (): number => {
    state = (Math.imul(state ^ (state >>> 15), 2246822507) + 0x6d2b79f5) >>> 0;
    return state / 2 ** 32;
  };
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
  const skinTone = pick(SKIN);
  const hairTone = rand() < 0.12 ? '#b8b4ac' : pick(HAIR);
  const woman = !officer && rand() < 0.35;
  const moustache = !woman && rand() < (officer ? 0.55 : 0.3);
  // Build: slim to heavy; a belly on some.
  const girth = 0.9 + rand() * 0.25;
  const belly = !woman && rand() < 0.35 ? 0.04 + rand() * 0.05 : 0;

  shirtTextures ??= { plain: shirtDetail(false), uniform: shirtDetail(true) };
  trouserTexture ??= textureOf(16, (g) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 16, 16);
    // Belt loops at the top, the side seam and the crease down the front.
    g.fillStyle = '#9a9a9a';
    g.fillRect(0, 0, 16, 1);
    g.fillStyle = '#cfcfcf';
    g.fillRect(7, 1, 1, 15);
  });
  const skin = ps1Material(skinTone);
  const cloth = ps1Material(shirt);
  cloth.map = officer ? shirtTextures.uniform : shirtTextures.plain;
  const sleeve = ps1Material(shirt);
  const trousers = ps1Material(officer ? '#2a3350' : pick(TROUSERS));
  trousers.map = trouserTexture;
  const shoes = ps1Material(officer ? '#141210' : pick(['#1e1c1a', '#4a3020', '#2a2a2e', '#d8d4c8']));
  const hair = ps1Material(hairTone);
  const dark = ps1Material('#1e1c1a');
  const face = ps1Material('#ffffff');
  face.map = faceTexture(skinTone, hairTone, moustache, woman);

  const box = (parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material | THREE.Material[], x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const pivot = (parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  };

  // 0, the head: a pivot at the neck, the face on its front (box faces: +x, -x, +y, -y, +z, -z).
  const head = pivot(figure, 0, RIG.neck, 0);
  const headSize = 0.25 + rand() * 0.02;
  box(head, headSize, 0.27, headSize, [skin, skin, skin, skin, face, skin], 0, 0.15, 0);
  box(head, 0.05, 0.05, 0.04, skin, 0, 0.12, headSize / 2 + 0.015);
  for (const side of [-1, 1]) box(head, 0.03, 0.07, 0.05, skin, side * (headSize / 2 + 0.01), 0.14, 0);
  box(head, 0.1, 0.07, 0.1, skin, 0, -0.02, 0);
  if (officer) {
    // The cap (quepe): crown, gold band, the badge on the front and the peak.
    const cap = ps1Material('#2a3350');
    box(head, 0.29, 0.1, 0.3, cap, 0, 0.32, 0);
    box(head, 0.3, 0.03, 0.31, ps1Material('#c9a227'), 0, 0.27, 0);
    box(head, 0.05, 0.05, 0.02, ps1Material('#d8b84a'), 0, 0.33, 0.155);
    box(head, 0.22, 0.025, 0.1, dark, 0, 0.26, 0.18);
    box(head, headSize + 0.01, 0.05, 0.08, hair, 0, 0.22, -0.1);
  } else {
    const style = rand();
    box(head, headSize + 0.02, 0.06, headSize + 0.02, hair, 0, 0.31, 0);
    if (woman) {
      // Long hair down the back, or tied up.
      if (style < 0.6) box(head, headSize + 0.02, 0.32, 0.07, hair, 0, 0.13, -0.12);
      else box(head, 0.1, 0.1, 0.1, hair, 0, 0.3, -0.15);
      for (const side of [-1, 1]) box(head, 0.03, 0.18, headSize * 0.8, hair, side * (headSize / 2 + 0.01), 0.2, -0.02);
    } else if (style < 0.15) {
      // A cap of the farm or the football club, peak to the front.
      const cap = ps1Material(pick(['#a8281e', '#2a5a2a', '#e8e2d0', '#2a3a6a']));
      box(head, headSize + 0.02, 0.08, headSize + 0.02, cap, 0, 0.33, 0);
      box(head, headSize * 0.8, 0.02, 0.1, cap, 0, 0.3, headSize / 2 + 0.04);
    } else {
      box(head, headSize + 0.02, 0.14, 0.05, hair, 0, 0.22, -0.12);
      for (const side of [-1, 1]) box(head, 0.03, 0.08, headSize * 0.7, hair, side * (headSize / 2 + 0.01), 0.24, -0.03);
    }
  }

  // 1, the torso: chest and shoulders, a waist below it, the belt.
  // Plain cloth all round; the buttons and pockets only on the front panel (owner, 21/12: with
  // them on every face, front and back looked the same), a yoke seam across the back.
  const torso = box(figure, 0.42 * girth, 0.36, 0.24, sleeve, 0, 0.2, 0);
  box(torso, 0.42 * girth - 0.01, 0.355, 0.01, cloth, 0, 0, 0.121);
  box(torso, 0.42 * girth - 0.02, 0.015, 0.01, ps1Material(new THREE.Color(shirt).multiplyScalar(0.8)), 0, 0.09, -0.121);
  box(torso, 0.37 * girth + belly, 0.2, 0.22 + belly, sleeve, 0, -0.26, belly / 2);
  box(torso, 0.38 * girth + belly, 0.06, 0.23 + belly, ps1Material(officer ? '#2b2420' : '#3a3229'), 0, -0.37, belly / 2);
  box(torso, 0.05, 0.04, 0.02, ps1Material('#b8a060'), 0, -0.37, 0.12 + belly);
  if (woman) box(torso, 0.3, 0.1, 0.06, cloth, 0, 0.0, 0.13);
  if (officer) {
    // Holster on the right hip, badge on the chest, shoulder straps, the PRB patch on the sleeve.
    box(torso, 0.08, 0.16, 0.12, dark, -0.22 * girth - 0.03, -0.42, 0);
    box(torso, 0.06, 0.07, 0.02, ps1Material('#c9a227'), 0.1, 0.07, 0.125);
    box(torso, 0.08, 0.02, 0.01, ps1Material('#1e1c1a'), -0.1, 0.1, 0.125);
    for (const side of [-1, 1]) box(torso, 0.1, 0.03, 0.2, ps1Material('#2a3350'), side * 0.16 * girth, 0.19, 0);
    // A whistle cord from the shoulder strap.
    box(torso, 0.015, 0.12, 0.015, ps1Material('#c8c0a8'), 0.14, 0.08, 0.125);
  }
  // The hips, in the trousers (inside the torso, so the six parts keep their order).
  box(torso, 0.36 * girth + belly, 0.14, 0.22, trousers, 0, -0.33, 0);

  // 2 and 3, the arms: shoulder → elbow → hand.
  const arm = (side: number): THREE.Group => {
    const shoulder = pivot(figure, side * (RIG.shoulder.x * girth - 0.02), RIG.shoulder.y, 0);
    box(shoulder, 0.13, 0.12, 0.14, sleeve, 0, -0.03, 0);
    box(shoulder, 0.11, RIG.upperArm - 0.02, 0.11, officer ? sleeve : rand() < 0.5 ? sleeve : skin, 0, -RIG.upperArm / 2, 0);
    if (officer) box(shoulder, 0.02, 0.07, 0.06, ps1Material('#2a3350'), side * 0.06, -0.08, 0);
    const elbow = pivot(shoulder, 0, -RIG.upperArm, 0);
    box(elbow, 0.1, RIG.hand - 0.04, 0.1, skin, 0, -(RIG.hand - 0.04) / 2, 0);
    const hand = pivot(elbow, 0, -RIG.hand, 0);
    box(hand, 0.09, 0.1, 0.07, skin, 0, 0, 0.01);
    shoulder.userData.joint = elbow;
    elbow.userData.hand = hand;
    return shoulder;
  };
  arm(-1);
  arm(1);

  // 4 and 5, the legs: hip → knee → foot.
  const leg = (side: number): THREE.Group => {
    const hip = pivot(figure, side * RIG.hip.x * girth, RIG.hip.y, 0);
    box(hip, 0.16, RIG.thigh, 0.17, trousers, 0, -RIG.thigh / 2, 0);
    const knee = pivot(hip, 0, -RIG.thigh, 0);
    box(knee, 0.14, RIG.shin, 0.15, trousers, 0, -RIG.shin / 2, 0);
    box(knee, 0.15, 0.08, 0.25, shoes, 0, -RIG.shin - 0.03, 0.04);
    hip.userData.joint = knee;
    return hip;
  };
  leg(-1);
  leg(1);

  // A little larger than life, so a person reads from the camera high above.
  figure.scale.setScalar(FIGURE_SCALE);
  return figure;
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

