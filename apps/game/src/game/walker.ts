import * as THREE from 'three';
import { onLand } from '../render/ps1';
import { buildFigure, FIGURE_SCALE, RIG, type Look } from './effects';

const WALK = 1.6;
const RUN = 4.8;
/** Crouched, and with the gun up at the eye: slower, steadier. */
const CROUCH = 0.8;
const AIMING = 1.1;

/** The gun's frame sits this far up the arm from the hand (its grip is at -0.3 in it). */
const GUN_IN_HAND = RIG.upperArm + RIG.hand - 0.25;
/** Half an arm: the poses below place the arm's middle, as the old rigid arms did. */
const HALF_ARM = 0.25;

const SHADOW = new THREE.CircleGeometry(0.55, 10).rotateX(-Math.PI / 2);
const SHADOW_MATERIAL = onLand(new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35, depthWrite: false }));

/**
 * A person on foot: the patrol officer when the player gets out, or a driver
 * who climbed out of a wreck. Walks toward a direction (player) or a target
 * point (driver), swings arms and legs, and stands still when there.
 */
export class Walker {
  readonly figure: THREE.Group;
  /** How much brisker than an ordinary walker. */
  pace = 1;
  /** A dark disc on the ground under the person, so they read from high above. */
  readonly shadow: THREE.Mesh;
  x: number;
  z: number;
  heading: number;
  vx = 0;
  vz = 0;
  /** Metres above the road, on a ramp or its bridge. */
  height = 0;
  /** Where a driver walks to: the shoulder, away from the road. */
  target: { x: number; z: number } | null = null;
  /** Hit by a vehicle: the figure became a piece of debris. */
  down = false;
  /** Moved by the works (game/works.ts), not by the street's people. */
  scripted = false;
  /** Runs to its target (a medic) instead of walking. */
  hurry = false;
  private phase = 0;
  /** 0..1: the gun coming out of the holster, and coming up to the eye. */
  private ready = 0;
  private raise = 0;
  private breath = 0;
  /** Holding a gun up: 1 in one hand, 2 in both. */
  aim: 0 | 1 | 2 = 0;
  /** The gun up at the eye (right button), not at the low ready. */
  aiming = false;
  /** Down on one knee. */
  crouch = false;
  /** The gun's jump after a shot, dying away. */
  kick = 0;
  /**
   * Carrying something by two handles at hip height (a stretcher, a cable): 'front' has the
   * load behind, arms hanging back to the handles; 'back' has it ahead, arms reaching forward.
   */
  carry: 'front' | 'back' | 'pull' | null = null;
  private held: THREE.Object3D | null = null;

  constructor(x: number, z: number, heading: number, shirt: string, look: Look = {}) {
    this.figure = buildFigure(shirt, look);
    this.shadow = new THREE.Mesh(SHADOW, SHADOW_MATERIAL);
    this.shadow.renderOrder = -4;
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.sync();
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** Moves by a wanted direction (any length, 0 = stand) on the ground. */
  /** `face`: the heading to turn to whatever way it walks (the officer looks at the mouse). */
  move(dt: number, dirX: number, dirZ: number, run: boolean, face: number | null = null): void {
    const length = Math.hypot(dirX, dirZ);
    const pace = (this.crouch ? CROUCH : this.aiming && this.aim ? AIMING : run ? RUN : WALK) * this.pace;
    this.kick = Math.max(0, this.kick - dt * 7);
    const wantX = length > 0.01 ? (dirX / length) * pace : 0;
    const wantZ = length > 0.01 ? (dirZ / length) * pace : 0;
    const blend = Math.min(1, dt * 10);
    this.vx += (wantX - this.vx) * blend;
    this.vz += (wantZ - this.vz) * blend;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    if (face !== null || this.speed > 0.2) {
      const facing = face ?? Math.atan2(this.vx, this.vz);
      let turn = facing - this.heading;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      this.heading += turn * Math.min(1, dt * 12);
    }
    this.phase += this.speed * dt * 4.5;
    this.breath += dt;
    const toward = (value: number, goal: number, rate: number): number => value + Math.sign(goal - value) * Math.min(Math.abs(goal - value), dt * rate);
    this.ready = toward(this.ready, this.aim ? 1 : 0, 5);
    this.raise = toward(this.raise, this.aim && this.aiming ? 1 : 0, 8);
    this.sync();
  }

  /** Puts a gun in the right hand (null: holstered). */
  hold(gun: THREE.Object3D | null, hands: 0 | 1 | 2): void {
    this.held?.removeFromParent();
    this.held = gun;
    this.aim = gun ? hands : 0;
    if (gun) {
      // In the gun hand; the gun's frame starts up the forearm, its grip in the palm.
      const arm = this.figure.children[2];
      const hand = ((arm?.userData.joint as THREE.Object3D | undefined)?.userData.hand as THREE.Object3D | undefined) ?? arm;
      hand?.add(gun);
      gun.position.set(0, GUN_IN_HAND, 0);
    }
    // A gun just drawn comes up from the holster at the hip.
    this.ready = 0;
    this.raise = 0;
    this.sync();
  }

  /** Where shots leave from: the muzzle, about at chest height in front. */
  muzzle(): { x: number; y: number; z: number } {
    // The end of the barrel of the gun in the hand, where there is one.
    const end = this.held?.getObjectByName('muzzle');
    if (end) {
      this.figure.updateMatrixWorld(true);
      const at = end.getWorldPosition(new THREE.Vector3());
      return { x: at.x, y: at.y, z: at.z };
    }
    const reach = this.aiming ? 0.9 : 0.6;
    const y = this.height + (this.crouch ? 0.9 : 1.25) - (this.aiming ? 0 : 0.3);
    return { x: this.x + Math.sin(this.heading) * reach, y, z: this.z + Math.cos(this.heading) * reach };
  }

  /**
   * The bore's line on the ground: from the breech to the muzzle of the gun in the hand
   * (owner, 21/12: two points on the gun, so the shot always leaves straight down the barrel).
   */
  barrel(): number {
    const end = this.held?.getObjectByName('muzzle');
    const start = this.held?.getObjectByName('breech');
    if (!end || !start) return this.heading;
    this.figure.updateMatrixWorld(true);
    const a = start.getWorldPosition(new THREE.Vector3());
    const b = end.getWorldPosition(new THREE.Vector3());
    return Math.hypot(b.x - a.x, b.z - a.z) > 0.02 ? Math.atan2(b.x - a.x, b.z - a.z) : this.heading;
  }

  /** How far the muzzle sits to the officer's right of his middle, m. */
  gunSide(): number {
    const m = this.muzzle();
    return -(m.x - this.x) * Math.cos(this.heading) + (m.z - this.z) * Math.sin(this.heading);
  }

  /** Walks to `target`, if there is one, and stops there. */
  follow(dt: number, run: boolean): void {
    if (!this.target) return this.move(dt, 0, 0, false);
    const dx = this.target.x - this.x;
    const dz = this.target.z - this.z;
    if (Math.hypot(dx, dz) < 0.4) {
      this.target = null;
      return this.move(dt, 0, 0, false);
    }
    this.move(dt, dx, dz, run);
  }

  private sync(): void {
    const figure = this.figure;
    // Crouched and moving: a low walk on bent knees (owner, 21/12: not hunched over), not the kneel.
    const sneak = this.crouch ? Math.min(1, this.speed / 0.6) : 0;
    figure.position.set(this.x, this.height + (this.crouch ? 0.47 + 0.12 * sneak : 0.75) * FIGURE_SCALE, this.z);
    this.shadow.position.set(this.x, this.height + 0.07, this.z);
    figure.rotation.set(0, this.heading, 0);
    // Parts (buildFigure): head, torso, gun arm (the figure's right, -x), other arm, and the legs.
    const [head, torso, armL, armR, legL, legR] = figure.children;
    const stride = Math.min(1, this.speed / 4);
    const moving = Math.min(1, this.speed / 1.2);
    const swing = Math.sin(this.phase) * Math.min(this.crouch ? 0.3 : 0.75, this.speed * 0.22);
    const idle = Math.sin(this.breath * 1.7) * (1 - moving);
    // The step lifts the body at each footfall; running leans it in; a shot rocks it back.
    figure.position.y += (Math.abs(Math.cos(this.phase)) - 0.6) * 0.06 * moving * FIGURE_SCALE + idle * 0.006;
    figure.rotation.order = 'YXZ';
    figure.rotation.x = (this.crouch ? 0.14 * (1 - sneak) + 0.04 * sneak : stride * 0.2) - this.kick * 0.07;
    // Weight from foot to foot when standing still; the hips roll with the step.
    figure.rotation.z = Math.sin(this.breath * 0.4) * 0.015 * (1 - moving) + Math.sin(this.phase) * 0.03 * moving;
    if (torso) {
      torso.rotation.y = swing * 0.25 * (1 - this.raise);
      torso.rotation.x = idle * 0.02;
    }
    if (head) {
      head.rotation.y = -swing * 0.12 * (1 - this.raise);
      // Looking where it goes; down the sights when aiming.
      head.rotation.x = 0.06 * stride + this.raise * 0.12;
    }
    const joint = (part: THREE.Object3D | undefined): THREE.Object3D | undefined => part?.userData.joint as THREE.Object3D | undefined;
    if (armL && armR) {
      // Poses: [rotation x, rotation y, the arm's middle x, y, z], blended free → ready → aiming.
      type Pose = [number, number, number, number, number];
      const [sx, sy] = [RIG.shoulder.x, RIG.shoulder.y - HALF_ARM];
      const freeL: Pose = [swing * 1.1 + idle * 0.03, 0, -sx, sy, 0];
      const freeR: Pose = [-swing * 1.1 - idle * 0.03, 0, sx, sy, 0];
      const two = this.aim === 2;
      const readyL: Pose = [-0.75 - this.kick * 0.4 + idle * 0.03, 0, -0.27, 0.17, 0.17];
      const readyR: Pose = two ? [-0.85 + idle * 0.03, -0.6, 0.08, 0.14, 0.2] : [-swing * 0.4, 0, sx, sy, 0];
      const aimL: Pose = [-Math.PI / 2 - this.kick * 0.5, 0, -0.27, 0.33, 0.25];
      // Long guns: the other hand under the fore-end; the revolver: both hands on the grip.
      const aimR: Pose = two ? [-Math.PI / 2 + 0.08 - this.kick * 0.5, -0.62, 0.1, 0.29, 0.33] : [-Math.PI / 2 + 0.12 - this.kick * 0.5, -0.5, 0.04, 0.31, 0.24];
      const mix = (a: Pose, b: Pose, c: Pose): Pose =>
        a.map((value, n) => {
          const mid = value + ((b[n] ?? 0) - value) * this.ready;
          return mid + ((c[n] ?? 0) - mid) * this.raise;
        }) as Pose;
      const place = (arm: THREE.Object3D, [rx, ry, px, py, pz]: Pose, out: number): void => {
        // Yaw after the swing, so a turned arm points across the body rather than twisting on itself.
        arm.rotation.order = 'YXZ';
        arm.rotation.set(rx, ry, out);
        // From the arm's middle back up to its shoulder.
        const down = new THREE.Vector3(0, -HALF_ARM, 0).applyEuler(arm.rotation);
        arm.position.set(px - down.x, py - down.y, pz - down.z);
      };
      const loose = 1 - this.ready;
      if (this.carry && this.ready < 0.05) {
        // Both hands on the load: no swing, the elbows only a little bent.
        const reach = this.carry === 'front' ? 0.22 : this.carry === 'back' ? -0.55 : -0.95;
        const sway = swing * 0.12;
        const spread = this.carry === 'pull' ? 0.05 : -0.16;
        place(armL, [reach + sway, 0, -sx, sy, 0], spread);
        place(armR, [reach - sway, 0, sx, sy, 0], -spread);
        const elbow = this.carry === 'front' ? -0.08 : this.carry === 'back' ? -0.35 : -0.7;
        joint(armL)?.rotation.set(elbow, 0, 0);
        joint(armR)?.rotation.set(elbow, 0, 0);
      } else {
        place(armL, mix(freeL, readyL, aimL), -0.07 * loose);
        place(armR, mix(freeR, readyR, aimR), 0.07 * loose);
      }
      // Elbows: a little bent walking, well bent running, swinging forward with the arm;
      // straight with the gun up, so the bore stays on the line of the arm.
      const bend = (arm: number): number => -(0.18 + 0.9 * stride + Math.max(0, -arm) * 0.6 * moving) - idle * 0.02;
      if (!(this.carry && this.ready < 0.05)) {
        joint(armL)?.rotation.set(bend(freeL[0]) * loose, 0, 0);
        joint(armR)?.rotation.set(bend(freeR[0]) * (two ? loose : 1 - this.raise), 0, 0);
      }
    }
    if (legL && legR) {
      const [hx, hy] = [RIG.hip.x * Math.abs(legL.position.x / RIG.hip.x || 1), RIG.hip.y];
      legL.position.set(-hx, hy, 0);
      legR.position.set(hx, hy, 0);
      if (this.crouch && sneak > 0.05) {
        // Walking low: both thighs forward, knees well bent, the step short; the back stays up.
        const step = Math.sin(this.phase) * 0.35;
        const kneel = 1 - sneak;
        legL.rotation.set((-0.85 + step) * sneak + 0.12 * kneel, 0, 0);
        legR.rotation.set((-0.85 - step) * sneak - 1.45 * kneel, 0, 0);
        joint(legL)?.rotation.set((1.35 + Math.max(0, Math.cos(this.phase)) * 0.35) * sneak + 1.5 * kneel, 0, 0);
        joint(legR)?.rotation.set((1.35 + Math.max(0, -Math.cos(this.phase)) * 0.35) * sneak + 1.45 * kneel, 0, 0);
      } else if (this.crouch) {
        // On one knee: the gun side's knee down and its shin back on the ground, the other
        // thigh out in front with the foot flat.
        legL.rotation.set(0.12 + swing * 0.3, 0, 0);
        joint(legL)?.rotation.set(1.5, 0, 0);
        legR.rotation.set(-1.45 - swing * 0.3, 0, 0);
        joint(legR)?.rotation.set(1.45, 0, 0);
      } else {
        // Thighs swing; the knee folds as the leg comes through and on landing.
        const lift = 0.2 + 0.95 * stride;
        legL.rotation.set(-swing, 0, 0);
        legR.rotation.set(swing, 0, 0);
        joint(legL)?.rotation.set((Math.max(0, Math.cos(this.phase)) * lift + 0.05) * moving + 0.02, 0, 0);
        joint(legR)?.rotation.set((Math.max(0, -Math.cos(this.phase)) * lift + 0.05) * moving + 0.02, 0, 0);
      }
    }
  }
}
