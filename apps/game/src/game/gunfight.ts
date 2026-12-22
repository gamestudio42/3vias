import type * as THREE from 'three';
import type { Vehicle } from './vehicle';
import type { Walker } from './walker';
import { gunModel, WEAPONS, type WeaponKind } from './weapons';

/**
 * People who shoot back (owner, 21/12: "assalto a carro-forte, bandidos armados, tiroteio,
 * reforço"). Two sides, bandits and police, by the same rules: take cover behind a car, stay down,
 * come up, shoot, reload down there. A shot that passes close keeps them down; one that hurts, or
 * a companion falling, breaks their nerve, and bandits give up with their hands in the air.
 *
 * Only people and shots: why they are there is somebody else's business (game/heist.ts, and the
 * special missions later). main.ts casts the shots, draws them and says what they hit.
 */
export type Side = 'bandit' | 'police';

/** 'busy' has something else to do and is moved by whoever gave it (goal); the rest is up to them. */
export type FighterState = 'busy' | 'fight' | 'run' | 'surrendered' | 'down' | 'gone';

export interface Fighter {
  readonly walker: Walker;
  readonly side: Side;
  readonly weapon: WeaponKind;
  readonly vest: boolean;
  /** 0 .. 1: how close to the mark the shots go. */
  readonly aim: number;
  /** 1 unhurt .. 0 down. */
  health: number;
  /** 0 .. 1: what is left before giving up. */
  nerve: number;
  state: FighterState;
  /** Where a busy or a running one goes. */
  goal: { x: number; z: number } | null;
  loaded: number;
  /** Seconds to the next shot, of reloading, and left down or up behind cover. */
  wait: number;
  reload: number;
  phase: number;
  up: boolean;
  cover: { x: number; z: number; car: Vehicle | null } | null;
  /** Seconds until it looks for a better place, or another mark. */
  think: number;
  mark: Mark | null;
}

/** Somebody to shoot at. */
export interface Mark {
  x: number;
  z: number;
  /** Metres per second: harder to hit. */
  speed: number;
}

export interface GunfightHost {
  /** What the other side shows: the player on foot or in the car. Fighters are added here. */
  player(): Mark | null;
  /** Vehicles that stand still and can be hidden behind. */
  covers(x: number, z: number, reach: number): Vehicle[];
  /** A way round the cars in between. */
  round(from: { x: number; z: number }, goal: { x: number; z: number }): { x: number; z: number };
  add(walker: Walker): void;
  remove(walker: Walker): void;
  /** One bullet or pellet from the muzzle along `angle`; it draws and hurts, and the `first` of a shot sounds. */
  shoot(from: { x: number; y: number; z: number }, angle: number, weapon: WeaponKind, side: Side, first: boolean): void;
  /** Down on the ground, for the ambulance. */
  fell(fighter: Fighter): void;
  gaveUp(fighter: Fighter): void;
}

/** How much of a person one hit takes: a pellet, a bullet. */
export const WOUND: Record<WeaponKind, number> = { revolver: 0.36, escopeta: 0.15, submetralhadora: 0.22, fuzil: 0.62 };
/** What a vest lets through. The rifle's round still breaks ribs. */
const THROUGH: Record<WeaponKind, number> = { revolver: 0.15, escopeta: 0.15, submetralhadora: 0.2, fuzil: 0.55 };
/** Shots in the body, not in an arm or a leg, where the vest does nothing. */
const BODY = 0.72;

/** One hit on a person: how much it takes, and whether the vest was what stopped it. */
export function wound(weapon: WeaponKind, vest: boolean, roll = Math.random()): { harm: number; stopped: boolean } {
  const body = roll < BODY;
  if (!body) return { harm: WOUND[weapon] * 0.7, stopped: false };
  return vest ? { harm: WOUND[weapon] * THROUGH[weapon], stopped: true } : { harm: WOUND[weapon], stopped: false };
}

/** How far they see somebody to shoot at, m. */
const SIGHT = 75;
/** Metres to look for a car to get behind. */
const COVER = 16;
/** A bullet this close keeps a head down, m. */
const NEAR_MISS = 1.4;

export class Gunfight {
  readonly fighters: Fighter[] = [];
  /** Seconds since anybody last shot. */
  quiet = Infinity;

  constructor(private readonly host: GunfightHost) {}

  /** Shots are being traded. */
  get hot(): boolean {
    return this.quiet < 8 && this.standing('bandit').some((one) => one.state === 'fight');
  }
  /** There is somebody here the cover rules matter to. */
  get active(): boolean {
    return this.fighters.some((one) => one.state === 'fight' || one.state === 'busy' || one.state === 'run');
  }

  join(walker: Walker, side: Side, weapon: WeaponKind, more: { vest?: boolean; aim?: number; nerve?: number; state?: FighterState } = {}): Fighter {
    walker.scripted = true;
    walker.pace = 1.2;
    const fighter: Fighter = {
      walker,
      side,
      weapon,
      vest: more.vest ?? false,
      aim: more.aim ?? 0.5,
      health: 1,
      nerve: more.nerve ?? 0.6 + Math.random() * 0.4,
      state: more.state ?? 'fight',
      goal: null,
      loaded: WEAPONS[weapon].rounds,
      wait: 0.6 + Math.random(),
      reload: 0,
      phase: 0,
      up: false,
      cover: null,
      think: 0,
      mark: null,
    };
    if (fighter.state === 'fight') this.arm(fighter);
    this.fighters.push(fighter);
    this.host.add(walker);
    return fighter;
  }

  of(walker: Walker): Fighter | null {
    return this.fighters.find((one) => one.walker === walker) ?? null;
  }

  standing(side: Side): Fighter[] {
    return this.fighters.filter((one) => one.side === side && (one.state === 'busy' || one.state === 'fight' || one.state === 'run'));
  }

  /** Off the scene: into a car, arrested, back to the patrol. */
  leave(fighter: Fighter, keepWalker = false): void {
    fighter.state = 'gone';
    fighter.walker.hold(null, 0);
    fighter.walker.crouch = false;
    const at = this.fighters.indexOf(fighter);
    if (at >= 0) this.fighters.splice(at, 1);
    if (keepWalker) fighter.walker.scripted = false;
    else this.host.remove(fighter.walker);
  }

  /** It is over: the fallen are the ambulance's now. */
  tidy(): void {
    for (const one of this.fighters.filter((each) => each.state === 'down')) this.fighters.splice(this.fighters.indexOf(one), 1);
  }

  clear(): void {
    this.fighters.length = 0;
    this.quiet = Infinity;
  }

  /** Drops what it was doing and draws. */
  alert(fighter: Fighter): void {
    if (fighter.state !== 'busy' && fighter.state !== 'run') return;
    fighter.state = 'fight';
    fighter.goal = null;
    fighter.think = 0;
    this.arm(fighter);
  }

  run(fighter: Fighter, goal: { x: number; z: number }): void {
    if (fighter.state === 'down' || fighter.state === 'surrendered') return;
    fighter.state = 'run';
    fighter.goal = goal;
    fighter.walker.crouch = fighter.walker.aiming = false;
  }

  /** Someone shot from `from` along `angle`: heads near the line go down. */
  passed(from: { x: number; z: number }, angle: number, reach: number, side: Side): void {
    this.quiet = 0;
    const [dx, dz] = [Math.sin(angle), Math.cos(angle)];
    for (const one of this.fighters) {
      if (one.side === side || one.state !== 'fight') continue;
      const [x, z] = [one.walker.x - from.x, one.walker.z - from.z];
      const along = x * dx + z * dz;
      if (along < 0 || along > reach + 2 || Math.abs(x * dz - z * dx) > NEAR_MISS) continue;
      if (one.up) {
        one.up = false;
        one.phase = 0.7 + Math.random() * 1.2 * (1.4 - one.nerve);
      }
      one.nerve -= 0.015;
    }
  }

  /** A bullet found this one. */
  struck(fighter: Fighter, weapon: WeaponKind): void {
    if (fighter.state === 'down' || fighter.state === 'gone') return;
    const { harm } = wound(weapon, fighter.vest);
    fighter.health -= harm;
    fighter.nerve -= harm * 0.6;
    fighter.up = false;
    fighter.phase = 1.5;
    if (fighter.health <= 0) this.fall(fighter);
  }

  /** Down: shot, or run over (the body is already on its way then). */
  fall(fighter: Fighter): void {
    if (fighter.state === 'down') return;
    fighter.state = 'down';
    fighter.health = 0;
    fighter.walker.hold(null, 0);
    // The others see it.
    for (const other of this.fighters) if (other !== fighter && other.side === fighter.side) other.nerve -= 0.22;
    this.host.fell(fighter);
  }

  surrender(fighter: Fighter): void {
    if (fighter.state === 'down' || fighter.state === 'gone' || fighter.state === 'surrendered') return;
    fighter.state = 'surrendered';
    fighter.goal = null;
    fighter.walker.hold(null, 0);
    fighter.walker.crouch = false;
    this.host.gaveUp(fighter);
  }

  update(dt: number): void {
    this.quiet += dt;
    for (const one of [...this.fighters]) {
      const { walker } = one;
      if (one.state === 'down' || one.state === 'gone') continue;
      if (walker.down) {
        this.fall(one);
        continue;
      }
      if (one.state === 'surrendered') {
        walker.move(dt, 0, 0, false);
        handsUp(walker);
        continue;
      }
      if (one.side === 'bandit' && one.state === 'fight' && one.nerve <= 0) {
        this.surrender(one);
        continue;
      }
      if (one.state === 'busy' || one.state === 'run') this.walk(one, one.goal, dt, one.state === 'run');
      else this.fight(one, dt);
    }
  }

  // --- one of them

  private arm(fighter: Fighter): void {
    fighter.walker.carry = null;
    fighter.walker.hold(gunModel(fighter.weapon), WEAPONS[fighter.weapon].twoHands ? 2 : 1);
  }

  /** True once there. */
  private walk(one: Fighter, goal: { x: number; z: number } | null, dt: number, run: boolean, face: number | null = null): boolean {
    const { walker } = one;
    if (!goal || Math.hypot(goal.x - walker.x, goal.z - walker.z) < 0.45) {
      walker.move(dt, 0, 0, false, face);
      return true;
    }
    const by = this.host.round(walker, goal);
    walker.move(dt, by.x - walker.x, by.z - walker.z, run);
    return false;
  }

  private nearest(one: Fighter): Mark | null {
    let best: Mark | null = null;
    let reach = SIGHT;
    const look = (mark: Mark | null): void => {
      if (!mark) return;
      const gap = Math.hypot(mark.x - one.walker.x, mark.z - one.walker.z);
      if (gap >= reach) return;
      reach = gap;
      best = mark;
    };
    if (one.side === 'bandit') look(this.host.player());
    for (const other of this.fighters) if (other.side !== one.side && ['busy', 'fight', 'run'].includes(other.state)) look(other.walker);
    return best;
  }

  /** The far side of a car from whoever shoots. */
  private hide(one: Fighter, from: Mark): Fighter['cover'] {
    const { walker } = one;
    let best: Fighter['cover'] = null;
    let shortest = COVER;
    for (const car of this.host.covers(walker.x, walker.z, COVER)) {
      const away = Math.atan2(car.x - from.x, car.z - from.z);
      const turn = away - car.heading;
      // Out past its flank or its end, whichever that way comes to first.
      const out = Math.min((car.halfWidth + 0.6) / Math.max(0.05, Math.abs(Math.sin(turn))), (car.halfLength + 0.6) / Math.max(0.05, Math.abs(Math.cos(turn))));
      const at = { x: car.x + Math.sin(away) * out, z: car.z + Math.cos(away) * out };
      const taken = this.fighters.some((other) => other !== one && other.cover && Math.hypot(other.cover.x - at.x, other.cover.z - at.z) < 1);
      if (taken) {
        // Beside whoever is already there.
        const side = Math.random() < 0.5 ? 1.2 : -1.2;
        at.x += Math.cos(away) * side;
        at.z -= Math.sin(away) * side;
      }
      const gap = Math.hypot(at.x - walker.x, at.z - walker.z);
      if (gap >= shortest) continue;
      shortest = gap;
      best = { ...at, car };
    }
    return best;
  }

  private fight(one: Fighter, dt: number): void {
    const { walker } = one;
    one.wait -= dt;
    one.phase -= dt;
    one.think -= dt;
    if (one.reload > 0) {
      one.reload -= dt;
      if (one.reload <= 0) one.loaded = WEAPONS[one.weapon].rounds;
    }
    if (one.think <= 0) {
      one.think = 1.5 + Math.random();
      one.mark = this.nearest(one);
      if (one.mark) one.cover = this.hide(one, one.mark);
    }
    const { mark } = one;
    if (!mark) {
      walker.crouch = walker.aiming = false;
      walker.move(dt, 0, 0, false);
      return;
    }
    const face = Math.atan2(mark.x - walker.x, mark.z - walker.z);
    if (one.cover && Math.hypot(one.cover.x - walker.x, one.cover.z - walker.z) > 0.6) {
      walker.crouch = walker.aiming = false;
      this.walk(one, one.cover, dt, true);
      return;
    }
    if (one.phase <= 0) {
      one.up = !one.up;
      one.phase = one.up ? 1.3 + Math.random() * 1.2 : 0.9 + Math.random() * 1.6;
      if (one.up) one.wait = Math.max(one.wait, 0.35);
    }
    if (one.reload > 0) one.up = false;
    walker.crouch = !one.up;
    walker.aiming = one.up;
    walker.move(dt, 0, 0, false, face);
    if (!one.up || one.wait > 0 || one.reload > 0) return;
    this.fire(one, mark);
  }

  private fire(one: Fighter, mark: Mark): void {
    const { walker } = one;
    const spec = WEAPONS[one.weapon];
    const from = walker.muzzle();
    const gap = Math.hypot(mark.x - from.x, mark.z - from.z);
    // Farther than the gun reaches, it is only to keep them there.
    const stray = (0.055 + mark.speed * 0.006 + (gap > spec.range ? 0.05 : 0)) * (1.5 - one.aim);
    const angle = Math.atan2(mark.x - from.x, mark.z - from.z);
    for (let pellet = 0; pellet < spec.pellets; pellet += 1) {
      const off = (Math.random() + Math.random() - 1) * (stray + (spec.pellets > 1 ? spec.spread : 0));
      this.host.shoot(from, angle + off, one.weapon, one.side, pellet === 0);
    }
    this.passed(from, angle, spec.range, one.side);
    walker.kick = 1;
    one.loaded -= 1;
    // Slower than the officer's own finger; the submachine gun in bursts.
    one.wait = spec.automatic ? (one.loaded % 4 ? spec.interval : 1.3 + Math.random() * 0.8) : spec.interval * 1.4 + Math.random() * 0.4;
    if (one.loaded <= 0) one.reload = spec.reload * 1.3;
  }
}

/** Both arms straight up. After the walk's own pose, every frame. */
function handsUp(walker: Walker): void {
  const [, , left, right] = walker.figure.children as (THREE.Object3D | undefined)[];
  for (const [arm, side] of [[left, -1], [right, 1]] as const) {
    if (!arm) continue;
    arm.rotation.set(Math.PI - 0.15, 0, side * 0.18);
    (arm.userData.joint as THREE.Object3D | undefined)?.rotation.set(-0.35, 0, 0);
  }
}
