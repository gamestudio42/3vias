import * as THREE from 'three';

const GRAVITY = 9.81;
/** Height of a motorcycle's middle, m: down, it turns about it and not about its wheels. */
const MIDDLE = 0.45;

const turn = new THREE.Quaternion();
const angles = new THREE.Euler(0, 0, 0, 'YXZ');
const corner = new THREE.Vector3();

/**
 * A motorcycle that went down (owner, 21/12: it falls and breaks up as it hits things). It
 * slides on its side, leaves the ground when it hits something, turns end over end and over its
 * side, and loses speed each time it lands. Where it lies is a multiple of half a turn of
 * `flip` with the roll at a quarter turn; Vehicle keeps the roll and the place on the road.
 */
export class Fall {
  /** End over end, rad: + is the tail coming up over the nose. */
  flip = 0;
  flipRate = 0;
  /** Off the ground, m, and how fast it is going up. */
  height = 0;
  rise = 0;
  /** Being stood up again: 0 on the ground to 1 on its wheels; null while it lies. */
  raised: number | null = null;
  /** The roll it lay at when somebody took hold of it. */
  lay = 0;
  /** Wheels still turning in the air, rad/s. */
  spin: number;

  constructor(speed: number, wheelRadius: number) {
    this.spin = speed / wheelRadius;
  }

  get flying(): boolean {
    return this.height > 0.02;
  }

  /** Returns how hard it landed this step, m/s, or 0. */
  step(dt: number): number {
    this.spin *= Math.exp(-0.5 * dt);
    let landed = 0;
    if (this.height > 0 || this.rise > 0) {
      this.rise -= GRAVITY * 1.3 * dt;
      this.height += this.rise * dt;
      if (this.height <= 0) {
        landed = -this.rise;
        this.height = 0;
        this.rise = landed > 2 ? landed * 0.35 : 0;
        this.flipRate *= 0.7;
      }
    }
    if (!this.flying) {
      // On the ground it drops flat: standing on its nose does not hold.
      this.flipRate -= 9 * Math.sin(2 * this.flip) * dt;
      this.flipRate *= Math.exp(-2.2 * dt);
    }
    this.flip += this.flipRate * dt;
    return landed;
  }

  /**
   * Places the picture: about its own middle, with the lowest corner on the ground. `x` and `z`
   * are the middle's.
   */
  pose(root: THREE.Object3D, x: number, z: number, ground: number, heading: number, roll: number, half: { width: number; length: number; top: number }): void {
    root.rotation.set(this.flip, heading, roll, 'YXZ');
    turn.setFromEuler(angles.set(this.flip, heading, roll, 'YXZ'));
    let lowest = Infinity;
    for (let n = 0; n < 8; n += 1) {
      corner.set(n & 1 ? half.width : -half.width, n & 2 ? half.top : 0, n & 4 ? half.length : -half.length).applyQuaternion(turn);
      lowest = Math.min(lowest, corner.y);
    }
    corner.set(0, MIDDLE, 0).applyQuaternion(turn);
    root.position.set(x - corner.x, ground + this.height - lowest, z - corner.z);
  }
}

/** How far ahead of its place the middle of a bike standing on its back wheel is, m. */
export function middleAhead(pitch: number, axleRear: number): number {
  return axleRear * (1 - Math.cos(pitch)) - MIDDLE * Math.sin(pitch);
}
