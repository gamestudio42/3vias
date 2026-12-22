import type { Surface, Track } from '../world/track';
import type { CarModel } from './car';
import { Vehicle, type VehicleSpec } from './vehicle';

/** What a vehicle does on a dry, flat, straight road: measured on the game's own physics. */
export interface Figures {
  /** Seconds from a good standing start to `sprintTo`; null if it never gets there. */
  sprint: number | null;
  /** km/h the sprint and the stop are measured with: 100, or 80 for the ones that crawl. */
  sprintTo: number;
  /** Seconds to 80 km/h, which they all reach: compares them. */
  to80: number;
  /** km/h. */
  top: number;
  /** Metres to stop from `sprintTo`. */
  stop: number;
  /** Metres to stop from 80 km/h: compares them all. */
  stop80: number;
  /** Steady cornering, in g. */
  grip: number;
  /** kg. */
  mass: number;
  /** VehicleSpec.tough. */
  tough: number;
  drive: 'traseira' | 'dianteira' | '4x4';
}

const STEP = 1 / 240;
/** An endless plain of asphalt. */
const plain = (surface: Surface): Track => ({
  locate: () => ({ index: 0, lateral: 0, surface }),
  onRamp: { near: () => null },
  relief: { grade: () => 0, bankAt: () => 0 },
  land: { height: () => 0 },
  layout: { edge: () => 1e6 },
  tx: () => 0,
  tz: () => 1,
  ditchSlope: () => 0,
}) as unknown as Track;
const PLAIN = plain('asphalt');

/** Seconds from a good start to 60 km/h on a surface, flat out: where the driven wheels tell. */
export function pullAway(model: CarModel, spec: VehicleSpec, surface: Surface, weather: number, awd = true): number | null {
  const before = Vehicle.weather;
  Vehicle.weather = weather;
  try {
    const ground = plain(surface);
    const v = new Vehicle(model, spec);
    v.awd = awd;
    v.rpm = spec.redline * 0.55;
    v.engage();
    v.throttle = 1;
    for (let n = 1; n < 60 / STEP; n += 1) {
      v.step(STEP, ground);
      if (v.speed >= 60 / 3.6) return +(n * STEP).toFixed(1);
    }
    return null;
  } finally {
    Vehicle.weather = before;
  }
}

export function measure(model: CarModel, spec: VehicleSpec, awd = true): Figures {
  // The weather of the moment has no say in the sheet.
  const weather = Vehicle.weather;
  Vehicle.weather = 1;
  try {
    const sprintTo = spec.mass > 5000 ? 80 : 100;
    const goal = sprintTo / 3.6;
    const v = new Vehicle(model, spec);
    v.awd = awd;
    v.neutral = true;
    v.throttle = 1;
    while (v.rpm < spec.redline * 0.55) v.step(STEP, PLAIN);
    v.place(0, 0, 0);
    v.engage();
    let sprint: number | null = null;
    let to80 = Infinity;
    let top = 0;
    // Flat out until ten seconds add under half a km/h.
    for (let n = 1, before = 0; n < 180 / STEP; n += 1) {
      v.step(STEP, PLAIN);
      v.fuel = v.tank;
      if (sprint === null && v.speed >= goal) sprint = n * STEP;
      if (to80 === Infinity && v.speed >= 80 / 3.6) to80 = n * STEP;
      top = Math.max(top, v.speed);
      if (n % (10 / STEP) === 0) {
        if (top - before < 0.14) break;
        before = top;
      }
    }
    const b = new Vehicle(model, spec);
    b.place(0, 0, 0, goal);
    b.brake = 1;
    let from80 = 0;
    for (let n = 0; n < 30 / STEP && b.speed > 0.3; n += 1) {
      b.step(STEP, PLAIN);
      if (b.speed > 80 / 3.6) from80 = Math.hypot(b.x, b.z);
    }
    const stop = Math.hypot(b.x, b.z);
    // Round and round at 50 km/h, the wheel turning in slowly: the most it holds.
    const c = new Vehicle(model, spec);
    c.awd = awd;
    const pace = 50 / 3.6;
    c.place(0, 0, 0, pace);
    let grip = 0;
    for (let n = 0; n < 8 / STEP; n += 1) {
      c.steerTarget = Math.min(spec.maxSteer, n * STEP * 0.05);
      c.throttle = c.speed < pace ? 0.6 : 0;
      c.step(STEP, PLAIN);
      if (Math.abs(c.slipAngleRear) > 0.35) break;
      grip = Math.max(grip, Math.abs(c.ay));
    }
    return { sprint, sprintTo, to80, top: top * 3.6, stop, stop80: stop - from80, grip: grip / 9.81, mass: spec.mass, tough: spec.tough ?? 1, drive: !spec.frontDrive ? 'traseira' : spec.frontDrive === 1 ? 'dianteira' : '4x4' };
  } finally {
    Vehicle.weather = weather;
  }
}
