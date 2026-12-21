import * as THREE from 'three';
import { RoadAudio, type Heard } from './game/audio';
import { TopDownCamera } from './game/camera';
import { buildCar, crushCabin, dent, nearestWheel, type CarModel, type Part, type VehicleKind } from './game/car';
import { COW_MASS, COW_RADIUS, Cow } from './game/cattle';
import { collideBody, collideCollider, collidePiece, collideVehicles, type Impact } from './game/collision';
import { Debris, type Piece } from './game/debris';
import { Lamps, type Signals } from './game/lamps';
import { HOURS_PER_SECOND, Sky } from './game/sky';
import { lightMarkers } from './world/markings';
import { ISSUES, judge, makePapers, required, showPapers, TODAY, type Papers } from './game/blitz';
import { ShiftReport } from './ui/report';
import { AID_TIME, Victims, type Victim } from './game/victims';
import { Dash3D, MINI_LAYER } from './ui/dash3d';
import { Windscreen } from './ui/windscreen';
import { buildFigure, Effects, UNIFORM } from './game/effects';
import { BUS, CAR, MOTO, PATROL_UTILITY, TRUCK, Vehicle, type VehicleSpec } from './game/vehicle';
import { Walker } from './game/walker';
import { callSign, crew, type Officer } from './game/officers';
import { route, type Route } from './game/route';
import { GameMenu, loadOptions, type MenuOptions } from './ui/menu';
import { INTERNAL_HEIGHT, ps1Material, setSnapResolution, onLand, setLand, setLandBase, useLand } from './render/ps1';
import type { RoadKind } from './world/layout';
import { RAMP_HALF } from './world/ramps';
import { arms, keepOut, turnInto, turnOut, turnBack, turnRound, type Turn } from './game/turns';
import { ROADS, toMap } from './world/region';
import { mapCanvas } from './ui/regionMap';
import { pads, policeAt, type Collider } from './world/road';
import { Base, ORDER, ROOMS, type PostSave } from './game/base';
import { Catalog } from './ui/catalog';
import { ARMS, gunModel, WEAPONS, type WeaponKind } from './game/weapons';
import { kilometre, type Sign } from './world/signs';
import { BUCKET, RoadStream } from './world/stream';
import { ROUND, SURFACE_GRIP, Track, type Meet } from './world/track';
import { CAMPAIGN_OPEN, DEV_TOOLS, VERSION } from './env';

/**
 * Spike 1: the physics. A serra stretch in fog, 1990s traffic in both lanes, and a
 * patrol utility (tipo Blazer) driven as a rigid body with a tyre model per axle,
 * an engine and gearbox, weight transfer, a handbrake, surfaces with their own
 * grip, impulse collisions with mass and spin, roadside trees and breakable posts,
 * rollovers, damage (dents, wheels, engine smoke and fire, scraping axles) and
 * drivers thrown through the windscreen in hard frontal crashes.
 */

const FOG = '#9aa59a';
const SUBSTEP = 1 / 240;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const hud = document.querySelector<HTMLDivElement>('#hud')!;
const dashCanvas = document.querySelector<HTMLCanvasElement>('#dash')!;
const glass = new Windscreen(document.querySelector<HTMLCanvasElement>('#glass')!);
const radioMenu = document.querySelector<HTMLDivElement>('#radiomenu')!;
const labelLayer = document.querySelector<HTMLDivElement>('#labels')!;
const papersPanel = document.querySelector<HTMLDivElement>('#papers')!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(1);
/** Whether a game was saved before this page opened (the first shift saves at once, so look now). */
let hadSave = localStorage.getItem('tresvias.save.v1') !== null;
renderer.setClearColor(FOG);

const scene = new THREE.Scene();
const fog = new THREE.Fog(FOG, 45, 150);
scene.fog = fog;
const skyLight = new THREE.HemisphereLight('#d3dccd', '#3a3f2c', 1.7);
scene.add(skyLight);
const sun = new THREE.DirectionalLight('#fff3dc', 1.3);
sun.position.set(40, 80, 20);
scene.add(sun);
// The shift starts mid-afternoon, so dusk and night come within the first minutes.
/** The URL switches (?hora, ?chuva, ?novo, ?livre, ?trecho, ?boiada) are testing tools: dev only. */
const switches = new URLSearchParams(DEV_TOOLS ? location.search : '');
const sky = new Sky(scene, fog, skyLight, sun, renderer, Number(switches.get('hora') ?? 16));
if (switches.has('chuva')) sky.raining = true;

const track = new Track(ROADS);
const { layout } = track;
const land = track.raise(pads(track));
setLand(land.heights, land.width, land.depth, land.x0, land.z0, land.cell);
const stream = new RoadStream(scene, track);

const ROAD_NAME: Record<RoadKind, string> = { single: 'pista simples', climb: 'terceira faixa', dual: 'pista dupla', vicinal: 'vicinal', dirt: 'estrada de terra' };
/** The road's number, if it has one, and what kind it is. */
/** "km 12,4": where on its road a sample is, as the km posts count; '' on a dirt road. */
function kmLabel(index: number): string {
  const km = kilometre(track, index);
  return km === null ? '' : `km ${km.toFixed(1).replace('.', ',')}`;
}
/** For the radio: "na RE-34, km 12", or the road's kind on dirt. */
function radioPlace(index: number): string {
  const km = kilometre(track, index);
  const { code } = track.strand(index);
  return km === null ? 'na estrada de terra' : `na ${code}, km ${Math.floor(km)}`;
}
function roadName(index: number): string {
  const { code } = track.strand(index);
  const kind = ROAD_NAME[layout.kind(index)];
  return code === 'terra' ? kind : `${code} ${kind}`;
}
/** The road map: drawn once when it is unfolded, with the patrol's place on a sheet over it. */
const mapPanel = document.querySelector<HTMLDivElement>('#map')!;
const [mapPaper, mapMarks] = [...mapPanel.querySelectorAll('canvas')] as [HTMLCanvasElement, HTMLCanvasElement];
let mapOpen = false;
let mapScale = 1;
function unfoldMap(): void {
  mapOpen = !mapOpen;
  mapPanel.style.display = mapOpen ? 'block' : 'none';
  if (!mapOpen) return;
  mapScale = mapCanvas(mapPaper, track, 0.86).scale;
  mapMarks.width = mapPaper.width;
  mapMarks.height = mapPaper.height;
  mapMarks.style.width = mapPaper.style.width;
  mapMarks.style.height = mapPaper.style.height;
}
function markMap(): void {
  if (!mapOpen) return;
  const g = mapMarks.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, mapMarks.width, mapMarks.height);
  markPatrols(g);
  if (call) {
    // The call: a red cross for an accident, an amber triangle for a breakdown; ringed once accepted.
    const [cx, cy] = toMap(call.x, call.z);
    g.setTransform(mapScale, 0, 0, mapScale, cx * mapScale, cy * mapScale);
    g.lineWidth = 2;
    g.strokeStyle = '#ffffff';
    g.fillStyle = call.kind === 'acidente' ? '#c2261d' : '#e0a020';
    g.beginPath();
    if (call.kind === 'acidente') {
      for (const [w, h] of [[14, 5], [5, 14]] as const) g.rect(-w / 2, -h / 2, w, h);
    } else {
      g.moveTo(0, -8);
      g.lineTo(8, 6);
      g.lineTo(-8, 6);
      g.closePath();
    }
    g.stroke();
    g.fill();
    if (call.phase !== 'offered') {
      g.strokeStyle = '#c2261d';
      g.beginPath();
      g.arc(0, 0, 13 + Math.sin(clockTime * 5) * 2, 0, Math.PI * 2);
      g.stroke();
    }
  }
  const [x, y] = toMap(player.x, player.z);
  g.setTransform(mapScale, 0, 0, mapScale, x * mapScale, y * mapScale);
  g.strokeStyle = '#c2261d';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(0, 0, 12 + Math.sin(clockTime * 4) * 2, 0, Math.PI * 2);
  g.stroke();
  // Heading grows from south to east; the paper has north up.
  g.rotate(Math.PI - player.heading);
  g.fillStyle = '#22305a';
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, -9);
  g.lineTo(6, 7);
  g.lineTo(0, 4);
  g.lineTo(-6, 7);
  g.closePath();
  g.stroke();
  g.fill();
}
/** The board the patrol is coming up to, copied to the corner of the screen: from above it is small. */
const boardPanel = document.querySelector<HTMLDivElement>('#board')!;
const ARROWS = { ahead: '↑', left: '←', right: '→', back: '↶' } as const;
let boardShown: Sign | null = null;
let boardTime = 0;
function readBoards(dt: number): void {
  boardTime -= dt;
  const index = player.trackIndex;
  const strand = track.strand(index);
  const direction = Math.cos(player.heading - track.heading(index)) >= 0 ? 1 : -1;
  const next =
    onFoot || Math.abs(player.lateral) > layout.edge(index, player.lateral) + 6
      ? undefined
      : stream.signs.find((sign) => {
          if (sign.face.kind !== 'board' || sign.direction !== direction || track.strand(sign.metre) !== strand) return false;
          const gap = direction * track.between(index, sign.metre);
          return gap > -5 && gap < 55;
        });
  if (next) boardTime = 3.5;
  if (next && next !== boardShown && next.face.kind === 'board') {
    boardShown = next;
    const { color, title, lines } = next.face;
    boardPanel.className = color;
    boardPanel.innerHTML =
      (title ? `<h4>${title}</h4>` : '') + lines.map(({ text, arrow, km }) => `<p><i>${arrow ? ARROWS[arrow] : ''}</i><b>${text}</b><span>${km ? `${km} km` : ''}</span></p>`).join('');
  }
  if (boardTime <= 0) boardShown = null;
  boardPanel.style.display = boardShown ? 'block' : 'none';
}
/** The shift starts at the police post; `?trecho=dupla` starts it on that kind of road (simples, terceira, dupla, vicinal, terra). */
const START = ((): number => {
  const kinds: Record<string, RoadKind> = { simples: 'single', terceira: 'climb', dupla: 'dual', vicinal: 'vicinal', terra: 'dirt' };
  const kind = kinds[switches.get('trecho') ?? ''];
  const section = layout.sections.find((s) => s.kind === kind);
  return section ? Math.max(section.start, track.strand(section.start).first) + 120 : policeAt(track);
})();

const view = new TopDownCamera(canvas);

// --- the post's own ground: rooms built behind the building (O opens the works)

const base = new Base(scene, track, policeAt(track), 1);
const buildPanel = document.querySelector<HTMLDivElement>('#build')!;
base.patrol = () => patrolModel().root;

const catalog = new Catalog(base);
function showBuild(): void {
  catalog.render();
}

window.addEventListener(
  'keydown',
  (event) => {
    if (event.repeat) return;
    const here = onFoot ?? player;
    if (!base.building) {
      if (event.code !== 'KeyO') return;
      if (!base.near(here.x, here.z)) {
        note('Obras só no posto da PRB.');
        return;
      }
      if (!onFoot && player.speed > 1) {
        note('Pare a viatura para mexer nas obras.');
        return;
      }
      base.setBuilding(true);
      view.overview(true);
      showBuild();
      return;
    }
    if (catalog.key(event.code)) {
      event.stopImmediatePropagation();
      event.preventDefault();
      return;
    }
    const said = base.key(event.code);
    if (said === null) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if (said) note(said);
    if (!base.building) view.overview(false);
    showBuild();
  },
  { capture: true },
);
view.onLeftClick = () => {
  if (!base.building) {
    if (onFoot && armed && !WEAPONS[armed].automatic) fire();
    return;
  }
  const said = base.press(view.groundUnderCursor());
  if (said) note(said);
  showBuild();
};
view.onLeftUp = () => {
  if (!base.building) return;
  const said = base.release(view.groundUnderCursor());
  if (said) note(said);
  showBuild();
};

// --- guns: the revolver in the holster, the long guns from the post's armoury

let armed: WeaponKind | null = null;
const signedOut = new Set<WeaponKind>(['revolver']);
const loaded: Record<WeaponKind, number> = { revolver: 6, escopeta: 5, submetralhadora: 30, fuzil: 20 };
let gunWait = 0;
let reloading = 0;
/** Shots and hits at the range since the last report. */
const range = { shots: 0, hits: 0 };
const tracers: { line: THREE.Line; life: number }[] = [];
const tracerMaterial = onLand(new THREE.LineBasicMaterial({ color: '#ffe9a0', transparent: true }));

function draw(kind: WeaponKind): void {
  if (!onFoot) return;
  if (!signedOut.has(kind)) {
    note(`${WEAPONS[kind].name}: retire na sala de armas do posto (E lá dentro).`);
    return;
  }
  armed = armed === kind ? null : kind;
  onFoot.hold(armed ? gunModel(armed) : null, armed ? (WEAPONS[armed].twoHands ? 2 : 1) : 0);
  if (armed) note(`${WEAPONS[armed].name} na mão: ${loaded[armed]}/${WEAPONS[armed].rounds}. Clique atira.`);
}

function holster(): void {
  armed = null;
  onFoot?.hold(null, 0);
}

/** E inside the armoury: the long guns its racks hold are signed out at the armourer's counter. */
function armoury(): boolean {
  if (!onFoot) return false;
  const state = base.insideWith('armas', 'balcao', onFoot.x, onFoot.z);
  if (state === 'none') return false;
  if (state === 'door') return note('Sala de armas sem porta: o armeiro não chega nela (O, aba Passagens).'), true;
  if (state === 'item') return note('Sala de armas sem balcão: falta o armeiro (O, aba Equipamentos).'), true;
  const racks: [WeaponKind, 'rackEscopeta' | 'rackSubmetralhadora' | 'rackFuzil', string][] = [
    ['escopeta', 'rackEscopeta', 'escopeta (2)'],
    ['submetralhadora', 'rackSubmetralhadora', 'submetralhadora (3)'],
    ['fuzil', 'rackFuzil', 'FAL (4)'],
  ];
  const fresh = racks.filter(([gun, rack]) => base.items(rack) > 0 && !signedOut.has(gun));
  if (!fresh.length) {
    note(racks.some(([, rack]) => base.items(rack) > 0) ? 'Armeiro: já está com as armas assinadas.' : 'Armeiro: não tem armário de arma longa. Compre um (O, aba Equipamentos).');
    return true;
  }
  for (const [gun] of fresh) {
    signedOut.add(gun);
    loaded[gun] = WEAPONS[gun].rounds;
  }
  note(`Armeiro: assinado ${fresh.map(([, , name]) => name).join(', ')}. 1 é o revólver.`);
  return true;
}

/** Bullet marks on concrete and walls: a puff of dust and a dark chip that stays, the oldest go. */
const chips: THREE.Mesh[] = [];
const CHIP = new THREE.BoxGeometry(0.12, 0.12, 0.12);
const CHIP_MATERIAL = ps1Material('#3a3631');
function chip(x: number, y: number, z: number, dx: number, dz: number): void {
  effects.puff('dust', x - dx * 0.2, y, z - dz * 0.2, -dx * 0.6, -dz * 0.6, 0.6);
  audio?.crash(heard(), x, z, 0.25);
  const mark = new THREE.Mesh(CHIP, CHIP_MATERIAL);
  mark.position.set(x - dx * 0.05, y + (Math.random() - 0.5) * 0.3, z - dz * 0.05);
  mark.rotation.set(Math.random() * 3, Math.random() * 3, 0);
  scene.add(mark);
  chips.push(mark);
  if (chips.length > 120) chips.shift()?.removeFromParent();
}

/** What a shot along (dx, dz) from `from` meets first, out to `range`. */
interface ShotHit {
  reach: number;
  vehicle?: Vehicle;
  /** Where on the vehicle, in its own frame: across (+ left) and along (+ ahead). */
  local?: { x: number; z: number };
  person?: Walker;
  cow?: Cow;
  pump?: Collider;
  target?: boolean;
  /** Concrete, a trunk, a post wall: stops the shot and is only chipped. */
  solid?: boolean;
  /** Cones on the line: knocked flying, the shot goes on. */
  cones?: Piece[];
}
function castShot(from: { x: number; z: number }, dx: number, dz: number, range: number): ShotHit {
  const hit: ShotHit = { reach: range };
  const across = (x: number, z: number): { along: number; off: number } => ({
    along: (x - from.x) * dx + (z - from.z) * dz,
    off: Math.abs((x - from.x) * dz - (z - from.z) * dx),
  });
  const take = (along: number, radius: number, off: number): boolean => along > 0.3 && along < hit.reach && off < radius;
  for (const spot of base.targets) {
    const { along, off } = across(spot.x, spot.z);
    if (take(along, 0.35, off)) Object.assign(hit, { reach: along, target: true });
  }
  for (const person of walkers) {
    if (person.down) continue;
    const { along, off } = across(person.x, person.z);
    if (take(along, 0.32, off)) {
      for (const key of ['target', 'vehicle', 'cow', 'pump'] as const) delete hit[key];
      Object.assign(hit, { reach: along, person });
    }
  }
  for (const cow of cows) {
    if (cow.down) continue;
    const { along, off } = across(cow.x, cow.z);
    if (take(along, COW_RADIUS, off)) {
      for (const key of ['target', 'vehicle', 'person', 'pump'] as const) delete hit[key];
      Object.assign(hit, { reach: along, cow });
    }
  }
  for (const pump of stream.pumps) {
    if (!pump.alive) continue;
    const { along, off } = across(pump.x, pump.z);
    if (take(along, 0.7, off)) {
      for (const key of ['target', 'vehicle', 'person', 'cow'] as const) delete hit[key];
      Object.assign(hit, { reach: along, pump });
    }
  }
  // Vehicles as boxes, in each one's own frame.
  for (const v of allVehicles()) {
    if (v === player && playerAboard) continue;
    const [s, c] = [Math.sin(v.heading), Math.cos(v.heading)];
    const ox = (from.x - v.x) * c - (from.z - v.z) * s;
    const oz = (from.x - v.x) * s + (from.z - v.z) * c;
    const ux = dx * c - dz * s;
    const uz = dx * s + dz * c;
    const half = [v.halfWidth, v.model.length / 2];
    let enter = 0;
    let leave = hit.reach;
    let miss = false;
    for (const [o, u, h] of [[ox, ux, half[0]!], [oz, uz, half[1]!]] as const) {
      if (Math.abs(u) < 1e-6) {
        if (Math.abs(o) > h) miss = true;
        continue;
      }
      const t1 = (-h - o) / u;
      const t2 = (h - o) / u;
      enter = Math.max(enter, Math.min(t1, t2));
      leave = Math.min(leave, Math.max(t1, t2));
    }
    if (miss || enter > leave || enter < 0.3 || enter >= hit.reach) continue;
    for (const key of ['target', 'person', 'cow', 'pump'] as const) delete hit[key];
    Object.assign(hit, { reach: enter, vehicle: v, local: { x: ox + ux * enter, z: oz + uz * enter } });
  }
  // What stands in the way and does not move: pillars, trunks, lamp posts, bridge piers.
  for (const collider of stream.colliders()) {
    // Not the pumps (they burn, above) nor the guard-rail, which a shot goes over or through.
    if (!collider.alive || collider.mass !== Infinity || collider.radius < 0.25 || collider.ignites || collider.strength) continue;
    const { along, off } = across(collider.x, collider.z);
    if (take(along, collider.radius, off)) {
      for (const key of ['target', 'vehicle', 'person', 'cow', 'pump'] as const) delete hit[key];
      Object.assign(hit, { reach: along, solid: true });
    }
  }
  // The post's own walls.
  const wall = base.wallAlong(from, dx, dz, hit.reach);
  if (wall !== null && wall < hit.reach) {
    for (const key of ['target', 'vehicle', 'person', 'cow', 'pump'] as const) delete hit[key];
    Object.assign(hit, { reach: wall, solid: true });
  }
  // Cones up to where the shot stops.
  const cones = [...liveCones()].filter((cone) => {
    const { along, off } = across(cone.mesh.position.x, cone.mesh.position.z);
    return along > 0.3 && along < hit.reach && off < 0.3;
  });
  if (cones.length) hit.cones = cones;
  return hit;
}

/** How wide the shots go: the sights steady them, a knee more, walking less. */
function spreadNow(): number {
  if (!onFoot || !armed) return 0;
  let spread = WEAPONS[armed].spread * (onFoot.aiming ? 0.35 : 1.6);
  if (onFoot.crouch) spread *= 0.7;
  // Worn out, the hands shake.
  if (me.fatigue > 0.75) spread *= 1.4;
  if (onFoot.speed > 0.5) spread *= 1.5;
  // Held still, the aim settles to half as wide.
  spread *= 1.4 - steady * 0.7;
  return spread;
}

/** Who is hit, or shot at, does something about it. */
function shotAt(v: Vehicle, local: { x: number; z: number }, at: { x: number; z: number }): void {
  effects.puff('spark', at.x, 0.8, at.z);
  audio?.crash(heard(), at.x, at.z, 1.1);
  // A tyre: the hit lands by a wheel, low on the side.
  const wheel = v.model.wheels.findIndex((w) => !!w && Math.hypot(w.position.x - local.x, w.position.z - local.z) < 0.6);
  if (wheel >= 0 && !v.flat[wheel]) {
    v.flat[wheel] = true;
    const w = v.model.wheels[wheel]!;
    w.scale.set(1, 0.8, 0.8);
    w.position.y *= 0.8;
    if (wheel < 2) v.steerBias += w.position.x > 0 ? 0.04 : -0.04;
    effects.puff('dust', at.x, 0.4, at.z, 0, 0, 1.2);
  } else {
    const panes = [v.model.windscreen, ...v.model.windows].filter((pane): pane is THREE.Mesh => !!pane && pane.visible);
    if (panes.length && Math.random() < 0.35) shatter(v, panes[Math.floor(Math.random() * panes.length)]!, 8);
  }
  const driver = traffic.find((other) => other.vehicle === v);
  if (!driver || !driver.aboard || driver.patrol || driver.tow || driver.rescue || v.wrecked) return;
  // Shot at: some pull over and give up, the rest floor it.
  const stopped = driver.stop && driver.stop.phase !== 'leaving' && driver.stop.phase !== 'fleeing';
  if (driver.stop?.phase === 'fleeing') return;
  const papers = driver.stop?.papers ?? makePapers(v.model.kind);
  if (Math.random() < (stopped ? 0.35 : 0.45)) {
    driver.stop = { phase: 'fleeing', timer: 0, papers, checked: false };
    note('O motorista arrancou debaixo de tiro!');
  } else if (!stopped) {
    driver.stop = { phase: 'pulling', timer: 0, papers, checked: false, at: onFoot ? track.locate(onFoot.x, onFoot.z, v.trackIndex).index : undefined };
    note('Assustado, o motorista está encostando.');
  }
}

const shotPumps = new Set<Collider>();
/** Where the mouse points on the ground, on foot. */
let cursorAim: { x: number; z: number } | null = null;
/** The way a shot goes: from the muzzle to the mouse (the gun is in the right hand, off the body's line). */
function aimAngle(from: { x: number; z: number }): number {
  void from;
  // Always straight down the barrel; the body turns so the barrel meets the mouse.
  return onFoot ? onFoot.barrel() : 0;
}
function fire(): void {
  if (!onFoot || !armed || gunWait > 0 || reloading > 0) return;
  const spec = WEAPONS[armed];
  if (loaded[armed] <= 0) {
    reloading = spec.reload;
    audio?.click();
    return;
  }
  loaded[armed] -= 1;
  gunWait = spec.interval;
  onFoot.kick = 1;
  const from = onFoot.muzzle();
  audio?.gunshot(heard(), from.x, from.z, spec.loud, spec.pitch);
  effects.puff('spark', from.x, from.y, from.z, 0, 0, 1.4);
  const training = base.inside('tiro', onFoot.x, onFoot.z);
  const spread = spreadNow();
  let scored = false;
  for (let pellet = 0; pellet < spec.pellets; pellet += 1) {
    const angle = aimAngle(from) + (Math.random() + Math.random() - 1) * spread;
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    const hit = castShot(from, dx, dz, spec.range);
    const end = { x: from.x + dx * hit.reach, z: from.z + dz * hit.reach };
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(from.x, from.y, from.z), new THREE.Vector3(end.x, from.y, end.z)]), tracerMaterial);
    scene.add(line);
    tracers.push({ line, life: 0.06 });
    if (hit.target) scored = true;
    for (const cone of hit.cones ?? []) {
      // A cone takes the shot and goes flying; the shot carries on.
      debris.push(cone, dx * 14 + (Math.random() - 0.5) * 4, dz * 14 + (Math.random() - 0.5) * 4);
      effects.puff('dust', cone.mesh.position.x, 0.4, cone.mesh.position.z, 0, 0, 0.5);
    }
    if (hit.solid) chip(end.x, from.y, end.z, dx, dz);
    if (hit.vehicle && hit.local) shotAt(hit.vehicle, hit.local, end);
    if (hit.person && !hit.person.down) {
      const person = hit.person;
      person.down = true;
      person.shadow.removeFromParent();
      const velocity = new THREE.Vector3(dx * 1.5, 1.2, dz * 1.5);
      casualties.add(debris.launch(person.figure, velocity, 0.32, 70, true), 6, shirtOf(person.figure));
      victims += 1;
      note('Pessoa atingida! Chame a ambulância.');
    }
    if (hit.cow && !hit.cow.down) {
      hit.cow.down = true;
      debris.launch(hit.cow.mesh, new THREE.Vector3(dx, 1, dz), 0.55, COW_MASS);
    }
    if (hit.pump && !shotPumps.has(hit.pump)) {
      shotPumps.add(hit.pump);
      fires.push({ x: hit.pump.x, z: hit.pump.z, time: 0 });
      note('A bomba de combustível pegou fogo!');
    }
    if (!hit.vehicle && !hit.person && !hit.cow && !hit.target) effects.puff('dust', end.x, 0.2, end.z, 0, 0, 0.8);
  }
  // Whoever is about on foot runs from the shots.
  for (const person of walkers) {
    if (person.down || Math.hypot(person.x - from.x, person.z - from.z) > 40) continue;
    const away = Math.atan2(person.x - from.x, person.z - from.z);
    person.target = { x: person.x + Math.sin(away) * 18, z: person.z + Math.cos(away) * 18 };
    person.hurry = true;
  }
  if (training) {
    range.shots += 1;
    if (scored) range.hits += 1;
  }
  if (loaded[armed] <= 0) {
    reloading = spec.reload;
    audio?.click();
  }
}

/**
 * The sights (owner, 21/12, as in Foxhole): a thin line from the muzzle and a small dot where the
 * shot would land, no farther than the gun reaches. Round the dot, a small ring for how far the
 * shot may stray: wide at the hip and on the move, closing as the officer holds his aim still.
 * Over something the gun would hit, the dot turns red and names it.
 */
let steady = 0;
const sightLineMaterial = onLand(new THREE.LineBasicMaterial({ color: '#f4ecd0', transparent: true, opacity: 0.55, depthTest: false }));
const sightLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), sightLineMaterial);
sightLine.frustumCulled = false;
sightLine.renderOrder = 5;
const dotMaterial = onLand(new THREE.MeshBasicMaterial({ color: '#f4ecd0', depthTest: false }));
const ringMaterial = onLand(new THREE.MeshBasicMaterial({ color: '#f4ecd0', transparent: true, opacity: 0.7, depthTest: false, side: THREE.DoubleSide }));
const sightDot = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10).rotateX(-Math.PI / 2), dotMaterial);
const sightRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 24).rotateX(-Math.PI / 2), ringMaterial);
sightDot.renderOrder = 6;
sightRing.renderOrder = 5;
const sightTag = document.createElement('div');
sightTag.style.cssText = 'position:fixed;pointer-events:none;font:bold 13px monospace;color:#ffd8d0;background:rgba(40,8,6,0.8);padding:1px 5px;border-left:2px solid #ff3a2a;display:none;z-index:5';
document.body.appendChild(sightTag);

function hitName(hit: ShotHit): string | null {
  if (hit.vehicle) {
    const v = hit.vehicle;
    const kind = v === player ? 'viatura' : ({ patrol: 'viatura', hatch: 'compacto', sedan: 'sedã', van: 'perua', suv: 'utilitário', dually: 'caminhonete', truck: 'caminhão', bus: 'ônibus', moto: 'moto' } as const)[v.model.kind];
    const local = hit.local;
    const tyre = local && Math.abs(Math.abs(local.x) - v.halfWidth) < 0.45 && Math.abs(Math.abs(local.z) - v.halfLength * 0.62) < 0.6;
    return tyre ? `pneu do ${kind}` : kind;
  }
  if (hit.person) return hit.person.down ? 'pessoa caída' : 'pessoa';
  if (hit.cow) return 'vaca';
  if (hit.target) return 'alvo';
  if (hit.pump) return 'bomba de combustível';
  if (hit.solid) return 'cobertura';
  if (hit.cones?.length) return 'cone';
  return null;
}

/**
 * On foot with no gun out (owner, 21/12): a faint dotted line from the officer's feet to the
 * mouse and a small chevron there, the way he will face and walk. It fades when the mouse and
 * the officer are both still. Over something to use, the end becomes a ring that names it.
 */
const guideMaterial = onLand(new THREE.LineDashedMaterial({ color: '#e8e2d0', dashSize: 0.35, gapSize: 0.3, transparent: true, opacity: 0.45, depthTest: false }));
const guideLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), guideMaterial);
guideLine.frustumCulled = false;
guideLine.renderOrder = 5;
const chevronShape = new THREE.Shape([new THREE.Vector2(-0.28, -0.12), new THREE.Vector2(0, 0.2), new THREE.Vector2(0.28, -0.12), new THREE.Vector2(0.28, -0.24), new THREE.Vector2(0, 0.06), new THREE.Vector2(-0.28, -0.24)]);
const guideTipMaterial = onLand(new THREE.MeshBasicMaterial({ color: '#e8e2d0', transparent: true, opacity: 0.6, depthTest: false, side: THREE.DoubleSide }));
const guideChevron = new THREE.Mesh(new THREE.ShapeGeometry(chevronShape).scale(1.8, 1.8, 1).rotateX(-Math.PI / 2), guideTipMaterial);
const guideRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 20).rotateX(-Math.PI / 2), guideTipMaterial);
guideChevron.renderOrder = guideRing.renderOrder = 6;
const guideTag = document.createElement('div');
guideTag.style.cssText = 'position:fixed;pointer-events:none;font:bold 12px monospace;color:#f2efe6;background:rgba(20,22,18,0.75);padding:1px 5px;border-left:2px solid #c9a33c;display:none;z-index:5';
document.body.appendChild(guideTag);
let guideIdle = 0;
let guideLast = { x: 0, z: 0 };
let guideFade = 0;

/** Something the officer can use, near a point on the ground: its name and its key. */
function usableAt(x: number, z: number): string | null {
  const tow = towUse(x, z);
  if (tow) return tow;
  for (const v of [player, ...parked]) {
    if (v.rolledOver) continue;
    const door = doorOf(v);
    if (Math.hypot(x - door.x, z - door.z) < 1.6) return `${carName(v)} (F)`;
  }
  if (casualties.nearestNeedingAid(x, z, 1.4)) return 'vítima: segure E';
  for (const driver of traffic) {
    if (driver.stop?.phase !== 'stopped' || driver.stop.checked) continue;
    const door = doorOf(driver.vehicle);
    if (Math.hypot(x - door.x, z - door.z) < 1.6) return 'motorista: documentos (E)';
  }
  const rooms: [Parameters<typeof base.within>[0], string][] = [
    ['armas', 'sala de armas (E)'],
    ['alojamento', 'alojamento: dormir (E)'],
    ['refeitorio', 'refeitório: comer (E)'],
    ['garagem', gameMode === 'campanha' && !wreckerOwned ? `garagem: comprar a JC 20 guincho, Cr$ ${WRECKER_COST} mil (E)` : ''],
  ];
  for (const [kind, name] of rooms) if (name && base.within(kind, x, z)) return name;
  return null;
}

function walkGuide(dt: number): void {
  const on = !!onFoot && !onFoot.down && !armed && !base.building && !!cursorAim && !papersOpen;
  if (!on || !onFoot || !cursorAim) {
    guideLine.visible = guideChevron.visible = guideRing.visible = false;
    guideTag.style.display = 'none';
    return;
  }
  if (!guideLine.parent) scene.add(guideLine, guideChevron, guideRing);
  // Still mouse and still officer: after two seconds it fades away; any move brings it back.
  const moved = Math.hypot(cursorAim.x - guideLast.x, cursorAim.z - guideLast.z) > 0.05 || onFoot.speed > 0.2;
  guideLast = { x: cursorAim.x, z: cursorAim.z };
  guideIdle = moved ? 0 : guideIdle + dt;
  guideFade += ((guideIdle > 2 ? 0 : 1) - guideFade) * Math.min(1, dt * (guideIdle > 2 ? 2 : 10));
  const ground = onFoot.height + 0.06;
  const from = new THREE.Vector3(onFoot.x, ground, onFoot.z);
  const to = new THREE.Vector3(cursorAim.x, ground, cursorAim.z);
  const length = from.distanceTo(to);
  const use = usableAt(cursorAim.x, cursorAim.z);
  // The line stops at the ring or the chevron.
  const stop = length > 0.6 ? to.clone().sub(from).multiplyScalar((length - 0.45) / length).add(from) : from.clone();
  guideLine.geometry.setFromPoints([from, stop]);
  guideLine.computeLineDistances();
  guideMaterial.opacity = 0.45 * guideFade;
  guideTipMaterial.opacity = 0.6 * guideFade;
  guideLine.visible = guideFade > 0.02 && length > 0.6;
  guideChevron.visible = guideLine.visible && !use;
  guideRing.visible = guideFade > 0.02 && !!use;
  guideChevron.position.copy(to);
  guideChevron.rotation.y = Math.atan2(to.x - from.x, to.z - from.z) + Math.PI;
  guideRing.position.copy(to);
  if (use && guideFade > 0.3) {
    const screen = to.clone().project(view.camera);
    guideTag.textContent = use;
    guideTag.style.left = `${((screen.x + 1) / 2) * innerWidth + 14}px`;
    guideTag.style.top = `${((1 - screen.y) / 2) * innerHeight - 18}px`;
    guideTag.style.display = 'block';
  } else guideTag.style.display = 'none';
}

function sights(dt: number): void {
  const on = !!onFoot && !!armed && !base.building && !!cursorAim;
  sightLine.visible = sightDot.visible = sightRing.visible = on;
  if (!on || !onFoot || !armed || !cursorAim) {
    sightTag.style.display = 'none';
    steady = 0;
    return;
  }
  if (!sightLine.parent) scene.add(sightLine, sightDot, sightRing);
  // Held still and aimed, the hands settle; a shot or a step unsettles them.
  steady = onFoot.aiming && onFoot.speed < 0.5 && onFoot.kick < 0.2 ? Math.min(1, steady + dt * 1.4) : Math.max(0, steady - dt * 4);
  const from = onFoot.muzzle();
  const angle = aimAngle(from);
  const dx = Math.sin(angle);
  const dz = Math.cos(angle);
  const wanted = Math.hypot(cursorAim.x - from.x, cursorAim.z - from.z);
  const hit = castShot(from, dx, dz, wanted + 1.2);
  const name = hitName(hit);
  const reach = name && hit.reach < wanted + 1.2 ? hit.reach : wanted;
  const end = new THREE.Vector3(from.x + dx * reach, from.y, from.z + dz * reach);
  const position = sightLine.geometry.getAttribute('position') as THREE.BufferAttribute;
  position.setXYZ(0, from.x, from.y, from.z);
  position.setXYZ(1, end.x, end.y, end.z);
  position.needsUpdate = true;
  const ground = onFoot.height + 0.04;
  sightDot.position.set(end.x, name ? end.y : ground, end.z);
  sightRing.position.set(end.x, name ? end.y : ground, end.z);
  const colour = name ? '#ff3a2a' : '#f4ecd0';
  dotMaterial.color.set(colour);
  ringMaterial.color.set(colour);
  sightLineMaterial.color.set(colour);
  sightLineMaterial.opacity = onFoot.aiming ? 0.6 : 0.22;
  // The ring: how wide the shots may land at that distance.
  sightRing.scale.setScalar(Math.max(0.18, spreadNow() * reach));
  sightDot.scale.setScalar(Math.max(1, view.reach * 0.8));
  if (name && onFoot.aiming) {
    const screen = end.clone().project(view.camera);
    sightTag.textContent = name;
    sightTag.style.left = `${((screen.x + 1) / 2) * innerWidth + 12}px`;
    sightTag.style.top = `${((1 - screen.y) / 2) * innerHeight - 18}px`;
    sightTag.style.display = 'block';
  } else sightTag.style.display = 'none';
}

/** Where the camera looks on foot: towards the mark, more when aiming, so a far shot is seen. */
function footFocus(): THREE.Vector3 {
  const at = onFoot!.figure.position.clone().setY(0);
  if (!armed || !cursorAim) return at;
  const lean = onFoot!.aiming ? 0.45 : 0.2;
  return at.set(at.x + (cursorAim.x - at.x) * lean, 0, at.z + (cursorAim.z - at.z) * lean);
}

// --- life at the post: tiredness and morale, the dormitory and the mess hall, the garage's spares

/** Seconds each wrecked patrol has been out, waiting for a spare from the garage. */
const outFor = new Map<Patrol, number>();
let seenVictims = 0;
let tiredWarned = false;
let postOpen = false;

function crewNow(): Officer[] {
  return [me, ...patrols.map((patrol) => patrol.officer)];
}

function postLife(dt: number): void {
  const hours = dt * HOURS_PER_SECOND;
  // A mess hall keeps spirits up only with a stove and tables; lockers in the dormitory help.
  const mess = base.items('fogao') > 0 && base.items('mesa') > 0;
  for (const officer of crewNow()) {
    // A twelve-hour shift wears an officer out.
    officer.fatigue = Math.min(1, officer.fatigue + hours / 12);
    // With a mess hall the crew keeps its spirits; without, they sag.
    const toward = (mess ? 0.7 : 0.4) + Math.min(0.1, base.items('armario') * 0.03);
    officer.morale += Math.sign(toward - officer.morale) * Math.min(Math.abs(toward - officer.morale), hours * 0.03);
  }
  // Someone hurt on the roads weighs on everybody.
  if (victims > seenVictims) {
    for (const officer of crewNow()) officer.morale = Math.max(0, officer.morale - 0.08 * (victims - seenVictims));
    seenVictims = victims;
  }
  if (me.fatigue > 0.8 && !tiredWarned) {
    tiredWarned = true;
    note(base.count('alojamento') ? `${me.rank} ${me.name}, você está exausto: durma no alojamento do posto (E lá dentro).` : `${me.rank} ${me.name}, você está exausto. Um alojamento no posto resolveria (O, obras).`);
  }
  if (me.fatigue < 0.5) tiredWarned = false;
  // A patrol whose car was wrecked comes back on the road in a spare from the garage.
  for (const patrol of patrols) {
    if (!patrol.out) {
      outFor.delete(patrol);
      continue;
    }
    const waited = (outFor.get(patrol) ?? 0) + dt;
    outFor.set(patrol, waited);
    if (waited < 45 || !base.takeSpare()) continue;
    outFor.delete(patrol);
    patrol.out = false;
    patrol.job = null;
    patrol.driver = null;
    patrol.index = policeAt(track);
    note(`${callSign(patrol.officer)}: de volta ao serviço com a viatura reserva da garagem.`, true);
  }
  if (postOpen) showPost();
}

/** E in the dormitory: two hours' sleep; in the mess hall: a meal. */
function postRooms(): boolean {
  if (!onFoot) return false;
  const bed = base.insideWith('alojamento', 'beliche', onFoot.x, onFoot.z);
  if (bed === 'door' || bed === 'item') {
    note(bed === 'door' ? 'Alojamento sem porta: ninguém usa.' : 'Alojamento sem beliche: não tem onde dormir.');
    return true;
  }
  if (bed === 'ok') {
    if (me.fatigue < 0.2) {
      note('Alojamento: você não está com sono.');
      return true;
    }
    sky.hour = (sky.hour + 2) % 24;
    me.fatigue = 0;
    note(`Alojamento: duas horas de sono. São ${sky.clock}.`);
    return true;
  }
  const stove = base.insideWith('refeitorio', 'fogao', onFoot.x, onFoot.z);
  if (stove === 'door' || stove === 'item') {
    note(stove === 'door' ? 'Refeitório sem porta: ninguém usa.' : 'Refeitório sem fogão: não sai refeição.');
    return true;
  }
  if (stove === 'ok') {
    sky.hour = (sky.hour + 0.5) % 24;
    me.morale = Math.min(1, me.morale + 0.25 + (base.items('geladeira') ? 0.1 : 0));
    me.fatigue = Math.max(0, me.fatigue - 0.1);
    note('Refeitório: um PF e um café. O moral sobe.');
    return true;
  }
  return false;
}

function bar(value: number): string {
  const full = Math.round(Math.max(0, Math.min(1, value)) * 10);
  return '█'.repeat(full) + '·'.repeat(10 - full);
}

/** P: the post at a glance. */
function showPost(): void {
  buildPanel.style.display = postOpen ? 'block' : 'none';
  if (!postOpen) return;
  const where = (patrol: Patrol | null): string => (!patrol ? 'com você' : patrol.out ? (base.spares ? 'esperando a reserva' : 'sem viatura') : patrol.job ? 'em ocorrência' : 'patrulhando');
  const rows = [[me, null] as const, ...patrols.map((patrol) => [patrol.officer, patrol] as const)].map(
    ([officer, patrol]) => `${callSign(officer).padEnd(11)} ${(officer.rank + ' ' + officer.name).padEnd(13)} cansaço ${bar(officer.fatigue)}  moral ${bar(officer.morale)}  ${where(patrol)}`,
  );
  const rooms = ORDER.filter((kind) => base.count(kind)).map((kind) => `${ROOMS[kind].name}${base.count(kind) > 1 ? ' ×' + base.count(kind) : ''}`);
  buildPanel.textContent = [
    `POSTO · ${sky.clock} · verba Cr$ ${base.budget} mil`,
    '',
    ...rows,
    '',
    `Cômodos: ${rooms.length ? rooms.join(', ') : 'nenhum (O abre as obras)'}`,
    `Viaturas reserva na garagem: ${base.spares} · no pátio de apreensão: ${base.impounded}`,
    '',
    'Alojamento: E dentro dorme 2 h · Refeitório: E dentro come · P fecha',
  ].join('\n');
}

window.addEventListener('keydown', (event) => {
  if (event.code !== 'KeyP' || event.repeat || papersOpen || base.building) return;
  postOpen = !postOpen;
  showPost();
});

/** Stopped inside the workshop, the patrol is put right: a fresh one, the same fuel. */
let mending = 0;
let liftWarned = false;
function workshop(dt: number): void {
  const v = player;
  if (!playerAboard || onFoot || v.speed > 0.3 || !base.within('oficina', v.x, v.z)) {
    mending = 0;
    return;
  }
  if (!base.onLift(v.x, v.z)) {
    mending = 0;
    if (!liftWarned && (v.wrecked || v.model.parts.some((part) => part.hp <= 0))) {
      note(base.items('elevador') ? 'Mecânico: pare em cima do elevador.' : 'Mecânico: sem elevador não dá (O, aba Equipamentos).');
      liftWarned = true;
    }
    return;
  }
  liftWarned = false;
  const hurt = v.wrecked || v.model.parts.some((part) => part.hp <= 0) || v.burning;
  if (!hurt && mending === 0) return;
  if (mending === 0) {
    if (base.budget < 20) {
      note('Mecânico: o conserto sai Cr$ 20 mil, e a verba não dá.');
      mending = -1;
      return;
    }
    note(base.items('bancada') ? 'Mecânico: com a bancada, uns cinco segundos.' : 'Mecânico: deixa comigo, uns dez segundos.');
  }
  if (mending < 0) return;
  mending += dt;
  if (mending < (base.items('bancada') ? 5 : 10)) return;
  mending = 0;
  base.budget -= 20;
  const fresh = rebuilt(v);
  scene.add(fresh.model.root);
  fresh.place(v.x, v.z, v.heading, 0);
  fresh.trackIndex = v.trackIndex;
  fresh.fuel = v.fuel;
  v.model.root.removeFromParent();
  player = fresh;
  sirenLight.removeFromParent();
  headlight.removeFromParent();
  headlight.target.removeFromParent();
  sirenLight.position.set(0, player.model.roof + 0.4, 0);
  headlight.position.set(0, 0.9, player.model.length / 2);
  headlight.target.position.set(0, 0, player.model.length / 2 + 14);
  player.model.chassis.add(sirenLight, headlight, headlight.target);
  glass.clear();
  note(`Mecânico: pronta, como nova. Verba: Cr$ ${base.budget} mil.`);
}

function guns(dt: number): void {
  gunWait = Math.max(0, gunWait - dt);
  for (const tracer of tracers) {
    tracer.life -= dt;
    if (tracer.life <= 0) {
      scene.remove(tracer.line);
      tracer.line.geometry.dispose();
    }
  }
  for (let n = tracers.length - 1; n >= 0; n -= 1) if (tracers[n]!.life <= 0) tracers.splice(n, 1);
  if (reloading > 0) {
    reloading -= dt;
    if (reloading <= 0 && armed) {
      loaded[armed] = WEAPONS[armed].rounds;
      if (range.shots) {
        note(`Galeria: ${range.hits} de ${range.shots} no alvo.`);
        range.shots = 0;
        range.hits = 0;
      } else note(`${WEAPONS[armed].name} ${armed === 'revolver' ? 'recarregado' : 'recarregada'}.`);
    }
  }
  if (onFoot) onFoot.aiming = !!armed && view.aimHeld && !base.building;
  view.zoomKey = !onFoot;
  // Aiming a gun that reaches far, the camera backs off to show where it reaches.
  view.reach = onFoot && armed && onFoot.aiming && !base.building ? Math.max(1, 0.75 + WEAPONS[armed].range / 45) : 1;
  sights(dt);
  walkGuide(dt);
  if (onFoot && armed && WEAPONS[armed].automatic && view.held && !base.building) fire();
}

window.addEventListener('keydown', (event) => {
  if (event.repeat || base.building || !onFoot) return;
  if (event.code === 'KeyC') {
    onFoot.crouch = !onFoot.crouch;
    return;
  }
  const pick = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(event.code);
  if (pick >= 0) draw(ARMS[pick]!);
});
const debris = new Debris(scene);
const effects = new Effects(scene);
const casualties = new Victims(scene, debris, labelLayer);
// A door or a hood sliding fast on the asphalt throws sparks.
debris.onScrape = (x, z, vx, vz) => effects.puff('spark', x, 0.1, z, vx * 0.3, vz * 0.3);
/** A bit of glass on the road, shared by every shard. */
const SHARD = new THREE.BoxGeometry(0.07, 0.012, 0.05);
const SHARD_MATERIAL = ps1Material('#7a96a6');

/** Lines of the internal picture (Options: 240 to 480; INTERNAL_HEIGHT by default). */
let internalHeight = INTERNAL_HEIGHT;
function resize(): void {
  const aspect = window.innerWidth / window.innerHeight;
  const width = Math.round(internalHeight * aspect);
  renderer.setSize(width, internalHeight, false);
  setSnapResolution(width, internalHeight);
  view.setAspect(aspect);
}
window.addEventListener('resize', resize);
resize();

// --- roadside: built around the player as it moves (world/stream.ts)

const { buckets } = stream;
const broken: { collider: Collider; mesh: THREE.InstancedMesh; instance: number; matrix: THREE.Matrix4 }[] = [];

// --- input

const keys = new Set<string>();
// While the papers are open, the panel has the keyboard (R there is "reter", not start over).
window.addEventListener('keydown', (event) => {
  if (!papersOpen) keys.add(event.code);
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
const down = (...codes: string[]): boolean => codes.some((code) => keys.has(code));

// --- vehicles

interface Kind {
  name: string;
  model: VehicleKind;
  spec: VehicleSpec;
  colors: readonly string[];
  /** Second colour per vehicle: two-tone roof, bus stripe, rider's shirt. */
  accents?: readonly string[];
  cruise: number;
}

const KINDS: readonly Kind[] = [
  { name: 'compacto', model: 'hatch', spec: CAR, colors: ['#a8442f', '#c9a33c', '#d0cfc4', '#2f5d8a', '#3d6b4a'], cruise: 24 },
  { name: 'sedã', model: 'sedan', spec: { ...CAR, mass: 1250, torque: 175 }, colors: ['#3d3d3d', '#7a4a6a', '#5a6a7a', '#8a6a3f'], cruise: 27 },
  {
    name: 'perua',
    model: 'van',
    spec: { ...CAR, mass: 1300, cgHeight: 0.85, torque: 110, drag: 1.1 },
    colors: ['#6a8ab0', '#c94a3a', '#5a7a4a'],
    accents: ['#f2efe6'],
    cruise: 21,
  },
  { name: 'caminhão', model: 'truck', spec: TRUCK, colors: ['#c23b2e', '#2f5d8a', '#d8b23a', '#e9e4d4'], cruise: 17 },
  { name: 'ônibus', model: 'bus', spec: BUS, colors: ['#e9e4d4', '#d8b23a'], accents: ['#2a5aa8', '#c23b2e'], cruise: 22 },
  { name: 'moto', model: 'moto', spec: MOTO, colors: ['#c23b2e', '#2a2a2a', '#2a5aa8'], accents: ['#f2d24a', '#e9e4d4', '#e85a3a'], cruise: 21 },
  { name: 'utilitário', model: 'suv', spec: { ...PATROL_UTILITY, mass: 1950, cgHeight: 0.8, torque: 300, drag: 1.0 }, colors: ['#e9e4d4', '#7a2a24', '#3a4a3a', '#2f3f5a'], cruise: 23 },
];

/** The mix on the road, by slot: mostly cars, some trucks, a bus, motorcycles, large utilities. */
const MIX = [0, 1, 3, 0, 5, 2, 1, 3, 6, 4, 1, 5, 0, 3, 2, 6] as const;

interface Driver {
  vehicle: Vehicle;
  /** +1 runs with the road's samples (right lane), -1 against them (left lane). */
  direction: 1 | -1;
  cruise: number;
  /** Still at the wheel; false once thrown out or climbed out. */
  aboard: boolean;
  /** Seconds the wreck has stood still with the driver inside. */
  still: number;
  /** Off the map, waiting for its spot at the start of the stretch to clear. */
  waiting: boolean;
  /** Set on the ambulance: what it is doing for the casualties. */
  rescue?: Rescue;
  /** Ordered to stop by the patrol: pulling over, stopped, back on its way, or running. */
  stop?: Stop;
  /** Set on the tow truck: the wreck it came for. */
  tow?: Tow;
  /** Let through a closed lane: passing the closure in the other lane. */
  detour?: boolean;
  /** Held at a checkpoint: parked, empty, waiting for the tow truck. */
  held?: boolean;
  /** Where across the road it is steering to (lateral, m), for its indicators. */
  lane?: number;
  /** That is the middle of its own lane. */
  atHome?: boolean;
  /** With two lanes its way: in the inner one, to overtake. */
  inner?: boolean;
  /** The lateral it is steering for now, on its way to `lane`. */
  aim?: number;
  /** When it last changed lanes (clock time). */
  changed?: number;
  /** The turn it means to take at the junction ahead, or is taking. */
  turn?: Turn;
  /** The junction it already decided to drive by. */
  passed?: Meet;
  /** The road it is on (its first sample): a change without a turn means it was knocked there. */
  road?: number;
  /** Part of a call from the Central: stays on the map however far the patrol is. */
  call?: boolean;
  /** Broken down on the shoulder, hazards on, waiting for help. */
  breakdown?: boolean;
  /** Another of the post's patrols, driven by its officer. */
  patrol?: Patrol;
  /** Seconds stood behind something that will not move (a patrol car, a wreck) in its lane. */
  stuckFor?: number;
  /** Going round it: signalling, waiting for a gap, then by it slowly in the other lane. */
  goingRound?: Vehicle;
  /** Seconds pressed against what it goes round: then it backs off a little. */
  backFor?: number;
}

/** The tow truck's errand: pass the wreck, stop ahead of it, winch it onto the bed, go. */
interface Tow {
  phase: 'coming' | 'stopped' | 'leaving';
  target: Driver | null;
  timer: number;
  /** The wreck's model, on its way up the bed, and where it started. */
  load: THREE.Object3D | null;
  from: { position: THREE.Vector3; quaternion: THREE.Quaternion } | null;
  /**
   * The driver on foot (owner, 21/12): out of the cab, to the back for the cable, across to
   * the wreck with it, a moment crouched at the hook, aside while it winches, back in.
   */
  operator: Walker | null;
  step: 'out' | 'cable' | 'hook' | 'winch' | 'back' | null;
  /** The winch cable, from the back of the bed to his hands or the wreck's hook. */
  cable: THREE.Line | null;
  /** Where the hook sits on the wreck, in the wreck's own frame. */
  hook: THREE.Vector3 | null;
  /** Seconds waiting for the driver to reach the controls at the back. */
  wait: number;
}

interface Stop {
  phase: 'pulling' | 'stopped' | 'leaving' | 'fleeing';
  /** Seconds in this phase. */
  timer: number;
  papers: Papers;
  /** Already checked: the officer has seen the papers. */
  checked: boolean;
  /** Where to stop (a road sample): beside the officer who signalled, on foot. */
  at?: number;
}

/** The ambulance's errand: drive to each casualty, stop, send the medics, take them. */
interface Rescue {
  phase: 'coming' | 'stopped' | 'leaving';
  target: Victim | null;
  medics: Walker[];
  /** Seconds the medics have spent with the casualty. */
  timer: number;
  /** The light bar's two halves. */
  lights: THREE.Mesh[];
  /** The stretcher the medics carry, with the casualty on it once they have them. */
  stretcher: THREE.Group | null;
  loaded: boolean;
  /**
   * The medics at the casualty: 'to' carrying the empty stretcher, 'work' kneeling with it set
   * down beside them, 'lift' back at its handles, 'back' carrying it to the ambulance.
   */
  step: 'to' | 'work' | 'lift' | 'back';
  /** Where the stretcher is set down (beside the casualty) and which way it lies. */
  spot: { x: number; z: number; ax: number; az: number };
  /** Seconds a medic has tried to reach a spot something keeps them off (a car, a wreck). */
  stall: number;
}

const TRAFFIC = 30;
let player: Vehicle;
let playerAboard = true;
/** The driver's seat belt: put it on before driving off (B); getting out takes it off. */
let belted = false;
let traffic: Driver[] = [];
let victims = 0;
/** The officer on foot, when the player got out of the patrol (F). */
let onFoot: Walker | null = null;
/** Drivers who climbed out of their wrecks. */
let walkers: Walker[] = [];
/** Arrested drivers walking to the patrol's back seat. */
let prisoners: Walker[] = [];
/** The giroflex (Q). */
let siren = false;
/**
 * Two speeds (owner's proposal, 21/12): slow for getting somewhere (deslocamento), fast
 * for a pursuit. T steps off, slow, fast, off; traffic gives way to either.
 */
let sirenFast = false;
function cycleSiren(): void {
  if (!player.model.beacons.length) {
    note('A JC 20 é carro civil: não tem giroflex.');
    return;
  }
  if (!siren) {
    siren = true;
    sirenFast = false;
  } else if (!sirenFast) sirenFast = true;
  else {
    siren = false;
    sirenFast = false;
  }
}
const sirenLight = new THREE.PointLight('#ff2a1a', 0, 26, 1.2);
/** The patrol's headlights, the one real light ahead (the others are pools on the ground). */
const headlight = new THREE.SpotLight('#fff1c8', 0, 48, 0.55, 0.6, 1.1);

function patrolModel(): CarModel {
  // The PRB's navy (docs/referencias: the owner's photo of a patrol utility).
  return buildCar({ kind: 'patrol', color: '#22305a' });
}

/** The post's civilian pickup, the JC 20: beige, after the owner's photo. A heavy diesel, rear-wheel drive. */
const DUALLY: VehicleSpec = { ...PATROL_UTILITY, mass: 2350, cgHeight: 0.86, torque: 330, drag: 1.05, frontDrive: 0, grip: 1.0 };
function duallyModel(): CarModel {
  return buildCar({ kind: 'dually', color: '#e3d6b4' });
}
/** The JC 20 as the post's wrecker (owner, 21/12): PRB colours, a boom and an underlift. */
function wreckerModel(): CarModel {
  return buildCar({ kind: 'dually', color: '#22305a', tow: true });
}
function isWrecker(v: Vehicle | null | undefined): boolean {
  return !!v?.model.root.userData.lift;
}
/** What the officer calls it. */
function carName(v: Vehicle): string {
  return isWrecker(v) ? 'JC 20 guincho' : v.model.kind === 'dually' ? 'JC 20' : 'viatura';
}
/** A new vehicle like this one (the workshop's repair): the same kind and spec. */
function rebuilt(v: Vehicle): Vehicle {
  if (isWrecker(v)) return new Vehicle(wreckerModel(), DUALLY);
  return v.model.kind === 'dually' ? new Vehicle(duallyModel(), DUALLY) : new Vehicle(patrolModel(), PATROL_UTILITY);
}

/**
 * Free play or the campaign (owner, 21/12): free play opens with the post fully built, the
 * JC 20 and the JC 20 guincho in the yard; the campaign with neither, and the wrecker is bought
 * (at the garage, E).
 */
type GameMode = 'campanha' | 'livre';
let gameMode: GameMode = 'campanha';
/** The campaign's wrecker, once bought. */
let wreckerOwned = false;
const WRECKER_COST = 180;

/**
 * The vehicles the player is not driving, parked: the JC 20 in the yard of the post (owner,
 * 21/12: no one's car for now; whoever gets in drives it), the JC 20 guincho, and whichever
 * car was left for one of them.
 */
let parked: Vehicle[] = [];

function parkAt(car: Vehicle, back: number): void {
  scene.add(car.model.root);
  const index = track.along(policeAt(track), -back, 40);
  const at = track.offset(index, layout.edge(index, 1) + 9);
  car.place(at.x, at.z, track.heading(index), 0);
  car.trackIndex = index;
  car.fuel = car.tank * 0.6;
  car.brake = 1;
  car.handbrake = 1;
  parked.push(car);
}

function spawnParked(): void {
  for (const car of parked) car.model.root.removeFromParent();
  parked = [];
  const inYard = [player, ...parked];
  if (gameMode === 'livre' && !inYard.some((v) => v.model.kind === 'dually' && !isWrecker(v))) parkAt(new Vehicle(duallyModel(), DUALLY), 14);
  if ((gameMode === 'livre' || wreckerOwned) && !isWrecker(player)) parkAt(new Vehicle(wreckerModel(), DUALLY), 30);
}

/** Into another car (`left`, parked): the lights move over, the one left behind stays parked with the brake on. */
function swapCar(left: Vehicle): void {
  parked = parked.map((car) => (car === left ? player : car));
  player.throttle = 0;
  player.brake = 1;
  player.handbrake = 1;
  player = left;
  player.handbrake = 0;
  player.brake = 0;
  siren = false;
  sirenFast = false;
  belted = false;
  playerIndicator = null;
  sirenLight.removeFromParent();
  headlight.removeFromParent();
  headlight.target.removeFromParent();
  sirenLight.position.set(0, player.model.roof + 0.4, 0);
  headlight.position.set(0, 0.9, player.model.length / 2);
  headlight.target.position.set(0, 0, player.model.length / 2 + 14);
  player.model.chassis.add(sirenLight, headlight, headlight.target);
  glass.clear();
  view.settle(player.heading);
  note(
    isWrecker(player)
      ? 'Na JC 20 guincho: ré até o carro, desça e pegue o cabo atrás (E).'
      : player.model.kind === 'dually'
        ? 'Na JC 20 do posto: carro civil, sem rádio da frota nem giroflex.'
        : 'De volta à viatura.',
  );
}

function spawnPlayer(): Vehicle {
  const vehicle = new Vehicle(patrolModel(), PATROL_UTILITY);
  scene.add(vehicle.model.root);
  sirenLight.position.set(0, vehicle.model.roof + 0.4, 0);
  vehicle.model.chassis.add(sirenLight);
  headlight.position.set(0, 0.9, vehicle.model.length / 2);
  headlight.target.position.set(0, 0, vehicle.model.length / 2 + 14);
  vehicle.model.chassis.add(headlight, headlight.target);
  const index = START;
  // In the yard of the post, or in the lane.
  const inYard = index === policeAt(track);
  const at = track.offset(index, inYard ? layout.edge(index, 1) + 9 : layout.home(index, 1));
  vehicle.place(at.x, at.z, track.heading(index));
  vehicle.trackIndex = index;
  view.settle(vehicle.heading);
  // The shift starts with what the last one left in the tank.
  vehicle.fuel = vehicle.tank * 0.45;
  return vehicle;
}

function spawnDriver(slot: number): Driver {
  const kind = KINDS[MIX[slot % MIX.length] ?? 0] ?? KINDS[0]!;
  const color = kind.colors[slot % kind.colors.length] ?? '#888888';
  const accent = kind.accents?.[slot % kind.accents.length];
  const vehicle = new Vehicle(buildCar({ kind: kind.model, color, accent }), kind.spec);
  scene.add(vehicle.model.root);
  const driver: Driver = { vehicle, direction: 1, cruise: kind.cruise * (0.9 + (slot % 4) * 0.06), aboard: true, still: 0, waiting: false };
  park(driver);
  return driver;
}

/** Off the map, out of sight, until there is a place for it on the roads near the player. */
function park(driver: Driver): void {
  driver.waiting = true;
  driver.inner = false;
  driver.aim = undefined;
  driver.stop = undefined;
  driver.turn = undefined;
  driver.passed = undefined;
  driver.detour = undefined;
  driver.vehicle.place(-5000, -5000, 0, 0);
  driver.vehicle.model.root.visible = false;
}

/** Vehicles per km on each kind of road, both ways. */
const DENSITY: Record<RoadKind, number> = { dual: 10, climb: 7, single: 7, vicinal: 3.5, dirt: 2 };
/** Traffic lives within this distance of the player; past GONE it is taken off. */
const AROUND = 700;
const GONE = 850;
/** Road samples in that circle, one every NEARBY metres, and how many vehicles they carry. */
let nearby: number[] = [];
let carried = 0;
let nearbyTimer = 0;
const NEARBY = 20;

function surveyRoads(dt: number): void {
  nearbyTimer -= dt;
  if (nearbyTimer > 0) return;
  nearbyTimer = 1;
  const here = onFoot ?? player;
  nearby = track.samplesNear(here.x, here.z, AROUND, NEARBY).filter((index) => {
    const { first, last, closed } = track.strand(index);
    return closed || (index > first + 70 && index < last - 70);
  });
  carried = Math.min(TRAFFIC, nearby.reduce((sum, index) => sum + (DENSITY[layout.kind(index)] * NEARBY) / 1000, 0));
}

/** Puts a parked vehicle on a road near the player, no nearer than `nearest`, if a spot is free. */
function enter(driver: Driver, nearest: number): void {
  if (!nearby.length || traffic.filter((other) => !other.waiting && !other.rescue && !other.tow).length >= carried) return;
  const index = nearby[Math.floor(Math.random() * nearby.length)]!;
  const kind = layout.kind(index);
  const v = driver.vehicle;
  if (Math.random() * 10 > DENSITY[kind] || (kind === 'dirt' && v.halfWidth > 1.1 && Math.random() < 0.7)) return;
  const here = onFoot ?? player;
  if (Math.hypot(track.x(index) - here.x, track.z(index) - here.z) < nearest) return;
  if (track.meets.some(({ main }) => Math.abs(main - index) < 60)) return;
  const direction: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
  const at = track.offset(index, layout.home(index, direction));
  // Free means nothing within 70 m: a car arriving at speed must have room to brake.
  if (spawnTaken(v, at)) return;
  driver.direction = direction;
  driver.waiting = false;
  driver.road = track.strand(index).first;
  v.place(at.x, at.z, track.heading(index) + (direction < 0 ? Math.PI : 0), roadSpeed(driver, index) * 0.8);
  v.trackIndex = index;
}

/** What the player left far behind goes off the map; a damaged vehicle comes back as a new one. */
function retire(driver: Driver): void {
  const v = driver.vehicle;
  if (!v.wrecked && driver.aboard && !driver.held && v.running && !v.burning) park(driver);
  else haulAway(driver).removeFromParent();
}

function spawnAll(): void {
  player = spawnPlayer();
  spawnParked();
  playerAboard = true;
  belted = false;
  traffic = Array.from({ length: TRAFFIC }, (_, slot) => spawnDriver(slot));
  onFoot = null;
  nearbyTimer = 0;
  surveyRoads(0);
  for (let round = 0; round < 40; round += 1) for (const driver of traffic) if (driver.waiting) enter(driver, 90);
  stream.update(player.x, player.z, true);
  victims = 0;
  seenVictims = 0;
  onFoot = null;
  armed = null;
  walkers = [];
  prisoners = [];
}
/** The patrol and all the traffic that is on the map. */
function allVehicles(): Vehicle[] {
  const all = [player];
  all.push(...parked);
  for (const driver of traffic) if (!driver.waiting) all.push(driver.vehicle);
  return all;
}

/**
 * Whether the spot where traffic enters the stretch is taken: anything within 45 m, or
 * anything moving within 70 m (a car arriving at speed needs room to brake behind it).
 * A patrol parked 50 m in, at a checkpoint, no longer holds back the whole lane.
 */
/** Those on the same level as `v`: not on a bridge over it, nor under the one it is on. */
function level(v: Vehicle): Vehicle[] {
  return allVehicles().filter((other) => Math.abs(other.height - v.height) < 2.5);
}
function spawnTaken(v: Vehicle, at: { x: number; z: number }): boolean {
  return allVehicles().some((other) => {
    if (other === v) return false;
    const distance = Math.hypot(other.x - at.x, other.z - at.z);
    return distance < 45 || (distance < 70 && other.speed > 3);
  });
}

// --- sound (audio.ts): it starts with the first key or click, as browsers demand

let audio: RoadAudio | null = null;
const VOLUME_KEY = 'tresvias.volume';
const savedVolume = localStorage.getItem(VOLUME_KEY);
let volume = savedVolume === null ? 0.7 : Math.max(0, Math.min(1, Number(savedVolume) || 0));
let muted = false;

function unlockAudio(): void {
  if (!audio) {
    audio = new RoadAudio(new AudioContext());
    audio.setVolume(muted ? 0 : volume);
  }
  const { context } = audio;
  if (context instanceof AudioContext && context.state === 'suspended' && !document.hidden) void context.resume();
}
window.addEventListener('keydown', unlockAudio);
window.addEventListener('pointerdown', unlockAudio);
// The game stops with the tab hidden; the last note must not hang.
document.addEventListener('visibilitychange', () => {
  if (!(audio?.context instanceof AudioContext)) return;
  if (document.hidden) void audio.context.suspend();
  else void audio.context.resume();
});
window.addEventListener('keydown', (event) => {
  const step = { Minus: -0.1, NumpadSubtract: -0.1, Equal: 0.1, NumpadAdd: 0.1 }[event.code];
  // Ctrl with + and - is the browser's own zoom.
  if (event.ctrlKey || event.metaKey) return;
  if (event.code === 'KeyM' && !event.repeat) muted = !muted;
  else if (step) {
    volume = Math.round(Math.max(0, Math.min(1, volume + step)) * 10) / 10;
    muted = false;
    localStorage.setItem(VOLUME_KEY, String(volume));
  } else return;
  audio?.setVolume(muted ? 0 : volume);
  note(muted ? 'Som desligado' : `Volume ${Math.round(volume * 100)}%`);
});

/** Seconds the patrol has stood still: a parked patrol keeps its lights but not its siren. */
let parkedFor = 0;
let relayOn = false;

function heard(): Heard {
  const ear = onFoot ?? player;
  const right = view.camera.matrixWorld.elements;
  return {
    x: ear.x,
    z: ear.z,
    rightX: right[0],
    rightZ: right[2],
    player,
    aboard: playerAboard && !onFoot,
    others: traffic.filter((driver) => !driver.waiting).map((driver) => driver.vehicle),
    siren: siren && !onFoot && playerAboard && parkedFor < 2,
    sirenFast,
    ambulance: ambulance?.rescue?.phase === 'coming' ? ambulance.vehicle : null,
    wet: sky.wet,
    fires,
  };
}

function sound(dt: number): void {
  parkedFor = player.speed < 1 ? parkedFor + dt : 0;
  if (!audio) return;
  audio.setQuiet(false);
  audio.update(heard());
  const lit = playerIndicator !== null && clockTime % 0.7 < 0.38;
  if (lit !== relayOn && playerAboard && !onFoot) audio.relay(lit);
  relayOn = lit;
}

// --- the player

/**
 * The keyboard as a steering wheel: a key turns the wheel gradually (about 0.4 s
 * to full lock), letting go brings it back to the centre a little faster, and
 * pressing the other way swings it across quickly.
 */
let wheel = 0;
function steerWheel(dt: number, key: number): number {
  const rate = key === 0 ? 3.2 : Math.sign(key) !== Math.sign(wheel) && wheel !== 0 ? 6 : 2.4;
  const step = rate * dt;
  wheel += Math.max(-step, Math.min(step, key - wheel));
  return wheel;
}

/** Seconds stopped with the other direction asked for, and how long before the gear goes in. */
let shiftWait = 0;
const SHIFT_PAUSE = 0.45;

function drivePlayer(dt: number): void {
  const v = player;
  v.throttle = 0;
  v.brake = 0;
  v.handbrake = 0;
  if (!playerAboard || v.wrecked) {
    v.steerTarget = 0;
    return;
  }
  // Parked while the officer is out.
  if (onFoot) {
    v.brake = 0.4;
    v.handbrake = 1;
    v.steerTarget = 0;
    return;
  }
  const speed = v.forwardSpeed;
  // Changing direction: brake to a full stop, hold there a moment, then the other gear.
  const forward = down('KeyW');
  const back = down('KeyS');
  const wantsOther = (forward && v.reversing) || (back && !v.reversing);
  shiftWait = wantsOther && Math.abs(speed) < 0.3 ? shiftWait + dt : 0;
  if (wantsOther) {
    v.brake = 1;
    if (shiftWait > SHIFT_PAUSE) {
      v.reversing = back;
      if (back) v.gear = 1;
      shiftWait = 0;
    }
  } else if (forward || back) v.throttle = 1;
  if (down('Space')) v.handbrake = 1;
  const key = (down('KeyA') ? 1 : 0) - (down('KeyD') ? 1 : 0);
  const steer = steerWheel(dt, key);
  // Less lock at speed, as on a real road; full lock at walking pace.
  v.steerTarget = (steer * v.spec.maxSteer) / (1 + Math.abs(speed) / 14);
  // A light countersteer when the rear steps out; weaker with the handbrake, to let it drift.
  const assist = v.handbrake > 0 ? 0.2 : 0.55;
  v.steerTarget = Math.max(-v.spec.maxSteer, Math.min(v.spec.maxSteer, v.steerTarget + assist * v.slipAngleRear));
  if (autopilot) steerAlong(v, 1, layout.home(v.trackIndex, 1));
}

// --- the traffic: the same physics, a driver who follows the lane

/** Pure pursuit on a point ahead in a lane: the traffic's steering, and the test autopilot's. */
function steerAlong(v: Vehicle, direction: 1 | -1, lane: number, inner = false): void {
  // Light, twitchy vehicles look further ahead, so they hold the lane instead of weaving.
  const look = (v.spec.mass < 500 ? 10 : 7) + Math.abs(v.forwardSpeed) * (v.spec.mass < 500 ? 0.9 : 0.7);
  // `lane` is a lateral here; where the lanes shift ahead (a taper), it shifts with them.
  const there = v.trackIndex + direction * look;
  const shift = layout.home(there, direction, inner) - layout.home(v.trackIndex, direction, inner);
  steerTo(v, track.offset(there, lane + shift), look);
}

/** Turns the wheel for the arc that leads to a point some `look` metres off. */
function steerTo(v: Vehicle, target: { x: number; z: number }, look: number): void {
  const dx = target.x - v.x;
  const dz = target.z - v.z;
  const sin = Math.sin(v.heading);
  const cos = Math.cos(v.heading);
  const ahead = dx * sin + dz * cos;
  const left = dx * cos - dz * sin;
  const alpha = Math.atan2(left, Math.max(ahead, 0.5));
  const wheelbase = v.model.axleFront - v.model.axleRear;
  // The curvature that reaches the point, and a little yaw-rate feedback: steering on what
  // the car actually does damps the weave a light vehicle gets from tyre lag.
  const curvature = (2 * Math.sin(alpha)) / look;
  const yawError = Math.abs(v.forwardSpeed) * curvature - v.omega;
  const steer = Math.atan(wheelbase * curvature) + 0.06 * yawError;
  v.steerTarget = Math.max(-v.spec.maxSteer, Math.min(v.spec.maxSteer, steer));
}

/** Tests only (dev): the patrol drives its lane by itself, full throttle. */
let autopilot = false;

/** Half the width a vehicle takes across the road, turned as it is (a truck parked askew). */
function halfSpan(v: Vehicle): number {
  const angle = v.heading - track.heading(v.trackIndex);
  return v.halfWidth * Math.abs(Math.cos(angle)) + v.halfLength * Math.abs(Math.sin(angle));
}

/** Where there are two lanes, a driver moves across gradually: swerving while braking spins the car. */
const ACROSS = 2.2;
function steerLane(driver: Driver, lane: number): void {
  const v = driver.vehicle;
  if (layout.lanes(v.trackIndex, driver.direction) < 1.1) driver.aim = lane;
  else {
    const step = ACROSS / 60;
    const aim = driver.aim ?? lane;
    driver.aim = aim + Math.max(-step, Math.min(step, lane - aim));
  }
  steerAlong(v, driver.direction, driver.aim, driver.inner);
}

/** The speed a driver takes on the kind of road at a sample, and on its slope. */
function roadSpeed(driver: Driver, index: number): number {
  const { kind } = driver.vehicle.model;
  if ((kind === 'truck' || kind === 'bus') && !driver.tow) {
    // Loaded, they crawl uphill (which is what the extra lane is for) and go down in a low gear.
    const grade = driver.direction * track.relief.grade(index);
    return flatSpeed(driver, index) / (1 + (grade > 0 ? 11 : -5) * grade);
  }
  return flatSpeed(driver, index);
}

function flatSpeed(driver: Driver, index: number): number {
  const { cruise } = driver;
  switch (layout.kind(index)) {
    case 'dual':
      return cruise * 1.15;
    case 'vicinal':
      return Math.min(19, cruise * 0.85);
    case 'dirt':
      return Math.min(12, cruise * 0.6);
    default:
      return cruise;
  }
}

/** On a road too narrow to pass at ease: the nearest vehicle coming the other way, until it is by. */
function meeting(driver: Driver): { other: Vehicle; gap: number } | null {
  const v = driver.vehicle;
  if (layout.laneWidth(v.trackIndex) > 3) return null;
  let nearest: { other: Vehicle; gap: number } | null = null;
  for (const other of level(v)) {
    if (other === v || other.speed < 0.5 || Math.abs(other.lateral) > 8 || Math.cos(other.heading - v.heading) > 0) continue;
    const gap = driver.direction * track.between(v.trackIndex, other.trackIndex);
    if (gap < -(v.halfLength + other.halfLength) || gap > 90) continue;
    if (!nearest || gap < nearest.gap) nearest = { other, gap };
  }
  return nearest;
}

/** Room to move into a lane beside: nobody there, nor coming up fast behind in it. */
function laneFree(driver: Driver, inner: boolean): boolean {
  const v = driver.vehicle;
  const lane = layout.home(v.trackIndex, driver.direction, inner);
  return !level(v).some((other) => {
    if (other === v || Math.abs(other.lateral - lane) > 1.7 + other.halfWidth) return false;
    const gap = driver.direction * track.between(v.trackIndex, other.trackIndex);
    const reach = v.halfLength + other.halfLength;
    return gap > -(reach + 5 + Math.max(0, other.speed - v.speed) * 4) && gap < reach + 4 + Math.max(0, v.speed - other.speed) * 2;
  });
}

/**
 * Keep right, and the inner lane to overtake: out to pass a slower vehicle ahead when there
 * is road for it, back once past. `must` asks for a lane (a closed one, a siren behind).
 */
function chooseLane(driver: Driver, must: boolean | undefined): void {
  const v = driver.vehicle;
  const index = v.trackIndex;
  if (layout.lanes(index, driver.direction) < 1.1) {
    driver.inner = false;
    return;
  }
  const now = driver.inner === true;
  let want = must ?? now;
  if (must === undefined) {
    const outer = layout.home(index, driver.direction);
    const slower = (reach: number, margin: number): boolean =>
      allVehicles().some((other) => {
        const gap = driver.direction * track.between(index, other.trackIndex);
        return other !== v && gap > 0 && gap < reach && Math.abs(other.lateral - outer) < 1.8 && other.speed < roadSpeed(driver, index) - margin;
      });
    const room = layout.twoLanesFor(index, driver.direction, 300);
    // Once out, stay out while there is anyone left to pass, so nobody weaves between lanes.
    if (now) want = room === 0 || slower(35 + v.speed, 1);
    else want = room >= 260 && slower(20 + v.speed, 2.5);
  }
  if (want === now || !laneFree(driver, want)) return;
  if (must === undefined && clockTime - (driver.changed ?? -10) < 3) return;
  driver.inner = want;
  driver.changed = clockTime;
}

/**
 * Owner, 21/12: traffic does not wait for ever behind a patrol car (or a wreck) stopped in its
 * lane. After a few seconds the driver signals, waits for a gap in the other lane and goes by
 * slowly; slower still past a giroflex. At a checkpoint or a closure the cones say what to do.
 */
function goRound(driver: Driver, home: number, free: boolean): { lane: number; pace: number; tight?: boolean; back?: boolean } | null {
  const v = driver.vehicle;
  const index = v.trackIndex;
  const { direction } = driver;
  if (!free || driver.rescue || driver.tow || driver.stop || driver.patrol || driver.turn || checkpointLimit(driver) < Infinity) {
    driver.stuckFor = 0;
    driver.goingRound = undefined;
    return null;
  }
  // What stands ahead in its lane and will not move by itself.
  const standing = (other: Vehicle): boolean => {
    if (other.speed > 0.5) return false;
    if (other === player) return true;
    const d = traffic.find((one) => one.vehicle === other);
    return !!d && (!d.aboard || other.wrecked || !!d.breakdown || !!d.held || !!d.patrol || d.stop?.phase === 'stopped');
  };
  let blocker = driver.goingRound;
  if (blocker) {
    const gap = direction * track.between(index, blocker.trackIndex);
    // By it and clear: back to its own lane.
    if (gap < -(v.halfLength + blocker.halfLength + 4) || gap > v.halfLength + blocker.halfLength + 20 || blocker.speed > 2 || !allVehicles().includes(blocker)) {
      driver.goingRound = undefined;
      driver.stuckFor = 0;
      return null;
    }
  } else {
    blocker = allVehicles().find((other) => {
      if (other === v || !standing(other)) return false;
      const gap = direction * track.between(index, other.trackIndex) - v.halfLength - other.halfLength;
      return gap > -1 && gap < 14 && Math.min(Math.abs(other.lateral - home), Math.abs(other.lateral - v.lateral)) < halfSpan(other) + v.halfWidth;
    });
    if (!blocker || v.speed > 1) {
      driver.stuckFor = 0;
      return null;
    }
    driver.stuckFor = (driver.stuckFor ?? 0) + 1 / 60;
    // A few seconds' patience, different for each driver.
    if (driver.stuckFor < 3 + (driver.cruise % 4)) return null;
    driver.goingRound = blocker;
  }
  // The other lane: the inner one its way, or across the line where nobody comes.
  const inner = layout.lanes(index, direction) > 1.9;
  const across = inner ? layout.home(index, direction, true) : layout.home(index, -direction);
  const clear = (lane: number): boolean =>
    !level(v).some((other) => {
      if (other === v || other === blocker) return false;
      const gap = direction * track.between(index, other.trackIndex);
      if (Math.abs(other.lateral - lane) > halfSpan(other) + v.halfWidth + 0.4) return false;
      const coming = Math.cos(other.heading - v.heading) < 0 && other.speed > 0.5;
      // Oncoming: room to get by before they arrive; same way: nobody beside or just behind.
      return coming ? gap > -v.halfLength && gap < 40 + other.speed * 8 : gap > -(v.halfLength + other.halfLength + 6) && gap < v.halfLength + other.halfLength + 30;
    });
  const out = Math.abs(v.lateral - home) > 1.2;
  let pace = blocker === player && siren ? 3 : 5;
  // Still behind its corner: ease out, so as to be clear of it before drawing level.
  const bumper = direction * track.between(index, blocker.trackIndex) - v.halfLength - blocker.halfLength;
  const behind = Math.abs(v.lateral - blocker.lateral) < halfSpan(blocker) + v.halfWidth + 0.3 && bumper > -1;
  if (behind) pace = Math.min(pace, Math.max(1.2, Math.sqrt(2 * 2 * Math.max(0, bumper - 1.5))));
  // Nose to its bumper: back off a little first, to have room to turn out.
  // (Stuck against it for most of a second, it backs until there are 2.5 m between them.)
  const stall = driver.backFor ?? 0;
  if (stall > 0.8) driver.backFor = bumper > 2.5 || !behind ? 0 : stall;
  else driver.backFor = behind && bumper < 0.8 && v.speed < 0.3 ? stall + 1 / 60 : 0;
  // One at a time: whoever is already going round it, and not yet by, goes first.
  const first = traffic.some((other) => {
    if (other === driver || other.goingRound !== blocker || other.direction !== direction) return false;
    const ahead = direction * track.between(index, other.vehicle.trackIndex);
    return ahead > -3 && Math.abs(other.vehicle.lateral - home) > 0.6 && ahead < 25;
  });
  // Committed once out; until then it waits, signalling, for the gap.
  if (!out && first) return { lane: home, pace: 0 };
  const tight = behind && bumper < 6;
  if ((driver.backFor ?? 0) > 0.8) return { lane: across, pace: 0, tight, back: true };
  if (out || (!inner && layout.median(index) < 0.5 && clear(across)) || (inner && clear(across))) return { lane: across, pace, tight };
  return { lane: home, pace: 0 };
}

/** Help finds a way past what stands on the road: the lane it wants, else beside it, else the other way's. */
function wayThrough(driver: Driver, wanted: number): number {
  const v = driver.vehicle;
  const index = v.trackIndex;
  const { direction } = driver;
  const home = layout.home(index, direction);
  const edge = direction * layout.edge(index, direction);
  const lanes = [wanted, home, layout.home(index, direction, true), edge, edge + direction * 0.85, edge + direction * 1.8];
  if (layout.median(index) < 0.5) {
    const oncoming = traffic.some(({ vehicle: other, direction: way, waiting }) => {
      const gap = direction * track.between(index, other.trackIndex);
      return !waiting && way !== direction && other.speed > 1 && gap > 0 && gap < 90;
    });
    if (!oncoming) lanes.push(direction * 0.2, layout.home(index, -direction));
  }
  const target = driver.tow?.target?.vehicle;
  const free = lanes.find(
    (lane) =>
      !level(v).some((other) => {
        if (other === v || other === target || other.speed > 3) return false;
        const gap = direction * track.between(index, other.trackIndex);
        if (gap < -(v.halfLength + other.halfLength) || gap > 30) return false;
        return Math.abs(other.lateral - lane) < halfSpan(other) + v.halfWidth + 0.35;
      }),
  );
  return free ?? wanted;
}

function driveTraffic(driver: Driver): void {
  const v = driver.vehicle;
  if (driver.breakdown) {
    v.throttle = 0;
    v.brake = 1;
    v.steerTarget = 0;
    return;
  }
  if (v.wrecked || !driver.aboard) {
    v.throttle = 0;
    v.handbrake = 0;
    // A stunned driver stands on the brake; an empty car rolls on.
    v.brake = driver.aboard ? 0.35 : driver.held ? 1 : 0;
    v.steerTarget = 0;
    return;
  }
  if (driver.waiting) {
    enter(driver, 330);
    return;
  }
  // Knocked onto another road: it goes on along that one, the way it faces.
  const road = track.strand(v.trackIndex).first;
  if (road !== driver.road) {
    driver.road = road;
    if (driver.turn?.go !== true) {
      driver.turn = undefined;
      driver.direction = Math.cos(v.heading - track.heading(v.trackIndex)) >= 0 ? 1 : -1;
    }
  }
  if (driver.turn?.go) {
    driveTurn(driver, driver.turn);
    return;
  }
  const index = v.trackIndex;
  const speed = v.forwardSpeed;
  const stop = driver.stop;
  if (stop) stop.timer += 1 / 60;
  // Pulled over for the patrol: onto the shoulder, slow down gently, stop and wait.
  if (stop && (stop.phase === 'pulling' || stop.phase === 'stopped')) {
    driver.turn = undefined;
    // From the inner lane, the outer one must be clear before crossing it.
    if (driver.inner && laneFree(driver, false)) driver.inner = false;
    const shoulder = driver.inner
      ? layout.home(index, driver.direction, true)
      : driver.direction * (layout.edge(index, driver.direction) + (v.model.kind === 'moto' ? -0.35 : 0.85));
    steerLane(driver, shoulder);
    v.reversing = false;
    v.throttle = 0;
    const settled = !driver.inner && Math.abs(v.lateral - shoulder) < 0.9;
    let want = stop.phase === 'stopped' ? 0 : settled || speed < 6 ? Math.max(0, speed - 3) : Math.max(4, speed - 1.2);
    // Signalled on foot: roll up to the officer and stop just past them, braking gently.
    if (stop.at !== undefined && stop.phase === 'pulling') {
      const gap = driver.direction * track.between(index, stop.at) + 4;
      want = gap > 0 ? Math.min(driver.cruise * 0.6, Math.max(2, Math.sqrt(2 * 2.5 * gap))) : 0;
      v.throttle = Math.max(0, Math.min(0.5, (want - speed) * 0.3));
    }
    // One already parked there (held, waiting for the tow truck): stop behind it.
    for (const other of level(v)) {
      if (other === v || other.speed > 3 || Math.abs(other.lateral - shoulder) > halfSpan(other) + v.halfWidth) continue;
      const gap = driver.direction * track.between(index, other.trackIndex) - v.halfLength - other.halfLength;
      if (gap < -1 || gap > 60) continue;
      const limit = Math.sqrt(2 * 2.5 * Math.max(0, gap - 3));
      if (limit >= want) continue;
      want = limit;
      v.throttle = Math.min(v.throttle, Math.max(0, (want - speed) * 0.3));
    }
    v.brake = Math.max(0, Math.min(1, (speed - want) * 0.35));
    if (stop.phase === 'pulling' && speed < 0.4 && stop.timer > 1) {
      stop.phase = 'stopped';
      stop.timer = 0;
    }
    return;
  }
  if (stop?.phase === 'leaving' && stop.timer > 25) driver.stop = undefined;
  const fleeing = stop?.phase === 'fleeing';
  // A siren behind them, same way (the patrol's giroflex, the ambulance): pull over and slow down.
  const sirens: Vehicle[] = [];
  if (siren && !onFoot) sirens.push(player);
  if (ambulance?.rescue?.phase === 'coming' && ambulance !== driver) sirens.push(ambulance.vehicle);
  const yielding =
    !driver.rescue &&
    !fleeing &&
    sirens.some((source) => {
      const behind = driver.direction * track.between(source.trackIndex, index);
      return Math.cos(source.heading - v.heading) > 0.5 && behind > 0 && behind < 60;
    });
  // Cars pull onto the dirt shoulder; a motorcycle keeps to the asphalt's edge (on dirt in a
  // bend it slid off into the grass: the "moto that falls by itself").
  const edge = layout.edge(index, driver.direction);
  const pullOver = v.model.kind === 'moto' ? -0.65 : 0.85;
  // The ambulance pulls onto the shoulder as it nears its casualty.
  const rescueGap = driver.rescue?.target ? gapTo(driver, driver.rescue.target) : Infinity;
  const towTarget = driver.tow?.target?.vehicle;
  const towAt = towTarget ? track.locate(towTarget.x, towTarget.z, index) : null;
  const towGap = towAt ? driver.direction * track.between(index, towAt.index) : Infinity;
  // A vehicle already on the shoulder (one held at a checkpoint): pass it in the lane first.
  const towOnShoulder = towAt !== null && driver.direction * towAt.lateral > edge - 0.75;
  const towPull = towOnShoulder ? towGap < -6 && towGap > -24 : towGap < 45 && towGap > -14;
  // A vehicle stopped on the shoulder ahead (pulled over, or held at a checkpoint): the
  // shoulder is taken there, so keep to the centre side of the lane going by instead.
  let shoulderTaken = false;
  // How far into the road the parked vehicles there reach (lateral, towards the centre).
  let parkedEdge = Infinity;
  for (const other of level(v)) {
    if (other === v || other.speed > 0.5 || driver.direction * other.lateral < edge - 0.55) continue;
    const gap = driver.direction * track.between(index, other.trackIndex);
    if (gap > -10 && gap < 40) {
      shoulderTaken = true;
      parkedEdge = Math.min(parkedEdge, driver.direction * other.lateral - halfSpan(other));
    }
  }
  const toShoulder = (yielding && !shoulderTaken) || (rescueGap < 45 && rescueGap > -5) || driver.rescue?.phase === 'stopped' || towPull || driver.tow?.phase === 'stopped';
  const around = closureFor(driver);
  chooseLane(driver, around.inner ?? (driver.turn?.fromSide && layout.median(driver.turn.meet.main) < 2 ? driver.inner === true : toShoulder || driver.turn || checkpointLimit(driver) < Infinity ? false : undefined));
  const home = layout.home(index, driver.direction, driver.inner);
  let lane = toShoulder && !driver.inner ? driver.direction * (edge + pullOver) : home;
  // At a closure everyone keeps the lane it gives (the queue keeps clear of the shoulder,
  // where the ambulance and the tow truck come by).
  if (around.lane !== undefined) lane = around.lane;

  // Where the road leaves the map, so does the traffic.
  const strand = track.strand(index);
  const left = strand.closed ? Infinity : driver.direction > 0 ? strand.last - index : index - strand.first;
  if (left < 30) {
    if (driver.rescue) return removeAmbulance();
    if (driver.tow) return removeTow();
    if (!track.meets.some(({ end }) => end === (driver.direction > 0 ? strand.last : strand.first))) return park(driver);
  }

  if (around.lane === undefined && !toShoulder && shoulderTaken)
    lane = driver.direction * Math.max(layout.median(index) + 0.5, Math.min(Math.abs(home), parkedEdge - v.halfWidth - 0.45));
  // Meeting someone on a narrow road, both keep to the edge; long vehicles cut its bends.
  const passing = goRound(driver, home, around.lane === undefined && !toShoulder);
  if (passing) lane = passing.lane;
  const oncoming = lane === home ? meeting(driver) : null;
  const wide = (other: Vehicle): boolean => other.halfWidth > 1.1;
  if (oncoming) lane += driver.direction * (wide(v) ? 0.9 : 0.5);
  if (driver.turn?.fromSide) lane += driver.direction * keepOut(track, index, v.halfLength);
  if (driver.rescue || driver.tow) lane = wayThrough(driver, lane);
  driver.lane = lane;
  driver.atHome = lane === home || oncoming !== null;
  steerLane(driver, lane);

  // Keep a gap to whatever is ahead in the lane (cars, wrecks, the patrol). A fugitive floors it.
  const pace = fleeing ? 1.45 : 1;
  // Let go after a stop: it waits 2 s, and until whoever stood at the window (the officer,
  // the partner) has stepped clear, or it pulls out over them.
  if (stop?.phase === 'leaving' && stop.timer < 2.5) {
    const reach = v.halfLength + 1.2;
    if ([onFoot, ...walkers].some((person) => person && !person.down && Math.hypot(person.x - v.x, person.z - v.z) < reach)) stop.timer = 0;
  }
  let want = stop?.phase === 'leaving' && stop.timer < 2 ? 0 : Infinity;
  // The speed this kind of road takes, and the next one's in time to brake for it.
  for (const ahead of [0, 40, 80, 120]) {
    const limit = roadSpeed(driver, index + driver.direction * ahead) * pace;
    want = Math.min(want, Math.sqrt(limit * limit + 2 * 1.5 * ahead));
  }
  // Two wide ones, or a wide one and a car, pass each other slowly.
  if (oncoming && (wide(v) || wide(oncoming.other))) want = Math.min(want, Math.sqrt(7 * 7 + 2 * 2 * Math.max(0, oncoming.gap - 25)));
  // Where two lanes this way become one, whoever is ahead goes first, whichever lane they are in.
  const lanesHere = layout.lanes(index, driver.direction);
  const merging = lanesHere > 1.02 && layout.lanes(index + driver.direction * 110, driver.direction) < Math.min(1.9, lanesHere);
  for (const other of level(v)) {
    if (other === v || other === towTarget || Math.abs(other.lateral) > 50) continue;
    const between = driver.direction * track.between(index, other.trackIndex);
    const gap = between - (v.halfLength + other.halfLength);
    if (gap > 60) continue;
    const across = driver.direction * other.lateral;
    if (merging && between > 0 && across > 0 && across < edge && Math.cos(other.heading - v.heading) > 0.5) {
      // Beside, but its middle is ahead: drop back behind it.
      if (gap < 4) {
        want = Math.min(want, Math.max(0, other.speed - 2.5));
        continue;
      }
    } else {
      if (gap < -1) continue;
      // Changing lanes, the vehicle in the one it is leaving still counts while they overlap.
      const overlap = lanesHere > 1.5 && Math.abs(other.lateral - v.lateral) < v.halfWidth + other.halfWidth + 0.2;
      // One half across the line, going the same way or standing, is wider than a lane.
      const along = Math.cos(other.heading - v.heading) > 0 || other.speed < 0.5;
      if (Math.abs(other.lateral - lane) > (along ? Math.max(2.2, v.halfWidth + halfSpan(other) + 0.15) : 2.2) && !overlap) continue;
    }
    // Left on the shoulder (held, abandoned) and clear of this lane: drive by, slowly. One
    // with a driver may pull out any moment, so it still counts.
    const empty = other.speed < 0.5 && traffic.some((d) => d.vehicle === other && (!d.aboard || other.wrecked));
    if (empty && Math.abs(other.lateral - lane) - halfSpan(other) - v.halfWidth > 0.25) {
      want = Math.min(want, 11);
      continue;
    }
    // The tow truck and the ambulance go round a queue that stands still: once the way they
    // steer for is clear of it, they creep out past its corner instead of waiting behind it.
    if ((driver.rescue || driver.tow) && other.speed < 0.5 && Math.abs(other.lateral - lane) - halfSpan(other) - v.halfWidth > 0.25) {
      want = Math.min(want, gap > 3 ? 6 : 2);
      continue;
    }
    const theirs = Math.max(0, other.speed * Math.cos(other.heading - v.heading));
    // The speed from which it can still brake (about 4 m/s², less for the heavy ones and a
    // motorcycle) to theirs, 6 m behind.
    const decel = wide(v) || v.model.kind === 'moto' ? 3 : 4;
    // Behind something that will not move (the patrol car, a wreck), stop with room to pull out.
    const room = other.speed < 0.5 && (other === player || other.wrecked) ? 9 : 6;
    want = Math.min(want, Math.sqrt(theirs * theirs + 2 * decel * Math.max(0, gap - room)));
  }
  // Whoever is turning at a junction may lie across the lane, whichever road it counts on.
  for (const { vehicle: other, turn } of traffic) {
    if (other === v || !turn?.go || Math.abs(other.height) > 2 || track.strand(turn.meet.main) !== strand || Math.abs(track.between(index, turn.meet.main)) > 120) continue;
    const at = track.project(other.x, other.z, turn.meet.main);
    const angle = other.heading - track.heading(at.index);
    const [sin, cos] = [Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle))];
    if (Math.abs(at.lateral - lane) > other.halfWidth * cos + other.halfLength * sin + v.halfWidth + 0.3) continue;
    const gap = driver.direction * track.between(index, at.index) - v.halfLength - other.halfWidth * sin - other.halfLength * cos;
    if (gap > -1 && gap < 100) want = Math.min(want, Math.sqrt(2 * (wide(v) ? 3 : 4) * Math.max(0, gap - 4)));
  }
  // People on the road: stop short of them.
  for (const person of [onFoot, ...walkers, ...cows]) {
    if (!person || person.down) continue;
    const at = track.locate(person.x, person.z, index);
    const gap = driver.direction * track.between(index, at.index) - v.halfLength;
    if (gap < -1 || gap > 60) continue;
    // In the lane now, or walking into it: a driver sees them coming.
    const soon = track.locate(person.x + person.vx * 2, person.z + person.vz * 2, at.index).lateral;
    if (lane < Math.min(at.lateral, soon) - 2.6 || lane > Math.max(at.lateral, soon) + 2.6) continue;
    // Stop 5 m short, braking at about 5 m/s².
    want = Math.min(want, Math.sqrt(2 * 5 * Math.max(0, gap - 5)));
  }
  if (yielding) want = Math.min(want, driver.cruise * 0.45);
  if (passing) want = Math.min(want, passing.pace);
  want = Math.min(want, checkpointLimit(driver), around.limit, junctionLimit(driver));
  // The ambulance stops beside its casualty, and waits there for the medics.
  if (driver.rescue?.phase === 'stopped' || driver.tow?.phase === 'stopped') want = 0;
  // The tow truck rolls past the wreck and stops with its bed just ahead of it.
  else if (towTarget) {
    // Past the wreck, it stops with its bed just ahead; further ahead for one on the shoulder,
    // to have room to pull over.
    const ahead = towOnShoulder ? 18 : 9;
    want = Math.min(want, Math.max(towGap > -6 ? 2.5 : 0, Math.sqrt(2 * 2.5 * Math.max(0, towGap + ahead))));
  }
  else if (driver.rescue?.target) want = Math.min(want, Math.sqrt(2 * 3.5 * Math.max(0, rescueGap - 4)));
  // Slow for the bend ahead: the speed a tyre can hold on its radius, with a margin.
  // Each stretch ahead is checked on its own, so a tight bend past a straight still counts.
  for (const [from, to] of [
    [0, 15],
    [10, 30],
    [25, 50],
    [45, 75],
    [70, 100],
    [95, 140],
  ] as const) {
    let turn = track.heading(index + driver.direction * to) - track.heading(index + driver.direction * from);
    turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    if (turn < 0.01) continue;
    const radius = (to - from) / turn;
    // A rider leans less into a bend than a car corners: motorcycles take bends slower.
    const lean = v.model.kind === 'moto' ? 0.32 : 0.42;
    const loose = layout.kind(index + driver.direction * from) === 'dirt' ? SURFACE_GRIP.dirt : 1;
    // A banked bend holds a faster car.
    const bank = Math.abs(track.relief.bank(index + (driver.direction * (from + to)) / 2));
    const safe = Math.sqrt((lean * v.spec.grip * Vehicle.weather * loose + bank) * 9.81 * radius);
    // Further bends allow time to brake: about 3.5 m/s² of deceleration (2.5 on a motorcycle,
    // which locks and slides its rear when braked hard in a bend).
    const decel = v.model.kind === 'moto' ? 2.5 : 3.5;
    want = Math.min(want, Math.sqrt(safe * safe + 2 * decel * from));
  }
  v.reversing = false;
  v.throttle = Math.max(0, Math.min(1, (want - speed) * 0.3));
  // Right behind what it goes round: a short look turns the wheel hard out; pressed to it, back off.
  if (passing?.tight) steerTo(v, track.offset(index + driver.direction * 4, passing.lane), 4);
  if (passing?.back) {
    v.reversing = true;
    v.throttle = speed > -1.2 ? 0.3 : 0;
    v.brake = 0;
    v.steerTarget = 0;
    return;
  }
  // A driver brakes less hard while the wheel is turned, as anyone does in a bend.
  const moto = v.model.kind === 'moto';
  const braking = Math.abs(v.steer) > 0.05 ? (moto ? 0.35 : 0.6) : moto ? 0.6 : 1;
  v.brake = Math.max(0, Math.min(braking, (speed - want) * 0.35));
}

// --- junctions: which way to go, and giving way

/** A roundabout ahead: picks the way out of it. Help goes straight on, and does not wait. */
function roundTurn(driver: Driver): void {
  const v = driver.vehicle;
  const strand = track.strand(v.trackIndex);
  for (const meet of track.meets) {
    if (meet.kind !== 'roundabout' || Math.hypot(track.x(meet.main) - v.x, track.z(meet.main) - v.z) > 140) continue;
    const all = arms(meet);
    const arm = all.find(({ metre, out }) => out === -driver.direction && metre >= strand.first && metre <= strand.last);
    if (!arm) continue;
    const before = driver.direction * track.between(v.trackIndex, arm.metre);
    if (before < ROUND.edge + 1 || before > 130) continue;
    const help = driver.rescue !== undefined || driver.tow !== undefined;
    if (help && before > ROUND.edge + 4 + v.halfLength) continue;
    const ways = all.filter((way) => way !== arm && (help ? track.strand(way.metre) === strand : v.halfLength <= 3.2 || layout.kind(way.metre + way.out * 40) !== 'dirt'));
    // Most go on along the road they are on.
    const exit = ways.find((way) => track.strand(way.metre) === strand && (help || Math.random() < 0.55)) ?? ways[Math.floor(Math.random() * ways.length)];
    if (!exit) continue;
    driver.turn = turnRound(track, meet, arm, exit, v.halfLength, help ? v.trackIndex : undefined);
    driver.turn.go = help;
    return;
  }
}

/** Whether the lane of the roundabout is free where this one comes in: whoever is in it goes first. */
function mayEnterRound(driver: Driver, turn: Turn): boolean {
  const cx = track.x(turn.meet.main);
  const cz = track.z(turn.meet.main);
  const from = turn.points.findIndex((p) => Math.hypot(p.x - cx, p.z - cz) < ROUND.edge);
  const zone = turn.points.slice(from, from + 12);
  const crosses = (p: { x: number; z: number }, reach: number): boolean => zone.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < reach);
  return !allVehicles().some((other) => {
    if (other === driver.vehicle || Math.hypot(other.x - cx, other.z - cz) > ROUND.edge + 6) return false;
    const theirs = traffic.find(({ vehicle }) => vehicle === other)?.turn;
    if (theirs?.go && theirs.exit) return theirs.points.slice(theirs.at, theirs.at + 20 + Math.round(other.halfLength)).some((p) => crosses(p, 3.2));
    // Someone else in there (the patrol, a wreck): where it is, and where it will be.
    const inside = Math.hypot(other.x - cx, other.z - cz) < ROUND.edge;
    return inside && [0, 1, 2].some((time) => crosses({ x: other.x + other.vx * time, z: other.z + other.vz * time }, 3 + other.halfLength * 0.6));
  });
}

/** Whether the lane at the end of a ramp is free for long enough to join it. */
function mayMerge(driver: Driver, turn: Turn): boolean {
  const v = driver.vehicle;
  const lane = layout.home(turn.to, turn.direction);
  // Where it will be in the lane, and how long it takes there.
  const joins = track.along(turn.to, -turn.direction * 12, 0);
  const time = Math.max(2, (turn.length - 12 - turn.at) / Math.max(6, v.speed));
  return !level(v).some((other) => {
    if (other === v || Math.abs(other.lateral - lane) > 2.2 || track.strand(other.trackIndex) !== track.strand(turn.to)) return false;
    const gap = turn.direction * track.between(other.trackIndex, joins);
    return gap > -(v.halfLength + other.halfLength + 6) && gap < other.speed * (time + 1.2) + v.halfLength + other.halfLength;
  });
}

/** Decides at each junction ahead, and the speed it asks for. */
function junctionLimit(driver: Driver): number {
  const v = driver.vehicle;
  const index = v.trackIndex;
  const strand = track.strand(index);
  if (!driver.turn) roundTurn(driver);
  if (driver.rescue || driver.tow) return Infinity;
  const long = v.halfLength > 3.2;
  if (!driver.turn) {
    const finish = driver.direction > 0 ? strand.last : strand.first;
    for (const meet of track.meets) {
      if (meet.kind === 'roundabout') continue;
      if (!strand.closed && meet.end === finish) {
        if (Math.abs(finish - index) < 130) {
          // On two lanes, each has its way to turn; on one, either.
          const two = layout.lanes(meet.end, driver.direction) > 1.9;
          // Onto a divided highway there is only one way: to the right.
          const shut = layout.median(meet.main) > 2;
          driver.turn = turnOut(track, meet, shut || (two ? !driver.inner : Math.random() < 0.5), v.halfLength, !shut && driver.inner);
        }
      } else if (meet.main >= strand.first && meet.main <= strand.last && meet !== driver.passed) {
        const before = driver.direction * track.between(index, meet.main);
        if (before < 70 || before > 130) continue;
        driver.passed = meet;
        const right = driver.direction === meet.side;
        const kind = layout.kind(meet.end);
        // Nobody turns left across a divided highway, and the big ones keep to the asphalt.
        if ((!right && layout.median(meet.main) > 0.5) || (long && kind === 'dirt')) continue;
        if (Math.random() < (kind === 'dirt' ? 0.1 : right ? 0.3 : 0.2)) driver.turn = turnInto(track, meet, driver.direction, v.halfLength);
      }
      if (driver.turn) break;
    }
  }
  if (!driver.turn) {
    for (const ramp of track.ramps) {
      if (ramp.direction !== driver.direction || track.strand(ramp.apex) !== strand || driver.passed?.main === ramp.apex) continue;
      const before = driver.direction * track.between(index, ramp.start);
      if (before < 60 || before > 130) continue;
      const back = turnBack(track, ramp);
      driver.passed = back.meet;
      if (Math.random() < 0.15) driver.turn = back;
    }
  }
  // Someone has waited long at the side road ahead: let them out, if there is time to stop.
  let courtesy = Infinity;
  for (const { turn: theirs, vehicle: other } of traffic) {
    if (!theirs?.fromSide || theirs.go || theirs.time < COURTESY || track.strand(theirs.meet.main) !== strand || other.speed > 1) continue;
    const before = driver.direction * track.between(index, theirs.meet.main) - v.halfLength - 14;
    if (before > 0 && before < 120 && (v.forwardSpeed * v.forwardSpeed) / (2 * 2.5) < before + 2) courtesy = Math.min(courtesy, Math.sqrt(2 * 2.2 * before));
  }
  return Math.min(courtesy, turnLimit(driver));
}

/** After this many seconds at the stop line, whoever comes along the main road gives way. */
const COURTESY = 40;

/** The speed the turn ahead, or the wait for it, asks for. */
function turnLimit(driver: Driver): number {
  const v = driver.vehicle;
  const index = v.trackIndex;
  const long = v.halfLength > 3.2;
  let { turn } = driver;
  if (!turn) return Infinity;
  let before = driver.direction * track.between(index, turn.start);
  if (turn.exit) {
    // Past the line already: from where it is.
    if (before < -2) turn = driver.turn = turnRound(track, turn.meet, { metre: turn.meet.main, out: -driver.direction as 1 | -1 }, turn.exit, v.halfLength, index);
    before = Math.max(0, before);
    const clear = before < 22 && mayEnterRound(driver, turn);
    if (before < 1.5 && clear) turn.go = true;
    const pace = clear ? (long ? 4.5 : 6) : 0;
    return Math.sqrt(pace * pace + 2 * 2.2 * Math.max(0, before - 0.8));
  }
  if (before < -3) {
    if (!turn.fromSide) {
      driver.turn = undefined;
      return Infinity;
    }
    // Past the line already (it was held up, or came fast): from where it is.
    turn = driver.turn = turnOut(track, turn.meet, turn.right, v.halfLength, driver.inner, index);
    before = 0;
  }
  // Still beside the lane it has to turn from: drive on.
  if (!turn.fromSide && before < 30 && Math.abs(v.lateral - layout.home(index, driver.direction)) > 1.5) {
    driver.turn = undefined;
    return Infinity;
  }
  turn.signal = before < 60;
  const clear = before < 25 && mayTurn(driver, turn);
  if (before < 1.5) {
    if (clear) {
      turn.go = true;
      turn.time = 0;
      turn.at = 0;
    } else turn.time += 1 / 60;
  }
  if (turn.ramp) return Math.sqrt((long ? 49 : 81) + 2 * 2 * before);
  const pace = clear || (turn.right && !turn.fromSide && !long) ? (long ? 4 : turn.fromSide ? 4.5 : 6) : 0;
  // A bus or a truck coming in here needs the whole mouth: hold back until it is through.
  const { meet } = turn;
  const swinging =
    turn.fromSide && before > 8 && traffic.some((other) => other !== driver && other.turn?.meet === meet && !other.turn.fromSide && other.vehicle.halfLength > 3.2 && (other.turn.go || other.turn.time > 6));
  return Math.sqrt((swinging ? 0 : pace * pace) + 2 * 2.2 * Math.max(0, before - (swinging ? 16 : 0.8)));
}

/** Nobody in the way of a turn, nor due at the junction before it is done. */
function mayTurn(driver: Driver, turn: Turn): boolean {
  const { meet, fromSide, right } = turn;
  if (turn.ramp) return true;
  // The big ones swing across the mouth of the side road: nobody may be coming out of it.
  if (!fromSide && driver.vehicle.halfLength > 3.2) {
    const taken = allVehicles().some((other) => {
      const off = Math.abs(other.trackIndex - meet.end);
      // Whoever holds back for it (junctionLimit) is out of the way.
      if (off > (other.speed > 3 ? 55 : layout.edge(meet.main, meet.side) + other.halfLength + 10) || Math.abs(other.lateral) > 9) return false;
      return Math.cos(other.heading - track.heading(other.trackIndex)) * meet.out < 0;
    });
    if (taken) return false;
  }
  // Off the main road to the right there is no one else to give way to.
  if (!fromSide && right) return true;
  if (traffic.some((other) => other !== driver && other.turn?.go && other.turn.meet.name === meet.name)) return false;
  const main = track.strand(meet.main);
  // Whoever has waited long takes a shorter gap.
  const patience = Math.max(0.7, 1 - turn.time / 100);
  return !level(driver.vehicle).some((other) => {
    if (other === driver.vehicle || other.speed < 1 || track.strand(other.trackIndex) !== main) return false;
    if (Math.abs(other.lateral) > layout.edge(other.trackIndex, other.lateral) + 1.5) return false;
    const way = Math.cos(other.heading - track.heading(other.trackIndex)) >= 0 ? 1 : -1;
    const gap = way * track.between(other.trackIndex, meet.main);
    if (gap < -9 - other.halfLength) return false;
    if (fromSide ? right && way !== meet.side : way === driver.direction) return false;
    // To the right, only the lane it goes into matters.
    if (fromSide && right && layout.lanes(other.trackIndex, turn.direction) > 1.9 && Math.abs(other.lateral - layout.home(other.trackIndex, turn.direction, true)) < 1.2) return false;
    // Time to be out of the way of the near lanes, or through the whole turn and up to speed.
    const { halfLength } = driver.vehicle;
    const pace = halfLength > 3.2 ? 4.5 : 6;
    const need = fromSide && way === turn.direction ? (turn.length + halfLength * 2) / pace + 1.5 : (turn.length / 2 + halfLength * 2) / pace + 1.5;
    // A motorcycle, a bus or a truck cannot brake as hard.
    return gap / Math.max(other.speed, 4) < need * patience * (other.model.kind === 'moto' || other.halfWidth > 1.1 ? 1.4 : 1);
  });
}

/** Through the junction, along the points of the turn. */
function driveTurn(driver: Driver, turn: Turn): void {
  const v = driver.vehicle;
  const { points } = turn;
  turn.time += 1 / 60;
  const far = (slot: number): number => Math.hypot(points[slot]!.x - v.x, points[slot]!.z - v.z);
  while (turn.at + 1 < points.length && far(turn.at + 1) < far(turn.at)) turn.at += 1;
  const taken = turn.ramp ? turn.at > turn.length / 2 : track.strand(v.trackIndex) === track.strand(turn.to);
  if (taken) driver.direction = turn.direction;
  // Done, or thrown off the way by a crash.
  if (turn.at >= turn.length || far(turn.at) > 9) {
    if (!taken) driver.direction = Math.cos(v.heading - track.heading(v.trackIndex)) >= 0 ? 1 : -1;
    driver.passed = turn.meet;
    driver.turn = undefined;
    driver.aim = undefined;
    driver.inner = false;
    return;
  }
  // Round a roundabout, the signal is for the way out.
  if (turn.exit) turn.signal = turn.at > turn.length - 18;
  const speed = v.forwardSpeed;
  const look = Math.round(4 + Math.abs(speed) * 0.5);
  steerTo(v, points[Math.min(points.length - 1, turn.at + look)]!, look);
  let want = v.halfLength > 3.2 ? (turn.ramp ? 7 : 4.5) : turn.ramp ? 9 : 6;
  if (turn.ramp) {
    // Out of the ramp it gives way to the lane it goes into; from there it picks up speed.
    turn.signal = turn.at < 40 || turn.at > turn.length - 70;
    const line = turn.length - 42 - v.halfLength;
    if (turn.at < line && turn.at > line - 40 && !mayMerge(driver, turn)) want = Math.min(want, Math.sqrt(2 * 2.2 * Math.max(0, line - turn.at - 1)));
    if (turn.at >= line) want = v.halfLength > 3.2 ? 11 : 16;
  }
  const nose = Math.round(v.halfLength);
  // Nose to nose with someone who waits for it: squeeze by.
  const room = turn.time > 12 ? -0.05 : 0.2;
  for (let slot = turn.at + nose; slot <= turn.at + nose + 8 && slot < points.length; slot += 1) {
    const p = points[slot]!;
    const blocked =
      level(v).some((other) => {
        if (other === v) return false;
        const dx = p.x - other.x;
        const dz = p.z - other.z;
        const sin = Math.sin(other.heading);
        const cos = Math.cos(other.heading);
        return Math.abs(dx * cos - dz * sin) < other.halfWidth + v.halfWidth + room && Math.abs(dx * sin + dz * cos) < other.halfLength + 0.5;
      }) || [onFoot, ...walkers].some((person) => person && !person.down && Math.hypot(person.x - p.x, person.z - p.z) < v.halfWidth + 0.8);
    if (!blocked) continue;
    want = Math.min(want, Math.sqrt(2 * 3 * Math.max(0, slot - turn.at - nose - 1.5)));
    break;
  }
  v.reversing = false;
  v.throttle = Math.max(0, Math.min(1, (want - speed) * 0.35));
  v.brake = Math.max(0, Math.min(0.7, (speed - want) * 0.4));
}

// --- day, night and rain

const lampsOf = new WeakMap<Vehicle, Lamps>();
/** The patrol's headlights: on by themselves at dusk, L switches them by hand. */
let playerLamps: boolean | null = null;

/** The patrol's indicators: Z left, X right, V both. `turned`: the wheel has gone that way since. */
type Indicator = 'left' | 'right' | 'hazard' | null;
let playerIndicator: Indicator = null;
let indicatorTurned = false;

function indicate(which: Indicator): void {
  playerIndicator = playerIndicator === which ? null : which;
  indicatorTurned = false;
}

/** As in a real car, the stalk springs back once the wheel has turned that way and returned. */
function cancelIndicator(): void {
  if (playerIndicator !== 'left' && playerIndicator !== 'right') return;
  const turn = playerIndicator === 'left' ? player.steer : -player.steer;
  if (turn > 0.12) indicatorTurned = true;
  else if (indicatorTurned && turn < 0.03) playerIndicator = null;
}

/** Which way a driver signals and until when, and how long the brake lamps hold (no flicker). */
const signalOf = new WeakMap<Driver, { side: Indicator; until: number; brakeUntil: number }>();

function signalTraffic(driver: Driver): { brake: boolean; indicator: Indicator } {
  const v = driver.vehicle;
  let state = signalOf.get(driver);
  if (!state) signalOf.set(driver, (state = { side: null, until: 0, brakeUntil: 0 }));
  if (!driver.aboard || v.wrecked) return { brake: false, indicator: null };
  if (driver.breakdown) return { brake: false, indicator: 'hazard' };
  const phase = driver.stop?.phase;
  const parked = phase === 'stopped' || driver.rescue?.phase === 'stopped' || driver.tow?.phase === 'stopped';
  if (parked) return { brake: false, indicator: 'hazard' };
  // Off to the shoulder is always the driver's right; back into the lane, the left.
  const shift = driver.lane === undefined ? 0 : driver.direction * (driver.lane - v.lateral);
  // Leaving the lane signals at once; drifting wide in a bend is not a lane change, so towards
  // its own lane only a real distance starts the signal, and it lasts until nearly there.
  const home = driver.atHome === true;
  const least = clockTime < state.until ? 0.6 : home ? 2 : 0.7;
  const side: Indicator = phase === 'fleeing' ? null : driver.goingRound && driver.atHome ? 'left' : driver.turn?.signal ? (driver.turn.right ? 'right' : 'left') : phase === 'pulling' || shift > least ? 'right' : shift < -least ? 'left' : null;
  if (side) {
    state.side = side;
    state.until = clockTime + 0.8;
  }
  // Standing in a queue, the foot stays on the pedal.
  if (v.brake > 0.12 || Math.abs(v.forwardSpeed) < 0.3) state.brakeUntil = clockTime + 0.25;
  return { brake: clockTime < state.brakeUntil, indicator: clockTime < state.until ? state.side : null };
}

function vehicleLights(): void {
  cancelIndicator();
  const blink = clockTime % 0.7 < 0.38;
  const shining: Vehicle[] = [];
  const drivers = new Map(traffic.map((driver) => [driver.vehicle, driver]));
  for (const v of allVehicles()) {
    let lamps = lampsOf.get(v);
    if (!lamps) {
      v.model.root.updateMatrixWorld(true);
      lamps = new Lamps(v.model.root, v.model.lights);
      lampsOf.set(v, lamps);
    }
    const driver = drivers.get(v);
    const mine = v === player;
    const driving = mine && playerAboard && !onFoot && !v.wrecked;
    const { brake, indicator } = driver ? signalTraffic(driver) : { brake: driving && v.brake > 0, indicator: mine ? playerIndicator : null };
    const signals: Signals = {
      on: mine ? (playerLamps ?? sky.lampsOn) : sky.lampsOn && !(v.wrecked && !v.running),
      brake,
      reverse: v.reversing && (driver ? driver.aboard : driving),
      left: blink && (indicator === 'left' || indicator === 'hazard'),
      right: blink && (indicator === 'right' || indicator === 'hazard'),
    };
    lamps.update(signals, !v.rolledOver);
    if (signals.on && !v.rolledOver && v.model.lights.some((lamp) => lamp.userData.lamp === 'head' && !lamp.userData.broken)) shining.push(v);
  }
  // The cat's eyes answer the nearest headlamps.
  const far = (v: Vehicle): number => Math.hypot(v.x - player.x, v.z - player.z);
  shining.sort((a, b) => far(a) - far(b));
  lightMarkers(
    shining.slice(0, 8).map((v) => ({ x: v.x + Math.sin(v.heading) * v.halfLength, z: v.z + Math.cos(v.heading) * v.halfLength, heading: v.heading })),
    sky.darkness,
  );
  const headlamps = player.model.lights.filter((lamp) => lamp.userData.lamp === 'head' && !lamp.userData.broken).length;
  headlight.intensity = (playerLamps ?? sky.lampsOn) && !player.rolledOver ? 16 * sky.darkness * Math.min(1, headlamps / 2) + 4 * sky.wet : 0;
}

// --- the blitz: ordering vehicles to stop, the papers, the ticket

/** The shift's tally of stops. */
const tally = { stops: 0, tickets: 0, wrong: 0, blind: 0, bribes: 0, escaped: 0, held: 0, arrests: 0 };

/**
 * After the ticket: a held vehicle stays parked where it stopped (the tow truck can take
 * it) and its driver walks to the verge; an arrested driver walks to the patrol.
 */
function enforce(driver: Driver, hold: boolean, arrest: boolean): void {
  if (!hold && !arrest) return;
  const v = driver.vehicle;
  driver.aboard = false;
  driver.held = true;
  driver.stop = undefined;
  v.throttle = 0;
  v.brake = 1;
  tally.held += 1;
  const door = doorOf(v);
  const walker = new Walker(door.x, door.z, v.heading + Math.PI / 2, SHIRTS[walkers.length % SHIRTS.length] ?? '#f2d24a');
  walkers.push(walker);
  scene.add(walker.figure, walker.shadow);
  if (arrest) {
    tally.arrests += 1;
    prisoners.push(walker);
  } else {
    const at = track.locate(door.x, door.z, v.trackIndex);
    walker.target = track.offset(at.index + 3, (at.lateral >= 0 ? 1 : -1) * (layout.edge(at.index, at.lateral) + 4.5 + Math.random() * 2));
  }
}

/** Prisoners walk to the patrol's back door, the nearer side, and get in. */
function escortPrisoners(): void {
  if (!prisoners.length) return;
  const right = passengerDoor(player);
  const left = doorOf(player);
  prisoners = prisoners.filter((walker) => {
    // The back door on whichever side they come from.
    const door = Math.hypot(walker.x - left.x, walker.z - left.z) < Math.hypot(walker.x - right.x, walker.z - right.z) ? left : right;
    walker.target = door;
    const far = Math.hypot(walker.x - door.x, walker.z - door.z);
    if (far > 1.2 && far < 80 && !walker.down) return true;
    if (!walker.down) {
      walker.figure.removeFromParent();
      walker.shadow.removeFromParent();
      walkers = walkers.filter((w) => w !== walker);
    }
    return false;
  });
}
let papersOpen = false;
const ARROW = new THREE.ConeGeometry(0.45, 0.9, 4).rotateX(Math.PI);
const arrowMaterial = onLand(new THREE.MeshBasicMaterial({ color: '#f2d24a', fog: false }));
const arrow = new THREE.Mesh(ARROW, arrowMaterial);
arrow.visible = false;
scene.add(arrow);

/**
 * Who an order to stop would reach. In the patrol: the vehicle just ahead, same way,
 * within 45 m (giroflex on). On foot by the road: the nearest one coming toward the
 * officer, far enough to stop (15 to 90 m).
 */
function stopCandidate(only?: Driver): Driver | null {
  let best: Driver | null = null;
  let bestDistance = Infinity;
  for (const driver of traffic) {
    if (only && driver !== only) continue;
    const v = driver.vehicle;
    if (!driver.aboard || v.wrecked || driver.waiting || driver.rescue || driver.patrol) continue;
    if (driver.stop && driver.stop.phase !== 'fleeing' && driver.stop.phase !== 'leaving') continue;
    if (onFoot) {
      const dx = onFoot.x - v.x;
      const dz = onFoot.z - v.z;
      const distance = Math.hypot(dx, dz);
      const coming = (dx * v.vx + dz * v.vz) / Math.max(0.1, distance * v.speed);
      const at = track.locate(onFoot.x, onFoot.z, v.trackIndex);
      // Picked with the mouse, any vehicle coming this way in reach will do.
      if (distance < 15 || distance > (only ? 110 : 90) || coming < (only ? 0.6 : 0.85) || Math.abs(at.lateral) > layout.edge(at.index, at.lateral) + 6) continue;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = driver;
      }
    } else {
      if (!playerAboard) return null;
      const dx = v.x - player.x;
      const dz = v.z - player.z;
      const sin = Math.sin(player.heading);
      const cos = Math.cos(player.heading);
      const ahead = dx * sin + dz * cos;
      const side = dx * cos - dz * sin;
      const reach = only ? 70 : 45;
      if (ahead < 3 || ahead > reach || Math.abs(side) > (only ? 8 : 4.5) || Math.cos(v.heading - player.heading) < 0.5) continue;
      if (ahead < bestDistance) {
        bestDistance = ahead;
        best = driver;
      }
    }
  }
  return best;
}

/** The vehicle under the mouse (within 6 m of the point on the ground), if any. */
function driverUnderCursor(): Driver | null {
  const ground = view.groundUnderCursor();
  if (!ground) return null;
  let best: Driver | null = null;
  let bestDistance = 6;
  for (const driver of traffic) {
    const distance = Math.hypot(driver.vehicle.x - ground.x, driver.vehicle.z - ground.z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = driver;
    }
  }
  return best;
}

/**
 * The order to stop (the officer's signal on foot, the giroflex and horn in the patrol):
 * right click on a vehicle, or H for the one the arrow marks.
 */
function orderStop(picked?: Driver | null): void {
  if (papersOpen) return;
  if (!onFoot && !siren) {
    note('Ligue o giroflex (Q) para mandar parar.');
    return;
  }
  const driver = picked ? stopCandidate(picked) : stopCandidate();
  if (!driver) {
    note(picked ? 'Esse veículo não tem como parar para você daqui.' : onFoot ? 'Nenhum veículo vindo na sua direção.' : 'Nenhum veículo logo à frente.');
    return;
  }
  const again = driver.stop?.phase === 'fleeing';
  const papers = driver.stop?.papers ?? makePapers(driver.vehicle.model.kind);
  // Who runs from the order: by what they carry; a fugitive gives up more as the patrol keeps on.
  const runs = again ? Math.random() < 0.55 : Math.random() < papers.flee;
  if (runs) {
    driver.stop = { phase: 'fleeing', timer: 0, papers, checked: false };
    note(again ? 'Não para! Continua fugindo.' : 'O motorista acelerou: está fugindo!');
    return;
  }
  const at = onFoot ? track.locate(onFoot.x, onFoot.z, driver.vehicle.trackIndex).index : undefined;
  driver.stop = { phase: 'pulling', timer: 0, papers, checked: false, at };
  note(again ? 'O fugitivo desistiu e está encostando.' : 'O veículo está encostando.');
}

/** The stopped vehicle whose driver's window the officer stands at, if any. */
function atWindow(): Driver | null {
  if (!onFoot || onFoot.down) return null;
  for (const driver of traffic) {
    if (driver.stop?.phase !== 'stopped' || driver.stop.checked) continue;
    const door = doorOf(driver.vehicle);
    if (Math.hypot(onFoot.x - door.x, onFoot.z - door.z) < 2.4) return driver;
  }
  return null;
}

/** E at the window: the papers. The game waits while the officer reads them. */
function approach(): void {
  const driver = atWindow();
  if (!driver || !driver.stop) return;
  const stop = driver.stop;
  papersOpen = true;
  tally.stops += 1;
  showPapers(papersPanel, stop.papers, (verdict) => {
    papersOpen = false;
    stop.checked = true;
    const result = judge(stop.papers, verdict);
    if (verdict.kind === 'ticket' && verdict.issues.length > 0) tally.tickets += 1;
    const hold = verdict.kind === 'ticket' && (verdict.hold || verdict.arrest);
    const arrest = verdict.kind === 'ticket' && verdict.arrest;
    if (result === 'wrong') {
      tally.wrong += 1;
      me.morale = Math.max(0, me.morale - 0.1);
      note('Auto com erro: a multa vai ser anulada e o chefe não vai gostar.');
    } else if (result === 'blind') {
      tally.blind += 1;
      note(`Liberado. Passou batido: ${stop.papers.issues.length} ${stop.papers.issues.length === 1 ? 'irregularidade' : 'irregularidades'}.`);
    } else if (result === 'bribe') {
      tally.bribes += 1;
      note('Cafezinho aceito. Ninguém viu.');
    } else
      note(
        verdict.kind !== 'ticket'
          ? 'Tudo em ordem. Liberado.'
          : arrest
            ? 'Auto correto. Motorista preso, vai na viatura; o veículo fica retido (chame o guincho).'
            : hold
              ? 'Auto correto. Veículo retido: chame o guincho pelo rádio.'
              : 'Auto correto. Segue viagem autuado.',
      );
    stop.phase = 'leaving';
    stop.timer = 0;
    if (driver) enforce(driver, hold, arrest);
  });
}

/** Each frame: the arrow over who an order would reach, fugitives that got away or crashed. */
function blitz(): void {
  for (const driver of traffic) {
    const stop = driver.stop;
    if (stop?.phase !== 'fleeing') continue;
    const v = driver.vehicle;
    if (v.wrecked || !driver.aboard) {
      // Caught by the crash: now it is a stop like any other, if the driver is still there.
      stop.phase = driver.aboard ? 'stopped' : 'leaving';
      stop.timer = 0;
      note('O fugitivo bateu.');
    } else if (Math.hypot(v.x - player.x, v.z - player.z) > 190) {
      tally.escaped += 1;
      driver.stop = undefined;
      note('O fugitivo escapou.');
    }
  }
  const atDoor = atWindow();
  const fugitive = traffic.find((driver) => driver.stop?.phase === 'fleeing');
  // The mouse over a vehicle that can be stopped: the arrow goes to it.
  const hovered = onFoot || siren ? driverUnderCursor() : null;
  const target = atDoor ?? (hovered && stopCandidate(hovered)) ?? (onFoot || siren ? stopCandidate() : null) ?? fugitive ?? null;
  arrow.visible = !!target && !papersOpen;
  if (target) {
    const v = target.vehicle;
    arrowMaterial.color.set(target.stop?.phase === 'fleeing' ? '#e0302a' : atDoor ? '#4ac26a' : '#f2d24a');
    arrow.position.set(v.x, v.model.roof + 1.4 + Math.sin(clockTime * 5) * 0.15, v.z);
    arrow.rotation.y += 0.05;
  }
}

// --- the checkpoint: cones down the middle, a PARE sign, traffic slowing past it

interface Checkpoint {
  /** The road sample the officer stood at. */
  index: number;
  /** The direction of the traffic it stops (+1 with the samples, -1 against). */
  direction: 1 | -1;
  cones: Piece[];
  /** The two PARE signs, one for each way. */
  signs: THREE.Group[];
  /** The partner, an NPC officer who runs the other way's stops. */
  partner: Walker;
  /** Where the partner stands, across the road. */
  post: { x: number; z: number };
  /** The vehicle the partner stopped, and seconds until the partner signals the next. */
  stopped: Driver | null;
  wait: number;
  /** Going back to the patrol: the blitz is being taken down. */
  packing: boolean;
}
let checkpoint: Checkpoint | null = null;

const CONE = new THREE.ConeGeometry(0.27, 0.75, 6);
const CONE_BAND = new THREE.CylinderGeometry(0.15, 0.19, 0.13, 6);
const CONE_MATERIAL = ps1Material('#e8602a');
const BAND_MATERIAL = ps1Material('#ece6d8');

/** A PARE sign on a post: a red octagon with white letters, painted once on a canvas. */
function buildSign(): THREE.Group {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ece6d8';
  context.beginPath();
  for (let corner = 0; corner < 8; corner += 1) {
    const angle = Math.PI / 8 + (corner * Math.PI) / 4;
    context.lineTo(32 + Math.cos(angle) * 31, 32 + Math.sin(angle) * 31);
  }
  context.fill();
  context.fillStyle = '#b8261e';
  context.beginPath();
  for (let corner = 0; corner < 8; corner += 1) {
    const angle = Math.PI / 8 + (corner * Math.PI) / 4;
    context.lineTo(32 + Math.cos(angle) * 27, 32 + Math.sin(angle) * 27);
  }
  context.fill();
  context.fillStyle = '#ece6d8';
  context.font = 'bold 17px monospace';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('PARE', 32, 33);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  const sign = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 0.08), ps1Material('#5a5a56'));
  post.position.y = 0.8;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), onLand(new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide })));
  // Tipped back toward the sky so it reads from the camera above.
  plate.position.y = 1.9;
  plate.rotation.x = -0.9;
  sign.add(post, plate);
  return sign;
}

/** Every cone out on the road, for the shots and the officer's feet. */
const coneSet = new Set<Piece>();
/** The cones still out there: the debris drops its oldest pieces, and a reset clears them all. */
function liveCones(): Set<Piece> {
  const live = new Set(debris.pieces);
  for (const cone of coneSet) if (!live.has(cone)) coneSet.delete(cone);
  return coneSet;
}
/** A cone standing on the road, as a piece of debris: cars knock it over and away. */
function placeCone(x: number, z: number): Piece {
  const cone = new THREE.Mesh(CONE, CONE_MATERIAL);
  const band = new THREE.Mesh(CONE_BAND, BAND_MATERIAL);
  band.position.y = 0.02;
  cone.add(band);
  cone.position.set(x, 0.38, z);
  scene.add(cone);
  const piece = debris.launch(cone, new THREE.Vector3(0, 0, 0), 0.28, 3, false, 'chunk');
  piece.spin.set(0, 0, 0);
  coneSet.add(piece);
  return piece;
}

/** The partner's side of the patrol: the passenger door, on the right. */
function passengerDoor(v: Vehicle): { x: number; z: number } {
  const out = v.halfWidth + 0.7;
  return { x: v.x - Math.cos(v.heading) * out, z: v.z + Math.sin(v.heading) * out };
}

/**
 * The way to a vehicle's driver door for someone on foot: from the other side (a car that
 * pulled over past the post), round the back of it first instead of into its flank.
 */
function aroundTo(v: Vehicle, from: { x: number; z: number }, door: { x: number; z: number }): { x: number; z: number } {
  const dx = from.x - v.x;
  const dz = from.z - v.z;
  const cos = Math.cos(v.heading);
  const sin = Math.sin(v.heading);
  const across = dx * cos - dz * sin; // + is the driver's (left) side
  const along = dx * sin + dz * cos; // + is ahead
  const back = -(v.halfLength + 1.3);
  const point = (x: number, z: number): { x: number; z: number } => ({ x: v.x + cos * x + sin * z, z: v.z - sin * x + cos * z });
  if (across > v.halfWidth + 0.3) return door;
  if (along > back + 0.5) return point(Math.min(across, -(v.halfWidth + 0.8)), back);
  return point(v.halfWidth + 0.8, back);
}

/**
 * On the radio: a checkpoint takes two officers. The patrol has to be parked; the
 * partner (an NPC) gets out and the blitz goes up where it stands, for both ways of
 * the road. The player works the traffic of the patrol's own lane; the partner crosses
 * and works the other way by itself. Cones down the centre line, a few on each edge
 * marking the stopping bays, a PARE sign 30 m out on each side. Traffic both ways slows
 * to about 40 km/h past it. On the radio again, the partner comes back and it comes down.
 */
function toggleCheckpoint(): void {
  if (checkpoint) {
    if (checkpoint.packing) return;
    for (const cone of checkpoint.cones) {
      debris.remove(cone);
      coneSet.delete(cone);
    }
    for (const sign of checkpoint.signs) sign.removeFromParent();
    checkpoint.cones = [];
    checkpoint.signs = [];
    checkpoint.packing = true;
    if (checkpoint.stopped?.stop && checkpoint.stopped.stop.phase !== 'fleeing') {
      checkpoint.stopped.stop.phase = 'leaving';
      checkpoint.stopped.stop.timer = 0;
    }
    checkpoint.partner.target = null;
    note('Central: blitz encerrada. Parceiro voltando para a viatura.', true);
    return;
  }
  if (player.speed > 1 || player.rolledOver || player.wrecked) {
    note('Central: pare a viatura no acostamento para montar a blitz.', true);
    return;
  }
  if (closure) {
    note('Central: libere a pista antes de montar a blitz.', true);
    return;
  }
  const at = track.locate(player.x, player.z, player.trackIndex);
  // The patrol's lane; its traffic runs in the direction of its sign.
  const direction: 1 | -1 = at.lateral >= 0 ? 1 : -1;
  const index = at.index;
  const cones: Piece[] = [];
  for (let step = -30; step <= 30; step += 6) {
    const spot = track.offset(index + direction * step, 0);
    cones.push(placeCone(spot.x, spot.z));
  }
  const signs: THREE.Group[] = [];
  // Each way: cones on the edge past the officer, the sign 30 m before.
  for (const way of [direction, -direction as 1 | -1]) {
    for (let step = 4; step <= 22; step += 6) {
      const spot = track.offset(index + way * step, way * (layout.edge(index + way * step, way) + 2.8));
      cones.push(placeCone(spot.x, spot.z));
    }
    const sign = buildSign();
    const where = track.offset(index - way * 30, way * (layout.edge(index - way * 30, way) + 1.6));
    sign.position.set(where.x, 0, where.z);
    sign.rotation.y = track.heading(index) + (way > 0 ? Math.PI : 0);
    scene.add(sign);
    signs.push(sign);
  }
  const door = passengerDoor(player);
  const partner = new Walker(door.x, door.z, player.heading - Math.PI / 2, UNIFORM);
  const post = track.offset(index, -direction * (layout.edge(index, -direction) + 3.6));
  // Round the back of the patrol first, then across.
  partner.target = behindPatrol();
  walkers.push(partner);
  scene.add(partner.figure, partner.shadow);
  checkpoint = { index, direction, cones, signs, partner, post, stopped: null, wait: 6, packing: false };
  note(`Central: blitz autorizada ${radioPlace(player.trackIndex)}. Seu parceiro cuida da outra mão; botão direito no carro que vem para mandar parar.`, true);
}

/** A spot 4 m behind the patrol, to walk around it rather than into it. */
function behindPatrol(): { x: number; z: number } {
  const back = player.halfLength + 4;
  return { x: player.x - Math.sin(player.heading) * back, z: player.z - Math.cos(player.heading) * back };
}

/** Which side of the patrol a point is on: +1 the driver's (left), -1 the passenger's. */
function sideOfPatrol(x: number, z: number): number {
  return Math.sign((x - player.x) * Math.cos(player.heading) - (z - player.z) * Math.sin(player.heading));
}

/** No vehicle that would get to a spot in the time it takes to walk across: safe to cross there. */
function roadClear(x: number, z: number): boolean {
  return !allVehicles().some((v) => {
    if (v === player || v.speed < 1) return false;
    const dx = x - v.x;
    const dz = z - v.z;
    const distance = Math.hypot(dx, dz);
    return distance < Math.max(80, v.speed * 9) && (dx * v.vx + dz * v.vz) / (distance * v.speed) > 0.3;
  });
}

/** Taking the partner off the road (back in the patrol, or the blitz gone with a reset). */
function dropPartner(cp: Checkpoint): void {
  cp.partner.figure.removeFromParent();
  cp.partner.shadow.removeFromParent();
  walkers = walkers.filter((walker) => walker !== cp.partner);
}

/**
 * The partner's work: from the post across the road, signal a vehicle coming the other
 * way to stop, walk to its window, look at the papers for a while, write a ticket or let
 * it go, back to the post, and after a pause the next one.
 */
function partnerWork(dt: number): void {
  const cp = checkpoint;
  if (!cp) return;
  const partner = cp.partner;
  if (partner.down) {
    // Hit: the blitz is over (the partner lies on the road as a casualty).
    walkers = walkers.filter((walker) => walker !== partner);
    for (const cone of cp.cones) {
      debris.remove(cone);
      coneSet.delete(cone);
    }
    for (const sign of cp.signs) sign.removeFromParent();
    // Whoever the partner had stopped is free to go.
    if (cp.stopped?.stop && cp.stopped.stop.phase !== 'fleeing') {
      cp.stopped.stop.phase = 'leaving';
      cp.stopped.stop.timer = 0;
    }
    checkpoint = null;
    note('Central: parceiro atropelado! Blitz desfeita.', true);
    return;
  }
  if (cp.packing) {
    const door = passengerDoor(player);
    // From across the road, around the back of the patrol first.
    const behind = behindPatrol();
    const far = sideOfPatrol(partner.x, partner.z) > 0 && Math.hypot(partner.x - player.x, partner.z - player.z) < 30;
    if (far && Math.hypot(partner.x - behind.x, partner.z - behind.z) > 1) {
      // Waits at the verge until the road is clear to cross.
      if (!partner.target && roadClear(partner.x, partner.z)) partner.target = behind;
    } else partner.target = door;
    if (Math.hypot(partner.x - door.x, partner.z - door.z) < 1.3) {
      dropPartner(cp);
      checkpoint = null;
    }
    return;
  }
  const way = -cp.direction as 1 | -1;
  const job = cp.stopped;
  if (job) {
    const stop = job.stop;
    if (!stop || stop.phase === 'leaving' || stop.phase === 'fleeing' || !job.aboard) {
      if (stop?.phase === 'fleeing') note('Central: um carro fugiu da blitz do seu parceiro!', true);
      cp.stopped = null;
      cp.wait = 10 + Math.random() * 12;
      partner.target = cp.post;
      return;
    }
    if (stop.phase !== 'stopped') return;
    const door = doorOf(job.vehicle);
    partner.target = aroundTo(job.vehicle, partner, door);
    if (Math.hypot(partner.x - door.x, partner.z - door.z) > 1.6) return;
    stop.timer += dt;
    if (stop.timer < 9) return;
    // The partner's call: a ticket if anything is wrong (most of the time they see it).
    const wrong = stop.papers.issues.length > 0 && Math.random() < 0.8;
    tally.stops += 1;
    if (wrong) tally.tickets += 1;
    const asked = wrong ? required(stop.papers) : { hold: false, arrest: false };
    const what = wrong ? ISSUES[stop.papers.issues[0]!].toLowerCase() : '';
    note(
      !wrong
        ? 'Parceiro: documentos em ordem, liberei.'
        : asked.arrest
          ? `Parceiro: ${what}. Dei voz de prisão, traz ele pra viatura.`
          : asked.hold
            ? `Parceiro: autuei, ${what}. Veículo retido, chama o guincho.`
            : `Parceiro: autuei, ${what}.`,
      true,
    );
    stop.checked = true;
    stop.phase = 'leaving';
    stop.timer = 0;
    enforce(job, asked.hold, asked.arrest);
    return;
  }
  // Idle: back to the post (around the patrol, the first time).
  if (!partner.target && Math.hypot(partner.x - cp.post.x, partner.z - cp.post.z) > 0.6) {
    // Crossing from the patrol's side: only with the road clear.
    const crossing = sideOfPatrol(partner.x, partner.z) <= 0 || Math.hypot(partner.x - player.x, partner.z - player.z) < player.halfLength + 5;
    if (!crossing || roadClear(partner.x, partner.z)) partner.target = cp.post;
  }
  cp.wait -= dt;
  if (cp.wait > 0) return;
  // The next one coming the other way, 25 to 90 m out.
  const here = track.locate(cp.post.x, cp.post.z, cp.index);
  let best: Driver | null = null;
  let bestGap = Infinity;
  for (const driver of traffic) {
    const v = driver.vehicle;
    if (driver.direction !== way || !driver.aboard || v.wrecked || driver.waiting || driver.rescue || driver.tow || driver.stop || driver.patrol) continue;
    const gap = way * track.between(v.trackIndex, here.index);
    if (gap < 25 || gap > 90) continue;
    if (gap < bestGap) {
      bestGap = gap;
      best = driver;
    }
  }
  if (!best) {
    cp.wait = 1;
    return;
  }
  const papers = makePapers(best.vehicle.model.kind);
  best.stop = Math.random() < papers.flee * 0.5
    ? { phase: 'fleeing', timer: 0, papers, checked: false }
    : { phase: 'pulling', timer: 0, papers, checked: false, at: cp.index };
  cp.stopped = best;
}

/** The speed limit the checkpoint puts on a driver, or Infinity. */
function checkpointLimit(driver: Driver): number {
  if (!checkpoint || driver.stop?.phase === 'fleeing') return Infinity;
  const before = driver.direction * track.between(driver.vehicle.trackIndex, checkpoint.index);
  // Both ways are stopped now: each slows the same way past its own officer.
  if (before < -35 || before > 140) return Infinity;
  // Braking gently down to about 40 km/h from 140 m out, held until 20 m past.
  return Math.max(11, Math.sqrt(11 * 11 + 2 * 2.5 * Math.max(0, before - 40)));
}

// --- closing a lane: cones taper across it, traffic waits and passes in the other lane

interface Closure {
  /** The road sample the patrol stands at, and the direction of the closed lane's traffic. */
  index: number;
  direction: 1 | -1;
  cones: Piece[];
  /** The vehicle passing in the other lane now, if any. */
  passing: Driver | null;
  /** With two lanes that way only one is closed: which one traffic keeps. */
  keep?: 'inner' | 'outer';
}
let closure: Closure | null = null;

/** Where the taper starts, the queue stops, and the other lane is free again (metres). */
const TAPER = 40;
const QUEUE = 50;
const CLEAR = 35;

/**
 * On the radio: the patrol's lane is closed where it is parked, so the ambulance and the
 * tow truck can work. Cones taper from the shoulder to the centre line over 25 m and run
 * along the centre line past the patrol. Traffic in that lane stops before the taper and
 * passes one at a time in the other lane when nothing comes the other way; the ambulance
 * and the tow truck go straight in. On the radio again, the lane opens.
 */
function toggleClosure(): void {
  if (closure) {
    for (const cone of closure.cones) {
      debris.remove(cone);
      coneSet.delete(cone);
    }
    for (const driver of traffic) driver.detour = undefined;
    closure = null;
    note('Central: pista liberada.', true);
    return;
  }
  if (player.speed > 1 || player.rolledOver) {
    note('Central: pare a viatura para interditar a pista.', true);
    return;
  }
  if (checkpoint) {
    note('Central: desmonte a blitz antes de interditar a pista.', true);
    return;
  }
  // The lane of the nearest accident (a wreck or someone hurt within 90 m), else the patrol's.
  const spot = accidentNear(90) ?? { x: player.x, z: player.z };
  const at = track.locate(spot.x, spot.z, player.trackIndex);
  const direction: 1 | -1 = at.lateral >= 0 ? 1 : -1;
  const index = at.index;
  const cones: Piece[] = [];
  // With two lanes that way all along the closure, only the one with the accident closes.
  const two = layout.lanes(index - direction * 160, direction) > 1.9 && layout.lanes(index + direction * CLEAR, direction) > 1.9;
  const split = layout.median(index) + layout.laneWidth(index);
  const keep = two ? (Math.abs(at.lateral) < split ? 'outer' : 'inner') : undefined;
  // The taper: from the outside of the closed lane across it; then along its other side.
  const [near, far] = keep === 'outer' ? [layout.median(index), split] : [layout.edge(index, direction), keep ? split : 0.2];
  for (let step = 0; step <= 5; step += 1) {
    const along = -TAPER + step * 5;
    const spot = track.offset(index + direction * along, direction * (near + (step / 5) * (far - near)));
    cones.push(placeCone(spot.x, spot.z));
  }
  for (let along = -10; along <= CLEAR - 5; along += 7) {
    const spot = track.offset(index + direction * along, direction * far);
    cones.push(placeCone(spot.x, spot.z));
  }
  closure = { index, direction, cones, passing: null, keep };
  if (keep) note(`Central: uma faixa interditada ${radioPlace(player.trackIndex)}. O trânsito passa pela outra faixa da mesma mão.`, true);
  else note(`Central: ${accidentNear(90) ? 'interditada a mão do acidente' : 'pista interditada'} ${radioPlace(player.trackIndex)}. O trânsito passa pela outra mão, um de cada vez.`, true);
}

/** On the road itself or just off its edge, not out in the grass. */
function onRoadway(x: number, z: number): boolean {
  const at = track.locate(x, z, player.trackIndex);
  return Math.abs(at.lateral) < layout.edge(at.index, at.lateral) + 2;
}

/** The nearest wreck or casualty on the road within `reach` metres of the patrol. */
function accidentNear(reach: number): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestDistance = reach;
  const consider = (x: number, z: number): void => {
    const distance = Math.hypot(x - player.x, z - player.z);
    // Only what is on the road itself, not out in the grass.
    if (distance < bestDistance && onRoadway(x, z)) {
      bestDistance = distance;
      best = { x, z };
    }
  };
  for (const driver of traffic) if (driver.vehicle.wrecked || !driver.aboard) consider(driver.vehicle.x, driver.vehicle.z);
  for (const victim of casualties.waiting()) consider(victim.figure.position.x, victim.figure.position.z);
  return best;
}

/** Nothing coming the other way within 130 m of the closure. */
function otherLaneClear(cp: Closure): boolean {
  return !traffic.some((driver) => {
    if (driver.direction === cp.direction || !driver.aboard || driver.waiting) return false;
    // Until it leaves by the taper's end, it is in the way: inside the stretch or coming to it.
    const left = driver.direction * (cp.index - cp.direction * TAPER - driver.vehicle.trackIndex);
    return left > -8 && left < TAPER + CLEAR + 130;
  });
}

/** What a closed lane asks of a driver: a lane to take and a speed to keep. */
function closureFor(driver: Driver): { lane?: number; inner?: boolean; limit: number } {
  const cp = closure;
  if (!cp) return { limit: Infinity };
  if (cp.keep) {
    if (driver.direction !== cp.direction) return { limit: Infinity };
    const before = driver.direction * track.between(driver.vehicle.trackIndex, cp.index);
    if (before < -CLEAR || before > 260) return { limit: Infinity };
    // The ambulance and the tow truck work inside the closed lane.
    if (driver.rescue || driver.tow) return { limit: 12 };
    const inner = cp.keep === 'inner';
    // Not across yet: stop short of the cones until there is room beside.
    const across = (driver.inner === true) === inner;
    const slow = Math.sqrt(13 * 13 + 2 * 2 * Math.max(0, before - QUEUE - 20));
    return { inner, limit: across ? slow : Math.min(slow, Math.sqrt(2 * 2.5 * Math.max(0, before - QUEUE))) };
  }
  // A passer that crashed or lost its driver no longer holds the other lane.
  const passer = cp.passing;
  if (passer && (passer.vehicle.wrecked || !passer.aboard || passer.waiting)) {
    passer.detour = undefined;
    cp.passing = null;
  }
  const index = driver.vehicle.trackIndex;
  // The other way: slow past the cones, and wait while someone comes through in their lane.
  if (driver.direction !== cp.direction) {
    const toward = driver.direction * track.between(index, cp.index);
    if (toward < -TAPER - 10 || toward > 140) return { limit: Infinity };
    // Someone is coming through in this lane: hold short of the cones until they are out, far
    // enough back that they can return to their own lane (nose to nose, neither could move).
    const short = toward - CLEAR;
    if (cp.passing && short > 0) return { limit: Math.min(13, Math.sqrt(2 * 3 * Math.max(0, short - 30))) };
    return { limit: 13 };
  }
  const before = driver.direction * track.between(index, cp.index);
  if (before < 5 - CLEAR) {
    if (driver.detour) {
      driver.detour = undefined;
      if (cp.passing === driver) cp.passing = null;
    }
    return { limit: Infinity };
  }
  if (before > 160) return { limit: Infinity };
  // The ambulance and the tow truck go into the closed lane, by the shoulder past the
  // queue: that is what it is for.
  if (driver.rescue || driver.tow) return { lane: driver.direction * (layout.edge(index, driver.direction) + 0.85), limit: 12 };
  if (driver.detour) return { lane: layout.home(index, -driver.direction), limit: 10 };
  // The first in the queue goes when the other lane is clear and nobody is passing.
  const first = !traffic.some(
    (other) =>
      other !== driver &&
      other.direction === cp.direction &&
      !other.detour &&
      other.aboard &&
      driver.direction * track.between(index, other.vehicle.trackIndex) > 0 &&
      driver.direction * track.between(other.vehicle.trackIndex, cp.index) > QUEUE - 5,
  );
  if (first && before < QUEUE + 15 && !cp.passing && otherLaneClear(cp)) {
    driver.detour = true;
    cp.passing = driver;
    return { lane: layout.home(index, -driver.direction), limit: 8 };
  }
  // Wait at the line, braking gently, in the lane.
  return { lane: layout.home(index, driver.direction), limit: Math.sqrt(2 * 3 * Math.max(0, before - QUEUE)) };
}

// --- the tow truck

let towTruck: Driver | null = null;

/** A wreck the tow truck can take: still on the map, within 250 m of the officer. */
function wreckNear(): Driver | null {
  const here = onFoot ?? player;
  let best: Driver | null = null;
  let bestDistance = 250;
  for (const driver of traffic) {
    const v = driver.vehicle;
    if (driver.waiting || driver.rescue || driver.tow || !(v.wrecked || !driver.aboard)) continue;
    if (towTruck?.tow?.target === driver) continue;
    const distance = Math.hypot(v.x - here.x, v.z - here.z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = driver;
    }
  }
  return best;
}

/**
 * T on the radio: the tow truck (the jacaré with a flatbed and a boom) comes for the
 * nearest wreck, from some 300 m back in its lane, passes it, stops just ahead, winches
 * it onto the bed and drives off the stretch with it.
 */
function callTow(): void {
  // A tow truck that was hit on the job is a wreck like any other: another one comes for it.
  if (towTruck && (towTruck.vehicle.wrecked || !towTruck.aboard)) {
    towTruck.tow = undefined;
    towTruck = null;
  }
  if (towTruck) {
    note('O guincho já está a caminho.', true);
    return;
  }
  const wreck = wreckNear();
  if (!wreck) {
    note('Central: nenhum veículo batido para guinchar por aqui.', true);
    return;
  }
  const at = track.locate(wreck.vehicle.x, wreck.vehicle.z, wreck.vehicle.trackIndex);
  const { direction, start } = comeFrom(at);
  const model = buildCar({ kind: 'truck', color: '#e8e2d0', tow: true });
  const truck = KINDS.find((kind) => kind.model === 'truck') ?? KINDS[0]!;
  const vehicle = new Vehicle(model, { ...truck.spec });
  scene.add(model.root);
  const place = track.offset(start, layout.home(start, direction));
  vehicle.place(place.x, place.z, track.heading(start) + (direction < 0 ? Math.PI : 0), 14);
  vehicle.trackIndex = start;
  towTruck = { vehicle, direction, cruise: 19, aboard: true, still: 0, waiting: false, tow: { phase: 'coming', target: wreck, timer: 0, load: null, from: null, operator: null, step: null, cable: null, hook: null, wait: 0 } };
  traffic.push(towTruck);
  note(`Central: guincho a caminho, ${radioPlace(at.index)}.`, true);
}

/** Where help comes from: 300 m off, out of sight, on whichever side has the road for it. */
function comeFrom(at: { index: number; lateral: number }): { direction: 1 | -1; start: number } {
  const start = (way: number): number => track.along(at.index, -way * 300, 40);
  const room = (way: number): number => way * track.between(start(way), at.index);
  // Across a median there is no reaching it: come down its own side.
  const direction: 1 | -1 = layout.median(at.index) > 0.5 ? (at.lateral >= 0 ? 1 : -1) : room(1) >= room(-1) ? 1 : -1;
  return { direction, start: Math.round(start(direction)) };
}

/** The tow driver back in the cab, or left standing if the truck is gone; the cable put away. */
function towCrewIn(job: Tow, keep = false): void {
  job.cable?.removeFromParent();
  job.cable = null;
  if (job.operator && !keep) dropMedic(job.operator);
  if (job.operator) {
    job.operator.carry = null;
    job.operator.crouch = false;
  }
  job.operator = null;
}

const CABLE_POINTS = 9;
function cableLine(): THREE.Line {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CABLE_POINTS * 3), 3));
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: '#1d1b18' }));
  line.frustumCulled = false;
  scene.add(line);
  return line;
}

/** Lays a cable from `a` to `b`, sagging when slack, straight when it pulls. */
function hangCable(line: THREE.Line, a: THREE.Vector3, b: THREE.Vector3, sag: number): void {
  const at = line.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let n = 0; n < CABLE_POINTS; n += 1) {
    const t = n / (CABLE_POINTS - 1);
    at.setXYZ(n, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag, a.z + (b.z - a.z) * t);
  }
  at.needsUpdate = true;
}

function removeTow(): void {
  if (!towTruck) return;
  if (towTruck.tow) towCrewIn(towTruck.tow, true);
  towTruck.vehicle.model.root.removeFromParent();
  traffic = traffic.filter((driver) => driver !== towTruck);
  towTruck = null;
}

/** Takes a wreck off the road for good: a fresh vehicle waits to enter the stretch in its slot. */
function haulAway(wreck: Driver): THREE.Object3D {
  if (wreck.patrol) {
    traffic = traffic.filter((driver) => driver !== wreck);
    wreck.patrol.driver = null;
    return wreck.vehicle.model.root;
  }
  const slot = traffic.indexOf(wreck);
  const fresh = spawnDriver(slot);
  traffic[slot] = fresh;
  return wreck.vehicle.model.root;
}

const BED = new THREE.Vector3();
const BED_QUATERNION = new THREE.Quaternion();
function towing(dt: number): void {
  const driver = towTruck;
  const job = driver?.tow;
  if (!driver || !job) return;
  const v = driver.vehicle;
  // Amber lamps on the cab roof, one then the other.
  const flash = Math.floor(clockTime * 4) % 2;
  v.model.beacons.forEach((lamp, index) => {
    (lamp.material as THREE.MeshLambertMaterial).color.set(job.phase !== 'leaving' && index === flash ? '#ffb020' : '#6a4410');
  });
  if (!driver.aboard || v.wrecked) {
    if (job.operator) towCrewIn(job, true);
    job.phase = 'leaving';
    return;
  }
  if (job.phase === 'coming') {
    const target = job.target;
    if (!target || !traffic.includes(target)) {
      job.phase = 'leaving';
      return;
    }
    const at = track.locate(target.vehicle.x, target.vehicle.z, v.trackIndex);
    const gap = driver.direction * track.between(v.trackIndex, at.index);
    // Held up by another wreck or a queue that won't move: it winches from where it got to,
    // soon when close, after a while from up to a winch cable's length off.
    const wait = Math.abs(gap) < 18 ? 6 : Math.abs(gap) < 35 ? 15 : Infinity;
    job.timer = v.speed < 0.3 && wait < Infinity ? job.timer + dt : 0;
    if ((gap < -6 && v.speed < 0.4) || job.timer > wait) {
      job.phase = 'stopped';
      job.timer = 0;
    }
    return;
  }
  if (job.phase !== 'stopped') return;
  const model = v.model;
  // The winch at the back of the bed, and the ground behind the truck where he takes the cable.
  const winch = model.root.localToWorld(new THREE.Vector3(0, model.chassis.position.y + 1.05, -model.length / 2 + 0.1));
  const behind = { x: v.x - Math.sin(v.heading) * (v.halfLength + 0.6), z: v.z - Math.cos(v.heading) * (v.halfLength + 0.6) };
  const op = job.operator;
  const reached = (at: { x: number; z: number }, within = 0.6): boolean => !!op && (!op.target || Math.hypot(op.x - at.x, op.z - at.z) < within);
  if (!job.step) {
    const door = doorOf(v);
    const walker = new Walker(door.x, door.z, v.heading + Math.PI / 2, '#d8782a');
    walker.target = behind;
    walkers.push(walker);
    scene.add(walker.figure, walker.shadow);
    job.operator = walker;
    job.step = 'out';
    job.timer = 0;
    return;
  }
  job.timer += dt;
  if (!op) {
    job.phase = 'leaving';
    return;
  }
  const hands = new THREE.Vector3(op.x, 0.95, op.z);
  if (job.step === 'out') {
    if (reached(behind) || job.timer > 12) {
      job.cable = cableLine();
      op.carry = 'front';
      job.step = 'cable';
      job.timer = 0;
    }
    return;
  }
  const wreck = job.target?.vehicle;
  if (job.step === 'cable') {
    if (!wreck || !job.target || !traffic.includes(job.target)) {
      towCrewIn(job, true);
      job.phase = 'leaving';
      return;
    }
    // To the wreck's end nearer the truck, a step out from its bumper.
    const sin = Math.sin(wreck.heading);
    const cos = Math.cos(wreck.heading);
    const ends = [1, -1].map((sign) => ({ sign, x: wreck.x + sin * (wreck.halfLength + 0.5) * sign, z: wreck.z + cos * (wreck.halfLength + 0.5) * sign }));
    const end = ends.sort((a, b) => Math.hypot(a.x - winch.x, a.z - winch.z) - Math.hypot(b.x - winch.x, b.z - winch.z))[0]!;
    op.target = { x: end.x, z: end.z };
    if (job.cable) hangCable(job.cable, winch, hands, 0.12 + 0.02 * winch.distanceTo(hands));
    if (Math.hypot(op.x - end.x, op.z - end.z) < 0.7 || job.timer > 15) {
      op.target = null;
      op.crouch = true;
      op.carry = null;
      op.heading = Math.atan2(wreck.x - op.x, wreck.z - op.z);
      const hook = new THREE.Vector3(wreck.x + sin * wreck.halfLength * end.sign, 0.35, wreck.z + cos * wreck.halfLength * end.sign);
      job.hook = wreck.model.root.worldToLocal(hook);
      job.step = 'hook';
      job.timer = 0;
    }
    return;
  }
  if (job.step === 'hook') {
    if (job.cable && wreck && job.hook) hangCable(job.cable, winch, wreck.model.root.localToWorld(job.hook.clone()), 0.25);
    if (job.timer > 1.4 && job.target) {
      // Hooked: back to the controls at the tail (owner, 21/12: the winch is worked from there).
      op.crouch = false;
      op.target = { x: behind.x + Math.cos(v.heading) * 1.1, z: behind.z - Math.sin(v.heading) * 1.1 };
      job.wait = 0;
      const root = haulAway(job.target);
      job.load = root;
      job.from = { position: root.position.clone(), quaternion: root.quaternion.clone() };
      job.target = null;
      job.step = 'winch';
      job.timer = 0;
    }
    return;
  }
  if (job.step === 'winch' && job.load && job.from) {
    // Nothing moves until he is at the controls (or has tried for a while).
    const controls = { x: behind.x + Math.cos(v.heading) * 1.1, z: behind.z - Math.sin(v.heading) * 1.1 };
    if (Math.hypot(op.x - controls.x, op.z - controls.z) > 0.9 && job.wait < 8 && job.timer < 0.1) {
      job.wait += dt;
      job.timer = 0;
      if (job.cable && job.hook) hangCable(job.cable, winch, job.load.localToWorld(job.hook.clone()), 0.25);
      return;
    }
    if (job.timer < 0.1) op.heading = Math.atan2(winch.x - op.x, winch.z - op.z);
    const t = Math.min(1, job.timer / 3.5);
    const ease = t * t * (3 - 2 * t);
    BED.set(0, model.chassis.position.y + 1.36, -model.length * 0.2);
    model.root.localToWorld(BED);
    model.root.getWorldQuaternion(BED_QUATERNION);
    const load = job.load;
    load.position.lerpVectors(job.from.position, BED, ease);
    // Up and over: a little arc as it comes up the ramp.
    load.position.y += Math.sin(ease * Math.PI) * 0.6;
    load.quaternion.slerpQuaternions(job.from.quaternion, BED_QUATERNION, ease);
    // Taut while it pulls.
    if (job.cable && job.hook) hangCable(job.cable, winch, load.localToWorld(job.hook.clone()), 0);
    if (t < 1) return;
    model.root.attach(load);
    job.load = null;
    job.from = null;
    job.cable?.removeFromParent();
    job.cable = null;
    // With a pound at the post the wreck ends up there.
    if (base.impound(load.clone())) note('Guincho: veículo removido, vai para o pátio do posto.', true);
    else note('Guincho: veículo removido.', true);
    op.target = doorOf(v);
    job.step = 'back';
    job.timer = 0;
    return;
  }
  // Back in the cab, and off.
  const door = doorOf(v);
  if (!op.target) op.target = door;
  if (Math.hypot(op.x - door.x, op.z - door.z) < 0.8 || job.timer > 15) {
    towCrewIn(job);
    job.phase = 'leaving';
  }
}

// --- the JC 20 guincho: the player's own tow (owner, 21/12)

/**
 * The car on the wrecker: hooked by one end, winched in to the underlift, its hooked end lifted
 * off the road and its other wheels rolling behind, like a trailer.
 */
interface Hitch {
  truck: Vehicle;
  /** The towed car's model (out of the traffic for good). */
  model: THREE.Object3D;
  /** Hook to far wheels, m. */
  span: number;
  /** Which end is hooked: 1 its front, -1 its back. */
  end: 1 | -1;
  /**
   * 'hooked': the cable on the car, slack; 'pull': the winch winding it in; 'held': at the forks.
   * The winch and the forks are worked from the controls at the back (owner, 21/12).
   */
  stage: 'hooked' | 'pull' | 'held';
  /** Where the forks are going: 1 up, 0 down. */
  liftWant: 0 | 1;
  /** The hooked end and the far end, on the ground. */
  hook: THREE.Vector3;
  far: THREE.Vector3;
  /** 0..1: the underlift raising the hooked end. */
  lift: number;
  cable: THREE.Line | null;
}
let hitch: Hitch | null = null;
/** The wrecker whose cable the officer is holding, and the cable. */
let cableFrom: Vehicle | null = null;
let handCable: THREE.Line | null = null;
/** How far the winch cable reaches, m. */
const CABLE_REACH = 22;
/** How high the underlift raises the hooked end, m. */
const LIFT_HEIGHT = 0.5;
/** The first press of E in the garage: a second within a few seconds buys the wrecker. */
let buyAsked = -1;

function wreckers(): Vehicle[] {
  return [player, ...parked].filter(isWrecker);
}
function winchOf(v: Vehicle): THREE.Vector3 {
  return v.model.chassis.localToWorld((v.model.root.userData.winch as THREE.Vector3).clone());
}
/** The underlift's forks, down on the road behind the wrecker. */
function liftOf(v: Vehicle): THREE.Vector3 {
  const lift = v.model.root.userData.lift as THREE.Object3D;
  const tip = v.model.chassis.localToWorld(lift.position.clone().add(new THREE.Vector3(0, 0, -1.0)));
  tip.y = 0;
  return tip;
}
function behindOf(v: Vehicle): { x: number; z: number } {
  const back = v.halfLength + 0.7;
  return { x: v.x - Math.sin(v.heading) * back, z: v.z - Math.cos(v.heading) * back };
}
/** A wrecked or held car with an end near (x, z), and which end. */
function towableAt(x: number, z: number): { driver: Driver; end: 1 | -1 } | null {
  for (const driver of traffic) {
    const v = driver.vehicle;
    if (driver.waiting || driver.rescue || driver.tow || (driver.aboard && !v.wrecked)) continue;
    if (towTruck?.tow?.target === driver) continue;
    for (const end of [1, -1] as const) {
      const ex = v.x + Math.sin(v.heading) * (v.halfLength + 0.4) * end;
      const ez = v.z + Math.cos(v.heading) * (v.halfLength + 0.4) * end;
      if (Math.hypot(x - ex, z - ez) < 1.9) return { driver, end };
    }
  }
  return null;
}

/** The wrecker's names for the guide line on foot. */
function towUse(x: number, z: number): string | null {
  if (cableFrom) {
    if (towableAt(x, z)) return 'engatar o cabo (E)';
    const back = behindOf(cableFrom);
    if (Math.hypot(x - back.x, z - back.z) < 1.8) return 'guardar o cabo (E)';
    return null;
  }
  for (const w of wreckers()) {
    const back = behindOf(w);
    if (Math.hypot(x - back.x, z - back.z) > 1.8) continue;
    return 'guincho: controles (E)';
  }
  return null;
}

/** E on foot at the wrecker or with its cable; false if it was not for the tow. */
function towKey(): boolean {
  if (!onFoot) return false;
  if (cableFrom) {
    if (towableAt(onFoot.x, onFoot.z)) {
      hookCable();
      return true;
    }
    const back = behindOf(cableFrom);
    if (Math.hypot(onFoot.x - back.x, onFoot.z - back.z) < 1.8) {
      putCableBack();
      note('Cabo de volta no guincho.');
      return true;
    }
    note('Leve o cabo até a frente ou a traseira de um carro batido ou retido, e aperte E.');
    return true;
  }
  for (const w of wreckers()) {
    const back = behindOf(w);
    if (Math.hypot(onFoot.x - back.x, onFoot.z - back.z) > 1.8) continue;
    openTowMenu(w);
    return true;
  }
  return false;
}

function takeCable(w: Vehicle | null = wreckers()[0] ?? null): void {
  if (!w || !onFoot || hitch) return;
  cableFrom = w;
  handCable?.removeFromParent();
  handCable = cableLine();
  onFoot.carry = 'front';
  note(`Cabo do guincho na mão (alcança ${CABLE_REACH} m): até a frente ou a traseira do carro, e E.`);
}

function putCableBack(): void {
  cableFrom = null;
  handCable?.removeFromParent();
  handCable = null;
  if (onFoot) onFoot.carry = null;
}

/** Hooks the cable to the car at hand: it leaves the traffic and the winch takes it in. */
function hookCable(): void {
  if (!onFoot || !cableFrom) return;
  const found = towableAt(onFoot.x, onFoot.z);
  if (!found) return;
  const v = found.driver.vehicle;
  const sin = Math.sin(v.heading);
  const cos = Math.cos(v.heading);
  const span = v.halfLength * 1.7;
  const hook = new THREE.Vector3(v.x + sin * v.halfLength * found.end, 0, v.z + cos * v.halfLength * found.end);
  const far = new THREE.Vector3(hook.x - sin * span * found.end, 0, hook.z - cos * span * found.end);
  const model = haulAway(found.driver);
  const truck = cableFrom;
  putCableBack();
  hitch = { truck, model, span, end: found.end, stage: 'hooked', liftWant: 0, hook, far, lift: 0, cable: cableLine() };
  note('Engatado. Volte para a traseira do guincho e enrole o cabo (E: controles).');
}

/** Lets the towed car down: only in the post's impound lot, where it stays. */
function releaseTow(): void {
  if (!hitch) return;
  if (hitch.stage !== 'held') {
    note('Enrole o cabo primeiro: o carro tem que estar no garfo.');
    return;
  }
  if (hitch.lift > 0.02) {
    note('Baixe o garfo antes de soltar.');
    return;
  }
  const at = hitch.model.position;
  if (!base.rooms.some((room) => room.kind === 'patio')) {
    note('O posto não tem pátio de apreensão: construa um nas obras (O).');
    return;
  }
  if (!base.within('patio', at.x, at.z)) {
    note('Solte o carro dentro do pátio de apreensão do posto.');
    return;
  }
  if (!base.impound(hitch.model)) {
    note('Pátio cheio.');
    return;
  }
  hitch.cable?.removeFromParent();
  hitch = null;
  note(`Carro no pátio de apreensão (${base.impounded} lá).`);
}

/** Off the wrecker at once (a reset): the towed car goes with it. */
function dropTow(keep: boolean): void {
  putCableBack();
  if (hitch) {
    hitch.cable?.removeFromParent();
    if (!keep) hitch.model.removeFromParent();
  }
  hitch = null;
}

function towUpdate(dt: number): void {
  // The underlift folds down when there is a car to take and up when empty.
  for (const w of wreckers()) {
    const lift = w.model.root.userData.lift as THREE.Object3D;
    const want = hitch?.truck === w ? 0 : 1.25;
    lift.rotation.x += (want - lift.rotation.x) * Math.min(1, dt * 2.5);
  }
  if (cableFrom) {
    if (!onFoot || onFoot.down || !wreckers().includes(cableFrom)) {
      putCableBack();
    } else {
      const winch = winchOf(cableFrom);
      const hands = new THREE.Vector3(onFoot.x, onFoot.height + 0.95, onFoot.z);
      if (Math.hypot(hands.x - winch.x, hands.z - winch.z) > CABLE_REACH) {
        putCableBack();
        note('O cabo não alcança: voltou para o guincho.');
      } else if (handCable) hangCable(handCable, winch, hands, 0.15 + 0.03 * winch.distanceTo(hands));
    }
  }
  if (towMenuOpen) {
    if (!onFoot || Math.hypot(onFoot.x - behindOf(towMenuOpen).x, onFoot.z - behindOf(towMenuOpen).z) > 2.5) closeTowMenu();
    else renderTowMenu();
  }
  const h = hitch;
  if (!h) return;
  const target = liftOf(h.truck);
  const back = behindOf(h.truck);
  const atControls = !!onFoot && Math.hypot(onFoot.x - back.x, onFoot.z - back.z) < 2.5;
  if (h.stage === 'pull') {
    // The winch draws the hooked end to the forks, while someone stands at its controls.
    const gap = Math.hypot(target.x - h.hook.x, target.z - h.hook.z);
    const step = atControls ? Math.min(gap, dt * 2.2) : 0;
    if (gap > 0.001) {
      h.hook.x += ((target.x - h.hook.x) / gap) * step;
      h.hook.z += ((target.z - h.hook.z) / gap) * step;
    }
    if (gap < 0.15) {
      h.stage = 'held';
      h.cable?.removeFromParent();
      h.cable = null;
      note('Carro no garfo. Erga o garfo (E: controles) e reboque até o pátio.');
    }
  } else if (h.stage === 'held') h.hook.copy(target);
  // The forks go up or down only from the controls, too.
  if (h.stage === 'held' && atControls) h.lift = h.liftWant ? Math.min(1, h.lift + dt / 1.5) : Math.max(0, h.lift - dt / 1.5);

  // The far wheels trail behind the hook, as a trailer's do.
  const dx = h.hook.x - h.far.x;
  const dz = h.hook.z - h.far.z;
  const d = Math.hypot(dx, dz) || 1;
  h.far.set(h.hook.x - (dx / d) * h.span, 0, h.hook.z - (dz / d) * h.span);
  const rise = LIFT_HEIGHT * h.lift * h.lift * (3 - 2 * h.lift);
  const front = h.end === 1 ? { x: dx, z: dz } : { x: -dx, z: -dz };
  h.model.rotation.order = 'YXZ';
  h.model.rotation.set(-h.end * Math.asin(rise / (h.span * 1.18)), Math.atan2(front.x, front.z), 0);
  // The model's middle sits between its ends, a little past the far wheels' line.
  const mid = { x: (h.hook.x + h.far.x) / 2 + (dx / d) * (h.span / 1.7 - h.span / 2), z: (h.hook.z + h.far.z) / 2 + (dz / d) * (h.span / 1.7 - h.span / 2) };
  h.model.position.set(mid.x, rise * 0.55, mid.z);
  if (h.cable) hangCable(h.cable, winchOf(h.truck), new THREE.Vector3(h.hook.x, 0.4, h.hook.z), h.stage === 'hooked' ? 0.15 + 0.03 * Math.hypot(h.hook.x - h.truck.x, h.hook.z - h.truck.z) : 0);
}

// The controls at the back of the wrecker: a small menu (owner, 21/12: you work the winch
// standing at the tail). Numbers, arrows and Enter, or the mouse; Esc or walking off closes it.
const towMenu = document.createElement('div');
towMenu.style.cssText =
  'position:fixed;left:50%;bottom:150px;transform:translateX(-50%);min-width:250px;font:13px monospace;color:#f2efe6;background:rgba(20,22,18,0.9);border:1px solid #c9a33c;padding:6px 0;display:none;z-index:6';
document.body.appendChild(towMenu);
let towMenuOpen: Vehicle | null = null;
let towMenuPick = 0;
let towMenuShown = '';

/** What the controls offer now, each with what it does. */
function towOptions(w: Vehicle): [string, () => void][] {
  const mine = hitch?.truck === w ? hitch : null;
  const options: [string, () => void][] = [];
  if (!hitch && !cableFrom) options.push(['Pegar o cabo', () => takeCable(w)]);
  if (cableFrom === w) options.push(['Guardar o cabo', () => putCableBack()]);
  if (mine?.stage === 'hooked') options.push(['Enrolar o cabo (puxa o carro)', () => (mine.stage = 'pull')]);
  if (mine?.stage === 'pull') options.push(['Parar o guincho', () => (mine.stage = 'hooked')]);
  if (mine?.stage === 'held') {
    options.push(mine.liftWant ? ['Baixar o garfo', () => (mine.liftWant = 0)] : ['Erguer o garfo', () => (mine.liftWant = 1)]);
    options.push(['Soltar o carro (no pátio)', () => releaseTow()]);
  }
  if (hitch && !mine) options.push(['O cabo está em outro guincho', () => undefined]);
  options.push(['Fechar', () => undefined]);
  return options;
}

function openTowMenu(w: Vehicle): void {
  towMenuOpen = w;
  towMenuPick = 0;
  towMenuShown = '';
  renderTowMenu();
}

function closeTowMenu(): void {
  towMenuOpen = null;
  towMenu.style.display = 'none';
}

function renderTowMenu(): void {
  const w = towMenuOpen;
  if (!w) return;
  const options = towOptions(w);
  towMenuPick = Math.min(towMenuPick, options.length - 1);
  const lift = hitch?.truck === w && hitch.stage === 'held' ? ` · garfo ${Math.round(hitch.lift * 100)}%` : '';
  const shown = options.map(([label]) => label).join('|') + towMenuPick + lift;
  if (shown === towMenuShown) return;
  towMenuShown = shown;
  towMenu.style.display = 'block';
  towMenu.innerHTML = '';
  const head = document.createElement('div');
  head.textContent = `GUINCHO${lift}`;
  head.style.cssText = 'color:#c9a33c;padding:0 10px 4px;letter-spacing:2px';
  towMenu.appendChild(head);
  options.forEach(([label], n) => {
    const row = document.createElement('div');
    row.textContent = `${n + 1}  ${label}`;
    row.style.cssText = `padding:2px 10px;cursor:pointer;${n === towMenuPick ? 'background:#e9e3d2;color:#1d1b18' : ''}`;
    row.addEventListener('mouseenter', () => {
      towMenuPick = n;
      renderTowMenu();
    });
    row.addEventListener('click', () => chooseTow(n));
    towMenu.appendChild(row);
  });
}

function chooseTow(n: number): void {
  const w = towMenuOpen;
  if (!w) return;
  const option = towOptions(w)[n];
  if (!option) return;
  option[1]();
  if (option[0] === 'Fechar' || option[0] === 'Pegar o cabo' || !towMenuOpen) closeTowMenu();
  else renderTowMenu();
}

/** The menu's work by name, for tests: 'cabo', 'enrolar', 'erguer', 'baixar', 'soltar'. */
function towAct(what: string): string {
  const w = towMenuOpen ?? hitch?.truck ?? wreckers()[0];
  if (!w) return 'sem guincho';
  const words: Record<string, string> = { cabo: 'Pegar o cabo', enrolar: 'Enrolar', erguer: 'Erguer', baixar: 'Baixar', soltar: 'Soltar o carro' };
  const option = towOptions(w).find(([label]) => label.startsWith(words[what] ?? '?'));
  if (!option) return `sem "${what}" agora`;
  option[1]();
  return option[0];
}

window.addEventListener(
  'keydown',
  (event) => {
    if (!towMenuOpen) return;
    const options = towOptions(towMenuOpen);
    const digit = /^Digit([1-9])$/.exec(event.code);
    if (digit) chooseTow(Number(digit[1]) - 1);
    else if (event.code === 'ArrowUp' || event.code === 'KeyW') towMenuPick = (towMenuPick + options.length - 1) % options.length;
    else if (event.code === 'ArrowDown' || event.code === 'KeyS') towMenuPick = (towMenuPick + 1) % options.length;
    else if (event.code === 'Enter' || event.code === 'Space' || event.code === 'KeyE') chooseTow(towMenuPick);
    else if (event.code === 'Escape') closeTowMenu();
    else return;
    event.preventDefault();
    event.stopImmediatePropagation();
    renderTowMenu();
  },
  true,
);

/** E in the garage (campaign): the first press says the price, the second buys the wrecker. */
function buyWrecker(): boolean {
  if (!onFoot || gameMode !== 'campanha' || wreckerOwned || !base.within('garagem', onFoot.x, onFoot.z)) return false;
  if (clockTime - buyAsked > 4) {
    buyAsked = clockTime;
    note(`A JC 20 guincho custa Cr$ ${WRECKER_COST} mil (verba: Cr$ ${base.budget} mil). E de novo para comprar.`);
    return true;
  }
  buyAsked = -1;
  if (base.budget < WRECKER_COST) {
    note(`Verba insuficiente: a JC 20 guincho custa Cr$ ${WRECKER_COST} mil.`);
    return true;
  }
  base.budget -= WRECKER_COST;
  wreckerOwned = true;
  parkAt(new Vehicle(wreckerModel(), DUALLY), 30);
  note(`Comprada: a JC 20 guincho está no pátio da frente. Verba: Cr$ ${base.budget} mil.`);
  return true;
}

/**
 * Free play's post, built at once and furnished: the pound, the workshop and the garage by the
 * road side of the lot, the pump, the armoury, the mess and the quarters, the range behind.
 */
function buildFullPost(): void {
  const budget = base.budget;
  base.budget = 1e9;
  const rooms: [Parameters<typeof base.addRoom>[0], number, number, number, number][] = [
    ['patio', 0, 0, 6, 6],
    ['oficina', 6, 0, 4, 4],
    ['garagem', 10, 0, 4, 4],
    ['bomba', 14, 0, 2, 2],
    ['armas', 16, 0, 3, 3],
    ['refeitorio', 19, 0, 3, 3],
    ['alojamento', 22, 0, 2, 4],
    ['tiro', 6, 8, 6, 2],
  ];
  for (const [kind, i, j, along, out] of rooms) base.addRoom(kind, i, j, along, out);
  const items: [Parameters<typeof base.addItem>[0], number, number, boolean?][] = [
    ['elevador', 6, 0],
    ['bancada', 8, 0],
    ['vagaReserva', 10, 0],
    ['vagaReserva', 12, 0],
    ['balcao', 16, 0],
    ['rackEscopeta', 16, 2],
    ['rackSubmetralhadora', 17, 2],
    ['rackFuzil', 18, 2],
    ['mesa', 19, 1],
    ['fogao', 21, 0],
    ['geladeira', 21, 1],
    ['beliche', 22, 0],
    ['beliche', 23, 0],
    ['beliche', 22, 1],
    ['beliche', 23, 1],
    ['armario', 22, 3],
    ['armario', 23, 3],
    ['raia', 6, 8, true],
    ['raia', 6, 9, true],
  ];
  for (const [kind, i, j, turned] of items) base.addItem(kind, i, j, turned ?? false);
  // A door in the front wall of each closed room.
  for (const [i, j] of [
    [17, 0],
    [20, 0],
    [22, 0],
    [8, 8],
  ]) base.cutDoor(`o${i},${j}`);
  base.budget = budget;
}

// --- the ambulance

let ambulance: Driver | null = null;
/** A line from the radio in the HUD, for a few seconds. */
let radio = { text: '', time: 0 };
/** The last thing heard on the radio, for the radio's display on the dashboard. */
let radioLine = '';
// --- calls from the Central: an accident or a breakdown somewhere on the roads, at a km

type CallKind = 'acidente' | 'pane';
interface Call {
  kind: CallKind;
  /** The road sample it happened at, and which side of the road. */
  index: number;
  side: 1 | -1;
  x: number;
  z: number;
  phase: 'offered' | 'going' | 'there';
  /** Seconds in this phase: an offer not answered in time goes to another patrol. */
  timer: number;
  /** Clock time it was accepted, for the time to get there. */
  since: number;
  /** The scene, once the patrol is near enough for it to be on the map. */
  driver: Driver | null;
  victim: Victim | null;
  /** Seconds the officer has stood by the broken-down car. */
  talk: number;
}
const CALL_TEXT: Record<CallKind, string> = { acidente: 'acidente com vítima', pane: 'veículo quebrado no acostamento' };
let call: Call | null = null;
/** Seconds to the next call. */
let callTimer = 45;
const calls = { done: 0, refused: 0, arrival: 0 };

/** A paved stretch some 1.5 to 6 km from the patrol, clear of junctions and road ends. */
function callSite(): number | null {
  for (let tries = 0; tries < 80; tries += 1) {
    const index = Math.floor(Math.random() * track.count);
    if (kilometre(track, index) === null) continue;
    const { first, last } = track.strand(index);
    if (index < first + 150 || index > last - 150) continue;
    if (track.meets.some(({ main }) => Math.abs(main - index) < 120)) continue;
    const distance = Math.hypot(track.x(index) - player.x, track.z(index) - player.z);
    if (distance > 1500 && distance < 6000) return index;
  }
  return null;
}

function offerCall(): void {
  const index = callSite();
  if (index === null) return;
  const kind: CallKind = Math.random() < 0.6 ? 'acidente' : 'pane';
  const side: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
  const at = track.offset(index, side * (layout.edge(index, side) + 2.5));
  call = { kind, index, side, x: at.x, z: at.z, phase: 'offered', timer: 0, since: 0, driver: null, victim: null, talk: 0 };
  note(`Central: ${CALL_TEXT[kind]} ${radioPlace(index)}. Viatura, pode atender?`, true);
}

function answerCall(): void {
  if (!call || call.phase !== 'offered') return;
  call.phase = 'going';
  call.timer = 0;
  call.since = clockTime;
  note(`Viatura: QSL, a caminho ${radioPlace(call.index)}.`, true);
  guide = { route: null, timer: 2.5, said: new Set() };
}

/** Down arrow: the offer goes to the free patrol nearest the call, at once. */
function passCall(): void {
  const c = call;
  if (!c || c.phase !== 'offered') return;
  const other = dispatch(c);
  if (!other) {
    note('Central: nenhuma outra viatura livre. Esse é seu.', true);
    return;
  }
  call = null;
  callTimer = 90 + Math.random() * 60;
  note(`Central: ${callSign(other.officer)}, ${other.officer.rank} ${other.officer.name}, atenda ${radioPlace(c.index)}. ${callSign(other.officer)}: QSL, a caminho.`, true);
}

/** Puts the scene on the road: a borrowed vehicle from the traffic pool, off at the shoulder. */
function stageCall(c: Call): void {
  const driver = traffic.find((d) => d.waiting && !d.vehicle.model.rider && d.vehicle.halfWidth < 1.2);
  if (!driver) return;
  const v = driver.vehicle;
  driver.waiting = false;
  driver.call = true;
  driver.direction = c.side;
  driver.road = track.strand(c.index).first;
  v.model.root.visible = true;
  const heading = track.heading(c.index) + (c.side < 0 ? Math.PI : 0);
  v.trackIndex = c.index;
  c.driver = driver;
  if (c.kind === 'pane') {
    v.place(c.x, c.z, heading, 0);
    driver.breakdown = true;
    return;
  }
  // Off the road and over: on its side or its roof, broken, the driver thrown clear.
  v.place(c.x, c.z, heading + (Math.random() - 0.5) * 1.6, 0);
  v.roll = (Math.random() < 0.5 ? 1 : -1) * (Math.random() < 0.4 ? Math.PI : Math.PI / 2);
  v.wrecked = true;
  v.health = 0.1;
  driver.aboard = false;
  const figure = buildFigure(SHIRTS[victims % SHIRTS.length] ?? '#f2d24a');
  const out = track.offset(c.index, c.side * (layout.edge(c.index, c.side) + 6));
  figure.position.set(out.x, 0.4, out.z);
  c.victim = casualties.add(debris.launch(figure, new THREE.Vector3(0, 0.5, 0), 0.32, 70, true), 10, shirtOf(figure));
  victims += 1;
}

// --- the partner in the passenger seat reads the way to the call off the map

let guide: { route: Route | null; timer: number; said: Set<string> } = { route: null, timer: 0, said: new Set() };

function partner(text: string, key: string): void {
  if (guide.said.has(key)) return;
  guide.said.add(key);
  note(`Parceiro: ${text}`);
}

/** Metres, the way people say them: "uns 400 m", "1,5 km". */
function spoken(metres: number): string {
  return metres < 950 ? `${Math.max(100, Math.round(metres / 100) * 100)} m` : `${(Math.round(metres / 500) / 2).toFixed(1).replace('.', ',').replace(',0', '')} km`;
}

function guiding(dt: number): void {
  const c = call;
  if (!c || c.phase !== 'going' || onFoot || !playerAboard) return;
  guide.timer -= dt;
  if (guide.timer <= 0) {
    guide.timer = 1.5;
    guide.route = route(track, player.trackIndex, c.index);
  }
  const way = guide.route;
  if (!way) return;
  const facing: 1 | -1 = Math.cos(player.heading - track.heading(player.trackIndex)) >= 0 ? 1 : -1;
  const next = way.steps[0];
  const room = next ? next.distance : way.length;
  if (facing !== way.first && room > 60 && player.speed > 3) {
    partner('o chamado é pro outro lado, dá meia-volta.', `back${Math.floor(clockTime / 30)}`);
    return;
  }
  if (next) {
    const key = `${next.meet.name}:${next.at}`;
    if (!guide.said.has(key + 'first')) partner(`em ${spoken(next.distance)}, ${next.say.charAt(0).toLowerCase()}${next.say.slice(1)}`, key + 'first');
    else if (next.distance < 600 && next.distance > 250) partner(`daqui a ${spoken(next.distance)}: ${next.say.charAt(0).toLowerCase()}${next.say.slice(1)}`, key + 'far');
    else if (next.distance < 160) partner(`agora! ${next.say}`, key + 'now');
    return;
  }
  const side = way.last === c.side ? 'do lado direito' : 'do lado esquerdo';
  if (!guide.said.has('road')) partner(`é nessa estrada mesmo, uns ${spoken(way.length)} ${side}.`, 'road');
  else if (way.length < 900 && way.length > 300) partner(`tá chegando, uns ${spoken(way.length)}, ${side}.`, 'close');
  else if (way.length < 250) partner(`ali, ó, ${side}!`, 'there');
}

function closeCall(text: string): void {
  if (!call) return;
  // The superintendency pays the post for each call seen through.
  base.budget += 30;
  me.morale = Math.min(1, me.morale + 0.05);
  if (call.driver) {
    call.driver.call = false;
    call.driver.breakdown = false;
  }
  call = null;
  callTimer = 120 + Math.random() * 90;
  note(text, true);
}

function calling(dt: number): void {
  if (!call) {
    callTimer -= dt;
    if (callTimer <= 0) {
      callTimer = 30;
      offerCall();
    }
    return;
  }
  const c = call;
  c.timer += dt;
  if (c.phase === 'offered') {
    if (c.timer > 25) {
      calls.refused += 1;
      call = null;
      callTimer = 90 + Math.random() * 60;
      const other = dispatch(c);
      note(other ? `Central: sem resposta. ${callSign(other.officer)}, atenda ${radioPlace(c.index)}. ${callSign(other.officer)}: QSL, a caminho.` : 'Central: sem resposta, e nenhuma viatura livre. Ocorrência em espera.', true);
    }
    return;
  }
  const here = onFoot ?? player;
  const distance = Math.hypot(c.x - here.x, c.z - here.z);
  if (!c.driver && distance < 600) stageCall(c);
  if (c.phase === 'going' && distance < 40) {
    c.phase = 'there';
    calls.arrival = clockTime - c.since;
    note(`Viatura no local. Chegada em ${Math.round(calls.arrival / 60)} min ${Math.round(calls.arrival % 60)} s.`);
  }
  if (c.phase !== 'there' || !c.driver) return;
  if (c.kind === 'pane') {
    // Standing by the driver's window a moment: help is sorted and the car gets going.
    const door = doorOf(c.driver.vehicle);
    if (onFoot && !onFoot.down && Math.hypot(onFoot.x - door.x, onFoot.z - door.z) < 3.5) c.talk += dt;
    if (c.talk > 3) {
      calls.done += 1;
      me.closed += 1;
      me.conduct = Math.min(1, me.conduct + 0.02);
      closeCall('Motorista: valeu, seu guarda, pegou no tranco! Central: ocorrência encerrada.');
    }
    return;
  }
  // The accident is closed once the casualty is seen to and the wreck is towed off.
  const victimDone = !c.victim || (c.victim.state !== 'down' && c.victim.state !== 'stable');
  const towed = !traffic.includes(c.driver);
  if (victimDone && towed) {
    calls.done += 1;
    me.closed += 1;
    me.conduct = Math.min(1, me.conduct + 0.02);
    closeCall(c.victim?.state === 'dead' ? 'Central: ocorrência encerrada, com óbito.' : 'Central: ocorrência encerrada. Bom trabalho.');
  }
}

/** The tally of calls, on the HUD strip. */
function callLine(): string {
  return calls.done + calls.refused ? `  <span class="dim">chamados ${calls.done}${calls.refused ? ` · perdidos ${calls.refused}` : ''}</span>` : '';
}

/** The call in the radio's balloon: what, where and how far. */
function callBalloon(): string {
  if (!call) return '';
  const km = (Math.hypot(call.x - player.x, call.z - player.z) / 1000).toFixed(1).replace('.', ',');
  const where = radioPlace(call.index).replace(/^na /, '');
  if (call.phase === 'offered') return `CHAMADO: ${CALL_TEXT[call.kind]}, ${where}. ↑ atende, ↓ passa (${Math.ceil(25 - call.timer)} s)`;
  return `CHAMADO: ${CALL_TEXT[call.kind]}, ${where}. ${call.phase === 'there' ? 'No local.' : km + ' km'}`;
}

// --- the post's other patrols: on the road map while far, real cars on the road when near

interface Job {
  kind: CallKind;
  index: number;
  x: number;
  z: number;
  /** Where the patrol set off from, and the seconds the trip takes and the work after. */
  from: { x: number; z: number };
  trip: number;
  work: number;
  timer: number;
}
interface Patrol {
  officer: Officer;
  /** Where it is on the roads while out of sight: a sample, the way it runs, and the fraction. */
  index: number;
  direction: 1 | -1;
  /** The car, while it is near enough to be on the road. */
  driver: Driver | null;
  job: Job | null;
  /** Out of the shift: its car was wrecked. */
  out: boolean;
}
let patrols: Patrol[] = [];
/** The officer the player is now. */
let me: Officer = crew()[0]!;
const PATROL_CRUISE = 22;

function startPatrols(): void {
  for (const patrol of patrols) if (patrol.driver) patrol.driver.vehicle.model.root.removeFromParent();
  const paved = track.strands.filter(({ code, first, last }) => code !== 'terra' && last - first > 3000);
  const [first, ...others] = crew();
  me = first!;
  patrols = others.map((officer, n) => {
    const strand = paved[(n * 3 + 1) % paved.length] ?? track.strands[0]!;
    return { officer, index: Math.round((strand.first + strand.last) / 2), direction: n % 2 ? -1 : 1, driver: null, job: null, out: false };
  });
}

/** The free patrol nearest a call takes it; null if none is free. */
function dispatch(c: { kind: CallKind; index: number; x: number; z: number }): Patrol | null {
  let best: Patrol | null = null;
  let bestDistance = Infinity;
  for (const patrol of patrols) {
    if (patrol.job || patrol.out) continue;
    const at = patrolAt(patrol);
    const distance = Math.hypot(at.x - c.x, at.z - c.z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = patrol;
    }
  }
  if (!best) return null;
  const from = patrolAt(best);
  if (best.driver) shelve(best);
  // Roads wind: some 1.4 times the straight line, at cruise with the giroflex on.
  best.job = { kind: c.kind, index: c.index, x: c.x, z: c.z, from, trip: (bestDistance * 1.4) / PATROL_CRUISE, work: 90 + Math.random() * 90, timer: 0 };
  return best;
}

function patrolAt(patrol: Patrol): { x: number; z: number } {
  if (patrol.driver) return patrol.driver.vehicle;
  const job = patrol.job;
  if (job) {
    const t = Math.min(1, job.timer / job.trip);
    return { x: job.from.x + (job.x - job.from.x) * t, z: job.from.z + (job.z - job.from.z) * t };
  }
  return { x: track.x(patrol.index), z: track.z(patrol.index) };
}

/** The car leaves the road and the patrol goes on on the road map, from where it was. */
function shelve(patrol: Patrol): void {
  const driver = patrol.driver;
  if (!driver) return;
  patrol.index = driver.vehicle.trackIndex;
  patrol.direction = driver.direction;
  driver.vehicle.model.root.removeFromParent();
  traffic = traffic.filter((other) => other !== driver);
  patrol.driver = null;
}

/** Near the player and free, the patrol comes onto the road as a car in its lane. */
function unshelve(patrol: Patrol, force = false): void {
  const index = patrol.index;
  const at = track.offset(index, layout.home(index, patrol.direction));
  const vehicle = new Vehicle(patrolModel(), PATROL_UTILITY);
  if (!force && spawnTaken(vehicle, at)) return;
  scene.add(vehicle.model.root);
  vehicle.place(at.x, at.z, track.heading(index) + (patrol.direction < 0 ? Math.PI : 0), force ? 0 : PATROL_CRUISE * 0.8);
  if (force) vehicle.fuel = vehicle.tank * 0.6;
  vehicle.trackIndex = index;
  const driver: Driver = { vehicle, direction: patrol.direction, cruise: PATROL_CRUISE, aboard: true, still: 0, waiting: false, road: track.strand(index).first, patrol };
  patrol.driver = driver;
  traffic.push(driver);
}

function patrolling(dt: number): void {
  const here = onFoot ?? player;
  for (const patrol of patrols) {
    if (patrol.out) continue;
    const driver = patrol.driver;
    if (driver && (driver.vehicle.wrecked || !driver.aboard)) {
      patrol.out = true;
      note(`${callSign(patrol.officer)}: viatura acidentada ${radioPlace(driver.vehicle.trackIndex)}!`, true);
      continue;
    }
    const job = patrol.job;
    if (job) {
      // A crew in good spirits gets through a job sooner.
      job.timer += dt * (0.6 + patrol.officer.morale * 0.8);
      if (job.timer > job.trip + job.work) {
        patrol.job = null;
        patrol.index = job.index;
        patrol.officer.closed += 1;
        patrol.officer.conduct = Math.min(1, patrol.officer.conduct + 0.02);
        note(`${callSign(patrol.officer)}: ocorrência encerrada ${radioPlace(job.index)}.`, true);
      }
      continue;
    }
    if (driver) continue;
    // Out of sight it runs along its road and turns back at the ends.
    patrol.index += patrol.direction * PATROL_CRUISE * dt;
    const { first, last } = track.strand(Math.round(patrol.index));
    if (patrol.index <= first + 80 || patrol.index >= last - 80) {
      patrol.direction = patrol.index <= first + 80 ? 1 : -1;
      patrol.index = Math.max(first + 81, Math.min(last - 81, patrol.index));
    }
    const distance = Math.hypot(track.x(Math.round(patrol.index)) - here.x, track.z(Math.round(patrol.index)) - here.z);
    if (distance < AROUND - 50) {
      patrol.index = Math.round(patrol.index);
      unshelve(patrol);
    }
  }
}

/**
 * K: the player takes over the next patrol on the shift. The officer they were drives on
 * in the car they leave; the new one's car is where it was, near or far.
 */
function switchOfficer(): void {
  if (onFoot || !playerAboard || checkpoint || closure) {
    note('Para trocar de policial, esteja na viatura, sem blitz nem interdição montada.');
    return;
  }
  const next = patrols.filter((patrol) => !patrol.out && !patrol.job);
  if (!next.length) {
    note('Nenhuma outra viatura livre agora.');
    return;
  }
  const target = next[0]!;
  // The car left behind goes on as a patrol, with the officer the player was.
  const old = player;
  const direction: 1 | -1 = Math.cos(old.heading - track.heading(old.trackIndex)) >= 0 ? 1 : -1;
  const mine: Patrol = { officer: me, index: old.trackIndex, direction, driver: null, job: null, out: old.wrecked || old.rolledOver };
  const driver: Driver = { vehicle: old, direction, cruise: PATROL_CRUISE, aboard: true, still: 0, waiting: false, road: track.strand(old.trackIndex).first, patrol: mine };
  mine.driver = driver;
  traffic.push(driver);
  // The car taken over: on the road already, or brought onto it where the patrol is.
  if (!target.driver) unshelve(target, true);
  const taken = target.driver;
  if (!taken) {
    traffic = traffic.filter((other) => other !== driver);
    note('Viatura sem espaço para assumir agora, tente de novo.');
    return;
  }
  traffic = traffic.filter((other) => other !== taken);
  player = taken.vehicle;
  me = target.officer;
  patrols = patrols.filter((patrol) => patrol !== target).concat(mine);
  sirenLight.removeFromParent();
  headlight.removeFromParent();
  headlight.target.removeFromParent();
  sirenLight.position.set(0, player.model.roof + 0.4, 0);
  headlight.position.set(0, 0.9, player.model.length / 2);
  headlight.target.position.set(0, 0, player.model.length / 2 + 14);
  player.model.chassis.add(sirenLight, headlight, headlight.target);
  siren = false;
  sirenFast = false;
  belted = false;
  playerIndicator = null;
  view.settle(player.heading);
  stream.update(player.x, player.z, true);
  nearbyTimer = 0;
  glass.clear();
  note(`Agora você é o ${me.rank} ${me.name}, ${callSign(me)}. ${callSign(mine.officer)} segue com o ${mine.officer.rank} ${mine.officer.name}.`);
}

function markPatrols(g: CanvasRenderingContext2D): void {
  for (const patrol of patrols) {
    if (patrol.out) continue;
    const job = patrol.job;
    if (job) {
      const [jx, jy] = toMap(job.x, job.z);
      g.setTransform(mapScale, 0, 0, mapScale, jx * mapScale, jy * mapScale);
      g.fillStyle = '#7a7468';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.5;
      g.beginPath();
      for (const [w, h] of [[12, 4], [4, 12]] as const) g.rect(-w / 2, -h / 2, w, h);
      g.stroke();
      g.fill();
    }
    const at = patrolAt(patrol);
    const [x, y] = toMap(at.x, at.z);
    g.setTransform(mapScale, 0, 0, mapScale, x * mapScale, y * mapScale);
    g.fillStyle = job ? '#2a5ad8' : '#22305a';
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(0, 0, 6, 0, Math.PI * 2);
    g.stroke();
    g.fill();
    g.font = 'bold 11px Courier New, monospace';
    g.fillStyle = '#1a1814';
    g.fillText(patrol.officer.unit, 8, 4);
  }
}

function note(text: string, onRadio = false): void {
  if (onRadio) {
    radioLine = text;
    if (radioReach()) audio?.radio();
  }
  radio = { text, time: 7 };
}

/** Samples along the road from the driver to the casualty, in its direction of travel. */
function gapTo(driver: Driver, victim: Victim): number {
  const at = track.locate(victim.figure.position.x, victim.figure.position.z, driver.vehicle.trackIndex);
  return driver.direction * track.between(driver.vehicle.trackIndex, at.index);
}

/**
 * G on the radio: an ambulance comes for every casualty on the road. It enters
 * some 300 m off, out of sight, runs with its lights on (traffic gives way), stops
 * beside each casualty in turn, and leaves at the end of the stretch.
 */
function callAmbulance(): void {
  if (ambulance) {
    note('A ambulância já está a caminho.', true);
    return;
  }
  const waiting = casualties.waiting().filter((victim) => !victim.called);
  if (waiting.length === 0) {
    note('Central: nenhuma vítima para remover.', true);
    return;
  }
  const first = waiting[0]!;
  const at = track.locate(first.figure.position.x, first.figure.position.z, player.trackIndex);
  const { direction, start } = comeFrom(at);
  const model = buildCar({ kind: 'van', color: '#f2efe6', accent: '#f2efe6' });
  // A red band along the sides and a red and white light bar.
  for (const side of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.16, model.length * 0.98), ps1Material('#c8282a', 0.0015));
    band.position.set(side * (model.width / 2 + 0.008), model.roof * 0.52, 0);
    model.chassis.add(band);
  }
  const lights: THREE.Mesh[] = [];
  const cabinY = model.cabin?.position.y ?? 0;
  for (const side of [-1, 1]) {
    const light = new THREE.Mesh(new THREE.BoxGeometry(model.width * 0.36, 0.14, 0.28), onLand(new THREE.MeshBasicMaterial({ color: '#5a1410' })));
    light.position.set(side * model.width * 0.19, model.roof - cabinY + 0.08, model.length * 0.32);
    (model.cabin ?? model.chassis).add(light);
    lights.push(light);
  }
  const vehicle = new Vehicle(model, { ...CAR, mass: 1500, cgHeight: 0.85, torque: 160, drag: 1.1 });
  scene.add(model.root);
  const place = track.offset(start, layout.home(start, direction));
  vehicle.place(place.x, place.z, track.heading(start) + (direction < 0 ? Math.PI : 0), 18);
  vehicle.trackIndex = start;
  for (const victim of waiting) victim.called = true;
  ambulance = { vehicle, direction, cruise: 26, aboard: true, still: 0, waiting: false, rescue: { phase: 'coming', target: null, medics: [], timer: 0, lights, stretcher: null, loaded: false, step: 'to', spot: { x: 0, z: 0, ax: 0, az: 1 }, stall: 0 } };
  traffic.push(ambulance);
  note(`Central: ambulância a caminho, ${radioPlace((onFoot ? track.locate(onFoot.x, onFoot.z, player.trackIndex) : track.locate(player.x, player.z, player.trackIndex)).index)} (${waiting.length} ${waiting.length === 1 ? 'vítima' : 'vítimas'}).`, true);
}

/**
 * The stretcher: a tubular frame, legs with small wheels, a mattress with straps and a
 * raised head end. Low poly, white and steel like the ambulance.
 */
function buildStretcher(): THREE.Group {
  const stretcher = new THREE.Group();
  const part = (w: number, h: number, d: number, color: string, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ps1Material(color));
    mesh.position.set(x, y, z);
    stretcher.add(mesh);
    return mesh;
  };
  // Frame rails and cross bars.
  for (const side of [-1, 1]) part(0.04, 0.04, 2.0, '#b8bcc0', side * 0.3, 0, 0);
  for (const end of [-1, 1]) part(0.64, 0.04, 0.04, '#b8bcc0', 0, 0, end * 0.98);
  // Handles past the ends.
  for (const side of [-1, 1]) for (const end of [-1, 1]) part(0.03, 0.03, 0.2, '#8a8e92', side * 0.28, 0, end * 1.1);
  // The mattress, its raised head end, and two straps.
  part(0.56, 0.08, 1.85, '#e85a3a', 0, 0.06, 0);
  const head = part(0.56, 0.08, 0.5, '#e85a3a', 0, 0.16, -0.75);
  head.rotation.x = 0.35;
  for (const z of [-0.1, 0.45]) part(0.6, 0.02, 0.07, '#1d1c1a', 0, 0.11, z);
  // Folding legs and wheels.
  for (const side of [-1, 1])
    for (const end of [-1, 1]) {
      part(0.03, 0.45, 0.03, '#8a8e92', side * 0.26, -0.24, end * 0.75);
      part(0.05, 0.08, 0.08, '#1d1c1a', side * 0.26, -0.48, end * 0.75);
    }
  return stretcher;
}

/** The casualty lying on the stretcher, face up, in their own shirt. */
function patientFigure(shirt: string): THREE.Object3D {
  const figure = new Walker(0, 0, 0, shirt).figure;
  figure.position.set(0, 0.32, 0.05);
  figure.rotation.set(-Math.PI / 2, 0, 0);
  figure.scale.multiplyScalar(0.95);
  return figure;
}

/**
 * Where the stretcher is: carried between the two medics by its handles, one in front and one
 * behind (owner, 21/12: not side by side), or set down on its wheels beside the casualty.
 */
function carryStretcher(job: Rescue): void {
  const stretcher = job.stretcher;
  if (!stretcher) return;
  const [lead, tail] = job.medics;
  if (job.step === 'work' || job.step === 'lift' || !lead) {
    stretcher.position.set(job.spot.x, 0.53, job.spot.z);
    stretcher.rotation.y = Math.atan2(job.spot.ax, job.spot.az);
    return;
  }
  const back = tail ? { x: tail.x, z: tail.z } : { x: lead.x - Math.sin(lead.heading) * 2.3, z: lead.z - Math.cos(lead.heading) * 2.3 };
  stretcher.position.set((lead.x + back.x) / 2, 0.66, (lead.z + back.z) / 2);
  stretcher.rotation.y = Math.atan2(lead.x - back.x, lead.z - back.z);
}

function removeAmbulance(): void {
  if (!ambulance) return;
  ambulance.rescue?.stretcher?.removeFromParent();
  for (const medic of ambulance.rescue?.medics ?? []) dropMedic(medic);
  ambulance.vehicle.model.root.removeFromParent();
  traffic = traffic.filter((driver) => driver !== ambulance);
  // Whoever it could not reach can be called for again.
  for (const victim of casualties.waiting()) victim.called = false;
  ambulance = null;
}

function dropMedic(medic: Walker): void {
  medic.figure.removeFromParent();
  medic.shadow.removeFromParent();
  walkers = walkers.filter((walker) => walker !== medic);
}

/** The ambulance's errand, step by step; its driving is in driveTraffic. */
function rescue(dt: number): void {
  const driver = ambulance;
  const job = driver?.rescue;
  if (!driver || !job) return;
  const v = driver.vehicle;
  // Lights: red and white, alternating.
  const flash = Math.floor(clockTime * 5) % 2 === 0;
  job.lights.forEach((light, index) => {
    const on = job.phase !== 'leaving' && (index === 0) === flash;
    (light.material as THREE.MeshBasicMaterial).color.set(on ? (index === 0 ? '#ff3020' : '#ffffff') : '#5a1410');
  });
  if (!driver.aboard || v.wrecked) {
    job.phase = 'leaving';
    return;
  }
  if (job.phase === 'coming') {
    // The nearest casualty still ahead.
    const ahead = casualties
      .waiting()
      .filter((victim) => victim.called)
      .map((victim) => ({ victim, gap: gapTo(driver, victim) }))
      .filter(({ gap }) => gap > -6)
      .sort((a, b) => a.gap - b.gap)[0];
    job.target = ahead?.victim ?? null;
    if (!job.target) {
      job.phase = 'leaving';
      return;
    }
    // With the way blocked by wrecks, the medics go the rest on foot.
    job.timer = v.speed < 0.3 && ahead && ahead.gap < 40 ? job.timer + dt : 0;
    if (ahead && ((ahead.gap < 8 && v.speed < 0.6) || job.timer > 5)) {
      job.phase = 'stopped';
      job.timer = 0;
      // Out of the side door, one behind the other with the stretcher between them.
      const rear = doorOf(v);
      const at = job.target.figure.position;
      const gap = Math.hypot(at.x - rear.x, at.z - rear.z) || 1;
      const ax = (at.x - rear.x) / gap;
      const az = (at.z - rear.z) / gap;
      // The stretcher goes down alongside the casualty, on the side away from the road's middle.
      job.spot = { x: at.x + az * 0.95, z: at.z - ax * 0.95, ax, az };
      job.step = 'to';
      job.stretcher = buildStretcher();
      job.loaded = false;
      scene.add(job.stretcher);
      for (let index = 0; index < 2; index += 1) {
        const along = index === 0 ? 1.15 : -1.15;
        const medic = new Walker(rear.x + Math.sin(v.heading) * along, rear.z + Math.cos(v.heading) * along, v.heading, '#f4f1e8');
        medic.hurry = true;
        medic.carry = index === 0 ? 'front' : 'back';
        walkers.push(medic);
        scene.add(medic.figure, medic.shadow);
        job.medics.push(medic);
      }
    }
    return;
  }
  if (job.phase === 'stopped') {
    job.medics = job.medics.filter((medic) => !medic.down);
    const target = job.target;
    const [lead, tail] = job.medics;
    if (!lead || !target) {
      for (const medic of job.medics) {
        medic.carry = null;
        medic.crouch = false;
      }
      job.phase = 'leaving';
      return;
    }
    const { spot } = job;
    const end = (sign: number): { x: number; z: number } => ({ x: spot.x + spot.ax * 1.15 * sign, z: spot.z + spot.az * 1.15 * sign });
    const near = (medic: Walker | undefined, at: { x: number; z: number }, within: number): boolean => !medic || Math.hypot(medic.x - at.x, medic.z - at.z) < within;
    // The one behind keeps the stretcher's length from the one in front.
    const chain = (): void => {
      if (!tail) return;
      const dx = tail.x - lead.x;
      const dz = tail.z - lead.z;
      const d = Math.hypot(dx, dz) || 1;
      tail.target = d > 2.4 ? { x: lead.x + (dx / d) * 2.3, z: lead.z + (dz / d) * 2.3 } : null;
      tail.hurry = lead.hurry;
    };
    const rear = doorOf(v);
    // Kneeling or at the handles, a spot they cannot reach in a few seconds is given up.
    if ((job.step === 'work' || job.step === 'lift') && job.medics.some((medic) => medic.target)) {
      job.stall += dt;
      if (job.stall > 2.5) for (const medic of job.medics) medic.target = null;
    } else job.stall = 0;
    if (job.step === 'to') {
      lead.target = end(1);
      chain();
      if (near(lead, end(1), 0.6) && near(tail, end(-1), 1.2)) {
        // Set it down and kneel by the casualty, on the other side.
        job.step = 'work';
        job.timer = 0;
        job.medics.forEach((medic, index) => {
          medic.carry = null;
          medic.hurry = false;
          const along = index === 0 ? 0.45 : -0.45;
          medic.target = { x: target.figure.position.x - spot.az * 0.8 + spot.ax * along, z: target.figure.position.z + spot.ax * 0.8 + spot.az * along };
        });
      }
    } else if (job.step === 'work') {
      const at = target.figure.position;
      let kneeling = true;
      for (const medic of job.medics) {
        // Close is close enough: a walker circling a spot it keeps missing looks silly.
        if (medic.target && Math.hypot(medic.target.x - medic.x, medic.target.z - medic.z) < 0.5) medic.target = null;
        if (medic.target) kneeling = false;
        else {
          medic.crouch = true;
          medic.heading = Math.atan2(at.x - medic.x, at.z - medic.z);
        }
      }
      if (kneeling) job.timer += dt;
      if (job.timer > 3) {
        // Onto the stretcher: the casualty lies on it now, not on the road.
        if (job.stretcher && !job.loaded) {
          job.stretcher.add(patientFigure(target.shirt));
          job.loaded = true;
        }
        casualties.remove(target);
        // Up and to the handles: whoever is at the ambulance's end goes first this time.
        const toward = Math.hypot(end(-1).x - rear.x, end(-1).z - rear.z) < Math.hypot(end(1).x - rear.x, end(1).z - rear.z) ? -1 : 1;
        if (tail) {
          const first = near(lead, end(toward), 99) && Math.hypot(lead.x - end(toward).x, lead.z - end(toward).z) <= Math.hypot(tail.x - end(toward).x, tail.z - end(toward).z) ? lead : tail;
          job.medics = first === lead ? [lead, tail] : [tail, lead];
        }
        const [front, after] = job.medics;
        front!.target = end(toward);
        if (after) after.target = end(-toward);
        for (const medic of job.medics) {
          medic.crouch = false;
          medic.hurry = false;
        }
        job.step = 'lift';
      }
    } else if (job.step === 'lift') {
      for (const medic of job.medics) if (medic.target && Math.hypot(medic.target.x - medic.x, medic.target.z - medic.z) < 0.6) medic.target = null;
      if (job.medics.every((medic) => !medic.target)) {
        const [front, after] = job.medics;
        front!.carry = 'front';
        if (after) {
          after.carry = 'back';
          after.heading = Math.atan2(front!.x - after.x, front!.z - after.z);
        }
        front!.heading = Math.atan2(rear.x - front!.x, rear.z - front!.z);
        job.step = 'back';
      }
    } else {
      // Into the back of the ambulance; then on to the next one.
      lead.target = rear;
      chain();
      if (near(lead, rear, 0.8)) {
        job.stretcher?.removeFromParent();
        job.stretcher = null;
        for (const medic of job.medics) dropMedic(medic);
        job.medics = [];
        job.target = null;
        job.phase = 'coming';
      }
    }
    carryStretcher(job);
  }
}

// --- damage

/** Shirts in strong colours, so people read on the asphalt and the grass. */
const SHIRTS = ['#f2d24a', '#e85a3a', '#f4f1e8', '#5aa8e8', '#e88ac0'] as const;

const point = new THREE.Vector3();

function driverOf(v: Vehicle): Driver | undefined {
  return traffic.find((driver) => driver.vehicle === v);
}

function throwWheel(v: Vehicle, x: number, z: number): void {
  const { index, distance } = nearestWheel(v.model, point.set(x, 0.4, z));
  const wheel = index >= 0 ? v.model.wheels[index] : null;
  if (!wheel || distance > 2) return;
  v.model.wheels[index] = null;
  const velocity = new THREE.Vector3(v.vx, 0, v.vz).multiplyScalar(0.7);
  velocity.x += (x - v.x) * 3 + (Math.random() - 0.5) * 6;
  velocity.z += (z - v.z) * 3 + (Math.random() - 0.5) * 6;
  velocity.y = 5 + Math.random() * 6;
  debris.launch(wheel, velocity, v.model.wheelRadius, 20, false, 'wheel');
}

/** Thrown through the windscreen: the speed the body had before the car stopped. */
function eject(v: Vehicle, impact: Impact, shirt: string): void {
  const figure = buildFigure(shirt);
  const sin = Math.sin(v.heading);
  const cos = Math.cos(v.heading);
  figure.position.set(v.x + sin * v.halfLength * 0.4, 1.3, v.z + cos * v.halfLength * 0.4);
  figure.rotation.y = v.heading;
  const keep = 0.85;
  const velocity = new THREE.Vector3(
    (v.vx + impact.nx * impact.deltaV) * keep + (Math.random() - 0.5) * 2,
    4 + Math.random() * 3,
    (v.vz + impact.nz * impact.deltaV) * keep + (Math.random() - 0.5) * 2,
  );
  casualties.add(debris.launch(figure, velocity, 0.32, 70, true), velocity.length(), shirt);
  victims += 1;
}

/** Tests (dev): every impact over 2 m/s, who hit what. */
/** Tests only: called at each knock. */
let onCrash: ((v: Vehicle, other: unknown) => void) | null = null;
const crashLog: { t: number; kind: string; other: string; dv: number; index: number }[] = [];
let clockTime = 0;

function describe(thing: unknown): string {
  if (thing instanceof Vehicle) return thing === player ? 'patrol' : thing.model.kind;
  if (thing instanceof Cow) return 'cow';
  const c = thing as Collider | undefined;
  if (c && 'strength' in c && c.strength) return 'guard-rail';
  if (c && 'ignites' in c) return 'pump';
  if (c && 'radius' in c) return c.mass === Infinity ? 'tree/wall' : 'post';
  return 'piece';
}

function damage(impact: Impact): void {
  const v = impact.vehicle;
  const dv = impact.deltaV;
  if (DEV_TOOLS && dv > 2) onCrash?.(v, impact.other);
  if (DEV_TOOLS && dv > 2) crashLog.push({ t: Math.round(clockTime * 10) / 10, kind: describe(v), other: describe(impact.other), dv: Math.round(dv * 10) / 10, index: v.trackIndex });
  const sin = Math.sin(v.heading);
  const cos = Math.cos(v.heading);
  const frontal = impact.nx * sin + impact.nz * cos;
  const side = impact.nx * cos - impact.nz * sin;
  if (v === player) view.shake(Math.min(2.5, dv * 0.12));
  audio?.crash(heard(), impact.x, impact.z, dv);
  v.hurt(dv, frontal > 0.6);
  if (dv > 2.5) {
    dent(v.model, point.set(impact.x, 0.9, impact.z), Math.min(0.9, dv * 0.045));
    const zone = frontal > 0.6 ? 'front' : frontal < -0.6 ? 'rear' : side > 0 ? 'left' : 'right';
    v.dents[zone] += dv;
  }
  if (dv > 7 && Math.random() < (dv - 7) / 8) throwWheel(v, impact.x, impact.z);
  if (dv > 4) for (let index = 0; index < Math.min(24, dv * 1.5); index += 1) effects.puff('spark', impact.x, 0.6, impact.z, v.vx, v.vz);
  // Hit hard on the side, a tall vehicle goes over.
  if (Math.abs(side) > 0.7 && dv > 13) v.rollRate += Math.sign(side) * (dv - 13) * 0.45 * (v.spec.cgHeight / 0.6);

  tearParts(v, impact, frontal);
  mechanical(v, dv, frontal);

  const driver = driverOf(v);
  if (driver && dv > 3) v.wrecked = true;
  // A motorcycle rider goes flying in any real hit.
  if (driver?.aboard && v.model.rider && dv > 3.5) {
    driver.aboard = false;
    throwRider(v);
  }
  // Few belt it on the 1990s road: a hard frontal crash throws the driver out.
  if (frontal > 0.65) {
    if (driver?.aboard && dv > 9) {
      driver.aboard = false;
      eject(v, impact, SHIRTS[victims % SHIRTS.length] ?? '#f2d24a');
    } else if (v === player && playerAboard && !belted && dv > 9) {
      // The officer too, without the belt; with it, the belt holds.
      playerAboard = false;
      eject(v, impact, UNIFORM);
    }
  }
}

/**
 * What a hit does under the skin: a frontal one holes the radiator (the engine
 * heats until it hurts), one from behind (or any very hard one) punctures the
 * tank and the fuel runs out onto the road.
 */
function mechanical(v: Vehicle, dv: number, frontal: number): void {
  if (frontal > 0.6 && dv > 5 && v.model.kind !== 'moto') v.radiatorLeak = true;
  if ((frontal < -0.5 && dv > 6) || (dv > 12 && Math.random() < 0.3)) {
    v.fuelLeak = Math.min(0.4, v.fuelLeak + 0.08 + Math.random() * 0.12);
  }
}

/** Hides one instance (remembering its matrix for the reset) and throws a copy of it as debris. */
function knockInstance(mesh: THREE.InstancedMesh, instance: number, v: Vehicle, collider: Collider, mass: number): void {
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(instance, matrix);
  broken.push({ collider, mesh, instance, matrix: matrix.clone() });
  mesh.setMatrixAt(instance, HIDDEN);
  mesh.instanceMatrix.needsUpdate = true;
  const piece = new THREE.Mesh(mesh.geometry, mesh.material);
  matrix.decompose(piece.position, piece.quaternion, piece.scale);
  const velocity = new THREE.Vector3(v.vx * 0.8 + (Math.random() - 0.5) * 3, 3 + Math.random() * 3, v.vz * 0.8 + (Math.random() - 0.5) * 3);
  debris.launch(piece, velocity, 0.2, mass);
}

function breakCollider(collider: Collider, v: Vehicle): void {
  // A post is light: a knock, not a crash.
  audio?.crash(heard(), collider.x, collider.z, Math.min(6, 1 + v.speed * 0.12));
  if (!collider.alive) return;
  if (collider.mass === Infinity && !collider.strength) return;
  for (const c of collider.group ?? [collider]) c.alive = false;
  collider.alive = false;
  knockInstance(collider.mesh, collider.instance, v, collider, collider.strength ? 60 : collider.mass);
  for (const extra of collider.alsoHide ?? []) knockInstance(extra.mesh, extra.instance, v, collider, 10);
  if (collider.ignites) fires.push({ x: collider.x, z: collider.z, time: 0 });
}

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Parts near the hit lose strength; past it they tear off and fly. The windscreen shatters. */
function tearParts(v: Vehicle, impact: Impact, frontal: number): void {
  const dv = impact.deltaV;
  if (dv < 2) return;
  const model = v.model;
  const at = point.set(impact.x, 0.8, impact.z);
  const where = new THREE.Vector3();
  for (const part of model.parts) {
    if (!part.mesh.parent) continue;
    part.mesh.getWorldPosition(where);
    const reach = part.kind === 'door' ? 1.6 : 1.9;
    if (Math.hypot(where.x - at.x, where.z - at.z) > reach) continue;
    part.mesh.userData.maxHp ??= part.hp;
    part.hp -= dv;
    if (part.hp > 0) {
      loosen(part);
      continue;
    }
    const out = new THREE.Vector3(where.x - v.x, 0, where.z - v.z).normalize();
    const velocity = new THREE.Vector3(v.vx * 0.7, 2.5 + Math.random() * 3, v.vz * 0.7).addScaledVector(out, 2 + dv * 0.25);
    debris.launch(part.mesh, velocity, 0.1, part.kind === 'door' ? 20 : part.kind === 'mirror' ? 2 : 12, false, 'panel');
  }
  // The windscreen goes in a frontal hit, or any hard one.
  if (model.windscreen && ((frontal > 0.5 && dv > 5) || dv > 11)) {
    shatter(v, model.windscreen, 26);
    model.windscreen = null;
  }
  // Side and rear panes near the hit; in a hard one, any of them may go.
  for (const pane of model.windows) {
    if (!pane.parent) continue;
    pane.getWorldPosition(where);
    const near = Math.hypot(where.x - at.x, where.z - at.z) < 1.6;
    if ((near && dv > 4) || (dv > 10 && Math.random() < 0.3)) shatter(v, pane, 10);
  }
  // Lamps near the hit go dark.
  for (const light of model.lights) {
    if (light.userData.broken) continue;
    light.getWorldPosition(where);
    if (Math.hypot(where.x - at.x, where.z - at.z) > 1.3 || dv < 2.5) continue;
    light.userData.broken = true;
    ((light.material as THREE.MeshBasicMaterial).color as THREE.Color).set('#1e1c1a');
    for (let index = 0; index < 4; index += 1) effects.puff('glass', where.x, where.y, where.z, v.vx, v.vz);
  }
  // A wheel near the hit bends: it leans, and a front one pulls the steering.
  if (dv > 5) {
    const { index, distance } = nearestWheel(model, at);
    const wheel = index >= 0 ? model.wheels[index] : null;
    if (wheel && distance < 1.4 && !wheel.userData.bent) {
      wheel.userData.bent = true;
      wheel.rotation.z = (Math.random() < 0.5 ? -1 : 1) * (0.08 + Math.min(0.2, dv * 0.012));
      if (index < 2) v.steerBias = Math.max(-0.12, Math.min(0.12, v.steerBias + (Math.random() - 0.5) * 0.06));
    }
  }
  // A hard hit on the side caves the cabin in a little.
  const side = impact.nx * Math.cos(v.heading) - impact.nz * Math.sin(v.heading);
  if (Math.abs(side) > 0.6 && dv > 9) crushCabin(model, 0.05, Math.sign(side) * 0.04);
  // A bent front axle: the car pulls from now on.
  if (frontal > 0.6 && dv > 6) v.steerBias = Math.max(-0.12, Math.min(0.12, v.steerBias + (Math.random() - 0.5) * 0.05 * (dv / 8)));
  // A truck sheds its crates.
  if (model.cargo.length > 0 && (dv > 3 || v.rolledOver)) {
    const spill = Math.min(model.cargo.length, 1 + Math.floor(dv / 5));
    for (let index = 0; index < spill; index += 1) spillCrate(v);
  }
}

/**
 * A part past half its strength hangs loose: the hood buckles up, a door swings
 * ajar on its front hinge, a lid pops, a bumper sags at one end.
 */
function loosen(part: Part): void {
  const mesh = part.mesh;
  if (mesh.userData.loose || part.hp > (mesh.userData.maxHp as number) * 0.5) return;
  mesh.userData.loose = true;
  const side = Math.sign(mesh.position.x) || 1;
  if (part.kind === 'hood') {
    mesh.rotation.x = -0.1 - Math.random() * 0.06;
    mesh.position.y += 0.03;
  } else if (part.kind === 'door') {
    mesh.rotation.y = -side * (0.25 + Math.random() * 0.2);
    mesh.position.x += side * 0.12;
  } else if (part.kind === 'trunk') {
    mesh.rotation.x = 0.15 + Math.random() * 0.1;
  } else if (part.kind === 'bumper') {
    mesh.rotation.z = (Math.random() < 0.5 ? -1 : 1) * (0.08 + Math.random() * 0.08);
    mesh.position.y -= 0.04;
  }
}

/** A pane breaks: a burst of glass in the air and a few bits left on the road. */
function shatter(v: Vehicle, pane: THREE.Mesh, burst: number): void {
  audio?.shatter(heard(), v.x, v.z);
  const where = new THREE.Vector3();
  pane.getWorldPosition(where);
  pane.removeFromParent();
  for (let index = 0; index < burst; index += 1) effects.puff('glass', where.x, where.y, where.z, v.vx, v.vz);
  for (let index = 0; index < 3; index += 1) {
    const bit = new THREE.Mesh(SHARD, SHARD_MATERIAL);
    bit.position.copy(where);
    bit.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    scene.add(bit);
    const velocity = new THREE.Vector3(v.vx * 0.6 + (Math.random() - 0.5) * 4, 1 + Math.random() * 2, v.vz * 0.6 + (Math.random() - 0.5) * 4);
    debris.launch(bit, velocity, 0.02, 0.3, false, 'shard');
  }
}

/**
 * A vehicle on its side or roof: the cabin caves in (more on the roof), every pane
 * goes and most lamps break.
 */
function rollDamage(v: Vehicle): void {
  const model = v.model;
  const level = Math.cos(v.roll) < -0.6 ? 2 : v.rolledOver ? 1 : 0;
  const done = (model.root.userData.rollLevel as number | undefined) ?? 0;
  if (level <= done) return;
  model.root.userData.rollLevel = level;
  crushCabin(model, level === 2 ? 0.2 + Math.random() * 0.08 : 0.08 + Math.random() * 0.06, (Math.random() - 0.5) * 0.16);
  if (model.windscreen) {
    shatter(v, model.windscreen, 20);
    model.windscreen = null;
  }
  for (const pane of model.windows) if (pane.parent && Math.random() < 0.8) shatter(v, pane, 6);
  for (const light of model.lights) {
    if (Math.random() < 0.6) {
      light.userData.broken = true;
      ((light.material as THREE.MeshBasicMaterial).color as THREE.Color).set('#1e1c1a');
    }
  }
}

/**
 * Each face of the body that hits the ground rolling over: the roof caves in a little
 * more, a pane goes, doors and hood work loose, now and then a wheel flies off, the
 * load spills, and it sounds.
 */
function tumbleDamage(v: Vehicle): void {
  const model = v.model;
  const seen = (model.root.userData.tumbled as number | undefined) ?? 0;
  if (v.tumbles <= seen) return;
  model.root.userData.tumbled = v.tumbles;
  crushCabin(model, 0.05 + Math.random() * 0.05, (Math.random() - 0.5) * 0.1);
  const pane = model.windows.find((window) => window.parent);
  if (pane) shatter(v, pane, 6);
  for (const part of model.parts) {
    if (Math.random() > 0.35) continue;
    part.hp = Math.min(part.hp, (part.mesh.userData.maxHp as number) * 0.4);
    loosen(part);
  }
  if (Math.random() < 0.3) {
    const wheel = model.wheels.find(Boolean);
    if (wheel) {
      const at = wheel.getWorldPosition(point);
      throwWheel(v, at.x, at.z);
    }
  }
  if (model.cargo.length) spillCrate(v);
  // The body grinding over the ground can split the tank, and the sparks of the next
  // landings light what runs out: the longer the roll, the likelier the fire.
  if (v.fuel > 0 && Math.random() < 0.08) v.fuelLeak = Math.min(0.4, v.fuelLeak + 0.1 + Math.random() * 0.1);
  if (v.fuelLeak > 0 && v.speed > 4 && Math.random() < 0.12) v.burning = true;
  // Rolling over unbelted, the officer goes out through a window by the second face.
  if (v === player && playerAboard && !belted && v.tumbles >= 2 && Math.random() < 0.6) {
    playerAboard = false;
    eject(v, { vehicle: v, other: null, x: v.x, z: v.z, nx: 0, nz: 0, deltaV: 0 } as unknown as Impact, UNIFORM);
  }
  if (audio) audio.crash(heard(), v.x, v.z, 6 + Math.abs(v.rollRate));
}

function spillCrate(v: Vehicle): void {
  const crate = v.model.cargo.pop();
  if (!crate) return;
  const velocity = new THREE.Vector3(v.vx * 0.85 + (Math.random() - 0.5) * 5, 2 + Math.random() * 3, v.vz * 0.85 + (Math.random() - 0.5) * 5);
  debris.launch(crate, velocity, 0.45, 60);
}

function throwRider(v: Vehicle): void {
  const rider = v.model.rider;
  if (!rider) return;
  v.model.rider = null;
  const velocity = new THREE.Vector3(v.vx * 0.9, 3 + Math.random() * 2, v.vz * 0.9);
  casualties.add(debris.launch(rider, velocity, 0.32, 70, true), velocity.length(), shirtOf(rider));
  victims += 1;
}

/** The colour of a figure's shirt (its torso, see buildFigure). */
function shirtOf(figure: THREE.Object3D): string {
  const torso = figure.children[1] as THREE.Mesh | undefined;
  const material = torso?.material as THREE.MeshLambertMaterial | undefined;
  return material ? `#${material.color.getHexString()}` : '#f2d24a';
}

// --- fuel fires and the boiada

/** Fires on the ground: a knocked-over fuel pump burns for a minute. */
let fires: { x: number; z: number; time: number }[] = [];
let cows: Cow[] = [];
/** Seconds until the next herd crosses. */
let herdTimer = 20;
/** Where the herd crosses: a sample of the road, past where the shift starts. */
const CROSSING = START + 200;

/** The herd is off for now (owner, 20/12); `?boiada=1` brings it back for a test. */
const CATTLE = switches.get('boiada') === '1';

function cattle(dt: number): void {
  if (!CATTLE) return;
  herdTimer -= dt;
  const waiting = cows.every((cow) => cow.down || !cow.target);
  if (herdTimer <= 0 && waiting) {
    herdTimer = 55;
    for (const cow of cows) if (!cow.down) cow.mesh.removeFromParent();
    cows = cows.filter((cow) => cow.down);
    const from = Math.random() < 0.5 ? -1 : 1;
    const size = 4 + Math.floor(Math.random() * 3);
    for (let index = 0; index < size; index += 1) {
      const along = CROSSING + index * 2.2 - size;
      const start = track.offset(along, from * (14 + index * 1.7));
      const cow = new Cow(start.x, start.z, track.heading(along) + (from > 0 ? Math.PI / 2 : -Math.PI / 2), index % 2 === 0);
      cow.target = track.offset(along + (Math.random() - 0.5) * 3, -from * (16 + Math.random() * 4));
      cows.push(cow);
      scene.add(cow.mesh);
    }
  }
  for (const cow of cows) cow.update(dt);
}

function fireUpdate(dt: number): void {
  for (const fire of fires) {
    fire.time += dt;
    if (fire.time > 60) continue;
    for (let index = 0; index < 3; index += 1) effects.puff('fire', fire.x + (Math.random() - 0.5) * 2, 0.4 + Math.random() * 0.8, fire.z + (Math.random() - 0.5) * 2, 0, 0, 1.6);
    if (Math.random() < 0.5) effects.puff('engine', fire.x, 2, fire.z, 0, 0, 2);
  }
  fires = fires.filter((fire) => fire.time < 60);
}

// --- one physics step for everything

function physics(dt: number): void {
  const vehicles = allVehicles();
  for (const v of vehicles) v.step(dt, track);
  for (let a = 0; a < vehicles.length; a += 1) {
    for (let b = a + 1; b < vehicles.length; b += 1) {
      const va = vehicles[a];
      const vb = vehicles[b];
      if (!va || !vb || Math.abs(va.height - vb.height) > 2.5) continue;
      for (const impact of collideVehicles(va, vb)) damage(impact);
    }
  }
  for (const v of vehicles) {
    const key = Math.floor(v.trackIndex / BUCKET);
    for (let k = key - 2; k <= key + 2; k += 1) {
      for (const collider of buckets.get(k) ?? []) {
        if (!collider.alive || (collider.level !== 'any' && (collider.level ?? 'ground') !== (v.height > 2 ? 'deck' : v.height < -2 ? 'under' : 'ground'))) continue;
        const impact = collideCollider(v, collider);
        if (!impact) continue;
        if (collider.mass === Infinity) {
          // A guard-rail gives: half the jolt of a wall reaches the car.
          damage(collider.along ? { ...impact, deltaV: impact.deltaV * 0.5 } : impact);
          if (collider.strength && impact.deltaV * v.spec.mass > collider.strength) breakCollider(collider, v);
        } else breakCollider(collider, v);
      }
    }
    // Cows: heavy, they hurt the car; hit hard enough, they go down.
    for (const cow of cows) {
      if (cow.down) continue;
      const hit = collideBody(v, cow.x, cow.z, COW_RADIUS, COW_MASS, cow);
      if (!hit) continue;
      damage(hit.impact);
      cow.vx += hit.jx / COW_MASS;
      cow.vz += hit.jz / COW_MASS;
      if (Math.hypot(hit.jx, hit.jz) / COW_MASS > 2.5) {
        cow.down = true;
        const velocity = new THREE.Vector3(cow.vx, 2 + Math.random() * 2, cow.vz);
        debris.launch(cow.mesh, velocity, 0.55, COW_MASS);
      }
    }
    // Loose pieces: a wheel or a post on the road jolts the car and is shoved away.
    for (const piece of debris.pieces) {
      const hit = collidePiece(v, piece);
      if (!hit) continue;
      debris.push(piece, hit.jx, hit.jz);
      if (piece.mass >= 15 && v.speed > 4) {
        v.rollRate += (Math.random() - 0.5) * Math.min(1.5, v.speed * 0.06);
        v.omega += (Math.random() - 0.5) * Math.min(0.8, v.speed * 0.025);
        if (v === player) view.shake(Math.min(0.9, v.speed * 0.03));
      }
    }
  }
}

// --- people on foot

/** The driver's door: the left side (local +x) of a vehicle, outside the body. */
function doorOf(v: Vehicle): { x: number; z: number } {
  const out = v.halfWidth + 0.7;
  return { x: v.x + Math.cos(v.heading) * out, z: v.z - Math.sin(v.heading) * out };
}

function getOut(): void {
  if (onFoot || !playerAboard || player.speed > 2) return;
  belted = false;
  const door = doorOf(player);
  // The PRB's khaki uniform.
  onFoot = new Walker(door.x, door.z, player.heading + Math.PI / 2, UNIFORM);
  // The officer is fit and in a hurry: brisker than the people on the road.
  onFoot.pace = 1.45;
  onFoot.height = player.height;
  scene.add(onFoot.figure, onFoot.shadow);
}

function getIn(): void {
  if (!onFoot || onFoot.down) return;
  // The other car, when its door is the nearer one.
  if (!checkpoint && !closure) {
    const mine = doorOf(player);
    let best: Vehicle | null = null;
    let bestGap = Math.min(3.2, Math.hypot(onFoot.x - mine.x, onFoot.z - mine.z));
    for (const car of parked) {
      if (car.rolledOver) continue;
      const other = doorOf(car);
      const near = Math.hypot(onFoot.x - other.x, onFoot.z - other.z);
      if (near <= bestGap) {
        best = car;
        bestGap = near;
      }
    }
    if (best) swapCar(best);
  }
  const door = doorOf(player);
  if (Math.hypot(onFoot.x - door.x, onFoot.z - door.z) > 3.2 || player.rolledOver) return;
  holster();
  onFoot.crouch = false;
  onFoot.figure.removeFromParent();
  onFoot.shadow.removeFromParent();
  onFoot = null;
}

/** A hit person becomes a thrown body: a victim, like an ejection. */
function knockDown(person: Walker, v: Vehicle): void {
  person.down = true;
  person.shadow.removeFromParent();
  const velocity = new THREE.Vector3(v.vx * 0.9, 3 + v.speed * 0.12, v.vz * 0.9);
  casualties.add(debris.launch(person.figure, velocity, 0.32, 70, true), v.speed, shirtOf(person.figure));
  victims += 1;
}

function people(dt: number): void {
  aiding = null;
  for (const person of [onFoot, ...walkers]) if (person) person.height = track.onRamp.near(person.x, person.z, RAMP_HALF + 0.6, person.height)?.height ?? 0;
  if (onFoot && !onFoot.down) {
    // First aid: hold E beside a casualty; the officer kneels there and does not walk.
    const near = casualties.nearestNeedingAid(onFoot.x, onFoot.z, 1.9);
    if (near && down('KeyE')) {
      aiding = near;
      onFoot.move(dt, 0, 0, false);
      if (casualties.giveAid(near, dt)) note('Vítima estabilizada. Chame a ambulância pelo rádio.');
    } else {
      // The officer looks at the mouse; W and S walk the way he looks, A and D to the side.
      const aim = view.groundUnderCursor();
      // With a gun out, the mouse sets the mark on the ground, no farther than the gun reaches.
      if (aim && armed) {
        const out = Math.hypot(aim.x - onFoot.x, aim.z - onFoot.z);
        const reach = WEAPONS[armed].range;
        if (out > reach) {
          aim.x = onFoot.x + ((aim.x - onFoot.x) / out) * reach;
          aim.z = onFoot.z + ((aim.z - onFoot.z) / out) * reach;
        }
      }
      cursorAim = aim ? { x: aim.x, z: aim.z } : null;
      const off = aim ? Math.hypot(aim.x - onFoot.x, aim.z - onFoot.z) : 0;
      let face = aim && off > 0.6 ? Math.atan2(aim.x - onFoot.x, aim.z - onFoot.z) : onFoot.heading;
      // With a gun out, turn so the barrel's line, which runs beside the body, passes through the mark.
      if (aim && armed && off > 1.2) face += Math.asin(Math.max(-0.9, Math.min(0.9, onFoot.gunSide() / off)));
      const ahead = (down('KeyW') ? 1 : 0) - (down('KeyS') ? 1 : 0);
      const aside = (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0);
      const [sin, cos] = [Math.sin(face), Math.cos(face)];
      // Forward is (sin, cos), right (-cos, sin).
      const was = { x: onFoot.x, z: onFoot.z };
      onFoot.move(dt, ahead * sin - aside * cos, ahead * cos + aside * sin, down('ShiftLeft', 'ShiftRight'), face);
      // Pillars, trunks and posts stand in his way; cones get kicked aside and slow him.
      for (const collider of stream.colliders()) {
        // He steps over a guard-rail.
        if (!collider.alive || collider.mass !== Infinity || collider.strength) continue;
        const gap = Math.hypot(onFoot.x - collider.x, onFoot.z - collider.z);
        const room = collider.radius + 0.3;
        if (gap < room && gap > 0.001) {
          onFoot.x = collider.x + ((onFoot.x - collider.x) / gap) * room;
          onFoot.z = collider.z + ((onFoot.z - collider.z) / gap) * room;
        }
      }
      for (const cone of liveCones()) {
        const p = cone.mesh.position;
        const gap = Math.hypot(onFoot.x - p.x, onFoot.z - p.z);
        if (gap < 0.5 && gap > 0.001) {
          debris.push(cone, ((p.x - onFoot.x) / gap) * 4, ((p.z - onFoot.z) / gap) * 4);
          onFoot.x = was.x + (onFoot.x - was.x) * 0.4;
          onFoot.z = was.z + (onFoot.z - was.z) * 0.4;
        }
      }
      onFoot.figure.position.x = onFoot.x;
      onFoot.figure.position.z = onFoot.z;
      // The post's walls and fences stop him; doors let him through.
      const may = base.confine(was, onFoot);
      if (may.x !== onFoot.x || may.z !== onFoot.z) {
        onFoot.x = may.x;
        onFoot.z = may.z;
        onFoot.figure.position.x = may.x;
        onFoot.figure.position.z = may.z;
      }
    }
  }
  // Light casualties get up and walk off the road.
  for (const victim of casualties.update(dt, view.camera, innerWidth, innerHeight)) {
    const at = victim.figure.position;
    const walker = new Walker(at.x, at.z, 0, victim.shirt);
    const place = track.locate(at.x, at.z, player.trackIndex);
    const side = place.lateral >= 0 ? 1 : -1;
    walker.target = track.offset(place.index, side * (layout.edge(place.index, side) + 4.5 + Math.random() * 2));
    walkers.push(walker);
    scene.add(walker.figure, walker.shadow);
  }
  // A driver stuck in a wreck climbs out once it stops (at once if it burns) and walks to the verge.
  for (const driver of traffic) {
    const v = driver.vehicle;
    if (!driver.aboard || !v.wrecked || v.rolledOver) continue;
    driver.still = v.speed < 0.6 || (v.burning && v.speed < 3) ? driver.still + dt : 0;
    if (driver.still < (v.burning ? 0.3 : 1.2)) continue;
    driver.aboard = false;
    const door = doorOf(v);
    const walker = new Walker(door.x, door.z, v.heading + Math.PI / 2, SHIRTS[walkers.length % SHIRTS.length] ?? '#f2d24a');
    const at = track.locate(door.x, door.z, v.trackIndex);
    const side = at.lateral >= 0 ? 1 : -1;
    walker.target = track.offset(at.index + (v.burning ? 0 : 3), side * (layout.edge(at.index, side) + 4.5 + Math.random() * 2));
    walkers.push(walker);
    scene.add(walker.figure, walker.shadow);
  }
  for (const walker of walkers) {
    if (walker.down) continue;
    const fleeing = traffic.some((d) => d.vehicle.burning && Math.hypot(d.vehicle.x - walker.x, d.vehicle.z - walker.z) < 8);
    walker.follow(dt, fleeing || walker.hurry);
  }
  // Vehicles against people: a push at walking pace, a victim above it.
  for (const person of [onFoot, ...walkers]) {
    if (!person || person.down) continue;
    for (const v of allVehicles()) {
      const dx = person.x - v.x;
      const dz = person.z - v.z;
      const sin = Math.sin(v.heading);
      const cos = Math.cos(v.heading);
      const along = dx * sin + dz * cos;
      const across = dx * cos - dz * sin;
      const margin = 0.3;
      if (Math.abs(along) > v.halfLength + margin || Math.abs(across) > v.halfWidth + margin) continue;
      const pv = v.pointVelocity(dx, dz);
      if (Math.hypot(pv.x, pv.z) > 2.5) {
        knockDown(person, v);
        if (v === player) view.shake(0.6);
        break;
      }
      // Slow: step out of the way.
      const pushAlong = Math.abs(along) - (v.halfLength + margin);
      const pushAcross = Math.abs(across) - (v.halfWidth + margin);
      if (pushAcross > pushAlong) {
        const out = Math.sign(across) * (v.halfWidth + margin) - across;
        person.x += cos * out;
        person.z -= sin * out;
        // Someone on their way somewhere walks along the flank and round the nearer end,
        // instead of pushing at it for ever (the driver may be waiting for them to go).
        if (person !== onFoot && person.target) {
          const slide = (along >= 0 ? 1 : -1) * 1.3 * dt;
          person.x += sin * slide;
          person.z += cos * slide;
        }
      } else {
        const out = Math.sign(along) * (v.halfLength + margin) - along;
        person.x += sin * out;
        person.z += cos * out;
      }
    }
  }
}

// --- the giroflex: red and blue, a double flash each, on the bar and in the light around

let sirenTime = 0;
function beacons(dt: number): void {
  sirenTime += dt;
  const [red, blue] = player.model.beacons;
  // The fast pattern takes 0.6 s; the slow one is the same at half the pace.
  const cycle = (sirenTime % (sirenFast ? 0.6 : 1.2)) / (sirenFast ? 1 : 2);
  const redOn = siren && (cycle < 0.08 || (cycle > 0.14 && cycle < 0.22));
  const blueOn = siren && ((cycle > 0.3 && cycle < 0.38) || (cycle > 0.44 && cycle < 0.52));
  if (red) (red.material as THREE.MeshBasicMaterial).color.set(redOn ? '#ff3020' : '#5a1410');
  if (blue) (blue.material as THREE.MeshBasicMaterial).color.set(blueOn ? '#3a6aff' : '#101a4a');
  sirenLight.intensity = (redOn || blueOn) && red ? 14 : 0;
  sirenLight.color.set(redOn ? '#ff2a1a' : '#2a5aff');
}

// --- skid marks, smoke, dust, fire, sparks

const lastMark = new Map<string, { x: number; z: number }>();

function wheelGround(v: Vehicle, index: number): { x: number; z: number } {
  const sin = Math.sin(v.heading);
  const cos = Math.cos(v.heading);
  const along = index < 2 ? v.model.axleFront : v.model.axleRear;
  const across = (index % 2 === 0 ? -1 : 1) * v.halfWidth * 0.9;
  return { x: v.x + sin * along + cos * across, z: v.z + cos * along - sin * across };
}

const charred = new THREE.Color('#1c1a18');

/** Where each leaking vehicle last left a stain. */
const lastStain = new Map<Vehicle, { x: number; z: number; time: number }>();

/**
 * A punctured tank leaves a trail on the road, and a puddle where the vehicle stops.
 * Sparks from a scraping axle, or a fire close by, set the leak alight.
 */
function fuelLeak(v: Vehicle, dt: number): void {
  if (v.fuelLeak <= 0 || v.fuel <= 0) return;
  const tailX = v.x - Math.sin(v.heading) * v.halfLength * 0.6;
  const tailZ = v.z - Math.cos(v.heading) * v.halfLength * 0.6;
  const last = lastStain.get(v);
  const time = (last?.time ?? 0) + dt;
  if (!last || Math.hypot(tailX - last.x, tailZ - last.z) > 0.7 || time > 0.8) {
    const still = v.speed < 0.5;
    effects.stain(tailX + (Math.random() - 0.5) * 0.3, tailZ + (Math.random() - 0.5) * 0.3, still ? 0.5 + Math.random() * 0.4 : 0.25);
    lastStain.set(v, { x: tailX, z: tailZ, time: 0 });
  } else lastStain.set(v, { ...last, time });
  if (v.burning) return;
  const sparks = v.scrapes.some((scrape) => scrape.speed > 4);
  const nearFire =
    fires.some((fire) => Math.hypot(fire.x - v.x, fire.z - v.z) < 5) ||
    allVehicles().some((other) => other !== v && other.burning && Math.hypot(other.x - v.x, other.z - v.z) < 5);
  if ((sparks && Math.random() < 0.05) || (nearFire && Math.random() < dt * 0.5)) v.burning = true;
}

function visuals(dt: number, frameIndex: number): void {
  allVehicles().forEach((v, vehicleIndex) => {
    if (v.rolledOver) rollDamage(v);
    tumbleDamage(v);
    const dirt = v.surface !== 'asphalt';
    const sin = Math.sin(v.heading);
    const cos = Math.cos(v.heading);
    v.model.wheels.forEach((wheel, index) => {
      if (!wheel || v.rolledOver) return;
      // A hard straight stop marks the asphalt too, faintly (owner, 21/12).
      const slide = Math.max(index < 2 ? v.slideFront : v.slideRear, v.braking > 0.3 ? 0.36 : 0);
      const ground = wheelGround(v, index);
      const key = `${vehicleIndex}:${index}`;
      if (slide > 0.35) {
        const last = lastMark.get(key);
        if (!last || Math.hypot(ground.x - last.x, ground.z - last.z) > 0.45) {
          effects.skid(ground.x, ground.z, v.heading, dirt);
          lastMark.set(key, ground);
        }
        if (!dirt && slide > 0.55 && Math.random() < slide * 0.5) effects.puff('smoke', ground.x, 0.3, ground.z, v.vx, v.vz);
      } else lastMark.delete(key);
      if (dirt && v.speed > 4 && index >= 2 && Math.random() < Math.min(0.6, v.speed / 40)) {
        effects.puff('dust', ground.x, 0.3, ground.z, v.vx, v.vz, 1.2);
      }
    });
    for (const scrape of v.scrapes) {
      if (scrape.speed < 1.5) continue;
      const count = Math.min(5, Math.floor(scrape.speed / 4) + (Math.random() < 0.6 ? 1 : 0));
      for (let index = 0; index < count; index += 1) {
        effects.puff(dirt ? 'dust' : 'spark', scrape.x, 0.12, scrape.z, v.vx, v.vz);
      }
    }
    const hoodX = v.x + sin * v.halfLength * 0.62;
    const hoodZ = v.z + cos * v.halfLength * 0.62;
    // Steam from a holed radiator, thicker as the engine heats.
    if (v.radiatorLeak && v.running && Math.random() < 0.15 + v.heat * 0.6) {
      effects.puff('smoke', hoodX, 1.2, hoodZ, v.vx, v.vz, 0.8 + v.heat);
    }
    fuelLeak(v, dt);
    // Engine smoke: a thin trail when hurt, a column once it burns.
    if (v.health < 0.5 && Math.random() < (0.5 - v.health) * (v.burning ? 0.5 : 0.9)) {
      effects.puff('engine', hoodX, 1.4, hoodZ, v.vx, v.vz, 1 + (0.5 - v.health) * 1.5);
    }
    if (v.burning) {
      const flames = 3 + (frameIndex % 2);
      for (let index = 0; index < flames; index += 1) effects.puff('fire', hoodX, 1 + Math.random() * 0.5, hoodZ, v.vx, v.vz, 1.2);
      // The fire spreads along the body as it burns.
      if (v.burnTime > 3) for (let index = 0; index < 2; index += 1) effects.puff('fire', v.x, 1.1 + Math.random() * 0.6, v.z, v.vx, v.vz, 1.4);
      // Chars the paint, little by little.
      const char = Math.min(1, v.burnTime / 12) * dt * 0.6;
      v.model.chassis.traverse((object) => {
        const mesh = object as THREE.Mesh;
        const material = mesh.material as THREE.MeshLambertMaterial | undefined;
        if (mesh.isMesh && material?.color) material.color.lerp(charred, char);
      });
    }
  });
}

// --- shifts: day (6h to 18h) and night (18h to 6h), each ending in a report (owner, 21/12)

const shiftReport = new ShiftReport();
/** Day of the campaign, from the first; and which shift is on. */
let campaignDay = 1;
let nightShift = sky.hour >= 18 || sky.hour < 6;
/** Game hours left in this shift, and the clock last frame (sleep and N jump it). */
let shiftLeft = nightShift ? (6 - sky.hour + 24) % 24 || 12 : 18 - sky.hour;
let lastHour = sky.hour;
/** The three reputations (GDD), 0..100, kept from shift to shift. */
const reputation = { superintendencia: 50, populacao: 50, equipe: 50 };
/** What the counters said when this shift began. */
const shiftStart = () => ({ ...tally, done: calls.done, refused: calls.refused, victims, budget: base.budget });
let atStart = shiftStart();

function dateOf(day: number): string {
  const when = new Date(TODAY.year, TODAY.month - 1, TODAY.day + day - 1);
  return `${String(when.getDate()).padStart(2, '0')}/${String(when.getMonth() + 1).padStart(2, '0')}/${when.getFullYear()}`;
}

function shiftClock(): void {
  const passed = (sky.hour - lastHour + 24) % 24;
  lastHour = sky.hour;
  shiftLeft -= passed;
  if (shiftLeft > 0 || shiftReport.open) return;
  endShift();
}

function endShift(): void {
  const s = atStart;
  const did = {
    stops: tally.stops - s.stops,
    tickets: tally.tickets - s.tickets,
    wrong: tally.wrong - s.wrong,
    blind: tally.blind - s.blind,
    bribes: tally.bribes - s.bribes,
    escaped: tally.escaped - s.escaped,
    held: tally.held - s.held,
    arrests: tally.arrests - s.arrests,
    done: calls.done - s.done,
    refused: calls.refused - s.refused,
    victims: victims - s.victims,
  };
  const crewNow = [me, ...patrols.map((patrol) => patrol.officer)];
  const morale = crewNow.reduce((sum, officer) => sum + officer.morale, 0) / crewNow.length;
  const worn = crewNow.filter((officer) => officer.fatigue > 0.85).length;
  // How each side of the job sees the shift.
  const change = {
    superintendencia: did.tickets * 2 + did.done * 3 + did.arrests * 3 - did.refused * 4 - did.wrong * 5 - did.escaped * 2 - did.bribes * 2,
    populacao: did.done * 2 + did.held - did.victims * 6 - did.wrong * 3 - did.bribes * 4,
    equipe: Math.round((morale - 0.5) * 12) - worn * 4,
  };
  const clamp = (value: number): number => Math.max(-15, Math.min(15, value));
  for (const key of Object.keys(change) as (keyof typeof change)[]) {
    change[key] = clamp(change[key]);
    reputation[key] = Math.max(0, Math.min(100, reputation[key] + change[key]));
  }
  const spent = base.budget - s.budget;
  const notes: string[] = [];
  if (did.wrong) notes.push(`${did.wrong} auto${did.wrong > 1 ? 's' : ''} com erro: a superintendência anulou.`);
  if (did.victims) notes.push(`${did.victims} ${did.victims > 1 ? 'vítimas' : 'vítima'} na estrada neste turno.`);
  if (did.refused) notes.push(`${did.refused} ${did.refused > 1 ? 'chamados perdidos' : 'chamado perdido'}.`);
  if (worn) notes.push(`${worn} ${worn > 1 ? 'policiais exaustos' : 'policial exausto'} no fim do turno.`);
  for (const need of base.needs().slice(0, 2)) notes.push(`Posto: ${need}.`);
  const night = nightShift;
  const title = night ? 'RELATÓRIO DO TURNO DA NOITE' : 'RELATÓRIO DO TURNO DO DIA';
  shiftReport.show(
    {
      title,
      date: `Dia ${campaignDay} · ${dateOf(campaignDay)} · ${night ? '18h às 6h' : '6h às 18h'}`,
      rows: [
        ['Abordagens', String(did.stops)],
        ['Autuações', String(did.tickets)],
        ['Autos com erro', String(did.wrong)],
        ['Liberados com irregularidade', String(did.blind)],
        ['Fugas', String(did.escaped)],
        ['Veículos retidos / presos', `${did.held} / ${did.arrests}`],
        ['Chamados atendidos / perdidos', `${did.done} / ${did.refused}`],
        ['Vítimas', String(did.victims)],
        ['Verba', `Cr$ ${base.budget} mil (${spent >= 0 ? '+' : ''}${spent})`],
      ],
      reputations: [
        ['Superintendência', reputation.superintendencia, change.superintendencia],
        ['População', reputation.populacao, change.populacao],
        ['Equipe', reputation.equipe, change.equipe],
      ],
      notes,
      next: night ? 'Assumir o turno do dia' : 'Assumir o turno da noite',
    },
    startShift,
  );
}

function startShift(): void {
  if (nightShift) campaignDay += 1;
  nightShift = !nightShift;
  shiftLeft = 12;
  lastHour = sky.hour;
  // The crew changes: whoever comes on has rested, better with bunks at the post.
  const rest = base.items('beliche') ? 0.6 : 0.35;
  for (const officer of [me, ...patrols.map((patrol) => patrol.officer)]) officer.fatigue = Math.max(0, officer.fatigue - rest);
  atStart = shiftStart();
  saveGame();
  note(`${nightShift ? 'Turno da noite' : 'Turno do dia'} assumido. Dia ${campaignDay}, ${dateOf(campaignDay)}.`);
}

// --- the save (GDD: closing the game pauses it; it picks up where it was)

const SAVE_KEY = 'tresvias.save.v1';
interface GameSave {
  version: 1;
  day: number;
  night: boolean;
  hour: number;
  shiftLeft: number;
  reputation: typeof reputation;
  tally: typeof tally;
  calls: { done: number; refused: number };
  victims: number;
  crew: { name: string; fatigue: number; morale: number; conduct: number }[];
  guns: WeaponKind[];
  post: PostSave;
  /** Older saves have neither: the campaign, without the wrecker. */
  mode?: GameMode;
  wrecker?: boolean;
}

function saveGame(): void {
  const save: GameSave = {
    version: 1,
    day: campaignDay,
    night: nightShift,
    hour: sky.hour,
    shiftLeft,
    reputation: { ...reputation },
    tally: { ...tally },
    calls: { done: calls.done, refused: calls.refused },
    victims,
    crew: [me, ...patrols.map((patrol) => patrol.officer)].map((officer) => ({ name: officer.name, fatigue: officer.fatigue, morale: officer.morale, conduct: officer.conduct })),
    guns: [...signedOut],
    post: base.snapshot(),
    mode: gameMode,
    wrecker: wreckerOwned,
  };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Private mode or full storage: the game goes on unsaved.
  }
}

function loadGame(): boolean {
  let save: GameSave;
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (!text) return false;
    save = JSON.parse(text) as GameSave;
    if (save.version !== 1) return false;
  } catch {
    return false;
  }
  campaignDay = save.day;
  nightShift = save.night;
  gameMode = save.mode ?? 'campanha';
  wreckerOwned = save.wrecker ?? false;
  sky.hour = save.hour;
  lastHour = save.hour;
  shiftLeft = save.shiftLeft;
  Object.assign(reputation, save.reputation);
  Object.assign(tally, save.tally);
  calls.done = save.calls.done;
  calls.refused = save.calls.refused;
  victims = save.victims;
  seenVictims = victims;
  for (const officer of [me, ...patrols.map((patrol) => patrol.officer)]) {
    const kept = save.crew.find((one) => one.name === officer.name);
    if (kept) Object.assign(officer, { fatigue: kept.fatigue, morale: kept.morale, conduct: kept.conduct });
  }
  for (const gun of save.guns) signedOut.add(gun);
  const kinds = ['hatch', 'sedan', 'suv', 'van'] as const;
  const colours = ['#8a2a22', '#d8d2c2', '#3a5a3a', '#5a5a62', '#c9a227'];
  base.restore(save.post, () => buildCar({ kind: kinds[Math.floor(Math.random() * kinds.length)]!, color: colours[Math.floor(Math.random() * colours.length)]! }).root);
  atStart = shiftStart();
  note(`Jogo retomado: dia ${campaignDay}, ${dateOf(campaignDay)}, turno ${nightShift ? 'da noite' : 'do dia'}.`);
  return true;
}

// --- the title screen, the pause menu and the options (ui/menu.ts)

const options: MenuOptions = loadOptions(volume);
let titleOrbit = false;
let titleAngle = 0;
function applyOptions(o: MenuOptions): void {
  volume = o.volume;
  localStorage.setItem(VOLUME_KEY, String(volume));
  audio?.setVolume(muted ? 0 : volume);
  if (o.resolution !== internalHeight) {
    internalHeight = o.resolution;
    resize();
  }
  if (view.follows !== o.follow) view.toggleFollow();
  view.shakeScale = o.shake;
}
const menu = new GameMenu(
  {
    hasSave: () => hadSave,
    play: () => {
      menu.close();
      titleOrbit = false;
      view.settle((onFoot ?? player).heading);
      unlockAudio();
    },
    fresh: (mode) => {
      wiped = true;
      localStorage.removeItem(SAVE_KEY);
      sessionStorage.setItem('tresvias.skipTitle', '1');
      sessionStorage.setItem('tresvias.newMode', mode);
      location.reload();
    },
    save: () => {
      saveGame();
      hadSave = true;
      titleOrbit = true;
    },
    apply: applyOptions,
    campaign: CAMPAIGN_OPEN,
    controls: () =>
      [
        'NA VIATURA',
        '  W A S D ........ dirige (S freia; parado, dá ré)',
        '  Espaço ......... freio de mão',
        '  Q / E .......... reduz / sobe a marcha',
        '  T .............. giroflex: lento, rápido, desliga',
        '  L farol · J limpador · B cinto · V pisca-alerta · Z/X setas',
        '  F .............. desce · K troca de policial',
        '',
        'A PÉ',
        '  mouse .......... para onde ele olha e anda (a linha pontilhada)',
        '  W S / A D ...... frente e trás / de lado · Shift corre · C agacha',
        '  E .............. socorre, aborda, usa a sala · F sobe no carro',
        '  1 2 3 4 ........ revólver, escopeta, submetralhadora, FAL',
        '  botão direito .. mira · clique atira',
        '',
        'NO POSTO',
        '  O obras (1 a 8 cômodo, R gira, clique constrói) · P situação do posto',
        '',
        'SEMPRE',
        '  botão direito ou H manda parar · ↑ atende chamado · ↓ repassa',
        '  Tab mapa · rodinha zoom · G câmera gira/fixa · M mudo · - + volume',
        '  Esc pausa · F1 lista de teclas',
      ].join('\n'),
    version: `Três Vias · alfa ${VERSION.replace('-alpha', '')}`,
  },
  options,
);
applyOptions(options);
window.addEventListener('keydown', (event) => {
  if (event.code !== 'Escape' || menu.open || papersOpen || shiftReport.open || base.building || mapOpen) return;
  if (document.querySelector<HTMLElement>('#catalog')?.style.display === 'block') return;
  if (keysPanel.classList.contains('open')) {
    keysPanel.classList.remove('open');
    return;
  }
  event.preventDefault();
  // Seen before the other handlers (capture), so an Esc that closes the builder or the
  // catalog does not open the pause menu too.
  event.stopImmediatePropagation();
  menu.showPause();
}, true);
window.addEventListener('pointerdown', unlockAudio);

// Saved at every shift change and when the page closes. In development F10 throws the save
// away and starts over; players do that from Novo jogo on the title.
window.addEventListener('beforeunload', () => {
  if (!wiped) saveGame();
});
let wiped = false;
window.addEventListener('keydown', (event) => {
  if (!DEV_TOOLS || event.code !== 'F10') return;
  event.preventDefault();
  if (!window.confirm('Apagar o jogo salvo e começar do dia 1?')) return;
  wiped = true;
  localStorage.removeItem(SAVE_KEY);
  location.reload();
});

// --- reset

function reset(): void {
  player.model.root.removeFromParent();
  for (const car of parked) car.model.root.removeFromParent();
  parked = [];
  dropTow(false);
  for (const driver of traffic) driver.vehicle.model.root.removeFromParent();
  onFoot?.figure.removeFromParent();
  onFoot?.shadow.removeFromParent();
  for (const walker of walkers) {
    walker.figure.removeFromParent();
    walker.shadow.removeFromParent();
  }
  sirenLight.removeFromParent();
  headlight.removeFromParent();
  headlight.target.removeFromParent();
  playerIndicator = null;
  removeAmbulance();
  removeTow();
  radioLine = '';
  if (checkpoint) {
    for (const sign of checkpoint.signs) sign.removeFromParent();
    dropPartner(checkpoint);
  }
  checkpoint = null;
  closure = null;
  casualties.clear();
  Object.assign(tally, { stops: 0, tickets: 0, wrong: 0, blind: 0, bribes: 0, escaped: 0, held: 0, arrests: 0 });
  radio.time = 0;
  debris.clear();
  effects.clear();
  lastStain.clear();
  lastMark.clear();
  for (const { collider, mesh, instance, matrix } of broken) {
    for (const c of collider.group ?? [collider]) c.alive = true;
    mesh.setMatrixAt(instance, matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }
  for (const cow of cows) cow.mesh.removeFromParent();
  cows = [];
  fires = [];
  herdTimer = 20;
  call = null;
  callTimer = 45;
  startPatrols();
  Object.assign(calls, { done: 0, refused: 0, arrival: 0 });
  broken.length = 0;
  glass.clear();
  spawnAll();
}
window.addEventListener('keydown', (event) => {
  if (event.repeat || papersOpen) return;
  // R starts the scene over: for players only once they are stuck (rolled over, thrown out,
  // run over); any time in development.
  if (event.code === 'KeyR' && (DEV_TOOLS || stuck())) reset();
  if (event.code === 'KeyT') cycleSiren();
  if (event.code === 'KeyQ') shift(-1);
  if (event.code === 'KeyJ') cycleWiper();
  if (event.code === 'KeyH') orderStop();
});
view.onRightClick = () => {
  if (base.building) {
    const at = view.groundUnderCursor();
    const said = at ? base.remove(at.x, at.z) : '';
    if (said) note(said);
    showBuild();
    return;
  }
  // With a gun out, the right button is the sights (held), not the order to stop.
  if (onFoot && armed) return;
  const picked = driverUnderCursor();
  // A click on nothing: the same as H, the vehicle the arrow marks.
  orderStop(picked ?? undefined);
};
window.addEventListener('keydown', (event) => {
  if (event.repeat || papersOpen) return;
  if (event.code === 'Tab') {
    event.preventDefault();
    unfoldMap();
  }
  if (event.code === 'KeyG') {
    view.toggleFollow();
    note(view.follows ? 'Câmera gira com a viatura' : 'Câmera fixa, norte para cima');
  }
  if (event.code === 'KeyE') {
    if (onFoot) {
      if (!towKey() && !buyWrecker() && !armoury() && !postRooms()) approach();
    } else shift(1);
  }
  if (DEV_TOOLS && event.code === 'KeyN') sky.hour = (sky.hour + 2) % 24;
  if (DEV_TOOLS && event.code === 'KeyU') sky.raining = !sky.raining;
  if (event.code === 'KeyL') toggleLamps();
  if (event.code === 'KeyB') toggleBelt();
  if (event.code === 'KeyY' || event.code === 'ArrowUp') answerCall();
  if (event.code === 'ArrowDown') passCall();
  if (event.code === 'ArrowLeft') indicate('left');
  if (event.code === 'ArrowRight') indicate('right');
  if (event.code === 'KeyK') switchOfficer();
  if (event.code === 'KeyZ') indicate('left');
  if (event.code === 'KeyX') indicate('right');
  if (event.code === 'KeyV') indicate('hazard');
  if (event.code === 'KeyF') {
    if (onFoot) getIn();
    else getOut();
  }
});

// --- fuel

/**
 * Roofs the camera looks down through (the station's canopy): they fade out while the
 * patrol or the officer is under or near them, so the pumps can be seen.
 */
function fadeRoofs(dt: number): void {
  const here = onFoot ?? player;
  for (const roof of stream.roofs) {
    const material = roof.material as THREE.Material;
    const near = Math.hypot(roof.position.x - here.x, roof.position.z - here.z) < 26;
    const want = near ? 0.15 : 1;
    material.opacity += (want - material.opacity) * Math.min(1, dt * 6);
    material.depthWrite = material.opacity > 0.95;
  }
}

let refuelling = false;
/** The casualty the officer is giving first aid to (holding E), this frame. */
let aiding: Victim | null = null;

/**
 * Stopped beside a standing pump with the engine off the throttle, the patrol
 * fills up. Fast, for the game's sake: about a litre and a half a second.
 */
function refuel(dt: number): void {
  const v = player;
  refuelling = false;
  if (!playerAboard || v.speed > 0.5 || v.throttle > 0 || v.fuel >= v.tank || v.burning) return;
  const nearPump = (pump: { x: number; z: number }): boolean => Math.hypot(pump.x - v.x, pump.z - v.z) < 4.5;
  if (!stream.pumps.some((pump) => pump.alive && nearPump(pump)) && !base.pumpSpots.some(nearPump)) return;
  refuelling = true;
  v.fuel = Math.min(v.tank, v.fuel + 1.5 * dt);
}

// --- HUD

const SURFACE_NAME = { asphalt: 'asfalto', dirt: 'terra', grass: 'grama' } as const;

/** The patrol's damage map, bottom left: redrawn a few times a second, only when it changed. */
function toggleBelt(): void {
  if (onFoot || !playerAboard) return;
  belted = !belted;
  note(belted ? 'Cinto afivelado.' : 'Sem cinto.');
}

/**
 * Q and E: a gear down or up by hand. The first press makes the gearbox manual for the
 * rest of the drive; until then it shifts by itself.
 */
function shift(way: 1 | -1): void {
  if (onFoot || !playerAboard || player.reversing) return;
  const v = player;
  v.manual = true;
  v.gear = Math.max(1, Math.min(v.spec.gears.length, v.gear + way));
}

/**
 * How much dirt flies at the windscreen, 0..1: off the asphalt at speed the patrol's own
 * wheels throw some, and close behind another vehicle on dirt (a chase down a dirt road)
 * its wheels throw a lot. In the rain any road sprays, thinly.
 */
function thrownUp(): number {
  const v = player;
  let dirt = 0;
  if (v.surface !== 'asphalt') dirt += Math.max(0, (v.speed - 8) / 30);
  for (const other of allVehicles()) {
    if (other === v || other.surface === 'asphalt' || other.speed < 6) continue;
    const dx = other.x - v.x;
    const dz = other.z - v.z;
    const ahead = dx * Math.sin(v.heading) + dz * Math.cos(v.heading);
    const across = Math.abs(dx * Math.cos(v.heading) - dz * Math.sin(v.heading));
    if (ahead > 3 && ahead < 30 && across < 4) dirt += (other.speed / 20) * (1 - ahead / 30);
  }
  if (sky.wet > 0.3) {
    dirt *= 1.5;
    // Spray off the wet asphalt from the car ahead is grime too.
    for (const other of allVehicles()) {
      if (other === v || other.speed < 12) continue;
      const ahead = (other.x - v.x) * Math.sin(v.heading) + (other.z - v.z) * Math.cos(v.heading);
      if (ahead > 3 && ahead < 20 && Math.hypot(other.x - v.x, other.z - v.z) < 20) dirt += 0.15;
    }
  }
  return Math.min(1, dirt);
}

/** The wiper: off, slow, fast (J or its stalk on the dash). */
let wiper = 0;
function cycleWiper(): void {
  if (onFoot || !playerAboard) return;
  wiper = (wiper + 1) % 3;
  note(['Limpador desligado.', 'Limpador lento.', 'Limpador rápido.'][wiper]!);
}

function toggleLamps(): void {
  playerLamps = !(playerLamps ?? sky.lampsOn);
}

/** The radio answers from the driver's seat, or leaning at the driver's window from outside. */
function radioReach(): boolean {
  if (!onFoot) return playerAboard && !player.rolledOver;
  if (onFoot.down) return false;
  const door = doorOf(player);
  return Math.hypot(onFoot.x - door.x, onFoot.z - door.z) < 2.4;
}

const dash = new Dash3D(dashCanvas, radioMenu, {
  siren: cycleSiren,
  lamps: toggleLamps,
  belt: toggleBelt,
  hazard: () => indicate('hazard'),
  wiper: cycleWiper,
  call: (what) => {
    if (!radioReach()) return;
    if (what === 'ambulance') callAmbulance();
    else if (what === 'answer') answerCall();
    else if (what === 'tow') callTow();
    else if (what === 'closure') toggleClosure();
    else toggleCheckpoint();
  },
});
// The miniature on the dash sees only the patrol (MINI_LAYER) and a light of its own.
const miniLight = new THREE.HemisphereLight('#f4f0e4', '#3a3630', 2.2);
miniLight.layers.set(MINI_LAYER);
scene.add(miniLight);
effects.showOn(MINI_LAYER);
let miniCar: THREE.Object3D | null = null;
function markMini(): void {
  miniCar = player.model.root;
  miniCar.traverse((part) => {
    const mesh = part as THREE.Mesh;
    // Solid parts only: not the headlight cones and glows.
    const material = mesh.material as THREE.Material | undefined;
    if (mesh.isMesh && material && !material.transparent) part.layers.enable(MINI_LAYER);
  });
}
let lastVelocity = new THREE.Vector2();
function drawDashboard(dt: number): void {
  const v = player;
  if (miniCar !== v.model.root || frames % 30 === 0) markMini();
  const velocity = new THREE.Vector2(v.vx, v.vz);
  const jolt = Math.min(1.5, velocity.distanceTo(lastVelocity) / Math.max(dt, 1e-3) / 60);
  lastVelocity = velocity;
  dash.update(
    {
      kmh: Math.abs(v.forwardSpeed) * 3.6,
      rpm: v.running ? v.rpm : 0,
      gear: v.reversing ? 'R' : String(v.gear),
      fuel: v.fuel,
      tank: v.tank,
      heat: v.heat,
      health: v.health,
      fuelLeak: v.fuelLeak > 0,
      radiatorLeak: v.radiatorLeak,
      lamps: playerLamps ?? sky.lampsOn,
      siren,
      handbrake: v.handbrake > 0,
      left: playerIndicator !== null && playerIndicator !== 'right' && clockTime % 0.7 < 0.38,
      right: playerIndicator !== null && playerIndicator !== 'left' && clockTime % 0.7 < 0.38,
      burning: v.burning,
      radioReach: radioReach(),
      radioLine,
      night: sky.lampsOn,
      jolt,
      blitz: !!checkpoint && !checkpoint.packing,
      closed: !!closure,
      belted,
      moving: v.speed > 1.5,
      offered: call?.phase === 'offered',
      info: infoLine(),
      steer: v.steer,
      indicator: playerIndicator,
      hazard: playerIndicator === 'hazard' && clockTime % 0.7 < 0.38,
      wiper,
    },
    dt,
  );
  const background = scene.background;
  const fog = scene.fog;
  scene.background = null;
  scene.fog = null;
  useLand(false);
  dash.render(scene, v.model.root);
  useLand(true);
  scene.background = background;
  scene.fog = fog;
}

function casualtyLine(): string {
  const { hurt, dead } = casualties.counts();
  if (hurt + dead + casualties.rescued === 0) return '';
  return (
    (hurt > 0 ? `  <span class="warn">feridos ${hurt}</span>` : '') +
    (dead > 0 ? `  <span class="warn">mortos ${dead}</span>` : '') +
    (casualties.rescued > 0 ? `  <span class="dim">socorridos ${casualties.rescued}</span>` : '')
  );
}

function tallyLine(): string {
  if (tally.stops + tally.escaped === 0) return '';
  const parts = [`abordagens ${tally.stops}`, `autos ${tally.tickets}`];
  if (tally.wrong) parts.push(`autos errados ${tally.wrong}`);
  if (tally.blind) parts.push(`vista grossa ${tally.blind}`);
  if (tally.bribes) parts.push(`cafezinhos ${tally.bribes}`);
  if (tally.escaped) parts.push(`fugiram ${tally.escaped}`);
  if (tally.held) parts.push(`retidos ${tally.held}`);
  if (tally.arrests) parts.push(`presos ${tally.arrests}`);
  return `  <span class="dim">${parts.join(' · ')}</span>`;
}

/** What the player can do right now, with the key. */
function promptLine(): string {
  const hints: string[] = [];
  if (onFoot && !onFoot.down) {
    if (aiding) hints.push(`SOCORRENDO ${Math.min(100, Math.round((aiding.aid / AID_TIME) * 100))}%`);
    else if (casualties.nearestNeedingAid(onFoot.x, onFoot.z, 1.9)) hints.push('segure E para socorrer');
  }
  if (atWindow()) hints.push('E aborda o motorista');
  else if (onFoot ? stopCandidate() : siren && stopCandidate()) hints.push('botão direito manda parar');
  if (!towTruck && wreckNear()) hints.push('guincho pelo rádio');
  if (!ambulance && casualties.waiting().some((victim) => !victim.called)) hints.push('ambulância pelo rádio');
  if (sky.wet > 0.5 && hints.length === 0 && Math.abs(player.forwardSpeed) > 22) hints.push('pista molhada');
  return hints.length ? `  <span class="warn">${hints.join('  ·  ')}</span>` : '';
}

/** Every key, on F1; for the first minute a reminder that it is there. */
const keysPanel = document.querySelector<HTMLDivElement>('#keys')!;
const balloon = document.querySelector<HTMLDivElement>('#balloon')!;
keysPanel.textContent =
  'NA VIATURA  WASD dirige · ESPAÇO freio de mão · Q reduz e E sobe a marcha · T giroflex (lento, rápido, desliga)\n' +
  '            L farol · Z/X ou ←/→ setas · V pisca-alerta · J limpador · B cinto · F desce · K troca de policial\n' +
  'A PÉ        mouse mira · W/S frente e trás · A/D de lado · SHIFT corre · E socorre/aborda · F sobe na viatura\n' +
  '            C agacha · 1 revólver · 2 escopeta · 3 submetralhadora · 4 FAL (assinar na sala de armas com E)\n' +
  '            o alvo no chão segue o mouse até o alcance da arma · segure o botão direito para mirar · clique atira\n' +
  'NO POSTO    O obras: 1 a 8 escolhe o cômodo, R gira, clique constrói, botão direito demole\n' +
  '            P situação do posto (equipe, cansaço, moral) · E no alojamento dorme, no refeitório come\n' +
  'SEMPRE      botão direito (ou H) manda parar · rádio no painel: ambulância, guincho, blitz, interdição · ↑ (ou Y) atende chamado · ↓ passa para a viatura mais perto\n' +
  '            TAB mapa · rodinha zoom · C volta o zoom · G câmera gira/fixa · M mudo · - e + volume\n' +
  '            R recomeça depois de capotar ou cair · F1 fecha esta lista';
let keysHint = true;
window.addEventListener('keydown', (event) => {
  if (event.code !== 'F1') return;
  event.preventDefault();
  keysPanel.classList.toggle('open');
  keysHint = false;
});
setTimeout(() => {
  keysHint = false;
}, 60000);

/** The slope under the patrol, the way it points, once steep enough to matter. */
function slopeLine(): string {
  const facing = Math.cos(player.heading - track.heading(player.trackIndex));
  const percent = Math.round(track.relief.grade(player.trackIndex) * facing * 100);
  if (Math.abs(percent) < 2) return '';
  return ` · ${percent > 0 ? 'subida' : 'descida'} ${Math.abs(percent)}%`;
}

/** The dash's little display: clock, road, km and slope. */
function infoLine(): string {
  const v = player;
  const here = kmLabel(onFoot ? track.locate(onFoot.x, onFoot.z, v.trackIndex).index : v.trackIndex);
  const road = v.surface === 'asphalt' || (v.surface === 'dirt' && layout.kind(v.trackIndex) === 'dirt') ? roadName(v.trackIndex) : SURFACE_NAME[v.surface];
  const gun = armed && onFoot ? ` · ${WEAPONS[armed].name} ${reloading > 0 ? 'recarregando' : `${loaded[armed]}/${WEAPONS[armed].rounds}`}` : '';
  const left = Math.max(0, shiftLeft);
  const shiftLine = `${nightShift ? 'noite' : 'dia'} ${campaignDay}, faltam ${Math.floor(left)}h${String(Math.floor((left % 1) * 60)).padStart(2, '0')}`;
  return `VTR ${me.unit}  ${sky.clock} (${shiftLine})  ${road}${here ? ' ' + here : ''}${slopeLine()}${sky.raining ? ' · chuva' : ''}${gun}`;
}

/** "Central: ..." with who is talking set apart. */
function said(text: string): string {
  const at = text.indexOf(': ');
  return at > 0 && at < 24 ? `<span class="who">${text.slice(0, at + 1)}</span>${text.slice(at + 1)}` : text;
}

/** The player cannot carry on without starting over: run over, thrown out, or rolled over. */
function stuck(): boolean {
  return Boolean(onFoot?.down) || (!onFoot && !playerAboard) || (!onFoot && player.rolledOver);
}

function drawHud(): void {
  const v = player;
  let status = '';
  if (onFoot?.down) status = '<span class="warn">POLICIAL ATROPELADO · R recomeça</span>';
  else if (onFoot) status = '<span class="dim">A PÉ · F volta pra viatura</span>';
  else if (!playerAboard) status = '<span class="warn">POLICIAL EJETADO · R recomeça</span>';
  else if (v.rolledOver) status = '<span class="warn">CAPOTOU · R recomeça</span>';
  else if (v.burning) status = '<span class="warn">PEGANDO FOGO</span>';
  else if (v.fuel <= 0) status = '<span class="warn">SEM GASOLINA</span>';
  else if (refuelling) status = '<span class="dim">ABASTECENDO</span>';
  const heat = v.heat > 0.5 ? '  <span class="warn">MOTOR ESQUENTANDO</span>' : '';
  const line =
    status +
    heat +
    casualtyLine() +
    tallyLine() +
    callLine() +
    (siren ? `  <span class="warn">GIROFLEX ${sirenFast ? 'PERSEGUIÇÃO' : 'DESLOCAMENTO'}</span>` : '') +
    promptLine() +
    (keysHint ? '  <span class="dim">F1 comandos</span>' : '');
  hud.innerHTML = line.replace(/^\s+|\s+$/g, '').replace(/^\n/, '');
  hud.style.bottom = `${dashCanvas.clientHeight + 8}px`;
  // The balloon over the radio: the call in hand, and what was last said.
  const lines: string[] = [];
  if (call) lines.push(`<span class="call">${callBalloon()}</span>`);
  // The offer itself is already the call's line.
  if (radio.time > 0 && !(call?.phase === 'offered' && radio.text.startsWith('Central: ' + CALL_TEXT[call.kind]))) lines.push(said(radio.text));
  balloon.innerHTML = lines.join('');
  const anchor = dash.radioAnchor();
  balloon.style.left = `${anchor}px`;
  balloon.style.bottom = `${dashCanvas.clientHeight + 14}px`;
}

// --- loop

let frames = 0;
/** Off while a test runs time ahead without showing it. */
let drawing = true;
function tick(dt: number): void {
  // The game waits while the officer reads the papers, or the shift's report.
  if (papersOpen || shiftReport.open || menu.open) {
    audio?.setQuiet(true);
    // Behind the title, the view circles the post slowly.
    if (menu.open && titleOrbit) {
      titleAngle += dt * 0.06;
      const here = onFoot ?? player;
      view.camera.position.set(here.x + Math.sin(titleAngle) * 26, 15, here.z + Math.cos(titleAngle) * 26);
      view.camera.lookAt(here.x, 1, here.z);
    }
    renderer.render(scene, view.camera);
    return;
  }
  clockTime += dt;
  const here = onFoot ?? player;
  stream.update(here.x, here.z);
  surveyRoads(dt);
  for (const driver of [...traffic]) {
    if (driver.waiting || towTruck?.tow?.target === driver) continue;
    const far = Math.hypot(driver.vehicle.x - here.x, driver.vehicle.z - here.z);
    // Help that is done and out of sight is gone.
    if (driver.rescue) {
      if (driver.rescue.phase === 'leaving' && far > 220 && !driver.vehicle.wrecked) removeAmbulance();
    } else if (driver.tow) {
      if (driver.tow.phase === 'leaving' && far > 220 && !driver.vehicle.wrecked) removeTow();
    } else if (driver.patrol) {
      if (far > GONE) shelve(driver.patrol);
    } else if (far > GONE && !driver.call) retire(driver);
  }
  drivePlayer(dt);
  for (const driver of traffic) driveTraffic(driver);
  const steps = Math.max(1, Math.ceil(dt / SUBSTEP));
  for (let index = 0; index < steps; index += 1) physics(dt / steps);
  people(dt);
  guns(dt);
  workshop(dt);
  postLife(dt);
  rescue(dt);
  calling(dt);
  guiding(dt);
  patrolling(dt);
  towing(dt);
  towUpdate(dt);
  radio.time = Math.max(0, radio.time - dt);
  refuel(dt);
  cattle(dt);
  fireUpdate(dt);
  const eye = onFoot ?? player;
  for (const v of allVehicles()) {
    v.sync(dt);
    // Past the fog's end nobody sees it.
    v.model.root.visible = Math.hypot(v.x - eye.x, v.z - eye.z) < 170;
  }
  beacons(dt);
  blitz();
  partnerWork(dt);
  escortPrisoners();
  sky.update(dt, onFoot ? onFoot.figure.position : player.model.root.position);
  shiftClock();
  vehicleLights();
  fadeRoofs(dt);
  visuals(dt, frames);
  effects.update(dt);
  debris.update(dt);
  setLandBase(land.height(eye.x, eye.z) + eye.height);
  base.update(dt, base.building ? view.groundUnderCursor() : null, onFoot ?? player);
  if (base.building) view.update(dt, base.centre, new THREE.Vector3(), null);
  else if (onFoot) view.update(dt, footFocus(), new THREE.Vector3(onFoot.vx, 0, onFoot.vz), null, true);
  else {
    const decel = Math.max(0, -player.ax - 3);
    if (decel > 0 && player.forwardSpeed > 3) view.surge(Math.sin(player.heading) * decel * 0.35, Math.cos(player.heading) * decel * 0.35);
    view.update(dt, new THREE.Vector3(player.x, 0, player.z), new THREE.Vector3(player.vx, 0, player.vz), player.heading);
  }
  sound(dt);
  if (drawing) {
    drawHud();
    // Out of the car there is no glass to see through.
    const inside = !onFoot && playerAboard;
    const dirt = inside ? thrownUp() : 0;
    glass.update(dt, inside ? sky.wet : 0, inside ? wiper : 0, innerHeight - dashCanvas.clientHeight, dirt, sky.wet > 0.3, playerAboard && !onFoot ? player.forwardSpeed : 0);
    readBoards(dt);
    markMap();
    drawDashboard(dt);
    renderer.render(scene, view.camera);
  }
  frames += 1;
}

// --- testing hook: in development only (pnpm dev)

if (DEV_TOOLS) {
  (window as unknown as { __tresvias: unknown }).__tresvias = {
    castShot,
    shotAt,
    /** A casualty lying at (x, z), for tests of the ambulance. */
    hurtAt(x: number, z: number) {
      const figure = buildFigure(SHIRTS[victims % SHIRTS.length] ?? '#f2d24a');
      figure.position.set(x, 0.4, z);
      victims += 1;
      return casualties.add(debris.launch(figure, new THREE.Vector3(0, 0.5, 0), 0.32, 70, true), 10, shirtOf(figure));
    },
    get parkedCar() {
      return parked.find((car) => car.model.kind === 'dually' && !isWrecker(car)) ?? parked[0] ?? null;
    },
    get parked() {
      return parked;
    },
    get towed() {
      return hitch;
    },
    get gameMode() {
      return gameMode;
    },
    /** Puts the JC 20 (civil) and the JC 20 guincho in the yard, whatever the mode, for tests. */
    yardCars() {
      const was = gameMode;
      gameMode = 'livre';
      spawnParked();
      gameMode = was;
    },
    takeCable,
    hookCable,
    releaseTow,
    towAct,
    scene,
    Walker,
    UNIFORM,
    endShift,
    saveGame,
    loadGame,
    get reputation() {
      return reputation;
    },
    get shift() {
      return { day: campaignDay, night: nightShift, left: shiftLeft, open: shiftReport.open };
    },
    placeCone,
    get player() {
      return player;
    },
    get traffic() {
      return traffic;
    },
    get victims() {
      return victims;
    },
    get onFoot() {
      return onFoot;
    },
    get aboard() {
      return playerAboard;
    },
    get belted() {
      return belted;
    },
    get call() {
      return call;
    },
    get patrols() {
      return patrols;
    },
    base,
    fire,
    /** The last line said (balloon or radio), for tests. */
    get said() {
      return radio.text;
    },
    get armed() {
      return armed;
    },
    get me() {
      return me;
    },
    route: (from: number, to: number) => route(track, from, to),
    switchOfficer,
    /** Offers a call from the Central now. */
    offerCall,
    answerCall,
    get walkers() {
      return walkers;
    },
    get debris() {
      return debris;
    },
    get cows() {
      return cows;
    },
    get fires() {
      return fires;
    },
    crossing: CROSSING,
    crashLog,
    set onCrash(callback: typeof onCrash) {
      onCrash = callback;
    },
    /** Brings the next herd now. */
    herdNow() {
      herdTimer = 0;
    },
    setSiren(on: boolean, fast = false) {
      siren = on;
      sirenFast = on && fast;
    },
    /** The patrol follows its lane by itself (steering only: hold W for throttle). */
    setAutopilot(on: boolean) {
      autopilot = on;
    },
    getOut,
    getIn,
    get pumps() {
      return stream.pumps;
    },
    stream,
    casualties,
    callAmbulance,
    callTow,
    toggleCheckpoint,
    get checkpoint() {
      return checkpoint;
    },
    toggleClosure,
    get closure() {
      return closure;
    },
    get towTruck() {
      return towTruck;
    },
    orderStop,
    approach,
    view,
    renderer,
    heard,
    RoadAudio,
    get audio() {
      return audio;
    },
    stopCandidate,
    tally,
    get papersOpen() {
      return papersOpen;
    },
    sky,
    get ambulance() {
      return ambulance;
    },
    get rails() {
      return [...stream.colliders()].filter((collider) => collider.along);
    },
    track,
    keys,
    reset,
    /** Runs `count` frames of `dt` seconds at once: tests and measurements, not the rAF. */
    pump(count = 1, dt = 1 / 60, draw = true) {
      drawing = draw;
      for (let index = 0; index < count; index += 1) tick(dt);
      drawing = true;
    },
  };
}

spawnAll();
startPatrols();

const clock = new THREE.Clock();
function frame(): void {
  tick(Math.min(clock.getDelta(), 1 / 20));
  requestAnimationFrame(frame);
}
// Pick up the saved game, unless the address sets up a fresh one (a test hour, or ?novo).
const fresh = switches;
const newMode = sessionStorage.getItem('tresvias.newMode');
sessionStorage.removeItem('tresvias.newMode');
if (newMode === 'livre' || fresh.has('livre')) gameMode = 'livre';
if (!fresh.has('hora') && !fresh.has('novo')) loadGame();
// While the campaign is closed (the public alpha), every game is free play.
if (!CAMPAIGN_OPEN) gameMode = 'livre';
// Free play opens with the whole post built (once: after that the save keeps it).
if (gameMode === 'livre' && base.rooms.length === 0) buildFullPost();
spawnParked();
// The title screen, unless the address is a test (?debug, ?hora, ?novo) or "new game" just reloaded.
const skipTitle = fresh.has('debug') || fresh.has('hora') || fresh.has('novo') || sessionStorage.getItem('tresvias.skipTitle') === '1';
sessionStorage.removeItem('tresvias.skipTitle');
if (!skipTitle) {
  titleOrbit = true;
  menu.showTitle();
}
requestAnimationFrame(frame);
