import type { Vehicle } from './vehicle';
import { Walker } from './walker';

/**
 * The bad officer's big job (owner, 22/12): the getaway driver. Taken at the pay phone of a petrol
 * station; a prepared car waits in its yard. Drive to where the robbers are, wait with the engine
 * running, shake off the police with them aboard, and bring them back to the station.
 *
 * The patrols after the player follow the way he went, crumb by crumb, so that they turn where he
 * turned, on any road or off it; close up, they pass him and slow down in front, to box him in.
 */
interface Spot {
  x: number;
  z: number;
}

/** One of the patrols after the player. */
export interface Hunter {
  vehicle: Vehicle;
  /** The next crumb it makes for. */
  at: number;
  still: number;
  back: number;
  /** Which side it passes him on. */
  side: 1 | -1;
}

export interface GetawayHost {
  /** The player is at the wheel of the getaway car. */
  driving(): boolean;
  /** The officer cannot go on: thrown out, run over, on the roof. */
  fallen(): boolean;
  /** Where the player is, on foot or not. */
  player(): Spot;
  /** A patrol on the road there, going that way; null if there is no room. */
  patrol(at: Spot, heading: number, speed: number): Vehicle | null;
  /** Still on the road with somebody at the wheel. */
  able(vehicle: Vehicle): boolean;
  vehicles(): readonly Vehicle[];
  /** On the asphalt there. */
  paved(at: Spot): boolean;
  steer(vehicle: Vehicle, to: Spot, look: number): void;
  add(walker: Walker): void;
  remove(walker: Walker): void;
  note(text: string, onRadio?: boolean): void;
}

export type Ending = 'paid' | 'caught' | 'off';

const CREW = 3;
/** Seconds to get in the car, to get there, and between getting there and their coming out. */
const LATE = { car: 150, going: 480 } as const;
const WAIT = 9;
/** Nobody within this for that long, and they are shaken off. */
const CLEAR = 260;
const CLEAR_TIME = 8;
/** Patrols in all, and seconds before another comes: soon enough that crashing them is not yet an escape. */
const SENT = 5;
const RELIEF = 6;
const TOP = 43;
/** The braking they count on, m/s2. */
const SLOW = 4;
const CRUMB = 5;

export class Getaway {
  phase: 'car' | 'going' | 'waiting' | 'boarding' | 'run' | 'home' | 'over' = 'car';
  ending: Ending | null = null;
  readonly hunters: Hunter[] = [];
  aboard = 0;
  private readonly crew: Walker[] = [];
  private readonly trail: Spot[] = [];
  private time = 0;
  private sent = 0;
  /** When the last patrol was sent. */
  private last = 0;
  private free = 0;
  private boxed = 0;
  private told = false;
  /** Called off: only the car is to be brought back. */
  private off = false;

  constructor(
    readonly car: Vehicle,
    /** Where the car stood, and where they come back to. */
    readonly home: Spot & { index: number; side: 1 | -1 },
    readonly site: Spot & { index: number; side: 1 | -1; out: Spot },
    private readonly host: GetawayHost,
  ) {}

  /** Where the player has to go now. */
  get goal(): (Spot & { index: number; side: 1 | -1 }) | null {
    if (this.phase === 'going') return this.site;
    return this.phase === 'home' ? this.home : null;
  }

  get line(): string {
    switch (this.phase) {
      case 'car':
        return 'SERVIÇO · entre no carro preto (F)';
      case 'going':
        return 'SERVIÇO · vá buscar os homens';
      case 'waiting':
      case 'boarding':
        return `MOTOR LIGADO · espere (${this.aboard}/${CREW} dentro)`;
      case 'run':
        return `DESPISTE A PRB · ${this.free > 0 ? 'eles estão perdendo você' : `${this.active.length} viatura${this.active.length === 1 ? '' : 's'} atrás`}`;
      case 'home':
        return this.off ? 'SERVIÇO CANCELADO · devolva o carro no posto' : 'LIMPO · volte ao posto de combustível';
      default:
        return '';
    }
  }

  private get active(): Hunter[] {
    return this.hunters.filter((one) => this.host.able(one.vehicle));
  }

  update(dt: number): void {
    if (this.phase === 'over') return;
    this.time += dt;
    const { host, car } = this;
    const driving = host.driving();
    if (driving) {
      const last = this.trail[this.trail.length - 1];
      if (!last || Math.hypot(car.x - last.x, car.z - last.z) > CRUMB) this.trail.push({ x: car.x, z: car.z });
    }
    const broken = car.wrecked || car.burning || car.rolledOver || host.fallen();
    const hot = this.phase === 'boarding' || this.phase === 'run' || (this.phase === 'home' && !this.off);
    if (broken) return this.end(hot ? 'caught' : 'off');
    const next = (phase: Getaway['phase']): void => {
      this.phase = phase;
      this.time = 0;
    };
    if (this.phase === 'car') {
      if (driving) {
        next('going');
        host.note('Voz: a turma está te esperando. Encoste no acostamento e não desligue o motor.');
      } else if (this.time > LATE.car) {
        host.note('Voz: demorou demais. O serviço ficou com outro.');
        this.end('off');
      }
      return;
    }
    if (this.phase === 'going' || this.phase === 'waiting') {
      const there = driving && Math.hypot(car.x - this.site.x, car.z - this.site.z) < 24 && car.speed < 1 && car.running;
      if (this.phase === 'going') {
        if (there) {
          next('waiting');
          host.note('Aqui mesmo. Fique no volante, eles já vêm.');
        } else if (this.time > LATE.going) this.cancel('Voz: já era, a turma foi embora. Devolva o carro.');
        return;
      }
      if (!there) return next('going');
      if (this.time < WAIT) return;
      next('boarding');
      for (let n = 0; n < CREW; n += 1) {
        const walker = new Walker(this.site.out.x + n * 1.3, this.site.out.z + n * 0.9, 0, ['#2b2b2e', '#4a3328', '#33404a'][n]!, { seed: `turma ${n}` });
        walker.hurry = true;
        walker.carry = n ? null : 'back';
        this.crew.push(walker);
        host.add(walker);
      }
      host.note('Lá vêm eles! Alarme tocando, a PRB já foi avisada.');
      return;
    }
    if (this.phase === 'boarding') {
      const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];
      for (const walker of [...this.crew]) {
        const side = (walker.x - car.x) * cos - (walker.z - car.z) * sin >= 0 ? 1 : -1;
        const door = { x: car.x + cos * side * (car.halfWidth + 0.7) - sin * 0.6, z: car.z - sin * side * (car.halfWidth + 0.7) - cos * 0.6 };
        walker.target = door;
        // One the player ran over is not getting in.
        if (!walker.down && (car.speed > 2 || Math.hypot(walker.x - door.x, walker.z - door.z) > 1.1)) continue;
        if (!walker.down) {
          this.aboard += 1;
          host.remove(walker);
        }
        this.crew.splice(this.crew.indexOf(walker), 1);
      }
      if (this.crew.length && (this.time < 35 || !this.aboard)) {
        if (this.time > 35) this.cancel('Você deixou a turma para trás. Devolva o carro e suma.');
        return;
      }
      for (const walker of this.crew.splice(0)) host.remove(walker);
      if (!this.aboard) return this.cancel('Ninguém entrou. O serviço acabou: devolva o carro.');
      next('run');
      host.note('Todos dentro! Pé na tábua!');
      return;
    }
    if (this.phase === 'run') {
      this.send();
      const near = Math.min(Infinity, ...this.active.map(({ vehicle }) => Math.hypot(vehicle.x - car.x, vehicle.z - car.z)));
      this.free = this.sent > 0 && near > CLEAR ? this.free + dt : 0;
      const me = host.player();
      const reached = this.active.some(({ vehicle }) => Math.hypot(vehicle.x - me.x, vehicle.z - me.z) < (driving ? 9 : 30));
      this.boxed = reached && (!driving || car.speed < 2.5) ? this.boxed + dt : 0;
      if (this.boxed > 3) return this.end('caught');
      if (this.free > CLEAR_TIME && this.time > 25) {
        next('home');
        host.note('Sumiram! Volte ao posto de combustível, devagar para não chamar atenção.');
      }
      return;
    }
    // Back at the station.
    if (driving && car.speed < 1 && Math.hypot(car.x - this.home.x, car.z - this.home.z) < 13) this.end(this.off ? 'off' : 'paid');
    else if (!driving && !this.told) {
      this.told = true;
      host.note('O carro tem de voltar ao posto de combustível.');
    }
  }

  /**
   * The patrols, from back down the way he came: two at first, one more if he is still in sight, and
   * others for those that crashed. Five in all: with those out of it, he is free.
   */
  private send(): void {
    const { host } = this;
    if (this.sent === 0 && this.time > 0.5) host.note('Central: assalto na região, carro preto em fuga! Todas as viaturas!', true);
    const wanted = this.time > 40 && this.free === 0 ? 3 : 2;
    const due = this.sent < 2 ? this.time > 0.5 + this.sent * 2.5 : this.sent < SENT && this.active.length < wanted && this.time - this.last > RELIEF;
    if (!due) return;
    // Out of sight, some 150 m back; brought there with room round it.
    let left = 150 + this.sent * 25;
    for (let n = this.trail.length - 1; n > 0; n -= 1) {
      left -= CRUMB;
      if (left > 0) continue;
      const [at, ahead] = [this.trail[n - 1]!, this.trail[n]!];
      const vehicle = host.patrol(at, Math.atan2(ahead.x - at.x, ahead.z - at.z), 26);
      if (!vehicle) continue;
      this.hunters.push({ vehicle, at: n, still: 0, back: 0, side: this.sent % 2 ? -1 : 1 });
      this.sent += 1;
      this.last = this.time;
      return;
    }
  }

  private cancel(text: string): void {
    for (const walker of this.crew.splice(0)) this.host.remove(walker);
    this.off = true;
    this.phase = 'home';
    this.time = 0;
    this.host.note(text);
  }

  private end(how: Ending): void {
    for (const walker of this.crew.splice(0)) this.host.remove(walker);
    this.phase = 'over';
    this.ending = how;
  }

  /** Taken down: a new game, the player starting over. */
  clear(): void {
    this.end('off');
  }

  /** A patrol after the player: its wheel and pedals for this frame. */
  drive(hunter: Hunter, dt: number): void {
    const { car, host, trail } = this;
    const v = hunter.vehicle;
    const speed = v.forwardSpeed;
    // Up against something: back off, and try again.
    hunter.still = v.speed < 1 ? hunter.still + dt : 0;
    const direct = Math.hypot(car.x - v.x, car.z - v.z);
    if (hunter.still > 2 && direct > 11) {
      hunter.back = 1.4;
      hunter.still = 0;
    }
    if (hunter.back > 0) {
      hunter.back -= dt;
      Object.assign(v, { reversing: true, throttle: 0.7, brake: 0, handbrake: 0, steerTarget: hunter.side * 0.3 });
      return;
    }
    const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];
    const along = (v.x - car.x) * sin + (v.z - car.z) * cos;
    const look = 8 + Math.abs(speed) * 0.55;
    let to: Spot;
    let want = TOP;
    if (direct < 32 && Math.cos(v.heading - car.heading) > 0.2) {
      // Alongside, then onto his line in front, slowing.
      const lane = along > 7 ? 0 : hunter.side * 3.3;
      const ahead = along + look;
      to = { x: car.x + sin * ahead + cos * lane, z: car.z + cos * ahead - sin * lane };
      const beside = Math.abs((v.x - car.x) * cos - (v.z - car.z) * sin) > 2;
      want = along > 7 ? Math.max(0, car.forwardSpeed - 4) : beside ? car.forwardSpeed + 6 : car.forwardSpeed + Math.sqrt(2 * SLOW * Math.max(0, -along - 8.5));
      hunter.at = Math.max(hunter.at, trail.length - 4);
    } else {
      while (hunter.at < trail.length - 1 && Math.hypot(trail[hunter.at]!.x - v.x, trail[hunter.at]!.z - v.z) < look) hunter.at += 1;
      to = trail[hunter.at] ?? car;
      if (hunter.at >= trail.length - 1) to = car;
      // The bends he took, read off the crumbs: as fast as each lets it, braking in time.
      for (let n = hunter.at; n < Math.min(trail.length - 4, hunter.at + 22); n += 2) {
        const [a, b, c] = [trail[n]!, trail[n + 2]!, trail[n + 4]!];
        const bend = Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z);
        const turn = Math.abs(Math.atan2(Math.sin(bend), Math.cos(bend)));
        const radius = (2 * CRUMB) / Math.max(turn, 0.001);
        want = Math.min(want, Math.sqrt(6 * radius + 2 * 4.5 * Math.max(0, (n - hunter.at) * CRUMB)));
      }
      // In time not to run into him, should he be standing.
      want = Math.min(want, Math.max(3, car.forwardSpeed) + Math.sqrt(2 * SLOW * Math.max(0, direct - 14)));
    }
    // Round whoever is in the way.
    const [fx, fz] = [Math.sin(v.heading), Math.cos(v.heading)];
    for (const other of host.vehicles()) {
      if (other === v || other === car) continue;
      const [dx, dz] = [other.x - v.x, other.z - v.z];
      const front = dx * fx + dz * fz;
      const aside = dx * fz - dz * fx;
      if (front < 0 || front > 12 + speed * 1.1 || Math.abs(aside) > v.halfWidth + other.halfWidth + 0.6) continue;
      // By whichever side has road, the shorter way first; with none, it waits behind.
      const room = v.halfWidth + other.halfWidth + 1.1;
      const near = aside > 0 ? -1 : 1;
      for (const way of [near, -near]) {
        const shift = way * room + aside;
        const past = { x: to.x + fz * shift, z: to.z - fx * shift };
        if (!host.paved({ x: other.x + fz * way * room, z: other.z - fx * way * room }) && host.paved(v)) continue;
        to = past;
        break;
      }
      const closing = other.speed * Math.cos(other.heading - v.heading);
      want = Math.min(want, Math.max(4, closing) + Math.sqrt(2 * SLOW * Math.max(0, front - v.halfLength - other.halfLength - 2)) + 3);
    }
    host.steer(v, to, Math.max(6, Math.hypot(to.x - v.x, to.z - v.z)));
    v.reversing = false;
    v.handbrake = 0;
    v.throttle = Math.max(0, Math.min(1, (want - speed) * 0.25));
    v.brake = Math.max(0, Math.min(1, (speed - want) * 0.3));
  }
}
