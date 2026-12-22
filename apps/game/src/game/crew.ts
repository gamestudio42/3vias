import * as THREE from 'three';
import type { CarModel, Seat } from './car';
import { buildFigure, seatedMaterial, RIG } from './figure';

/**
 * The people inside a vehicle (owner, 22/12: "o ônibus cheio de gente"). They are the same
 * figures as on foot, sat down and cut at the beltline, all in one mesh that hangs from the
 * cabin: a full bus costs one draw. In a crash each one is thrown the way physics would have
 * it, held by the belt or not, and what becomes of them follows from how hard (`fate`).
 */
export interface Passenger {
  /** Index into the vehicle's seats; 0 is the driver's. */
  readonly seat: number;
  readonly shirt: string;
  /** The same seed gives the same person when they get out (buildFigure). */
  readonly seed: string;
  belt: boolean;
}

/** What a blow did to one of them; 'out' is through the windscreen. */
export type Fate = 'fit' | 'light' | 'serious' | 'dead' | 'out';

/** A person sat down, ready to be placed: seen from the hips up, the head apart from the rest. */
interface Bust {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  uvs: Float32Array;
  head: Uint8Array;
  /** Top of the hat or the hair over the hips. */
  high: number;
}

/** A bus's rows are closer together than people are wide. */
const SCALE = 1;
const TIGHT = 0.92;
const NECK = RIG.neck - RIG.hip.y;
/** Chest to hips: what the lean turns about. */
const ARM = 0.6;
/** Seconds one has to be seen settling before the mesh is left alone. */
const SETTLE = 1.5;

const busts = new Map<string, Bust>();
const KEEP = 160;

/** Sat at the wheel, or with the hands on the lap. */
function bust(shirt: string, seed: string, driving: boolean): Bust {
  const key = `${shirt} ${seed} ${driving}`;
  const known = busts.get(key);
  if (known) return known;
  const figure = buildFigure(shirt, { seed });
  figure.scale.setScalar(1);
  figure.position.set(0, -RIG.hip.y, 0);
  const [head, , right, left] = figure.children;
  for (const [arm, side] of [[right, -1], [left, 1]] as const) {
    if (!arm) continue;
    arm.rotation.set(driving ? -1 : -0.45, 0, -side * (driving ? 0.2 : 0.12));
    (arm.userData.joint as THREE.Object3D).rotation.x = driving ? -0.9 : -1.1;
  }
  let glance = 0;
  for (const char of seed) glance = (glance * 31 + char.charCodeAt(0)) >>> 0;
  if (head && !driving) head.rotation.y = ((glance % 100) / 100 - 0.5) * 0.9;
  figure.updateMatrixWorld(true);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const heads: number[] = [];
  const at = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  const turned = new THREE.Vector3();
  const spin = new THREE.Matrix3();
  let high = 0;
  figure.children.slice(0, 4).forEach((limb, n) =>
    limb.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      const { position, normal, color, uv } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
      spin.getNormalMatrix(mesh.matrixWorld);
      for (let v = 0; v < position!.count; v += 3) {
        for (let k = 0; k < 3; k += 1) at[k]!.fromBufferAttribute(position!, v + k).applyMatrix4(mesh.matrixWorld);
        // Under the beltline the bodywork hides it.
        if (n > 0 && at.every((p) => p.y < 0.2)) continue;
        for (let k = 0; k < 3; k += 1) {
          positions.push(at[k]!.x, at[k]!.y, at[k]!.z);
          high = Math.max(high, at[k]!.y);
          turned.fromBufferAttribute(normal!, v + k).applyMatrix3(spin).normalize();
          normals.push(turned.x, turned.y, turned.z);
          colors.push(color!.getX(v + k), color!.getY(v + k), color!.getZ(v + k));
          uvs.push(uv!.getX(v + k), uv!.getY(v + k));
          heads.push(n === 0 ? 1 : 0);
        }
      }
      mesh.geometry.dispose();
    }),
  );
  const made: Bust = {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    uvs: new Float32Array(uvs),
    head: new Uint8Array(heads),
    high,
  };
  if (busts.size >= KEEP) busts.delete(busts.keys().next().value!);
  busts.set(key, made);
  return made;
}

/** One of them, in their seat. */
export class Sitter {
  /** Still in the vehicle. */
  inside = true;
  /** Hidden for now: stepped out, and coming back. */
  away = false;
  /** Hurt, and in no state to get out alone. */
  hurt = false;
  /** Forward (+) and to the left (+), rad, and how fast. */
  lean = 0;
  tilt = 0;
  leanRate = 0;
  tiltRate = 0;
  /** Off the seat, m: only without a belt. */
  slide = 0;
  /** Where a hurt one comes to rest. */
  readonly slump: { lean: number; tilt: number };

  constructor(
    readonly who: Passenger,
    readonly seat: Seat,
  ) {
    this.slump = { lean: 0.28 + Math.random() * 0.25, tilt: (Math.random() - 0.5) * 0.7 };
  }

  get shown(): boolean {
    return this.inside && !this.away;
  }
}

const body = new THREE.Matrix4();
const skull = new THREE.Matrix4();
const step = new THREE.Matrix4();
const point = new THREE.Vector3();
const euler = new THREE.Euler();

export class Crew {
  readonly sitters: Sitter[];
  /** Seconds the vehicle has stood with nobody to drive it: the others start getting out. */
  still = 0;
  private mesh: THREE.Mesh | null = null;
  private ranges: { from: number; bust: Bust; scale: number }[] = [];
  private busy = SETTLE;
  private shown = '';

  constructor(
    private readonly model: CarModel,
    people: Passenger[],
  ) {
    this.sitters = people.filter((who) => model.seats[who.seat]).map((who) => new Sitter(who, model.seats[who.seat]!));
  }

  get driver(): Sitter | undefined {
    return this.sitters.find((one) => one.who.seat === 0);
  }

  /** One more gets in (a prisoner in the back); false if there is no room. */
  board(who: Omit<Passenger, 'seat'>, back = true): boolean {
    const taken = new Set(this.sitters.filter((one) => one.inside).map((one) => one.who.seat));
    const seat = this.model.seats.findIndex((place, n) => n > 0 && !taken.has(n) && place.front !== back);
    if (seat < 0) return false;
    this.sitters.push(new Sitter({ ...who, seat }, this.model.seats[seat]!));
    this.drop();
    return true;
  }

  /** The blow throws everyone the way the vehicle was going: m/s forward and to the left. */
  jolt(forward: number, left: number): void {
    for (const one of this.sitters) {
      one.leanRate += forward / ARM;
      one.tiltRate += left / ARM;
    }
    this.busy = SETTLE;
  }

  hide(): void {
    if (this.mesh) this.mesh.visible = false;
  }

  /** The geometry goes; it is made again when next seen. */
  drop(): void {
    this.mesh?.removeFromParent();
    this.mesh?.geometry.dispose();
    this.mesh = null;
  }

  /** `ax` and `ay`: the vehicle's own acceleration, m/s² forward and to the left; `near`: worth swaying. */
  update(dt: number, ax: number, ay: number, near: boolean): void {
    if (!this.mesh) this.build();
    const mesh = this.mesh;
    if (!mesh) return;
    mesh.visible = true;
    const shown = this.sitters.map((one) => (one.shown ? 1 : 0)).join('');
    if (shown !== this.shown) {
      this.shown = shown;
      this.busy = Math.max(this.busy, 0.05);
    }
    const sways = near && this.sitters.length < 8 && Math.hypot(ax, ay) > 1.2;
    if (sways) this.busy = Math.max(this.busy, 0.6);
    if (this.busy <= 0) return;
    this.busy -= dt;
    const steps = Math.max(1, Math.ceil(dt / 0.012));
    for (const one of this.sitters) if (one.shown) for (let n = 0; n < steps; n += 1) this.swing(one, dt / steps, near ? ax : 0, near ? ay : 0);
    this.write();
  }

  private swing(one: Sitter, dt: number, ax: number, ay: number): void {
    const { belt } = one.who;
    const goal = one.hurt ? one.slump : { lean: Math.max(-0.05, Math.min(0.12, -ax * 0.014)), tilt: Math.max(-0.12, Math.min(0.12, -ay * 0.016)) };
    // Seat and muscles bring them back; the hurt one just falls to where they stay.
    const pull = one.hurt ? 14 : 42;
    one.leanRate += ((goal.lean - one.lean) * pull - one.leanRate * (one.hurt ? 5 : 7)) * dt;
    one.tiltRate += ((goal.tilt - one.tilt) * pull - one.tiltRate * (one.hurt ? 5 : 7)) * dt;
    one.lean += one.leanRate * dt;
    one.tilt += one.tiltRate * dt;
    // The belt stops the chest; without one it is the wheel, the dashboard, the seat in front.
    const reach = belt ? 0.32 : Math.min(0.62, one.seat.room * 1.3);
    if (one.lean > reach) [one.lean, one.leanRate] = [reach, -Math.abs(one.leanRate) * 0.22];
    if (one.lean < -0.12) [one.lean, one.leanRate] = [-0.12, Math.abs(one.leanRate) * 0.2];
    const side = belt ? 0.3 : 0.5;
    if (Math.abs(one.tilt) > side) [one.tilt, one.tiltRate] = [Math.sign(one.tilt) * side, -one.tiltRate * 0.2];
    one.slide = belt ? 0 : Math.max(0, one.lean - 0.2) * 0.4;
  }

  private build(): void {
    const people = this.sitters.map((one) => bust(one.who.shirt, one.who.seed, one.who.seat === 0));
    const count = people.reduce((sum, one) => sum + one.head.length, 0);
    if (!count || !this.model.cabin) return;
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    const normal = new Float32Array(count * 3);
    const color = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    let from = 0;
    this.ranges = people.map((one) => {
      normal.set(one.normals, from * 3);
      color.set(one.colors, from * 3);
      uv.set(one.uvs, from * 2);
      const range = { from, bust: one, scale: this.sitters.length > 9 ? TIGHT : SCALE };
      from += one.head.length;
      return range;
    });
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), this.model.length * 0.6 + 1);
    const mesh = new THREE.Mesh(geometry, seatedMaterial());
    // Shots and the mouse go by the bodywork.
    mesh.raycast = () => {};
    this.model.cabin.add(mesh);
    this.mesh = mesh;
    this.write();
  }

  private write(): void {
    const position = this.mesh!.geometry.attributes.position as THREE.BufferAttribute;
    const out = position.array as Float32Array;
    this.ranges.forEach(({ from, bust: shape, scale }, n) => {
      const one = this.sitters[n]!;
      const total = shape.head.length;
      if (!one.shown) {
        // All in one point: nothing to draw.
        out.fill(0, from * 3, (from + total) * 3);
        return;
      }
      const { seat, lean, tilt } = one;
      // Under the roof, whatever they wear on the head.
      body.makeRotationFromEuler(euler.set(lean, 0, -tilt)).scale(point.setScalar(scale));
      body.setPosition(seat.x, seat.top - 0.03 - shape.high * scale, seat.z + one.slide);
      // The head whips on after the chest stops.
      const nod = one.hurt ? 0.45 : Math.max(-0.35, Math.min(0.6, lean * 0.5));
      skull.copy(body).multiply(step.makeTranslation(0, NECK, 0)).multiply(step.makeRotationFromEuler(euler.set(nod, 0, -tilt * 0.4))).multiply(step.makeTranslation(0, -NECK, 0));
      for (let v = 0; v < total; v += 1) {
        const e = (shape.head[v] ? skull : body).elements;
        const x = shape.positions[v * 3]!;
        const y = shape.positions[v * 3 + 1]!;
        const z = shape.positions[v * 3 + 2]!;
        const to = (from + v) * 3;
        out[to] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
        out[to + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
        out[to + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
      }
    });
    position.needsUpdate = true;
  }
}

/**
 * What a change of speed does to somebody inside. `forward` and `left` are how fast they are
 * thrown, m/s: into the dashboard, against the door, or (negative forward) back into the seat.
 * The belt takes more than half of it; through the windscreen goes only somebody in the front
 * without one, in a very hard hit, and then not always.
 */
export function fate(who: Passenger, seat: Seat, forward: number, left: number, roll: () => number = Math.random): Fate {
  let blow = Math.hypot(forward, left) * (who.belt ? 0.45 : 1) * (seat.front ? 1 : 0.8) * (0.85 + roll() * 0.3);
  if (Math.abs(left) > Math.abs(forward)) blow *= 0.75;
  else if (forward < 0) blow *= 0.5;
  if (!who.belt && seat.front && forward > 14 && roll() < 0.35) return 'out';
  if (blow > 15) return roll() < 0.4 ? 'dead' : 'serious';
  if (blow > 10) return roll() < 0.7 ? 'serious' : 'light';
  if (blow > 6) return roll() < (blow - 5) / 5 ? 'light' : 'fit';
  return 'fit';
}
