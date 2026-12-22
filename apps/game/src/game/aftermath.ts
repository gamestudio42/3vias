import * as THREE from 'three';
import { ps1Material } from '../render/ps1';
import type { Debris, Piece } from './debris';
import { UNIFORM, type Effects } from './effects';
import type { Vehicle } from './vehicle';
import type { Victim, Victims } from './victims';
import { Walker } from './walker';
import type { Layout } from '../world/layout';
import type { Track } from '../world/track';

/**
 * What the police do after a crash (owner, 21/12: "a polícia tem que fazer tudo, pôr cone,
 * resgatar os mortos e o carro"), to be watched: the patrols stop short of the wreck and shield
 * it, the officers get out, close the lane with cones, put the fire out, pull out whoever is
 * trapped, give first aid, cover the dead and arrest whoever can walk; the ambulance, the
 * morgue's van and the tow truck come in turn; then the road is swept, the cones come in and it
 * reopens.
 *
 * The officers' jobs and the running of the scene are generators: each `yield` is one frame.
 */

/** A patrol at the scene, as this module needs it (main's Driver). */
export interface Unit {
  vehicle: Vehicle;
  direction: 1 | -1;
  aboard: boolean;
}

/** A vehicle that crashed here, and whether somebody is still trapped in it. */
export interface Wreck {
  vehicle: Vehicle;
  trapped: boolean;
}

/** What the police are called to: a vehicle, or the spot where somebody lies. */
export type Crash = Pick<Vehicle, 'x' | 'z' | 'speed' | 'trackIndex'>;

export interface Site {
  /** The road sample beside the wreck, the way its traffic runs, and how far across it lies. */
  index: number;
  direction: 1 | -1;
  lateral: number;
}

/** The game around the scene. */
export interface AftermathHost {
  readonly scene: THREE.Scene;
  readonly track: Track;
  readonly layout: Layout;
  readonly casualties: Victims;
  readonly debris: Debris;
  readonly effects: Effects;
  /** Everything wrecked on the road now, the player's car too once the race is over. */
  wrecks(): Wreck[];
  /** Out of a wreck and onto the road beside it. */
  extract(vehicle: Vehicle): Victim | null;
  addWalker(walker: Walker): void;
  dropWalker(walker: Walker): void;
  /** Hurt only lightly, this one gets up by himself (the player). */
  mayRise(victim: Victim): boolean;
  /** Not the scene's to see to. */
  spared(victim: Victim): boolean;
  /** A patrol taken off the pursuit or the road for this. */
  enlist(unit: Unit): void;
  /** Patrols sent by the Central, from down the road. */
  reinforce(site: Site, count: number): Unit[];
  /** A patrol back to ordinary driving. */
  release(unit: Unit): void;
  steer(unit: Unit, lane: number): void;
  /**
   * On the way to a spot `reach` metres on: the lane to take past whatever stands in it, and the
   * speed that still stops short of the nearest thing ahead.
   */
  way(unit: Unit, lane: number, reach: number): { lane: number; limit: number };
  cruise(unit: Unit): number;
  /** Nothing within `room` metres behind it. */
  clearBehind(vehicle: Vehicle, room: number): boolean;
  /** Turns the traffic out of the lane; returns where the cones go, first to last. */
  closeLane(site: Site): { x: number; z: number }[];
  openLane(): void;
  placeCone(x: number, z: number): Piece;
  removeCone(cone: Piece): void;
  /** The ambulance for the living, the morgue's van for the dead. */
  callAmbulance(who: 'living' | 'dead'): void;
  ambulanceBusy(): boolean;
  /** The medics are already lifting this one. */
  loading(victim: Victim): boolean;
  /** No medic is at this one, so it may get up. */
  canRecover(victim: Victim): boolean;
  callTow(): void;
  /** The truck could not do it: it packs up and goes, so that the next wreck gets another. */
  dismissTow(): void;
  towBusy(): boolean;
  /** Help still standing in the closed lane. */
  laneBusy(): boolean;
  /** Near enough for the player to see it. */
  inSight(vehicle: Vehicle): boolean;
  /** Takes a wreck off the road at once (the tow truck could not get to it). */
  scrap(vehicle: Vehicle): void;
  note(text: string): void;
}

type Script = Generator<void, void, void>;

interface Agent {
  walker: Walker;
  unit: Unit;
  job: Script | null;
  /** What it is on, so that nobody else takes the same. */
  on: unknown;
  pose: 'spray' | 'flag' | null;
}

interface Post {
  unit: Unit;
  /** Metres before the wreck along the road (negative: past it). */
  short: number;
  parked: boolean;
  time: number;
  out: boolean;
  /** Reversing, because it stopped too close. */
  backing: boolean;
}

/** Metres before the wreck where the patrols stop, one behind the other: clear of a fire. */
const SHORT = [15, 23, 31] as const;
/** One that had already gone by stops past it, leaving the tow truck its room. */
const PAST = -34;
/** Wrecks and casualties this near belong to the scene. */
const REACH = 90;
/** Seconds of extinguisher, one officer alone. */
const DOUSE = 11;

const TARP = ps1Material('#35506e');
const STEEL = ps1Material('#b52a22');
const HORN = ps1Material('#1d1c1a');

/** The tarp over a dead body: on the road, or `y` up on a stretcher. */
export function bodyCover(y = 0): THREE.Group {
  const group = new THREE.Group();
  group.position.y = y;
  const part = (w: number, h: number, d: number, z: number): void => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), TARP);
    mesh.position.set(0, h / 2, z);
    group.add(mesh);
  };
  // Over the head, the body and the feet; the hem lies flat around.
  part(1.05, 0.05, 2.3, 0);
  part(0.62, 0.34, 1.5, 0);
  part(0.42, 0.4, 0.4, 0.78);
  part(0.5, 0.3, 0.3, -0.85);
  return group;
}

function extinguisher(): THREE.Group {
  const group = new THREE.Group();
  const bottle = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.46, 0.17), STEEL);
  const horn = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.34), HORN);
  horn.position.set(0, 0.2, 0.24);
  group.add(bottle, horn);
  group.position.set(0, 0.12, 0.44);
  return group;
}

const distance = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

export class Aftermath {
  site: Site | null = null;
  /** One line on what is going on, for the panel. */
  status = '';
  finished = false;
  /** Counted for the closing line. */
  readonly tally = { arrested: 0, dead: 0, towed: 0 };

  private readonly posts: Post[] = [];
  private agents: Agent[] = [];
  private suspects: { walker: Walker; held: boolean }[] = [];
  private readonly tarps = new Map<Victim, THREE.Group>();
  private spots: { x: number; z: number }[] = [];
  private cones: Piece[] = [];
  /** How many of the spots have been taken by an officer with cones. */
  private laid = 0;
  private closed = false;
  private director: Script | null = null;
  private phase: 'work' | 'sweep' | 'cones' | 'leave' = 'work';
  /** What the camera looks at, eased. */
  private readonly eye = new THREE.Vector3();
  private look: { x: number; z: number } | null = null;
  private dt = 0;
  /** Seconds since the morgue's van could be called. */
  private waited = 0;
  private time = 0;
  /** A knock the officers were waiting for: the first wreck, whose rest sets the site. */
  private first: Crash | null = null;

  constructor(private readonly host: AftermathHost) {}

  get running(): boolean {
    return this.director !== null || this.finished;
  }

  /** `units`: patrols already on the road that take it (they drive there by `drive`). */
  begin(first: Crash, units: readonly Unit[], wanted: number): void {
    this.clear();
    this.first = first;
    this.eye.set(first.x, 0, first.z);
    this.take(units);
    this.director = this.run(wanted);
    this.status = 'A PRB está chegando ao local';
  }

  /** The race is over for the player too, near a scene already running. */
  joins(x: number, z: number): boolean {
    return this.director !== null && this.phase === 'work' && distance(this.centre(), { x, z }) < REACH * 0.7;
  }

  /** More patrols for the scene (the rest of the pursuit). */
  take(units: readonly Unit[]): void {
    for (const unit of units) {
      if (this.has(unit)) continue;
      this.host.enlist(unit);
      this.posts.push({ unit, short: 0, parked: false, time: 0, out: false, backing: false });
    }
    this.line();
  }

  has(unit: Unit): boolean {
    return this.posts.some((post) => post.unit === unit);
  }

  /** Parked at the scene with its officers out working. */
  left(unit: Unit): boolean {
    return this.agents.length > 0 && this.posts.some((post) => post.unit === unit && post.out);
  }

  /** Someone who climbed out of a racing car: to be arrested. */
  suspect(walker: Walker): void {
    this.suspects.push({ walker, held: false });
  }

  /** An officer who climbed out of a wrecked patrol works on foot like the others. */
  adopt(walker: Walker, unit: Unit): void {
    walker.target = null;
    this.agents.push({ walker, unit, job: null, on: null, pose: null });
  }

  centre(): { x: number; z: number } {
    if (this.site) return this.host.track.offset(this.site.index, this.site.lateral);
    return this.first ?? { x: this.eye.x, z: this.eye.z };
  }

  focus(): THREE.Vector3 {
    return this.eye;
  }

  /** Everything put away at once: a new scene, a reset, or the player is long gone. */
  clear(): void {
    for (const agent of this.agents) this.host.dropWalker(agent.walker);
    for (const cone of this.cones) this.host.removeCone(cone);
    if (this.closed) this.host.openLane();
    for (const cover of this.tarps.values()) cover.removeFromParent();
    this.tarps.clear();
    for (const post of this.posts) this.host.release(post.unit);
    this.posts.length = 0;
    this.agents = [];
    this.cones = [];
    this.spots = [];
    this.laid = 0;
    this.closed = false;
    this.director = null;
    this.site = null;
    this.first = null;
    this.look = null;
    this.phase = 'work';
    this.finished = false;
    this.status = '';
    this.time = 0;
    Object.assign(this.tally, { arrested: 0, dead: 0, towed: 0 });
  }

  // --- driving: called for each of its patrols instead of the traffic's own driving

  drive(unit: Unit): void {
    const post = this.posts.find((one) => one.unit === unit);
    const v = unit.vehicle;
    v.handbrake = 0;
    v.throttle = 0;
    v.reversing = false;
    if (!post || post.parked) {
      v.brake = 1;
      v.steerTarget = 0;
      return;
    }
    const { track, layout } = this.host;
    const at = this.first && !this.site ? track.locate(this.first.x, this.first.z, this.first.trackIndex) : this.site;
    if (!at) return void (v.brake = 1);
    const way = unit.direction;
    // The lane the wreck is in, or the nearest to it.
    const inner = this.innerLane(at.index, way, at.lateral);
    const lane = layout.home(v.trackIndex, way, inner);
    const gap = way * track.between(v.trackIndex, at.index) - post.short;
    const speed = v.forwardSpeed;
    // Too close, or right up against it: back off, straight along the road; far enough to come
    // forward again into the lane, if it had swerved out of it.
    const astray = Math.abs(v.lateral - lane) > 1.4;
    if (post.short > 0 && speed < 0.6 && (gap < -2.5 || (astray && gap < 8))) post.backing = true;
    else if (gap > (astray ? 14 : -0.5)) post.backing = false;
    if (post.backing) {
      if (!this.host.clearBehind(v, 2.5)) return void (v.brake = 1);
      const along = track.heading(v.trackIndex) + (way < 0 ? Math.PI : 0);
      const off = Math.atan2(Math.sin(along - v.heading), Math.cos(along - v.heading));
      v.reversing = true;
      v.throttle = speed > -3 ? 0.55 : 0;
      v.brake = speed < -4 ? 0.4 : 0;
      v.steerTarget = Math.max(-0.4, Math.min(0.4, -off * 1.2));
      return;
    }
    const path = this.host.way(unit, lane, Math.max(6, gap));
    // At speed it only brakes, straight on in the lane it has: turning too, it would spin.
    const hold = speed > 8 && gap < 70;
    const rim = layout.edge(v.trackIndex, way) - 1;
    this.host.steer(unit, hold ? way * Math.max(layout.median(v.trackIndex) + 1, Math.min(rim, way * v.lateral)) : path.lane);
    const want = Math.min(this.host.cruise(unit), path.limit, Math.sqrt(2 * 5 * Math.max(0, gap)));
    v.throttle = Math.max(0, Math.min(1, (want - speed) * 0.25));
    // Not standing on the brake while it turns: that slides it off the road.
    const along = track.heading(v.trackIndex) + (way < 0 ? Math.PI : 0);
    const askew = Math.abs(Math.sin(v.heading - along)) + Math.abs(v.omega) * 0.3;
    v.brake = Math.max(0, Math.min(speed > 6 && askew > 0.04 ? 0.4 : 0.9, (speed - want) * 0.35));
  }

  private innerLane(index: number, way: 1 | -1, lateral: number): boolean {
    const { layout } = this.host;
    if (layout.lanes(index, way) < 1.9) return false;
    return way * lateral < layout.median(index) + layout.laneWidth(index);
  }

  /** Who stops where: the nearest to the wreck closest to it; whoever is well past it, beyond. */
  private line(): void {
    const at = this.first ?? this.centre();
    const { track } = this.host;
    const index = this.site?.index ?? track.locate(at.x, at.z, this.first?.trackIndex ?? -1).index;
    const before = (post: Post): number => post.unit.direction * track.between(post.unit.vehicle.trackIndex, index);
    const waiting = this.posts.filter((post) => !post.parked).sort((a, b) => before(a) - before(b));
    const taken = this.posts.filter((post) => post.parked).map((post) => post.short);
    const free = SHORT.filter((short) => !taken.includes(short));
    for (const post of waiting) post.short = before(post) < -9 ? PAST : (free.shift() ?? SHORT[SHORT.length - 1]! + 8);
  }

  private parking(): void {
    for (const post of [...this.posts]) {
      if (post.parked) continue;
      const v = post.unit.vehicle;
      const gap = post.unit.direction * this.host.track.between(v.trackIndex, this.site!.index) - post.short;
      post.time = v.speed < 0.5 ? post.time + this.dt : 0;
      // Stuck across the lane left open: it goes on its way rather than block the road.
      const lane = this.host.layout.home(v.trackIndex, post.unit.direction, this.innerLane(this.site!.index, post.unit.direction, this.site!.lateral));
      if (Math.abs(v.lateral - lane) > 1.6) {
        if (post.time > 9 && this.posts.length > 1) {
          this.posts.splice(this.posts.indexOf(post), 1);
          this.host.release(post.unit);
        } else if (post.time > 20) post.parked = true;
        continue;
      }
      // There; or held up (another patrol behind it, a wreck in the way) for a while.
      if (post.time > (Math.abs(gap) < 4 ? 0.4 : gap < 0 ? 7 : gap < 25 ? 4 : 9)) post.parked = true;
    }
  }

  // --- the scene, from the crash to the open road

  private *run(wanted: number): Script {
    const { host } = this;
    // The wreck comes to rest first (a car on fire may roll on a good way).
    for (let t = 0; t < 12 && this.first && (this.first.speed > 0.8 || t < 0.8); t += this.dt) {
      this.look = this.first;
      yield;
    }
    this.fixSite();
    const site = this.site!;
    // Patrols past it, or on the other carriageway, cannot come back: others are sent.
    for (const post of [...this.posts]) {
      const gap = site.direction * host.track.between(post.unit.vehicle.trackIndex, site.index);
      if (post.unit.direction === site.direction && gap > PAST - 6 && gap < 1500 && !post.unit.vehicle.wrecked) continue;
      this.posts.splice(this.posts.indexOf(post), 1);
      host.release(post.unit);
    }
    const missing = wanted - this.posts.length;
    if (missing > 0) {
      this.take(host.reinforce(site, missing));
      host.note('Central: acidente na pista. Viaturas a caminho do local.');
    } else if (this.posts.length) host.note('Viatura: perseguição encerrada, os carros bateram. Vamos isolar o local.');
    this.line();
    for (let t = 0; t < 70 && !this.posts.some((post) => post.parked); t += this.dt) yield;
    this.status = 'Isolando o local e socorrendo';
    this.spots = host.closeLane(site);
    this.closed = true;

    // The ambulance as soon as there is somebody for it; the morgue's van once the living are gone.
    let quiet = 0;
    for (let t = 0; t < 420; t += this.dt) {
      const wrecks = this.wrecks();
      // The engines are turned off, or a holed radiator sets one alight later on.
      for (const wreck of wrecks) wreck.vehicle.ignition = false;
      const burning = wrecks.some((wreck) => wreck.vehicle.burning);
      const trapped = wrecks.some((wreck) => wreck.trapped);
      const here = this.casualties();
      const living = here.filter((victim) => victim.state !== 'dead');
      const dead = here.filter((victim) => victim.state === 'dead');
      this.sendForHelp(trapped);
      this.status = burning
        ? 'Apagando o fogo'
        : trapped
          ? 'Tirando quem ficou preso nas ferragens'
          : living.length
            ? 'Socorrendo os feridos'
            : dead.length
              ? 'Aguardando o rabecão para recolher o corpo'
              : 'Isolando o local';
      const someone = living[0] ?? dead[0];
      this.look = burning || trapped || !someone ? this.centre() : { x: someone.figure.position.x, z: someone.figure.position.z };
      const busy = burning || trapped || here.length > 0 || this.suspects.some((one) => this.near(one.walker)) || (this.laid < this.spots.length && this.agents.length > 0);
      quiet = busy ? 0 : quiet + this.dt;
      if (quiet > 1.5) break;
      yield;
    }

    // The wrecks, one truck each.
    this.status = 'O guincho vem buscar o carro';
    for (let n = 0; n < 6; n += 1) {
      const next = this.wrecks()[0];
      if (!next) break;
      const before = this.wrecks().length;
      // With nobody there to watch it, it takes no longer than it has to.
      if (!host.inSight(next.vehicle) && !host.towBusy()) {
        yield* this.pause(12);
        if (!host.inSight(next.vehicle)) host.scrap(next.vehicle);
        this.tally.towed += 1;
        continue;
      }
      for (let t = 0; t < 60 && host.towBusy(); t += this.dt) yield;
      host.callTow();
      let again = 0;
      for (let t = 0; t < 110 && this.wrecks().length >= before; t += this.dt) {
        this.look = next.vehicle;
        // An officer may be hurt while they work.
        this.sendForHelp(false);
        // Hit on its way: another one sets off at once.
        again = host.towBusy() ? 0 : again + this.dt;
        if (again > 3) {
          host.callTow();
          again = 0;
        }
        yield;
      }
      if (this.wrecks().length >= before) {
        host.scrap(next.vehicle);
        host.dismissTow();
      }
      this.tally.towed += 1;
      // The load goes up onto the bed.
      for (let t = 0; t < 30 && (t < 7 || host.laneBusy()); t += this.dt) yield;
    }

    // Whoever was hurt meanwhile is not left lying there.
    for (let t = 0; t < 120 && this.casualties().length > 0; t += this.dt) {
      this.status = 'Socorrendo os feridos';
      this.sendForHelp(false);
      yield;
    }

    this.look = this.centre();
    this.status = 'Limpando a pista';
    this.phase = 'sweep';
    for (let t = 0; t < 30 && this.litter().length > 0; t += this.dt) yield;
    for (const piece of this.litter()) host.debris.remove(piece);

    // Not while the truck still stands in the closed lane.
    for (let t = 0; t < 40 && host.laneBusy(); t += this.dt) yield;
    this.status = 'Recolhendo os cones';
    this.phase = 'cones';
    for (let t = 0; t < 60 && this.cones.length > 0; t += this.dt) yield;
    for (const cone of this.cones) host.removeCone(cone);
    this.cones = [];
    host.openLane();
    this.closed = false;
    host.note('Central: pista liberada. Bom serviço.');

    this.status = 'Pista liberada';
    this.phase = 'leave';
    for (let t = 0; t < 25 && this.agents.length > 0; t += this.dt) yield;
    for (const agent of this.agents) host.dropWalker(agent.walker);
    this.agents = [];
    // Off one after the other, the first in line first.
    for (const post of [...this.posts].sort((a, b) => a.short - b.short)) {
      host.release(post.unit);
      this.posts.splice(this.posts.indexOf(post), 1);
      for (let t = 0; t < 2.5; t += this.dt) yield;
    }
    const { arrested, dead, towed } = this.tally;
    const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
    this.status = `Pista liberada · ${count(host.casualties.rescued, 'socorrido', 'socorridos')} · ${count(dead, 'morto', 'mortos')} · ${count(arrested, 'preso', 'presos')} · ${count(towed, 'carro guinchado', 'carros guinchados')}`;
    this.finished = true;
  }

  /** The ambulance for the living; once they are gone, the morgue's van for the dead, covered first. */
  private sendForHelp(trapped: boolean): void {
    const { host } = this;
    const here = this.casualties();
    const living = here.filter((victim) => victim.state !== 'dead');
    // The light ones are seen to by the officers, when there are any.
    if (living.some((victim) => !victim.called && (victim.serious || !this.agents.length))) return host.callAmbulance('living');
    const dead = here.filter((victim) => victim.state === 'dead');
    const ready = !living.length && !trapped && dead.length > 0 && !host.ambulanceBusy() && (!this.agents.length || dead.every((victim) => this.tarps.has(victim)));
    this.waited = ready ? this.waited + this.dt : 0;
    if (this.waited < 2) return;
    host.callAmbulance('dead');
    this.waited = 0;
  }

  private fixSite(): void {
    const { track, layout } = this.host;
    const at = this.first ?? this.centre();
    const place = track.locate(at.x, at.z, this.first?.trackIndex ?? -1);
    // In the median it belongs to the side it was racing on.
    const inMedian = Math.abs(place.lateral) < layout.median(place.index);
    const direction = inMedian ? (this.posts[0]?.unit.direction ?? 1) : place.lateral >= 0 ? 1 : -1;
    this.site = { index: place.index, direction, lateral: place.lateral };
  }

  private near(at: { x: number; z: number }): boolean {
    return distance(at, this.centre()) < REACH;
  }

  private wrecks(): Wreck[] {
    return this.host.wrecks().filter((wreck) => this.near(wreck.vehicle)).sort((a, b) => distance(a.vehicle, this.centre()) - distance(b.vehicle, this.centre()));
  }

  private casualties(): Victim[] {
    // Thrown out at full speed, they lie a good way on (one at 139 m was left on the road).
    return this.host.casualties.waiting().filter((victim) => !this.host.spared(victim) && distance(victim.figure.position, this.centre()) < REACH * 2);
  }

  /** Torn-off parts and the like, on the road or just off it; not the cones, not people. */
  private litter(): Piece[] {
    const { track, layout, debris } = this.host;
    return debris.pieces.filter((piece) => {
      if (piece.person || this.cones.includes(piece)) return false;
      const at = piece.mesh.position;
      if (distance(at, this.centre()) > 45) return false;
      const place = track.locate(at.x, at.z, this.site!.index);
      return Math.abs(place.lateral) < layout.edge(place.index, place.lateral) + 3;
    });
  }

  // --- each frame

  update(dt: number): void {
    if (!this.director) return;
    this.dt = dt;
    this.time += dt;
    // Whoever lies here stays for the ambulance: nobody gets up and walks off.
    for (const victim of this.casualties()) if (victim.state === 'down' && !victim.serious && !victim.recovered && !this.host.mayRise(victim)) victim.timer = Math.max(victim.timer, 5);
    if (this.site) {
      this.parking();
      this.getOut();
    }
    this.agents = this.agents.filter((agent) => !agent.walker.down);
    this.suspects = this.suspects.filter((one) => !one.walker.down);
    for (const agent of this.agents) {
      if (!agent.job || agent.on === 'idle') this.assign(agent);
      if (agent.job?.next().done) {
        agent.job = null;
        agent.on = null;
        agent.pose = null;
      }
    }
    // A cover goes with whoever is under it.
    for (const [victim, cover] of this.tarps) {
      if (victim.state !== 'gone') continue;
      cover.removeFromParent();
      this.tarps.delete(victim);
    }
    if (this.director.next().done) this.director = null;
    // A little short of it, to have the patrols in the picture too.
    const at = this.look ?? this.centre();
    const heading = this.site ? this.host.track.heading(this.site.index) + (this.site.direction < 0 ? Math.PI : 0) : 0;
    const to = this.site ? { x: at.x - Math.sin(heading) * 5, z: at.z - Math.cos(heading) * 5 } : at;
    const ease = 1 - Math.exp(-1.6 * dt);
    this.eye.x += (to.x - this.eye.x) * ease;
    this.eye.z += (to.z - this.eye.z) * ease;
  }

  /** After the walkers have moved: the arms of those at work. */
  pose(): void {
    for (const agent of this.agents) {
      if (!agent.pose || agent.walker.down) continue;
      const [, , gun, other] = agent.walker.figure.children;
      if (!gun || !other) continue;
      if (agent.pose === 'spray') {
        gun.rotation.set(-1.15, -0.3, 0);
        other.rotation.set(-1.15, 0.3, 0);
      } else gun.rotation.set(-2.2 + Math.sin(this.time * 5) * 0.55, 0, -0.25);
    }
  }

  /** Two officers out of each patrol once it has stopped: the driver and the partner. */
  private getOut(): void {
    for (const post of this.posts) {
      if (!post.parked || post.out || post.unit.vehicle.wrecked) continue;
      post.out = true;
      const v = post.unit.vehicle;
      for (const side of [1, -1]) {
        const out = (v.halfWidth + 0.7) * side;
        const walker = new Walker(v.x + Math.cos(v.heading) * out, v.z - Math.sin(v.heading) * out, v.heading, UNIFORM);
        walker.pace = 1.15;
        this.host.addWalker(walker);
        this.agents.push({ walker, unit: post.unit, job: null, on: null, pose: null });
      }
    }
  }

  /** The next thing to be done, for an officer with free hands. */
  private assign(agent: Agent): void {
    const on = (thing: unknown): number => this.agents.filter((other) => other.on === thing).length;
    const give = (thing: unknown, job: Script): void => {
      agent.on = thing;
      agent.job = job;
    };
    if (!this.site) return;
    if (this.phase === 'leave') return give('leave', this.board(agent));
    if (this.phase === 'cones') {
      const cone = this.cones.filter((one) => !on(one)).sort((a, b) => distance(a.mesh.position, agent.walker) - distance(b.mesh.position, agent.walker))[0];
      if (cone) give(cone, this.pickCone(agent, cone));
      return;
    }
    if (this.phase === 'sweep') {
      const piece = this.litter().filter((one) => !on(one)).sort((a, b) => distance(a.mesh.position, agent.walker) - distance(b.mesh.position, agent.walker))[0];
      if (piece) give(piece, this.pickUp(agent, piece));
      return;
    }
    const wrecks = this.wrecks();
    const fire = wrecks.find((wreck) => wreck.vehicle.burning && on(wreck.vehicle) < 2);
    if (fire) return give(fire.vehicle, this.douse(agent, fire.vehicle));
    const trapped = wrecks.find((wreck) => wreck.trapped && !wreck.vehicle.burning && !on(wreck.vehicle));
    if (trapped) return give(trapped.vehicle, this.pullOut(agent, trapped.vehicle));
    // Not beside a fire.
    const safe = (at: { x: number; z: number }): boolean => !wrecks.some((wreck) => wreck.vehicle.burning && distance(wreck.vehicle, at) < 4);
    const hurt = this.casualties().find((victim) => !on(victim) && safe(victim.figure.position) && (victim.state === 'down' || (victim.state === 'dead' && !this.tarps.has(victim))));
    if (hurt) return give(hurt, hurt.state === 'dead' ? this.cover(agent, hurt) : this.aid(agent, hurt));
    if (this.laid < this.spots.length && on('cones') < 2) return give('cones', this.layCones(agent));
    const suspect = this.suspects.find((one) => !on(one) && this.near(one.walker));
    if (suspect) return give(suspect, this.arrest(agent, suspect));
    if (this.closed && !on('flag')) return give('flag', this.flag(agent));
    // Nothing to do: off the road, out of the way of the ambulance and the truck.
    if (agent.on !== 'idle') give('idle', this.standBy(agent));
  }

  // --- the officers' jobs

  /** To a spot; gives up after `patience` seconds (something in the way). */
  private *walk(agent: Agent, to: () => { x: number; z: number }, within: number, run = true, patience = 14): Script {
    const { walker } = agent;
    walker.crouch = false;
    walker.hurry = run;
    for (let t = 0; t < patience; t += this.dt) {
      const at = to();
      if (distance(walker, at) < within) break;
      walker.target = { x: at.x, z: at.z };
      yield;
    }
    walker.target = null;
  }

  private *pause(seconds: number): Script {
    for (let t = 0; t < seconds; t += this.dt) yield;
  }

  private face(walker: Walker, at: { x: number; z: number }): void {
    walker.heading = Math.atan2(at.x - walker.x, at.z - walker.z);
  }

  /** A spot `out` metres from the vehicle's middle, on the side the officer comes from. */
  private beside(walker: Walker, at: { x: number; z: number }, out: number, turn = 0): { x: number; z: number } {
    const angle = Math.atan2(walker.x - at.x, walker.z - at.z) + turn;
    return { x: at.x + Math.sin(angle) * out, z: at.z + Math.cos(angle) * out };
  }

  private *douse(agent: Agent, v: Vehicle): Script {
    const { walker } = agent;
    const bottle = extinguisher();
    const second = this.agents.some((other) => other !== agent && other.on === v);
    const spot = this.beside(walker, v, v.halfLength + 2.6, second ? 0.7 : -0.35);
    try {
      walker.figure.add(bottle);
      yield* this.walk(agent, () => spot, 0.7);
      agent.pose = 'spray';
      while (v.burning) {
        this.face(walker, v);
        const [sin, cos] = [Math.sin(walker.heading), Math.cos(walker.heading)];
        const reach = distance(walker, v);
        for (let n = 0; n < 2; n += 1) {
          const along = 0.8 + Math.random() * Math.max(0.5, reach - 1);
          this.host.effects.puff('smoke', walker.x + sin * along, 1 + Math.random() * 0.3, walker.z + cos * along, sin * 14, cos * 14, 0.7);
        }
        v.dousing += this.dt;
        if (v.dousing > DOUSE) v.putOut();
        yield;
      }
      yield* this.pause(0.8);
    } finally {
      bottle.removeFromParent();
    }
  }

  private *pullOut(agent: Agent, v: Vehicle): Script {
    const { walker } = agent;
    const spot = this.beside(walker, v, v.halfWidth + 1.1);
    yield* this.walk(agent, () => spot, 1);
    this.face(walker, v);
    walker.crouch = true;
    yield* this.pause(4);
    walker.crouch = false;
    this.host.extract(v);
  }

  private *aid(agent: Agent, victim: Victim): Script {
    const { walker } = agent;
    const at = victim.figure.position;
    yield* this.walk(agent, () => this.beside(walker, at, 0.8), 0.6);
    walker.crouch = true;
    while (victim.state === 'down') {
      this.face(walker, at);
      this.host.casualties.giveAid(victim, this.dt);
      yield;
    }
    // A light one needs no hospital.
    if (victim.state === 'stable' && !victim.serious && this.host.canRecover(victim)) {
      yield* this.pause(1.5);
      if (victim.state === 'stable' && this.host.canRecover(victim)) this.host.casualties.recover(victim);
    }
    // Stays by them until the medics take over.
    for (let t = 0; t < 40 && victim.state === 'stable' && !this.host.loading(victim); t += this.dt) yield;
    walker.crouch = false;
  }

  private *cover(agent: Agent, victim: Victim): Script {
    const { walker } = agent;
    const at = victim.figure.position;
    yield* this.walk(agent, () => this.beside(walker, at, 0.9), 0.6, false);
    this.face(walker, at);
    walker.crouch = true;
    yield* this.pause(2);
    if (victim.state === 'dead') {
      this.host.casualties.takeOut(victim);
      const cover = bodyCover();
      cover.position.set(at.x, 0, at.z);
      cover.rotation.y = victim.figure.rotation.y;
      this.host.scene.add(cover);
      victim.figure.visible = false;
      this.tarps.set(victim, cover);
      this.tally.dead += 1;
    }
    yield* this.pause(0.8);
    walker.crouch = false;
  }

  private *layCones(agent: Agent): Script {
    while (this.laid < this.spots.length) {
      const spot = this.spots[this.laid]!;
      this.laid += 1;
      yield* this.walk(agent, () => spot, 0.6);
      agent.walker.crouch = true;
      yield* this.pause(0.35);
      agent.walker.crouch = false;
      this.cones.push(this.host.placeCone(spot.x, spot.z));
      yield* this.pause(0.15);
    }
  }

  private *pickCone(agent: Agent, cone: Piece): Script {
    yield* this.walk(agent, () => cone.mesh.position, 0.8);
    yield* this.pause(0.3);
    this.host.removeCone(cone);
    this.cones = this.cones.filter((one) => one !== cone);
  }

  private *pickUp(agent: Agent, piece: Piece): Script {
    yield* this.walk(agent, () => piece.mesh.position, 0.9, true, 8);
    agent.walker.crouch = true;
    yield* this.pause(0.4);
    agent.walker.crouch = false;
    this.host.debris.remove(piece);
  }

  private *arrest(agent: Agent, suspect: { walker: Walker; held: boolean }): Script {
    const { walker } = agent;
    const caught = suspect.walker;
    yield* this.walk(agent, () => this.beside(walker, caught, 1), 1.3, true, 20);
    this.face(walker, caught);
    caught.target = null;
    this.face(caught, walker);
    suspect.held = true;
    yield* this.pause(1.6);
    // To the back seat of the patrol, the officer a step behind.
    const v = agent.unit.vehicle;
    const door = (): { x: number; z: number } => {
      const out = v.halfWidth + 0.8;
      const back = -0.9;
      return { x: v.x + Math.sin(v.heading) * back - Math.cos(v.heading) * out, z: v.z + Math.cos(v.heading) * back + Math.sin(v.heading) * out };
    };
    for (let t = 0; t < 40 && distance(caught, door()) > 1.4 && !caught.down; t += this.dt) {
      caught.target = door();
      walker.hurry = false;
      const follow = this.beside(walker, caught, 1);
      walker.target = distance(walker, caught) > 1.3 ? follow : null;
      yield;
    }
    walker.target = null;
    if (caught.down) return;
    this.host.dropWalker(caught);
    this.suspects = this.suspects.filter((one) => one !== suspect);
    this.tally.arrested += 1;
    this.host.note('Viatura: elemento detido, vai responder pelo racha.');
  }

  private *standBy(agent: Agent): Script {
    const { track, layout } = this.host;
    const site = this.site!;
    const at = track.locate(agent.walker.x, agent.walker.z, site.index).index;
    const spot = track.offset(at, site.direction * (layout.edge(at, site.direction) + 3.8 + Math.random()));
    yield* this.walk(agent, () => spot, 0.8, false, 20);
    this.face(agent.walker, this.centre());
    for (;;) yield;
  }

  /** At the head of the cones, on the shoulder, waving the traffic across. */
  private *flag(agent: Agent): Script {
    const { track, layout } = this.host;
    const site = this.site!;
    const from = site.index - site.direction * 46;
    const spot = track.offset(from, site.direction * (layout.edge(from, site.direction) + 3.8));
    yield* this.walk(agent, () => spot, 0.8, true, 25);
    agent.pose = 'flag';
    // Alone, the officer has the rest to see to first.
    const alone = (): boolean => this.agents.length === 1 && this.phase === 'work' && (this.laid < this.spots.length || this.casualties().some((victim) => victim.state === 'down' || (victim.state === 'dead' && !this.tarps.has(victim))));
    while (this.closed && this.phase !== 'cones' && !alone()) {
      agent.walker.heading = track.heading(from) + (site.direction > 0 ? Math.PI : 0);
      yield;
    }
  }

  private *board(agent: Agent): Script {
    const { walker, unit } = agent;
    const v = unit.vehicle;
    const side = Math.sign((walker.x - v.x) * Math.cos(v.heading) - (walker.z - v.z) * Math.sin(v.heading)) || 1;
    const out = (v.halfWidth + 0.7) * side;
    const door = { x: v.x + Math.cos(v.heading) * out, z: v.z - Math.sin(v.heading) * out };
    yield* this.walk(agent, () => door, 1, true, 20);
    this.host.dropWalker(walker);
    this.agents = this.agents.filter((other) => other !== agent);
  }
}
