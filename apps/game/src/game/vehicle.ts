import { RAMP_HALF } from '../world/ramps';
import { SURFACE_DRAG, SURFACE_GRIP, type Surface, type Track } from '../world/track';
import type { CarModel } from './car';

const GRAVITY = 9.81;

/**
 * How a vehicle is built and how it drives. Numbers are SI (kg, m, N·m, N). The
 * patrol utility (tipo Blazer) is tall and heavy; the trucks are much heavier
 * and slower; the cars are light.
 */
export interface VehicleSpec {
  mass: number;
  /** Centre of gravity height: high and narrow tips over sooner. */
  cgHeight: number;
  /** Share of the wheelbase from the CG to the front axle (0.5 = balanced). */
  frontShare: number;
  /** Peak engine torque, N·m, near `peakRpm`. */
  torque: number;
  peakRpm: number;
  redline: number;
  gears: readonly number[];
  reverse: number;
  final: number;
  /** Tyre radius used by the drivetrain, m. */
  tyre: number;
  /** Total brake force, N. */
  brake: number;
  /** Aerodynamic drag, N per (m/s)². */
  drag: number;
  /** Tyre grip on asphalt, 1 = a good 1990s tyre. */
  grip: number;
  /** Maximum steering angle at walking pace, rad. */
  maxSteer: number;
  /**
   * Multiplies the yaw inertia of the box: a motorcycle's spinning wheels and
   * its rider hold it steadier than its size says. 1 if absent.
   */
  inertiaScale?: number;
  /** Share of the engine's pull that goes to the front wheels (0 = rear-wheel drive). */
  frontDrive?: number;
  /** Fuel tank, litres. By default from the mass: a bike 12, a car 55, a heavy vehicle 300. */
  tank?: number;
}

export const PATROL_UTILITY: VehicleSpec = {
  mass: 1780,
  cgHeight: 0.78,
  frontShare: 0.48,
  // Owner, 21/12: more pull from the front wheels, gears that stretch further by hand, more
  // speed and more bite in the bends. Four-wheel drive leaning to the front; a long-stroke
  // engine that keeps pulling to 6000 rpm.
  torque: 360,
  peakRpm: 3000,
  redline: 6000,
  gears: [3.5, 2.15, 1.45, 1.05, 0.8],
  reverse: 3.5,
  final: 3.42,
  tyre: 0.36,
  brake: 15000,
  drag: 0.82,
  grip: 1.05,
  maxSteer: 0.6,
  frontDrive: 0.6,
};

export const CAR: VehicleSpec = {
  mass: 1050,
  cgHeight: 0.5,
  frontShare: 0.45,
  torque: 150,
  peakRpm: 3500,
  redline: 6200,
  gears: [3.6, 2.1, 1.4, 1.0, 0.82],
  reverse: 3.3,
  final: 3.9,
  tyre: 0.3,
  brake: 9000,
  drag: 0.65,
  grip: 0.95,
  maxSteer: 0.62,
};

export const TRUCK: VehicleSpec = {
  mass: 9000,
  cgHeight: 1.4,
  frontShare: 0.3,
  torque: 900,
  peakRpm: 1600,
  redline: 2600,
  gears: [7.5, 4.6, 2.8, 1.7, 1.0],
  reverse: 7,
  final: 5.3,
  tyre: 0.52,
  brake: 60000,
  drag: 3.2,
  grip: 0.8,
  maxSteer: 0.5,
};

export const BUS: VehicleSpec = {
  mass: 12000,
  cgHeight: 1.5,
  frontShare: 0.45,
  torque: 1100,
  peakRpm: 1500,
  redline: 2500,
  gears: [6.8, 4.1, 2.5, 1.5, 1.0],
  reverse: 6.5,
  final: 5.6,
  tyre: 0.52,
  brake: 80000,
  drag: 4,
  grip: 0.8,
  maxSteer: 0.5,
};

export const MOTO: VehicleSpec = {
  mass: 230,
  // Rider and bike crouch low; with a higher CG, braking unloads the rear and it spins.
  cgHeight: 0.42,
  frontShare: 0.5,
  torque: 55,
  peakRpm: 6500,
  redline: 9000,
  gears: [3.0, 2.0, 1.5, 1.2, 1.0],
  reverse: 3,
  final: 3.0,
  tyre: 0.3,
  brake: 1900,
  drag: 0.22,
  grip: 1.0,
  maxSteer: 0.42,
  inertiaScale: 3,
};

/** Pacejka-like tyre curve: grip rises with slip, peaks near 0.17 rad, then falls off a little. */
function tyre(slip: number): number {
  return Math.sin(1.45 * Math.atan(7 * slip));
}

/** Engine torque at an rpm, as a share of the peak: a broad hump. */
function torqueShare(rpm: number, peak: number, redline: number): number {
  if (rpm >= redline) return 0;
  const x = rpm / peak;
  return Math.max(0.35, 1 - 0.35 * (x - 1) * (x - 1));
}

/**
 * A vehicle as a rigid body on the ground plane: position, velocity and yaw, two
 * axles with a tyre model each, weight that moves between the axles, an engine
 * with an automatic gearbox, rear-wheel drive, a handbrake that locks the rear,
 * and a roll state for tipping over. The CarModel is only its picture.
 */
export class Vehicle {
  /** Grip of every road surface for the weather: 1 dry, less in the rain (see sky.ts). */
  static weather = 1;
  x = 0;
  z = 0;
  vx = 0;
  vz = 0;
  heading = 0;
  /** Yaw rate, rad/s, about +y. */
  omega = 0;

  /** Driver inputs, set by the player or the traffic controller. */
  throttle = 0;
  brake = 0;
  handbrake = 0;
  /** Wanted front wheel angle, rad (+ turns left). */
  steerTarget = 0;
  /** A bent front axle after a hard frontal hit: the wheels point off by this much, and the car pulls. */
  steerBias = 0;
  /** Tyres shot flat (front left, front right, rear left, rear right): little grip, and the car pulls. */
  readonly flat = [false, false, false, false];

  steer = 0;
  gear = 1;
  reversing = false;
  /** Gears by hand (the player's Q and E): no shifting by itself, and a rev limiter. */
  manual = false;
  rpm = 900;
  /**
   * Longitudinal and lateral acceleration in the body frame as its load feels it, m/s²
   * (suspension, weight transfer): what the tyres push, without gravity's pull down a slope.
   */
  ax = 0;
  ay = 0;
  /** Rear axle slip angle, rad (+ when the rear slides to the left): the steering assist reads it. */
  slipAngleRear = 0;
  /** 0..1, how hard the front and rear tyres slide: skid marks, smoke and dust. */
  slideFront = 0;
  /** 0..1: how hard the tyres bite under the brakes (a straight stop); they sing and leave a faint mark. */
  braking = 0;
  slideRear = 0;

  /** Roll about the forward axis, rad; ±π/2 on its side, π on the roof. */
  roll = 0;
  /** Lateral speed change from blows since the last step (m/s, + to the left). */
  private sideShock = 0;
  /** The quarter turn the body rests nearest, to count each face that hits the ground. */
  private lastFace = 0;
  /** Faces of the body that hit the ground rolling over: one per quarter turn. */
  tumbles = 0;
  rollRate = 0;

  trackIndex = -1;
  /** Metres above the road, on a ramp or its bridge, and how steep it is there (+ nose up). */
  height = 0;
  climb = 0;
  lateral = 0;
  surface: Surface = 'asphalt';
  /** No driver input any more: crashed or rolled. */
  wrecked = false;
  /** Engine health, 1 = new. Below ~0.5 it smokes, below 0.15 it catches fire, at 0 it is dead. */
  health = 1;
  burning = false;
  /** Seconds on fire; the body chars as it burns. */
  burnTime = 0;
  /** Fuel in the tank, litres: the engine dies when it runs dry. */
  fuel: number;
  readonly tank: number;
  /** Litres per second running out of a punctured tank. */
  fuelLeak = 0;
  /** A holed radiator: the engine heats up while it runs. */
  radiatorLeak = false;
  /** Engine heat, 0 cold to 1 seized: past ~0.8 it hurts the engine. */
  heat = 0;
  /** How hard each side of the body was hit, summed m/s: the HUD's damage map. */
  readonly dents = { front: 0, rear: 0, left: 0, right: 0 };
  /** World points where a bare axle scraped the ground this step, with the speed there. */
  readonly scrapes: { x: number; z: number; speed: number }[] = [];

  readonly halfLength: number;
  readonly halfWidth: number;
  readonly inertia: number;
  private readonly front: number;
  private readonly rear: number;

  constructor(
    readonly model: CarModel,
    readonly spec: VehicleSpec,
  ) {
    this.tank = spec.tank ?? (spec.mass > 5000 ? 300 : spec.mass < 400 ? 12 : 55);
    this.fuel = this.tank;
    this.halfLength = model.length / 2;
    this.halfWidth = model.width / 2;
    this.inertia = ((spec.mass * (model.length * model.length + model.width * model.width)) / 12) * (spec.inertiaScale ?? 1);
    const wheelbase = model.axleFront - model.axleRear;
    this.front = wheelbase * spec.frontShare;
    this.rear = wheelbase - this.front;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** Speed along the vehicle's nose, m/s (negative backing up). */
  get forwardSpeed(): number {
    return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading);
  }

  get rolledOver(): boolean {
    // By the angle's cosine: a car that rolled all the way round and back on its wheels is not.
    return Math.cos(this.roll) < 0.765;
  }

  place(x: number, z: number, heading: number, speed = 0): void {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.vx = Math.sin(heading) * speed;
    this.vz = Math.cos(heading) * speed;
    this.omega = 0;
    this.height = 0;
    this.climb = 0;
    this.sideShock = 0;
  }

  /** Point velocity of a body-fixed point at world offset (rx, rz) from the CG. */
  pointVelocity(rx: number, rz: number): { x: number; z: number } {
    return { x: this.vx + this.omega * rz, z: this.vz - this.omega * rx };
  }

  step(dt: number, track: Track): void {
    const spec = this.spec;
    const located = track.locate(this.x, this.z, this.trackIndex);
    this.trackIndex = located.index;
    this.lateral = located.lateral;
    this.surface = located.surface;
    // On a ramp it goes up with it; off the edge of one it comes down.
    const ramp = track.onRamp.near(this.x, this.z, RAMP_HALF + 0.6, this.height);
    const before = this.height;
    this.height = ramp ? ramp.height : this.height > 0 ? Math.max(0, this.height - 7 * dt) : Math.min(0, this.height + 7 * dt);
    if (ramp) this.surface = 'asphalt';
    const run = this.forwardSpeed * dt;
    // Heights come a metre at a time: the slope is their running mean.
    if (Math.abs(run) > 1e-4) this.climb += ((ramp ? Math.max(-3, Math.min(3, (this.height - before) / run)) : 0) - this.climb) * Math.min(1, Math.abs(run) / 3);

    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    // Forward f = (sin, cos); left l = (cos, -sin): the way the nose turns when heading grows.
    const vLong = this.vx * sin + this.vz * cos;
    const vLat = this.vx * cos - this.vz * sin;

    // Steering: a real wheel takes time to turn; less lock at speed.
    const rate = 2.4 * dt;
    this.steer += Math.max(-rate, Math.min(rate, this.steerTarget + this.steerBias - this.steer));

    const wheels = this.model.wheels;
    const grip = (index: number): number => (wheels[index] ? (this.flat[index] ? 0.45 : 1) : 0.15);
    const frontGrip = (grip(0) + grip(1)) / 2;
    const rearGrip = (grip(2) + grip(3)) / 2;
    const onSide = this.rolledOver;
    const mu = SURFACE_GRIP[this.surface] * spec.grip * Vehicle.weather * (onSide ? 0.4 : 1);

    // Weight moves to the front under braking and to the rear under power.
    const weight = spec.mass * GRAVITY;
    const wheelbase = this.front + this.rear;
    const shift = (spec.mass * this.ax * spec.cgHeight) / wheelbase;
    const loadFront = Math.max(0.15 * weight, (this.rear / wheelbase) * weight - shift);
    const loadRear = Math.max(0.15 * weight, (this.front / wheelbase) * weight + shift);

    // Front wheel frame.
    const sinF = Math.sin(this.heading + this.steer);
    const cosF = Math.cos(this.heading + this.steer);
    const vfx = this.vx + this.omega * this.front * cos;
    const vfz = this.vz - this.omega * this.front * sin;
    const vrx = this.vx - this.omega * this.rear * cos;
    const vrz = this.vz + this.omega * this.rear * sin;
    const vfLong = vfx * sinF + vfz * cosF;
    const vfLat = vfx * cosF - vfz * sinF;
    const vrLong = vrx * sin + vrz * cos;
    const vrLat = vrx * cos - vrz * sin;

    const slipFront = Math.atan2(vfLat, Math.max(Math.abs(vfLong), 1.5));
    const slipRear = Math.atan2(vrLat, Math.max(Math.abs(vrLong), 1.5));
    this.slipAngleRear = vrLong > 2 ? slipRear : 0;
    const maxFront = mu * loadFront * frontGrip;
    const handbrake = onSide ? 0 : this.handbrake;
    const maxRear = mu * loadRear * rearGrip * (1 - 0.55 * handbrake);
    let fyFront = -tyre(slipFront) * maxFront;
    let fyRear = -tyre(slipRear) * maxRear;

    // Engine and gearbox (automatic unless `manual`), rear-wheel drive unless `frontDrive`.
    const driven = !this.wrecked && !onSide && this.health > 0 && this.fuel > 0;
    const ratio = this.reversing ? spec.reverse : (spec.gears[this.gear - 1] ?? 1);
    const wheelRpm = (Math.abs(vrLong) / spec.tyre) * (60 / (2 * Math.PI));
    this.rpm = Math.max(900, wheelRpm * ratio * spec.final);
    if (!this.reversing && !this.manual) {
      if (this.rpm > spec.redline * 0.88 && this.gear < spec.gears.length) this.gear += 1;
      else if (this.rpm < spec.peakRpm * 0.6 && this.gear > 1) this.gear -= 1;
    }
    let drive = 0;
    // Past the red line by hand, the limiter cuts the fuel.
    const limited = this.manual && this.rpm > spec.redline;
    if (driven && this.throttle > 0 && !limited) {
      // A hurt engine pulls less.
      const torque = spec.torque * torqueShare(this.rpm, spec.peakRpm, spec.redline) * (0.35 + 0.65 * this.health);
      drive = (this.throttle * torque * ratio * spec.final * 0.85) / spec.tyre;
      if (this.reversing) drive = -drive;
    } else if (driven && Math.abs(vrLong) > 1) {
      // Off the throttle in gear, the engine holds the car back: more in a low gear, at
      // high revs. Coasting from 70 km/h loses some 5 km/h a second, as a car does.
      const drag = spec.torque * 0.3 * Math.min(1.6, this.rpm / spec.peakRpm);
      drive = -(Math.sign(vrLong) * drag * ratio * spec.final * 0.85) / spec.tyre;
    }
    const brakeForce = this.brake * spec.brake;
    const brakeFront = brakeForce * 0.62 * Math.sign(vfLong) * Math.min(1, Math.abs(vfLong) * 2);
    const brakeRear = brakeForce * 0.38 * Math.sign(vrLong) * Math.min(1, Math.abs(vrLong) * 2);
    // A locked rear axle drags at the sliding limit.
    const lockRear = handbrake * maxRear * 0.9 * Math.sign(vrLong) * Math.min(1, Math.abs(vrLong));
    // The front wheels pull along where they point, so the pull draws the nose into a bend.
    const toFront = spec.frontDrive ?? 0;
    let fxRear = drive * (1 - toFront) - brakeRear - lockRear;
    let fxFront = drive * toFront - brakeFront;

    // Friction circle: what goes into driving or braking is taken from cornering.
    const circle = (fx: number, fy: number, max: number): [number, number, number] => {
      const total = Math.hypot(fx, fy);
      if (total <= max || total === 0) return [fx, fy, total / Math.max(max, 1)];
      const scale = max / total;
      return [fx * scale, fy * scale, total / Math.max(max, 1)];
    };
    let useFront: number;
    let useRear: number;
    [fxFront, fyFront, useFront] = circle(fxFront, fyFront, maxFront);
    [fxRear, fyRear, useRear] = circle(fxRear, fyRear, maxRear);
    this.slideFront = Math.max(0, Math.min(1, (Math.abs(vfLat) - 1.5) / 5)) * (useFront > 0.6 ? 1 : 0.5);
    this.slideRear = Math.max(
      Math.min(1, (Math.abs(vrLat) - 1.5) / 5) * (useRear > 0.6 ? 1 : 0.5),
      handbrake * Math.min(1, Math.abs(vrLong) / 8),
      drive * (1 - toFront) > maxRear * 1.15 ? 0.8 : 0,
    );

    // Forces in the world.
    let fx = fxFront * sinF + fyFront * cosF + fxRear * sin + fyRear * cos;
    let fz = fxFront * cosF - fyFront * sinF + fxRear * cos - fyRear * sin;
    // Tumbling over, the wheels are off the ground half the time and the body bounces along:
    // no tyre holds it, it goes on across the ground, losing speed at each face that lands
    // (stepRoll) and a little in between. Before, the side grip stopped it dead and it
    // rolled over on the spot.
    const tumbling = Math.abs(this.rollRate) > 3;
    if (tumbling) {
      fx = 0;
      fz = 0;
    }
    const speed = Math.hypot(this.vx, this.vz);
    if (speed > 0.01) {
      // A wreck's crushed wheels and bent axles drag, so it stops instead of rolling on.
      const rolling = tumbling ? 0.1 * weight : 0.015 * weight * SURFACE_DRAG[this.surface] * (onSide ? 25 : this.wrecked ? 10 : 1);
      const resist = Math.min(rolling + spec.drag * speed * speed, (speed * spec.mass) / dt);
      fx -= (this.vx / speed) * resist;
      fz -= (this.vz / speed) * resist;
    }

    // Yaw torque: the front axle sits at +front along f, the rear at -rear.
    const frontLat = fxFront * Math.sin(this.steer) + fyFront * Math.cos(this.steer);
    const rearLat = fyRear;
    let torque = this.front * frontLat - this.rear * rearLat;

    // A bare axle drags on the ground at its corner: the pull to that side comes from here.
    this.scrapes.length = 0;
    wheels.forEach((wheel, index) => {
      if (wheel || onSide) return;
      const along = index < 2 ? this.model.axleFront : this.model.axleRear;
      // Even wheels sit at local -x, which is the right side (local +x is left).
      const across = index % 2 === 0 ? -this.halfWidth : this.halfWidth;
      const rx = sin * along + cos * across;
      const rz = cos * along - sin * across;
      const pv = this.pointVelocity(rx, rz);
      const pointSpeed = Math.hypot(pv.x, pv.z);
      if (pointSpeed < 0.05) return;
      const scrape = Math.min(0.55 * mu * (weight / 4), (pointSpeed * spec.mass) / (4 * dt));
      const sx = (-pv.x / pointSpeed) * scrape;
      const sz = (-pv.z / pointSpeed) * scrape;
      fx += sx;
      fz += sz;
      torque += rz * sx - rx * sz;
      this.scrapes.push({ x: this.x + rx, z: this.z + rz, speed: pointSpeed });
    });
    // Sliding on its side or roof: the body itself scrubs the spin away.
    if (onSide && !tumbling) torque -= this.omega * this.inertia * 1.5;
    if (tumbling) torque = -this.omega * this.inertia * 0.3;

    // Gravity down the slope and into the banked bend. Standing still with no throttle the
    // driver's foot (or the handbrake) holds it.
    let pullX = 0;
    let pullZ = 0;
    if (speed >= 0.3 || drive !== 0) {
      const { relief } = track;
      const along = -relief.grade(this.trackIndex) * GRAVITY;
      const across = relief.bankAt(this.trackIndex, this.lateral) * GRAVITY;
      const tx = track.tx(this.trackIndex);
      const tz = track.tz(this.trackIndex);
      // Off the road the land's own slope takes over from the road's.
      const off = Math.max(0, Math.min(1, (Math.abs(this.lateral) - track.layout.edge(this.trackIndex, this.lateral) - 5) / 6));
      pullX = (along * tx - across * tz) * (1 - off);
      pullZ = (along * tz + across * tx) * (1 - off);
      if (ramp && Math.abs(ramp.height) > 0.1) {
        pullX = -this.climb * sin * GRAVITY;
        pullZ = -this.climb * cos * GRAVITY;
      } else if (off > 0) {
        const { land } = track;
        pullX -= ((land.height(this.x + 4, this.z) - land.height(this.x - 4, this.z)) / 8) * GRAVITY * off;
        pullZ -= ((land.height(this.x, this.z + 4) - land.height(this.x, this.z - 4)) / 8) * GRAVITY * off;
      }
    }
    this.vx += (fx / spec.mass + pullX) * dt;
    this.vz += (fz / spec.mass + pullZ) * dt;
    this.omega += (torque / this.inertia) * dt;
    // At walking pace with nothing pushing, settle instead of creeping.
    if (speed < 0.3 && drive === 0) {
      this.vx *= 0.9;
      this.vz *= 0.9;
      this.omega *= 0.9;
    }
    this.heading += this.omega * dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    this.ax = this.ax + ((fx * sin + fz * cos) / spec.mass - this.ax) * Math.min(1, dt * 12);
    this.braking = this.brake > 0.5 && this.forwardSpeed > 5 && this.surface === 'asphalt' ? Math.max(0, Math.min(1, (-this.ax - 5) / 3)) : 0;
    this.ay = this.ay + ((fx * cos - fz * sin) / spec.mass - this.ay) * Math.min(1, dt * 12);

    // How steep the land falls across the car (off the road, where it is not flat).
    let across = 0;
    if (this.surface !== 'asphalt') {
      const { land } = track;
      const gx = (land.height(this.x + 2, this.z) - land.height(this.x - 2, this.z)) / 4;
      const gz = (land.height(this.x, this.z + 2) - land.height(this.x, this.z - 2)) / 4;
      across = Math.abs(gx * Math.cos(this.heading) - gz * Math.sin(this.heading));
    }
    this.stepRoll(dt, vLat, across);

    this.stepEngine(dt);
    if (this.health < 0.15 && this.health > -1) this.burning = true;
    if (this.burning) {
      this.burnTime += dt;
      this.health = Math.max(0, this.health - 0.03 * dt);
    }
  }

  /** True while the engine turns: it burns fuel, and with a holed radiator it heats. */
  get running(): boolean {
    return this.health > 0 && this.fuel > 0 && !this.rolledOver;
  }

  /**
   * Fuel and heat. Consumption follows throttle and revs (a big engine drinks more),
   * a punctured tank drains on its own, and a holed radiator heats the engine until
   * it hurts it.
   */
  private stepEngine(dt: number): void {
    const spec = this.spec;
    if (this.running) {
      const load = this.throttle * (this.rpm / spec.redline);
      this.fuel -= (spec.torque / 150) * (0.00025 + 0.0065 * load) * dt;
    }
    this.fuel = Math.max(0, this.fuel - this.fuelLeak * dt);
    if (this.radiatorLeak && this.running) this.heat = Math.min(1, this.heat + (0.006 + 0.02 * this.throttle) * dt);
    else this.heat = Math.max(0, this.heat - 0.01 * dt);
    if (this.heat > 0.8) this.health = Math.max(0, this.health - (this.heat - 0.8) * 0.15 * dt);
  }

  /** Damage to the engine from a hit: the front takes it hardest. */
  hurt(deltaV: number, frontal: boolean): void {
    if (deltaV < 2) return;
    this.health = Math.max(0, this.health - deltaV * (frontal ? 0.045 : 0.015));
  }

  /**
   * Tipping over. The stable rests are on the wheels, either side and the roof
   * (multiples of π/2), with unstable edges between: -sin(4θ) does exactly that.
   * Off the asphalt, a hard sideways slide trips the vehicle; a tall one sooner.
   */
  private stepRoll(dt: number, vLat: number, across = 0): void {
    const shock = this.sideShock;
    this.sideShock = 0;
    // How easily it goes over: a tall, narrow vehicle (a van, a truck) sooner than a sedan.
    const stance = this.halfWidth / this.spec.cgHeight;
    const upright = Math.cos(this.roll) > 0.9 && Math.abs(this.rollRate) < 1.5;
    if (upright && this.model.kind !== 'moto') {
      // Off the asphalt, a hard sideways slide digs the wheels in and trips it; on any
      // ground, a hard blow from the side does (a kerb, a guard-rail, a bank, another car).
      // (Owner, 21/12: it went over too easily; a scrape along a wall or a dip onto the
      // shoulder must not do it.)
      const slideTrip = stance * 11;
      const blowTrip = stance * 7;
      let kick = 0;
      // Owner, 21/12: on flat grass a slide is only a slide; it trips the car where the ground
      // falls away across it (a bank, the side of a dip), sooner the steeper it is.
      const trip = slideTrip * (1.6 - Math.min(1, across / 0.5) * 0.8);
      if (this.surface !== 'asphalt' && across > 0.15 && Math.abs(vLat) > trip) kick = Math.abs(vLat) - trip;
      if (Math.abs(shock) > blowTrip) kick = Math.max(kick, (Math.abs(shock) - blowTrip) * 1.4);
      if (kick > 0) {
        const way = Math.abs(shock) > blowTrip ? shock : vLat;
        // Just over the limit it tips onto its side; faster, more turns: about 2 rad/s per m/s
        // over the limit, up to some 3 turns' worth.
        this.rollRate += -Math.sign(way) * Math.min(17, 3 + kick * 1.6);
        // What goes into the roll comes out of the slide.
        const sin = Math.sin(this.heading);
        const cos = Math.cos(this.heading);
        const lat = this.vx * cos - this.vz * sin;
        this.vx -= cos * lat * 0.1;
        this.vz += sin * lat * 0.1;
      }
    }
    // Each time a face of the body hits the ground (each quarter turn), it loses part of
    // its spin and of its slide, and the body takes a blow (main: rollDamage).
    const face = Math.round(this.roll / (Math.PI / 2));
    if (face !== this.lastFace) {
      this.lastFace = face;
      if (Math.abs(this.rollRate) > 3) {
        this.tumbles += 1;
        this.vx *= 0.96;
        this.vz *= 0.96;
      }
    }
    // Tumbling, the spin follows the slide: it rolls over the ground, bouncing a little
    // between landings, about a turn every 12 m; as the slide dies the spin dies with it.
    if (Math.abs(this.rollRate) > 3 && this.model.kind !== 'moto') {
      const along = -Math.sign(this.rollRate) * vLat;
      const follow = Math.sign(this.rollRate) * Math.min(17, Math.max(0, along) / 2);
      this.rollRate += (follow - this.rollRate) * Math.min(1, dt * 3);
    }
    // A wheel gone on one side lets that corner sag.
    const wheels = this.model.wheels;
    const sag = ((wheels[0] ? 0 : 1) + (wheels[2] ? 0 : 1) - (wheels[1] ? 0 : 1) - (wheels[3] ? 0 : 1)) * 0.06;
    const rest = Math.round(this.roll / (Math.PI / 2)) * (Math.PI / 2);
    const target = Math.abs(rest) < 0.01 ? sag : rest;
    this.rollRate += (-10 * Math.sin(4 * (this.roll - target)) / 4) * dt * 4;
    // Spinning fast it carries on (the ground blows above take the energy); slow, it settles.
    const fast = Math.abs(this.rollRate) > 4;
    this.rollRate *= Math.exp(-(Math.abs(this.roll - target) < 0.15 && !fast ? 6 : fast ? 0.25 : 0.6) * dt);
    this.roll += this.rollRate * dt;
    if (this.rolledOver) this.wrecked = true;
  }

  /** An impulse (N·s) at a world offset (rx, rz) from the CG. */
  applyImpulse(jx: number, jz: number, rx: number, rz: number): void {
    this.vx += jx / this.spec.mass;
    this.vz += jz / this.spec.mass;
    // A blow from the side: the wheels hold, the body goes on, and it may trip over (stepRoll).
    this.sideShock += (jx * Math.cos(this.heading) - jz * Math.sin(this.heading)) / this.spec.mass;
    this.omega += (rz * jx - rx * jz) / this.inertia;
  }

  /** Moves the picture to the body: yaw, roll, suspension pitch and lean, wheel steer and spin. */
  sync(dt: number): void {
    const root = this.model.root;
    const lift = 0.45 * Math.abs(Math.sin(2 * this.roll)) + (this.halfWidth - 0.45) * Math.abs(Math.sin(this.roll));
    root.position.set(this.x, lift + this.height, this.z);
    root.rotation.order = 'YXZ';
    root.rotation.x = -Math.atan(this.climb);
    root.rotation.y = this.heading;
    root.rotation.z = this.roll;
    const chassis = this.model.chassis;
    const wheels = this.model.wheels;
    const noseSag = ((wheels[0] ? 0 : 1) + (wheels[1] ? 0 : 1) - (wheels[2] ? 0 : 1) - (wheels[3] ? 0 : 1)) * 0.05;
    // Owner, 21/12: the brakes should be felt. The nose dives deeper under braking than it squats
    // under power.
    const dive = this.ax < 0 ? -this.ax * 0.0125 : -this.ax * 0.009;
    chassis.rotation.x = Math.max(-0.07, Math.min(0.1, dive)) + noseSag;
    chassis.rotation.z = Math.max(-0.08, Math.min(0.08, this.ay * 0.011 * (this.spec.cgHeight / 0.6)));
    const spin = (this.forwardSpeed * dt) / this.model.wheelRadius;
    wheels.forEach((wheel, index) => {
      if (!wheel) return;
      wheel.rotation.x += spin;
      if (index < 2) wheel.rotation.y = this.steer;
    });
  }
}
