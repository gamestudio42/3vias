import type * as THREE from 'three';
import { FIGURE_SCALE, RIG } from './effects';

/** How a motorcycle answers its rider's weight. One per model: a heavier bike moves less, a strong one lifts sooner. */
export interface RideSpec {
  /**
   * Height of the centre of gravity with the rider on, m, for the front wheel coming up. Apart
   * from VehicleSpec.cgHeight, kept low because the tyres' loads were tuned on it.
   */
  cg: number;
  /** How far the rider, all the way forward or back, takes the centre of gravity along, m. */
  reach: number;
  /** Share of the air's drag saved flat on the tank. */
  tuck: number;
  /** How much more the engine lifts the front with the rider hauling on the bars, all the way back (1 = nothing). */
  lift: number;
  /** Extra braking sitting up with the weight back, as a share. */
  brace: number;
}

const GRAVITY = 9.81;
/** Past this the bike is over backwards, rad. */
const OVER = 1.05;
/** The front only comes up from slow (owner, 21/12): easily up to the first speed, not at all past the second, m/s. */
const EASY = 30 / 3.6;
const TOO_FAST = 55 / 3.6;

/** The rider's weight on a motorcycle, and the front wheel it lifts. */
export class Ride {
  /** Where the rider wants the body: 1 down over the tank, -1 up and back. Set by the driver. */
  wanted = 0;
  /** Where the body is. */
  lean = 0;
  /** The bike's nose above the road, turning about the rear wheel, rad. */
  pitch = 0;
  rate = 0;
  /** It went over backwards. */
  fallen = false;

  constructor(readonly spec: RideSpec) {}

  /** 0..1: how far back the weight is. */
  get back(): number {
    return Math.max(0, -this.lean);
  }

  get frontUp(): boolean {
    return this.pitch > 0.02;
  }

  /** Air drag for where the body is: less flat on the tank, a little more sitting up. */
  get drag(): number {
    return this.lean > 0 ? 1 - this.spec.tuck * this.lean : 1 + 0.15 * this.back;
  }

  get braking(): number {
    return 1 + this.spec.brace * this.back;
  }

  reset(): void {
    this.wanted = this.lean = this.pitch = this.rate = 0;
    this.fallen = false;
  }

  /** `accel` is the bike's along its nose and `push` the engine's share of it, m/s²; `rear` the CG to the rear axle, m. */
  step(dt: number, speed: number, accel: number, push: number, rear: number): void {
    if (this.fallen) {
      // Down on its side (Vehicle.stepRoll) with no more engine: the nose falls back to the road.
      this.pitch *= Math.exp(-4 * dt);
      return;
    }
    const move = 3.2 * dt;
    this.lean += Math.max(-move, Math.min(move, this.wanted - this.lean));
    const { cg, reach, lift } = this.spec;
    const along = rear + reach * this.lean;
    const x = along * Math.cos(this.pitch) - cg * Math.sin(this.pitch);
    const y = cg * Math.cos(this.pitch) + along * Math.sin(this.pitch);
    const slow = Math.max(0, Math.min(1, (TOO_FAST - speed) / (TOO_FAST - EASY)));
    const felt = accel + (lift - 1) * this.back * slow * Math.max(0, push);
    this.rate += ((y * felt - x * GRAVITY) / (cg * cg + along * along + 0.25)) * dt;
    this.rate *= Math.exp(-3 * dt);
    this.pitch += this.rate * dt;
    // From the road it takes all three: slow, the weight back and the throttle open. However strong
    // the engine, sitting normally keeps the wheel down.
    if (this.pitch <= 0 || (!this.frontUp && (slow === 0 || this.back < 0.5))) {
      this.pitch = 0;
      this.rate = Math.max(0, this.rate);
    } else if (this.pitch > OVER) this.fallen = true;
  }
}

/** The handlebar grips and the seat, in the bike's frame (y up, z ahead). */
const GRIP = { y: 0.98, z: 0.28 };
const SEAT = { y: 0.93, z: -0.4 };
/** Where another bike's rider sits and holds on, in `figure.userData.saddle`. */
export interface Saddle {
  seat: { y: number; z: number };
  grip: { y: number; z: number };
}
/** Torso, thighs and head as seatRider leaves them. */
const SITTING = { torso: 0.1, thigh: -1.35, head: 0.15 };

/** Moves the rider's body: down over the tank with the head low, or upright and back on the seat. */
export function poseRider(figure: THREE.Group, lean: number): void {
  const { seat, grip } = (figure.userData.saddle as Saddle | undefined) ?? { seat: SEAT, grip: GRIP };
  const forward = Math.max(0, lean);
  const back = Math.max(0, -lean);
  const torso = SITTING.torso + 0.8 * forward - 0.32 * back;
  const slide = seat.z - 0.1 * back;
  figure.rotation.x = torso;
  figure.position.set(0, seat.y + 0.04 * back, slide);
  const [head, , armR, armL, legR, legL] = figure.children;
  // Flat on the tank the neck bends back, to see the road.
  if (head) head.rotation.x = SITTING.head - 0.6 * forward + 0.1 * back;
  // The legs stay on the pegs while the torso moves.
  for (const leg of [legR, legL]) if (leg) leg.rotation.x = SITTING.thigh - (torso - SITTING.torso);
  // The hands stay on the grips: shoulder and elbow worked out in the figure's own frame.
  const gy = (grip.y - figure.position.y) / FIGURE_SCALE;
  const gz = (grip.z - slide) / FIGURE_SCALE;
  const dy = gy * Math.cos(torso) + gz * Math.sin(torso) - RIG.shoulder.y;
  const dz = gz * Math.cos(torso) - gy * Math.sin(torso);
  const far = Math.hypot(dy, dz);
  // Arms a little short of the bars stretch to them; it does not show at this size.
  const stretch = Math.max(1, Math.min(1.35, far / (RIG.upperArm + RIG.hand - 0.005)));
  const upper = RIG.upperArm * stretch;
  const fore = RIG.hand * stretch;
  const span = Math.min(far, upper + fore - 0.001);
  const angle = (a: number, b: number): number => Math.acos(Math.max(-1, Math.min(1, (a * a + span * span - b * b) / (2 * a * span))));
  const atShoulder = angle(upper, fore);
  for (const arm of [armR, armL]) {
    if (!arm) continue;
    arm.scale.y = stretch;
    arm.rotation.x = Math.atan2(-dz, -dy) + atShoulder;
    (arm.userData.joint as THREE.Object3D | undefined)?.rotation.set(-(atShoulder + angle(fore, upper)), 0, 0);
  }
}
