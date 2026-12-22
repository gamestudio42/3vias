import type { Vehicle } from './vehicle';
import { Walker } from './walker';
import type { Victim } from './victims';
import type { WeaponKind } from './weapons';
import type { Fighter, Gunfight } from './gunfight';
import type { Layout } from '../world/layout';
import type { Track } from '../world/track';

/**
 * The robberies on the highway (owner, 21/12 and 22/12): an armoured truck boxed in by two prepared
 * cars, and a cargo truck emptied into a van on the shoulder. The gang works until the police come,
 * holds them off with guns, and runs for the cars when the job is done or going badly; the car that
 * gets away is chased. How they shoot is in game/gunfight.ts; main.ts sends the call and pays.
 */
/** 'banco': no scene by the road, the gang already running from a town in two cars (the special chase). */
export type HeistKind = 'forte' | 'carga' | 'banco';

/** One of the scene's vehicles, as this module needs it (main's Driver). */
export interface Unit {
  vehicle: Vehicle;
  direction: 1 | -1;
  aboard: boolean;
}

export type Shape = 'forte' | 'carga' | 'saloon' | 'large' | 'van';

export interface HeistHost {
  readonly track: Track;
  readonly layout: Layout;
  readonly fight: Gunfight;
  /** A vehicle standing at the scene with nobody at the wheel. */
  park(shape: Shape, x: number, z: number, heading: number, index: number, direction: 1 | -1): Unit;
  /** Somebody at the wheel and the road ahead: a getaway, or (`honest`) the victim driving on. */
  drive(unit: Unit, honest: boolean): void;
  /** Left where it is, for the tow truck. */
  abandon(unit: Unit): void;
  /** Off the road without a word: it got away, or the scene is taken down. */
  drop(unit: Unit): void;
  /** Far off the map, or no longer on the road. */
  lost(unit: Unit): boolean;
  victim(x: number, z: number, shirt: string): Victim;
  player(): { x: number; z: number; down: boolean };
  dark(): boolean;
  /** One shot from a moving car at whoever is after it. */
  shootFrom(unit: Unit, weapon: WeaponKind): void;
  arrest(fighter: Fighter): void;
  /** Flat out, or only hurrying while nobody is behind. */
  pace(unit: Unit, flat: boolean): void;
  /** Another patrol, guided from above, stopped the one that got away. */
  intercept(): boolean;
  addWalker(walker: Walker): void;
  removeWalker(walker: Walker): void;
  note(text: string, onRadio?: boolean): void;
}

interface Man {
  weapon: WeaponKind;
  vest: boolean;
  aim: number;
  health: number;
  nerve: number;
  shirt: string;
  seed: string;
}

interface Getaway {
  unit: Unit;
  crew: Man[];
  phase: 'parked' | 'fleeing' | 'caught' | 'away';
  /** Seconds it has crawled along, and until the next shot out of the window. */
  slow: number;
  wait: number;
  /** 1 .. 0: how much ramming the driver still takes before pulling over. */
  heart: number;
  /** Told to stop by this module, not thrown out of the car. */
  stopping: boolean;
  thrown: boolean;
}

export interface Outcome {
  kind: HeistKind;
  gang: number;
  /** Arrested or on the ground, and those who got away. */
  taken: number;
  away: number;
  /** 0 .. 1 of what they came for that left with them. */
  lost: number;
}

const GANG: Record<HeistKind, { shape: Shape[]; men: { weapon: WeaponKind; vest: boolean; aim: number; nerve: number }[]; time: number }> = {
  forte: {
    shape: ['saloon', 'large'],
    men: [
      { weapon: 'fuzil', vest: true, aim: 0.4, nerve: 0.95 },
      { weapon: 'escopeta', vest: false, aim: 0.3, nerve: 0.7 },
      { weapon: 'submetralhadora', vest: false, aim: 0.25, nerve: 0.7 },
      { weapon: 'revolver', vest: false, aim: 0.3, nerve: 0.55 },
    ],
    time: 75,
  },
  carga: {
    shape: ['van'],
    men: [
      { weapon: 'escopeta', vest: false, aim: 0.45, nerve: 0.7 },
      { weapon: 'revolver', vest: false, aim: 0.35, nerve: 0.55 },
      { weapon: 'revolver', vest: false, aim: 0.3, nerve: 0.45 },
    ],
    time: 100,
  },
  banco: {
    shape: ['saloon', 'large'],
    men: [
      { weapon: 'submetralhadora', vest: false, aim: 0.25, nerve: 0.7 },
      { weapon: 'escopeta', vest: false, aim: 0.3, nerve: 0.7 },
      { weapon: 'revolver', vest: true, aim: 0.3, nerve: 0.6 },
      { weapon: 'revolver', vest: false, aim: 0.3, nerve: 0.5 },
    ],
    time: 1,
  },
};
const SHIRT = ['#2b2b2e', '#4a3328', '#33404a', '#5a5548', '#3a2a3a'];
const GUARD = '#5d6b78';
/** The officer this near, by day and in the dark, and the shooting starts, m. */
const SEEN = 62;
const SEEN_DARK = 44;
/** Seconds of shooting before they think of the cars. */
const STAND = 70;
/** A getaway this far ahead is gone, m. */
export const AWAY = 420;
/** With the helicopter over it, this far. */
const AWAY_SEEN = 900;

export class Heist {
  phase: 'robbing' | 'shooting' | 'running' | 'chase' | 'mopping' | 'over' = 'robbing';
  outcome: Outcome | null = null;
  readonly truck: Unit | null;
  readonly cars: Getaway[] = [];
  /** 0 .. 1: how much of the load is in their hands. */
  loot = 0.25;
  private readonly guard: Fighter | null = null;
  private readonly hostage: Walker | null = null;
  readonly casualty: Victim | null = null;
  private readonly men: Fighter[] = [];
  private time = 0;
  private taken = 0;
  private gone = 0;
  private readonly size: number;
  private readonly carrying = new Map<Fighter, boolean>();
  /** Which car each one runs for. */
  private readonly seats = new Map<Fighter, Getaway>();
  /** Nothing left to run in. */
  private cornered = false;
  private readonly doors: { x: number; z: number };
  private readonly hold: { x: number; z: number };

  constructor(
    readonly kind: HeistKind,
    public index: number,
    readonly side: 1 | -1,
    private readonly host: HeistHost,
  ) {
    const { track, layout, fight } = host;
    const gang = GANG[kind];
    this.size = gang.men.length;
    const way = track.heading(index) + (side < 0 ? Math.PI : 0);
    const spot = (along: number, out: number): { x: number; z: number } => {
      const at = Math.round(track.along(index, side * along, 20));
      return track.offset(at, side * (layout.edge(at, side) + out));
    };
    const park = (shape: Shape, along: number, out: number, turn: number): Unit => {
      const at = spot(along, out);
      return host.park(shape, at.x, at.z, way + turn * side, Math.round(track.along(index, side * along, 20)), side);
    };
    if (kind === 'banco') {
      this.truck = null;
      this.doors = this.hold = spot(0, 0);
      this.loot = 1;
      gang.shape.forEach((shape, n) => {
        const at = Math.round(track.along(index, -side * n * 26, 20));
        const lane = track.offset(at, layout.home(at, side));
        const unit = host.park(shape, lane.x, lane.z, track.heading(at) + (side < 0 ? Math.PI : 0), at, side);
        const crew = gang.men.slice(n * 2, n * 2 + 2).map((man, k) => ({ ...man, health: 1, shirt: SHIRT[n * 2 + k]!, seed: `assaltante banco ${index} ${n * 2 + k}` }));
        this.cars.push({ unit, crew, phase: 'fleeing', slow: 0, wait: 2, heart: 1, stopping: false, thrown: false });
        host.drive(unit, false);
      });
      this.phase = 'chase';
      return;
    }
    this.truck = park(kind === 'forte' ? 'forte' : 'carga', 0, 1.7, 0);
    const long = this.truck.vehicle.halfLength;
    gang.shape.forEach((shape, n) => {
      // The armoured truck between the two; the van backed up behind the cargo.
      const unit = kind === 'forte' ? park(shape, n ? -(long + 8) : long + 8, 1.5, n ? 0.3 : -0.3) : park(shape, -(long + 11), 1.3, 0.3);
      this.cars.push({ unit, crew: [], phase: 'parked', slow: 0, wait: 2, heart: 1, stopping: false, thrown: false });
    });
    this.doors = spot(-(long + 1), 1.7);
    const by = this.cars[this.cars.length - 1]!.unit.vehicle;
    this.hold = { x: by.x + Math.sin(by.heading) * (by.halfLength + 0.8), z: by.z + Math.cos(by.heading) * (by.halfLength + 0.8) };
    gang.men.forEach((man, n) => {
      const shirt = SHIRT[n % SHIRT.length]!;
      const at = spot(-(long + 1.5) + n * 1.4, n % 2 ? 4 : 0.2);
      const walker = new Walker(at.x, at.z, way + Math.PI, shirt, { seed: `assaltante ${kind} ${index} ${n}` });
      this.men.push(fight.join(walker, 'bandit', man.weapon, { ...man, state: 'busy' }));
    });
    // Who was driving: one guard shot in the raid and the other holding out; or a driver face down.
    if (kind === 'forte') {
      const hurt = spot(2, 5.2);
      this.casualty = host.victim(hurt.x, hurt.z, GUARD);
      const at = spot(long + 1.4, 3.4);
      this.guard = fight.join(new Walker(at.x, at.z, way + Math.PI, GUARD, { seed: `vigilante ${index}` }), 'police', 'revolver', { vest: true, aim: 0.35, state: 'busy' });
      this.guard.walker.crouch = true;
    } else {
      const at = spot(3, 6);
      this.hostage = new Walker(at.x, at.z, way, '#c9a33c', { seed: `caminhoneiro ${index}` });
      this.hostage.scripted = true;
      this.hostage.crouch = true;
      host.addWalker(this.hostage);
    }
  }

  /** Where the thick of it is: the truck, or the car they stopped in. */
  get place(): Vehicle {
    return (this.truck ?? (this.cars.find((car) => car.phase === 'caught') ?? this.cars[0]!).unit).vehicle;
  }

  /** Shooting, or after a car. */
  get urgent(): boolean {
    return this.phase === 'shooting' || this.phase === 'running' || this.phase === 'chase';
  }
  get fleeing(): Getaway | null {
    return this.cars.find((car) => car.phase === 'fleeing') ?? null;
  }

  /** Metres from there to the nearest of the gang still about. */
  gap(x: number, z: number): number {
    return Math.min(...this.men.map((man) => Math.hypot(man.walker.x - x, man.walker.z - z)));
  }
  /** Nobody to shoot at and nowhere to go. */
  get idle(): boolean {
    return this.phase === 'mopping' || (this.phase === 'shooting' && this.cornered && this.host.fight.quiet > 15);
  }
  get left(): number {
    return this.men.filter((man) => ['busy', 'fight', 'run'].includes(man.state)).length;
  }

  /** What the status line says. */
  get line(): string {
    if (this.phase === 'robbing') return 'ASSALTO EM ANDAMENTO';
    if (this.phase === 'shooting' || this.phase === 'running') return `TIROTEIO · ${this.left} de pé`;
    if (this.phase === 'chase') return 'BANDIDOS EM FUGA';
    return this.men.some((man) => man.state === 'surrendered') ? 'E algema quem se rendeu' : '';
  }

  /** One that gave up within reach. */
  surrendered(x: number, z: number, reach: number): Fighter | null {
    return this.men.find((man) => man.state === 'surrendered' && Math.hypot(man.walker.x - x, man.walker.z - z) < reach) ?? null;
  }

  arrested(man: Fighter): void {
    if (man.state !== 'surrendered') return;
    this.taken += 1;
    this.host.fight.leave(man, true);
    this.host.arrest(man);
  }

  update(dt: number): void {
    if (this.phase === 'over') return;
    this.time += dt;
    const { host } = this;
    const { fight } = host;
    // Those on the ground are taken, whoever carries them off.
    for (const man of [...this.men]) {
      if (man.state !== 'down') continue;
      this.taken += 1;
      this.men.splice(this.men.indexOf(man), 1);
      fight.fighters.splice(fight.fighters.indexOf(man), 1);
    }
    this.hostage?.move(dt, 0, 0, false);
    const me = host.player();
    if (this.phase === 'robbing') {
      this.work(dt);
      const near = Math.hypot(me.x - this.place.x, me.z - this.place.z);
      const helped = fight.standing('police').some((one) => one !== this.guard);
      if ((!me.down && near < (host.dark() ? SEEN_DARK : SEEN)) || helped || fight.quiet < 1) this.open();
      else if (this.loot >= 1) this.scatter('Central: os bandidos estão deixando o local!');
    } else if (this.phase === 'shooting') {
      const lost = this.size - this.left;
      // With nothing to run in, it is a matter of time.
      if (this.cornered) for (const man of this.men) man.nerve -= dt / 90;
      if (this.left === 0) this.phase = 'mopping';
      else if (!this.cornered && (this.time > STAND || lost >= Math.ceil(this.size / 2))) this.scatter('Eles estão correndo para os carros!');
    } else if (this.phase === 'running') this.boarding();
    for (const car of this.cars) if (car.phase === 'fleeing') this.flight(car, dt);
    if ((this.phase === 'chase' || this.phase === 'mopping') && !this.fleeing) {
      if (this.left > 0) this.phase = 'shooting';
      else this.mop();
    }
  }

  /** The scene is taken down (a new game, the player starting over). */
  clear(): void {
    for (const man of [...this.men]) if (this.host.fight.fighters.includes(man)) this.host.fight.leave(man);
    if (this.guard && this.host.fight.fighters.includes(this.guard)) this.host.fight.leave(this.guard);
    if (this.hostage) this.host.removeWalker(this.hostage);
    for (const car of this.cars) if (car.phase === 'fleeing') this.host.drop(car.unit);
    else if (car.phase === 'parked') this.host.abandon(car.unit);
    if (this.truck) this.host.abandon(this.truck);
    this.phase = 'over';
  }

  /** The patrol ran into the getaway car. */
  rammed(vehicle: Vehicle, deltaV: number): void {
    const car = this.cars.find((one) => one.unit.vehicle === vehicle && one.phase === 'fleeing');
    if (!car || deltaV < 1) return;
    car.heart -= Math.min(0.5, deltaV * 0.09);
  }

  // --- the job

  private work(dt: number): void {
    this.loot = Math.min(1, this.loot + (dt / GANG[this.kind].time) * (this.left / this.size));
    if (this.kind === 'carga') this.showLoad();
    // The first keeps watch; the others go back and forth between the doors and the car.
    this.men.forEach((man, n) => {
      if (n === 0 || man.state !== 'busy') return;
      const { walker } = man;
      if (!man.goal || Math.hypot(man.goal.x - walker.x, man.goal.z - walker.z) < 0.7) {
        const full = !this.carrying.get(man);
        this.carrying.set(man, full);
        walker.carry = full ? 'back' : null;
        const to = full ? this.hold : this.doors;
        man.goal = { x: to.x + (n - 2) * 0.7, z: to.z + (n - 2) * 0.4 };
      }
    });
  }

  /** The crates on the bed go down with what is already in the van. */
  private showLoad(): void {
    const { cargo } = this.place.model;
    const stay = Math.ceil(cargo.length * (1 - this.loot));
    cargo.forEach((crate, n) => (crate.visible = n < stay));
  }

  private open(): void {
    this.phase = 'shooting';
    this.time = 0;
    for (const man of this.men) this.host.fight.alert(man);
    if (this.guard) this.host.fight.alert(this.guard);
    this.host.note('Estão atirando! Abrigue-se atrás da viatura: C agacha, botão direito mira.');
  }

  private scatter(why: string): void {
    this.phase = 'running';
    this.time = 0;
    this.host.note(why, why.startsWith('Central'));
    this.boarding();
  }

  /** Runs still, on tyres. */
  private works(car: Getaway): boolean {
    const v = car.unit.vehicle;
    return !v.wrecked && !v.burning && !v.rolledOver && v.flat.filter(Boolean).length < 2;
  }

  private boarding(): void {
    const cars = this.cars.filter((car) => car.phase === 'parked' && this.works(car));
    const men = this.men.filter((man) => ['busy', 'fight', 'run'].includes(man.state));
    if (!cars.length) {
      // Nothing left to run in: hold out, with less heart for it.
      if (!men.length) this.phase = 'mopping';
      for (const man of men) {
        if (man.state !== 'run' && man.state !== 'busy') continue;
        man.nerve -= 0.35;
        this.host.fight.alert(man);
      }
      if (men.length) {
        this.phase = 'shooting';
        this.cornered = true;
      }
      return;
    }
    men.forEach((man, n) => {
      // As many to each car as there are cars; the ones shut out of a crippled car change over.
      let car = this.seats.get(man);
      if (!car || !cars.includes(car)) this.seats.set(man, (car = cars[n % cars.length]!));
      const v = car.unit.vehicle;
      const door = { x: v.x + Math.cos(v.heading) * (v.halfWidth + 0.7), z: v.z - Math.sin(v.heading) * (v.halfWidth + 0.7) };
      this.host.fight.run(man, door);
      if (Math.hypot(man.walker.x - door.x, man.walker.z - door.z) > 1.1) return;
      car.crew.push(this.carry(man));
      this.men.splice(this.men.indexOf(man), 1);
      this.host.fight.leave(man);
    });
    const waiting = this.men.some((man) => man.state === 'run');
    for (const car of cars) if (car.crew.length && (!waiting || this.time > 9)) this.go(car);
    if (!waiting && !this.cars.some((car) => car.phase === 'parked' && car.crew.length)) this.phase = 'chase';
  }

  private carry(man: Fighter): Man {
    const { weapon, vest, aim, health, nerve } = man;
    return { weapon, vest, aim, health, nerve, shirt: SHIRT[this.taken % SHIRT.length]!, seed: `assaltante ${this.index} ${weapon}` };
  }

  // --- the getaway

  private go(car: Getaway): void {
    car.phase = 'fleeing';
    this.host.drive(car.unit, false);
    this.host.note(`Central: ${this.kind === 'forte' ? 'carro dos bandidos' : 'perua com a carga'} em fuga. Atrás dele, viatura!`, true);
  }

  private flight(car: Getaway, dt: number): void {
    const { host } = this;
    const { unit } = car;
    const v = unit.vehicle;
    const me = host.player();
    const gap = Math.hypot(v.x - me.x, v.z - me.z);
    if (this.kind === 'banco') host.pace(unit, gap < 190);
    if (host.lost(unit) || gap > (this.kind === 'banco' ? AWAY_SEEN : AWAY)) {
      if (this.kind === 'banco' && host.intercept()) {
        car.phase = 'caught';
        this.taken += car.crew.length;
        car.crew = [];
        host.drop(unit);
        host.note('Gavião: o outro carro foi fechado pela viatura de apoio. Todos presos!', true);
        return;
      }
      car.phase = 'away';
      this.gone += car.crew.length;
      car.crew = [];
      host.drop(unit);
      host.note('Central: perdemos o carro dos bandidos.', true);
      return;
    }
    car.slow = v.speed < 2.5 ? car.slow + dt : 0;
    // Thrown out in the crash, the driver is already on the ground.
    if (!unit.aboard && !car.stopping) car.thrown = true;
    if (v.wrecked || !unit.aboard || car.heart <= 0 || v.rolledOver || car.slow > 4 || v.flat.filter(Boolean).length > 1) {
      if (v.speed > 1.5) {
        car.stopping = true;
        unit.aboard = false;
        return;
      }
      car.phase = 'caught';
      if (!this.truck) this.index = v.trackIndex;
      if (car.thrown) {
        this.taken += 1;
        car.crew.shift();
      }
      host.abandon(unit);
      car.crew.forEach((man, n) => {
        const side = n % 2 ? -1 : 1;
        const along = n > 1 ? -1.3 : 0.2;
        const x = v.x + Math.cos(v.heading) * side * (v.halfWidth + 0.8) + Math.sin(v.heading) * along;
        const z = v.z - Math.sin(v.heading) * side * (v.halfWidth + 0.8) + Math.cos(v.heading) * along;
        const fighter = host.fight.join(new Walker(x, z, v.heading, man.shirt, { seed: man.seed }), 'bandit', man.weapon, { ...man, state: 'fight' });
        fighter.health = Math.max(0.15, man.health - (v.wrecked ? 0.25 : 0));
        this.men.push(fighter);
        // Out of a crashed car most have had enough.
        if (Math.random() < (v.wrecked ? 0.75 : 0.5)) host.fight.surrender(fighter);
        else fighter.nerve = Math.min(fighter.nerve, 0.5);
      });
      car.crew = [];
      this.cornered = true;
      host.note('O carro dos bandidos parou! Desça com cuidado.');
      return;
    }
    // Whoever is not driving shoots back at a patrol close behind.
    car.wait -= dt;
    if (car.crew.length > 1 && gap < 45 && gap > 6 && car.wait <= 0) {
      car.wait = 1.1 + Math.random() * 1.4;
      host.shootFrom(unit, car.crew[1]!.weapon === 'escopeta' ? 'revolver' : car.crew[1]!.weapon);
    }
  }

  // --- afterwards

  private mop(): void {
    this.phase = 'mopping';
    // Everyone cuffed, or left long enough for whoever is there to do it.
    const waiting = this.men.filter((man) => man.state === 'surrendered');
    if (waiting.length) return;
    this.finish();
  }

  /** Nobody is left to hold them there: those still on their feet are off into the cane. */
  slip(): void {
    for (const man of [...this.men]) {
      this.gone += 1;
      this.men.splice(this.men.indexOf(man), 1);
      this.host.fight.leave(man);
    }
    this.phase = 'mopping';
  }

  private finish(): void {
    this.phase = 'over';
    const { host } = this;
    // A car that got away with its men has its share of the load.
    const away = this.cars.filter((car) => car.phase === 'away').length;
    this.outcome = { kind: this.kind, gang: this.size, taken: this.taken, away: this.gone, lost: this.loot * (away / this.cars.length) };
    for (const car of this.cars) if (car.phase === 'parked') host.abandon(car.unit);
    // The victims get back in and drive off, if it still goes.
    if (!this.truck) return;
    const v = this.truck.vehicle;
    const survivor = this.hostage ?? (this.guard && this.guard.state !== 'down' ? this.guard.walker : null);
    if (survivor) {
      if (this.guard && host.fight.fighters.includes(this.guard)) host.fight.leave(this.guard);
      else host.removeWalker(survivor);
    }
    if (survivor && !v.wrecked && !v.burning && !v.rolledOver && !v.flat.some(Boolean)) host.drive(this.truck, true);
    else host.abandon(this.truck);
  }
}
