import * as THREE from 'three';

const GRAVITY = 20;
const MAX_PIECES = 110;

/**
 * How a loose piece behaves on the ground. A panel (door, hood, bumper) slides and
 * lies flat; a wheel rolls off on its own before it falls over; a shard is a bit of
 * glass; a chunk tumbles (crates, posts, animals); a person comes to rest lying down.
 */
export type PieceKind = 'chunk' | 'panel' | 'wheel' | 'shard' | 'person';

/** A loose thing on the road: a wheel, a post, a person thrown out. Vehicles hit them and push them. */
export interface Piece {
  readonly mesh: THREE.Object3D;
  readonly velocity: THREE.Vector3;
  /** Angular velocity in world axes, rad/s. */
  readonly spin: THREE.Vector3;
  /** Ground contact radius, m (a person; a wheel rolling upright). */
  readonly radius: number;
  /** kg: a wheel is heavy enough to jolt a car that runs over it. */
  readonly mass: number;
  /** A person: shown lying down once it stops, counted as a victim. */
  readonly person: boolean;
  readonly kind: PieceKind;
  /** Half the box around a mesh, in its own axes (scaled): the ground sits under its lowest corner. */
  readonly half: THREE.Vector3 | null;
  /** A wheel rolling upright, and how far round it has turned. */
  rolling: boolean;
  turn: number;
  /** Lying still: skipped until something pushes it. */
  resting: boolean;
  /** A person sliding along on their back beside a fallen motorcycle: the friction of leather on the road. */
  sliding?: number;
  /** What it was just thrown from, which does not run it over on the way, and until when (Debris.time). */
  from?: { source: unknown; until: number };
}

const BOUNCE: Record<PieceKind, number> = { chunk: 0.3, panel: 0.25, wheel: 0.45, shard: 0.15, person: 0.2 };
const FRICTION: Record<PieceKind, number> = { chunk: 2.2, panel: 2.8, wheel: 1.6, shard: 4, person: 3.2 };

const up = new THREE.Vector3(0, 1, 0);
const axis = new THREE.Vector3();
const turnBy = new THREE.Quaternion();
const target = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, 'YZX');
const matrix = new THREE.Matrix4();

/**
 * Parts that came off in a crash and people thrown out. Not a physics engine: each
 * piece is a ballistic body whose lowest corner meets the ground, that bounces and
 * tumbles, slides with friction, and then settles onto its flattest face. A wheel
 * that lands fast rolls away upright and wobbles before it falls. Cheap tricks, but
 * they read as real from the camera's height. The oldest piece goes when there are
 * too many (glass first, never a person), to hold the budget.
 */
export class Debris {
  readonly pieces: Piece[] = [];
  /** Metal sliding fast on the road: the caller throws sparks there. */
  onScrape: ((x: number, z: number, vx: number, vz: number) => void) | null = null;
  time = 0;

  constructor(private readonly scene: THREE.Scene) {}

  /** Moves a mesh out of its parent into the world and throws it. */
  launch(mesh: THREE.Object3D, velocity: THREE.Vector3, radius: number, mass = 20, person = false, kind: PieceKind = person ? 'person' : 'chunk'): Piece {
    mesh.updateWorldMatrix(true, false);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    mesh.matrixWorld.decompose(position, quaternion, scale);
    mesh.removeFromParent();
    let half: THREE.Vector3 | null = null;
    const asMesh = mesh as THREE.Mesh;
    if (asMesh.isMesh && kind !== 'person') {
      // Spin about the middle of the piece: a hood's shape starts a metre ahead of its origin.
      asMesh.geometry.computeBoundingBox();
      const bounds = asMesh.geometry.boundingBox!;
      const centre = bounds.getCenter(new THREE.Vector3());
      if (centre.lengthSq() > 1e-6) {
        asMesh.geometry = asMesh.geometry.clone();
        asMesh.geometry.translate(-centre.x, -centre.y, -centre.z);
        position.add(centre.multiply(scale).applyQuaternion(quaternion));
      }
      half = bounds.getSize(new THREE.Vector3()).multiply(scale).multiplyScalar(0.5);
    }
    mesh.position.copy(position);
    mesh.quaternion.copy(quaternion);
    mesh.scale.copy(scale);
    this.scene.add(mesh);
    const spin = new THREE.Vector3(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 14 - 7);
    const piece: Piece = { mesh, velocity, spin, radius, mass, person, kind, half, rolling: false, turn: 0, resting: false };
    this.pieces.push(piece);
    if (this.pieces.length > MAX_PIECES) {
      let oldest = this.pieces.findIndex((p) => p.kind === 'shard');
      if (oldest < 0) oldest = this.pieces.findIndex((p) => !p.person);
      const [gone] = this.pieces.splice(oldest >= 0 ? oldest : 0, 1);
      gone?.mesh.removeFromParent();
    }
    return piece;
  }

  /** How high the piece's centre sits when its lowest corner touches the ground. */
  private groundHeight(piece: Piece): number {
    if (!piece.half || piece.rolling) return piece.radius;
    matrix.makeRotationFromQuaternion(piece.mesh.quaternion);
    const e = matrix.elements;
    // The world height of the rotated box: |row y| · half extents.
    return Math.abs(e[1]!) * piece.half.x + Math.abs(e[5]!) * piece.half.y + Math.abs(e[9]!) * piece.half.z;
  }

  update(dt: number): void {
    this.time += dt;
    for (const piece of this.pieces) {
      if (piece.resting) continue;
      const mesh = piece.mesh;
      const velocity = piece.velocity;
      velocity.y -= GRAVITY * dt;
      mesh.position.addScaledVector(velocity, dt);
      const ground = this.groundHeight(piece);
      const grounded = mesh.position.y <= ground + 0.001;
      const flat = Math.hypot(velocity.x, velocity.z);
      if (grounded) {
        mesh.position.y = ground;
        if (velocity.y < 0) {
          const hit = -velocity.y;
          velocity.y = hit > 1.5 ? hit * BOUNCE[piece.kind] : 0;
          // A hard landing on a corner sets it tumbling again.
          if (hit > 3 && piece.kind !== 'person' && !piece.rolling) {
            piece.spin.x += (Math.random() - 0.5) * hit * 1.2;
            piece.spin.z += (Math.random() - 0.5) * hit * 1.2;
          }
          // A wheel that lands with speed stands up and rolls.
          if (piece.kind === 'wheel' && flat > 3.5 && !piece.rolling) piece.rolling = true;
        }
        const friction = piece.rolling ? 0.6 : (piece.sliding ?? FRICTION[piece.kind]);
        const slow = Math.exp(-friction * dt);
        velocity.x *= slow;
        velocity.z *= slow;
        if (!piece.rolling) piece.spin.multiplyScalar(Math.exp(-4 * dt));
        if (flat > 5 && piece.kind !== 'person' && piece.kind !== 'shard' && !piece.rolling && Math.random() < 0.5) {
          this.onScrape?.(mesh.position.x, mesh.position.z, velocity.x, velocity.z);
        }
      }

      if (piece.rolling) {
        this.roll(piece, Math.hypot(velocity.x, velocity.z), dt);
        continue;
      }
      // Tumbling, about the world axes of its spin.
      const rate = piece.spin.length();
      if (rate > 1e-3) {
        turnBy.setFromAxisAngle(axis.copy(piece.spin).divideScalar(rate), rate * dt);
        mesh.quaternion.premultiply(turnBy);
      }
      if (!grounded) continue;
      if (piece.person) {
        // A person comes to rest lying on the ground.
        if (piece.sliding || (flat < 0.3 && rate < 0.3)) {
          mesh.rotation.x += (Math.PI / 2 - mesh.rotation.x) * Math.min(1, dt * 3);
          mesh.rotation.z += (0 - mesh.rotation.z) * Math.min(1, dt * 3);
        }
        continue;
      }
      // Slow on the ground: it tips onto its flattest face and lies still.
      if (flat < 1.5 && piece.half) {
        const settled = this.settle(piece, dt);
        if (settled && flat < 0.05 && Math.abs(velocity.y) < 0.05) piece.resting = true;
      }
    }
  }

  /** A wheel rolling upright along its path, wobbling more as it slows, then falling over. */
  private roll(piece: Piece, speed: number, dt: number): void {
    const mesh = piece.mesh;
    if (speed < 2.5) {
      // It falls over sideways.
      piece.rolling = false;
      matrix.makeRotationFromQuaternion(mesh.quaternion);
      const forward = new THREE.Vector3().setFromMatrixColumn(matrix, 2);
      piece.spin.copy(forward).multiplyScalar((Math.random() < 0.5 ? -1 : 1) * 3);
      return;
    }
    piece.turn += (speed / piece.radius) * dt;
    const wobble = Math.sin(this.time * 9 + piece.mass) * 0.25 * Math.max(0, 1 - speed / 12);
    // A leaning wheel curves toward its lean.
    const heading = Math.atan2(piece.velocity.x, piece.velocity.z) + wobble * dt * 2;
    piece.velocity.x = Math.sin(heading) * speed;
    piece.velocity.z = Math.cos(heading) * speed;
    euler.set(piece.turn, heading, wobble);
    mesh.quaternion.setFromEuler(euler);
  }

  /** Turns the piece toward lying on its flattest face (or the face nearest the ground). Returns true once there. */
  private settle(piece: Piece, dt: number): boolean {
    const half = piece.half!;
    const mesh = piece.mesh;
    matrix.makeRotationFromQuaternion(mesh.quaternion);
    const e = matrix.elements;
    // How upright each local axis stands (the y of each column).
    const lean = [e[1]!, e[5]!, e[9]!];
    const sizes = [half.x, half.y, half.z];
    const thinnest = sizes.indexOf(Math.min(...sizes));
    const thickest = Math.max(...sizes);
    let pick = thinnest;
    if (sizes[thinnest]! > thickest * 0.5) {
      pick = lean.reduce((best, value, index) => (Math.abs(value) > Math.abs(lean[best]!) ? index : best), 0);
    }
    axis.setFromMatrixColumn(matrix, pick).normalize();
    const sign = lean[pick]! >= 0 ? 1 : -1;
    target.setFromUnitVectors(axis, up.clone().multiplyScalar(sign)).multiply(mesh.quaternion);
    mesh.quaternion.slerp(target, Math.min(1, dt * 7));
    piece.spin.multiplyScalar(Math.exp(-8 * dt));
    return Math.abs(lean[pick]!) > 0.995;
  }

  /** A shove from a vehicle: an impulse (N·s) along the ground and a little up. */
  push(piece: Piece, jx: number, jz: number): void {
    piece.resting = false;
    piece.velocity.x += jx / piece.mass;
    piece.velocity.z += jz / piece.mass;
    piece.velocity.y = Math.max(piece.velocity.y, Math.min(4, Math.hypot(jx, jz) / piece.mass) * 0.4);
    piece.spin.set(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5);
    piece.rolling = false;
  }

  /** Takes a piece off the road (a casualty the ambulance picked up). */
  remove(piece: Piece): void {
    const index = this.pieces.indexOf(piece);
    if (index >= 0) this.pieces.splice(index, 1);
    piece.mesh.removeFromParent();
  }

  clear(): void {
    for (const piece of this.pieces) piece.mesh.removeFromParent();
    this.pieces.length = 0;
  }
}
