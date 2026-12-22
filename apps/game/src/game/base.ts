import * as THREE from 'three';
import { flatMaterial, onLand, ps1Material } from '../render/ps1';
import { Door } from '../world/door';
import type { Track } from '../world/track';

/**
 * The post's own ground, behind its building: a grid of 2 m squares where the player builds
 * (GDD, "A base: posto rodoviário"; owner, 21/12: as in Evil Genius). A room is drawn by
 * dragging a rectangle of the kind chosen; corridors join them; doors are cut into walls; and
 * each room only works with the equipment bought for it (bunks to sleep, a stove to eat, a gun
 * rack for each long gun...). Walls stop the officer on foot. Nothing is kept between games yet.
 */
export type RoomKind = 'alojamento' | 'refeitorio' | 'armas' | 'tiro' | 'patio' | 'garagem' | 'oficina' | 'bomba';
/** `sede`: the headquarters in front of the lot, which the masons raise too in the second act (game/works.ts). */
export type Zone = RoomKind | 'corredor' | 'sede';

interface ZoneSpec {
  name: string;
  /** The smallest rectangle, in squares along the road and away from it (either way round). */
  min: [number, number];
  /** Thousands of cruzeiros per 2 m square. */
  perCell: number;
  floor: string;
  what: string;
  /** 'a' for a feminine name: "construída". */
  ending: 'o' | 'a';
  /** Walls all round, walls with an open front for cars, a fence, or nothing. */
  shell: 'room' | 'open' | 'fence' | 'none';
}

export const ZONES: Record<Zone, ZoneSpec> = {
  alojamento: { name: 'Alojamento', min: [2, 3], perCell: 12, floor: '#8a8478', what: 'a equipe dorme no posto', ending: 'o', shell: 'room' },
  refeitorio: { name: 'Refeitório', min: [3, 3], perCell: 10, floor: '#9a9080', what: 'refeições: moral da equipe', ending: 'o', shell: 'room' },
  armas: { name: 'Sala de armas', min: [2, 2], perCell: 14, floor: '#6e6a62', what: 'armeiro e armas longas', ending: 'a', shell: 'room' },
  tiro: { name: 'Galeria de tiro', min: [2, 6], perCell: 8, floor: '#5a5650', what: 'raias com alvo, para treinar', ending: 'a', shell: 'room' },
  patio: { name: 'Pátio de apreensão', min: [3, 4], perCell: 4, floor: '#8f8a80', what: 'o guincho deixa aqui o que recolhe', ending: 'o', shell: 'fence' },
  garagem: { name: 'Garagem', min: [3, 4], perCell: 8, floor: '#8a8a86', what: 'viaturas reserva', ending: 'a', shell: 'open' },
  oficina: { name: 'Oficina', min: [3, 4], perCell: 10, floor: '#6e6a62', what: 'o mecânico conserta a viatura', ending: 'a', shell: 'open' },
  bomba: { name: 'Bomba de combustível', min: [2, 2], perCell: 25, floor: '#7a7a76', what: 'abastece a viatura no posto', ending: 'a', shell: 'none' },
  corredor: { name: 'Corredor', min: [1, 1], perCell: 3, floor: '#b4ad9c', what: 'liga os cômodos; porta em cada parede', ending: 'o', shell: 'room' },
  sede: { name: 'Sede do posto', min: [9, 4], perCell: 10, floor: '#a8a396', what: 'plantão, rádio, arquivo, copa e a sala do sargento', ending: 'a', shell: 'room' },
};
/** Kept for the post panel: the rooms, in the order the catalogue lists them. */
export const ROOMS = ZONES;
export const ORDER: RoomKind[] = ['alojamento', 'refeitorio', 'armas', 'tiro', 'patio', 'garagem', 'oficina', 'bomba'];
export const ZONE_ORDER: Zone[] = ['corredor', ...ORDER];

export type ItemKind =
  | 'beliche'
  | 'armario'
  | 'mesa'
  | 'fogao'
  | 'geladeira'
  | 'balcao'
  | 'rackEscopeta'
  | 'rackSubmetralhadora'
  | 'rackFuzil'
  | 'raia'
  | 'vagaReserva'
  | 'elevador'
  | 'bancada';

interface ItemSpec {
  name: string;
  room: RoomKind;
  /** Squares along and out, before turning. */
  w: number;
  d: number;
  cost: number;
  what: string;
}

export const ITEMS: Record<ItemKind, ItemSpec> = {
  beliche: { name: 'Beliche', room: 'alojamento', w: 1, d: 1, cost: 20, what: 'duas camas; sem cama ninguém dorme' },
  armario: { name: 'Armário pessoal', room: 'alojamento', w: 1, d: 1, cost: 10, what: 'a equipe guarda as coisas: +moral' },
  mesa: { name: 'Mesa com bancos', room: 'refeitorio', w: 2, d: 2, cost: 20, what: 'quatro lugares; sem mesa o moral cai' },
  fogao: { name: 'Fogão e balcão', room: 'refeitorio', w: 1, d: 1, cost: 35, what: 'sem fogão não sai refeição' },
  geladeira: { name: 'Geladeira', room: 'refeitorio', w: 1, d: 1, cost: 25, what: 'refeição melhor: +moral' },
  balcao: { name: 'Balcão do armeiro', room: 'armas', w: 2, d: 1, cost: 20, what: 'sem armeiro ninguém assina arma' },
  rackEscopeta: { name: 'Armário de escopetas', room: 'armas', w: 1, d: 1, cost: 40, what: 'libera a escopeta (2)' },
  rackSubmetralhadora: { name: 'Armário de submetralhadoras', room: 'armas', w: 1, d: 1, cost: 60, what: 'libera a submetralhadora (3)' },
  rackFuzil: { name: 'Armário de fuzis FAL', room: 'armas', w: 1, d: 1, cost: 90, what: 'libera o FAL (4)' },
  raia: { name: 'Raia com alvo', room: 'tiro', w: 1, d: 6, cost: 25, what: 'uma raia de tiro, alvo no fundo' },
  vagaReserva: { name: 'Viatura reserva', room: 'garagem', w: 2, d: 3, cost: 120, what: 'uma viatura para quem bater a sua' },
  elevador: { name: 'Elevador', room: 'oficina', w: 2, d: 3, cost: 80, what: 'pare a viatura em cima: o mecânico conserta' },
  bancada: { name: 'Bancada de ferramentas', room: 'oficina', w: 2, d: 1, cost: 25, what: 'conserto na metade do tempo' },
};
export const ITEM_ORDER: ItemKind[] = ['beliche', 'armario', 'mesa', 'fogao', 'geladeira', 'balcao', 'rackEscopeta', 'rackSubmetralhadora', 'rackFuzil', 'raia', 'vagaReserva', 'elevador', 'bancada'];
export const DOOR_COST = 8;
/** A door's opening in its 2 m of wall, m. */
export const DOOR_WIDTH = 1.2;
export const DOOR_HEIGHT = 2.15;
/** How far off the middle of an open door someone still gets through, m. */
const THROUGH = 0.36;

export const CELL = 2;
export const COLUMNS = 24;
export const ROWS = 12;
/** The grid starts this far out from the road's edge (the building ends at 28.5). */
export const FROM_EDGE = 31;
export const WALL = 2.8;
/** A window's sill and head, and its width, in its 2 m of wall, m. */
export const WINDOW = { sill: 1.05, head: 2.05, width: 1.2 };
/** The rooms with windows to the outside. */
const WINDOWED: readonly Zone[] = ['alojamento', 'refeitorio', 'armas'];
/** Half the lot along the road, m. */
const HALF = (COLUMNS * CELL) / 2;

interface Item {
  kind: ItemKind;
  i: number;
  j: number;
  w: number;
  d: number;
  /** The reserve car standing on its bay, until a patrol takes it. */
  car: THREE.Object3D | null;
  /** The range lane's target. */
  target: { x: number; z: number } | null;
}

interface Room {
  kind: Zone;
  /** First square along and out, and the squares it takes each way. */
  i: number;
  j: number;
  along: number;
  out: number;
  items: Item[];
  /** The pound's bays, filled in order, and what stands in them. */
  bays: { x: number; z: number }[];
  parked: THREE.Object3D[];
  roof: THREE.Mesh | null;
}

export type Tool = 'room' | 'door' | 'item';

/**
 * Who carries out what is ordered (game/works.ts; owner, 21/12: masons raise the rooms and lorries
 * bring the things). Without one, the builder's tools build on the spot, as they first did.
 */
export interface Foreman {
  room(kind: Zone, i: number, j: number, along: number, out: number): string;
  door(key: string): string;
  item(kind: ItemKind, i: number, j: number, turned: boolean): string;
  /** Right click: the works on this square called off, or null if there are none. */
  cancel(i: number, j: number): string | null;
  /** Works already marked out on any of these squares. */
  taken(i: number, j: number, along: number, out: number): boolean;
  /** Something already ordered for these squares of a room. */
  awaited(i: number, j: number, w: number, d: number): boolean;
  /** A wall going up on this edge: nothing yet, a wall, or the gap left for a door. */
  wall(key: string): 'none' | 'wall' | 'gap';
  /** This edge is a wall in the works' plan, so a door may be put in it. */
  planned(key: string): boolean;
}

/** The free-play post's plan: a save with an older one is laid out again. */
export const POST_LAYOUT = 2;

export interface PostSave {
  budget: number;
  layout?: number;
  rooms: { kind: Zone; i: number; j: number; along: number; out: number; impounded: number; items: { kind: ItemKind; i: number; j: number; turned: boolean; car: boolean }[] }[];
  doors: string[];
}

export class Base {
  rooms: Room[] = [];
  /** Wall edges opened as doors: "a<i>,<j>" between (i-1, j) and (i, j); "o<i>,<j>" between (i, j-1) and (i, j). */
  doors = new Set<string>();
  /** The doors as they stand in the walls, by edge; all shut when the game starts. */
  private readonly hung = new Map<string, Door>();
  /** Thousands of cruzeiros. */
  budget = 600;
  building = false;
  tool: Tool = 'room';
  choice: Zone = 'alojamento';
  item: ItemKind = 'beliche';
  turned = false;
  private readonly origin: { x: number; z: number };
  private readonly along: { x: number; z: number };
  private readonly out: { x: number; z: number };
  readonly heading: number;
  private readonly grid: THREE.LineSegments;
  private readonly ghost: THREE.Mesh;
  private readonly ghostMaterial = onLand(new THREE.MeshBasicMaterial({ color: '#4ad66d', transparent: true, opacity: 0.35, depthWrite: false }));
  private readonly root = new THREE.Group();
  /** Where a drag started, in squares. */
  private start: { i: number; j: number } | null = null;
  private hover: { i: number; j: number } | null = null;
  private edge: string | null = null;

  /** The post's own pumps, as the refuelling asks for them. */
  readonly pumpSpots: { x: number; z: number; alive?: boolean }[] = [];
  foreman: Foreman | null = null;
  /** Builds a patrol car for the garage. */
  patrol: (() => THREE.Object3D) | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    track: Track,
    metre: number,
    side: 1 | -1,
  ) {
    const edge = track.layout.edge(metre, side);
    const o = track.offset(metre, side * edge);
    const n = track.offset(metre, side * (edge + 1));
    this.origin = { x: o.x, z: o.z };
    this.out = { x: n.x - o.x, z: n.z - o.z };
    this.along = { x: track.tx(metre), z: track.tz(metre) };
    this.heading = track.heading(metre);
    // The grid, shown while building.
    const lines: number[] = [];
    for (let i = 0; i <= COLUMNS; i += 1) lines.push(...this.point(i * CELL - HALF, FROM_EDGE, 0.05), ...this.point(i * CELL - HALF, FROM_EDGE + ROWS * CELL, 0.05));
    for (let j = 0; j <= ROWS; j += 1) lines.push(...this.point(-HALF, FROM_EDGE + j * CELL, 0.05), ...this.point(HALF, FROM_EDGE + j * CELL, 0.05));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    this.grid = new THREE.LineSegments(geometry, onLand(new THREE.LineBasicMaterial({ color: '#f2efe6', transparent: true, opacity: 0.45 })));
    this.grid.visible = false;
    scene.add(this.grid);
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.ghostMaterial);
    this.ghost.visible = false;
    scene.add(this.ghost);
    scene.add(this.root);
    // The bare lot: packed earth.
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(ROWS * CELL + 2, COLUMNS * CELL + 2).rotateX(-Math.PI / 2), flatMaterial('#8d7d5e'));
    const middle = this.point(0, FROM_EDGE + (ROWS * CELL) / 2, 0.012);
    lot.position.set(middle[0]!, middle[1]!, middle[2]!);
    lot.rotation.y = this.heading;
    lot.renderOrder = -10 + 1.2;
    scene.add(lot);
    track.clearings.push({ x: middle[0]!, z: middle[2]!, heading: this.heading, halfWidth: ROWS * CELL / 2 + 1, halfLength: HALF + 1 });
  }

  /** A spot `along` metres down the road and `out` metres from its edge, as [x, y, z]. */
  private point(along: number, out: number, y: number): number[] {
    return [this.origin.x + this.along.x * along + this.out.x * out, y, this.origin.z + this.along.z * along + this.out.z * out];
  }

  /** The middle of square (i, j), or of a span of them. */
  private cellPoint(i: number, j: number): { x: number; z: number } {
    const [x, , z] = this.point(i * CELL - HALF, FROM_EDGE + j * CELL, 0);
    return { x: x!, z: z! };
  }

  /** A point on the lot in squares (fractions allowed), for parking and people. */
  spot(i: number, j: number): { x: number; z: number } {
    return this.cellPoint(i, j);
  }

  /** The heading of something on the lot that faces the road (nose out of a bay). */
  get facingRoad(): number {
    return Math.atan2(-this.out.x, -this.out.z);
  }

  /** Where the camera looks while building: the middle of the lot. */
  get centre(): THREE.Vector3 {
    const [x, , z] = this.point(0, FROM_EDGE + (ROWS * CELL) / 2, 0);
    return new THREE.Vector3(x, 0, z);
  }

  /** Close enough to the post to build there. */
  near(x: number, z: number): boolean {
    const c = this.centre;
    return Math.hypot(c.x - x, c.z - z) < 70;
  }

  private local(x: number, z: number): { along: number; out: number } {
    const dx = x - this.origin.x;
    const dz = z - this.origin.z;
    return { along: dx * this.along.x + dz * this.along.z, out: dx * this.out.x + dz * this.out.z };
  }

  /** The square a spot is on (may be off the grid). */
  private cellOf(x: number, z: number): { i: number; j: number } {
    const { along, out } = this.local(x, z);
    return { i: Math.floor((along + HALF) / CELL), j: Math.floor((out - FROM_EDGE) / CELL) };
  }

  private roomOn(i: number, j: number): Room | null {
    return this.rooms.find((room) => i >= room.i && i < room.i + room.along && j >= room.j && j < room.j + room.out) ?? null;
  }

  private roomAt(x: number, z: number): Room | null {
    const { i, j } = this.cellOf(x, z);
    return this.roomOn(i, j);
  }

  // --- what the game asks of the post

  /** A room of this kind that works: walled rooms need a door. */
  private works(room: Room): boolean {
    return ZONES[room.kind].shell !== 'room' || room.kind === 'corredor' || this.doorsOf(room) > 0;
  }

  private doorsOf(room: Room): number {
    let count = 0;
    for (const key of this.doors) {
      const [a, b] = this.sides(key);
      if (a === room || b === room) count += 1;
    }
    return count;
  }

  /** How many of an item stand in rooms that work. */
  items(kind: ItemKind): number {
    return this.rooms.filter((room) => this.works(room)).reduce((sum, room) => sum + room.items.filter((item) => item.kind === kind).length, 0);
  }

  /** The rooms built, by kind. */
  count(kind: Zone): number {
    return this.rooms.filter((room) => room.kind === kind).length;
  }

  has(kind: Zone): boolean {
    return this.count(kind) > 0;
  }

  /** Is someone inside a room of this kind? */
  inside(kind: Zone, x: number, z: number): boolean {
    return this.roomAt(x, z)?.kind === kind;
  }

  /** Inside a working room of this kind with at least one of these items in it. */
  insideWith(kind: RoomKind, item: ItemKind, x: number, z: number): 'ok' | 'none' | 'door' | 'item' {
    const room = this.roomAt(x, z);
    if (room?.kind !== kind) return 'none';
    if (!this.works(room)) return 'door';
    return room.items.some((one) => one.kind === item) ? 'ok' : 'item';
  }

  /** Is this spot inside a room of this kind? (The repair shop asks.) */
  within(kind: RoomKind, x: number, z: number): boolean {
    return this.inside(kind, x, z);
  }

  /** Standing on a lift in a workshop. */
  onLift(x: number, z: number): boolean {
    const room = this.roomAt(x, z);
    if (room?.kind !== 'oficina') return false;
    const { i, j } = this.cellOf(x, z);
    return room.items.some((item) => item.kind === 'elevador' && i >= item.i && i < item.i + item.w && j >= item.j && j < item.j + item.d);
  }

  /** Every target of every range lane. */
  get targets(): { x: number; z: number }[] {
    return this.rooms.flatMap((room) => room.items.flatMap((item) => (item.target ? [item.target] : [])));
  }

  /** A towed vehicle left at the pound: false if there is none or it is full. */
  impound(model: THREE.Object3D): boolean {
    for (const room of this.rooms) {
      if (room.kind !== 'patio' || room.parked.length >= room.bays.length) continue;
      const bay = room.bays[room.parked.length]!;
      this.scene.attach(model);
      model.position.set(bay.x, 0, bay.z);
      model.rotation.set(0, this.heading, 0);
      room.parked.push(model);
      return true;
    }
    return false;
  }

  /** Spare patrol cars standing in the garages. */
  get spares(): number {
    return this.rooms.filter((room) => room.kind === 'garagem').reduce((sum, room) => sum + room.items.filter((item) => item.car).length, 0);
  }

  /** A spare leaves the garage (a patrol whose car was wrecked takes it): false if none. */
  takeSpare(): boolean {
    for (const room of this.rooms) {
      if (room.kind !== 'garagem') continue;
      const item = room.items.find((one) => one.car);
      if (!item?.car) continue;
      item.car.removeFromParent();
      item.car = null;
      return true;
    }
    return false;
  }

  /** Cars standing in the impound lot. */
  get impounded(): number {
    return this.rooms.filter((room) => room.kind === 'patio').reduce((sum, room) => sum + room.parked.length, 0);
  }

  /** What is missing for each room to work, for the catalogue. */
  needs(): string[] {
    const out: string[] = [];
    const want: Partial<Record<RoomKind, ItemKind[]>> = { alojamento: ['beliche'], refeitorio: ['fogao', 'mesa'], armas: ['balcao'], tiro: ['raia'], garagem: ['vagaReserva'], oficina: ['elevador'] };
    for (const room of this.rooms) {
      if (room.kind === 'corredor') continue;
      const name = ZONES[room.kind].name;
      if (!this.works(room)) out.push(`${name}: sem porta`);
      for (const kind of want[room.kind as RoomKind] ?? []) if (!room.items.some((item) => item.kind === kind)) out.push(`${name}: falta ${ITEMS[kind].name.toLowerCase()}`);
    }
    return [...new Set(out)];
  }

  // --- walls

  /** The rooms on either side of an edge. */
  private sides(key: string): [Room | null, Room | null] {
    const [i, j] = key.slice(1).split(',').map(Number) as [number, number];
    return key[0] === 'a' ? [this.roomOn(i - 1, j), this.roomOn(i, j)] : [this.roomOn(i, j - 1), this.roomOn(i, j)];
  }

  /** What stands on an edge: nothing, a wall, a door or a fence. */
  private edgeKind(key: string): 'none' | 'wall' | 'door' | 'fence' {
    const [a, b] = this.sides(key);
    if (a === b) return 'none';
    if (a?.kind === 'corredor' && b?.kind === 'corredor') return 'none';
    const wants = (room: Room | null, front: boolean): 'none' | 'wall' | 'fence' => {
      if (!room) return 'none';
      const shell = ZONES[room.kind].shell;
      if (shell === 'room') return 'wall';
      // Cars go in through the side towards the road.
      if (shell === 'open') return front ? 'none' : 'wall';
      if (shell === 'fence') return front ? 'none' : 'fence';
      return 'none';
    };
    const [i, j] = key.slice(1).split(',').map(Number) as [number, number];
    const frontOf = (room: Room | null): boolean => key[0] === 'o' && !!room && j === room.j;
    const one = wants(a, false);
    const two = wants(b, frontOf(b));
    const kind = one === 'wall' || two === 'wall' ? 'wall' : one === 'fence' || two === 'fence' ? 'fence' : 'none';
    if (kind === 'wall' && this.doors.has(key)) return 'door';
    void i;
    return kind;
  }

  /** What stops someone at an edge: the rooms' walls, or one still going up ('gap': a doorway with no door yet). */
  private barrier(key: string): 'none' | 'wall' | 'door' | 'fence' | 'gap' {
    const kind = this.edgeKind(key);
    return kind === 'none' ? (this.foreman?.wall(key) ?? 'none') : kind;
  }

  /** Something of the rooms already stands on this edge. */
  stands(key: string): boolean {
    return this.edgeKind(key) !== 'none';
  }

  /** This item is in, at this place. */
  holds(kind: ItemKind, i: number, j: number): boolean {
    return !!this.roomOn(i, j)?.items.some((item) => item.kind === kind && item.i === i && item.j === j);
  }

  /** Is there a room on this square? */
  taken(i: number, j: number): boolean {
    return !!this.roomOn(i, j);
  }

  /** The room on a square, by kind and where it starts. */
  roomFrom(i: number, j: number): { kind: Zone; i: number; j: number; along: number; out: number } | null {
    return this.roomOn(i, j);
  }

  /** The edges round a rectangle of squares, in order round it from its first corner. */
  static ring(i: number, j: number, along: number, out: number): string[] {
    const keys: string[] = [];
    for (let n = 0; n < along; n += 1) keys.push(`o${i + n},${j}`);
    for (let n = 0; n < out; n += 1) keys.push(`a${i + along},${j + n}`);
    for (let n = along - 1; n >= 0; n -= 1) keys.push(`o${i + n},${j + out}`);
    for (let n = out - 1; n >= 0; n -= 1) keys.push(`a${i},${j + n}`);
    return keys;
  }

  /**
   * Whether a room of this kind has a window on an edge: every other piece of the walls that face
   * outside, but not the back one, where the furniture stands.
   */
  windowed(kind: Zone, j: number, out: number, key: string): boolean {
    // The headquarters' front, as it looks once finished: two windows each side of the door.
    if (kind === 'sede') return ['o8.5', 'o9.5', 'o13.5', 'o14.5'].some((front) => key === `${front},${j}`);
    if (!WINDOWED.includes(kind) || this.doors.has(key)) return false;
    const [ei, ej] = key.slice(1).split(',').map(Number) as [number, number];
    if ((ei + ej) % 2 !== 0 || (key[0] === 'o' && ej === j + out)) return false;
    const [a, b] = this.sides(key);
    return !a || !b;
  }

  /**
   * A way on foot from one spot of the post to another, in the lot's squares, round the walls and
   * through the doors; `shut` says which squares outside the lot nobody crosses (the headquarters).
   */
  path(from: [number, number], to: [number, number], shut: (i: number, j: number) => boolean): [number, number][] {
    const [i0, i1, j0, j1] = [-10, COLUMNS + 2, -16, ROWS + 1];
    const wide = i1 - i0 + 1;
    const id = (i: number, j: number): number => (j - j0) * wide + (i - i0);
    const hold = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, Math.floor(value)));
    const [si, sj, ti, tj] = [hold(from[0], i0, i1), hold(from[1], j0, j1), hold(to[0], i0, i1), hold(to[1], j0, j1)];
    const came = new Map<number, [number, number] | null>([[id(si, sj), null]]);
    const queue: [number, number][] = [[si, sj]];
    while (queue.length && !came.has(id(ti, tj))) {
      const [i, j] = queue.shift()!;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const [ni, nj] = [i + di, j + dj];
        if (ni < i0 || ni > i1 || nj < j0 || nj > j1 || came.has(id(ni, nj)) || shut(ni, nj)) continue;
        const kind = this.barrier(di ? `a${Math.max(i, ni)},${j}` : `o${i},${Math.max(j, nj)}`);
        if (kind === 'wall' || kind === 'fence') continue;
        came.set(id(ni, nj), [i, j]);
        queue.push([ni, nj]);
      }
    }
    if (!came.has(id(ti, tj))) return [from, to];
    const cells: [number, number][] = [];
    for (let at: [number, number] | null = [ti, tj]; at; at = came.get(id(at[0], at[1])) ?? null) cells.unshift([at[0] + 0.5, at[1] + 0.5]);
    const points: [number, number][] = [from, ...cells.slice(1, -1), to];
    // Straight on past every corner that nothing hides, with room for the shoulders.
    const clear = (a: [number, number], b: [number, number]): boolean => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.01) return true;
      const [nx, ny] = [(-(b[1] - a[1]) / length) * 0.17, ((b[0] - a[0]) / length) * 0.17];
      for (const side of [-1, 0, 1]) {
        let [li, lj] = [Math.floor(a[0] + nx * side), Math.floor(a[1] + ny * side)];
        const steps = Math.ceil(length / 0.1);
        for (let n = 0; n <= steps; n += 1) {
          const x = a[0] + ((b[0] - a[0]) * n) / steps + nx * side;
          const y = a[1] + ((b[1] - a[1]) * n) / steps + ny * side;
          const [ci, cj] = [Math.floor(x), Math.floor(y)];
          if (ci !== li) {
            const kind = this.barrier(`a${Math.max(ci, li)},${lj}`);
            if (kind === 'wall' || kind === 'fence' || (kind !== 'none' && Math.abs(y - lj - 0.5) > 0.27)) return false;
          }
          if (cj !== lj) {
            const kind = this.barrier(`o${ci},${Math.max(cj, lj)}`);
            if (kind === 'wall' || kind === 'fence' || (kind !== 'none' && Math.abs(x - ci - 0.5) > 0.27)) return false;
          }
          if ((ci !== li || cj !== lj) && shut(ci, cj)) return false;
          [li, lj] = [ci, cj];
        }
      }
      return true;
    };
    const way: [number, number][] = [points[0]!];
    for (let n = 0; n < points.length - 1; ) {
      let next = n + 1;
      for (let far = points.length - 1; far > next; far -= 1) if (clear(points[n]!, points[far]!)) next = far;
      way.push(points[next]!);
      n = next;
    }
    return way;
  }

  /** Every edge round every room. */
  private edges(): string[] {
    const keys = new Set<string>();
    for (const room of this.rooms) {
      for (let i = room.i; i < room.i + room.along; i += 1) {
        keys.add(`o${i},${room.j}`);
        keys.add(`o${i},${room.j + room.out}`);
      }
      for (let j = room.j; j < room.j + room.out; j += 1) {
        keys.add(`a${room.i},${j}`);
        keys.add(`a${room.i + room.along},${j}`);
      }
    }
    return [...keys];
  }

  /**
   * Keeps someone on foot from walking through a wall or a fence: `from` where they were,
   * `to` where they would be. Returns where they may be.
   */
  confine(from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number } {
    if (!this.rooms.length && !this.foreman) return to;
    const a = this.local(from.x, from.z);
    const b = this.local(to.x, to.z);
    const r = 0.3;
    const crossing = (u0: number, u1: number, base: number): number | null => {
      // The grid line crossed going from u0 to u1, padded by the body's half width.
      const g0 = Math.floor((u0 - base + (u1 > u0 ? r : -r)) / CELL);
      const g1 = Math.floor((u1 - base + (u1 > u0 ? r : -r)) / CELL);
      if (g0 === g1) return null;
      return u1 > u0 ? g1 : g0;
    };
    let along = b.along;
    let out = b.out;
    const line = crossing(a.along, b.along, -HALF);
    if (line !== null) {
      const j = Math.floor((a.out - FROM_EDGE) / CELL);
      const kind = this.barrier(`a${line},${j}`);
      if (kind === 'wall' || kind === 'fence') along = a.along;
      else if (kind === 'door' || kind === 'gap') {
        // Shut it stops him; open, only the opening lets him by, and he slides along the jamb to it.
        const off = b.out - (FROM_EDGE + (j + 0.5) * CELL);
        if (kind === 'door' && !this.passable(`a${line},${j}`)) along = a.along;
        else if (Math.abs(off) > THROUGH) [along, out] = [a.along, b.out - Math.sign(off) * 0.04];
      }
    }
    const row = crossing(a.out, b.out, FROM_EDGE);
    if (row !== null) {
      const i = Math.floor((along + HALF) / CELL);
      const kind = this.barrier(`o${i},${row}`);
      if (kind === 'wall' || kind === 'fence') out = a.out;
      else if (kind === 'door' || kind === 'gap') {
        const off = along - ((i + 0.5) * CELL - HALF);
        if (kind === 'door' && !this.passable(`o${i},${row}`)) out = a.out;
        else if (Math.abs(off) > THROUGH) [out, along] = [a.out, along - Math.sign(off) * 0.04];
      }
    }
    if (along === b.along && out === b.out) return to;
    const [x, , z] = this.point(along, out, 0);
    return { x: x!, z: z! };
  }

  // --- doors

  private passable(key: string): boolean {
    return this.hung.get(key)?.passable ?? false;
  }

  /** The door nearest a spot, and how far it is; null if none within reach. */
  doorNear(x: number, z: number, reach: number): { door: Door; distance: number } | null {
    let best: { door: Door; distance: number } | null = null;
    for (const door of this.hung.values()) {
      const distance = Math.hypot(door.group.position.x - x, door.group.position.z - z);
      if (distance < (best?.distance ?? reach)) best = { door, distance };
    }
    return best;
  }

  /** The doors swing; whoever of the post walks up to one goes through and it shuts behind them. */
  swingDoors(dt: number, passers: readonly { x: number; z: number }[]): void {
    for (const door of this.hung.values()) {
      const p = door.group.position;
      if (passers.some((one) => Math.hypot(one.x - p.x, one.z - p.z) < 1.8)) door.held = 0.8;
      door.update(dt);
    }
  }

  /** Hangs the door of an edge: across the wall, opening into the room. */
  private hang(key: string, along: number, out: number): void {
    const was = this.hung.get(key);
    const door = new Door(DOOR_WIDTH, DOOR_HEIGHT, 0.2, 'wood', 1, was?.open ?? false);
    was?.dispose();
    const [a, b] = this.sides(key);
    // Into the room, not into the corridor or the yard.
    const inward = b && (b.kind !== 'corredor' || !a) ? 1 : -1;
    const into = key[0] === 'a' ? this.along : this.out;
    // The door's own +z turned to point into the room.
    door.group.rotation.y = Math.atan2(into.x * inward, into.z * inward);
    const [x, , z] = this.point(along - HALF, FROM_EDGE + out, 0);
    door.group.position.set(x!, 0, z!);
    this.scene.add(door.group);
    this.hung.set(key, door);
  }

  /** How far a shot from `from` along (dx, dz) goes before a wall of the post, or null. */
  wallAlong(from: { x: number; z: number }, dx: number, dz: number, range: number): number | null {
    if (!this.rooms.length && !this.foreman) return null;
    let last = this.cellOf(from.x, from.z);
    // In strides, and by the inch where one crosses into another square: corners count.
    for (let d = 0.2, fine = 0; d < range; d += fine > 0 ? 0.02 : 0.2, fine -= 1) {
      const now = this.cellOf(from.x + dx * d, from.z + dz * d);
      if (fine <= 0 && (now.i !== last.i || now.j !== last.j)) {
        d -= 0.2;
        fine = 11;
        continue;
      }
      if (now.i !== last.i) {
        const kind = this.barrier(`a${Math.max(now.i, last.i)},${last.j}`);
        if (kind === 'wall' || (kind === 'door' && !this.passable(`a${Math.max(now.i, last.i)},${last.j}`))) return d;
      }
      if (now.j !== last.j) {
        const kind = this.barrier(`o${now.i},${Math.max(now.j, last.j)}`);
        if (kind === 'wall' || (kind === 'door' && !this.passable(`o${now.i},${Math.max(now.j, last.j)}`))) return d;
      }
      last = now;
    }
    return null;
  }

  // --- saving

  /** What the save keeps of the post: rooms, their equipment, doors and money. */
  snapshot(): PostSave {
    return {
      budget: this.budget,
      layout: POST_LAYOUT,
      rooms: this.rooms.map((room) => ({
        kind: room.kind,
        i: room.i,
        j: room.j,
        along: room.along,
        out: room.out,
        impounded: room.parked.length,
        items: room.items.map((item) => ({ kind: item.kind, i: item.i, j: item.j, turned: item.w !== ITEMS[item.kind].w || item.d !== ITEMS[item.kind].d, car: !!item.car })),
      })),
      doors: [...this.doors],
    };
  }

  /** Builds the post back from a save, without charging for it. Impounded cars come back as count only. */
  restore(save: PostSave, impounded: () => THREE.Object3D | null): void {
    for (const room of [...this.rooms]) {
      const at = this.cellPoint(room.i + 0.5, room.j + 0.5);
      this.remove(at.x, at.z);
    }
    this.budget = 1e9;
    for (const room of save.rooms) {
      this.addRoom(room.kind, room.i, room.j, room.along, room.out);
      for (const item of room.items) {
        this.addItem(item.kind, item.i, item.j, item.turned);
        if (!item.car) {
          const placed = this.roomOn(item.i, item.j)?.items.find((one) => one.i === item.i && one.j === item.j);
          placed?.car?.removeFromParent();
          if (placed) placed.car = null;
        }
      }
      for (let n = 0; n < room.impounded; n += 1) {
        const model = impounded();
        if (model) this.impound(model);
      }
    }
    // The standard plan's range had its door halfway down the lane, in the line of fire: it moves to the firing end.
    const lane = this.roomOn(0, 9)?.kind === 'tiro' && save.doors.includes('o2,9') && !save.doors.includes('o0,9');
    for (const key of save.doors) this.doors.add(lane && key === 'o2,9' ? 'o0,9' : key);
    this.budget = save.budget;
    this.rebuild();
  }

  // --- building

  /** Keys while building; a string (maybe empty) when the key was the builder's. */
  key(code: string): string | null {
    if (code === 'KeyR') {
      this.turned = !this.turned;
      return '';
    }
    if (code === 'KeyO' || code === 'Escape') {
      this.setBuilding(false);
      return 'Obras encerradas.';
    }
    return null;
  }

  setBuilding(on: boolean): void {
    this.building = on;
    this.grid.visible = on;
    this.ghost.visible = false;
    this.start = null;
  }

  private squareUnder(cursor: THREE.Vector3 | null): { i: number; j: number } | null {
    if (!cursor) return null;
    const { i, j } = this.cellOf(cursor.x, cursor.z);
    return i >= 0 && j >= 0 && i < COLUMNS && j < ROWS ? { i, j } : null;
  }

  /** The wall edge nearest the mouse, if it is close to one. */
  private edgeUnder(cursor: THREE.Vector3 | null): string | null {
    if (!cursor) return null;
    const { along, out } = this.local(cursor.x, cursor.z);
    const fa = (along + HALF) / CELL;
    const fo = (out - FROM_EDGE) / CELL;
    const da = Math.abs(fa - Math.round(fa));
    const dout = Math.abs(fo - Math.round(fo));
    if (Math.min(da, dout) > 0.3) return null;
    return da < dout ? `a${Math.round(fa)},${Math.floor(fo)}` : `o${Math.floor(fa)},${Math.round(fo)}`;
  }

  /** Left button down while building. */
  press(cursor: THREE.Vector3 | null): string {
    if (this.tool === 'room') {
      this.start = this.squareUnder(cursor);
      return this.start ? '' : 'Fora do terreno do posto.';
    }
    if (this.tool === 'door') {
      const key = this.edgeUnder(cursor);
      return key && this.foreman ? this.foreman.door(key) : this.cutDoor(key);
    }
    const at = this.squareUnder(cursor);
    if (!at) return 'Fora do terreno do posto.';
    const spec = ITEMS[this.item];
    const [w, d] = this.turned ? [spec.d, spec.w] : [spec.w, spec.d];
    // The mouse holds the item by its middle.
    const [i, j] = [at.i - Math.floor((w - 1) / 2), at.j - Math.floor((d - 1) / 2)];
    return this.foreman ? this.foreman.item(this.item, i, j, this.turned) : this.addItem(this.item, i, j, this.turned);
  }

  /** Left button up while building: a dragged room is built. */
  release(cursor: THREE.Vector3 | null): string {
    if (this.tool !== 'room' || !this.start) return '';
    const end = this.squareUnder(cursor) ?? this.start;
    const i = Math.min(this.start.i, end.i);
    const j = Math.min(this.start.j, end.j);
    const along = Math.abs(end.i - this.start.i) + 1;
    const out = Math.abs(end.j - this.start.j) + 1;
    this.start = null;
    return this.foreman ? this.foreman.room(this.choice, i, j, along, out) : this.addRoom(this.choice, i, j, along, out);
  }

  private free(i: number, j: number, along: number, out: number): boolean {
    if (i < 0 || j < 0 || i + along > COLUMNS || j + out > ROWS) return false;
    if (this.foreman?.taken(i, j, along, out)) return false;
    return !this.rooms.some((room) => i < room.i + room.along && room.i < i + along && j < room.j + room.out && room.j < j + out);
  }

  /** Why a room cannot go on these squares, or null; and what it costs. */
  refuseRoom(kind: Zone, i: number, j: number, along: number, out: number): string | null {
    const spec = ZONES[kind];
    const [m0, m1] = spec.min;
    if (!((along >= m0 && out >= m1) || (along >= m1 && out >= m0))) return `${spec.name}: no mínimo ${m0}×${m1} quadrados.`;
    if (!this.free(i, j, along, out)) return 'Não cabe aí: tem obra no caminho.';
    const cost = spec.perCell * along * out;
    if (this.budget < cost) return `Verba insuficiente: ${spec.name} ${along}×${out} custa Cr$ ${cost} mil.`;
    return null;
  }

  /** Builds a room on these squares at once (the standard post, a save, tests; the works when they finish). */
  addRoom(kind: Zone, i: number, j: number, along: number, out: number, paid = false): string {
    const spec = ZONES[kind];
    const cost = paid ? 0 : spec.perCell * along * out;
    const budget = this.budget;
    if (paid) this.budget = Infinity;
    const no = this.refuseRoom(kind, i, j, along, out);
    this.budget = budget;
    if (no) return no;
    this.budget -= cost;
    const room: Room = { kind, i, j, along, out, items: [], bays: [], parked: [], roof: null };
    if (kind === 'patio') {
      // Bays of 2 by 3 squares across the pound.
      for (let a = 0; a + 2 <= along; a += 2) for (let o = 0; o + 3 <= out; o += 3) room.bays.push(this.cellPoint(i + a + 1, j + o + 1.5));
    }
    if (kind === 'bomba') this.pumpSpots.push(this.cellPoint(i + along / 2, j + out / 2));
    this.rooms.push(room);
    this.rebuild();
    const hint = spec.shell === 'room' && kind !== 'corredor' ? ' Ponha uma porta (aba Passagens).' : '';
    return `${spec.name} construíd${spec.ending}: Cr$ ${cost} mil. Verba: Cr$ ${this.budget} mil.${hint}`;
  }

  /** Why a door cannot go in this edge, or null. */
  refuseDoor(key: string | null, paid = false): string | null {
    if (!key) return 'Aponte para uma parede.';
    if (this.doors.has(key)) return 'Já tem porta aí.';
    if (this.edgeKind(key) !== 'wall' && !this.foreman?.planned(key)) return 'Porta só em parede.';
    if (!paid && this.budget < DOOR_COST) return `Verba insuficiente: porta custa Cr$ ${DOOR_COST} mil.`;
    return null;
  }

  /** Cuts a door into a wall edge. */
  cutDoor(key: string | null, paid = false): string {
    const no = this.refuseDoor(key, paid);
    if (no || !key) return no ?? '';
    if (!paid) this.budget -= DOOR_COST;
    this.doors.add(key);
    this.rebuild();
    return `Porta aberta. Verba: Cr$ ${this.budget} mil.`;
  }

  /** Why an item cannot go there, or null. */
  refuseItem(kind: ItemKind, i: number, j: number, turned = false): string | null {
    const spec = ITEMS[kind];
    const [w, d] = turned ? [spec.d, spec.w] : [spec.w, spec.d];
    const room = this.roomOn(i, j);
    const fits = room && room.kind === spec.room && i >= room.i && j >= room.j && i + w <= room.i + room.along && j + d <= room.j + room.out;
    if (!room || !fits) return `${spec.name}: só dentro d${ZONES[spec.room].ending} ${ZONES[spec.room].name.toLowerCase()}, e cabendo (R gira).`;
    if (room.items.some((item) => i < item.i + item.w && item.i < i + w && j < item.j + item.d && item.j < j + d)) return 'Já tem equipamento aí.';
    if (this.foreman?.awaited(i, j, w, d)) return 'Já tem uma entrega marcada para aí.';
    if (this.budget < spec.cost) return `Verba insuficiente: ${spec.name} custa Cr$ ${spec.cost} mil.`;
    return null;
  }

  /** Puts an item of equipment in the room under it at once (see addRoom). */
  addItem(kind: ItemKind, i: number, j: number, turned = false, paid = false): string {
    const spec = ITEMS[kind];
    const [w, d] = turned ? [spec.d, spec.w] : [spec.w, spec.d];
    const budget = this.budget;
    if (paid) this.budget = Infinity;
    const no = this.refuseItem(kind, i, j, turned);
    this.budget = budget;
    const room = this.roomOn(i, j);
    if (no || !room) return no ?? '';
    if (!paid) this.budget -= spec.cost;
    const item: Item = { kind, i, j, w, d, car: null, target: null };
    if (kind === 'vagaReserva' && this.patrol) {
      const car = this.patrol();
      const at = this.cellPoint(i + w / 2, j + d / 2);
      car.position.set(at.x, 0, at.z);
      // Nose to the road down a deep bay, along it across a wide one.
      car.rotation.y = d >= w ? this.facingRoad : this.heading;
      this.scene.add(car);
      item.car = car;
    }
    room.items.push(item);
    this.rebuild();
    return `${spec.name} instalad${kind === 'mesa' || kind === 'geladeira' || kind === 'bancada' || kind === 'raia' || kind === 'vagaReserva' ? 'a' : 'o'}. Verba: Cr$ ${this.budget} mil.`;
  }

  /** Right click while building: equipment first, then a door, then the room; half back. */
  remove(x: number, z: number): string {
    const room = this.roomAt(x, z);
    const { i, j } = this.cellOf(x, z);
    const off = this.foreman?.cancel(i, j);
    if (off) return off;
    const item = room?.items.find((one) => i >= one.i && i < one.i + one.w && j >= one.j && j < one.j + one.d);
    if (room && item) {
      room.items.splice(room.items.indexOf(item), 1);
      item.car?.removeFromParent();
      const back = Math.round(ITEMS[item.kind].cost / 2);
      this.budget += back;
      this.rebuild();
      return `${ITEMS[item.kind].name} retirado, voltaram Cr$ ${back} mil.`;
    }
    const edge = this.edgeUnder(new THREE.Vector3(x, 0, z));
    if (edge && this.doors.has(edge)) {
      this.doors.delete(edge);
      this.budget += Math.round(DOOR_COST / 2);
      this.rebuild();
      return 'Porta fechada com parede.';
    }
    if (!room) return '';
    for (const one of room.items) one.car?.removeFromParent();
    for (const car of room.parked) car.removeFromParent();
    if (room.kind === 'bomba') {
      const at = this.cellPoint(room.i + room.along / 2, room.j + room.out / 2);
      const spot = this.pumpSpots.findIndex((p) => Math.hypot(p.x - at.x, p.z - at.z) < 0.5);
      if (spot >= 0) this.pumpSpots.splice(spot, 1);
    }
    this.rooms.splice(this.rooms.indexOf(room), 1);
    // Doors left in walls that are gone.
    for (const key of [...this.doors]) if (this.edgeKind(key) !== 'door') this.doors.delete(key);
    const spec = ZONES[room.kind];
    const back = Math.round((spec.perCell * room.along * room.out + room.items.reduce((sum, one) => sum + ITEMS[one.kind].cost, 0)) / 2);
    this.budget += back;
    this.rebuild();
    return `${spec.name} demolid${spec.ending}, voltaram Cr$ ${back} mil.`;
  }

  update(dt: number, cursor: THREE.Vector3 | null, who: { x: number; z: number }): void {
    this.aim(cursor);
    // A roof goes see-through while someone is in or by the room.
    for (const room of this.rooms) {
      if (!room.roof) continue;
      const material = room.roof.material as THREE.MeshLambertMaterial;
      const p = room.roof.position;
      const near = Math.hypot(p.x - who.x, p.z - who.z) < Math.max(room.along, room.out) * CELL * 0.5 + 4 || this.building;
      material.opacity += ((near ? 0.12 : 1) - material.opacity) * Math.min(1, dt * 6);
      material.depthWrite = material.opacity > 0.95;
    }
  }

  /** The ghost under the mouse: the dragged room, the item, or the wall a door would go in. */
  private aim(cursor: THREE.Vector3 | null): void {
    this.ghost.visible = false;
    this.hover = null;
    this.edge = null;
    if (!this.building || !cursor) return;
    const box = (i: number, j: number, along: number, out: number, height: number, ok: boolean): void => {
      const [x, , z] = this.point((i + along / 2) * CELL - HALF, FROM_EDGE + (j + out / 2) * CELL, 0);
      this.ghost.position.set(x!, height / 2, z!);
      this.ghost.rotation.y = this.heading;
      this.ghost.scale.set(out * CELL, height, along * CELL);
      this.ghostMaterial.color.set(ok ? '#4ad66d' : '#e0483a');
      this.ghost.visible = true;
    };
    if (this.tool === 'door') {
      const key = this.edgeUnder(cursor);
      if (!key) return;
      this.edge = key;
      const [i, j] = key.slice(1).split(',').map(Number) as [number, number];
      const ok = this.refuseDoor(key) === null;
      if (key[0] === 'a') box(i - 0.1, j, 0.2, 1, WALL, ok);
      else box(i, j - 0.1, 1, 0.2, WALL, ok);
      return;
    }
    const at = this.squareUnder(cursor);
    if (!at) return;
    this.hover = at;
    if (this.tool === 'room') {
      const from = this.start ?? at;
      const i = Math.min(from.i, at.i);
      const j = Math.min(from.j, at.j);
      const along = Math.abs(at.i - from.i) + 1;
      const out = Math.abs(at.j - from.j) + 1;
      const spec = ZONES[this.choice];
      const [m0, m1] = spec.min;
      const big = (along >= m0 && out >= m1) || (along >= m1 && out >= m0);
      box(i, j, along, out, 0.6, this.free(i, j, along, out) && this.budget >= spec.perCell * along * out && (big || !this.start));
      return;
    }
    const spec = ITEMS[this.item];
    const [w, d] = this.turned ? [spec.d, spec.w] : [spec.w, spec.d];
    const i = at.i - Math.floor((w - 1) / 2);
    const j = at.j - Math.floor((d - 1) / 2);
    const room = this.roomOn(i, j);
    const ok = !!room && room.kind === spec.room && i + w <= room.i + room.along && j + d <= room.j + room.out && !room.items.some((item) => i < item.i + item.w && item.i < i + w && j < item.j + item.d && item.j < j + d);
    box(i, j, w, d, 1.2, ok && this.budget >= spec.cost);
  }

  /** A size label for the ghost while dragging. */
  get dragging(): string {
    if (this.tool !== 'room' || !this.start || !this.hover) return '';
    const along = Math.abs(this.hover.i - this.start.i) + 1;
    const out = Math.abs(this.hover.j - this.start.j) + 1;
    return `${along}×${out} · Cr$ ${ZONES[this.choice].perCell * along * out} mil`;
  }

  // --- drawing

  /** Draws the whole post again: floors, walls and doors, roofs, equipment. */
  private rebuild(): void {
    // Each rebuild makes new boxes: free the old ones' buffers.
    for (const child of [...this.root.children]) {
      this.root.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        for (const material of [child.material].flat()) material.dispose();
      }
    }
    const put = (w: number, h: number, d: number, color: string | THREE.Material, along: number, out: number, y: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'string' ? ps1Material(color) : color);
      const [x, , z] = this.point(along - HALF, FROM_EDGE + out, 0);
      mesh.position.set(x!, y + h / 2, z!);
      mesh.rotation.y = this.heading;
      this.root.add(mesh);
      return mesh;
    };
    const round = (r: number, h: number, color: string, along: number, out: number, y: number): THREE.Mesh => {
      const mesh = put(1, h, 1, color, along, out, y);
      mesh.geometry.dispose();
      mesh.geometry = new THREE.CylinderGeometry(r, r, h, 10);
      return mesh;
    };
    const wall = ps1Material('#d8d2c2');
    const cap = ps1Material('#6a6458');
    // Chain link: seen through, between steel posts and rails.
    const wire = ps1Material('#b8bcbc');
    wire.transparent = true;
    wire.opacity = 0.35;
    wire.depthWrite = false;
    const rail = ps1Material('#8a8e8e');
    for (const room of this.rooms) {
      const spec = ZONES[room.kind];
      const A = room.along * CELL;
      const O = room.out * CELL;
      const a0 = room.i * CELL;
      const o0 = room.j * CELL;
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(O - 0.05, A - 0.05).rotateX(-Math.PI / 2), flatMaterial(spec.floor));
      const [fx, , fz] = this.point(a0 + A / 2 - HALF, FROM_EDGE + o0 + O / 2, 0.02);
      floor.position.set(fx!, 0.02, fz!);
      floor.rotation.y = this.heading;
      floor.renderOrder = -10 + 2.4;
      this.root.add(floor);
      if (spec.shell === 'room' || spec.shell === 'open') {
        const roofMaterial = ps1Material(room.kind === 'corredor' ? '#8a8e92' : '#7d8288');
        roofMaterial.transparent = true;
        room.roof = put(O + 0.2, 0.2, A + 0.2, roofMaterial, a0 + A / 2, o0 + O / 2, WALL + (spec.shell === 'open' ? 0.6 : 0));
        if (spec.shell === 'open') {
          // The roof stands off the walls on posts, with a beam over the open front, and the bays
          // are painted on the floor.
          for (let a = 0; a <= room.along; a += 4) for (const o of [0, O]) put(0.2, WALL + 0.6, 0.2, '#6a6458', a0 + Math.min(A, a * CELL), o0 + o, 0);
          put(0.24, 0.3, A + 0.2, roofMaterial, a0 + A / 2, o0, WALL + 0.3);
          if (room.kind === 'garagem') for (let a = 2; a < room.along; a += 2) put(O - 1.2, 0.02, 0.1, '#e8e6df', a0 + a * CELL, o0 + O / 2, 0.02);
        }
      } else if (room.kind === 'bomba') {
        const canopy = ps1Material('#e6e2d6');
        canopy.transparent = true;
        room.roof = put(O, 0.25, A, canopy, a0 + A / 2, o0 + O / 2, 3.4);
        for (const a of [0.3, A - 0.3]) for (const o of [0.3, O - 0.3]) put(0.15, 3.4, 0.15, '#d8d2c2', a0 + a, o0 + o, 0);
        put(1.0, 0.15, 2.2, '#c9c4b6', a0 + A / 2, o0 + O / 2, 0);
        // The pump: a red cabinet, the white head with its dials on both faces, the hose and nozzle.
        put(0.55, 1.1, 0.85, '#d23a2a', a0 + A / 2, o0 + O / 2, 0.15);
        put(0.55, 0.5, 0.85, '#f2efe6', a0 + A / 2, o0 + O / 2, 1.25);
        put(0.59, 0.24, 0.55, '#1e2a22', a0 + A / 2, o0 + O / 2, 1.4);
        put(0.6, 0.1, 0.9, '#d23a2a', a0 + A / 2, o0 + O / 2, 1.75);
        put(0.12, 0.26, 0.08, '#2a2a2a', a0 + A / 2 + 0.47, o0 + O / 2, 0.95);
        put(0.05, 0.75, 0.05, '#1a1a1a', a0 + A / 2 + 0.47, o0 + O / 2 + 0.16, 0.4);
        put(0.2, 0.05, 0.05, '#1a1a1a', a0 + A / 2 + 0.47, o0 + O / 2 + 0.08, 0.4);
        for (const n of [-1, 1]) round(0.09, 0.8, '#e0b020', a0 + A / 2 + n * 1.3, o0 + O / 2, 0);
      } else room.roof = null;
      for (const item of room.items) this.drawItem(item, put, round);
    }
    for (const [key, door] of this.hung) {
      if (this.doors.has(key) && this.edgeKind(key) === 'door') continue;
      door.dispose();
      this.hung.delete(key);
    }
    // Walls, doors and fences on the edges, each a 2 m piece.
    for (const key of this.edges()) {
      const kind = this.edgeKind(key);
      if (kind === 'none') continue;
      const [i, j] = key.slice(1).split(',').map(Number) as [number, number];
      const across = key[0] === 'a';
      // The middle of the edge, and a box spanning it.
      const ma = across ? i * CELL : (i + 0.5) * CELL;
      const mo = across ? (j + 0.5) * CELL : j * CELL;
      const span = (length: number, h: number, y: number, material: THREE.Material, shift = 0): void => {
        if (across) put(length, h, 0.2, material, ma, mo + shift, y);
        else put(0.2, h, length, material, ma + shift, mo, y);
      };
      if (kind === 'fence') {
        if (across) put(CELL, 1.75, 0.03, wire, ma, mo, 0.05);
        else put(0.03, 1.75, CELL, wire, ma, mo, 0.05);
        for (const y of [0.05, 0.9, 1.78]) {
          if (across) put(CELL, 0.05, 0.05, rail, ma, mo, y);
          else put(0.05, 0.05, CELL, rail, ma, mo, y);
        }
        for (const end of [-1, 1]) put(0.1, 2.0, 0.1, '#5a5a58', across ? ma : ma + (end * CELL) / 2, across ? mo + (end * CELL) / 2 : mo, 0);
      } else if (kind === 'wall') {
        const [a, b] = this.sides(key);
        const room = a ?? b;
        if (room && this.windowed(room.kind, room.j, room.out, key)) {
          // A window: the wall under, over and beside it, a steel sash of two panes in the hole.
          const side = (CELL - WINDOW.width) / 2;
          span(CELL, WINDOW.sill, 0, wall);
          span(CELL, WALL - WINDOW.head, WINDOW.head, wall);
          for (const end of [-1, 1]) span(side, WINDOW.head - WINDOW.sill, WINDOW.sill, wall, (end * (WINDOW.width + side)) / 2);
          windowSash(put, across, ma, mo);
        } else span(CELL, WALL, 0, wall);
        span(CELL, 0.06, WALL, cap);
      } else {
        // A door: the wall either side, the wall over it, and the door itself in its frame.
        const side = (CELL - DOOR_WIDTH) / 2;
        span(side, WALL, 0, wall, -(DOOR_WIDTH + side) / 2);
        span(side, WALL, 0, wall, (DOOR_WIDTH + side) / 2);
        span(DOOR_WIDTH, WALL - DOOR_HEIGHT, DOOR_HEIGHT, wall);
        span(CELL, 0.06, WALL, cap);
        this.hang(key, ma, mo);
      }
    }
  }

  /** One piece of equipment, inside its squares. */
  private drawItem(item: Item, put: (w: number, h: number, d: number, color: string, along: number, out: number, y: number) => THREE.Mesh, round: (r: number, h: number, color: string, along: number, out: number, y: number) => THREE.Mesh): void {
    const a0 = item.i * CELL;
    const o0 = item.j * CELL;
    const A = item.w * CELL;
    const O = item.d * CELL;
    // Long things lie along the long side: (l, s) is along that side and across it.
    const longAlong = A >= O;
    const L = longAlong ? A : O;
    const S = longAlong ? O : A;
    const at = (sw: number, h: number, lw: number, color: string, l: number, s: number, y = 0): THREE.Mesh =>
      longAlong ? put(sw, h, lw, color, a0 + l, o0 + s, y) : put(lw, h, sw, color, a0 + s, o0 + l, y);
    const cylinder = (rad: number, h: number, color: string, l: number, s: number, y = 0): THREE.Mesh => (longAlong ? round(rad, h, color, a0 + l, o0 + s, y) : round(rad, h, color, a0 + s, o0 + l, y));
    switch (item.kind) {
      case 'beliche':
        // Two steel beds on four posts, each with a mattress, a sheet turned down and a pillow, and the ladder.
        for (const l of [0.05, L - 0.05]) for (const s of [S / 2 - 0.45, S / 2 + 0.45]) at(0.06, 1.75, 0.06, '#3a3a36', l, s);
        for (const y of [0.35, 1.25]) {
          at(0.9, 0.08, 1.9, '#3a3a36', L / 2, S / 2, y);
          at(0.82, 0.14, 1.82, '#d8d4c6', L / 2, S / 2, y + 0.08);
          at(0.86, 0.05, 1.2, '#5d6650', L / 2 + 0.3, S / 2, y + 0.2);
          at(0.55, 0.1, 0.32, '#f2efe6', 0.28, S / 2, y + 0.22);
        }
        for (const l of [L - 0.55, L - 0.2]) at(0.04, 1.35, 0.04, '#3a3a36', l, S / 2 - 0.5);
        for (const y of [0.3, 0.65, 1.0]) at(0.04, 0.04, 0.35, '#3a3a36', L - 0.375, S / 2 - 0.5, y);
        break;
      case 'armario':
        for (const l of [0.5, 1.0, 1.5]) {
          at(0.5, 1.9, 0.48, '#6e7a72', l, S - 0.38);
          for (const y of [1.5, 1.6, 1.7]) at(0.02, 0.03, 0.26, '#3e4640', l, S - 0.64, y);
          at(0.03, 0.14, 0.04, '#c8c4ba', l + 0.16, S - 0.645, 0.95);
        }
        break;
      case 'mesa':
        at(1.0, 0.07, L - 1.4, '#8a6a44', L / 2, S / 2, 0.73);
        for (const l of [1.0, L - 1.0]) for (const s of [S / 2 - 0.4, S / 2 + 0.4]) at(0.08, 0.73, 0.08, '#4a3a2a', l, s);
        for (const off of [-0.85, 0.85]) {
          at(0.32, 0.06, L - 1.4, '#6a5038', L / 2, S / 2 + off, 0.42);
          for (const l of [1.0, L - 1.0]) at(0.26, 0.42, 0.07, '#4a3a2a', l, S / 2 + off);
        }
        for (const [l, s] of [[1.3, S / 2 - 0.25], [L - 1.3, S / 2 + 0.25]] as const) cylinder(0.13, 0.03, '#f2efe6', l, s, 0.8);
        break;
      case 'fogao':
        // The stove, oven door and four burners, and the sink's counter beside it.
        at(0.65, 0.88, 0.8, '#ece8dc', 0.5, S - 0.45);
        at(0.02, 0.4, 0.58, '#2a2a2a', 0.5, S - 0.785, 0.2);
        at(0.04, 0.04, 0.5, '#9aa0a4', 0.5, S - 0.8, 0.64);
        at(0.6, 0.03, 0.74, '#3a3a3a', 0.5, S - 0.45, 0.88);
        for (const l of [0.32, 0.68]) for (const s of [S - 0.6, S - 0.3]) cylinder(0.09, 0.03, '#141414', l, s, 0.91);
        cylinder(0.14, 0.2, '#b8bcbe', 0.32, S - 0.3, 0.94);
        at(0.65, 0.85, 0.95, '#a89878', 1.42, S - 0.45);
        at(0.68, 0.05, 1.0, '#d8d4ca', 1.42, S - 0.45, 0.85);
        at(0.36, 0.02, 0.42, '#8a9094', 1.42, S - 0.45, 0.895);
        break;
      case 'geladeira':
        at(0.68, 1.7, 0.7, '#ece8dc', L / 2, S - 0.46);
        at(0.02, 0.03, 0.68, '#8a8a84', L / 2, S - 0.805, 1.2);
        for (const [y, h] of [[1.28, 0.22], [0.8, 0.32]] as const) at(0.04, h, 0.04, '#9aa0a4', L / 2 + 0.27, S - 0.82, y);
        break;
      case 'balcao':
        at(0.8, 1.0, L - 0.6, '#7a6a5a', L / 2, S / 2);
        at(0.9, 0.05, L - 0.5, '#5a4630', L / 2, S / 2, 1.0);
        break;
      case 'rackEscopeta':
      case 'rackSubmetralhadora':
      case 'rackFuzil': {
        const colour = item.kind === 'rackEscopeta' ? '#5a4630' : item.kind === 'rackSubmetralhadora' ? '#3e4a56' : '#4a5232';
        // An open rack: back, sides, shelf and rail, the guns standing in it, stocks down.
        at(0.06, 2.0, 1.8, colour, L / 2, S - 0.15);
        for (const l of [0.13, L - 0.13]) at(0.42, 2.0, 0.06, colour, l, S - 0.33);
        for (const y of [0.3, 1.96]) at(0.42, 0.06, 1.8, colour, L / 2, S - 0.33, y);
        at(0.08, 0.06, 1.7, '#2a2a2a', L / 2, S - 0.42, 1.0);
        const short = item.kind === 'rackSubmetralhadora';
        for (let l = 0.36; l < L - 0.2; l += 0.32) {
          at(0.1, 0.34, 0.06, short ? '#2a2a2c' : '#6a4426', l, S - 0.34, 0.36);
          at(0.07, short ? 0.35 : 0.42, 0.06, '#1c1c1e', l, S - 0.34, 0.7);
          at(0.035, short ? 0.15 : 0.55, 0.035, '#1c1c1e', l, S - 0.34, short ? 1.05 : 1.12);
        }
        break;
      }
      case 'raia': {
        at(0.06, 0.04, L - 2.2, '#d9d6cc', L / 2 + 0.6, S - 0.1, 0.02);
        at(1.6, 0.06, 0.4, '#5a4630', 1.95, S / 2, 1.0);
        at(1.6, 1.0, 0.1, '#7a6a5a', 2.1, S / 2);
        at(1.0, 1.5, 0.06, '#ece8dc', L - 0.5, S / 2, 0.6);
        const bull = at(0.3, 0.3, 0.08, '#1e1e1e', L - 0.5, S / 2, 1.2);
        at(S - 0.2, 2.4, 0.3, '#6a5a3a', L - 0.15, S / 2);
        item.target = { x: bull.position.x, z: bull.position.z };
        break;
      }
      case 'vagaReserva':
        for (const s of [0.1, S - 0.1]) at(0.1, 0.02, L - 0.4, '#e8e6df', L / 2, s, 0.02);
        break;
      case 'elevador':
        // A two-post lift: the columns on their base plates, the beam over, and an arm from each
        // column to both ends of the car, low enough to drive over.
        for (const s of [0.3, S - 0.3]) {
          at(0.5, 0.04, 0.7, '#5a5a58', L / 2, s);
          at(0.24, 2.6, 0.3, '#c9a227', L / 2, s);
          at(0.3, 0.3, 0.36, '#2a2a2a', L / 2, s, 0.05);
          const inner = s < S / 2 ? 1 : -1;
          for (const end of [-1, 1]) at(0.12, 0.08, 1.5, '#7a6a2a', L / 2 + end * 0.75, s + inner * 0.42, 0.05);
        }
        at(S - 0.4, 0.14, 0.2, '#c9a227', L / 2, S / 2, 2.55);
        break;
      case 'bancada':
        // The bench with its vice and a red toolbox, the tool board behind, tyres piled at the end.
        at(0.7, 0.08, L - 1.4, '#5a4630', (L - 1.0) / 2, S - 0.5, 0.82);
        for (const l of [0.3, L - 1.3]) at(0.6, 0.82, 0.1, '#4a3a2a', l, S - 0.5);
        at(0.3, 0.26, 0.55, '#c8382a', 0.6, S - 0.45, 0.9);
        at(0.05, 0.05, 0.3, '#2a2a2a', 0.6, S - 0.45, 1.16);
        at(0.2, 0.2, 0.16, '#3a5a8a', L - 1.6, S - 0.7, 0.9);
        at(0.04, 0.8, L - 1.6, '#8a7a5a', (L - 1.0) / 2, S - 0.13, 1.25);
        for (let n = 0; n < 6; n += 1) at(0.03, 0.3 + (n % 3) * 0.1, 0.05, n % 2 ? '#9aa0a4' : '#2a2a2a', 0.6 + n * 0.3, S - 0.17, 1.45);
        for (let n = 0; n < 4; n += 1) cylinder(0.33, 0.21, n % 2 ? '#1a1a1a' : '#242424', L - 0.55, S - 0.55, n * 0.22);
        break;
    }
  }
}

type Put = (w: number, h: number, d: number, color: string, along: number, out: number, y: number) => THREE.Mesh;

/** A window's steel sash in its hole: frame, the bar down the middle, the glass; `across` as the edges' keys. */
export function windowSash(put: Put, across: boolean, along: number, out: number): void {
  const { sill, head, width } = WINDOW;
  const piece = (length: number, h: number, deep: number, color: string, shift: number, y: number): void => {
    if (across) put(length, h, deep, color, along, out + shift, y);
    else put(deep, h, length, color, along + shift, out, y);
  };
  piece(width, head - sill, 0.03, '#5f8794', 0, sill);
  for (const y of [sill, head - 0.07]) piece(width, 0.07, 0.12, '#3e4a50', 0, y);
  for (const shift of [-width / 2 + 0.035, 0, width / 2 - 0.035]) piece(0.07, head - sill, 0.12, '#3e4a50', shift, sill);
  piece(width + 0.16, 0.06, 0.32, '#b8b2a2', 0, sill - 0.06);
}
