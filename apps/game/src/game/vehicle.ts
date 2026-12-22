import { RAMP_HALF } from '../world/ramps';
import { SURFACE_DRAG, SURFACE_GRIP, type Surface, type Track } from '../world/track';
import type { CarModel } from './car';
import { Fall, middleAhead } from './fall';
import { poseRider, Ride, type RideSpec } from './ride';

const GRAVITY = 9.81;

/** How far across its way a motorcycle may slide, rad, and the speeds under which it stays up, m/s. */
const SLIDE = { paved: 0.78, loose: 1, caught: 0.47, slow: 25 / 3.6, bite: 36 / 3.6 };

/**
 * How a vehicle is built and how it drives. Numbers are SI (kg, m, N·m, N). The
 * patrol utility is tall and heavy; the trucks are much heavier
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
  /** Share of the engine's pull that goes to the front wheels: 0 (or absent) rear-wheel drive, 1 front, between them a 4x4 that can be switched off (Vehicle.awd). */
  frontDrive?: number;
  /** How much of a crash it shrugs off: at 1.5 a blow hurts it as one two thirds as hard. 1 if absent. */
  tough?: number;
  /** A motorcycle: how it answers its rider's weight (ride.ts). */
  ride?: RideSpec;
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
  // Later the same day: police cars are prepared to last more than to run. The engine came back
  // near the stock one (360 to 300 N·m); brakes, grip and strength went up.
  torque: 300,
  peakRpm: 3000,
  redline: 6000,
  gears: [3.5, 2.15, 1.45, 1.05, 0.8],
  reverse: 3.5,
  final: 3.42,
  tyre: 0.36,
  brake: 17500,
  drag: 0.67,
  grip: 1.06,
  tough: 1.5,
  maxSteer: 0.6,
  frontDrive: 0.6,
};

/**
 * The rest are set by what they do, measured with game/bench.ts, against what the real ones of
 * the 1990s did (owner, 21/12: more realistic), and on a trade-off, as in the old racing games:
 * among the newer ones the patrol pulls away best, the saloon runs fastest, the compact holds
 * and stops best; among the old ones the wagon, the notchback and the beetle, in that order.
 * The heavy ones sit under both curves.
 * Top speeds follow the period's figures (owner, 22/12), within a few km/h where one was found.
 */
export const CAR: VehicleSpec = {
  mass: 1000,
  cgHeight: 0.5,
  // Engine over the driven front wheels.
  frontShare: 0.4,
  frontDrive: 1,
  torque: 172,
  peakRpm: 3500,
  redline: 6200,
  gears: [3.6, 2.1, 1.4, 1.0, 0.82],
  reverse: 3.3,
  final: 4.3,
  tyre: 0.3,
  brake: 10500,
  drag: 0.66,
  grip: 1.04,
  maxSteer: 0.62,
};

/** The saloon: a two-litre, the fastest of the ordinary cars. */
export const SEDAN: VehicleSpec = { ...CAR, mass: 1230, frontShare: 0.41, torque: 160, final: 3.75, drag: 0.4, grip: 0.95, brake: 10000 };

/** The old cars have four gears, low-revving engines, narrow tyres and tired drums. */
export const BEETLE: VehicleSpec = {
  ...CAR,
  // The engine hangs behind the driven rear wheels, and its weight with it.
  frontShare: 0.56,
  frontDrive: 0,
  mass: 820,
  torque: 97,
  peakRpm: 2600,
  redline: 4700,
  gears: [3.8, 2.06, 1.32, 0.89],
  final: 4.375,
  tyre: 0.325,
  drag: 0.68,
  grip: 0.9,
  brake: 7200,
};
export const WAGON: VehicleSpec = { ...BEETLE, mass: 900, torque: 122, peakRpm: 2800, redline: 5000, final: 4.25, tyre: 0.31, drag: 0.7, grip: 0.86, brake: 6900 };
export const NOTCH: VehicleSpec = { ...CAR, frontShare: 0.46, frontDrive: 0, mass: 950, torque: 98, gears: [3.6, 2.05, 1.33, 0.95], final: 3.9, tyre: 0.29, tough: 0.95, drag: 0.475, grip: 0.87, brake: 7300 };

/** The van: tall, a wall to the wind, the beetle's kind of engine geared down. */
export const VAN: VehicleSpec = {
  ...BEETLE,
  mass: 1300,
  frontShare: 0.52,
  cgHeight: 0.85,
  torque: 118,
  gears: [3.8, 2.06, 1.26, 0.82],
  final: 5.0,
  tyre: 0.33,
  drag: 0.95,
  grip: 0.8,
  brake: 8800,
  tough: 0.9,
};

/** The large utility: two tonnes behind a big lazy six, four-wheel drive. */
export const SUV: VehicleSpec = {
  ...PATROL_UTILITY,
  mass: 2050,
  cgHeight: 0.8,
  torque: 285,
  peakRpm: 2200,
  redline: 4800,
  gears: [3.6, 2.2, 1.5, 1.0],
  final: 3.9,
  tyre: 0.38,
  drag: 1.0,
  grip: 0.86,
  brake: 14500,
  tough: 1.2,
  frontDrive: 0.45,
};

/** The JC 20: a heavy diesel pickup, rear-wheel drive; and with the wrecker's boom on it. */
export const DUALLY: VehicleSpec = {
  ...PATROL_UTILITY,
  mass: 2350,
  cgHeight: 0.86,
  torque: 360,
  peakRpm: 1800,
  redline: 3400,
  gears: [4.4, 2.5, 1.5, 1.0, 0.78],
  final: 3.54,
  tyre: 0.395,
  drag: 1.0,
  grip: 0.88,
  brake: 17000,
  tough: 1.3,
  frontDrive: 0,
};
export const WRECKER: VehicleSpec = { ...DUALLY, mass: 2800, drag: 1.15, grip: 0.86, brake: 19000 };

export const TRUCK: VehicleSpec = {
  mass: 9000,
  cgHeight: 1.4,
  frontShare: 0.3,
  torque: 800,
  peakRpm: 1600,
  redline: 2600,
  gears: [7.5, 4.6, 2.8, 1.7, 1.0],
  reverse: 7,
  final: 5.3,
  tyre: 0.52,
  brake: 52000,
  tough: 1.4,
  drag: 3.0,
  grip: 0.75,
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
  // Tall enough a last gear for some 100 km/h on the flat.
  final: 4.8,
  tyre: 0.52,
  brake: 66000,
  tough: 1.4,
  drag: 3.6,
  grip: 0.75,
  maxSteer: 0.5,
};

/** A 125 with its rider: some 12 hp, revving high, a little over 100 km/h. */
export const MOTO: VehicleSpec = {
  mass: 190,
  // Rider and bike crouch low; with a higher CG, braking unloads the rear and it spins.
  cgHeight: 0.42,
  frontShare: 0.5,
  torque: 12.2,
  peakRpm: 7000,
  redline: 9500,
  gears: [2.77, 1.88, 1.45, 1.17, 0.96],
  reverse: 2.8,
  final: 9.2,
  tyre: 0.3,
  brake: 1500,
  tough: 0.6,
  drag: 0.26,
  grip: 1.0,
  maxSteer: 0.42,
  inertiaScale: 3,
  ride: { cg: 0.95, reach: 0.22, tuck: 0.25, lift: 1.9, brace: 0.12 },
};

/**
 * The PRB's 750 with its officer (owner, 21/12: "rápida e mortal"): 80-odd hp on a third of a
 * car's weight, the first to get anywhere. Nothing holds the rider on it.
 */
export const POLICE_MOTO: VehicleSpec = {
  ...MOTO,
  mass: 340,
  torque: 64,
  peakRpm: 7000,
  redline: 9500,
  gears: [2.6, 1.9, 1.5, 1.24, 1.05],
  final: 4.9,
  tyre: 0.315,
  brake: 3150,
  tough: 0.75,
  drag: 0.24,
  grip: 1.04,
  tank: 22,
  ride: { cg: 0.92, reach: 0.22, tuck: 0.22, lift: 1.35, brace: 0.2 },
};

/** Pacejka-like tyre curve: grip rises with slip, peaks near 0.17 rad, then falls off a little. */
function tyre(slip: number): number {
  return Math.sin(1.45 * Math.atan(7 * slip));
}

/**
 * A standing start with the engine revved in neutral (Vehicle.engage), as shares of the red
 * line: below `weak` the engine bogs down, above `hot` the driven wheels break loose.
 */
export const LAUNCH = { weak: 0.42, hot: 0.68 };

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
  /** Out of gear: the throttle only revs the engine, until `engage`. */
  neutral = false;
  /** A 4x4 with all four wheels engaged; off, it goes as rear-wheel drive. Means nothing to the others. */
  awd = true;
  /** How much faster than the road the driven wheels turn after a start with too many revs, m/s. */
  wheelspin = 0;
  /** Revs the clutch still lets the engine keep above the wheels' own, after `engage`. */
  private clutchRevs = 0;
  /** 0..1: the share of its pull an engine gives, coming back from a start with too few revs. */
  private pull = 1;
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
  /** Seconds of extinguisher it has had, and put out for good. */
  dousing = 0;
  doused = false;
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

  /** The rider's weight, on a motorcycle. */
  readonly ride: Ride | null;
  /** A motorcycle that is down: how it slides and tumbles (fall.ts). Null while it stands. */
  fall: Fall | null = null;
  /** How it went down on its own: over backwards, laid down sliding, or thrown over by a tyre that bit again. */
  fell: 'back' | 'low' | 'high' | null = null;
  /** A tyre is locked by the brakes, and how long ago the last one let go, s: it bites again. */
  private locked = false;
  private sinceLock = Infinity;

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
    this.ride = spec.ride ? new Ride(spec.ride) : null;
    this.halfLength = model.length / 2;
    this.halfWidth = model.width / 2;
    this.inertia = ((spec.mass * (model.length * model.length + model.width * model.width)) / 12) * (spec.inertiaScale ?? 1);
    const wheelbase = model.axleFront - model.axleRear;
    this.front = wheelbase * spec.frontShare;
    this.rear = wheelbase - this.front;
  }

  /** A 4x4, whose front axle can be let go. */
  get selectable(): boolean {
    const { frontDrive = 0 } = this.spec;
    return frontDrive > 0 && frontDrive < 1;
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
    this.ride?.reset();
    this.fall = null;
    this.fell = null;
    this.locked = false;
    this.sinceLock = Infinity;
  }

  /** A motorcycle goes down, on the side it was thrown to (+ or -; either one if 0). It does not get up again. */
  goDown(way = 0): void {
    if (!this.ride || this.fall) return;
    this.wrecked = true;
    const side = Math.sign(way) || (Math.random() < 0.5 ? -1 : 1);
    this.fall = new Fall(this.forwardSpeed, this.model.wheelRadius);
    this.rollRate += side * (2.2 + Math.random());
    this.omega += (Math.random() - 0.5) * Math.min(5, this.speed * 0.25);
    // From a wheelie it falls as it stands.
    const { pitch } = this.ride;
    if (pitch > 0) {
      const ahead = middleAhead(pitch, this.model.axleRear);
      this.x += Math.sin(this.heading) * ahead;
      this.z += Math.cos(this.heading) * ahead;
      this.fall.flip = -pitch;
      this.ride.pitch = 0;
    }
  }

  /**
   * A motorcycle does not spin round like a car (owner, 22/12). Sliding too far across its way
   * it lays down and scrapes along; if the locked tyre bites again while it is across, it is
   * thrown over. A little slide, a slow one or one on earth is still the rider's to save.
   */
  private losesIt(dt: number, vLong: number, vLat: number): void {
    const locked = this.handbrake > 0.5 || this.brake > 0.8;
    this.sinceLock = locked ? Infinity : this.locked ? 0 : this.sinceLock + dt;
    this.locked = locked;
    const speed = Math.hypot(vLong, vLat);
    if (this.wrecked || this.height > 0.5 || speed < SLIDE.slow) return;
    const across = Math.atan2(Math.abs(vLat), vLong);
    const paved = this.surface === 'asphalt';
    const limit = paved ? SLIDE.paved : SLIDE.loose;
    // Rolling, not locked nor spinning: the tyre holds the road, and stops the bottom while the top goes on.
    const holds = paved && speed > SLIDE.bite && !locked && this.wheelspin < 0.3;
    if (holds && across > (this.sinceLock < 0.6 ? SLIDE.caught : limit)) {
      this.fell = 'high';
      this.goDown(-vLat);
      this.rollRate = -Math.sign(vLat) * Math.min(12, 6 + speed * 0.2);
      if (this.fall) {
        this.fall.rise = 2.5 + Math.min(2.5, speed * 0.08);
        this.fall.height = 0.03;
      }
    } else if (across > limit) {
      this.fell = 'low';
      // Wheels first, the bars away from where it is going.
      this.goDown(vLat);
    }
  }

  /** What keeps a motorcycle that is down from being ridden on, or null. */
  get unfit(): 'fire' | 'wheel' | 'engine' | 'fuel' | null {
    if (this.burning) return 'fire';
    if (this.model.wheels.some((wheel) => !wheel)) return 'wheel';
    if (this.health <= 0.15) return 'engine';
    return this.fuel <= 0 ? 'fuel' : null;
  }

  /** Somebody takes hold of a motorcycle lying still, to stand it up in `seconds`. True once it stands. */
  raise(dt: number, seconds: number): boolean {
    const { fall } = this;
    if (!fall) return true;
    if (fall.raised === null) {
      // Half a turn end over end is the same as half a turn round and half a turn of roll.
      if (Math.round(fall.flip / Math.PI) % 2) {
        this.heading += Math.PI;
        this.roll += Math.PI;
      }
      fall.flip = fall.flipRate = 0;
      this.roll = Math.atan2(Math.sin(this.roll), Math.cos(this.roll));
      fall.lay = this.roll;
      fall.raised = 0;
      this.vx = this.vz = this.omega = this.rollRate = 0;
    }
    fall.raised = Math.min(1, fall.raised + dt / seconds);
    const share = fall.raised * fall.raised * (3 - 2 * fall.raised);
    this.roll = fall.lay * (1 - share);
    if (fall.raised < 1) return false;
    this.fall = null;
    this.fell = null;
    this.wrecked = false;
    this.roll = this.lastFace = 0;
    this.sinceLock = Infinity;
    this.ride?.reset();
    // A bent fork pulls to a side from now on, no more than arms can hold.
    this.steerBias = Math.max(-0.015, Math.min(0.015, this.steerBias));
    return true;
  }

  /** A blow to a motorcycle that is down (m/s; `frontal` and `side` -1..1, where on it): it jumps and turns over. */
  knock(blow: number, frontal: number, side: number): void {
    const { fall } = this;
    if (!fall || blow < 2.5) return;
    fall.rise = Math.max(fall.rise, Math.min(5.5, blow * 0.24));
    fall.height = Math.max(fall.height, 0.03);
    fall.flipRate += frontal * Math.min(9, blow * 0.42);
    this.rollRate += side * Math.min(9, blow * 0.5);
    this.omega += (Math.random() - 0.5) * Math.min(7, blow * 0.4);
  }

  /** Point velocity of a body-fixed point at world offset (rx, rz) from the CG. */
  pointVelocity(rx: number, rz: number): { x: number; z: number } {
    return { x: this.vx + this.omega * rz, z: this.vz - this.omega * rx };
  }

  /** How fast the wheels turn at the red line in first, m/s: a truck's 4, a car's 13, a bike's 30. */
  private get firstGearTop(): number {
    const { spec } = this;
    return ((spec.redline * 2 * Math.PI) / 60 / ((spec.gears[0] ?? 1) * spec.final)) * spec.tyre;
  }

  /** Drops it into first with the revs it has: too few and it bogs, too many and the tyres spin. */
  engage(): 'weak' | 'good' | 'hot' {
    const revs = this.rpm / this.spec.redline;
    this.neutral = false;
    this.reversing = false;
    this.gear = 1;
    this.clutchRevs = this.rpm;
    if (revs > LAUNCH.hot) {
      this.wheelspin = this.firstGearTop * (0.2 + (0.5 * (revs - LAUNCH.hot)) / (1 - LAUNCH.hot));
      return 'hot';
    }
    if (revs >= LAUNCH.weak) return 'good';
    this.pull = 0.4 + (0.6 * revs) / LAUNCH.weak;
    return 'weak';
  }

  /** The engine's revs with no load on it: up fast under the throttle, bouncing off the limiter. */
  private revFree(dt: number, driven: boolean): void {
    const { redline } = this.spec;
    if (driven && this.throttle > 0) {
      this.rpm += this.throttle * redline * 0.85 * dt;
      if (this.rpm > redline) this.rpm = redline * 0.94;
    } else this.rpm = Math.max(900, this.rpm - redline * 0.55 * dt);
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

    // The rider's body moves the balance, and the axles' distances from it with it: loads alone
    // would leave one end short of grip for its place, and the bike would swap ends in a bend.
    const { ride } = this;
    const moved = ride ? ride.spec.reach * ride.lean : 0;
    const front = this.front - moved;
    const rear = this.rear + moved;
    // Weight moves to the front under braking and to the rear under power.
    const weight = spec.mass * GRAVITY;
    const wheelbase = front + rear;
    const shift = (spec.mass * this.ax * spec.cgHeight) / wheelbase;
    // With the front wheel up all of it is on the rear one; what steering is left is the rider's.
    const loadFront = Math.max(0.15 * weight, ride?.frontUp ? 0 : (rear / wheelbase) * weight - shift);
    const loadRear = Math.max(0.15 * weight, ride?.frontUp ? weight : (front / wheelbase) * weight + shift);

    // Front wheel frame.
    const sinF = Math.sin(this.heading + this.steer);
    const cosF = Math.cos(this.heading + this.steer);
    const vfx = this.vx + this.omega * front * cos;
    const vfz = this.vz - this.omega * front * sin;
    const vrx = this.vx - this.omega * rear * cos;
    const vrz = this.vz + this.omega * rear * sin;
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
    // Tyres spinning under power hold their end of the car only half as well: the tail with
    // rear-wheel drive, the nose with front, a little of each with all four.
    const toFront = this.selectable && !this.awd ? 0 : (spec.frontDrive ?? 0);
    // Engaged, a 4x4 of the time has no give between its axles: it drags, and on dry asphalt
    // the nose pushes wide in a bend.
    const bound = this.selectable && this.awd;
    const spinning = this.wheelspin > 0;
    let fyFront = -tyre(slipFront) * maxFront * (spinning ? 1 - 0.5 * toFront : 1) * (bound && this.surface === 'asphalt' && Vehicle.weather > 0.9 ? 0.95 : 1);
    let fyRear = -tyre(slipRear) * maxRear * (spinning ? 1 - 0.5 * (1 - toFront) : 1);

    // Engine and gearbox (automatic unless `manual`), rear-wheel drive unless `frontDrive`.
    const driven = !this.wrecked && !onSide && this.ignition && this.health > 0 && this.fuel > 0;
    const ratio = this.reversing ? spec.reverse : (spec.gears[this.gear - 1] ?? 1);
    const wheelRpm = ((Math.abs(vrLong) + this.wheelspin) / spec.tyre) * (60 / (2 * Math.PI));
    if (this.neutral) this.revFree(dt, driven);
    else {
      this.clutchRevs = Math.max(0, this.clutchRevs - (this.throttle > 0 ? 1800 : 6000) * dt);
      this.rpm = Math.max(900, wheelRpm * ratio * spec.final, this.clutchRevs);
      this.pull = Math.min(1, this.pull + 0.45 * dt);
    }
    if (!this.reversing && !this.manual && !this.neutral && !spinning) {
      if (this.rpm > spec.redline * 0.88 && this.gear < spec.gears.length) this.gear += 1;
      else if (this.rpm < spec.peakRpm * 0.6 && this.gear > 1) this.gear -= 1;
    }
    let drive = 0;
    // Past the red line by hand, the limiter cuts the fuel.
    const limited = this.manual && this.rpm > spec.redline;
    // A hurt engine pulls less.
    const torqueNow = spec.torque * torqueShare(this.rpm, spec.peakRpm, spec.redline) * (0.35 + 0.65 * this.health);
    const fullDrive = (torqueNow * ratio * spec.final * 0.85) / spec.tyre;
    if (this.neutral) drive = 0;
    else if (driven && spinning) {
      // Spinning tyres drag the car along at under half its pull, throttle or not. Off the
      // throttle they grip again at once; held down, they go on spinning.
      drive = 0.45 * Math.min(fullDrive, (toFront < 1 ? maxRear : 0) + (toFront > 0 ? maxFront : 0));
    } else if (driven && this.throttle > 0 && !limited) {
      drive = this.throttle * fullDrive * this.pull;
      if (this.reversing) drive = -drive;
    } else if (driven && Math.abs(vrLong) > 1) {
      // Off the throttle in gear, the engine holds the car back: more in a low gear, at
      // high revs. Coasting from 70 km/h loses some 5 km/h a second, as a car does.
      const drag = spec.torque * 0.3 * Math.min(1.6, this.rpm / spec.peakRpm);
      drive = -(Math.sign(vrLong) * drag * ratio * spec.final * 0.85) / spec.tyre;
    }
    if (spinning) {
      const bite = this.firstGearTop * ((0.25 + 0.75 * (1 - this.throttle)) * Vehicle.weather + 3 * this.brake);
      this.wheelspin = driven ? Math.max(0, this.wheelspin - bite * dt) : 0;
    }
    const brakeForce = this.brake * spec.brake * (ride?.braking ?? 1);
    const brakeFront = brakeForce * 0.62 * Math.sign(vfLong) * Math.min(1, Math.abs(vfLong) * 2);
    const brakeRear = brakeForce * 0.38 * Math.sign(vrLong) * Math.min(1, Math.abs(vrLong) * 2);
    // A locked rear axle drags at the sliding limit.
    const lockRear = handbrake * maxRear * 0.9 * Math.sign(vrLong) * Math.min(1, Math.abs(vrLong));
    // The front wheels pull along where they point, so the pull draws the nose into a bend.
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
      this.wheelspin > 0.5 && toFront < 1 ? Math.min(1, 0.6 + this.wheelspin / 20) : 0,
    );
    if (toFront > 0 && this.wheelspin > 0.5) this.slideFront = Math.max(this.slideFront, toFront === 1 ? Math.min(1, 0.6 + this.wheelspin / 20) : 0.6);
    // More pull than the front tyres can put down scrabbles them, as at the back.
    if (drive * toFront > maxFront * 1.15) this.slideFront = Math.max(this.slideFront, 0.8);

    // Forces in the world.
    let fx = fxFront * sinF + fyFront * cosF + fxRear * sin + fyRear * cos;
    let fz = fxFront * cosF - fyFront * sinF + fxRear * cos - fyRear * sin;
    // Tumbling over, the wheels are off the ground half the time and the body bounces along:
    // no tyre holds it, it goes on across the ground, losing speed at each face that lands
    // (stepRoll) and a little in between. Before, the side grip stopped it dead and it
    // rolled over on the spot.
    const tumbling = Math.abs(this.rollRate) > 3;
    if (tumbling || this.fall) {
      fx = 0;
      fz = 0;
    }
    const speed = Math.hypot(this.vx, this.vz);
    if (speed > 0.01) {
      // A wreck's crushed wheels and bent axles drag, so it stops instead of rolling on.
      // A motorcycle down slides on steel over asphalt, and digs into anything softer.
      const rolling = this.fall ? (this.fall.flying ? 0 : (this.surface === 'asphalt' ? 0.45 * Vehicle.weather : 0.7) * weight) : tumbling ? 0.1 * weight : 0.015 * weight * SURFACE_DRAG[this.surface] * (onSide ? 25 : this.wrecked ? 10 : 1);
      const resist = Math.min(rolling + (spec.drag * (ride?.drag ?? 1) + (bound ? 0.11 : 0)) * speed * speed, (speed * spec.mass) / dt);
      fx -= (this.vx / speed) * resist;
      fz -= (this.vz / speed) * resist;
    }

    if (ride) {
      ride.step(dt, speed, (fx * sin + fz * cos) / spec.mass, fxRear / spec.mass, this.rear);
      if (ride.fallen && !this.wrecked) {
        // Over backwards: it comes down on its side and slides.
        this.fell = 'back';
        this.goDown();
      }
    }

    // Yaw torque: the front axle sits at +front along f, the rear at -rear.
    const frontLat = fxFront * Math.sin(this.steer) + fyFront * Math.cos(this.steer);
    const rearLat = fyRear;
    let torque = front * frontLat - rear * rearLat;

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
    if (this.fall) {
      torque = this.fall.flying ? 0 : -this.omega * this.inertia * 1.1;
      // Steel on the road along its side: sparks (dust off it).
      if (!this.fall.flying && speed > 2) {
        const along = (Math.random() - 0.5) * this.model.length * 0.8;
        this.scrapes.push({ x: this.x + sin * along, z: this.z + cos * along, speed });
      }
    }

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
      // In a ditch, down its side toward the bottom.
      const ditch = track.ditchSlope(this.trackIndex, this.lateral);
      if (ditch && !ramp) {
        // The road's right, (-tz, tx).
        pullX -= -track.tz(this.trackIndex) * ditch * GRAVITY * 0.6;
        pullZ -= track.tx(this.trackIndex) * ditch * GRAVITY * 0.6;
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
      // A ditch's side, across the car as much as the car lies along the road; the outer
      // wheels find it first.
      const rx = -track.tz(this.trackIndex);
      const rz = track.tx(this.trackIndex);
      // The car's side axis (cos h, -sin h) against the road's right.
      const lying = rx * Math.cos(this.heading) - rz * Math.sin(this.heading);
      const ditch = track.ditchSlope(this.trackIndex, this.lateral + Math.sign(this.lateral) * this.halfWidth * Math.abs(lying));
      across = Math.max(across, Math.abs(ditch * lying));
      // Dropping into one fast from the road: the wheels on the near side fall away and the car
      // goes over (owner, 21/12). Gently, it just rolls down into it.
      const inside = ditch !== 0;
      if (inside && !this.inDitch && Math.abs(lying) > 0.5) {
        const outward = Math.sign(this.lateral);
        const crossing = (this.vx * rx + this.vz * rz) * outward;
        if (crossing > 0) this.sideShock += crossing * 2.4 * outward * lying;
      }
      this.inDitch = inside;
    } else this.inDitch = false;
    if (this.ride && !this.fall) this.losesIt(dt, vLong, vLat);
    if (this.ride && this.wrecked) this.goDown();
    if (this.fall) this.stepFall(dt, vLat, this.fall);
    else this.stepRoll(dt, vLat, across);

    this.stepEngine(dt);
    if (this.health < 0.15 && this.health > -1 && !this.doused) this.burning = true;
    if (this.burning) {
      this.burnTime += dt;
      this.health = Math.max(0, this.health - 0.03 * dt);
    }
  }

  /** In a ditch last step (track.ditchSlope): a fast drop into one is a blow from the side. */
  private inDitch = false;

  /** The ignition key is turned (owner, 21/12: a key on the column). Traffic never turns it off. */
  ignition = true;

  /** True while the engine turns: it burns fuel, and with a holed radiator it heats. */
  get running(): boolean {
    return this.ignition && this.health > 0 && this.fuel > 0 && !this.rolledOver;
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
      this.fuel -= (spec.torque / 150) * (0.00025 + 0.0065 * load) * (this.selectable && this.awd ? 1.2 : 1) * dt;
    }
    this.fuel = Math.max(0, this.fuel - this.fuelLeak * dt);
    if (this.radiatorLeak && this.running) this.heat = Math.min(1, this.heat + (0.006 + 0.02 * this.throttle) * dt);
    else this.heat = Math.max(0, this.heat - 0.01 * dt);
    if (this.heat > 0.8) this.health = Math.max(0, this.health - (this.heat - 0.8) * 0.15 * dt);
  }

  /** The fire put out: a dead engine and a dry tank, nothing left to light again. */
  putOut(): void {
    this.burning = false;
    this.doused = true;
    this.health = 0;
    this.fuel = 0;
    this.fuelLeak = 0;
    this.radiatorLeak = false;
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
    if (upright && !this.ride) {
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
    if (Math.abs(this.rollRate) > 3 && !this.ride) {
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

  /** A motorcycle down: it lies on either side, never on its wheels or its bars, and catches and turns over while it is fast. */
  private stepFall(dt: number, vLat: number, fall: Fall): void {
    this.sideShock = 0;
    if (fall.raised !== null) return;
    const landed = fall.step(dt);
    if (landed > 1.5) this.touchDown(0.94);
    if (!fall.flying) {
      this.rollRate += 5 * Math.sin(2 * this.roll) * dt;
      this.rollRate *= Math.exp(-(Math.abs(Math.cos(this.roll)) < 0.25 ? 5 : 0.8) * dt);
      // Sliding sideways, a peg or the bars catch: over it goes, sooner on earth than on asphalt.
      const over = Math.abs(vLat) - 7;
      if (over > 0 && Math.random() < over * (this.surface === 'asphalt' ? 0.02 : 0.4) * dt) {
        this.rollRate = -Math.sign(vLat) * Math.min(12, 6 + over * 0.5);
        fall.rise = 1.5 + Math.random() * 2;
        fall.height = 0.03;
      }
    }
    const face = Math.round(this.roll / (Math.PI / 2));
    if (face !== this.lastFace) {
      this.lastFace = face;
      if (!fall.flying && Math.abs(this.rollRate) > 3) this.touchDown(0.95);
    }
    this.roll += this.rollRate * dt;
  }

  /** The body hits the ground: a blow (main: tumbleDamage) and some speed gone. */
  private touchDown(keep: number): void {
    this.tumbles += 1;
    this.vx *= keep;
    this.vz *= keep;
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
    if (this.ride) {
      const { pitch, lean } = this.ride;
      // The nose comes up about the rear wheel, which stays on the road.
      const { axleRear } = this.model;
      root.rotation.x -= pitch;
      root.position.y -= axleRear * Math.sin(pitch);
      const along = axleRear * (1 - Math.cos(pitch));
      root.position.x += Math.sin(this.heading) * along;
      root.position.z += Math.cos(this.heading) * along;
      if (this.model.rider) poseRider(this.model.rider, lean);
    }
    const chassis = this.model.chassis;
    const wheels = this.model.wheels;
    if (this.fall) {
      const { length, roof } = this.model;
      this.fall.pose(root, this.x, this.z, this.height, this.heading, this.roll, { width: this.halfWidth * 0.72, length: length / 2, top: Math.min(roof, 1.15) });
      chassis.rotation.set(0, 0, 0);
      for (const wheel of wheels) if (wheel) wheel.rotation.x += this.fall.spin * dt;
      return;
    }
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
