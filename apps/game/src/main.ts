import * as THREE from 'three';
import { isLoading, loadDone, loadStep, picturesIn } from './ui/loading';
import { RoadAudio, type Heard } from './game/audio';
import { Score, type Mood, type Scene } from './game/music';
import { TopDownCamera } from './game/camera';
import { buildCar, crushCabin, dent, EMBLEM, mountOfficer, nearestWheel, SIGNATURE, type CarModel, type Part, type VehicleKind } from './game/car';
import { COW_MASS, COW_RADIUS, Cow } from './game/cattle';
import { collideBody, collideCollider, collidePiece, collideVehicles, type Impact } from './game/collision';
import { Debris, type Piece } from './game/debris';
import { Lamps, type Signals } from './game/lamps';
import { HOURS_PER_SECOND, Sky } from './game/sky';
import { lightMarkers } from './world/markings';
import { hunchOf, ISSUES, judge, makePapers, required, showPapers, TODAY, type Papers } from './game/blitz';
import { ShiftReport } from './ui/report';
import { Talk, type Speaker } from './ui/talk';
import { daySheet, OrdersPanel, type Sheet as OrderSheet } from './ui/orders';
import { Act1, CAPTAIN, DAYS, GOOD_NAME, type Act1Save, type Facts, type Goal, type Order, type Turn as ActTurn } from './game/act1';
import { Act2, STEPS, type Act2Save, type PostFacts } from './game/act2';
import { Cases, SOLDIER, TITLES, TRUCK_HOURS, type CaseFacts, type CaseId, type CasesSave, type News, type Voice } from './game/cases';
import { AID_TIME, Victims, type Victim } from './game/victims';
import { Aftermath, bodyCover, type Site } from './game/aftermath';
import { Dash3D, MINI_LAYER } from './ui/dash3d';
import { Mirror } from './ui/mirror';
import { Windscreen } from './ui/windscreen';
import { buildFigure, Effects, FIGURE_SCALE, UNIFORM } from './game/effects';
import { measure, pullAway, type Figures } from './game/bench';
import { LAUNCH, BEETLE, BUS, CAR, DUALLY, MOTO, NOTCH, PATROL_UTILITY, POLICE_MOTO, SEDAN, SUV, TRUCK, VAN, Vehicle, WAGON, WRECKER, type VehicleSpec } from './game/vehicle';
import { Walker } from './game/walker';
import { callSign, crew, type Officer } from './game/officers';
import { firstKit, firstSkills, firstStore, GUNS_PER_RACK, HANDSET, knack, LONG_GUNS, noSkills, onShelf, PRICE, signal, SKILLS, train, wearKit, type Handset, type Kit, type LongGun, type Skill, type Skills, type Store, type StoreItem } from './game/kit';
import { route, type Route } from './game/route';
import { CarPicker } from './ui/carPicker';
import { GameMenu, loadOptions, type MenuOptions } from './ui/menu';
import { RouteBoard, type RouteSign } from './ui/routeBoard';
import { INTERNAL_HEIGHT, ps1Material, setSnapResolution, onLand, setLand, setLandBase, useLand } from './render/ps1';
import type { RoadKind } from './world/layout';
import { RAMP_HALF } from './world/ramps';
import { arms, keepOut, turnInto, turnOut, turnBack, turnRound, type Turn } from './game/turns';
import { POLICE_POST, posts, ROADS, SECOND_POST, toMap } from './world/region';
import { Terminal, type Screen } from './ui/terminal';
import { Fichario, type Sheet } from './ui/folder';
import { Growth, HandsetPanel, KitScreen, type KitRow } from './ui/kit';
import { buildSede, CABINET, SEDE, type Inside, type Solid } from './world/sede';
import { mapCanvas } from './ui/regionMap';
import { pads, planDitches, policeAt, postHouse, postLook, type Collider } from './world/road';
import type { Door } from './world/door';
import { Base, DOOR_COST, ITEMS, ORDER, POST_LAYOUT, ROOMS, ZONES, type ItemKind, type PostSave, type RoomKind } from './game/base';
import { SEDE_COST, SEDE_SITE, Works, type WorksSave } from './game/works';
import { Catalog } from './ui/catalog';
import { ARMS, gunModel, WEAPONS, type WeaponKind } from './game/weapons';
import { kilometre, type Sign } from './world/signs';
import { BUCKET, RoadStream } from './world/stream';
import { ROUND, SURFACE_GRIP, Track, type Meet } from './world/track';
import { CAMPAIGN_OPEN, DEV_TOOLS, VERSION } from './env';

/**
 * Spike 1: the physics. A serra stretch in fog, 1990s traffic in both lanes, and a
 * patrol utility driven as a rigid body with a tyre model per axle,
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
let hadSave = ((): boolean => {
  try {
    const save = JSON.parse(localStorage.getItem('tresvias.save.v1') ?? 'null') as { version: number; store?: unknown } | null;
    // As loadGame will: one from before the equipment (alpha 0.1.0) starts a new game.
    return save?.version === 1 && !!save.store;
  } catch {
    return false;
  }
})();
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
const sky = new Sky(scene, fog, skyLight, sun, renderer, Number(switches.get('hora') ?? (switches.has('obras') ? 7.5 : 16)));
if (switches.has('chuva')) sky.raining = true;

/**
 * The second act is played from its own post (owner, 21/12), and the roads, the ground and the signs
 * are built round it: so which game this page opens is read here, as the end of this file will.
 */
const secondAct = ((): boolean => {
  if (!CAMPAIGN_OPEN) return false;
  if (switches.get('ato') === '2') return true;
  if (['hora', 'novo', 'ato', 'obras', 'racha'].some((name) => switches.has(name)) || sessionStorage.getItem('tresvias.newMode') === 'racha') return false;
  try {
    const save = JSON.parse(localStorage.getItem('tresvias.save.v1') ?? 'null') as { version: number; mode?: string; act1?: unknown; store?: unknown } | null;
    return save?.version === 1 && !!save.store && (save.mode ?? 'campanha') === 'campanha' && !save.act1;
  } catch {
    return false;
  }
})();
if (secondAct) Object.assign(posts, { own: SECOND_POST, former: POLICE_POST });

await loadStep('Abrindo as estradas...', 0.5, 1.6);
const track = new Track(ROADS);
const { layout } = track;
const land = track.raise(pads(track));
planDitches(track);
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

// Owner, 21/12: what is ordered is built by masons and brought by lorries, by the game's clock.
const works = new Works({
  scene,
  track,
  base,
  full: () => fullPost(),
  raised: () => sedeRaised(),
  vehicle: (kind, color, accent) => new Vehicle(buildCar({ kind, color, ...(accent ? { accent } : {}) }), KINDS.find((one) => one.model === kind)?.spec ?? CAR),
  patrol: () => new Vehicle(patrolModel(), PATROL_UTILITY),
  enter: (walker) => {
    walkers.push(walker);
    scene.add(walker.figure, walker.shadow);
  },
  leave: (walker) => {
    walkers = walkers.filter((one) => one !== walker);
    // Knocked down, the figure is a casualty now, not theirs to take away.
    if (!walker.down) walker.figure.removeFromParent();
    walker.shadow.removeFromParent();
  },
  blocked: (x, z) =>
    (!!onFoot && Math.hypot(onFoot.x - x, onFoot.z - z) < 2.2) ||
    [...(carGone ? [] : [player]), ...parked, ...lotCars.filter((car) => car.vehicle.model.root.visible).map((car) => car.vehicle)].some((v) => Math.hypot(v.x - x, v.z - z) < v.halfLength + 0.8),
  say: (text) => note(text),
  changed: () => saveGame(),
});
works.onlooker = (at, reach) => {
  const who = onFoot ?? player;
  return base.building || Math.hypot(who.x - at.x, who.z - at.z) < reach;
};
base.foreman = works;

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
      if (act) {
        note('Obras só com a chefia do posto. Aqui quem manda é o capitão.');
        return;
      }
      if (!base.near(here.x, here.z)) {
        note('Obras só no posto da PRB.');
        return;
      }
      if (sedeFirst()) {
        note('Primeiro a sede: aprove a obra no PC da guarita (E), opção 6.');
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
const loaded: Record<WeaponKind, number> = { revolver: 6, escopeta: 5, submetralhadora: 30, fuzil: 20 };
let gunWait = 0;
let reloading = 0;
/** Shots and hits at the range since the last report. */
const range = { shots: 0, hits: 0 };
const tracers: { line: THREE.Line; life: number }[] = [];
const tracerMaterial = onLand(new THREE.LineBasicMaterial({ color: '#ffe9a0', transparent: true }));

function draw(kind: WeaponKind): void {
  if (!onFoot) return;
  if (kind !== 'revolver' && me.kit.long !== kind) {
    note(`${WEAPONS[kind].name}: não está com você. Equipe na sala de armas do posto (E lá dentro).`);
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

/** E inside the armoury: the armourer's counter, where the crew is equipped and the long guns go out. */
function armoury(): boolean {
  if (!onFoot) return false;
  const state = base.insideWith('armas', 'balcao', onFoot.x, onFoot.z);
  if (state === 'none') return false;
  if (state === 'door') return note('Sala de armas sem porta: o armeiro não chega nela (O, aba Passagens).'), true;
  if (state === 'item') return note('Sala de armas sem balcão: falta o armeiro (O, aba Equipamentos).'), true;
  openKit();
  return true;
}

// --- each officer's equipment and skills (owner, 21/12: game/kit.ts has the rules, ui/kit.ts the screen)

const RACK = { escopeta: 'rackEscopeta', submetralhadora: 'rackSubmetralhadora', fuzil: 'rackFuzil' } as const;
let store: Store = firstStore(true);

function shelf(item: StoreItem): number {
  return onShelf(item, store, crewNow().map((officer) => officer.kit), (gun) => base.items(RACK[gun]));
}

/** On foot about the post: the duty officer's radio is within a shout, and the store is at hand. */
function atPost(): boolean {
  return !!onFoot && Math.hypot(onFoot.x - base.centre.x, onFoot.z - base.centre.z) < 60;
}

function atCounter(): boolean {
  return !!onFoot && base.insideWith('armas', 'balcao', onFoot.x, onFoot.z) === 'ok';
}

/** How well the handset on the officer's chest hears the post from here, 0 .. 1. */
function handsetSignal(): number {
  if (!onFoot) return 0;
  return signal(me.kit.radio, Math.hypot(onFoot.x - base.centre.x, onFoot.z - base.centre.z), store.aerial);
}

/** Somebody hears the officer: the patrol's radio, the post itself, or the handset. */
function radioOpen(): boolean {
  return radioReach() || (!!onFoot && !onFoot.down && (atPost() || !!riding || handsetSignal() > 0));
}

/** The old handset hisses, and any of them does at the end of its reach: words are lost. */
function hissed(text: string): string {
  const strength = handsetSignal();
  const lost = me.kit.radio === 'velho' ? 0.06 + (1 - strength) * 0.16 : strength < 0.25 ? 0.12 : 0;
  return text.replace(/[^\s:]{4,}(?=[\s,.])/g, (word) => (Math.random() < lost ? 'krrr' : word));
}

function kitRows(n: number): KitRow[] {
  const { kit } = crewNow()[n]!;
  const here = atPost();
  const left = (item: StoreItem): string => `${shelf(item)} no estoque`;
  const guns = LONG_GUNS.filter((gun) => base.items(RACK[gun]) > 0);
  const buy = (what: string, cost: number): string | undefined => (here ? `C compra ${what} · Cr$ ${cost} mil` : undefined);
  return [
    { slot: 'ARMA CURTA', value: WEAPONS.revolver.name, detail: 'de serviço, sempre no coldre (tecla 1)', shelf: '', fixed: true },
    {
      slot: 'ARMA LONGA',
      value: kit.long ? WEAPONS[kit.long].name : 'nenhuma',
      detail: atCounter() ? 'fica nas costas; teclas 2, 3 e 4 sacam' : 'só sai no balcão da sala de armas',
      shelf: guns.map((gun) => `${WEAPONS[gun].name.split(' ')[0]} ${shelf(gun)}/${base.items(RACK[gun]) * GUNS_PER_RACK}`).join(' · ') || 'sem armário',
      fixed: !atCounter(),
    },
    { slot: 'COLETE', value: kit.vest ? 'colete à prova de balas' : 'sem colete', detail: 'para quando houver tiroteio', shelf: left('vest'), buy: buy('colete', PRICE.vest), fixed: !here },
    {
      slot: 'RÁDIO',
      value: kit.radio ? HANDSET[kit.radio].name : 'sem HT',
      detail: kit.radio
        ? `alcance ${(HANDSET[kit.radio].reach * (store.aerial ? 2 : 1)) / 1000} km do posto (tecla R a pé)`
        : 'fora da viatura, ninguém ouve',
      shelf: `velho ${shelf('velho')} · novo ${shelf('novo')}`,
      buy: buy('HT novo', PRICE.novo),
      fixed: !here,
    },
    { slot: 'LANTERNA', value: kit.torch ? 'lanterna' : 'sem lanterna', detail: 'L acende, a pé; ajuda o faro à noite', shelf: left('torch'), buy: buy('lanterna', PRICE.torch), fixed: !here },
    { slot: 'ANTENA DO POSTO', value: store.aerial ? 'antena alta' : 'antena comum', detail: 'a alta dobra o alcance de todos os HTs', shelf: '', buy: store.aerial ? undefined : buy('antena', PRICE.aerial), fixed: true },
  ];
}

/** The next of `options` the store can hand over; the one in use when there is no other. */
function nextOf<T extends StoreItem>(options: readonly (T | null)[], now: T | null, way: 1 | -1): T | null {
  for (let step = 1; step < options.length; step += 1) {
    const one = options[(options.indexOf(now) + way * step + options.length * step) % options.length]!;
    if (one === null || shelf(one) > 0) return one;
  }
  return now;
}

function changeKit(n: number, row: number, way: 1 | -1): string {
  const officer = crewNow()[n]!;
  const { kit } = officer;
  const who = `${officer.rank} ${officer.name}`;
  if (row === 0) return 'O revólver é de serviço: não sai do coldre.';
  if (row === 5) return store.aerial ? 'A antena alta já está de pé.' : 'A antena é do posto todo: C compra.';
  if (!atPost()) return 'Equipamento se troca no posto.';
  if (row === 1) {
    if (!atCounter()) return 'Arma longa só no balcão do armeiro, na sala de armas.';
    const gun = nextOf<LongGun>([null, ...LONG_GUNS], kit.long, way);
    if (gun === kit.long) return LONG_GUNS.some((one) => base.items(RACK[one]) > 0) ? 'Armeiro: não sobrou arma longa no armário.' : 'Armeiro: não tem armário de arma longa. Compre um (O, aba Equipamentos).';
    if (officer === me && armed && armed !== 'revolver') holster();
    kit.long = gun;
    if (gun && officer === me) loaded[gun] = WEAPONS[gun].rounds;
    return gun ? `Assinado: ${WEAPONS[gun].name} com ${who}.` : `Devolvida a arma longa de ${who}.`;
  }
  if (row === 3) {
    const radio = nextOf<Handset>([null, 'velho', 'novo'], kit.radio, way);
    if (radio === kit.radio) return 'Não tem HT no estoque. Tire de outro soldado ou compre (C).';
    kit.radio = radio;
    return radio ? `${HANDSET[radio].name} no peito de ${who}.` : `${who} fica sem HT.`;
  }
  const item = row === 2 ? 'vest' : 'torch';
  if (!kit[item] && !shelf(item)) return 'Não tem no estoque. Tire de outro soldado ou compre (C).';
  kit[item] = !kit[item];
  if (officer === me && !kit.torch) torchOn = false;
  return `${item === 'vest' ? 'Colete' : 'Lanterna'} ${kit[item] ? 'com' : 'devolvido por'} ${who}.`.replace('Lanterna devolvido', 'Lanterna devolvida');
}

function buyKit(row: number): string {
  if (!atPost()) return 'Compra se faz no posto.';
  const item = ({ 2: 'vest', 3: 'novo', 4: 'torch', 5: 'aerial' } as const)[row as 2 | 3 | 4 | 5];
  if (!item) return row === 1 ? 'Arma longa vem com o armário (O, aba Equipamentos).' : 'O revólver é de serviço.';
  if (item === 'aerial' && store.aerial) return 'A antena alta já está de pé.';
  const cost = PRICE[item];
  if (base.budget < cost) return `A verba não dá: custa Cr$ ${cost} mil.`;
  base.budget -= cost;
  if (item === 'aerial') {
    store.aerial = true;
    return 'Antena alta instalada: todos os HTs pegam no dobro da distância.';
  }
  store[item] += 1;
  return `Chegou no estoque: ${{ vest: 'um colete', novo: 'um HT novo', torch: 'uma lanterna' }[item]}.`;
}

/** The officer from head to foot, for the equipment screen: like the 3x4 (portrait), but turning. */
let fitting: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; target: THREE.WebGLRenderTarget; pixels: Uint8Array; seed: string; figure: THREE.Group | null } | null = null;
function drawFitting(canvas: HTMLCanvasElement, n: number, angle: number): void {
  const officer = crewNow()[n]!;
  const [w, h] = [canvas.width, canvas.height];
  if (!fitting) {
    const room = new THREE.Scene();
    room.background = new THREE.Color('#23271f');
    room.add(new THREE.HemisphereLight('#ffffff', '#6a6660', 1.7));
    const lamp = new THREE.DirectionalLight('#fff2d8', 1.6);
    lamp.position.set(1.5, 3, 3);
    room.add(lamp);
    const camera = new THREE.PerspectiveCamera(26, w / h, 0.1, 20);
    camera.position.set(0, 0.55, 5.1);
    camera.lookAt(0, 0.0, 0);
    fitting = { scene: room, camera, target: new THREE.WebGLRenderTarget(w, h, { colorSpace: THREE.SRGBColorSpace }), pixels: new Uint8Array(w * h * 4), seed: '', figure: null };
  }
  const seed = `${officer.rank} ${officer.name}`;
  if (fitting.seed !== seed || !fitting.figure) {
    fitting.figure?.removeFromParent();
    fitting.figure = buildFigure(UNIFORM, { seed });
    fitting.seed = seed;
    fitting.scene.add(fitting.figure);
  }
  wearKit(fitting.figure, officer.kit);
  fitting.figure.rotation.y = angle;
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(fitting.target);
  useLand(false);
  renderer.render(fitting.scene, fitting.camera);
  useLand(true);
  renderer.readRenderTargetPixels(fitting.target, 0, 0, w, h, fitting.pixels);
  renderer.setRenderTarget(before);
  const g = canvas.getContext('2d')!;
  const image = g.createImageData(w, h);
  // GL rows run bottom up.
  for (let row = 0; row < h; row += 1) image.data.set(fitting.pixels.subarray((h - 1 - row) * w * 4, (h - row) * w * 4), row * w * 4);
  g.putImageData(image, 0, 0);
}

const kitScreen = new KitScreen({
  crew: () => crewNow().map((officer) => ({ name: `${officer.rank} ${officer.name}`, unit: officer.unit, photo: portrait(`${officer.rank} ${officer.name}`, UNIFORM), skills: officer.skills, gained: officer.gained })),
  rows: kitRows,
  change: changeKit,
  buy: (_, row) => buyKit(row),
  budget: () => base.budget,
  figure: drawFitting,
});
function openKit(): void {
  if (!onFoot || onFoot.down || riding) return;
  handset.close();
  seen.kitSeen += 1;
  kitScreen.show();
}

const growth = new Growth();
/** Practice at something: it grows a little, and the player's own shows at the side of the screen. */
let unseen: Partial<Record<Skill, number>> = {};
function practise(officer: Officer, skill: Skill, amount: number): void {
  const step = train(officer.skills, officer.gained, skill, amount);
  if (officer !== me || step <= 0) return;
  const pending = (unseen[skill] ?? 0) + step;
  const now = officer.skills[skill];
  // Small steps gather until there is something to see.
  if (pending < 0.05 && Math.floor(now) === Math.floor(now - step)) {
    unseen[skill] = pending;
    return;
  }
  unseen[skill] = 0;
  growth.show(SKILLS.find((one) => one.id === skill)!.name, now - pending, now);
}

const handset = new HandsetPanel([
  ['AMBULÂNCIA', () => onAir(callAmbulance)],
  ['GUINCHO', () => onAir(callTow)],
  ['ATENDE CHAMADO', () => onAir(answerCall)],
  ['PASSA CHAMADO', () => onAir(passCall)],
]);
function onAir(ask: () => void): void {
  if (radioOpen()) ask();
  else note('Só chiado. O HT não alcança o posto daqui: volte para a viatura.');
}
/** R: the radio at hand, the dash's in the vehicle or at its window, the handset anywhere else on foot. */
function toggleRadio(): void {
  if (radioReach()) {
    handset.close();
    return dash.toggleRadio(true, call?.phase === 'offered');
  }
  if (!onFoot || onFoot.down || riding) return;
  if (handset.open) return handset.close();
  if (!me.kit.radio) return note('Você está sem HT: use o rádio da viatura, ou equipe um no posto (6).');
  seen.handsetUsed += 1;
  handset.show();
}

/** The torch in the officer's hand (L on foot). */
let torchOn = false;
function toggleTorch(): void {
  if (!me.kit.torch) return note('Você está sem lanterna: equipe uma no posto (6).');
  torchOn = !torchOn;
}

/** Each frame: what the officer wears shows on them, the handset's needle, the skills in use. */
function kitTick(dt: number): void {
  growth.update(dt);
  if (!onFoot || onFoot.down || !me.kit.radio) handset.close();
  else handset.update(dt, HANDSET[me.kit.radio].name, me.kit.radio === 'velho', handsetSignal());
  if (onFoot) return wearKit(onFoot.figure, me.kit, armed);
  if (racha || !playerAboard || !siren || player.speed < 15) return;
  // At the wheel with the giroflex on: chasing teaches most, hurrying to a call a little.
  const chasing = traffic.some((driver) => driver.stop?.phase === 'fleeing' && Math.hypot(driver.vehicle.x - player.x, driver.vehicle.z - player.z) < 150);
  if (chasing) practise(me, 'volante', dt * 0.008);
  else if (call?.phase === 'going') practise(me, 'volante', dt * 0.002);
}

/** What the shift taught the crew, for its report. */
function lessons(): string[] {
  return crewNow().flatMap((officer) => {
    const grew = SKILLS.filter(({ id }) => officer.gained[id] >= 0.05).map(({ id, name }) => `${name.toLowerCase()} +${officer.gained[id].toFixed(1).replace('.', ',')}`);
    return grew.length ? [`${officer.rank} ${officer.name} evoluiu: ${grew.join(', ')}.`] : [];
  });
}

/** The equipment as a game starts. */
function outfit(): void {
  store = firstStore(givenPost());
  for (const officer of crewNow()) officer.kit = firstKit(officer.unit, givenPost());
}

function gearLine(kit: Kit): string {
  return [kit.long && WEAPONS[kit.long].name.split(' ')[0], kit.vest && 'colete', kit.radio && HANDSET[kit.radio].name, kit.torch && 'lanterna'].filter(Boolean).join(', ') || 'só o revólver';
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
  let spread = WEAPONS[armed].spread * (onFoot.aiming ? 0.35 : 1.6) * knack(me.skills.pontaria, -0.07);
  if (onFoot.crouch) spread *= 0.7;
  // Worn out, the hands shake.
  if (me.fatigue > 0.75) spread *= 1.6 - me.skills.calma * 0.04;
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
  if (!driver || !driver.aboard || driver.patrol || helping(driver) || v.wrecked) return;
  // Shot at: some pull over and give up, the rest floor it.
  const stopped = driver.stop && driver.stop.phase !== 'leaving' && driver.stop.phase !== 'fleeing';
  if (driver.stop?.phase === 'fleeing') return;
  const papers = driver.stop?.papers ?? driver.papers ?? makePapers(v.model.kind);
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
    if (hit.vehicle && traffic.some((driver) => driver.vehicle === hit.vehicle && driver.stop?.phase === 'fleeing')) practise(me, 'pontaria', 0.06 / spec.pellets);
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
  if (scored) practise(me, 'pontaria', spec.automatic ? 0.01 : 0.03);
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
    const kind = v === player ? 'viatura' : ({ patrol: 'viatura', hatch: 'compacto', sedan: 'sedã', van: 'perua', suv: 'utilitário', dually: 'caminhonete', beetle: 'besouro', wagon: 'perua', notch: 'sedã', truck: 'caminhão', bus: 'ônibus', moto: 'moto', policeMoto: 'moto' } as const)[v.model.kind];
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
  if (pcNear(x, z, 1.4)) return 'PC do posto: sentar (E)';
  const door = doorAt(x, z, 0.9);
  if (door) return `porta: ${door.open ? 'fechar' : 'abrir'} (E)`;
  if (cabinetNear(x, z)) return 'arquivo de aço: abrir as pastas (E)';
  if (captainNear(x, z, 1.2)) return 'capitão: falar (E)';
  const person = staffNear(x, z, 1.2);
  if (person) return `${person.name.split(' · ')[0]!.toLowerCase()} (E)`;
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
    ['garagem', gameMode === 'campanha' && !act && !wreckerOwned ? `garagem: comprar a JC 20 guincho, Cr$ ${WRECKER_COST} mil (E)` : ''],
  ];
  for (const [kind, name] of rooms) if (name && base.within(kind, x, z)) return name;
  return null;
}

function walkGuide(dt: number): void {
  const on = !!onFoot && !onFoot.down && !armed && !base.building && !!cursorAim && !papersOpen && !riding;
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
  const resting = new Set(patrols.filter(offDuty).map((patrol) => patrol.officer));
  for (const officer of crewNow()) {
    if (resting.has(officer)) {
      officer.fatigue = Math.max(0, officer.fatigue - hours / 10);
      continue;
    }
    // A twelve-hour shift wears an officer out.
    officer.fatigue = Math.min(1, officer.fatigue + hours / 12);
    // With a mess hall the crew keeps its spirits; without, they sag.
    const toward = (mess ? 0.7 : 0.4) + Math.min(0.1, base.items('armario') * 0.03);
    officer.morale += Math.sign(toward - officer.morale) * Math.min(Math.abs(toward - officer.morale), hours * 0.03);
  }
  // Someone hurt on the roads weighs on everybody.
  if (victims > seenVictims) {
    for (const officer of crewNow()) officer.morale = Math.max(0, officer.morale - 0.08 * knack(officer.skills.calma, -0.08) * (victims - seenVictims));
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

// --- the post's people (owner, 21/12: "se for ter as salas com as pessoas e opções já é a
// hora"): someone stands in each room that has work, and E beside them opens what they do.

interface Staff {
  /** The room they work in; no room, nobody there. */
  room: Parameters<typeof base.count>[0];
  name: string;
  shirt: string;
  /** Where they stand, in the lot's squares (see Base.spot). */
  at: [number, number];
  options: () => [string, () => void][];
  figure: THREE.Object3D | null;
  /** Civilian staff (not police): on the payroll, in and out on the company bus. */
  civil?: boolean;
  /** Where a civilian is in the day: off, walking in from the bus, at work, walking out to it. */
  state?: 'away' | 'coming' | 'in' | 'going';
  /** The way from the bus stop to their place, in the lot's squares (the front door then the back). */
  path?: [number, number][];
  /** Only there while this holds (the night stand, when the cook has gone home). */
  when?: () => boolean;
  /** A thing, not a person: built by this and never turned toward the officer. */
  prop?: () => THREE.Object3D;
}

function signGuns(): void {
  if (!armoury()) note('Armeiro: equipa aqui dentro da sala.');
}

function returnGuns(): void {
  const { long } = me.kit;
  if (!long) return void note('Armeiro: você não está com arma longa assinada.');
  if (armed && armed !== 'revolver') holster();
  me.kit.long = null;
  note(`Armeiro: devolvido ${WEAPONS[long].name}. Fica o revólver.`);
}

function refillRounds(): void {
  for (const gun of ARMS) loaded[gun] = WEAPONS[gun].rounds;
  note('Armeiro: munição reposta em tudo o que está com você.');
}

/** The patrol is near enough to whoever asks (on the drive in front of them). */
function patrolNear(x: number, z: number, reach: number): boolean {
  return !player.rolledOver && Math.hypot(player.x - x, player.z - z) < reach;
}

function fillTank(x: number, z: number): void {
  if (!patrolNear(x, z, 30)) return void note('Mecânico: traz a viatura aqui no pátio que eu abasteço.');
  const litres = Math.round((player.tank - player.fuel) * 60);
  if (litres < 2) return void note('Mecânico: o tanque já está cheio.');
  const cost = Math.max(1, Math.round(litres / 12));
  if (base.budget < cost) return void note(`Mecânico: dá Cr$ ${cost} mil e a verba não cobre.`);
  base.budget -= cost;
  player.fuel = player.tank;
  note(`Mecânico: tanque cheio, Cr$ ${cost} mil na conta do posto.`);
}

function askRepair(): void {
  const hurt = player.wrecked || player.burning || player.model.parts.some((part) => part.hp <= 0);
  if (!hurt) return void note('Mecânico: a viatura está inteira. Qualquer coisa, é só trazer.');
  note(base.within('oficina', player.x, player.z) ? 'Mecânico: sobe nela e para em cima do elevador, que eu conserto (Cr$ 20 mil).' : 'Mecânico: entra com ela na oficina e para em cima do elevador. Sai Cr$ 20 mil.');
}

function eatMeal(full: boolean): void {
  sky.hour = (sky.hour + (full ? 0.5 : 0.1)) % 24;
  me.morale = Math.min(1, me.morale + (full ? 0.25 + (base.items('geladeira') ? 0.1 : 0) : 0.04));
  me.fatigue = Math.max(0, me.fatigue - (full ? 0.1 : 0.05));
  note(full ? 'Cozinheira: um PF caprichado e um café. O moral sobe.' : 'Cozinheira: cafezinho passado agora. Dá uma acordada.');
}

/** Night shifts run on coffee, cigarettes and coxinha (owner, 21/12). */
function nightBite(what: 'cafe' | 'coxinha' | 'cigarro'): void {
  if (what === 'cafe') {
    me.fatigue = Math.max(0, me.fatigue - 0.06);
    me.morale = Math.min(1, me.morale + 0.02);
    sky.hour = (sky.hour + 0.05) % 24;
    note('Café da garrafa térmica, requentado desde as seis. Acorda.');
  } else if (what === 'coxinha') {
    if (base.budget < 1) return void note('A caixinha da coxinha está vazia e a verba também.');
    base.budget -= 1;
    me.morale = Math.min(1, me.morale + 0.08);
    me.fatigue = Math.max(0, me.fatigue - 0.03);
    sky.hour = (sky.hour + 0.1) % 24;
    note('Coxinha da estufa, Cr$ 1 mil na caixinha. Meio fria, mas desce.');
  } else {
    me.morale = Math.min(1, me.morale + 0.05);
    sky.hour = (sky.hour + 0.15) % 24;
    note('Um cigarro na porta, olhando a pista vazia. A cabeça esfria.');
  }
}

/** The coffee flask and the coxinha warmer on a little table. */
function nightStand(): THREE.Object3D {
  const group = new THREE.Group();
  const add = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, round = false): void => {
    const mesh = new THREE.Mesh(round ? new THREE.CylinderGeometry(w / 2, w / 2, h, 8) : new THREE.BoxGeometry(w, h, d), ps1Material(color));
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  add(1, 0.06, 0.6, '#7a5a3a', 0, 0.8, 0);
  for (const [x, z] of [[-0.42, -0.24], [0.42, -0.24], [-0.42, 0.24], [0.42, 0.24]] as const) add(0.05, 0.8, 0.05, '#4a3a2a', x, 0.4, z);
  add(0.16, 0.34, 0, '#c23b2e', -0.3, 1.0, 0, true);
  add(0.12, 0.05, 0, '#e9e4d4', -0.3, 1.19, 0, true);
  add(0.5, 0.32, 0.36, '#d8b23a', 0.18, 0.99, 0);
  add(0.44, 0.2, 0.3, '#f2d48a', 0.18, 1.02, 0.01);
  return group;
}

function askForCall(): void {
  if (call) return void note(call.phase === 'offered' ? 'Plantonista: tem uma no rádio esperando você responder.' : 'Plantonista: você já está com uma ocorrência.');
  callTimer = Math.min(callTimer, 4);
  note('Plantonista: vou ver com a Central o que tem por aí.');
}

const staff: Staff[] = [
  {
    room: 'armas',
    name: 'ARMEIRO · Sd. Bezerra',
    shirt: UNIFORM,
    at: [16, 5.4],
    options: () => [
      ['Equipar os soldados', signGuns],
      ['Devolver a minha arma longa', returnGuns],
      ['Repor munição', refillRounds],
    ],
    figure: null,
  },
  {
    room: 'oficina',
    name: 'MECÂNICO · Seu Valdir',
    shirt: '#3a5a8a',
    at: [11, 5.6],
    civil: true,
    state: 'away',
    path: [[10, 2.2], [11, 4]],
    options: () => {
      const here = base.spot(11, 5.6);
      return [
        ['Consertar a viatura', askRepair],
        ['Abastecer a viatura', () => fillTank(here.x, here.z)],
      ];
    },
    figure: null,
  },
  {
    room: 'refeitorio',
    name: 'COZINHEIRA · Dona Cida',
    shirt: '#efece4',
    at: [18.6, 5.5],
    civil: true,
    state: 'away',
    path: [[19.5, 2.2], [19.5, 3.6]],
    options: () => [
      ['Almoçar (PF e café)', () => eatMeal(true)],
      ['Só um cafezinho', () => eatMeal(false)],
    ],
    figure: null,
  },
  {
    room: 'refeitorio',
    name: 'REFEITÓRIO · madrugada',
    shirt: '',
    at: [18.6, 5.5],
    when: () => staff.find((one) => one.civil && one.room === 'refeitorio')?.state !== 'in',
    prop: nightStand,
    options: () => [
      ['Café da garrafa', () => nightBite('cafe')],
      ['Coxinha da estufa (Cr$ 1 mil)', () => nightBite('coxinha')],
      ['Um cigarro na porta', () => nightBite('cigarro')],
    ],
    figure: null,
  },
  {
    room: 'alojamento',
    name: 'PLANTONISTA · Cb. Nogueira',
    shirt: UNIFORM,
    // Beside the door of the post, clear of the way in, under the canopy, facing the yard.
    at: [13, -5.6],
    options: () => [
      ['Situação do posto', () => ((postOpen = true), showPost())],
      ['Tem ocorrência pra mim?', askForCall],
    ],
    figure: null,
  },
];

/** People in when their room is built, out when it goes. */
function placeStaff(): void {
  for (const one of staff) {
    const wanted = base.count(one.room) > 0 && (!one.civil || one.state === 'in') && (one.when?.() ?? true);
    if (wanted && !one.figure) {
      const figure = one.prop ? one.prop() : buildFigure(one.shirt, { seed: one.name });
      const at = base.spot(one.at[0], one.at[1]);
      // Standing, hips where a walker's are (game/walker.ts).
      figure.position.set(at.x, one.prop ? 0 : 0.75 * FIGURE_SCALE, at.z);
      figure.rotation.y = base.facingRoad;
      scene.add(figure);
      one.figure = figure;
    } else if (!wanted && one.figure) {
      one.figure.removeFromParent();
      one.figure = null;
    }
  }
}

function staffNear(x: number, z: number, reach = 2.2): Staff | null {
  let best: Staff | null = null;
  let gap = reach;
  for (const one of staff) {
    if (!one.figure) continue;
    const d = Math.hypot(one.figure.position.x - x, one.figure.position.z - z);
    if (d < gap) [best, gap] = [one, d];
  }
  return best;
}

const staffMenu = document.createElement('div');
staffMenu.style.cssText =
  'position:fixed;left:50%;bottom:150px;transform:translateX(-50%);min-width:250px;font:13px monospace;color:#f2efe6;background:rgba(20,22,18,0.9);border:1px solid #c9a33c;padding:6px 0;display:none;z-index:6';
document.body.appendChild(staffMenu);
let staffOpen: Staff | null = null;
let staffPick = 0;

function staffOptions(one: Staff): [string, () => void][] {
  return [...one.options(), ['Fechar', () => undefined]];
}

function renderStaffMenu(): void {
  const one = staffOpen;
  if (!one) return void (staffMenu.style.display = 'none');
  const options = staffOptions(one);
  staffMenu.style.display = 'block';
  staffMenu.innerHTML = '';
  const head = document.createElement('div');
  head.textContent = one.name;
  head.style.cssText = 'color:#c9a33c;padding:0 10px 4px;letter-spacing:1px';
  staffMenu.appendChild(head);
  options.forEach(([label], n) => {
    const row = document.createElement('div');
    row.textContent = `${n + 1}  ${label}`;
    row.style.cssText = `padding:2px 10px;cursor:pointer;${n === staffPick ? 'background:#e9e3d2;color:#1d1b18' : ''}`;
    row.addEventListener('mouseenter', () => {
      staffPick = n;
      renderStaffMenu();
    });
    row.addEventListener('click', () => chooseStaff(n));
    staffMenu.appendChild(row);
  });
}

function chooseStaff(n: number): void {
  const one = staffOpen;
  if (!one) return;
  const option = staffOptions(one)[n];
  staffOpen = null;
  renderStaffMenu();
  option?.[1]();
}

// --- the post's doors (owner, 21/12: "o E poderia abrir ou fechar portas")

/** The door nearest a spot on the ground: the rooms' or, once they are loaded, the headquarters'. */
function doorAt(x: number, z: number, reach: number): Door | null {
  const room = base.doorNear(x, z, reach);
  let [best, gap] = [room?.door ?? null, room?.distance ?? reach];
  for (const one of inside?.doors ?? []) {
    const at = sedeAt(one.along, one.out);
    const d = Math.hypot(at.x - x, at.z - z);
    if (d < gap) [best, gap] = [one.door, d];
  }
  return best;
}

/** E by a door: it opens, or shuts unless someone is standing in it. */
function useDoor(): boolean {
  if (!onFoot) return false;
  const door = doorAt(onFoot.x, onFoot.z, 1.5);
  if (!door) return false;
  if (door.open && doorAt(onFoot.x, onFoot.z, 0.6) === door) return note('Saia do vão para fechar a porta.'), true;
  door.toggle();
  audio?.click();
  return true;
}

/** Seconds until a shut door may say again how it opens. */
let doorHint = 0;
function swingDoors(dt: number): void {
  doorHint = Math.max(0, doorHint - dt);
  base.swingDoors(dt, walkers);
  for (const one of inside?.doors ?? []) {
    const at = sedeAt(one.along, one.out);
    if (walkers.some((walker) => Math.hypot(walker.x - at.x, walker.z - at.z) < 1.8)) one.door.held = 0.8;
    one.door.update(dt);
  }
}

/** E beside someone of the post: their menu. */
function talkStaff(): boolean {
  if (!onFoot) return false;
  // The captain stands by the desk: he only comes before the PC while the order is to talk to him.
  if (act?.order?.goal === 'captain' && salute()) return true;
  if (sitAtPc()) return true;
  if (openCabinet()) return true;
  if (salute()) return true;
  const one = staffNear(onFoot.x, onFoot.z);
  if (!one) return false;
  staffOpen = one;
  staffPick = 0;
  renderStaffMenu();
  return true;
}

/** Each frame: the people turn to whoever comes near; the menu closes when the officer walks off. */
// --- inside the headquarters (owner, 21/12): rooms built on the way in, dropped on the way out

/** The post's own frame: `along` the road from the door, `out` from the road's edge (world/sede.ts). */
function sedeFrame(): { x: number; z: number; ax: number; az: number; ox: number; oz: number } {
  // base.spot: along = i*2 - 24, out = 31 + j*2.
  const origin = base.spot(12, -15.5);
  const along = base.spot(13, -15.5);
  const out = base.spot(12, -15);
  return { x: origin.x, z: origin.z, ax: (along.x - origin.x) / 2, az: (along.z - origin.z) / 2, ox: out.x - origin.x, oz: out.z - origin.z };
}
function sedeAt(along: number, out: number): { x: number; z: number } {
  const f = sedeFrame();
  return { x: f.x + f.ax * along + f.ox * out, z: f.z + f.az * along + f.oz * out };
}
function sedeLocal(x: number, z: number): { along: number; out: number } {
  const f = sedeFrame();
  const dx = x - f.x;
  const dz = z - f.z;
  return { along: dx * f.ax + dz * f.az, out: dx * f.ox + dz * f.oz };
}
function inSede(x: number, z: number, margin = 0): boolean {
  if (!fullPost()) return false;
  const p = sedeLocal(x, z);
  return p.along > SEDE.along[0] - margin && p.along < SEDE.along[1] + margin && p.out > SEDE.out[0] - margin && p.out < SEDE.out[1] + margin;
}

let inside: Inside | null = null;
/** Loads the rooms as the officer comes through the door, drops them once he is out. */
function sedeVisit(): void {
  const who = onFoot && !riding ? onFoot : null;
  // Owner, 21/12: the roof comes off a few steps before the door, so the way in shows.
  const want = !!who && (inside ? inSede(who.x, who.z, 5.5) : inSede(who.x, who.z, 4.5));
  if (want && !inside) {
    inside = buildSede();
    const f = sedeFrame();
    // Local x along, z out: a turn only if along x up comes out as `out`, otherwise out is mirrored.
    const x = new THREE.Vector3(f.ax, 0, f.az);
    const zAxis = new THREE.Vector3(-f.az, 0, f.ax);
    const mirrored = zAxis.x * f.ox + zAxis.z * f.oz < 0;
    if (mirrored) inside.group.scale.z = -1;
    inside.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3(0, 1, 0), zAxis));
    inside.group.position.set(f.x, 0, f.z);
    scene.add(inside.group);
  } else if (!want && inside) {
    inside.group.removeFromParent();
    for (const { door } of inside.doors) door.dispose();
    inside.group.traverse((part) => (part as THREE.Mesh).geometry?.dispose());
    inside = null;
  }
  for (const part of postHouse.parts) part.visible = !inside;
}

/** Inside, the partitions and the furniture stop him; the doors let him through. */
function sedeConfine(was: { x: number; z: number }, now: { x: number; z: number }): { x: number; z: number } {
  if (works.sedeWalls) {
    // Still going up: nobody but the masons goes in.
    const within = (p: { along: number; out: number }): boolean => Math.abs(p.along) < 9.4 && p.out > 20.1 && p.out < 28.9;
    const [from, to] = [sedeLocal(was.x, was.z), sedeLocal(now.x, now.z)];
    if (!within(to) || within(from)) return now;
    if (!within({ along: to.along, out: from.out })) return sedeAt(to.along, from.out);
    if (!within({ along: from.along, out: to.out })) return sedeAt(from.along, to.out);
    return { x: was.x, z: was.z };
  }
  if (!inside) return now;
  // A shut door is a wall.
  const solids = [...inside.solids, ...inside.doors.filter(({ door }) => !door.passable).map(({ solid }) => solid)];
  const body = 0.28;
  const blocked = (p: { along: number; out: number }): boolean =>
    solids.some((r: Solid) => p.along > r.along[0] - body && p.along < r.along[1] + body && p.out > r.out[0] - body && p.out < r.out[1] + body);
  const from = sedeLocal(was.x, was.z);
  const to = sedeLocal(now.x, now.z);
  if (!blocked(to)) return now;
  // Slide along whatever is in the way.
  if (!blocked({ along: to.along, out: from.out })) return sedeAt(to.along, from.out);
  if (!blocked({ along: from.along, out: to.out })) return sedeAt(from.along, to.out);
  return { x: was.x, z: was.z };
}

const fichario = new Fichario();

/**
 * The 3x4 in the files (owner, 21/12: "as fotos das fichas devem ser uma captura do 3d da
 * galera"): the person's own figure, the same seed as walks about the post, from the chest up
 * against the grey wall of a photo booth. One small renderer of its own, each face kept.
 */
let booth: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; target: THREE.WebGLRenderTarget } | null = null;
const portraits = new Map<string, string>();
const PHOTO_W = 60;
const PHOTO_H = 80;
function portrait(seed: string, shirt: string): string {
  const kept = portraits.get(seed);
  if (kept) return kept;
  if (!booth) {
    const room = new THREE.Scene();
    room.background = new THREE.Color('#c8ccd0');
    room.add(new THREE.HemisphereLight('#ffffff', '#6a6660', 1.6));
    const flash = new THREE.DirectionalLight('#ffffff', 1.4);
    flash.position.set(0.6, 2.4, 3);
    room.add(flash);
    const target = new THREE.WebGLRenderTarget(PHOTO_W, PHOTO_H, { colorSpace: THREE.SRGBColorSpace });
    booth = { scene: room, camera: new THREE.PerspectiveCamera(22, PHOTO_W / PHOTO_H, 0.1, 20), target };
  }
  const figure = buildFigure(shirt, { seed });
  booth.scene.add(figure);
  // Only what shows: a figure carries hidden parts (props, a gun) that would throw the framing off.
  const box = new THREE.Box3();
  figure.updateMatrixWorld(true);
  figure.traverseVisible((part) => {
    if ((part as THREE.Mesh).isMesh) box.expandByObject(part, false);
  });
  const top = box.max.y;
  const height = top - box.min.y;
  // Head and shoulders: the top third of him, looked at square from the front.
  const middle = top - height * 0.16;
  booth.camera.position.set(0, middle, height * 1.05);
  booth.camera.lookAt(0, middle, 0);
  // The game's own renderer, into a small target: no second WebGL context to lose.
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(booth.target);
  // Drawn apart from the world: not lifted by the land under the origin.
  useLand(false);
  renderer.render(booth.scene, booth.camera);
  useLand(true);
  const pixels = new Uint8Array(PHOTO_W * PHOTO_H * 4);
  renderer.readRenderTargetPixels(booth.target, 0, 0, PHOTO_W, PHOTO_H, pixels);
  renderer.setRenderTarget(before);
  figure.removeFromParent();
  const sheet = document.createElement('canvas');
  sheet.width = PHOTO_W;
  sheet.height = PHOTO_H;
  const g = sheet.getContext('2d')!;
  const image = g.createImageData(PHOTO_W, PHOTO_H);
  // GL rows run bottom up.
  for (let row = 0; row < PHOTO_H; row += 1) image.data.set(pixels.subarray((PHOTO_H - 1 - row) * PHOTO_W * 4, (PHOTO_H - row) * PHOTO_W * 4), row * PHOTO_W * 4);
  g.putImageData(image, 0, 0);
  const url = sheet.toDataURL('image/png');
  portraits.set(seed, url);
  return url;
}
function cabinetNear(x: number, z: number): boolean {
  if (!inside) return false;
  const at = sedeAt(CABINET.along, CABINET.out);
  return Math.hypot(x - at.x, z - at.z) < 1.1;
}

const WHY = [
  'atraso na rendição do plantão',
  'viatura devolvida sem combustível',
  'fardamento incompleto em serviço',
  'cochilou na escuta do rádio',
  'BO entregue com rasura',
  'discussão com motorista abordado',
  'deixou o estande sem recolher os estojos',
  'faltou sem avisar',
];
/** The paper copy of a file: the same person as on the PC, with the warnings written in. */
function sheetOf(file: Dossier): Sheet {
  let seed = 11;
  for (const char of file.name) seed = (seed * 31 + char.charCodeAt(0)) % 100003;
  const warnings: string[] = [];
  for (let n = 0; n < file.warnings; n += 1) {
    const month = 1 + ((seed + n * 5) % 12);
    const year = 89 + ((seed + n) % 4);
    warnings.push(`${String(1 + ((seed * (n + 3)) % 28)).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year} — ${WHY[(seed + n * 3) % WHY.length]}`);
  }
  const remark = file.police
    ? file.skills.volante >= 8
      ? 'bom de volante, serve p/ escolta'
      : file.skills.pontaria < 5
        ? 'mandar pro estande'
        : file.warnings > 1
          ? 'conversar c/ ele'
          : 'ok'
    : file.warnings
      ? 'ver c/ a firma'
      : 'nunca falta';
  const person = staff.find((one) => one.name.endsWith(file.name));
  const shirt = file.police ? UNIFORM : person?.shirt || '#b8b0a0';
  return {
    photo: photoOf(file),
    name: file.name,
    role: file.role,
    police: file.police,
    age: file.age,
    years: file.years,
    skills: SKILLS.map(({ id, name }): [string, number] => [name, file.skills[id]]),
    gear: file.officer ? gearLine(file.officer.kit) : undefined,
    pay: file.pay,
    habit: file.habit,
    warnings,
    remark,
    shirt,
    seed,
  };
}

/** The person's 3x4, the same picture on the PC and in the paper file. */
function photoOf(file: Dossier): string {
  const person = staff.find((one) => one.name.endsWith(file.name));
  return portrait(person ? person.name : file.name, file.police ? UNIFORM : person?.shirt || '#b8b0a0');
}

function openCabinet(anywhere = false): boolean {
  if (!anywhere && (!onFoot || !cabinetNear(onFoot.x, onFoot.z))) return false;
  fichario.show(everyone().map(sheetOf));
  return true;
}

// --- the post's old PC (owner, 21/12): the schedule, the files, the reports and a planning map,
// at a desk; it only makes sense sitting down

/** A report from a closed call, handwritten in the street, waiting to be typed up. */
interface Report {
  number: number;
  kind: CallKind;
  road: string;
  km: number;
  hour: string;
  victims: 'nenhuma' | 'ferido' | 'obito';
  unit: string;
  by: string;
  x: number;
  z: number;
  typed: boolean;
}
const reports: Report[] = [];
let reportNumber = 41;

function fileReport(kind: CallKind, index: number, officer: Officer, victims: Report['victims']): void {
  const at = { x: track.x(index), z: track.z(index) };
  reports.push({
    number: (reportNumber += 1),
    kind,
    road: track.strand(index).code,
    km: Math.floor(kilometre(track, index) ?? 0),
    hour: sky.clock,
    victims,
    unit: officer.unit,
    by: `${officer.rank} ${officer.name}`,
    ...at,
    typed: false,
  });
}

/** Where the desk stands: in the sergeant's room in the headquarters, or inside the wooden booth in the campaign. */
function pcSpot(): { x: number; z: number } {
  return fullPost() ? sedeAt(6, 25.2) : base.spot(10, -13.2);
}
let pcDesk: THREE.Object3D | null = null;

function placePc(): void {
  if (pcDesk) return;
  const group = new THREE.Group();
  const add = (w: number, h: number, d: number, color: string, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ps1Material(color));
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  // A steel office desk, a beige monitor on its case, the keyboard, a pile of forms and an ashtray.
  add(1.4, 0.06, 0.7, '#6a6e66', 0, 0.76, 0);
  add(0.06, 0.76, 0.66, '#55594f', -0.66, 0.38, 0);
  add(0.4, 0.7, 0.66, '#55594f', 0.48, 0.38, 0);
  add(0.46, 0.12, 0.4, '#cfc6ae', -0.1, 0.85, -0.05);
  add(0.4, 0.34, 0.36, '#cfc6ae', -0.1, 1.08, -0.07);
  add(0.3, 0.22, 0.02, '#1a3a1e', -0.1, 1.09, 0.115);
  add(0.42, 0.03, 0.14, '#bdb49c', -0.1, 0.8, 0.22);
  add(0.22, 0.08, 0.3, '#efe8d0', 0.45, 0.83, 0.05);
  add(0.1, 0.03, 0.1, '#8a8a8a', 0.3, 0.8, 0.22);
  // The chair.
  add(0.46, 0.06, 0.46, '#3a3a40', -0.1, 0.46, 0.65);
  add(0.46, 0.5, 0.06, '#3a3a40', -0.1, 0.72, 0.88);
  add(0.05, 0.44, 0.05, '#2a2a2a', -0.1, 0.22, 0.65);
  const at = pcSpot();
  group.position.set(at.x, 0, at.z);
  // The screen to the door, the chair to the yard: whoever sits faces the building.
  group.rotation.y = base.facingRoad;
  scene.add(group);
  pcDesk = group;
}

function pcNear(x: number, z: number, reach: number): boolean {
  const at = pcSpot();
  // The booth is too small to stand in: its PC is used from outside, over the counter.
  return Math.hypot(x - at.x, z - at.z) < (fullPost() ? reach : 2.9);
}

const terminal = new Terminal(() => undefined);

function sitAtPc(): boolean {
  if (!onFoot || !pcNear(onFoot.x, onFoot.z, 1.8)) return false;
  terminal.start(pcMenu);
  return true;
}

/** A line of a table: each piece padded to its width. */
function row(...cells: [string, number][]): string {
  return cells.map(([text, width]) => text.slice(0, width).padEnd(width)).join(' ');
}

/** The invitation is on the PC from the last talk with the captain on. */
function letterWaiting(): boolean {
  return !!act?.last && (!act.order || act.order.id === 'letter');
}

function pcMenu(): void {
  const waiting = reports.filter((one) => !one.typed).length;
  terminal.show({
    lines: [
      `SGT. DE DIA - ${sky.clock}          VERBA Cr$ ${base.budget} MIL`,
      '',
      '  1  ESCALA DE PATRULHAS',
      '  2  FICHAS DO PESSOAL',
      `  3  BOLETINS DE OCORRENCIA   (${waiting} A DIGITAR)`,
      '  4  STAFF E FOLHA DE PAGAMENTO',
      '  5  MAPA DE PLANEJAMENTO',
      act ? '  6  OBRAS (SO COM A CHEFIA DO POSTO)' : '  6  OBRAS E EQUIPAMENTOS DO POSTO',
      ...(act || act2 ? ['  7  ENCERRAR O EXPEDIENTE'] : []),
      ...(letterWaiting() ? ['  8  MENSAGEM DA SUPERINTENDENCIA'] : []),
      ...(cases ? [`  8  CASOS EM ABERTO           (${cases.waiting(caseFacts())} A DECIDIR)`] : []),
      '',
      '  0  DESLIGAR',
      '',
      'TECLE O NUMERO DA OPCAO',
    ],
    keys: {
      '1': () => terminal.wait(pcSchedule),
      '2': () => terminal.wait(pcFiles),
      '3': () => terminal.wait(pcReports),
      '4': () => terminal.wait(pcPayroll),
      '5': () => terminal.wait(pcMap, 1200),
      ...(act ? {} : { '6': () => terminal.wait(pcWorks) }),
      ...(act || act2 ? { '7': () => pcClose() } : {}),
      ...(letterWaiting() ? { '8': () => terminal.wait(pcLetter, 1200, false) } : {}),
      ...(cases ? { '8': () => terminal.wait(pcCases) } : {}),
      '0': () => terminal.close(),
      Escape: () => terminal.close(),
    },
  });
}
const back = (): void => terminal.wait(pcMenu, 300, false);

// The works by the PC (owner, 21/12: "fechar o basebuilding certinho no micro do posto"): the
// standard plan's rooms and equipment, each ordered with a key, at its place in the plan, paid
// from the post's budget. O on the ground still builds anywhere, by hand.

/** The old PC's screen has no accents. */
const plain = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
/** A room of the plan, built (its kind at its place) or not. */
function planRoomBuilt(kind: RoomKind, i: number, j: number): boolean {
  return base.rooms.some((room) => room.kind === kind && room.i === i && room.j === j);
}
function planRoomCost(kind: RoomKind, along: number, out: number): number {
  return ZONES[kind].perCell * along * out + (PLAN_DOORS[kind] ? DOOR_COST : 0);
}

/** What the post earns for each call seen through, in thousands: the way out when the money ends. */
const CALL_PAY = 30;

function pcWorks(said = ''): void {
  const keys: Record<string, () => void> = { '0': back, Escape: back, '9': () => terminal.wait(() => pcEquipment(), 300, false) };
  // Owner, 21/12: planned and approved here; the masons do the building.
  const lines = [`OBRAS DO POSTO - PLANTA PADRAO      VERBA Cr$ ${base.budget} MIL`, '', row(['', 3], ['COMODO', 27], ['SITUACAO', 10], ['CUSTO', 14])];
  if (act2) {
    // The headquarters first: the lot comes with a wooden booth.
    const under = works.progress('sede', SEDE_SITE.i, SEDE_SITE.j);
    lines.push(row(['S', 3], [`SEDE DO POSTO ${SEDE_SITE.along}x${SEDE_SITE.out}`, 27], [act2.sede ? 'PRONTO' : (under ?? 'FALTA'), 10], [act2.sede || under ? '' : `Cr$ ${SEDE_COST} MIL`, 14]));
    if (sedeFirst())
      keys.KeyS = () => {
        const said = works.sede();
        if (!works.progress('sede', SEDE_SITE.i, SEDE_SITE.j)) return terminal.wait(() => pcWorks(`NAO DEU: ${plain(said)}`), 400, false);
        note(said);
        saveGame();
        terminal.wait(() => pcWorks('APROVADA: SEDE DO POSTO. PEDREIROS DAS 07:00 AS 16:20.'), 1500);
      };
  }
  PLAN_ROOMS.forEach(([kind, i, j, along, out], n) => {
    const built = planRoomBuilt(kind, i, j);
    const under = works.progress(kind, i, j);
    const cost = planRoomCost(kind, along, out);
    lines.push(row([`${n + 1}`, 3], [`${plain(ZONES[kind].name)} ${along}x${out}`, 27], [built ? 'PRONTO' : (under ?? 'FALTA'), 10], [built || under ? '' : `Cr$ ${cost} MIL`, 14]));
    if (built || under) return;
    keys[String(n + 1)] = () => {
      if (sedeFirst()) return terminal.wait(() => pcWorks('PRIMEIRO A SEDE: TECLE S.'), 400, false);
      if (base.budget < cost) return terminal.wait(() => pcWorks(`VERBA INSUFICIENTE: CUSTA Cr$ ${cost} MIL. CADA CHAMADO RENDE ${CALL_PAY}.`), 400, false);
      const door = PLAN_DOORS[kind];
      const said = works.room(kind, i, j, along, out, door ? [door] : []);
      if (!works.progress(kind, i, j)) return terminal.wait(() => pcWorks(`NAO DEU: ${plain(said)}`), 400, false);
      note(said);
      saveGame();
      terminal.wait(() => pcWorks(`APROVADO: ${plain(ZONES[kind].name)}. PEDREIROS DAS 07:00 AS 16:20.`), 1500);
    };
  });
  lines.push('', '  9  EQUIPAMENTOS', '  0  VOLTA', '', said || 'TECLE O NUMERO DO COMODO PARA APROVAR A OBRA');
  terminal.show({ lines, keys });
}

/** The plan's equipment, by kind: how many of how many are in, and the next one ordered with a letter. */
function pcEquipment(said = ''): void {
  const back = (): void => terminal.wait(() => pcWorks(), 300, false);
  const keys: Record<string, () => void> = { '0': back, Escape: back };
  const kinds = [...new Set(PLAN_ITEMS.map(([kind]) => kind))];
  const lines = [`EQUIPAMENTOS - PLANTA PADRAO        VERBA Cr$ ${base.budget} MIL`, '', row(['', 3], ['EQUIPAMENTO', 28], ['TEM', 6], ['CADA', 12])];
  kinds.forEach((kind, n) => {
    const spec = ITEMS[kind];
    const planned = PLAN_ITEMS.filter(([k]) => k === kind);
    const missing = planned.filter(([, i, j]) => !base.rooms.some((room) => room.items.some((item) => item.kind === kind && item.i === i && item.j === j)) && !works.coming(kind, i, j));
    const onWay = planned.filter(([, i, j]) => works.coming(kind, i, j)).length;
    const letter = String.fromCharCode(65 + n);
    const roomThere = base.rooms.some((room) => room.kind === spec.room);
    const state = `${planned.length - missing.length - onWay}/${planned.length}`;
    lines.push(row([letter, 3], [plain(spec.name), 28], [state, 6], [missing.length ? (roomThere ? `Cr$ ${spec.cost} MIL` : `FALTA ${plain(ZONES[spec.room].name)}`) : onWay ? `A CAMINHO (${onWay})` : 'COMPLETO', 24]));
    const next = missing[0];
    if (!next || !roomThere) return;
    keys[`Key${letter}`] = () => {
      if (base.budget < spec.cost) return terminal.wait(() => pcEquipment(`VERBA INSUFICIENTE: CUSTA Cr$ ${spec.cost} MIL. CADA CHAMADO RENDE ${CALL_PAY}.`), 400, false);
      const [, i, j, turned] = next;
      const said = works.item(kind, i, j, turned ?? false);
      if (!works.coming(kind, i, j)) return terminal.wait(() => pcEquipment(`NAO DEU: ${plain(said)}`), 400, false);
      note(said);
      saveGame();
      terminal.wait(() => pcEquipment(`PEDIDO FEITO: ${plain(spec.name)}. VEM DE CAMINHAO.`), 1200);
    };
  });
  lines.push('', '  0  VOLTA', '', said || 'TECLE A LETRA PARA COMPRAR O PROXIMO');
  terminal.show({ lines, keys });
}

// The schedule: who is on by day, by night or off. A first draft: it does not yet decide who goes out.
type Duty = 'DIA' | 'NOITE' | 'FOLGA';
const schedule = new Map<string, Duty>();
function turnOf(officer: Officer): Duty {
  return schedule.get(officer.name) ?? (officer.unit === '03' ? 'NOITE' : 'DIA');
}

function pcSchedule(): void {
  seen.scheduleSeen += 1;
  const crew = crewNow();
  const order: Duty[] = ['DIA', 'NOITE', 'FOLGA'];
  const keys: Record<string, () => void> = { '0': back, Escape: back };
  crew.forEach((officer, n) => {
    keys[String(n + 1)] = () => {
      const next = order[(order.indexOf(turnOf(officer)) + 1) % order.length]!;
      schedule.set(officer.name, next);
      terminal.wait(pcSchedule, 250, false);
    };
  });
  terminal.show({
    lines: [
      'ESCALA DE PATRULHAS - SEMANA 51/1990',
      '',
      `   ${row(['VTR', 4], ['POLICIAL', 16], ['TURNO', 7], ['CANSACO', 8], ['MORAL', 6])}`,
      ...crew.map((officer, n) => ` ${n + 1} ${row([officer.unit, 4], [`${officer.rank} ${officer.name}`, 16], [cases?.absent(officer.unit, campaignDay) ? 'AUSENTE' : turnOf(officer), 7], [`${Math.round(officer.fatigue * 100)}%`, 8], [`${Math.round(officer.morale * 100)}%`, 6])}`),
      '',
      'DIA 06:00-18:00   NOITE 18:00-06:00',
      '',
      'TECLE O NUMERO P/ TROCAR O TURNO    0 VOLTA',
    ],
    keys,
  });
}

// The people's files: invented once from each name, the same every time.
interface Dossier {
  name: string;
  role: string;
  police: boolean;
  age: number;
  years: number;
  skills: Skills;
  habit: string;
  warnings: number;
  pay: number;
  officer: Officer | null;
}
const HABITS = ['NENHUM DECLARADO', 'CIGARRO', 'CAFE DEMAIS', 'JOGO DO BICHO', 'PINGA NA FOLGA', 'CIGARRO E CAFE', 'TRUCO'];
function fileOf(name: string, role: string, police: boolean, officer: Officer | null): Dossier {
  let hash = 7;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 100003;
  const pick = (n: number, salt: number): number => Math.floor(((hash * (salt * 7919 + 13)) % 9973) / 9973 * n);
  const age = 23 + pick(28, 1);
  return {
    name,
    role,
    police,
    age,
    years: 1 + pick(Math.max(1, age - 22), 2),
    skills: officer?.skills ?? firstSkills(name),
    habit: HABITS[pick(HABITS.length, 5)]!,
    warnings: (pick(9, 6) > 6 ? pick(3, 7) + 1 : 0) + (warned.get(name) ?? 0),
    pay: police ? 0 : 38 + pick(30, 8),
    officer,
  };
}
function everyone(): Dossier[] {
  const list = crewNow().map((officer) => fileOf(`${officer.rank} ${officer.name}`, `PATRULHEIRO VTR ${officer.unit}`, true, officer));
  for (const one of staff) {
    if (one.prop) continue;
    const [role, name] = one.name.split(' · ') as [string, string];
    list.push(fileOf(name, role, !one.civil, null));
  }
  return list;
}

function pcFiles(): void {
  const list = everyone();
  const keys: Record<string, () => void> = { '0': back, Escape: back };
  list.forEach((file, n) => (keys[String(n + 1)] = () => terminal.wait(() => pcFile(file))));
  terminal.show({
    lines: [
      'FICHAS DO PESSOAL',
      '',
      ...list.map((file, n) => ` ${n + 1}  ${row([file.name.toUpperCase(), 20], [file.role, 22], [file.police ? 'PRB' : 'CIVIL', 5])}`),
      '',
      'TECLE O NUMERO DA FICHA    0 VOLTA',
    ],
    keys,
  });
}

function pcFile(file: Dossier): void {
  const officer = file.officer;
  const bars = (value: number): string => '■'.repeat(Math.floor(value)) + '·'.repeat(10 - Math.floor(value));
  terminal.show({
    lines: [
      `FICHA FUNCIONAL - ${file.name.toUpperCase()}`,
      '',
      ' ┌────────┐  ' + `FUNCAO ........ ${file.role}`,
      ' │        │  ' + `VINCULO ....... ${file.police ? 'POLICIA RODOVIARIA BRASILEIRA' : 'CIVIL - FOLHA DO POSTO'}`,
      ' │  FOTO  │  ' + `IDADE ......... ${file.age} ANOS`,
      ' │  3x4   │  ' + `TEMPO DE CASA . ${file.years} ANO${file.years > 1 ? 'S' : ''}`,
      ' │        │  ' + (file.police ? `PONTARIA ...... ${bars(file.skills.pontaria)}` : `SALARIO ....... Cr$ ${file.pay} MIL/MES`),
      ' └────────┘  ' + (file.police ? `VOLANTE ....... ${bars(file.skills.volante)}` : ''),
      ...(file.police ? [`               FARO .......... ${bars(file.skills.faro)}`, `               CALMA ......... ${bars(file.skills.calma)}`] : []),
      '',
      `VICIOS ........ ${file.habit}`,
      `ADVERTENCIAS .. ${file.warnings || 'NENHUMA'}`,
      ...(officer
        ? [
            `NO TURNO ...... ${officer.closed} OCORRENCIA${officer.closed === 1 ? '' : 'S'} ENCERRADA${officer.closed === 1 ? '' : 'S'}`,
            `CANSACO ....... ${Math.round(officer.fatigue * 100)}%    MORAL ${Math.round(officer.morale * 100)}%`,
            `CONDUTA ....... ${officer.conduct > 0.15 ? 'EXEMPLAR' : officer.conduct < -0.15 ? 'SOB OBSERVACAO' : 'REGULAR'}`,
            `EQUIPAMENTO ... ${plain(gearLine(officer.kit))}`,
          ]
        : []),
      '',
      '0 VOLTA',
    ],
    photo: photoOf(file),
    keys: { '0': () => terminal.wait(pcFiles, 300, false), Escape: () => terminal.wait(pcFiles, 300, false) },
  });
}

const NATURE: Record<CallKind, string> = { acidente: 'ACIDENTE C/ VITIMA', pane: 'PANE MECANICA' };
const VICTIMS: Record<Report['victims'], string> = { nenhuma: 'NENHUMA', ferido: 'FERIDO SOCORRIDO', obito: 'OBITO NO LOCAL' };

function pcReports(): void {
  const waiting = reports.filter((one) => !one.typed);
  const keys: Record<string, () => void> = { '0': back, Escape: back };
  waiting.slice(0, 9).forEach((report, n) => (keys[String(n + 1)] = () => terminal.wait(() => typeReport(report, {}))));
  terminal.show({
    lines: [
      'BOLETINS DE OCORRENCIA - A DIGITAR',
      '',
      ...(waiting.length
        ? waiting.slice(0, 9).map((report, n) => ` ${n + 1}  BO ${String(report.number).padStart(4, '0')}  VTR ${report.unit}  ${report.hour}  ${NATURE[report.kind]}`)
        : ['  NENHUM BOLETIM PENDENTE.']),
      '',
      `DIGITADOS NO TURNO: ${reports.filter((one) => one.typed).length}`,
      '',
      'TECLE O NUMERO DO BO    0 VOLTA',
    ],
    keys,
  });
}

/** The call's carbon copy, as the officer filled it in on the road (owner: "é uma via da ocorrência"). */
function draft(report: Report): string[] {
  return [
    `BO ${report.number} - 2a via da ocorrencia`,
    '',
    `Vtr ${report.unit} - ${report.by}`,
    report.kind === 'acidente' ? 'Acidente, c/ vitima' : 'Pane, carro parado no acost.',
    `${report.road} km ${report.km}`,
    `as ${report.hour}`,
    report.victims === 'nenhuma' ? 'sem vitimas' : report.victims === 'obito' ? '1 obito no local' : '1 ferido, levado p/ resgate',
  ];
}

interface Typed {
  nature?: CallKind;
  road?: string;
  km?: string;
  hour?: string;
  victims?: Report['victims'];
  unit?: string;
}

/** Field by field, in the order of the form; then saved, or sent back. */
function typeReport(report: Report, done: Typed): void {
  const form = (): string[] => [
    `BOLETIM DE OCORRENCIA No ${String(report.number).padStart(4, '0')}`,
    '',
    `NATUREZA .... ${done.nature ? NATURE[done.nature] : ''}`,
    `RODOVIA ..... ${done.road ?? ''}`,
    `KM .......... ${done.km ?? ''}`,
    `HORA ........ ${done.hour ?? ''}`,
    `VITIMAS ..... ${done.victims ? VICTIMS[done.victims] : ''}`,
    `VIATURA ..... ${done.unit ?? ''}`,
  ];
  const next = (more: Typed): void => typeReport(report, { ...done, ...more });
  const paper = draft(report);
  const leave = (): void => terminal.wait(pcReports, 300, false);
  if (!done.nature)
    return terminal.show({ lines: [...form(), '', 'NATUREZA:  1 ACIDENTE C/ VITIMA   2 PANE MECANICA'], paper, keys: { '1': () => next({ nature: 'acidente' }), '2': () => next({ nature: 'pane' }), Escape: leave } });
  if (done.road === undefined) return terminal.show({ lines: form(), paper, input: { label: 'RODOVIA', max: 8, enter: (text) => next({ road: text }) }, keys: { Escape: leave } });
  if (done.km === undefined) return terminal.show({ lines: form(), paper, input: { label: 'KM', max: 4, enter: (text) => next({ km: text }) }, keys: { Escape: leave } });
  if (done.hour === undefined) return terminal.show({ lines: form(), paper, input: { label: 'HORA (HH:MM)', max: 5, enter: (text) => next({ hour: text }) }, keys: { Escape: leave } });
  if (!done.victims)
    return terminal.show({
      lines: [...form(), '', 'VITIMAS:  1 NENHUMA   2 FERIDO SOCORRIDO   3 OBITO NO LOCAL'],
      paper,
      keys: { '1': () => next({ victims: 'nenhuma' }), '2': () => next({ victims: 'ferido' }), '3': () => next({ victims: 'obito' }), Escape: leave },
    });
  if (done.unit === undefined) return terminal.show({ lines: form(), paper, input: { label: 'VIATURA', max: 3, enter: (text) => next({ unit: text }) }, keys: { Escape: leave } });
  terminal.show({
    lines: [...form(), '', '1 GRAVAR E ENVIAR     2 REFAZER     0 DEIXA PRA DEPOIS'],
    paper,
    keys: { '1': () => terminal.wait(() => sendReport(report, done), 1500), '2': () => typeReport(report, {}), '0': leave, Escape: leave },
  });
}

function sendReport(report: Report, done: Typed): void {
  const same = (a: string | undefined, b: string): boolean => (a ?? '').replace(/[^0-9A-Z]/g, '') === b.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const wrong: string[] = [];
  if (done.nature !== report.kind) wrong.push('NATUREZA');
  if (!same(done.road, report.road)) wrong.push('RODOVIA');
  if (!same(done.km, String(report.km))) wrong.push('KM');
  if (!same(done.hour, report.hour)) wrong.push('HORA');
  if (done.victims !== report.victims) wrong.push('VITIMAS');
  if (Number(done.unit) !== Number(report.unit)) wrong.push('VIATURA');
  if (!wrong.length) {
    report.typed = true;
    seen.typed += 1;
    reputation.superintendencia = Math.min(100, reputation.superintendencia + 1);
  } else reputation.superintendencia = Math.max(0, reputation.superintendencia - 1);
  terminal.show({
    lines: wrong.length
      ? ['', '*** BO DEVOLVIDO PELA SUPERINTENDENCIA ***', '', `NAO CONFERE COM A VIA: ${wrong.join(', ')}`, '', 'O BO VOLTA PARA A FILA.', '', 'TECLE ENTER']
      : ['', `BO ${String(report.number).padStart(4, '0')} GRAVADO E ENVIADO.`, '', 'A SUPERINTENDENCIA AGRADECE.', '', 'TECLE ENTER'],
    keys: { Enter: () => terminal.wait(pcReports, 300, false), Escape: () => terminal.wait(pcReports, 300, false) },
  });
}

function pcPayroll(): void {
  const civil = staff.filter((one) => one.civil);
  const files = civil.map((one) => {
    const [role, name] = one.name.split(' · ') as [string, string];
    return { file: fileOf(name, role, false, null), one };
  });
  const total = files.reduce((sum, { file }) => sum + file.pay, 0);
  const where = (one: Staff): string => (one.state === 'in' ? 'NO POSTO' : one.state === 'coming' ? 'CHEGANDO' : one.state === 'going' ? 'SAINDO' : 'EM CASA');
  terminal.show({
    lines: [
      'STAFF CIVIL E FOLHA DE PAGAMENTO',
      '',
      `   ${row(['NOME', 14], ['FUNCAO', 12], ['SALARIO', 13], ['AGORA', 9])}`,
      ...files.map(({ file, one }) => `   ${row([file.name.toUpperCase(), 14], [file.role, 12], [`Cr$ ${file.pay} MIL`, 13], [where(one), 9])}`),
      '',
      `TOTAL DA FOLHA: Cr$ ${total} MIL/MES`,
      '',
      'ONIBUS DA FIRMA: CHEGA 06:40  SAI 17:20',
      'POLICIAIS SAO PAGOS PELA UNIAO, FORA DESTA FOLHA.',
      '',
      '0 VOLTA',
    ],
    keys: { '0': back, Escape: back },
  });
}

function pcMap(): void {
  // The region in green lines: where the patrols are and the day's calls.
  const sheet = document.createElement('canvas');
  const { g, scale } = mapCanvas(sheet, track, 0.5);
  sheet.style.filter = 'grayscale(1) invert(1) sepia(1) hue-rotate(70deg) saturate(4) brightness(0.8) contrast(1.3)';
  sheet.style.opacity = '0.85';
  const mark = (x: number, z: number, draw: (cx: number, cy: number) => void): void => {
    const [mx, my] = toMap(x, z);
    g.setTransform(scale, 0, 0, scale, 0, 0);
    draw(mx, my);
  };
  g.lineWidth = 2 / scale;
  for (const report of reports) {
    mark(report.x, report.z, (cx, cy) => {
      g.strokeStyle = '#000';
      g.beginPath();
      g.moveTo(cx - 4, cy - 4);
      g.lineTo(cx + 4, cy + 4);
      g.moveTo(cx + 4, cy - 4);
      g.lineTo(cx - 4, cy + 4);
      g.stroke();
    });
  }
  for (const patrol of patrols) {
    if (patrol.out || offDuty(patrol)) continue;
    const x = patrol.driver ? patrol.driver.vehicle.x : track.x(patrol.index);
    const z = patrol.driver ? patrol.driver.vehicle.z : track.z(patrol.index);
    mark(x, z, (cx, cy) => {
      g.fillStyle = '#000';
      g.fillRect(cx - 3, cy - 3, 6, 6);
    });
  }
  mark(player.x, player.z, (cx, cy) => {
    g.fillStyle = '#000';
    g.beginPath();
    g.arc(cx, cy, 4, 0, Math.PI * 2);
    g.fill();
  });
  terminal.show({
    lines: ['MAPA DE PLANEJAMENTO - TRECHO DO POSTO', ...Array.from({ length: 19 }, () => ''), '■ VIATURAS   ● VTR 01   X OCORRENCIAS DO DIA      0 VOLTA'],
    picture: sheet,
    keys: { '0': back, Escape: back },
  });
}

// --- the company bus (owner, 21/12): civilian staff come in and go home on a timetable

/** The bus pulls up at the post's gate at these hours; the staff work in between. */
const BUS_IN = 6.6;
const BUS_OUT = 17.2;
/** The stop on the shoulder in front of the gate, in the lot's squares. */
const BUS_STOP: [number, number] = [12, -16.2];
/** How far off the bus comes from and goes to, m. */
const BUS_REACH = 320;

interface Bus {
  vehicle: Vehicle;
  /** Metres along its way: negative before the stop, 0 at it, positive leaving. */
  s: number;
  speed: number;
  phase: 'in' | 'stopped' | 'out';
  /** Bringing people in the morning, or taking them home in the evening. */
  run: 'in' | 'out';
  wait: number;
}
let bus: Bus | null = null;
const commuters = new Map<Staff, Walker>();

/** The bus only runs where someone could see it; elsewhere the day just settles. */
function nearPost(): boolean {
  const at = onFoot ?? player;
  return Math.hypot(at.x - base.centre.x, at.z - base.centre.z) < 600;
}

function civilStaff(): Staff[] {
  return staff.filter((one) => one.civil && base.count(one.room) > 0);
}

/** On the clock between the morning bus and the evening one. */
function onTheClock(hour: number): boolean {
  return hour >= BUS_IN && hour < BUS_OUT;
}

/** Where the bus is on its way: the lane far off, easing onto the shoulder at the stop. */
function busPose(s: number): { x: number; z: number; heading: number } {
  const stop = base.spot(BUS_STOP[0], BUS_STOP[1]);
  const at = track.locate(stop.x, stop.z);
  const side = at.lateral >= 0 ? 1 : -1;
  // Traffic keeps right: with the post on the right of the road the bus runs with it.
  const index = track.along(at.index, side * s, 30);
  const blend = Math.min(1, Math.abs(s) / 60);
  const lateral = at.lateral * (1 - blend) + side * 1.75 * blend;
  const point = track.offset(index, lateral);
  return { ...point, heading: track.heading(index) + (side > 0 ? 0 : Math.PI) };
}

function sendBus(run: 'in' | 'out'): void {
  const vehicle = new Vehicle(buildCar({ kind: 'bus', color: '#e9e4d4', accent: '#2a5aa8' }), BUS);
  scene.add(vehicle.model.root);
  bus = { vehicle, s: -BUS_REACH, speed: 20, phase: 'in', run, wait: 0 };
  placeBus(0);
}

function placeBus(dt: number): void {
  if (!bus) return;
  const pose = busPose(bus.s);
  bus.vehicle.place(pose.x, pose.z, pose.heading, bus.phase === 'stopped' ? 0 : bus.speed);
  bus.vehicle.sync(dt);
}

function walkPath(one: Staff, inward: boolean): { x: number; z: number }[] {
  const stop = base.spot(BUS_STOP[0], BUS_STOP[1] + 0.9);
  const door = base.spot(12, -5.2);
  const yard = [...(one.path ?? []), one.at].map(([i, j]) => base.spot(i, j));
  // In through the front door, out at the back (the building has no corridor yet: they pass through).
  const way = [stop, base.spot(12, -14.5), door, base.spot(12, -1.2), ...yard];
  return inward ? way.slice(1) : way.reverse().slice(1);
}

const routes = new Map<Staff, { x: number; z: number }[]>();

function startWalk(one: Staff, inward: boolean): void {
  const way = walkPath(one, inward);
  const from = inward ? base.spot(BUS_STOP[0], BUS_STOP[1] + 0.9) : base.spot(one.at[0], one.at[1]);
  const walker = new Walker(from.x, from.z, base.facingRoad, one.shirt);
  walkers.push(walker);
  scene.add(walker.figure, walker.shadow);
  commuters.set(one, walker);
  routes.set(one, way);
  walker.target = way.shift() ?? null;
  one.state = inward ? 'coming' : 'going';
}

function endWalk(one: Staff): void {
  const walker = commuters.get(one);
  if (walker) {
    if (!walker.down) {
      walker.figure.removeFromParent();
      walker.shadow.removeFromParent();
      walkers = walkers.filter((w) => w !== walker);
    }
    commuters.delete(one);
  }
  routes.delete(one);
}

/** The staff's day: the bus in the morning, work, the bus home; a skipped hour just settles it. */
function commute(dt: number): void {
  const hour = sky.hour;
  const people = civilStaff();
  // Walking: the next corner, or the end of the way.
  for (const one of people) {
    const walker = commuters.get(one);
    if (!walker) continue;
    // Knocked down on the way: off for the day.
    if (walker.down) {
      endWalk(one);
      one.state = 'away';
      continue;
    }
    if (walker.target) continue;
    const way = routes.get(one) ?? [];
    const next = way.shift();
    if (next) {
      walker.target = next;
      continue;
    }
    if (one.state === 'coming') {
      endWalk(one);
      one.state = 'in';
    } else if (one.state === 'going' && bus?.phase === 'stopped') {
      endWalk(one);
      one.state = 'away';
    }
  }
  // The timetable.
  if (!bus) {
    const late = people.filter((one) => one.state === 'away');
    const early = people.filter((one) => one.state === 'in');
    if (onTheClock(hour) && late.length) {
      if (hour < BUS_IN + 0.5 && nearPost()) sendBus('in');
      else for (const one of late) one.state = 'in';
    } else if (!onTheClock(hour) && early.length) {
      if (hour >= BUS_OUT && hour < BUS_OUT + 0.5 && nearPost()) {
        sendBus('out');
        for (const one of early) startWalk(one, false);
      } else for (const one of early) one.state = 'away';
    }
    return;
  }
  // The bus: in at the stop, waits for its people, off down the road.
  if (bus.phase === 'in') {
    bus.speed = Math.max(1.5, Math.min(20, Math.sqrt(2 * 1.6 * -bus.s)));
    bus.s = Math.min(0, bus.s + bus.speed * dt);
    if (bus.s >= 0) {
      bus.phase = 'stopped';
      bus.wait = 0;
      if (bus.run === 'in') for (const one of people) if (one.state === 'away') startWalk(one, true);
    }
  } else if (bus.phase === 'stopped') {
    bus.wait += dt;
    const boarding = people.some((one) => one.state === 'going');
    // Leaves when everyone is off (or on), or after a minute and a half whatever happens.
    if ((bus.run === 'in' ? bus.wait > 6 : !boarding && bus.wait > 3) || bus.wait > 90) {
      for (const one of people) if (one.state === 'going') (endWalk(one), (one.state = 'away'));
      bus.phase = 'out';
      bus.speed = 1;
    }
  } else {
    bus.speed = Math.min(22, bus.speed + 1.4 * dt);
    bus.s += bus.speed * dt;
    if (bus.s > BUS_REACH) {
      bus.vehicle.model.root.removeFromParent();
      bus = null;
      return;
    }
  }
  placeBus(dt);
}

// --- racha (owner, 21/12): a test from the main menu. Franco to Ribeirão Negro down the whole
// dual highway, the player in red against a rival in the same car in blue, light traffic; past
// the police post three patrols set off after them.

/** The cars one can race in, and how they go. */
interface Racer {
  id: string;
  kind: VehicleKind;
  /** The invented maker and model (docs/referencias/marcas/PROMPT-MARCAS.md). */
  maker: string;
  name: string;
  type: string;
  spec: () => VehicleSpec;
  accent?: string;
  tow?: boolean;
}
/** Every vehicle in the game (owner, 21/12), from the shortest to the longest. */
const RACERS: readonly Racer[] = [
  { id: 'moto', kind: 'moto', maker: 'Marimbondo', name: 'Marimbondo 125', type: 'moto', spec: () => rachaSpec('moto'), accent: '#f2d24a' },
  { id: 'policeMoto', kind: 'policeMoto', maker: 'Marimbondo', name: 'Marimbondo 750', type: 'moto da PRB', spec: () => POLICE_MOTO },
  { id: 'hatch', kind: 'hatch', maker: 'Tiê', name: 'Pipa', type: 'compacto', spec: () => rachaSpec('hatch') },
  { id: 'wagon', kind: 'wagon', maker: 'Tiê', name: 'Carioca', type: 'perua velha', spec: () => rachaSpec('wagon') },
  { id: 'beetle', kind: 'beetle', maker: 'Tiê', name: 'Besouro 1300', type: 'carro popular', spec: () => rachaSpec('beetle') },
  { id: 'notch', kind: 'notch', maker: 'Cordilheira', name: 'Tubarão', type: 'sedanzinho', spec: () => rachaSpec('notch') },
  { id: 'van', kind: 'van', maker: 'Tiê', name: 'Mutirão', type: 'perua', spec: () => rachaSpec('van'), accent: '#f2efe6' },
  { id: 'sedan', kind: 'sedan', maker: 'Tiê', name: 'Marquês', type: 'sedã', spec: () => rachaSpec('sedan') },
  { id: 'suv', kind: 'suv', maker: 'Cordilheira', name: 'Boiadeiro', type: 'utilitário', spec: () => rachaSpec('suv') },
  { id: 'patrol', kind: 'patrol', maker: 'Cordilheira', name: 'Chapadão', type: 'viatura', spec: () => PATROL_UTILITY },
  { id: 'dually', kind: 'dually', maker: 'JC', name: 'JC 20', type: 'caminhonete', spec: () => DUALLY },
  { id: 'guincho', kind: 'dually', maker: 'JC', name: 'JC 20 guincho', type: 'guincho', spec: () => WRECKER, tow: true },
  { id: 'truck', kind: 'truck', maker: 'Carcará', name: 'Carcará 11', type: 'caminhão', spec: () => rachaSpec('truck') },
  { id: 'bus', kind: 'bus', maker: 'Jatobá', name: 'Jatobá Estradeiro', type: 'ônibus', spec: () => rachaSpec('bus'), accent: '#f2efe6' },
];
/** The player's red and the rival's blue. */
const RACHA_RED = '#c23b2e';
const RACHA_BLUE = '#2a5aa8';
function racerModel(racer: Racer, color: string): CarModel {
  return buildCar({ kind: racer.kind, color, accent: racer.accent, tow: racer.tow });
}

interface Racha {
  car: string;
  phase: 'count' | 'race' | 'over';
  timer: number;
  rival: Driver;
  chasers: Driver[];
  /** Samples of the highway: the start and the finish line. */
  start: number;
  finish: number;
  /** The patrols have been called (the player went past the post). */
  called: boolean;
  /** The rival crashed, and the police took it (or it was too far off to matter). */
  rivalDown: boolean;
  /** The player is out of it by crashing, not by the finish or the patrols. */
  crashed: boolean;
  /** Seconds the player's crashed car has stood still with him in it. */
  still: number;
  /** Seconds a patrol has had the player boxed in, nearly stopped. */
  caught: number;
  result: string | null;
  /** How the player got off the line, and the revs the rival holds waiting for it. */
  launch: 'weak' | 'good' | 'hot' | null;
  rivalRevs: number;
}
let racha: Racha | null = null;
const rachaPanel = document.createElement('div');
rachaPanel.style.cssText =
  'position:fixed;top:22px;left:14px;font:bold 15px monospace;color:#f2efe6;background:rgba(10,12,16,0.78);padding:6px 14px;border-left:3px solid #c23b2e;border-right:3px solid #2a5aa8;display:none;z-index:6;text-align:center;white-space:pre';
document.body.appendChild(rachaPanel);

function rachaSpec(kind: VehicleKind): VehicleSpec {
  return KINDS.find((k) => k.model === kind)?.spec ?? CAR;
}

function startRacha(id: string): void {
  const chosen = RACERS.find((r) => r.id === id) ?? RACERS[1]!;
  const road = track.strands.find((strand) => strand.code === 'RE-34') ?? track.strands[0]!;
  const start = road.first + 260;
  const finish = road.last - 420;
  trafficScale = 0.3;
  // The player's car: the chosen one, in red, on the start line in the outer lane, engine running.
  if (onFoot) {
    onFoot.figure.removeFromParent();
    onFoot.shadow.removeFromParent();
    onFoot = null;
  }
  player.model.root.removeFromParent();
  player = new Vehicle(racerModel(chosen, RACHA_RED), chosen.spec());
  scene.add(player.model.root);
  headlight.position.set(0, 0.9, player.model.length / 2);
  headlight.target.position.set(0, 0, player.model.length / 2 + 14);
  player.model.chassis.add(headlight, headlight.target);
  const at = track.offset(start, layout.home(start, 1));
  player.place(at.x, at.z, track.heading(start));
  player.trackIndex = start;
  player.fuel = player.tank;
  player.ignition = true;
  player.awd = sessionStorage.getItem('tresvias.rachaAwd') !== '0';
  playerAboard = true;
  // The rival beside, in the inner lane, in blue.
  const vehicle = new Vehicle(racerModel(chosen, RACHA_BLUE), chosen.spec());
  scene.add(vehicle.model.root);
  const beside = track.offset(start, layout.home(start, 1, true));
  vehicle.place(beside.x, beside.z, track.heading(start));
  vehicle.trackIndex = start;
  const rival: Driver = { vehicle, direction: 1, cruise: 46, aboard: true, still: 0, waiting: false, call: true, racer: true, inner: true, road: road.first };
  traffic.push(rival);
  racha = { car: chosen.id, phase: 'count', timer: 0, rival, chasers: [], start, finish, called: false, rivalDown: false, crashed: false, still: 0, caught: 0, result: null, launch: null, rivalRevs: 0.48 + Math.random() * 0.14 };
  // Out of gear on the line: the throttle only revs the engine (owner, 21/12).
  player.neutral = vehicle.neutral = true;
  stream.rebuildNear(player.x, player.z, 400);
  view.settle(player.heading);
  note(`Racha: ${chosen.name}, você de vermelho, o rival de azul. De Franco a Ribeirão Negro pela duplicada.`);
}

/** Past the post, three patrols come out of its yard after the player. */
function callChasers(r: Racha): void {
  r.called = true;
  const post = policeAt(track);
  for (let n = 0; n < 3; n += 1) {
    const vehicle = new Vehicle(patrolModel(), { ...PATROL_UTILITY, torque: 345 });
    scene.add(vehicle.model.root);
    // Out of the yard one behind the other, a lane each in turn, well apart.
    const index = track.along(post, -15 - n * 30, 30);
    const at = track.offset(index, layout.home(index, 1, n % 2 === 1));
    vehicle.place(at.x, at.z, track.heading(index), 14);
    vehicle.trackIndex = index;
    vehicle.ignition = true;
    const driver: Driver = { vehicle, direction: 1, cruise: 46 + n * 2, aboard: true, still: 0, waiting: false, call: true, chase: true, road: track.strand(index).first };
    traffic.push(driver);
    r.chasers.push(driver);
  }
  note('Central: racha na RE-34, sentido Ribeirão Negro! Três viaturas em perseguição.', true);
}

/**
 * A patrol after the player: flat out down the road; close behind, out into the other lane to
 * come up alongside; once ahead, back onto the player's line and slowing, to box them in. It
 * brakes in time not to ram them from behind.
 */
function chaseDrive(driver: Driver): void {
  const v = driver.vehicle;
  const gap = driver.direction * track.between(v.trackIndex, player.trackIndex);
  const index = v.trackIndex;
  const edge = layout.edge(index, driver.direction);
  const keep = (lateral: number): number => Math.max(-edge + 1, Math.min(edge - 1, lateral));
  // The lane beside the player's, whichever side has road.
  const beside = keep(player.lateral + (Math.abs(player.lateral + 3.5) < edge - 1 ? 3.5 : -3.5));
  let lane = layout.home(index, driver.direction);
  if (gap > 0 && gap < 30) lane = beside;
  else if (gap >= 30 && gap < 120) lane = keep(player.lateral);
  else if (gap <= 0 && gap > -40) lane = gap < -8 ? keep(player.lateral) : beside;
  steerLane(driver, lane);
  const speed = v.forwardSpeed;
  let want = flatSpeed(driver, index);
  const inLine = Math.abs(v.lateral - player.lateral) < 2.4;
  // Behind on the same line: only as fast as it can still stop short of the player.
  if (gap > 0 && inLine) want = Math.min(want, player.forwardSpeed + Math.sqrt(2 * 6 * Math.max(0, gap - 8)));
  else if (gap > 0) want = Math.min(want, player.forwardSpeed + 8);
  else if (gap <= 0 && gap > -40) want = gap < -8 && inLine ? Math.max(0, player.forwardSpeed - 4) : player.forwardSpeed + 3;
  v.reversing = false;
  v.handbrake = 0;
  v.throttle = Math.max(0, Math.min(1, (want - speed) * 0.25));
  v.brake = Math.max(0, Math.min(1, (speed - want) * 0.2));
}

// --- after a crash in the racha: the police at the scene (`aftermath`, below)

let helpStuck = 0;
/** Where the player has moved the view while watching (WASD), from what the scene shows. */
const lookAround = new THREE.Vector3();

/** Past the fog, as seen from the scene of the crash. */
function outOfSight(driver: Driver): boolean {
  const at = aftermath.centre();
  return Math.hypot(driver.vehicle.x - at.x, driver.vehicle.z - at.z) > 150;
}

/** The player is out of the race and watches the police at work. */
function watching(): boolean {
  return !!racha?.crashed && aftermath.running;
}

/** Some of those thrown out at full speed do not make it. */
function crashToll(at: Vehicle): void {
  witness = 0;
  for (const victim of casualties.waiting()) {
    if (victim.state !== 'down' || !victim.serious || Math.hypot(victim.figure.position.x - at.x, victim.figure.position.z - at.z) > 120) continue;
    if (victim.timer < 70 && Math.random() < 0.55) casualties.die(victim);
  }
}

function playerCrashed(r: Racha): void {
  player.wrecked = true;
  r.crashed = true;
  lookAround.set(0, 0, 0);
  crashToll(player);
  const free = (): Driver[] => r.chasers.filter((c) => !c.scene && c.aboard && !c.vehicle.wrecked);
  if (aftermath.joins(player.x, player.z)) return aftermath.take(free());
  aftermath.clear();
  const units = free();
  aftermath.begin(player, units, Math.max(2, Math.min(3, units.length)));
}

/** The scene's own time, and the player's crashed car: it rolls to a stop and he climbs out. */
function afterCrash(r: Racha, dt: number): void {
  if (watching()) {
    player.brake = 0.35;
    r.still = player.speed < 0.6 || (player.burning && player.speed < 3) ? r.still + dt : 0;
    if (playerAboard && !player.rolledOver && r.still > (player.burning ? 0.3 : 1.2)) {
      playerAboard = false;
      const door = doorOf(player);
      const walker = new Walker(door.x, door.z, player.heading + Math.PI / 2, RACHA_RED);
      const at = track.locate(door.x, door.z, player.trackIndex);
      const side = at.lateral >= 0 ? 1 : -1;
      walker.target = track.offset(at.index + 3, side * (layout.edge(at.index, side) + 4.5));
      walkers.push(walker);
      scene.add(walker.figure, walker.shadow);
      aftermath.suspect(walker);
    }
    const ahead = (down('KeyW') ? 1 : 0) - (down('KeyS') ? 1 : 0);
    const aside = (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0);
    const [sin, cos] = [Math.sin(view.heading), Math.cos(view.heading)];
    lookAround.x += (ahead * sin - aside * cos) * 22 * dt;
    lookAround.z += (ahead * cos + aside * sin) * 22 * dt;
    lookAround.clampLength(0, 60);
    rachaPanel.textContent = `${r.result}\n${aftermath.status}\nEnter corre de novo · WASD olha em volta · Esc menu`;
  } else if (aftermath.running) {
    // The rival's crash, with the player still racing: left far behind, it is over.
    const at = aftermath.centre();
    if (Math.hypot(at.x - player.x, at.z - player.z) > 320) aftermath.clear();
  }
  aftermath.update(dt);
  // Help that is done but cannot get out of there is taken off after a while.
  helpStuck = aftermath.running && [ambulance, towTruck].some((one) => (one?.rescue ?? one?.tow)?.phase === 'leaving' && one!.vehicle.speed < 0.3) ? helpStuck + dt : 0;
  if (helpStuck > 10) {
    if (ambulance?.rescue?.phase === 'leaving') removeAmbulance();
    if (towTruck?.tow?.phase === 'leaving') removeTow();
    helpStuck = 0;
  }
}

/** The revs that get a vehicle off the line well, as its dial shows them: "3 e 4" (x1000). */
function goodRevs(v: Vehicle): string {
  const { redline } = v.spec;
  const step = redline < 4000 ? 10 : 2;
  const low = Math.ceil((LAUNCH.weak * redline * step) / 1000) / step;
  const high = Math.floor((LAUNCH.hot * redline * step) / 1000) / step;
  return `${low} e ${high}`.replaceAll('.', ',');
}

function rachaTick(dt: number): void {
  const r = racha;
  if (!r) return;
  r.timer += dt;
  const flash = Math.floor(clockTime * 5) % 2;
  afterCrash(r, dt);
  for (const chaser of r.chasers) {
    const [red, blue] = chaser.vehicle.model.beacons;
    if (red) (red.material as THREE.MeshLambertMaterial).color.set(flash ? '#ff2020' : '#4a0808');
    if (blue) (blue.material as THREE.MeshLambertMaterial).color.set(flash ? '#0a1a4a' : '#2060ff');
  }
  const left = (v: Vehicle): number => Math.max(0, track.between(v.trackIndex, r.finish));
  if (r.phase === 'count') {
    // In neutral, held on the brake: W only revs. At the green it drops into first with the
    // revs it has, and too many of them spin the tyres (Vehicle.engage).
    player.throttle = down('KeyW') ? 1 : 0;
    player.brake = 1;
    player.reversing = false;
    const count = 3 - Math.floor(r.timer);
    rachaPanel.textContent = count > 0 ? `RACHA\n${count}\nW sobe o giro: segure entre ${goodRevs(player)}${player.ride ? '\n↑ deita e corre mais · ↓ empina, ou ajuda a frear' : ''}` : 'VAI!';
    rachaPanel.style.display = 'block';
    if (r.timer >= 3) {
      r.launch = player.engage();
      r.rival.vehicle.engage();
      player.brake = 0;
      r.phase = 'race';
      r.timer = 0;
    }
    return;
  }
  if (r.phase === 'over') return;
  if (!r.called && track.between(policeAt(track), player.trackIndex) > 0) callChasers(r);
  const mine = left(player);
  const theirs = r.rival.aboard && !r.rival.vehicle.wrecked ? left(r.rival.vehicle) : Infinity;
  // The rival crashed: one patrol stays with him, the others go on after the player.
  if (!r.rivalDown && theirs === Infinity) {
    r.rivalDown = true;
    const { vehicle } = r.rival;
    if (Math.hypot(vehicle.x - player.x, vehicle.z - player.z) < 320) {
      crashToll(vehicle);
      const last = r.chasers.filter((c) => c.aboard && !c.vehicle.wrecked && track.between(c.vehicle.trackIndex, vehicle.trackIndex) > 0).pop();
      aftermath.begin(vehicle, last ? [last] : [], last ? 1 : 2);
    }
  }
  const end = (text: string): void => {
    r.phase = 'over';
    r.result = text;
    rachaPanel.textContent = `${text}\nEnter corre de novo · Esc menu`;
  };
  // Boxed in by a patrol, nearly stopped, for a couple of seconds: caught.
  const boxed = r.chasers.some((c) => !c.scene && !c.vehicle.wrecked && Math.hypot(c.vehicle.x - player.x, c.vehicle.z - player.z) < 9);
  r.caught = boxed && player.speed < 2.5 ? r.caught + dt : 0;
  if (r.caught > 2.5) return end('PRESO! A PRB pegou você.');
  if (player.wrecked || player.burning || !playerAboard) {
    end('BATEU. Fim do racha.');
    return playerCrashed(r);
  }
  if (mine <= 0) return end(theirs <= 0 ? 'CHEGOU EM 2º. O azul ganhou.' : 'VOCÊ GANHOU! Chegou em 1º em Ribeirão Negro.');
  if (theirs <= 0) {
    r.rival.racer = false;
    r.rival.cruise = 20;
  }
  const place = mine <= theirs ? '1º' : '2º';
  const chasing = r.chasers.filter((c) => !c.scene && !c.vehicle.wrecked && c.aboard).length;
  const launched =
    player.wheelspin > 0.5 ? '\nPNEU CANTANDO: alivie o W' : r.timer > 2.5 ? '' : r.launch === 'good' ? '\nboa largada!' : r.launch === 'weak' ? '\nlargada fraca: faltou giro' : '';
  rachaPanel.textContent = `RACHA  ${place}  faltam ${(mine / 1000).toFixed(1)} km${r.called ? `  ·  viaturas atrás: ${chasing}` : ''}${theirs <= 0 ? '\no azul já chegou' : ''}${launched}`;
}

window.addEventListener('keydown', (event) => {
  if (!racha || racha.phase !== 'over' || event.code !== 'Enter' || menu.open) return;
  sessionStorage.setItem('tresvias.newMode', 'racha');
  sessionStorage.setItem('tresvias.rachaCar', racha.car);
  sessionStorage.setItem('tresvias.skipTitle', '1');
  location.reload();
});

// --- the officers' own cars (owner, 21/12): each comes on shift in his old car and parks in the
// staff lot by the yard; at the change the going crew drives off and the coming one pulls in.

/** The lot's spaces, in the post's frame (along the front, out from the road): nose to the building. */
const LOT = [16, 19, 22] as const;
const LOT_OUT = 14;
/** Where the lot's cars cross onto the road, along the front. */
const LOT_GATE = 14;

interface LotCar {
  vehicle: Vehicle;
  space: number;
  /** Parked; leaving through the yard, then down the road; or coming up the road, then in. */
  phase: 'parked' | 'yard-out' | 'road-out' | 'road-in' | 'yard-in';
  /** The yard's way, in the post's frame: each point, and whether it backs to it. */
  way: { along: number; out: number; back?: boolean }[];
  /** Metres along the road from the gate: negative coming, positive going. */
  s: number;
  speed: number;
  /** Seconds before it sets off. */
  wait: number;
  /** Where the script has it in the yard (the physics would carry it a step further each frame). */
  at?: { x: number; z: number; heading: number };
}
let lotCars: LotCar[] = [];

/** A cheap repeatable roll for a crew's cars. */
function rolled(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h >>> 0) % 10000) / 10000;
  };
}

/** The crew's three cars, the same each time that crew is on: model, faded paint, a panel off. */
function crewCar(night: boolean, space: number): Vehicle {
  const roll = rolled(`${night ? 'noite' : 'dia'} ${campaignOf()} ${space}`);
  const olds = KINDS.filter((kind) => kind.old);
  const kind = olds[Math.floor(roll() * olds.length)] ?? olds[0]!;
  const color = kind.colors[Math.floor(roll() * kind.colors.length)] ?? '#8c8a80';
  const wear = 0.55 + roll() * 0.4;
  const vehicle = new Vehicle(buildCar({ kind: kind.model, color: new THREE.Color(color).lerp(new THREE.Color('#9a968a'), wear * 0.35) }), kind.spec);
  if (wear > 0.7) {
    const panel = vehicle.model.parts.find((part) => part.kind === 'door');
    if (panel) (panel.mesh.material as THREE.MeshLambertMaterial).color.set(roll() < 0.5 ? '#8c8a80' : (kind.colors[(Math.floor(roll() * 9) + 1) % kind.colors.length] ?? '#8c8a80'));
  }
  scene.add(vehicle.model.root);
  return vehicle;
}
/** (The free game keeps one crew per half of the day; the seed just names the post.) */
function campaignOf(): string {
  return gameMode;
}

function lotHeading(fromAlong: number, fromOut: number, toAlong: number, toOut: number): number {
  const a = sedeAt(fromAlong, fromOut);
  const b = sedeAt(toAlong, toOut);
  return Math.atan2(b.x - a.x, b.z - a.z);
}

function parkLotCar(car: LotCar): void {
  const at = sedeAt(LOT[car.space]!, LOT_OUT);
  car.vehicle.place(at.x, at.z, lotHeading(0, 0, 0, 1), 0);
  car.vehicle.trackIndex = policeAt(track);
  car.vehicle.brake = 1;
  car.vehicle.handbrake = 1;
  car.vehicle.ignition = false;
}

function dropLotCar(car: LotCar): void {
  car.vehicle.model.root.removeFromParent();
  lotCars = lotCars.filter((other) => other !== car);
}

/** The lot as it stands for the crew on now (a new game, a load, a shift changed far away). */
function lotReset(): void {
  for (const car of [...lotCars]) dropLotCar(car);
  if (!fullPost()) return;
  const night = sky.hour >= 18 || sky.hour < 6;
  for (let space = 0; space < LOT.length; space += 1) {
    const car: LotCar = { vehicle: crewCar(night, space), space, phase: 'parked', way: [], s: 0, speed: 0, wait: 0 };
    lotCars.push(car);
    parkLotCar(car);
  }
}

/** The change of shift in the lot: the going crew backs out and drives off, the coming one arrives. */
function lotChange(night: boolean): void {
  if (!fullPost()) return;
  if (!nearPost()) {
    for (const car of [...lotCars]) dropLotCar(car);
    for (let space = 0; space < LOT.length; space += 1) {
      const car: LotCar = { vehicle: crewCar(night, space), space, phase: 'parked', way: [], s: 0, speed: 0, wait: 0 };
      lotCars.push(car);
      parkLotCar(car);
    }
    return;
  }
  lotCars.forEach((car, n) => {
    if (car.phase !== 'parked') return;
    const along = LOT[car.space]!;
    car.phase = 'yard-out';
    car.wait = 4 + n * 10;
    car.way = [{ along, out: LOT_OUT - 4.5, back: true }, { along: LOT_GATE, out: 4 }, { along: LOT_GATE, out: 0.5 }];
  });
  for (let space = 0; space < LOT.length; space += 1) {
    const vehicle = crewCar(night, space);
    const along = LOT[space]!;
    const car: LotCar = { vehicle, space, phase: 'road-in', way: [{ along: LOT_GATE, out: 4 }, { along, out: LOT_OUT - 5 }, { along, out: LOT_OUT }], s: -320, speed: 18, wait: 40 + space * 14 };
    vehicle.model.root.visible = false;
    vehicle.place(-5000, -5000, 0, 0);
    lotCars.push(car);
  }
}

/** On the road by the gate: like the bus, from the lane at a distance onto the shoulder at it. */
function lotRoadPose(s: number): { x: number; z: number; heading: number } {
  const gate = sedeAt(LOT_GATE, -0.8);
  const at = track.locate(gate.x, gate.z);
  const side = at.lateral >= 0 ? 1 : -1;
  const index = track.along(at.index, side * s, 30);
  const blend = Math.min(1, Math.abs(s) / 40);
  const lateral = at.lateral * (1 - blend) + side * 1.75 * blend;
  const point = track.offset(index, lateral);
  return { ...point, heading: track.heading(index) + (side > 0 ? 0 : Math.PI) };
}

function lotTraffic(dt: number): void {
  for (const car of [...lotCars]) {
    const v = car.vehicle;
    if (car.phase === 'parked') continue;
    if (car.wait > 0) {
      car.wait -= dt;
      continue;
    }
    if (car.phase === 'road-in' || car.phase === 'road-out') {
      v.model.root.visible = true;
      if (car.phase === 'road-in') {
        car.speed = Math.max(2.5, Math.min(18, Math.sqrt(2 * 1.8 * -car.s)));
        car.s = Math.min(0, car.s + car.speed * dt);
      } else {
        car.speed = Math.min(20, car.speed + 1.6 * dt);
        car.s += car.speed * dt;
      }
      const pose = lotRoadPose(car.s);
      v.place(pose.x, pose.z, pose.heading, car.speed);
      v.ignition = true;
      v.sync(dt);
      if (car.phase === 'road-out' && car.s > 320) dropLotCar(car);
      else if (car.phase === 'road-in' && car.s >= 0) {
        car.phase = 'yard-in';
        car.at = { x: pose.x, z: pose.z, heading: pose.heading };
      }
      continue;
    }
    // Through the yard, point by point: slow, backing out of the space first when leaving.
    const next = car.way[0];
    if (!next) {
      if (car.phase === 'yard-out') {
        car.phase = 'road-out';
        car.s = 0;
        car.speed = 2;
        car.at = undefined;
      } else {
        car.phase = 'parked';
        car.at = undefined;
        parkLotCar(car);
      }
      continue;
    }
    const at = (car.at ??= { x: v.x, z: v.z, heading: v.heading });
    const goal = sedeAt(next.along, next.out);
    const dx = goal.x - at.x;
    const dz = goal.z - at.z;
    const gap = Math.hypot(dx, dz);
    const speed = next.back ? 1.4 : 3.2;
    if (gap < 0.3) {
      car.way.shift();
      continue;
    }
    const step = Math.min(gap, speed * dt);
    const moving = Math.atan2(dx, dz);
    const want = next.back ? moving + Math.PI : moving;
    const turn = Math.atan2(Math.sin(want - at.heading), Math.cos(want - at.heading));
    at.heading += Math.sign(turn) * Math.min(Math.abs(turn), 1.4 * dt);
    at.x += (dx / gap) * step;
    at.z += (dz / gap) * step;
    v.place(at.x, at.z, at.heading, next.back ? -speed : speed);
    v.brake = 0;
    v.handbrake = 0;
    v.ignition = true;
    v.sync(dt);
  }
}

function tendStaff(): void {
  placeStaff();
  placePc();
  if (onFoot) {
    const one = staffNear(onFoot.x, onFoot.z, 6);
    if (one?.figure && !one.prop) one.figure.rotation.y = Math.atan2(onFoot.x - one.figure.position.x, onFoot.z - one.figure.position.z);
  }
  if (staffOpen && (!onFoot || !staffOpen.figure || Math.hypot(onFoot.x - staffOpen.figure.position.x, onFoot.z - staffOpen.figure.position.z) > 2.8)) {
    staffOpen = null;
    renderStaffMenu();
  }
}

window.addEventListener(
  'keydown',
  (event) => {
    if (!staffOpen) return;
    const options = staffOptions(staffOpen);
    const digit = /^Digit([1-9])$/.exec(event.code);
    if (digit) chooseStaff(Number(digit[1]) - 1);
    else if (event.code === 'ArrowUp' || event.code === 'KeyW') staffPick = (staffPick + options.length - 1) % options.length;
    else if (event.code === 'ArrowDown' || event.code === 'KeyS') staffPick = (staffPick + 1) % options.length;
    else if (event.code === 'Enter' || event.code === 'Space' || event.code === 'KeyE') chooseStaff(staffPick);
    else if (event.code === 'Escape') {
      staffOpen = null;
    } else return;
    event.preventDefault();
    event.stopImmediatePropagation();
    renderStaffMenu();
  },
  true,
);

function bar(value: number): string {
  const full = Math.round(Math.max(0, Math.min(1, value)) * 10);
  return '█'.repeat(full) + '·'.repeat(10 - full);
}

/** P: the post at a glance. */
function showPost(): void {
  buildPanel.style.display = postOpen ? 'block' : 'none';
  if (!postOpen) return;
  const where = (patrol: Patrol | null): string => (!patrol ? 'com você' : offDuty(patrol) && !patrol.job ? 'de folga' : patrol.out ? (base.spares ? 'esperando a reserva' : 'sem viatura') : patrol.job ? 'em ocorrência' : 'patrulhando');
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
    `Obras: ${works.summary}`,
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

// --- after a crash in the racha (owner, 21/12): the police see to all of it (game/aftermath.ts)

const PATROL_DARK = ['#4a0808', '#0a1a4a'] as const;
const aftermath: Aftermath = new Aftermath({
  scene,
  track,
  layout,
  casualties,
  debris,
  effects,
  wrecks: () => {
    const all = traffic
      .filter((driver) => !driver.waiting && !helping(driver) && (driver.vehicle.wrecked || !driver.aboard))
      .map((driver) => ({ vehicle: driver.vehicle, trapped: driver.aboard && driver.vehicle.rolledOver }));
    if (racha?.crashed && !carGone && (player.wrecked || !playerAboard)) all.push({ vehicle: player, trapped: playerAboard && player.rolledOver });
    return all;
  },
  extract: (v) => {
    const driver = driverOf(v);
    if (v === player) playerAboard = false;
    else if (driver) driver.aboard = false;
    const shirt = driver?.scene ? UNIFORM : SHIRTS[victims % SHIRTS.length]!;
    const figure = buildFigure(shirt);
    const door = doorOf(v);
    figure.position.set(door.x, 0.6, door.z);
    victims += 1;
    const victim = casualties.add(debris.launch(figure, new THREE.Vector3(), 0.32, 70, true), 5 + Math.random() * 8, shirt);
    // Too long in the fire.
    if (v.burnTime > 25) casualties.die(victim);
    return victim;
  },
  addWalker: (walker) => {
    walkers.push(walker);
    scene.add(walker.figure, walker.shadow);
  },
  dropWalker: dropMedic,
  enlist: (unit) => {
    (unit as Driver).scene = true;
  },
  reinforce: (site, count) => {
    const units: Driver[] = [];
    for (let n = 0; n < count; n += 1) {
      const index = Math.round(track.along(site.index, -site.direction * (280 + n * 28), 40));
      const vehicle = new Vehicle(patrolModel(), PATROL_UTILITY);
      scene.add(vehicle.model.root);
      const at = track.offset(index, layout.home(index, site.direction));
      vehicle.place(at.x, at.z, track.heading(index) + (site.direction < 0 ? Math.PI : 0), 22);
      vehicle.trackIndex = index;
      vehicle.ignition = true;
      units.push({ vehicle, direction: site.direction, cruise: 30, aboard: true, still: 0, waiting: false, call: true, chase: true, road: track.strand(index).first });
    }
    traffic.push(...units);
    racha?.chasers.push(...units);
    return units;
  },
  release: (unit) => {
    const driver = unit as Driver;
    driver.scene = false;
    driver.chase = false;
    driver.call = false;
    driver.cruise = 23;
    driver.aim = undefined;
    driver.vehicle.reversing = false;
    driver.vehicle.model.beacons.forEach((lamp, n) => (lamp.material as THREE.MeshLambertMaterial).color.set(PATROL_DARK[n % 2]!));
    if (racha) racha.chasers = racha.chasers.filter((chaser) => chaser !== driver);
  },
  steer: (unit, lane) => steerLane(unit as Driver, lane),
  way: (unit, lane, reach) => {
    const v = unit.vehicle;
    const index = v.trackIndex;
    const near = Math.min(reach, 15 + v.speed * 3);
    const ahead = level(v)
      .filter((other) => other !== v)
      .map((other) => ({ other, gap: unit.direction * track.between(index, other.trackIndex) - v.halfLength - other.halfLength }))
      .filter(({ other, gap }) => gap > -v.halfLength && gap < near + 6 && other.speed < v.speed + 1);
    const blocks = (other: Vehicle, at: number, room: number): boolean => Math.abs(other.lateral - at) < halfSpan(other) + v.halfWidth + room;
    const edge = unit.direction * (layout.edge(index, unit.direction) + 0.6);
    const lanes = [lane, layout.home(index, unit.direction), layout.home(index, unit.direction, true)];
    if (v.speed < 10) lanes.push(edge);
    // Only what stands well short of the spot is worth going round; the wreck itself is not.
    // Nor into anyone beside it, or coming up behind in that lane.
    const taken = (one: number): boolean =>
      Math.abs(one - v.lateral) > 1.2 &&
      level(v).some((other) => {
        const gap = unit.direction * track.between(index, other.trackIndex);
        const both = v.halfLength + other.halfLength;
        return other !== v && blocks(other, one, 0.2) && gap < both + 1 && gap > -(both + 3 + Math.max(0, other.speed - v.speed) * 2);
      });
    const open = lanes.find((one) => !taken(one) && !ahead.some(({ other, gap }) => gap < reach - 6 && blocks(other, one, 0.3))) ?? (taken(lane) ? v.lateral : lane);
    let limit = Infinity;
    for (const { other, gap } of ahead) {
      if (!blocks(other, v.lateral, 0.2) && !blocks(other, open, 0.1)) continue;
      const theirs = Math.max(0, other.speed * Math.cos(other.heading - v.heading));
      limit = Math.min(limit, Math.sqrt(theirs * theirs + 2 * 6 * Math.max(0, gap - 2.5)));
    }
    return { lane: open, limit };
  },
  cruise: (unit) => flatSpeed(unit as Driver, unit.vehicle.trackIndex),
  clearBehind: (v, room) =>
    !level(v).some((other) => {
      if (other === v) return false;
      const dx = other.x - v.x;
      const dz = other.z - v.z;
      const along = dx * Math.sin(v.heading) + dz * Math.cos(v.heading);
      const across = Math.abs(dx * Math.cos(v.heading) - dz * Math.sin(v.heading));
      return along < 0 && along > -(v.halfLength + other.halfLength + room) && across < v.halfWidth + other.halfWidth + 0.2;
    }),
  closeLane: (site: Site) => {
    const plan = planClosure(site.index, site.lateral, site.direction, { taper: 62, queue: 72, clear: 40 });
    closure = plan.closure;
    return plan.spots;
  },
  openLane: () => {
    for (const driver of traffic) driver.detour = undefined;
    closure = null;
  },
  placeCone,
  removeCone: (cone) => {
    debris.remove(cone);
    coneSet.delete(cone);
  },
  callAmbulance: (who) => {
    const uncalled = casualties.waiting().filter((victim) => !victim.called && (victim.state === 'dead') === (who === 'dead'));
    if (!uncalled.length) return;
    if (ambulance?.rescue?.phase === 'leaving' && outOfSight(ambulance)) removeAmbulance();
    const job = ambulance?.rescue;
    if (!job) return callAmbulance(who);
    // One is on its way already: it takes these too.
    if (who === 'living' && !job.hearse && job.phase !== 'leaving') for (const victim of uncalled) victim.called = true;
  },
  ambulanceBusy: () => {
    // Hit on the way: a wreck like any other, and another one can be called.
    if (ambulance && (ambulance.vehicle.wrecked || !ambulance.aboard)) {
      ambulance.rescue?.stretcher?.removeFromParent();
      for (const medic of ambulance.rescue?.medics ?? []) dropMedic(medic);
      ambulance.rescue = undefined;
      ambulance = null;
      for (const victim of casualties.waiting()) victim.called = false;
    }
    return ambulance !== null && !(ambulance.rescue?.phase === 'leaving' && outOfSight(ambulance));
  },
  loading: (victim) => ambulance?.rescue?.target === victim && ambulance.rescue.phase === 'stopped' && ambulance.rescue.step !== 'to',
  callTow: () => {
    if (towTruck?.tow?.phase === 'leaving' && outOfSight(towTruck)) removeTow();
    callTow();
  },
  towBusy: () => towTruck !== null && !towTruck.vehicle.wrecked && towTruck.aboard && !(towTruck.tow?.phase === 'leaving' && outOfSight(towTruck)),
  laneBusy: (): boolean => [towTruck, ambulance].some((one) => one !== null && !one.vehicle.wrecked && Math.hypot(one.vehicle.x - aftermath.centre().x, one.vehicle.z - aftermath.centre().z) < 55),
  scrap: (v) => {
    if (v === player) {
      carGone = true;
      ownTow = null;
      v.model.root.removeFromParent();
      return;
    }
    const driver = driverOf(v);
    if (driver) haulAway(driver).removeFromParent();
  },
  note: (text) => note(text, true),
});

// A door or a hood sliding fast on the asphalt throws sparks.
/**
 * What a crop does to what drives through it (owner, 21/12: "todos vão estragando o carro?"), worse
 * the faster it goes. Grass, nothing. Cane wears the front down over a long run. Coffee is wood: it
 * dents the front and may take a lamp. Either throws a motorcyclist, coffee at almost any speed.
 * Wear alone never kills the engine; the trees hit as they always did.
 */
let lastSnap = 0;
stream.crops.onHit = (runner, crop, x, z, speed) => {
  if (crop === 'pasture') return;
  const v = runner as Vehicle;
  const coffee = crop === 'coffee';
  const nx = Math.sin(v.heading);
  const nz = Math.cos(v.heading);
  if (v.model.rider && speed > (coffee ? 5 : 12)) {
    damage({ vehicle: v, other: null, x, z, nx, nz, deltaV: 4 });
    return;
  }
  const force = Math.min(1.6, (speed / 16) ** 2);
  const tough = v.spec.tough ?? 1;
  const floor = coffee ? 0.35 : 0.6;
  if (v.health > floor) v.health = Math.max(floor, v.health - ((coffee ? 0.008 : 0.0004) * force) / tough);
  if (!coffee || speed < 1) return;
  if (clockTime - lastSnap > 0.12) {
    lastSnap = clockTime;
    audio?.crash(heard(), x, z, Math.min(3.5, 0.8 + speed * 0.1));
  }
  // Only what the front meets: the wheels behind go over what already fell.
  if ((x - v.x) * nx + (z - v.z) * nz < v.halfLength * 0.5 || Math.random() > (0.2 * force) / tough) return;
  dent(v.model, point.set(x, 0.8, z), 0.05 + 0.05 * force);
  v.dents.front += force;
  if (v === player) view.shake(0.25 * force);
  tearParts(v, { vehicle: v, other: null, x, z, nx, nz, deltaV: 2 + force }, 1);
};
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
  /** One of the old cars (the officers' own models, owner 21/12): always well worn. */
  old?: boolean;
}

const KINDS: readonly Kind[] = [
  { name: 'compacto', model: 'hatch', spec: CAR, colors: ['#a8442f', '#c9a33c', '#d0cfc4', '#2f5d8a', '#3d6b4a'], cruise: 24 },
  { name: 'sedã', model: 'sedan', spec: SEDAN, colors: ['#3d3d3d', '#7a4a6a', '#5a6a7a', '#8a6a3f'], cruise: 27 },
  {
    name: 'perua',
    model: 'van',
    spec: VAN,
    colors: ['#6a8ab0', '#c94a3a', '#5a7a4a'],
    accents: ['#f2efe6'],
    cruise: 21,
  },
  { name: 'caminhão', model: 'truck', spec: TRUCK, colors: ['#c23b2e', '#2f5d8a', '#d8b23a', '#e9e4d4'], cruise: 17 },
  { name: 'ônibus', model: 'bus', spec: BUS, colors: ['#e9e4d4', '#d8b23a'], accents: ['#2a5aa8', '#c23b2e'], cruise: 22 },
  { name: 'moto', model: 'moto', spec: MOTO, colors: ['#c23b2e', '#2a2a2a', '#2a5aa8'], accents: ['#f2d24a', '#e9e4d4', '#e85a3a'], cruise: 21 },
  // The officers' old cars run in the traffic too, faded and tired (owner, 21/12).
  { name: 'besouro', model: 'beetle', spec: BEETLE, colors: ['#d8c9a0', '#6a8ab0', '#e9e4d4', '#8a3a2a', '#3d6b4a'], cruise: 21, old: true },
  { name: 'perua velha', model: 'wagon', spec: WAGON, colors: ['#7a8a5a', '#d8c9a0', '#a8442f', '#c9a33c'], cruise: 22, old: true },
  { name: 'sedanzinho', model: 'notch', spec: NOTCH, colors: ['#6a2a2a', '#e9e4d4', '#2f5d8a', '#8a6a3f'], cruise: 23, old: true },
  { name: 'utilitário', model: 'suv', spec: SUV, colors: ['#e9e4d4', '#7a2a24', '#3a4a3a', '#2f3f5a'], cruise: 23 },
];

/** The mix on the road, by slot: mostly cars, some trucks, a bus, motorcycles, large utilities. */
const MIX = [0, 1, 3, 0, 5, 7, 2, 1, 3, 6, 8, 4, 1, 5, 0, 9, 3, 2, 6, 7] as const;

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
  /**
   * How worn the vehicle is, 0 new to 1 falling apart (owner, 21/12: cars have a state of
   * repair now, and old ones tend to break down on the road).
   */
  wear?: number;
  /** Something just went in the engine: hazards on, off to the shoulder to stop. */
  failing?: boolean;
  /** Broken down by itself (not a call): seconds until the driver has it going again. */
  fixIn?: number;
  /** The rival in a racha: flat out, gives way to nobody. */
  racer?: boolean;
  /** What its driver carries, when that is settled beforehand (the box truck of the second act). */
  papers?: Papers;
  /** In an illegal race on the highway (streetRace): what became of it, once settled. */
  street?: 'racing' | 'caught' | 'crashed' | 'escaped' | 'released';
  /** A patrol chasing the player in a racha. */
  chase?: boolean;
  /** That patrol working at a crash (game/aftermath.ts drives it). */
  scene?: boolean;
  /** The patrol car that backs up the motorcycle: what it came to do. */
  backup?: Backup;
  /** Another of the post's patrols, driven by its officer. */
  patrol?: Patrol;
  /** Seconds stood behind something that will not move (a patrol car, a wreck) in its lane. */
  stuckFor?: number;
  /** Going round it: signalling, waiting for a gap, then by it slowly in the other lane. */
  goingRound?: Vehicle;
  /** Seconds pressed against what it goes round: then it backs off a little. */
  backFor?: number;
}

/** What a motorcycle has no room for (owner, 21/12): a patrol car comes for it. */
type BackupJob = 'blitz' | 'closure' | 'prisoner';
interface Backup {
  phase: 'coming' | 'stopped' | 'leaving';
  /** Where it was called to. */
  x: number;
  z: number;
  jobs: Set<BackupJob>;
  timer: number;
}

/** The ambulance, the tow truck and the motorcycle's backup: they go straight to their errand. */
function helping(driver: Driver): boolean {
  return !!(driver.rescue || driver.tow || driver.backup);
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
  /** Seconds walking there, or back, with the stretcher. */
  walk?: number;
  /** The morgue's van, come for the dead. */
  hearse?: boolean;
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
/** The siren selector on the dash: 0 silent (lights only), 1 the wail, 2 the yelp (sirenFast). */
let sirenTone: 0 | 1 | 2 = 1;

/** The ignition key on the column (owner, 21/12): I or a click on it, aboard. */
function turnKey(): void {
  if (onFoot || !playerAboard) return;
  player.ignition = !player.ignition;
  if (player.ignition && !player.running) note(player.fuel <= 0 ? 'O motor gira e não pega: tanque vazio.' : 'O motor não pega.');
  else note(player.ignition ? 'Motor ligado.' : 'Motor desligado.');
}

let keyHinted = false;
/** Pressing on with the engine off: a reminder of the key, once per stop. */
function hintKey(): void {
  if (player.ignition || onFoot || !playerAboard) return void (keyHinted = false);
  if (!keyHinted && (down('KeyW') || down('ArrowUp'))) {
    keyHinted = true;
    note('Motor desligado: vire a chave (I, ou clique na chave ao lado do volante).');
  }
}

/** The GIRO switch: the lights (and the siren, as its selector says) on or off. */
function toggleGiro(): void {
  if (!player.model.beacons.length) return void note('A JC 20 é carro civil: não tem giroflex.');
  siren = !siren;
  sirenFast = siren && sirenTone === 2;
}

/** The SIRENE selector: silent, wail, yelp, round again. */
function cycleTone(): void {
  sirenTone = ((sirenTone + 1) % 3) as 0 | 1 | 2;
  sirenFast = siren && sirenTone === 2;
}

function cycleSiren(): void {
  if (!player.model.beacons.length) {
    note('A JC 20 é carro civil: não tem giroflex.');
    return;
  }
  if (!siren) {
    siren = true;
    sirenFast = false;
    sirenTone = 1;
  } else if (!sirenFast) {
    sirenFast = true;
    sirenTone = 2;
  } else {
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

/** The post's civilian pickup, the JC 20: beige, after the owner's photo. */
function duallyModel(): CarModel {
  return buildCar({ kind: 'dually', color: '#e3d6b4' });
}
/** The JC 20 as the post's wrecker (owner, 21/12): PRB colours, a boom and an underlift. */
function wreckerModel(): CarModel {
  return buildCar({ kind: 'dually', color: '#22305a', tow: true });
}
/** The PRB's motorcycle (owner, 21/12): it stands at the post and does by radio nearly all the patrol does. */
function policeMotoModel(): CarModel {
  return buildCar({ kind: 'policeMoto', color: '#22305a' });
}
function isWrecker(v: Vehicle | null | undefined): boolean {
  return !!v?.model.root.userData.lift;
}
/** What the officer calls it. */
function carName(v: Vehicle): string {
  return isWrecker(v) ? 'JC 20 guincho' : v.model.kind === 'dually' ? 'JC 20' : v.model.kind === 'policeMoto' ? 'moto da PRB' : 'viatura';
}
/** A new vehicle like this one (the workshop's repair): the same kind and spec. */
function rebuilt(v: Vehicle): Vehicle {
  if (isWrecker(v)) return new Vehicle(wreckerModel(), WRECKER);
  if (v.model.kind === 'policeMoto') return new Vehicle(policeMotoModel(), POLICE_MOTO);
  return v.model.kind === 'dually' ? new Vehicle(duallyModel(), DUALLY) : new Vehicle(patrolModel(), PATROL_UTILITY);
}

/**
 * Free play or the campaign (owner, 21/12): free play opens with the post fully built, the
 * JC 20 and the JC 20 guincho in the yard; the campaign with neither, and the wrecker is bought
 * (at the garage, E).
 */
type GameMode = 'campanha' | 'livre';
let gameMode: GameMode = 'campanha';
/** The post was finished before the player came: free play, and the campaign's first act (owner, 21/12). */
function givenPost(): boolean {
  return gameMode === 'livre' || !!act;
}
/** The headquarters stand: given, or raised by the masons in the second act. */
function fullPost(): boolean {
  return givenPost() || !!act2?.sede;
}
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

/** The garage's bays, by the square their middle is on: the patrol, the pickup, the wrecker. */
const GARAGE_BAYS = [1, 3, 5];
/** The motorcycle's place, past the garage's corner: clear of the first bay's way out. */
const MOTO_SPOT = { i: -1.5, j: 1, turn: -Math.PI / 2 };

/** A free game at the post starts in the garage (owner, 21/12): the cars in their bays, the officer on foot. */
function inGarage(): boolean {
  // ?debug keeps the old start, aboard with the engine running, for the test runs (tools/playtest).
  return fullPost() && START === policeAt(track) && base.count('garagem') > 0 && !switches.has('debug');
}

/** Into a garage bay, nose to the drive. */
function parkInBay(car: Vehicle, bay: number): void {
  const at = base.spot(GARAGE_BAYS[bay]!, 4.6);
  car.place(at.x, at.z, base.facingRoad, 0);
  car.trackIndex = policeAt(track);
}

/** The PRB's motorcycle is at the post: from the start at a given one, with the garage in the second act. */
let motoHere = false;

function spawnParked(): void {
  for (const car of parked) car.model.root.removeFromParent();
  parked = [];
  lotReset();
  const inYard = [player, ...parked];
  if (gameMode === 'livre' && !inYard.some((v) => v.model.kind === 'dually' && !isWrecker(v))) parkAt(new Vehicle(duallyModel(), DUALLY), 14);
  if ((givenPost() || wreckerOwned) && !isWrecker(player)) parkAt(new Vehicle(wreckerModel(), WRECKER), 30);
  motoHere = givenPost() || (fullPost() && base.count('garagem') > 0);
  const moto = motoHere ? new Vehicle(policeMotoModel(), POLICE_MOTO) : null;
  if (moto) parkAt(moto, 22);
  if (!inGarage()) return;
  // In the garage instead: the patrol in the first bay, the pickup and the wrecker beside it,
  // and the officer on foot on the drive in front of them.
  parkInBay(player, 0);
  parked.filter((car) => car !== moto).forEach((car, n) => parkInBay(car, n + 1));
  // (A post of the player's own plan keeps it in the front yard.)
  if (moto && givenPost()) {
    const at = base.spot(MOTO_SPOT.i, MOTO_SPOT.j);
    moto.place(at.x, at.z, base.facingRoad + MOTO_SPOT.turn, 0);
    moto.trackIndex = policeAt(track);
  }
  // Parked in the garage the engines are off: the key on the column starts them (I or a click).
  for (const car of [player, ...parked]) car.ignition = false;
  view.settle(player.heading);
}

/** The officer on foot on the drive, in front of the garage (see spawnParked). */
function startOnFoot(): void {
  if (!inGarage() || onFoot) return;
  const at = base.spot(4, 1.6);
  onFoot = new Walker(at.x, at.z, base.facingRoad + Math.PI, UNIFORM, { seed: `${me.rank} ${me.name}` });
  onFoot.pace = 1.45;
  onFoot.height = player.height;
  scene.add(onFoot.figure, onFoot.shadow);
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
        : player.ride
          ? 'Na moto da PRB: voa, mas nada te segura nela. ↑ deita no tanque, ↓ joga o corpo para trás.'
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
  // Its state of repair: the old models always worn, the rest anything from new to tired. Wear
  // fades the paint, and a really tired one has a panel in another colour (or bare primer).
  const wear = kind.old ? 0.55 + Math.random() * 0.4 : Math.random() * 0.5;
  const paint = new THREE.Color(color).lerp(new THREE.Color('#9a968a'), wear * 0.35);
  const vehicle = new Vehicle(buildCar({ kind: kind.model, color: paint, accent }), kind.spec);
  if (wear > 0.7) {
    const panel = vehicle.model.parts.find((part) => part.kind === (Math.random() < 0.6 ? 'door' : 'hood')) ?? vehicle.model.parts.find((part) => part.kind === 'door');
    const other = Math.random() < 0.5 ? '#8c8a80' : (kind.colors[(slot + 1) % kind.colors.length] ?? '#8c8a80');
    if (panel) (panel.mesh.material as THREE.MeshLambertMaterial).color.set(other);
  }
  scene.add(vehicle.model.root);
  // A tired engine pulls less and cruises slower.
  const driver: Driver = { vehicle, direction: 1, cruise: kind.cruise * (0.9 + (slot % 4) * 0.06) * (1 - wear * 0.12), aboard: true, still: 0, waiting: false, wear };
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
  // A breakdown of its own ends off the map (a call's stays with the call).
  if (driver.fixIn !== undefined) driver.breakdown = false;
  driver.fixIn = undefined;
  driver.failing = undefined;
  driver.vehicle.place(-5000, -5000, 0, 0);
  driver.vehicle.model.root.visible = false;
}

/** Thins the traffic out (a racha runs in light traffic). */
let trafficScale = 1;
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
  carried = Math.min(TRAFFIC, nearby.reduce((sum, index) => sum + (DENSITY[layout.kind(index)] * trafficScale * NEARBY) / 1000, 0));
}

/** Puts a parked vehicle on a road near the player, no nearer than `nearest`, if a spot is free. */
function enter(driver: Driver, nearest: number): void {
  if (!nearby.length || traffic.filter((other) => !other.waiting && !helping(other)).length >= carried) return;
  const index = nearby[Math.floor(Math.random() * nearby.length)]!;
  const kind = layout.kind(index);
  const v = driver.vehicle;
  if (Math.random() * 10 > DENSITY[kind] * trafficScale || (kind === 'dirt' && v.halfWidth > 1.1 && Math.random() < 0.7)) return;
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
  witness = 0;
  victims = 0;
  seenVictims = 0;
  onFoot = null;
  armed = null;
  walkers = [];
  prisoners = [];
  startOnFoot();
}
/** The patrol and all the traffic that is on the map. */
function allVehicles(): Vehicle[] {
  // The patrol on the tow truck's bed is cargo, not a vehicle (ownTow).
  const all = carGone ? [] : [player];
  all.push(...parked);
  for (const driver of traffic) if (!driver.waiting) all.push(driver.vehicle);
  if (bus) all.push(bus.vehicle);
  for (const car of lotCars) if (car.vehicle.model.root.visible) all.push(car.vehicle);
  all.push(...works.vehicles);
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
let score: Score | null = null;
const VOLUME_KEY = 'tresvias.volume';
const savedVolume = localStorage.getItem(VOLUME_KEY);
let volume = savedVolume === null ? 0.7 : Math.max(0, Math.min(1, Number(savedVolume) || 0));
let muted = false;
/** The music's own volume, from the options once they are read. */
let musicVolume = 0.6;

function unlockAudio(): void {
  if (!audio) {
    audio = new RoadAudio(new AudioContext());
    audio.setVolume(muted ? 0 : volume);
    score = new Score(audio.context, audio.master);
    score.setVolume(musicVolume);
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
    siren: siren && sirenTone > 0 && !onFoot && playerAboard && parkedFor < 2,
    sirenFast,
    ambulance: ambulance?.rescue?.phase === 'coming' && !ambulance.rescue.hearse ? ambulance.vehicle : null,
    wet: sky.wet,
    fires,
  };
}

/** What the music should be doing: the most pressing thing going on, and how fast it goes. */
function mood(): Mood {
  const here = onFoot ?? player;
  const aboard = playerAboard && !onFoot;
  const pace = aboard && !player.wrecked ? Math.min(1, player.speed / 36) : 0;
  const muffled = papersOpen || shiftReport.open || menu.open || screenOpen();
  const near = (driver: Driver, reach: number): boolean => Math.hypot(driver.vehicle.x - here.x, driver.vehicle.z - here.z) < reach;
  const chasing = (): boolean =>
    traffic.some((driver) => !driver.waiting && ((driver.stop?.phase === 'fleeing' && near(driver, 190)) || (driver.street === 'racing' && siren && aboard && near(driver, 250))));
  const atHome = Math.hypot(here.x - base.centre.x, here.z - base.centre.z) < (onFoot ? 80 : 60) && (!aboard || player.speed < 8);
  const dark = sky.hour >= 19 || sky.hour < 5.5;
  let scene: Scene = 'road';
  if (menu.open && titleOrbit) scene = 'title';
  else if (racha) scene = racha.phase === 'over' ? 'road' : 'race';
  else if (chasing()) scene = 'chase';
  else if (aboard && (siren || call?.phase === 'going')) scene = 'response';
  else if (atHome) scene = dark ? 'postNight' : 'postDay';
  return { scene, pace, muffled: muffled && scene !== 'title' };
}

function sound(dt: number): void {
  parkedFor = player.speed < 1 ? parkedFor + dt : 0;
  if (!audio) return;
  audio.setQuiet(false);
  audio.update(heard());
  score?.update(mood());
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

/** On a motorcycle the up and down arrows are the rider's body (owner, 21/12), not the radio's calls. */
function astride(): boolean {
  return !onFoot && playerAboard && player.ride !== null;
}

function drivePlayer(dt: number): void {
  const v = player;
  if (v.ride) v.ride.wanted = astride() ? (down('ArrowUp') ? 1 : 0) - (down('ArrowDown') ? 1 : 0) : 0;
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
  const assist = (v.handbrake > 0 ? 0.2 : 0.55) * (racha ? 1 : knack(me.skills.volante, 0.06));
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
  if (!free || helping(driver) || driver.stop || driver.patrol || driver.turn || checkpointLimit(driver) < Infinity) {
    driver.stuckFor = 0;
    driver.goingRound = undefined;
    return null;
  }
  // What stands ahead in its lane and will not move by itself.
  const standing = (other: Vehicle): boolean => {
    if (other.speed > 0.5) return false;
    if (other === player) return true;
    const d = traffic.find((one) => one.vehicle === other);
    return !!d && (!d.aboard || other.wrecked || !!d.breakdown || !!d.held || !!d.patrol || !!d.backup || !!d.scene || d.stop?.phase === 'stopped');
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
  /** Metres to the first thing standing in a lane. */
  const room = (lane: number): number =>
    level(v).reduce((nearest, other) => {
      if (other === v || other === target || other.speed > 3) return nearest;
      const gap = direction * track.between(index, other.trackIndex);
      if (gap < -(v.halfLength + other.halfLength) || gap > 30) return nearest;
      return Math.abs(other.lateral - lane) < halfSpan(other) + v.halfWidth + 0.35 ? Math.min(nearest, gap) : nearest;
    }, Infinity);
  const free = lanes.find((lane) => room(lane) === Infinity);
  if (free !== undefined) return free;
  // At a big crash none may be clear all the way: the one that gets it nearest.
  return aftermath.running ? lanes.reduce((best, lane) => (room(lane) > room(best) + 4 ? lane : best), wanted) : wanted;
}

/**
 * Old cars on the road tend to break down (owner, 21/12): now and then a worn one loses its
 * engine, coasts onto the shoulder with its hazards on and stands there a minute or two. The
 * worse its state, the more often: about every 7 minutes of driving at the worst, almost never
 * when new.
 */
function wearOut(driver: Driver, dt: number): void {
  const wear = driver.wear ?? 0;
  if (wear < 0.3 || driver.waiting || !driver.aboard || driver.breakdown || driver.failing) return;
  if (driver.call || driver.patrol || helping(driver) || driver.stop || driver.held || driver.vehicle.wrecked) return;
  if (driver.vehicle.forwardSpeed < 8) return;
  if (Math.random() < (wear * wear * wear * dt) / 300) driver.failing = true;
}

function driveTraffic(driver: Driver): void {
  const v = driver.vehicle;
  if (driver.scene && driver.aboard && !v.wrecked) return aftermath.drive(driver);
  if (driver.chase && driver.aboard && !v.wrecked) return chaseDrive(driver);
  if (driver.racer && racha?.phase !== 'race') {
    // On the line it blips the throttle to hold its revs, in neutral.
    v.throttle = v.neutral && racha && v.rpm < v.spec.redline * racha.rivalRevs ? 1 : 0;
    v.brake = 1;
    return;
  }
  if (driver.breakdown) {
    v.throttle = 0;
    v.brake = 1;
    v.steerTarget = 0;
    // Broken down by itself: after a while under the hood, the driver has it going again.
    if (driver.fixIn !== undefined) {
      driver.fixIn -= 1 / 60;
      if (driver.fixIn <= 0) {
        driver.breakdown = false;
        driver.fixIn = undefined;
      }
    }
    return;
  }
  if (driver.failing && driver.aboard && !v.wrecked) {
    // The engine went: no power, hazards on, coasting onto the shoulder to a stop.
    const index = v.trackIndex;
    if (driver.inner && laneFree(driver, false)) driver.inner = false;
    const shoulder = driver.inner ? layout.home(index, driver.direction, true) : driver.direction * (layout.edge(index, driver.direction) + (v.ride ? -0.35 : 0.85));
    steerLane(driver, shoulder);
    v.reversing = false;
    v.throttle = 0;
    const speed = v.forwardSpeed;
    const settled = !driver.inner && Math.abs(v.lateral - shoulder) < 0.9;
    v.brake = settled ? Math.min(1, 0.15 + speed * 0.03) : 0.04;
    if (speed < 0.4) {
      driver.failing = false;
      driver.breakdown = true;
      driver.fixIn = 45 + Math.random() * 90;
    }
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
      : driver.direction * (layout.edge(index, driver.direction) + (v.ride ? -0.35 : 0.85));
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
  if (ambulance?.rescue?.phase === 'coming' && !ambulance.rescue.hearse && ambulance !== driver) sirens.push(ambulance.vehicle);
  if (backup?.backup?.phase === 'coming' && backup !== driver) sirens.push(backup.vehicle);
  const yielding =
    !driver.rescue &&
    !driver.backup &&
    !driver.racer &&
    driver.street !== 'racing' &&
    !fleeing &&
    sirens.some((source) => {
      const behind = driver.direction * track.between(source.trackIndex, index);
      return Math.cos(source.heading - v.heading) > 0.5 && behind > 0 && behind < 60;
    });
  // Cars pull onto the dirt shoulder; a motorcycle keeps to the asphalt's edge (on dirt in a
  // bend it slid off into the grass: the "moto that falls by itself").
  const edge = layout.edge(index, driver.direction);
  const pullOver = v.ride ? -0.65 : 0.85;
  // The ambulance pulls onto the shoulder as it nears its casualty.
  const rescueGap = driver.rescue?.target ? gapTo(driver, driver.rescue.target) : driver.backup?.phase === 'coming' ? backupGap(driver, driver.backup) : Infinity;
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
  const toShoulder = (yielding && !shoulderTaken) || (rescueGap < 45 && rescueGap > -5) || driver.rescue?.phase === 'stopped' || driver.backup?.phase === 'stopped' || towPull || driver.tow?.phase === 'stopped';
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
    if (driver.backup) return removeBackup();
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
  if (helping(driver)) lane = wayThrough(driver, lane);
  driver.lane = lane;
  driver.atHome = lane === home || oncoming !== null;
  steerLane(driver, lane);

  // Keep a gap to whatever is ahead in the lane (cars, wrecks, the patrol). A fugitive floors it.
  const pace = fleeing ? (driver.street ? 1.1 : 1.45) : 1;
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
    if (helping(driver) && other.speed < 0.5 && Math.abs(other.lateral - lane) - halfSpan(other) - v.halfWidth > 0.25) {
      want = Math.min(want, gap > 3 ? 6 : 2);
      continue;
    }
    const theirs = Math.max(0, other.speed * Math.cos(other.heading - v.heading));
    // The speed from which it can still brake (about 4 m/s², less for the heavy ones and a
    // motorcycle) to theirs, 6 m behind.
    const decel = wide(v) || v.ride ? 3 : 4;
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
    // (Help at a crash drives by the officers working there, only just clear of them.)
    const room = aftermath.running && helping(driver) ? v.halfWidth + 0.45 : 2.6;
    if (lane < Math.min(at.lateral, soon) - room || lane > Math.max(at.lateral, soon) + room) continue;
    // Stop 5 m short, braking at about 5 m/s².
    want = Math.min(want, Math.sqrt(2 * 5 * Math.max(0, gap - 5)));
  }
  if (yielding) want = Math.min(want, driver.cruise * 0.45);
  if (passing) want = Math.min(want, passing.pace);
  want = Math.min(want, checkpointLimit(driver), around.limit, junctionLimit(driver));
  // The ambulance stops beside its casualty, and waits there for the medics.
  if (driver.rescue?.phase === 'stopped' || driver.tow?.phase === 'stopped' || driver.backup?.phase === 'stopped') want = 0;
  // The tow truck rolls past the wreck and stops with its bed just ahead of it.
  else if (towTarget) {
    // Past the wreck, it stops with its bed just ahead; further ahead for one on the shoulder,
    // to have room to pull over.
    const ahead = towOnShoulder ? 18 : 9;
    want = Math.min(want, Math.max(towGap > -6 ? 2.5 : 0, Math.sqrt(2 * 2.5 * Math.max(0, towGap + ahead))));
  }
  else if (driver.rescue?.target || driver.backup?.phase === 'coming') want = Math.min(want, Math.sqrt(2 * 3.5 * Math.max(0, rescueGap - 4)));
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
    const lean = v.ride ? 0.32 : 0.42;
    const loose = layout.kind(index + driver.direction * from) === 'dirt' ? SURFACE_GRIP.dirt : 1;
    // A banked bend holds a faster car.
    const bank = Math.abs(track.relief.bank(index + (driver.direction * (from + to)) / 2));
    const safe = Math.sqrt((lean * v.spec.grip * Vehicle.weather * loose + bank) * 9.81 * radius);
    // Further bends allow time to brake: about 3.5 m/s² of deceleration (2.5 on a motorcycle,
    // which locks and slides its rear when braked hard in a bend).
    const decel = v.ride ? 2.5 : 3.5;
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
  const moto = v.ride !== null;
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
    const help = helping(driver);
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
  // (A racha keeps to the highway: no turning off.)
  if (helping(driver) || driver.racer || driver.street === 'racing' || driver.chase) return Infinity;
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
    return gap / Math.max(other.speed, 4) < need * patience * (other.ride || other.halfWidth > 1.1 ? 1.4 : 1);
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
  if (driver.breakdown || driver.failing) return { brake: false, indicator: 'hazard' };
  const phase = driver.stop?.phase;
  const parked = phase === 'stopped' || driver.rescue?.phase === 'stopped' || driver.tow?.phase === 'stopped' || driver.backup?.phase === 'stopped';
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
      on: mine ? (playerLamps ?? sky.lampsOn) : sky.lampsOn && !(v.wrecked && !v.running) && !(driver && driver === smuggler && !driver.stop),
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
  aimSearchlight();
  hintKey();
  tendStaff();
}

// --- the searchlight on the driver's pillar (owner, 21/12): a switch on the dash, aimed with the mouse

let searchlightOn = false;
const searchlight = new THREE.SpotLight('#fff6dc', 0, 70, 0.16, 0.45, 1);
const searchlightLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.22, 8).rotateX(Math.PI / 2), ps1Material('#d8d4ca'));
searchlight.castShadow = false;

function toggleSearchlight(): void {
  if (!player.model.beacons.length) return void note('A JC 20 é carro civil: não tem holofote.');
  searchlightOn = !searchlightOn;
}

function aimSearchlight(): void {
  const on = searchlightOn && player.model.beacons.length > 0 && !player.rolledOver;
  if (!searchlight.parent) scene.add(searchlight, searchlight.target, searchlightLamp);
  searchlightLamp.visible = player.model.beacons.length > 0 && !player.ride;
  // The driver's A-pillar: the car's left (+x in its own frame), at the top of the windscreen.
  // On the motorcycle, the middle of the fairing.
  const side = player.ride ? 0 : player.halfWidth + 0.05;
  const ahead = player.ride ? 0.72 : player.model.length * 0.12;
  const sin = Math.sin(player.heading);
  const cos = Math.cos(player.heading);
  const x = player.x + cos * side + sin * ahead;
  const z = player.z - sin * side + cos * ahead;
  const y = player.height + (player.ride ? 1.06 : player.model.roof - 0.35);
  searchlightLamp.position.set(x, y, z);
  searchlight.position.set(x, y + 0.05, z);
  // Aboard it follows the mouse; left alone it keeps pointing where it was.
  const aim = on && playerAboard && !onFoot ? view.groundUnderCursor() : null;
  if (aim) {
    const out = Math.hypot(aim.x - x, aim.z - z);
    const reach = Math.min(out, 60);
    searchlight.target.position.set(x + ((aim.x - x) / Math.max(out, 0.01)) * reach, 0, z + ((aim.z - z) / Math.max(out, 0.01)) * reach);
  } else if (!on) searchlight.target.position.set(x + sin * 10, 0, z + cos * 10);
  searchlightLamp.lookAt(searchlight.target.position);
  searchlight.intensity = on ? 40 * Math.max(0.15, sky.darkness) : 0;
  const torch = torchOn && !!onFoot && !onFoot.down && !riding && me.kit.torch;
  searchlight.angle = torch ? 0.36 : 0.16;
  searchlight.distance = torch ? 26 : 70;
  // The torch borrows this lamp while it is lit: one light more in the scene would cost every frame.
  if (torch && onFoot) {
    const [s, c] = [Math.sin(onFoot.heading), Math.cos(onFoot.heading)];
    searchlight.position.set(onFoot.x + s * 0.4, onFoot.height + 1.35, onFoot.z + c * 0.4);
    searchlight.target.position.set(onFoot.x + s * 5.5, onFoot.height, onFoot.z + c * 5.5);
    searchlight.intensity = 26 * Math.max(0.1, sky.darkness);
  }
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
  const car = carrier();
  if (car.ride) {
    // No back seat: they stand by until the patrol car comes.
    for (const walker of prisoners) walker.target = null;
    callBackup('prisoner', prisoners[0]!);
    return;
  }
  const right = passengerDoor(car);
  const left = doorOf(car);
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
    if (!driver.aboard || v.wrecked || driver.waiting || driver.rescue || driver.backup || driver.patrol) continue;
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
  const papers = driver.stop?.papers ?? driver.papers ?? makePapers(driver.vehicle.model.kind);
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
  // At night, without a torch, there is little to notice.
  const sharp = me.skills.faro * 0.08 * (sky.darkness > 0.5 && !me.kit.torch ? 0.5 : 1);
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
            ? player.ride
              ? 'Auto correto. Motorista preso; a viatura de apoio vem buscar. O veículo fica retido (chame o guincho).'
              : 'Auto correto. Motorista preso, vai na viatura; o veículo fica retido (chame o guincho).'
            : hold
              ? 'Auto correto. Veículo retido: chame o guincho pelo rádio.'
              : 'Auto correto. Segue viagem autuado.',
      );
    stop.phase = 'leaving';
    stop.timer = 0;
    if (driver) enforce(driver, hold, arrest);
    if (driver.street) driver.street = hold || arrest ? 'caught' : 'released';
    if (driver === smuggler) smugglerStopped(result === 'bribe' ? 'bribe' : hold || arrest ? 'held' : 'released');
    if (result === 'right') practise(me, 'faro', verdict.kind === 'ticket' ? 0.14 : 0.05);
  }, Math.random() < sharp ? `Faro de ${me.name}: ${hunchOf(stop.papers)}.` : '');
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
  const car = carrier();
  if (car.speed > 1 || car.rolledOver || car.wrecked) {
    note('Central: pare a viatura no acostamento para montar a blitz.', true);
    return;
  }
  if (closure) {
    note('Central: libere a pista antes de montar a blitz.', true);
    return;
  }
  if (car.ride) return callBackup('blitz', car);
  const at = track.locate(car.x, car.z, car.trackIndex);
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
  const door = passengerDoor(car);
  const partner = new Walker(door.x, door.z, car.heading - Math.PI / 2, UNIFORM);
  const post = track.offset(index, -direction * (layout.edge(index, -direction) + 3.6));
  // Round the back of the patrol first, then across.
  partner.target = behindPatrol();
  walkers.push(partner);
  scene.add(partner.figure, partner.shadow);
  checkpoint = { index, direction, cones, signs, partner, post, stopped: null, wait: 6, packing: false };
  note(`Central: blitz autorizada ${radioPlace(car.trackIndex)}. Seu parceiro cuida da outra mão; botão direito no carro que vem para mandar parar.`, true);
}

/** A spot 4 m behind the patrol, to walk around it rather than into it. */
function behindPatrol(): { x: number; z: number } {
  const car = carrier();
  const back = car.halfLength + 4;
  return { x: car.x - Math.sin(car.heading) * back, z: car.z - Math.cos(car.heading) * back };
}

/** Which side of the patrol a point is on: +1 the driver's (left), -1 the passenger's. */
function sideOfPatrol(x: number, z: number): number {
  const car = carrier();
  return Math.sign((x - car.x) * Math.cos(car.heading) - (z - car.z) * Math.sin(car.heading));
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
    const car = carrier();
    const door = passengerDoor(car);
    // From across the road, around the back of the patrol first.
    const behind = behindPatrol();
    const far = sideOfPatrol(partner.x, partner.z) > 0 && Math.hypot(partner.x - car.x, partner.z - car.z) < 30;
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
    if (driver.direction !== way || !driver.aboard || v.wrecked || driver.waiting || helping(driver) || driver.stop || driver.patrol || driver === smuggler) continue;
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
  /** Metres before it where the taper starts and the queue stops, and past it where the lane is free. */
  taper: number;
  queue: number;
  clear: number;
}
let closure: Closure | null = null;

/** Where the taper starts, the queue stops, and the other lane is free again (metres). */
const TAPER = 40;
const QUEUE = 50;
const CLEAR = 35;

/** The closed lane at a spot on the road, and where its cones stand: across the lane, then along it. */
function planClosure(index: number, lateral: number, direction: 1 | -1, size = { taper: TAPER, queue: QUEUE, clear: CLEAR }): { closure: Closure; spots: { x: number; z: number }[] } {
  const { taper, clear } = size;
  // With two lanes that way all along the closure, only the one with the accident closes.
  const two = layout.lanes(index - direction * 160, direction) > 1.9 && layout.lanes(index + direction * clear, direction) > 1.9;
  const split = layout.median(index) + layout.laneWidth(index);
  const keep = two ? (Math.abs(lateral) < split ? 'outer' : 'inner') : undefined;
  // The taper: from the outside of the closed lane across it; then along its other side.
  const [near, far] = keep === 'outer' ? [layout.median(index), split] : [layout.edge(index, direction), keep ? split : 0.2];
  const spots: { x: number; z: number }[] = [];
  for (let step = 0; step <= 5; step += 1) spots.push(track.offset(index + direction * (-taper + step * 5), direction * (near + (step / 5) * (far - near))));
  for (let along = -taper + 30; along <= clear - 5; along += 7) spots.push(track.offset(index + direction * along, direction * far));
  return { closure: { index, direction, cones: [], passing: null, keep, ...size }, spots };
}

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
  const car = carrier();
  if (car.speed > 1 || car.rolledOver) {
    note('Central: pare a viatura para interditar a pista.', true);
    return;
  }
  if (checkpoint) {
    note('Central: desmonte a blitz antes de interditar a pista.', true);
    return;
  }
  // The lane of the nearest accident (a wreck or someone hurt within 90 m), else the patrol's.
  if (car.ride) return callBackup('closure', accidentNear(90) ?? car);
  const spot = accidentNear(90) ?? { x: car.x, z: car.z };
  const at = track.locate(spot.x, spot.z, car.trackIndex);
  const direction: 1 | -1 = at.lateral >= 0 ? 1 : -1;
  const index = at.index;
  const plan = planClosure(index, at.lateral, direction);
  closure = plan.closure;
  closure.cones = plan.spots.map((cone) => placeCone(cone.x, cone.z));
  const { keep } = closure;
  if (keep) note(`Central: uma faixa interditada ${radioPlace(car.trackIndex)}. O trânsito passa pela outra faixa da mesma mão.`, true);
  else note(`Central: ${accidentNear(90) ? 'interditada a mão do acidente' : 'pista interditada'} ${radioPlace(car.trackIndex)}. O trânsito passa pela outra mão, um de cada vez.`, true);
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
  const car = carrier();
  const consider = (x: number, z: number): void => {
    const distance = Math.hypot(x - car.x, z - car.z);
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
    if (driver.direction === cp.direction || !driver.aboard || driver.waiting || driver.backup?.phase === 'stopped') return false;
    // Until it leaves by the taper's end, it is in the way: inside the stretch or coming to it.
    const left = driver.direction * (cp.index - cp.direction * cp.taper - driver.vehicle.trackIndex);
    return left > -8 && left < cp.taper + cp.clear + 130;
  });
}

/** What a closed lane asks of a driver: a lane to take and a speed to keep. */
function closureFor(driver: Driver): { lane?: number; inner?: boolean; limit: number } {
  const cp = closure;
  if (!cp) return { limit: Infinity };
  if (cp.keep) {
    if (driver.direction !== cp.direction) return { limit: Infinity };
    const before = driver.direction * track.between(driver.vehicle.trackIndex, cp.index);
    if (before < -cp.clear || before > 260) return { limit: Infinity };
    // The ambulance and the tow truck work inside the closed lane.
    if (helping(driver)) return { limit: 12 };
    const inner = cp.keep === 'inner';
    // Not across yet: stop short of the cones until there is room beside.
    const across = (driver.inner === true) === inner;
    const slow = Math.sqrt(13 * 13 + 2 * 2 * Math.max(0, before - cp.queue - 20));
    return { inner, limit: across ? slow : Math.min(slow, Math.sqrt(2 * 2.5 * Math.max(0, before - cp.queue))) };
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
    if (toward < -cp.taper - 10 || toward > 100 + cp.taper) return { limit: Infinity };
    // Someone is coming through in this lane: hold short of the cones until they are out, far
    // enough back that they can return to their own lane (nose to nose, neither could move).
    const short = toward - cp.clear;
    if (cp.passing && short > 0) return { limit: Math.min(13, Math.sqrt(2 * 3 * Math.max(0, short - 30))) };
    return { limit: 13 };
  }
  const before = driver.direction * track.between(index, cp.index);
  if (before < 5 - cp.clear) {
    if (driver.detour) {
      driver.detour = undefined;
      if (cp.passing === driver) cp.passing = null;
    }
    return { limit: Infinity };
  }
  if (before > 160) return { limit: Infinity };
  // The ambulance and the tow truck go into the closed lane, by the shoulder past the
  // queue: that is what it is for.
  if (helping(driver)) return { lane: driver.direction * (layout.edge(index, driver.direction) + 0.85), limit: 12 };
  if (driver.detour) return { lane: layout.home(index, -driver.direction), limit: 10 };
  // The first in the queue goes when the other lane is clear and nobody is passing.
  const first = !traffic.some(
    (other) =>
      other !== driver &&
      other.direction === cp.direction &&
      !other.detour &&
      other.aboard &&
      driver.direction * track.between(index, other.vehicle.trackIndex) > 0 &&
      driver.direction * track.between(other.vehicle.trackIndex, cp.index) > cp.queue - 5,
  );
  if (first && before < cp.queue + 15 && !cp.passing && otherLaneClear(cp)) {
    driver.detour = true;
    cp.passing = driver;
    return { lane: layout.home(index, -driver.direction), limit: 8 };
  }
  // Wait at the line, braking gently, in the lane.
  return { lane: layout.home(index, driver.direction), limit: Math.sqrt(2 * 3 * Math.max(0, before - cp.queue)) };
}

// --- the motorcycle's backup (owner, 21/12): it carries no prisoner, no cones and no partner, so
// a patrol car comes, does that part and goes

let backup: Driver | null = null;

/** The car the cones, the partner and the prisoners belong to: the backup's while it stands there, else the player's. */
function carrier(): Vehicle {
  return backup?.backup?.phase === 'stopped' ? backup.vehicle : player;
}

/** Metres along the road to where it stops: short of the spot, to leave the motorcycle room. */
function backupGap(driver: Driver, job: Backup): number {
  const at = track.locate(job.x, job.z, driver.vehicle.trackIndex);
  return driver.direction * track.between(driver.vehicle.trackIndex, at.index) - 9;
}

function callBackup(what: BackupJob, spot: { x: number; z: number }): void {
  const known = backup?.backup;
  if (known && known.phase !== 'leaving') {
    if (!known.jobs.has(what)) known.jobs.add(what);
    else if (what !== 'prisoner') note('Central: a viatura de apoio já está a caminho.', true);
    return;
  }
  // The last one, on its way out, turns into ordinary traffic's problem: a fresh one comes.
  removeBackup();
  const at = track.locate(spot.x, spot.z, player.trackIndex);
  const { direction, start } = comeFrom(at);
  const vehicle = new Vehicle(patrolModel(), PATROL_UTILITY);
  scene.add(vehicle.model.root);
  const place = track.offset(start, layout.home(start, direction));
  vehicle.place(place.x, place.z, track.heading(start) + (direction < 0 ? Math.PI : 0), 18);
  vehicle.trackIndex = start;
  backup = { vehicle, direction, cruise: 26, aboard: true, still: 0, waiting: false, backup: { phase: 'coming', x: spot.x, z: spot.z, jobs: new Set([what]), timer: 0 } };
  traffic.push(backup);
  const why = { blitz: 'moto não leva cone', closure: 'moto não leva cone', prisoner: 'moto não leva preso' }[what];
  note(`Central: ${why}. Viatura de apoio a caminho, ${radioPlace(at.index)}.`, true);
}

function removeBackup(): void {
  if (!backup) return;
  const gone = backup;
  gone.vehicle.model.root.removeFromParent();
  traffic = traffic.filter((driver) => driver !== gone);
  backup = null;
}

/** The backup's errand; its driving is in driveTraffic. */
function backupTick(dt: number): void {
  const driver = backup;
  const job = driver?.backup;
  if (!driver || !job) return;
  const v = driver.vehicle;
  const flash = Math.floor(clockTime * 5) % 2;
  v.model.beacons.forEach((lamp, n) => {
    const on = job.phase !== 'leaving' && n % 2 === flash;
    (lamp.material as THREE.MeshBasicMaterial).color.set(n % 2 ? (on ? '#3a6aff' : '#101a4a') : on ? '#ff3020' : '#5a1410');
  });
  if (!driver.aboard || v.wrecked) {
    // A wreck like any other from here on. With people still to fetch, another one is called.
    driver.backup = undefined;
    backup = null;
    note('Central: a viatura de apoio bateu!', true);
    return;
  }
  if (job.phase === 'coming') {
    const gap = backupGap(driver, job);
    // There, or held up close by, or gone past the spot.
    job.timer = v.speed < 0.6 && gap < 40 ? job.timer + dt : 0;
    if ((gap < 8 && v.speed < 0.6) || job.timer > 5 || (gap < -25 && v.speed < 0.6)) {
      job.phase = 'stopped';
      job.timer = 0;
    }
    return;
  }
  if (job.phase !== 'stopped') return;
  if (v.speed > 0.8) return;
  // One at a time: a checkpoint and a closed lane do not live together.
  if (job.jobs.delete('blitz')) {
    if (!checkpoint) toggleCheckpoint();
  } else if (job.jobs.delete('closure')) {
    if (!closure) toggleClosure();
  }
  job.jobs.delete('prisoner');
  job.timer = checkpoint || closure || prisoners.length ? 0 : job.timer + dt;
  if (job.timer > 3) {
    job.phase = 'leaving';
    note('Viatura de apoio: serviço feito, voltando à ronda.', true);
  }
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
  // Owner, 21/12: with the patrol broken down and the radio still working, the tow comes for it
  // and the officer rides back to the post in the cab.
  const wreck = brokenDown() ? ownWreck() : wreckNear();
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

/** Seconds until a passer-by radios in the officer thrown out of the patrol; 0 when nobody is due. */
let witness = 0;
function witnessCall(dt: number): void {
  if (witness <= 0) return;
  witness -= dt;
  if (witness > 0) return;
  witness = 0;
  note('Um motorista que passava parou e chamou pelo rádio do caminhão: policial ferido na pista.', true);
  callAmbulance();
}

// --- our own patrol on the tow truck (owner, 21/12): broken down, radio working, a ride home

/** The patrol as a wreck for the tow truck to come for; set while it comes. */
let ownTow: Driver | null = null;
/** The patrol is on the truck's bed (or being winched there). */
let carGone = false;
/** The officer in the tow truck's cab, seconds on the way. */
let riding: { time: number } | null = null;

/** Broken down: wrecked, on its roof or side, dead engine, a wheel gone or the tank dry. */
function brokenDown(): boolean {
  if (carGone || riding) return false;
  const v = player;
  return v.wrecked || v.rolledOver || v.health <= 0.15 || v.fuel <= 0 || v.model.wheels.some((wheel) => !wheel);
}

function ownWreck(): Driver {
  ownTow = { vehicle: player, direction: 1, cruise: 0, aboard: false, still: 0, waiting: false } as Driver;
  return ownTow;
}

function towable(target: Driver): boolean {
  return target === ownTow || traffic.includes(target);
}

/** F by the truck's passenger door, once the patrol is on the bed. */
function rideTow(): boolean {
  const truck = towTruck;
  if (!onFoot || !truck || riding) return false;
  const door = passengerDoor(truck.vehicle);
  const cab = doorOf(truck.vehicle);
  if (Math.min(Math.hypot(onFoot.x - door.x, onFoot.z - door.z), Math.hypot(onFoot.x - cab.x, onFoot.z - cab.z)) > 3.5) return false;
  riding = { time: 0 };
  onFoot.figure.visible = false;
  onFoot.shadow.visible = false;
  note('Na boleia do guincho, rumo ao posto.', true);
  return true;
}

/** Riding along: the officer goes with the cab; after a while on the road, the post. */
function towRide(dt: number): void {
  if (!riding) return;
  const truck = towTruck;
  if (!truck || !onFoot) {
    riding = null;
    return;
  }
  // On the bed, in sight whatever the culling decided while it was far.
  player.model.root.visible = true;
  const seat = passengerDoor(truck.vehicle);
  onFoot.x = seat.x;
  onFoot.z = seat.z;
  onFoot.vx = truck.vehicle.vx;
  onFoot.vz = truck.vehicle.vz;
  if (truck.tow?.phase === 'leaving') riding.time += dt;
  if (riding.time > 12) removeTow();
}

/** At the post: the patrol into the workshop (or the garage), broken still; the officer by it. */
function deliverPatrol(): void {
  const truck = towTruck;
  carGone = false;
  const root = player.model.root;
  scene.attach(root);
  root.visible = true;
  const far = truck ? Math.hypot(truck.vehicle.x - base.centre.x, truck.vehicle.z - base.centre.z) : 0;
  const indoors = base.count('oficina') > 0 || base.count('garagem') > 0;
  const bay = base.count('oficina') ? base.spot(10, 4.6) : base.count('garagem') ? base.spot(GARAGE_BAYS[0]!, 4.6) : base.spot(4, -12);
  player.place(bay.x, bay.z, base.facingRoad, 0);
  player.trackIndex = policeAt(track);
  player.roll = 0;
  player.rollRate = 0;
  player.ignition = false;
  player.sync(0);
  if (riding && onFoot) {
    // The road home at some 60 km/h, an hour by the clock every 60 km.
    sky.hour = (sky.hour + Math.min(2, far / 16000 + 0.15)) % 24;
    const at = indoors ? base.spot(10, 1.6) : base.spot(4, -14);
    onFoot.x = at.x;
    onFoot.z = at.z;
    onFoot.figure.visible = true;
    onFoot.shadow.visible = true;
    view.settle(base.facingRoad + Math.PI);
  }
  riding = null;
  note(base.count('oficina') ? 'Guincho: deixei a viatura na oficina. Para em cima do elevador e o mecânico conserta.' : 'Guincho: deixei a viatura no posto.', true);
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
  // The racha's car goes to the pound, and the player stays watching.
  if (carGone && racha) player.model.root.removeFromParent();
  else if (carGone) deliverPatrol();
  if (towTruck.tow) towCrewIn(towTruck.tow, true);
  towTruck.vehicle.model.root.removeFromParent();
  traffic = traffic.filter((driver) => driver !== towTruck);
  towTruck = null;
}

/** Takes a wreck off the road for good: a fresh vehicle waits to enter the stretch in its slot. */
function haulAway(wreck: Driver): THREE.Object3D {
  if (wreck === ownTow) {
    carGone = true;
    ownTow = null;
    return player.model.root;
  }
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
    if (!target || !towable(target)) {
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
  // Our own patrol: the officer gets out to let them work.
  if (ownTow && job.target === ownTow && playerAboard && !onFoot) getOut();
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
    if (!wreck || !job.target || !towable(job.target)) {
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
    // With a pound at the post the wreck ends up there (our own patrol goes to the workshop).
    if (racha) note('Guincho: carro no caminhão, vai para o pátio de apreensão.', true);
    else if (load === player.model.root) note('Guincho: viatura no caminhão. Sobe aí na boleia, que eu te levo pro posto (F).', true);
    else if (base.impound(load.clone())) note('Guincho: veículo removido, vai para o pátio do posto.', true);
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
  if (!onFoot || gameMode !== 'campanha' || act || wreckerOwned || !base.within('garagem', onFoot.x, onFoot.z)) return false;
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
  parkAt(new Vehicle(wreckerModel(), WRECKER), 30);
  note(`Comprada: a JC 20 guincho está no pátio da frente. Verba: Cr$ ${base.budget} mil.`);
  return true;
}

/**
 * Free play's post, built at once and furnished: the pound, the workshop and the garage by the
 * road side of the lot, the pump, the armoury, the mess and the quarters, the range behind.
 */
/**
 * The post's standard plan (owner, 21/12: cars reach the workshop and the officers the rooms
 * without going through a building): the first three rows stay a paved drive behind the
 * building, reached round both its ends; everything opens onto it. Left to right: the garage
 * (the patrol, the two pickups and the reserve), the workshop, the pumps, the armoury and the
 * mess with the dormitory behind them, the pound. The range at the back left. Free play opens
 * with all of it; in the campaign the old PC orders it piece by piece.
 */
const PLAN_ROOMS: [RoomKind, number, number, number, number][] = [
    ['garagem', 0, 3, 8, 4],
    ['oficina', 8, 3, 4, 4],
    ['bomba', 12, 3, 2, 2],
    ['armas', 14, 3, 3, 3],
    ['refeitorio', 17, 3, 3, 3],
    ['patio', 20, 3, 4, 6],
    ['alojamento', 14, 6, 3, 3],
    ['tiro', 0, 9, 6, 2],
];
const PLAN_ITEMS: [ItemKind, number, number, boolean?][] = [
    ['vagaReserva', 6, 3],
    ['elevador', 8, 3],
    ['bancada', 10, 6],
    ['balcao', 15, 4],
    ['rackEscopeta', 14, 5],
    ['rackSubmetralhadora', 15, 5],
    ['rackFuzil', 16, 5],
    ['mesa', 17, 4],
    ['geladeira', 19, 4],
    ['fogao', 19, 5],
    ['beliche', 15, 6],
    ['beliche', 16, 6],
    ['beliche', 15, 7],
    ['beliche', 16, 7],
    ['armario', 15, 8],
    ['armario', 16, 8],
    ['raia', 0, 9, true],
    ['raia', 0, 10, true],
];
/** A door onto the drive for the armoury and the mess, the dormitory's on its side, the range's in front. */
const PLAN_DOORS: Partial<Record<RoomKind, string>> = { armas: 'o14,3', refeitorio: 'o19,3', alojamento: 'a14,7', tiro: 'o0,9' };

function buildFullPost(): void {
  const budget = base.budget;
  base.budget = 1e9;
  for (const [kind, i, j, along, out] of PLAN_ROOMS) base.addRoom(kind, i, j, along, out);
  for (const [kind, i, j, turned] of PLAN_ITEMS) base.addItem(kind, i, j, turned ?? false);
  for (const key of Object.values(PLAN_DOORS)) base.cutDoor(key);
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
  const kind: CallKind = act?.order?.call ?? (Math.random() < 0.6 ? 'acidente' : 'pane');
  const side: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
  const at = track.offset(index, side * (layout.edge(index, side) + 2.5));
  call = { kind, index, side, x: at.x, z: at.z, phase: 'offered', timer: 0, since: 0, driver: null, victim: null, talk: 0 };
  if (!radioOpen()) return note('O rádio da viatura está chamando, mas daqui não dá para ouvir. Volte até ela.');
  note(`Central: ${CALL_TEXT[kind]} ${radioPlace(index)}. Viatura, pode atender?`, true);
}

function answerCall(): void {
  if (!call || call.phase !== 'offered') return;
  if (!radioOpen()) return note('Sem rádio daqui: volte até a viatura para responder.');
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
  if (!radioOpen()) return note('Sem rádio daqui: volte até a viatura para responder.');
  const other = dispatch(c);
  if (!other) {
    note(act && patrols.every(offDuty) ? 'Central: ninguém na escala deste turno. Esse é seu.' : 'Central: nenhuma outra viatura livre. Esse é seu.', true);
    return;
  }
  seen.passed += 1;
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

let guide: { route: Route | null; timer: number; said: Set<string>; travelled?: number } = { route: null, timer: 0, said: new Set() };
const routeBoard = new RouteBoard();

const JUNCTION_NAMES: Record<string, string> = { roundabout: 'Rotatória', interchange: 'Trevo' };

/** The signs down the right of the screen, from the route the partner reads (ui/routeBoard.ts). */
function routeSigns(c: Call, way: Route, wrongWay: boolean): RouteSign[] {
  const gone = guide.travelled ?? 0;
  const signs: RouteSign[] = [];
  if (wrongWay) signs.push({ key: 'back', arrow: '⟲', title: 'Meia-volta', sub: 'o chamado é pro outro lado', metres: 0, tone: 'warn' });
  for (const step of way.steps) {
    const road = step.road === 'terra' ? 'Estrada de terra' : step.road;
    const kind = JUNCTION_NAMES[step.kind] ?? 'Entroncamento';
    signs.push({
      key: `${step.meet.name}:${step.at}`,
      arrow: step.kind === 'roundabout' ? '↻' : step.turn === 'right' ? '→' : '←',
      title: road,
      sub: step.kind === 'roundabout' ? 'Rotatória, pegue a saída' : `${kind}, ${step.turn === 'right' ? 'à direita' : 'à esquerda'}`,
      metres: Math.max(0, step.distance - gone),
    });
  }
  signs.push({
    key: 'call',
    arrow: '↑',
    title: 'Ocorrência',
    sub: `${c.kind === 'pane' ? 'veículo em pane' : 'acidente'}, ${way.last === c.side ? 'lado direito' : 'lado esquerdo'}`,
    metres: Math.max(0, way.length - gone),
    tone: 'call',
  });
  return signs;
}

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
  if (!c || c.phase !== 'going' || onFoot || !playerAboard) {
    routeBoard.show([]);
    return;
  }
  guide.timer -= dt;
  guide.travelled = (guide.travelled ?? 0) + player.speed * dt;
  if (guide.timer <= 0) {
    guide.timer = 1.5;
    guide.route = route(track, player.trackIndex, c.index);
    guide.travelled = 0;
  }
  const way = guide.route;
  if (!way) return;
  const facing: 1 | -1 = Math.cos(player.heading - track.heading(player.trackIndex)) >= 0 ? 1 : -1;
  const next = way.steps[0];
  const room = next ? next.distance : way.length;
  const wrongWay = facing !== way.first && room > 60;
  routeBoard.show(routeSigns(c, way, wrongWay));
  if (wrongWay && player.speed > 3) {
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
  base.budget += CALL_PAY;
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
  // No calls from the Central in a racha.
  if (racha) return;
  if (!call) {
    // The first two days the Central only calls for what the captain is teaching.
    if (act && act.chapter < 2 && !act.order?.call) return;
    // A night order's calls wait for the night.
    if (act?.order?.call && !(act.order.night && !nightShift)) callTimer = Math.min(callTimer, 20);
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
      seen.closedBreakdowns += 1;
      fileReport('pane', c.index, me, 'nenhuma');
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
    seen.closedAccidents += 1;
    if (c.victim?.state !== 'dead') practise(me, 'calma', 0.15);
    fileReport('acidente', c.index, me, !c.victim ? 'nenhuma' : c.victim.state === 'dead' ? 'obito' : 'ferido');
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
  if (call.phase === 'offered' && !radioOpen()) return `O RÁDIO DA VIATURA ESTÁ CHAMANDO (${Math.ceil(25 - call.timer)} s)`;
  const km = (Math.hypot(call.x - player.x, call.z - player.z) / 1000).toFixed(1).replace('.', ',');
  const where = radioPlace(call.index).replace(/^na /, '');
  if (call.phase === 'offered') return `CHAMADO: ${CALL_TEXT[call.kind]}, ${where}. R abre o rádio: 3 atende, 4 passa (${Math.ceil(25 - call.timer)} s)`;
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
  const [first, ...others] = crew(givenPost());
  me = first!;
  if (gameMode === 'campanha') promoteTo(me, 'Sgt.');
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
    if (patrol.job || patrol.out || offDuty(patrol)) continue;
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

/** A patrol sees its call through: the report goes to the desk. */
function closeJob(patrol: Patrol, job: Job, aloud = true): void {
  patrol.job = null;
  patrol.index = job.index;
  patrol.officer.closed += 1;
  patrol.officer.conduct = Math.min(1, patrol.officer.conduct + 0.02);
  practise(patrol.officer, 'volante', 0.06);
  practise(patrol.officer, 'calma', job.kind === 'acidente' ? 0.14 : 0.05);
  fileReport(job.kind, job.index, patrol.officer, job.kind === 'acidente' ? 'ferido' : 'nenhuma');
  if (aloud) note(`${callSign(patrol.officer)}: ocorrência encerrada ${radioPlace(job.index)}.`, true);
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
      // The trip is quicker for a good driver, the work for a calm head with a handset on the chest.
      const { skills, kit } = patrol.officer;
      const able = job.timer < job.trip ? knack(skills.volante, 0.04) : knack(skills.calma, 0.04) * (kit.radio ? 1 : 0.85);
      job.timer += dt * (0.6 + patrol.officer.morale * 0.8) * able;
      if (job.timer > job.trip + job.work) {
        closeJob(patrol, job);
      }
      continue;
    }
    if (driver || offDuty(patrol)) continue;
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
  const next = patrols.filter((patrol) => !patrol.out && !patrol.job && !offDuty(patrol));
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
    if (patrol.out || (offDuty(patrol) && !patrol.job)) continue;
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
  if (onRadio && onFoot && !onFoot.down && !radioReach() && !atPost() && handsetSignal() > 0) text = hissed(text);
  if (onRadio) {
    radioLine = text;
    if (radioReach()) audio?.radio();
  }
  radio = { text, time: 7 };
  // Someone the post knows is talking: their portrait and a balloon say it, not the radio's strip.
  if (!racha && spoken3d(text, onRadio)) radio.time = 0;
}

const talk = new Talk(renderer, (line) => {
  if (line.radio && (onFoot || radioReach())) audio?.radio();
});
window.addEventListener(
  'keydown',
  (event) => {
    if (event.code !== 'Enter' || event.repeat || menu.open || shiftReport.open || terminal.open || papersOpen || fichario.open || staffOpen || towMenuOpen !== null) return;
    if (talk.skip()) event.stopImmediatePropagation();
  },
  true,
);

/** Who says a line that begins "Fulano: ", if it is someone with a face. */
function speakerOf(who: string, onRadio: boolean): Speaker | null {
  if (who === 'Central') return { name: 'Central', seed: 'Central · Op. Marlene', shirt: '#dfe4ea', radio: true };
  const officer = who === 'Viatura' ? me : [me, ...patrols.map((patrol) => patrol.officer)].find((one) => callSign(one) === who);
  if (officer) return { name: `${officer.rank} ${officer.name} · ${callSign(officer)}`, seed: `${officer.rank} ${officer.name}`, shirt: UNIFORM, radio: onRadio };
  const person = staff.find((one) => !one.prop && one.name.startsWith(`${who.toUpperCase()} · `));
  if (person) return { name: person.name.split(' · ')[1]!, seed: person.name, shirt: person.shirt, radio: false };
  return null;
}

/** "Central: ... Viatura 02: QSL." comes apart into one line for each voice. False: nobody to show. */
function spoken3d(text: string, onRadio: boolean): boolean {
  const parts = text.split(/(?<=^|[.!?] )(?=(?:Central|Viatura(?: \d\d)?|Armeiro|Mecânico|Cozinheira|Plantonista): )/);
  const lines: [Speaker, string][] = [];
  for (const part of parts) {
    const at = part.indexOf(': ');
    const speaker = at > 0 ? speakerOf(part.slice(0, at), onRadio) : null;
    if (!speaker) return false;
    lines.push([speaker, part.slice(at + 2).trim()]);
  }
  for (const [speaker, line] of lines) talk.say(speaker, [line]);
  return lines.length > 0;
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
function callAmbulance(only?: 'living' | 'dead'): void {
  if (ambulance) {
    note('A ambulância já está a caminho.', true);
    return;
  }
  const hearse = only === 'dead';
  const waiting = casualties.waiting().filter((victim) => !victim.called && (!only || (victim.state === 'dead') === hearse));
  if (waiting.length === 0) {
    note('Central: nenhuma vítima para remover.', true);
    return;
  }
  const first = waiting[0]!;
  const at = track.locate(first.figure.position.x, first.figure.position.z, player.trackIndex);
  const { direction, start } = comeFrom(at);
  const paint = hearse ? '#4a4d52' : '#f2efe6';
  const model = buildCar({ kind: 'van', color: paint, accent: paint });
  // A red band along the sides and a red and white light bar (the morgue's van has neither).
  for (const side of hearse ? [] : [-1, 1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.16, model.length * 0.98), ps1Material('#c8282a', 0.0015));
    band.position.set(side * (model.width / 2 + 0.008), model.roof * 0.52, 0);
    model.chassis.add(band);
  }
  const lights: THREE.Mesh[] = [];
  const cabinY = model.cabin?.position.y ?? 0;
  for (const side of hearse ? [] : [-1, 1]) {
    const light = new THREE.Mesh(new THREE.BoxGeometry(model.width * 0.36, 0.14, 0.28), onLand(new THREE.MeshBasicMaterial({ color: '#5a1410' })));
    light.position.set(side * model.width * 0.19, model.roof - cabinY + 0.08, model.length * 0.32);
    (model.cabin ?? model.chassis).add(light);
    lights.push(light);
  }
  const vehicle = new Vehicle(model, { ...CAR, mass: 1500, cgHeight: 0.85, torque: 160, final: 3.9, drag: 1.1, brake: 12000, grip: 0.95, frontShare: 0.5, frontDrive: 0 });
  scene.add(model.root);
  const place = track.offset(start, layout.home(start, direction));
  vehicle.place(place.x, place.z, track.heading(start) + (direction < 0 ? Math.PI : 0), 18);
  vehicle.trackIndex = start;
  for (const victim of waiting) victim.called = true;
  ambulance = { vehicle, direction, cruise: 26, aboard: true, still: 0, waiting: false, rescue: { phase: 'coming', hearse, target: null, medics: [], timer: 0, lights, stretcher: null, loaded: false, step: 'to', spot: { x: 0, z: 0, ax: 0, az: 1 }, stall: 0 } };
  traffic.push(ambulance);
  if (hearse) return void note('Central: rabecão a caminho para recolher o corpo.', true);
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
    // (At a big crash, a long way if need be.)
    job.timer = v.speed < 0.3 && ahead && ahead.gap < (aftermath.running ? 110 : 40) ? job.timer + dt : 0;
    if (ahead && ((ahead.gap < 8 && v.speed < 0.6) || job.timer > (ahead.gap < 40 ? 5 : 9))) {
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
        const medic = new Walker(rear.x + Math.sin(v.heading) * along, rear.z + Math.cos(v.heading) * along, v.heading, job.hearse ? '#5a5e64' : '#f4f1e8');
        medic.hurry = !job.hearse;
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
      job.walk = (job.walk ?? 0) + dt;
      if ((near(lead, end(1), 0.6) && near(tail, end(-1), 1.2)) || (job.walk > 10 && near(lead, spot, 3)) || job.walk > 35) {
        job.walk = 0;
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
          job.stretcher.add(job.hearse ? bodyCover(0.1) : patientFigure(target.shirt));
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
      // A car standing against the door: as near as they can get.
      job.walk = (job.walk ?? 0) + dt;
      // A long way back, past the wrecks: at a trot.
      lead.hurry = !job.hearse && !near(lead, rear, 10);
      if (near(lead, rear, 0.8) || (job.walk > 8 && near(lead, rear, 4)) || job.walk > 35) {
        job.walk = 0;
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
  // A motorcycle's wheel is a pair to the physics: its twin goes too.
  const twin = index ^ 1;
  if (v.ride) {
    v.model.wheels[twin]?.removeFromParent();
    v.model.wheels[twin] = null;
  }
  const velocity = new THREE.Vector3(v.vx, 0, v.vz).multiplyScalar(0.7);
  velocity.x += (x - v.x) * 3 + (Math.random() - 0.5) * 6;
  velocity.z += (z - v.z) * 3 + (Math.random() - 0.5) * 6;
  velocity.y = 5 + Math.random() * 6;
  debris.launch(wheel, velocity, v.model.wheelRadius, 20, false, 'wheel');
}

/** Thrown through the windscreen: the speed the body had before the car stopped. */
function eject(v: Vehicle, impact: Impact, shirt: string): void {
  // On a motorcycle (the racha's) the one thrown is the rider already on it.
  if (v === player && v.model.rider) return throwRider(v, 0.9, impact);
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
  // A hard one with the player in it leaves his ears ringing.
  if (dv > 5 && playerAboard && !onFoot && (impact.vehicle === player || impact.other === player)) score?.daze(dv / 16);
  // What the car feels of it: a prepared one lasts longer (its people get the whole blow).
  const felt = dv / (v.spec.tough ?? 1);
  // A motorcycle breaks up around its engine: that alone does not set it on fire.
  v.hurt(v.ride ? felt * 0.5 : felt, frontal > 0.6);
  if (dv > 2.5) {
    dent(v.model, point.set(impact.x, 0.9, impact.z), Math.min(0.9, felt * 0.045));
    const zone = frontal > 0.6 ? 'front' : frontal < -0.6 ? 'rear' : side > 0 ? 'left' : 'right';
    v.dents[zone] += felt;
  }
  // A motorcycle's wheel is the first thing to hit: it bends well before it comes off.
  const wheelHolds = v.ride ? 14 : 7;
  if (felt > wheelHolds && Math.random() < (felt - wheelHolds) / 8) throwWheel(v, impact.x, impact.z);
  if (dv > 4) for (let index = 0; index < Math.min(24, dv * 1.5); index += 1) effects.puff('spark', impact.x, 0.6, impact.z, v.vx, v.vz);
  // Hit hard on the side, a tall vehicle goes over.
  if (Math.abs(side) > 0.7 && dv > 13 && !v.ride) v.rollRate += Math.sign(side) * (dv - 13) * 0.45 * (v.spec.cgHeight / 0.6);

  tearParts(v, { ...impact, deltaV: felt }, frontal);
  mechanical(v, felt, frontal);

  const driver = driverOf(v);
  if (driver && dv > 3) v.wrecked = true;
  // A motorcycle rider goes flying in any real hit.
  // Hit from the side on the move it takes less to go over.
  const topples = v.ride && Math.abs(side) > 0.6 && v.speed > 5 ? 2.2 : 3.5;
  if (driver?.aboard && v.model.rider && dv > Math.min(3, topples)) {
    driver.aboard = false;
    throwRider(v, 0.9, impact);
  }
  // So does the player's (owner, 21/12: "mortal"): there is no belt on a motorcycle.
  if (v === player && playerAboard && !onFoot && v.model.rider && dv > topples) {
    playerAboard = false;
    throwRider(v, 0.9, impact);
  }
  // Few belt it on the 1990s road: a hard frontal crash throws the driver out.
  if (frontal > 0.65) {
    if (driver?.aboard && dv > 9) {
      driver.aboard = false;
      eject(v, impact, SHIRTS[victims % SHIRTS.length] ?? '#f2d24a');
    } else if (v === player && playerAboard && !belted && dv > 9) {
      // The officer too, without the belt; with it, the belt holds.
      playerAboard = false;
      eject(v, impact, racha ? RACHA_RED : UNIFORM);
      // Owner, 21/12: thrown out, somebody calls the ambulance.
      witness = 5 + Math.random() * 4;
    }
  }
  // Standing with nobody on it, a knock is enough.
  if (dv > 2 && !driver?.aboard && (v !== player || !playerAboard || onFoot)) v.goDown(side);
  // Down already, or knocked down by this: every blow throws the motorcycle about.
  v.knock(dv, frontal, side);
}

/**
 * What a hit does under the skin: a frontal one holes the radiator (the engine
 * heats until it hurts), one from behind (or any very hard one) punctures the
 * tank and the fuel runs out onto the road.
 */
function mechanical(v: Vehicle, dv: number, frontal: number): void {
  if (frontal > 0.6 && dv > 5 && !v.ride) v.radiatorLeak = true;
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

/** The part comes off and flies away from the vehicle. */
function tearOff(v: Vehicle, part: Part, blow: number): void {
  const where = part.mesh.getWorldPosition(new THREE.Vector3());
  const out = new THREE.Vector3(where.x - v.x, 0, where.z - v.z).normalize();
  const velocity = new THREE.Vector3(v.vx * 0.7, 2.5 + Math.random() * 3, v.vz * 0.7).addScaledVector(out, 2 + blow * 0.25);
  debris.launch(part.mesh, velocity, 0.1, part.kind === 'door' ? 20 : part.kind === 'mirror' ? 2 : part.kind === 'piece' ? 5 : 12, false, 'panel');
}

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
    // A motorcycle is small: what is by the blow takes most of it, so it comes apart hit after hit.
    const reach = v.ride ? 0.8 + Math.min(1, dv * 0.04) : part.kind === 'door' ? 1.6 : 1.9;
    const away = Math.hypot(where.x - at.x, where.z - at.z);
    if (away > reach) continue;
    part.mesh.userData.maxHp ??= part.hp;
    part.hp -= v.ride ? dv * (1 - (0.6 * away) / reach) : dv;
    if (part.hp > 0) loosen(part);
    else tearOff(v, part, dv);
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
  } else if (part.kind === 'piece') {
    mesh.rotation.set((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5);
    mesh.position.y -= 0.03;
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
  if (v.ride) return bikeLands(v);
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
    eject(v, { vehicle: v, other: null, x: v.x, z: v.z, nx: 0, nz: 0, deltaV: 0 } as unknown as Impact, racha ? RACHA_RED : UNIFORM);
  }
  if (audio) audio.crash(heard(), v.x, v.z, 6 + Math.abs(v.rollRate));
}

/** One of a motorcycle's parts takes the ground's blow. */
function grind(v: Vehicle, blow: number): void {
  const left = v.model.parts.filter((part) => part.mesh.parent && part.hp > 0);
  const part = left.find((one) => one.kind === 'mirror' && Math.random() < 0.5) ?? left[Math.floor(Math.random() * left.length)];
  if (!part) return;
  part.mesh.userData.maxHp ??= part.hp;
  part.hp -= blow;
  if (part.hp > 0) loosen(part);
  else tearOff(v, part, blow);
}

/** A motorcycle comes down on the ground, tumbling: two of its parts take it, and now and then a wheel. */
function bikeLands(v: Vehicle): void {
  const blow = 2.5 + v.speed * 0.25;
  for (let n = 0; n < 2; n += 1) grind(v, blow);
  for (const wheel of v.model.wheels) if (wheel) wheel.rotation.z = Math.max(-0.35, Math.min(0.35, wheel.rotation.z + (Math.random() - 0.5) * 0.02 * blow));
  if (v.speed > 12 && Math.random() < 0.12) {
    const wheel = v.model.wheels.find(Boolean);
    if (wheel) {
      const at = wheel.getWorldPosition(point);
      throwWheel(v, at.x, at.z);
    }
  }
  if (v.speed > 8 && Math.random() < 0.08) v.fuelLeak = Math.min(0.4, v.fuelLeak + 0.1);
  for (let n = 0; n < 6; n += 1) effects.puff(v.surface === 'asphalt' ? 'spark' : 'dust', v.x, 0.2, v.z, v.vx, v.vz);
  audio?.crash(heard(), v.x, v.z, Math.min(9, blow));
}

function spillCrate(v: Vehicle): void {
  const crate = v.model.cargo.pop();
  if (!crate) return;
  const velocity = new THREE.Vector3(v.vx * 0.85 + (Math.random() - 0.5) * 5, 2 + Math.random() * 3, v.vz * 0.85 + (Math.random() - 0.5) * 5);
  debris.launch(crate, velocity, 0.45, 60);
}

/** A motorcycle that went down by itself: over backwards, laid down sliding, or thrown over. */
function loseRider(v: Vehicle, fell: NonNullable<Vehicle['fell']>): void {
  const driver = driverOf(v);
  // Standing with nobody on it, there is nobody to throw.
  if (v === player ? !playerAboard || onFoot : !driver?.aboard) return;
  if (driver) driver.aboard = false;
  if (v === player) {
    playerAboard = false;
    view.shake(fell === 'high' ? 1.8 : 1.2);
    note({ back: 'Empinou demais: a moto virou para trás!', low: 'Escorregou demais: a moto deitou!', high: 'O pneu agarrou atravessado: a moto jogou você por cima!' }[fell]);
  }
  if (fell === 'back') return throwRider(v, 0.55);
  if (fell === 'high') return throwRider(v, 1, undefined, 5.5);
  // Laid down, the rider slides along on their back behind it, and is hurt less.
  throwRider(v, 0.92, undefined, 0.6, 0.9);
}

/** The rider goes on at the speed they had before the blow, and the motorcycle goes down without them. */
function throwRider(v: Vehicle, keep = 0.9, impact?: Impact, rise = 3 + Math.random() * 2, sliding?: number): void {
  const rider = v.model.rider;
  if (!rider) return;
  v.model.rider = null;
  const blow = impact?.deltaV ?? 0;
  const velocity = new THREE.Vector3((v.vx + (impact?.nx ?? 0) * blow) * keep, rise, (v.vz + (impact?.nz ?? 0) * blow) * keep);
  v.goDown(impact ? impact.nx * Math.cos(v.heading) - impact.nz * Math.sin(v.heading) : 0);
  const thrown = debris.launch(rider, velocity, 0.32, 70, true);
  // Off the saddle and clear of their own motorcycle before it can hit them.
  thrown.from = { source: v, until: debris.time + 1.5 };
  if (sliding) {
    thrown.sliding = sliding;
    thrown.spin.set(0, 0, 0);
  }
  victims += 1;
  if (v !== player || racha) {
    const lean = rider.children.map((limb) => limb.rotation.z);
    const chassis = v.model.chassis;
    const victim = casualties.add(thrown, velocity.length() * (sliding ? 0.5 : 1), shirtOf(rider));
    const driver = driverOf(v);
    if (driver) {
      victim.waitsToStop = true;
      victim.remount = {
        driver,
        sit: () => {
          // The step after this one bends them to the saddle and the bars again (poseRider).
          rider.children.forEach((limb, n) => limb.rotation.set(limb.rotation.x, 0, lean[n]!));
          rider.rotation.set(0, 0, 0);
          chassis.add(rider);
          v.model.rider = rider;
        },
      };
    }
    if (v === player) witness = 5 + Math.random() * 4;
    return;
  }
  // The officer, in boots and a helmet: laid down sliding he gets up from almost anything; thrown,
  // only from a slow fall. Hurt badly, somebody passing calls the ambulance.
  const bad = Math.hypot(velocity.x, velocity.z) > (sliding ? 32 : 17);
  thrownOfficer = casualties.add(thrown, velocity.length(), shirtOf(rider), bad);
  if (bad) witness = 5 + Math.random() * 4;
  else {
    thrownOfficer.waitsToStop = true;
    thrownOfficer.timer = 3;
  }
}

/** Riders of the traffic back on their feet, on the way to their motorcycle or standing it up (owner, 22/12). */
let remounting: { walker: Walker; driver: Driver; sit: () => void }[] = [];

/** Their motorcycle still goes, and nobody else has a say in it: the police, the tow truck, a race, a call. */
function canRemount(driver: Driver): boolean {
  if (!driver.vehicle.fall || driver.vehicle.unfit || driver.aboard || !traffic.includes(driver)) return false;
  if (racha || aftermath.running || towTruck?.tow?.target === driver) return false;
  return !(driver.held || driver.stop || driver.racer || driver.chase || driver.call || driver.street || driver === smuggler);
}

function toVerge(walker: Walker): void {
  const place = track.locate(walker.x, walker.z, player.trackIndex);
  const side = place.lateral >= 0 ? 1 : -1;
  walker.target = track.offset(place.index, side * (layout.edge(place.index, side) + 4.5 + Math.random() * 2));
}

function remountRiders(dt: number): void {
  remounting = remounting.filter((one) => {
    const { walker, driver } = one;
    if (walker.down || !walkers.includes(walker)) return false;
    if (!canRemount(driver)) {
      toVerge(walker);
      return false;
    }
    const v = driver.vehicle;
    const gap = Math.hypot(v.x - walker.x, v.z - walker.z);
    if (v.fall?.raised === null) {
      walker.target = { x: v.x, z: v.z };
      if (gap > v.halfLength + 0.8 || v.speed > 0.5) return true;
    }
    walker.target = null;
    walker.heading = Math.atan2(v.x - walker.x, v.z - walker.z);
    const up = v.raise(dt, RAISE * 1.3);
    // Turned to the way they were going as it comes up.
    const turn = track.heading(v.trackIndex) + (driver.direction < 0 ? Math.PI : 0) - v.heading;
    v.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * (up ? 1 : Math.min(1, dt * 2.5));
    if (!up) return true;
    walker.figure.removeFromParent();
    walker.shadow.removeFromParent();
    walkers = walkers.filter((other) => other !== walker);
    one.sit();
    driver.aboard = true;
    driver.still = 0;
    return false;
  });
}

/** The player, thrown off a motorcycle and on the ground, until he gets up (owner, 22/12). */
let thrownOfficer: Victim | null = null;
/** Seconds to stand a motorcycle up. */
const RAISE = 1.8;

/** Back on his feet, by the motorcycle or some way from it. */
function officerRises(at: THREE.Vector3): void {
  thrownOfficer = null;
  playerAboard = true;
  belted = false;
  witness = 0;
  onFoot = new Walker(at.x, at.z, Math.atan2(player.x - at.x, player.z - at.z), UNIFORM, { seed: `${me.rank} ${me.name}` });
  onFoot.pace = 1.45;
  onFoot.height = player.height;
  scene.add(onFoot.figure, onFoot.shadow);
  note(player.unfit ? `Você levantou, mas ${UNFIT[player.unfit]}. Chame o guincho pelo rádio (R).` : 'Você levantou. Vá até a moto e aperte F para erguer e seguir.');
}

const UNFIT = { fire: 'a moto está pegando fogo', wheel: 'a moto perdeu uma roda', engine: 'o motor da moto morreu', fuel: 'o tanque da moto secou' } as const;

/** F beside a motorcycle lying on the road: he takes hold of it (raising), unless it is past riding. */
function liftBike(bike: Vehicle): void {
  if (bike.unfit) return void note(`Não dá para seguir: ${UNFIT[bike.unfit]}. Chame o guincho pelo rádio (R).`);
  if (bike.speed > 0.5 || !bike.fall) return;
  holster();
  bike.raise(0, RAISE);
}

function raising(): boolean {
  return !!onFoot && !!player.fall && player.fall.raised !== null;
}

/** Stood up, he gets on and it goes on as it is: parts missing, slower with a hurt engine, pulling to a side. */
function raiseBike(dt: number): void {
  if (!raising() || !player.raise(dt, RAISE)) return;
  board();
  note('Moto de pé. Ela segue do jeito que ficou: vá com calma.');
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
  for (const v of vehicles) {
    v.step(dt, track);
    if (v.fell && v.model.rider) loseRider(v, v.fell);
  }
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
      if (piece.from?.source === v && debris.time < piece.from.until) continue;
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
  if (onFoot || !playerAboard || player.speed > 2 || watching()) return;
  belted = false;
  const door = doorOf(player);
  // The PRB's khaki uniform.
  onFoot = new Walker(door.x, door.z, player.heading + Math.PI / 2, UNIFORM, { seed: `${me.rank} ${me.name}` });
  // The officer is fit and in a hurry: brisker than the people on the road.
  onFoot.pace = 1.45;
  onFoot.height = player.height;
  scene.add(onFoot.figure, onFoot.shadow);
}

function getIn(): void {
  if (!onFoot || onFoot.down) return;
  if (riding || raising()) return;
  if (carGone && rideTow()) return;
  if (carGone) return void note('A viatura está no guincho.');
  // The other car, when its door is the nearer one.
  if (!checkpoint && !closure) {
    const mine = doorOf(player);
    let best: Vehicle | null = null;
    let bestGap = Math.min(3.2, Math.hypot(onFoot.x - mine.x, onFoot.z - mine.z));
    for (const car of parked) {
      if (car.rolledOver && (!car.fall || car.unfit)) continue;
      const other = doorOf(car);
      const near = Math.hypot(onFoot.x - other.x, onFoot.z - other.z);
      if (near <= bestGap) {
        best = car;
        bestGap = near;
      }
    }
    if (best) swapCar(best);
  }
  if (player.fall) {
    if (Math.hypot(onFoot.x - player.x, onFoot.z - player.z) < 3.2) liftBike(player);
    return;
  }
  const door = doorOf(player);
  if (Math.hypot(onFoot.x - door.x, onFoot.z - door.z) > 3.2 || player.rolledOver) return;
  board();
}

/** The officer on foot takes his place in the player's vehicle. */
function board(): void {
  if (!onFoot) return;
  holster();
  onFoot.crouch = false;
  onFoot.figure.removeFromParent();
  onFoot.shadow.removeFromParent();
  onFoot = null;
  mountOfficer(player.model, { seed: `${me.rank} ${me.name}` });
}

/** A hit person becomes a thrown body: a victim, like an ejection. */
function knockDown(person: Walker, v: Vehicle): void {
  person.down = true;
  person.shadow.removeFromParent();
  const velocity = new THREE.Vector3(v.vx * 0.9, 3 + v.speed * 0.12, v.vz * 0.9);
  casualties.add(debris.launch(person.figure, velocity, 0.32, 70, true), v.speed, shirtOf(person.figure));
  victims += 1;
}

/**
 * On foot among cars: straight to the goal, or to the corner of the first car in between that
 * makes the shortest way round.
 */
function roundCars(from: { x: number; z: number }, goal: { x: number; z: number }): { x: number; z: number } {
  let best = goal;
  let first = Infinity;
  for (const v of allVehicles()) {
    if (v.speed > 1.5 || Math.hypot(v.x - from.x, v.z - from.z) > 25) continue;
    const [sin, cos] = [Math.sin(v.heading), Math.cos(v.heading)];
    const local = (p: { x: number; z: number }): [number, number] => [(p.x - v.x) * cos - (p.z - v.z) * sin, (p.x - v.x) * sin + (p.z - v.z) * cos];
    /** How far along a line it enters the car's outline (0..1), or null when it goes clear. */
    const enters = (a: [number, number], b: [number, number], room: number): number | null => {
      let [t0, t1] = [0, 1];
      for (const [k, half] of [[0, v.halfWidth + room], [1, v.halfLength + room]] as const) {
        const d = b[k] - a[k];
        if (Math.abs(d) < 1e-6) {
          if (Math.abs(a[k]) > half) return null;
          continue;
        }
        const [u, w] = [(-half - a[k]) / d, (half - a[k]) / d];
        t0 = Math.max(t0, Math.min(u, w));
        t1 = Math.min(t1, Math.max(u, w));
      }
      return t0 < t1 ? t0 : null;
    };
    const [a, b] = [local(from), local(goal)];
    const at = enters(a, b, 0.32);
    if (at === null || at >= first) continue;
    let shortest = Infinity;
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const c: [number, number] = [x * (v.halfWidth + 0.8), z * (v.halfLength + 0.8)];
        const near = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (near < 0.45 || enters(a, c, 0.25) !== null) continue;
        const length = near + Math.hypot(b[0] - c[0], b[1] - c[1]) + (enters(c, b, 0.25) !== null ? v.halfWidth * 2 : 0);
        if (length >= shortest) continue;
        shortest = length;
        best = { x: v.x + c[0] * cos + c[1] * sin, z: v.z - c[0] * sin + c[1] * cos };
        first = at;
      }
  }
  return best;
}

function people(dt: number): void {
  aiding = null;
  for (const person of [onFoot, ...walkers]) if (person) person.height = track.onRamp.near(person.x, person.z, RAMP_HALF + 0.6, person.height)?.height ?? 0;
  if (onFoot && !onFoot.down) {
    raiseBike(dt);
  }
  if (onFoot && !onFoot.down) {
    // First aid: hold E beside a casualty; the officer kneels there and does not walk.
    const near = casualties.nearestNeedingAid(onFoot.x, onFoot.z, 1.9);
    if (raising()) {
      onFoot.heading = Math.atan2(player.x - onFoot.x, player.z - onFoot.z);
      onFoot.move(dt, 0, 0, false);
    } else if (near && down('KeyE')) {
      aiding = near;
      onFoot.move(dt, 0, 0, false);
      if (casualties.giveAid(near, dt * knack(me.skills.calma, 0.08))) {
        note(me.kit.radio && handsetSignal() > 0 ? 'Vítima estabilizada. Chame a ambulância pelo HT (R).' : 'Vítima estabilizada. Chame a ambulância pelo rádio.');
        practise(me, 'calma', 0.12);
      }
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
      const may = sedeConfine(was, base.confine(was, onFoot));
      if (may.x !== onFoot.x || may.z !== onFoot.z) {
        onFoot.x = may.x;
        onFoot.z = may.z;
        onFoot.figure.position.x = may.x;
        onFoot.figure.position.z = may.z;
        const shut = doorHint > 0 ? null : doorAt(may.x, may.z, 0.75);
        if (shut && !shut.open && !shut.passable) {
          doorHint = 6;
          note('Porta fechada. E abre e fecha.');
        }
      }
    }
  }
  // Light casualties get up and walk off the road.
  for (const victim of casualties.update(dt, view.camera, innerWidth, innerHeight)) {
    const at = victim.figure.position;
    if (victim === thrownOfficer && !playerAboard) {
      officerRises(at);
      continue;
    }
    const walker = new Walker(at.x, at.z, 0, victim.shirt);
    walkers.push(walker);
    scene.add(walker.figure, walker.shadow);
    const driver = victim.remount?.driver as Driver | undefined;
    if (driver && canRemount(driver)) remounting.push({ walker, driver, sit: victim.remount!.sit });
    else toVerge(walker);
  }
  remountRiders(dt);
  // A driver stuck in a wreck climbs out once it stops (at once if it burns) and walks to the verge.
  for (const driver of traffic) {
    const v = driver.vehicle;
    if (!driver.aboard || !v.wrecked || v.rolledOver) continue;
    driver.still = v.speed < 0.6 || (v.burning && v.speed < 3) ? driver.still + dt : 0;
    if (driver.still < (v.burning ? 0.3 : 1.2)) continue;
    driver.aboard = false;
    const door = doorOf(v);
    const walker = new Walker(door.x, door.z, v.heading + Math.PI / 2, driver.chase ? UNIFORM : driver.racer ? RACHA_BLUE : (SHIRTS[walkers.length % SHIRTS.length] ?? '#f2d24a'));
    const at = track.locate(door.x, door.z, v.trackIndex);
    const side = at.lateral >= 0 ? 1 : -1;
    walker.target = track.offset(at.index + (v.burning ? 0 : 3), side * (layout.edge(at.index, side) + 4.5 + Math.random() * 2));
    if (driver.racer) aftermath.suspect(walker);
    if (driver.chase && aftermath.running) aftermath.adopt(walker, driver);
    walkers.push(walker);
    scene.add(walker.figure, walker.shadow);
  }
  for (const walker of walkers) {
    if (walker.down || walker.scripted) continue;
    const fleeing = traffic.some((d) => d.vehicle.burning && Math.hypot(d.vehicle.x - walker.x, d.vehicle.z - walker.z) < 8);
    const goal = aftermath.running ? walker.target : null;
    if (goal) walker.target = roundCars(walker, goal);
    const corner = goal && walker.target !== goal;
    walker.follow(dt, fleeing || walker.hurry);
    if (corner) walker.target = goal;
  }
  // Vehicles against people: a push at walking pace, a victim above it.
  for (const person of [onFoot, ...walkers]) {
    if (!person || person.down) continue;
    for (const v of allVehicles()) {
      // The works' own people and vans mind each other (game/works.ts).
      if ((person.scripted || works.gentle) && works.vehicles.includes(v)) continue;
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
  const { beacons: lamps } = player.model;
  // The fast pattern takes 0.6 s; the slow one is the same at half the pace.
  const cycle = (sirenTime % (sirenFast ? 0.6 : 1.2)) / (sirenFast ? 1 : 2);
  const redOn = siren && (cycle < 0.08 || (cycle > 0.14 && cycle < 0.22));
  const blueOn = siren && ((cycle > 0.3 && cycle < 0.38) || (cycle > 0.44 && cycle < 0.52));
  // Red and blue in turn: the bar's two halves, and the motorcycle's front lamps after its mast.
  lamps.forEach((lamp, n) => (lamp.material as THREE.MeshBasicMaterial).color.set(n % 2 ? (blueOn ? '#3a6aff' : '#101a4a') : redOn ? '#ff3020' : '#5a1410'));
  sirenLight.intensity = (redOn || blueOn) && lamps.length ? 14 : 0;
  sirenLight.color.set(redOn ? '#ff2a1a' : '#2a5aff');
}

// --- skid marks, smoke, dust, fire, sparks

const lastMark = new Map<string, { x: number; z: number }>();

function wheelGround(v: Vehicle, index: number): { x: number; z: number } {
  const sin = Math.sin(v.heading);
  const cos = Math.cos(v.heading);
  const along = index < 2 ? v.model.axleFront : v.model.axleRear;
  const across = (index % 2 === 0 ? -1 : 1) * (v.ride ? 0 : v.halfWidth * 0.9);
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
  if ((sparks && Math.random() < (v.ride ? 0.005 : 0.05)) || (nearFire && Math.random() < dt * 0.5)) v.burning = true;
}

function visuals(dt: number, frameIndex: number): void {
  allVehicles().forEach((v, vehicleIndex) => {
    if (v.rolledOver && !v.ride) rollDamage(v);
    tumbleDamage(v);
    // The road files a sliding motorcycle down: the mirrors first, then whatever sticks out.
    if (v.fall && !v.fall.flying && v.speed > 5 && Math.random() < dt * 1.6) grind(v, 1 + v.speed * 0.13);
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
    if (v.health < 0.5 && Math.random() < (0.5 - v.health) * (v.burning ? 0.5 : v.doused ? 0.12 : 0.9)) {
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

// --- the campaign's first act (game/act1.ts; owner, 21/12): the captain meets the sergeant at the
// gate on the first day and walks him to his desk; from then on he gives the orders by radio

/** The act running, or null (free play, the second act). */
let act: Act1 | null = null;
const ordersPanel = new OrdersPanel();
/** Counted for the orders, on top of what the tally and the calls keep. */
const seen = { saluted: 0, scheduleSeen: 0, kitSeen: 0, handsetUsed: 0, passed: 0, closedBreakdowns: 0, closedAccidents: 0, typed: 0 };
let escorted = false;
let letterRead = false;

/** The captain in person: at the gate, leading the way, or by the desk. */
let captain: { walker: Walker; way: { x: number; z: number }[]; leading: boolean; called: number } | null = null;
/** In the post's frame (sedeAt): where he waits, and the way in to the sergeant's room. */
const GATE = { along: 1.2, out: 9 };
const BY_DESK = { along: 4.4, out: 24.6 };
const WAY_IN = [{ along: 0, out: 14 }, { along: 0, out: 19.4 }, { along: 0, out: 22.3 }, { along: 4.2, out: 22.3 }, BY_DESK];

/** A cone over whatever the order in hand is about. */
const goalMark = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 4).rotateX(Math.PI), onLand(new THREE.MeshBasicMaterial({ color: '#5dff7e', fog: false })));
goalMark.visible = false;
scene.add(goalMark);

function captainSays(lines: string[], byRadio = !captain): void {
  if (byRadio) radioLine = `Capitão: ${lines[lines.length - 1]}`;
  talk.say({ name: CAPTAIN, seed: CAPTAIN, shirt: UNIFORM, radio: byRadio }, lines, true);
}

function bringCaptain(at: { along: number; out: number }): void {
  sendCaptainAway();
  const spot = sedeAt(at.along, at.out);
  const walker = new Walker(spot.x, spot.z, base.facingRoad, UNIFORM, { seed: CAPTAIN });
  walker.pace = 1.25;
  walkers.push(walker);
  scene.add(walker.figure, walker.shadow);
  captain = { walker, way: [], leading: false, called: 0 };
}

function sendCaptainAway(): void {
  if (!captain) return;
  const { walker } = captain;
  if (!walker.down) {
    walker.figure.removeFromParent();
    walker.shadow.removeFromParent();
    walkers = walkers.filter((other) => other !== walker);
  }
  captain = null;
}

function captainNear(x: number, z: number, reach: number): boolean {
  return !!captain && !captain.walker.down && Math.hypot(captain.walker.x - x, captain.walker.z - z) < reach;
}

/** E beside the captain. */
function salute(): boolean {
  if (!act || !onFoot || !captainNear(onFoot.x, onFoot.z, 2.6)) return false;
  if (act.order?.goal === 'captain') {
    if (act.order.id !== 'follow') seen.saluted += 1;
  } else captainSays([act.order ? `A ordem é esta: ${act.order.text.toLowerCase()}.` : 'Por hoje está bom, sargento.']);
  return true;
}

function facts(): Facts {
  const v = player;
  const home = Math.hypot(v.x - base.centre.x, v.z - base.centre.z) < 45;
  return {
    ...seen,
    day: campaignDay,
    night: nightShift,
    escorted,
    pendingReports: reports.filter((one) => !one.typed).length,
    onNights: patrols.filter((patrol) => turnOf(patrol.officer) === 'NOITE').length,
    aboard: !onFoot && playerAboard && v.model.kind === 'patrol',
    belted,
    ignition: v.ignition,
    fuel: v.fuel / v.tank,
    intact: !v.wrecked && !v.burning && !v.rolledOver && v.model.parts.every((part) => part.hp > 0),
    carAtPost: v.model.kind === 'patrol' && home && v.speed < 0.5 && !carGone,
    stops: tally.stops,
    bribes: tally.bribes,
    checkpoint: !!checkpoint && !checkpoint.packing,
    reputation: reputation.superintendencia,
    letterRead,
  };
}

/** An order begins: the captain says it, and whatever it needs is put in place. */
function beginOrder(order: Order): void {
  if (order.id === 'salute' || order.id === 'visit') bringCaptain(GATE);
  if (order.id === 'follow' && captain) Object.assign(captain, { leading: true, way: WAY_IN.map(({ along, out }) => sedeAt(along, out)) });
  if (order.needsReport && !reports.some((one) => !one.typed)) {
    // Yesterday's patrol always leaves one: a breakdown on its road.
    const patrol = patrols[0]!;
    fileReport('pane', Math.round(patrol.index), patrol.officer, 'nenhuma');
  }
  if (order.call && !call) callTimer = 14;
  // At the gate he calls out; before the last talk he is at the gate, and calls by radio.
  captainSays(order.say, order.id === 'visit' || !captain);
}

function takeTurn(turn: ActTurn): void {
  if (!turn) return;
  if (turn.kind === 'order') beginOrder(turn.order);
  else captainSays(turn.day.end);
  saveGame();
}

/** The captain on his feet: waits for the sergeant to catch up at every corner, and looks at him. */
function captainWalks(dt: number): void {
  if (!captain || !act) return;
  const { walker } = captain;
  if (walker.down) {
    // Run over on the first day: the rest of it by radio.
    captain = null;
    if (act.order?.goal === 'captain') {
      if (act.order.id === 'follow') escorted = true;
      else seen.saluted += 1;
      escorted ||= act.chapter === 0;
      captainSays(['Fui só derrubado, sargento. Vou me cuidar. O senhor siga para a mesa, eu falo pelo rádio.']);
    }
    return;
  }
  const who = onFoot ?? player;
  const gap = Math.hypot(who.x - walker.x, who.z - walker.z);
  if (captain.leading && !walker.target) {
    if (gap < 5.5) {
      captain.called = 0;
      const next = captain.way.shift();
      if (next) walker.target = next;
      else {
        captain.leading = false;
        escorted = true;
      }
    } else {
      captain.called += dt;
      if (captain.called > 9) {
        captain.called = 0;
        if (!talk.open) captainSays(['Por aqui, sargento.']);
      }
    }
  }
  if (!walker.target) {
    const turn = Math.atan2(who.x - walker.x, who.z - walker.z) - walker.heading;
    walker.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 4);
  }
}

function goalSpot(goal: Goal | undefined): { x: number; z: number; y: number } | null {
  if (goal === 'captain') return captain && { x: captain.walker.x, z: captain.walker.z, y: 2.6 };
  if (goal === 'desk') return { ...pcSpot(), y: 2 };
  if (goal === 'mechanic') return { ...base.spot(11, 5.6), y: 2.6 };
  if (goal === 'patrol' && onFoot && !carGone) return { x: player.x, z: player.z, y: player.model.roof + 1 };
  return null;
}

function actTick(dt: number): void {
  if (!act) return;
  captainWalks(dt);
  takeTurn(act.update(facts()));
  const spot = goalSpot(act.order?.goal);
  goalMark.visible = !!spot;
  if (spot) goalMark.position.set(spot.x, spot.y + Math.sin(clockTime * 4) * 0.12, spot.z);
  goalMark.rotation.y = clockTime * 2;
}

function drawOrders(): void {
  const closing = act?.mayClose(nightShift) && !(act.last && !act.order) ? 'Encerre o expediente: PC, opção 7' : '';
  const covered = menu.open || papersOpen || shiftReport.open || mapOpen || postOpen || fichario.open || kitScreen.open || base.building || keysPanel.classList.contains('open');
  ordersPanel.render(covered ? null : act ? daySheet(act, campaignDay, closing) : commandSheet());
}

/** The schedule decides who is out (the campaign's acts): a patrol off its shift stays home and rests. */
function offDuty(patrol: Patrol): boolean {
  if (cases?.absent(patrol.officer.unit, campaignDay)) return true;
  return (!!act || !!act2) && turnOf(patrol.officer) !== (nightShift ? 'NOITE' : 'DIA');
}

/** The patrols' work left when the hours are skipped: seen through, with its report on the desk. */
function settleJobs(): void {
  for (const patrol of patrols) if (patrol.job) closeJob(patrol, patrol.job, false);
}

/** The PC's option 7: the shift ends now. With orders still open, it asks first. */
function pcClose(sure = false): void {
  if (!act && !act2) return;
  if (!sure && act && !act.mayClose(nightShift)) {
    terminal.show({
      lines: ['ENCERRAR O EXPEDIENTE', '', 'HA ORDEM DO DIA SEM CUMPRIR:', '', `  ${plain(act.order!.text)}`, '', 'ELA FICA PARA AMANHA, E O CAPITAO ANOTA.', '', '1 ENCERRA ASSIM MESMO     0 VOLTA'],
      keys: { '1': () => pcClose(true), '0': back, Escape: back },
    });
    return;
  }
  terminal.wait(
    () => {
      terminal.close();
      const left = Math.max(0, shiftLeft);
      for (const officer of [me, ...patrols.filter((patrol) => !offDuty(patrol)).map((patrol) => patrol.officer)]) officer.fatigue = Math.min(1, officer.fatigue + left / 12);
      settleJobs();
      if (call?.phase === 'offered') call = null;
      sky.hour = nightShift ? 6 : 18;
      lastHour = sky.hour;
      shiftLeft = 0;
      endShift();
    },
    900,
    false,
  );
}

/** Home after the day: the night goes by without the sergeant, who is back at six. */
function goHome(): void {
  nightShift = true;
  settleJobs();
  sky.hour = 6;
  for (const patrol of patrols) if (turnOf(patrol.officer) === 'NOITE') patrol.officer.fatigue = Math.min(1, patrol.officer.fatigue + 0.6);
  backToPost();
  startShift();
}

/** The sergeant himself again, on foot by the garage, with patrol 01 in its bay. */
function backToPost(): void {
  if (checkpoint) toggleCheckpoint();
  if (closure) toggleClosure();
  if (call) {
    if (call.driver) call.driver.call = call.driver.breakdown = false;
    call = null;
  }
  const mine = patrols.find((patrol) => patrol.officer.unit === '01');
  if (mine) [me, mine.officer] = [mine.officer, me];
  if (carGone || riding || player.model.kind !== 'patrol') return;
  if (onFoot) {
    holster();
    onFoot.figure.removeFromParent();
    onFoot.shadow.removeFromParent();
    onFoot = null;
  }
  if (player.wrecked || player.burning || player.rolledOver) {
    // Fetched and mended overnight, on the post's budget.
    const fuel = player.fuel;
    player.model.root.removeFromParent();
    player = rebuilt(player);
    player.fuel = fuel;
    scene.add(player.model.root);
    sirenLight.removeFromParent();
    headlight.removeFromParent();
    headlight.target.removeFromParent();
    player.model.chassis.add(sirenLight, headlight, headlight.target);
    base.budget = Math.max(0, base.budget - 20);
  }
  siren = sirenFast = belted = false;
  playerIndicator = null;
  playerAboard = true;
  if (act2 && !inGarage()) yardStart();
  else {
    parkInBay(player, 0);
    player.ignition = false;
    startOnFoot();
  }
  stream.update(player.x, player.z, true);
  view.settle(player.heading);
}

/** The superintendency's letter: the promotion, and the way into the second act. */
function pcLetter(): void {
  letterRead = true;
  terminal.show({
    lines: [
      'DE:   SUPERINTENDENCIA DA PRB',
      `PARA: ${plain(`${me.rank} ${me.name}`)}`,
      '',
      reputation.superintendencia >= GOOD_NAME ? 'PELOS BONS SERVICOS PRESTADOS NO POSTO, O SENHOR ESTA' : 'POR FALTA DE OUTRO NOME, E COM RESSALVAS, O SENHOR ESTA',
      'PROMOVIDO A 2o SARGENTO E DESIGNADO PARA A CHEFIA DE UM',
      'POSTO NOVO, NO KM 15 DA RE-34.',
      '',
      'POR ENQUANTO E UM TERRENO, UMA GUARITA DE MADEIRA E UM',
      'RADIO. A OBRA FICA POR SUA CONTA.',
      '',
      '1 ASSUMIR O COMANDO       0 AINDA NAO',
    ],
    keys: { '1': () => terminal.wait(promote, 1500, false), '0': back, Escape: back },
  });
}

/** The second act: the same people and name, an empty lot with the wooden booth. */
function promote(): void {
  act = null;
  sendCaptainAway();
  reports.length = 0;
  wreckerOwned = false;
  campaignDay += 1;
  nightShift = false;
  shiftLeft = 12;
  sky.hour = 6;
  saveGame({ budget: 600, layout: POST_LAYOUT, rooms: [], doors: [] });
  wiped = true;
  sessionStorage.setItem('tresvias.skipTitle', '1');
  sessionStorage.setItem('tresvias.promoted', '1');
  // Without the address's switches: ?ato=1 would open the first act again.
  location.assign(location.pathname);
}

/** The campaign's player is a sergeant; the crew's first is a soldier in free play. */
function rankMe(): void {
  const mine = [me, ...patrols.map((patrol) => patrol.officer)].find((officer) => officer.unit === '01');
  if (mine && gameMode === 'campanha') promoteTo(mine, 'Sgt.');
}

/** The rank is part of the name on the file, and a file starts from its name (firstSkills). */
function promoteTo(officer: Officer, rank: string): void {
  if (officer.rank === rank) return;
  officer.rank = rank;
  officer.skills = firstSkills(`${rank} ${officer.name}`);
}

/** The act as it stands when the page opens: a new one at the gate, a saved one where it was. */
function openAct(): void {
  if (!act) return;
  if (act.order?.id === 'follow') act.step -= 1;
  const id = act.order?.id;
  if (id === 'schedule' || (id === 'radio' && act.chapter === 0)) bringCaptain(BY_DESK);
  if (id === 'salute' && onFoot) {
    const at = sedeAt(-1.5, 3.4);
    Object.assign(onFoot, { x: at.x, z: at.z, heading: base.facingRoad + Math.PI });
    view.settle(base.facingRoad + Math.PI);
  }
}

// --- the campaign's second act (game/act2.ts, game/cases.ts; owner, 21/12): the post at km 15 raised
// from an empty lot, and the cases that run for weeks beside it

/** The act running, or null (free play, the first act). */
let act2: Act2 | null = null;
let cases: Cases | null = null;
/** Warnings written on people's files since the act began, by name. */
const warned = new Map<string, number>();

function openCommand(start: number): void {
  act2 = new Act2(start);
  cases = new Cases(start);
}

function postFacts(): PostFacts {
  return {
    sede: act2?.sede ?? false,
    sedeUnder: works.progress('sede', SEDE_SITE.i, SEDE_SITE.j),
    room: (kind) => base.count(kind as RoomKind) > 0,
    items: (kind) => base.items(kind as ItemKind),
  };
}

function soldier(): Officer | undefined {
  return crewNow().find((officer) => officer.unit === SOLDIER);
}

function caseFacts(): CaseFacts {
  const v = player;
  return {
    day: campaignDay,
    night: nightShift,
    hour: sky.hour,
    budget: base.budget,
    sede: act2?.sede ?? false,
    beds: base.items('beliche') > 0,
    mess: base.items('fogao') > 0 && base.items('mesa') > 0,
    pound: base.count('patio') > 0,
    pending: reports.filter((one) => !one.typed).length,
    carIntact: !v.wrecked && !v.burning && !v.rolledOver && v.model.parts.every((part) => part.hp > 0),
    onNights: patrols.filter((patrol) => !patrol.out && turnOf(patrol.officer) === 'NOITE').map((patrol) => patrol.officer.unit),
    morale: soldier()?.morale ?? 0.5,
  };
}

const VOICES: Record<Voice, () => Speaker> = {
  central: () => ({ name: 'Central', seed: 'Central · Op. Marlene', shirt: '#dfe4ea', radio: true }),
  capitao: () => ({ name: CAPTAIN, seed: CAPTAIN, shirt: UNIFORM, radio: true }),
  superintendente: () => ({ name: 'Superint. Valadares', seed: 'Superint. Valadares', shirt: '#3a3f4a', radio: true }),
  soldado: () => ({ name: 'Sd. Moraes', seed: 'Sd. Moraes', shirt: UNIFORM, radio: true }),
  cabo: () => ({ name: 'Cb. Teodoro', seed: 'Cb. Teodoro', shirt: UNIFORM, radio: true }),
  motorista: () => ({ name: 'Motorista do baú', seed: 'motorista do baú azul', shirt: '#7a4a3a', radio: false }),
  anonimo: () => ({ name: 'Telefone da guarita', seed: 'voz ao telefone', shirt: '#4a4a48', radio: true }),
};

/** What a case brings: said aloud, and its weight on the money, the names and the people. */
function applyNews(news: News[]): void {
  if (!news.length) return;
  for (const { voice, lines, effects } of news) {
    const speaker = VOICES[voice]();
    if (speaker.radio) radioLine = `${speaker.name}: ${lines[lines.length - 1]}`;
    talk.say(speaker, lines, true);
    if (!effects) continue;
    if (effects.budget) base.budget = Math.max(0, base.budget + effects.budget);
    for (const key of ['superintendencia', 'populacao', 'equipe'] as const) reputation[key] = Math.max(0, Math.min(100, reputation[key] + (effects[key] ?? 0)));
    const one = soldier();
    if (!one) continue;
    one.morale = Math.max(0, Math.min(1, one.morale + (effects.morale ?? 0)));
    one.conduct = Math.max(-1, Math.min(1, one.conduct + (effects.conduct ?? 0)));
    if (effects.warning) {
      const name = `${one.rank} ${one.name}`;
      warned.set(name, (warned.get(name) ?? 0) + 1);
    }
  }
  saveGame();
}

/** Before there is a headquarters there is nothing else to build. */
function sedeFirst(): boolean {
  return !!act2 && !act2.sede && !works.progress('sede', SEDE_SITE.i, SEDE_SITE.j);
}

/** The masons hand over the headquarters: the finished post in place of the booth and the bare earth. */
function sedeRaised(): void {
  if (!act2) return;
  act2.sede = true;
  // Whatever stood on the ground it takes, or where its canopy comes, is moved to the yard.
  const covered = (p: { x: number; z: number }): boolean => {
    const at = sedeLocal(p.x, p.z);
    return Math.abs(at.along) < 10.5 && at.out > 14 && at.out < 30;
  };
  [player, ...parked].filter(covered).forEach((car, n) => {
    const at = sedeAt(8 - n * 7, 8.5);
    car.place(at.x, at.z, track.heading(policeAt(track)), 0);
  });
  if (onFoot && covered(onFoot)) Object.assign(onFoot, sedeAt(0, 12));
  stream.rebuildNear(base.centre.x, base.centre.z, 400);
  // The desk goes from the booth to the sergeant's room.
  pcDesk?.removeFromParent();
  pcDesk = null;
  placePc();
  lotReset();
  note('Mestre Tião: sede entregue, sargento! O micro já está na sua sala.');
}

/** The lot has no garage at first: the patrol in the open, the sergeant on foot beside it. */
function yardStart(): void {
  if (!act2 || inGarage() || switches.has('debug')) return;
  const at = sedeAt(9, 8.5);
  player.place(at.x, at.z, track.heading(policeAt(track)), 0);
  player.trackIndex = policeAt(track);
  player.ignition = false;
  if (!onFoot) {
    const by = sedeAt(4, 9.5);
    onFoot = new Walker(by.x, by.z, base.facingRoad + Math.PI, UNIFORM, { seed: `${me.rank} ${me.name}` });
    onFoot.pace = 1.45;
    scene.add(onFoot.figure, onFoot.shadow);
  }
  view.settle(base.facingRoad + Math.PI);
}

// The box truck of "A rota da madrugada": lights off, about three in the morning, past wherever the
// player is on the RE-34. Stopped, it is a stop like any other; followed without the giroflex, it
// gives away where it unloads.
let smuggler: Driver | null = null;
let smugglerLook = 0;
/** Seconds the player has kept behind it unnoticed. */
let tailed = 0;
const TAIL_TIME = 55;

function smugglerPapers(): Papers {
  let papers = makePapers('truck');
  for (let tries = 0; papers.issues.length && tries < 200; tries += 1) papers = makePapers('truck');
  return {
    ...papers,
    issues: ['cargo'],
    cargo: { invoice: 'caixas de peças', invoiceCount: 120, seen: 'caixas de uísque e videocassetes', seenCount: 340 },
    flee: 0,
    bribe: true,
    line: 'O acerto é por semana, chefe. Todo posto dessa estrada já entendeu.',
  };
}

function sendSmuggler(): void {
  const here = onFoot ?? player;
  const near = track.nearest(here.x, here.z);
  if (!near) return;
  const strand = track.strand(near.index);
  if (strand.code !== 'RE-34') return;
  // Out of the fog behind him, wherever the lane is free.
  const free = (index: number): boolean => {
    const at = track.offset(index, layout.home(index, 1));
    return index > strand.first + 60 && !allVehicles().some((other) => Math.hypot(other.x - at.x, other.z - at.z) < 28);
  };
  const index = [230, 200, 265, 300, 335].map((back) => near.index - back).find(free);
  if (index === undefined) return;
  const vehicle = new Vehicle(buildCar({ kind: 'truck', color: '#27457a' }), TRUCK);
  const { chassis, cargo } = vehicle.model;
  for (const crate of cargo) crate.removeFromParent();
  cargo.length = 0;
  const box = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.3, 5.1), ps1Material('#2f5590'));
  box.position.set(0, 2.36, -1.72);
  chassis.add(box);
  const at = track.offset(index, layout.home(index, 1));
  scene.add(vehicle.model.root);
  vehicle.place(at.x, at.z, track.heading(index), 17);
  vehicle.trackIndex = index;
  smuggler = { vehicle, direction: 1, cruise: 19, aboard: true, still: 0, waiting: false, road: strand.first, wear: 0, papers: smugglerPapers() };
  traffic.push(smuggler);
  tailed = 0;
}

function dropSmuggler(): void {
  if (!smuggler) return;
  const gone = smuggler;
  smuggler = null;
  gone.vehicle.model.root.removeFromParent();
  traffic = traffic.filter((other) => other !== gone);
}

/** The verdict at its window (approach). */
function smugglerStopped(how: 'held' | 'released' | 'bribe'): void {
  if (cases) applyNews(cases.stopped(campaignDay, how));
  if (how === 'held') smuggler = null;
}

function smuggling(dt: number): void {
  if (!cases) return;
  if (!smuggler) {
    smugglerLook -= dt;
    if (smugglerLook > 0) return;
    smugglerLook = 1;
    const due = nightShift && sky.hour >= TRUCK_HOURS[0] && sky.hour < TRUCK_HOURS[1];
    if (due && !cases.passed(campaignDay) && cases.passes(campaignDay, caseFacts())) sendSmuggler();
    return;
  }
  const v = smuggler.vehicle;
  if (!traffic.includes(smuggler)) {
    smuggler = null;
    return;
  }
  if (v.wrecked) {
    smuggler = null;
    note('O baú tombou: caixas de uísque pela pista.');
    applyNews(cases.stopped(campaignDay, 'held'));
    return;
  }
  const here = onFoot ?? player;
  const far = Math.hypot(v.x - here.x, v.z - here.z);
  if (far > GONE || (tailed > TAIL_TIME && far > 260)) return dropSmuggler();
  if (smuggler.stop) return;
  if (far < 60 && !cases.passed(campaignDay)) applyNews(cases.saw(campaignDay));
  if (tailed > TAIL_TIME) return;
  const behind = !onFoot && playerAboard && !siren && v.speed > 8 && player.speed > 8 && far > 14 && far < 200;
  if (behind) tailed += dt;
  if (tailed > TAIL_TIME) applyNews(cases.followed(campaignDay, radioPlace(track.along(v.trackIndex, 1200, 40))));
}

/** Each frame: a work finished brings the money for the next; the visit; the truck. */
function act2Tick(dt: number): void {
  if (!act2 || !cases) return;
  smuggling(dt);
  const step = act2.update(postFacts());
  if (step) applyNews([{ voice: 'superintendente', lines: [step.say], effects: { budget: step.grant, superintendencia: 3 } }]);
  applyNews(cases.tick(caseFacts()));
  if (!motoHere && act2.sede && base.count('garagem') > 0) {
    motoHere = true;
    const moto = new Vehicle(policeMotoModel(), POLICE_MOTO);
    parkAt(moto, 22);
    moto.ignition = false;
    applyNews([{ voice: 'superintendente', lines: ['Com garagem, o posto já pode ter motocicleta. Mandei uma Marimbondo 750 da PRB.', 'Está no pátio da frente. Ela não leva preso nem cone: para isso, o rádio chama uma viatura de apoio.'] }]);
  }
}

// --- the illegal race: two cars flat out down the RE-34 past wherever the player is, once a shift at
// most. The same racing the menu's racha has, seen from the other side of the law. In free play from
// the first shift; in the campaign once the sergeant has a post of his own to answer for.

let street: { cars: Driver[] } | null = null;
/** Hours into the shift that this one's race comes: drawn as it is first looked at; none left once it has. */
let streetAt: number | null = null;
let streetLook = 0;
/** Days into the second act before the first one. */
const STREET_FROM = 2;
const STREET_CARS = ['hatch', 'notch', 'beetle', 'sedan'] as const;
const STREET_COLOURS = ['#c23b2e', '#2a5aa8', '#e0b030', '#2f6b45', '#d8d2c2'];

function streetPapers(kind: VehicleKind): Papers {
  let papers = makePapers(kind);
  // Something on them always asks for the car to be held.
  for (let tries = 0; !required(papers).hold && tries < 300; tries += 1) papers = makePapers(kind);
  return { ...papers, flee: 0.7, line: papers.bribe ? papers.line : 'Racha? Que racha, chefe? A gente só estava com pressa.' };
}

function sendStreetRace(): boolean {
  const here = onFoot ?? player;
  const near = track.nearest(here.x, here.z);
  if (!near || near.beyond > 100) return false;
  const strand = track.strand(near.index);
  if (strand.code !== 'RE-34') return false;
  // Out of the fog behind the player, with road enough left ahead.
  const free = (index: number): boolean => {
    if (index < strand.first + 80 || index > strand.last - 2500) return false;
    const at = track.offset(index, layout.home(index, 1));
    return !allVehicles().some((other) => Math.hypot(other.x - at.x, other.z - at.z) < 40);
  };
  const index = [240, 270, 300, 340, 380].map((back) => near.index - back).find(free);
  if (index === undefined) return false;
  const kinds = [...STREET_CARS].sort(() => Math.random() - 0.5);
  const colours = [...STREET_COLOURS].sort(() => Math.random() - 0.5);
  const cars = [0, 1].map((n): Driver => {
    const kind = kinds[n]!;
    const vehicle = new Vehicle(buildCar({ kind, color: colours[n]! }), rachaSpec(kind));
    const two = layout.lanes(index, 1) > 1.9;
    const from = index - (two ? n * 3 : n * 16);
    const at = track.offset(from, layout.home(from, 1, two && n === 1));
    scene.add(vehicle.model.root);
    vehicle.place(at.x, at.z, track.heading(from), 26);
    vehicle.trackIndex = from;
    return { vehicle, direction: 1, cruise: 33 + n, aboard: true, still: 0, waiting: false, inner: two && n === 1, road: strand.first, wear: 0, call: true, street: 'racing', papers: streetPapers(kind) };
  });
  traffic.push(...cars);
  street = { cars };
  const text = `racha na ${strand.code}, dois carros, passando por ${radioPlace(near.index).replace(/^na [^,]+, /, 'volta do ')}. Giroflex ligado e mande encostar.`;
  if (!radioOpen()) return true;
  if (act2) talk.say(VOICES.central(), [`Atenção, viaturas: ${text}`], true);
  note(`Central: ${text}`, true);
  return true;
}

/** Off the road, without a word. */
function dropStreetRace(): void {
  if (!street) return;
  for (const driver of street.cars) {
    driver.call = false;
    driver.vehicle.model.root.visible = true;
    driver.cruise = 25;
    if (driver.street !== 'racing' && driver.street !== 'escaped') continue;
    driver.vehicle.model.root.removeFromParent();
    traffic = traffic.filter((other) => other !== driver);
  }
  street = null;
}

function streetRace(dt: number): void {
  if (racha) return;
  if (!street) {
    streetLook -= dt;
    if (streetLook > 0) return;
    streetLook = 2;
    const open = gameMode === 'livre' || (!!act2 && campaignDay >= act2.start + STREET_FROM);
    streetAt ??= 12 - shiftLeft + 0.6 + Math.random() * Math.min(5, shiftLeft * 0.6);
    if (!open || switches.has('debug') || 12 - shiftLeft < streetAt || (call && call.phase !== 'offered') || checkpoint || closure || smuggler) return;
    if (sendStreetRace()) streetAt = Infinity;
    return;
  }
  const here = onFoot ?? player;
  for (const driver of street.cars) {
    if (driver.street !== 'racing') continue;
    const v = driver.vehicle;
    if (!traffic.includes(driver) || driver.waiting) driver.street = 'escaped';
    else if (v.wrecked || !driver.aboard) driver.street = driver.held ? 'caught' : 'crashed';
    else if (!driver.stop && Math.hypot(v.x - here.x, v.z - here.z) > 600) driver.street = 'escaped';
  }
  if (street.cars.some((driver) => driver.street === 'racing')) return;
  const count = (what: Driver['street']): number => street!.cars.filter((driver) => driver.street === what).length;
  const [caught, crashed] = [count('caught'), count('crashed')];
  if (caught) {
    calls.done += 1;
    me.closed += 1;
    base.budget += 30 * caught;
    practise(me, 'volante', 0.1 * caught);
  }
  note(
    caught
      ? `Central: racha encerrado, ${caught > 1 ? 'os dois carros retidos' : 'um carro retido'}. Verba: +Cr$ ${30 * caught} mil.`
      : crashed
        ? 'Central: racha terminou em batida. Socorro e guincho no local.'
        : 'Central: os carros do racha sumiram. Fica para a próxima.',
    true,
  );
  dropStreetRace();
}

/** The clipboard in the second act: the work in hand, and the cases that wait on a word. */
function commandSheet(): OrderSheet | null {
  if (!act2 || !cases) return null;
  const { now, step } = act2;
  const under = postFacts().sedeUnder;
  const lines: OrderSheet['lines'] = [];
  const before = STEPS[step - 1];
  const next = STEPS[step + 1];
  if (before) lines.push({ text: before.text, state: 'done' });
  if (now) lines.push({ text: now.text, state: 'now', hint: now.id === 'sede' && under ? `${under} · pedreiros das 7h às 16h20` : now.hint });
  if (next) lines.push({ text: next.text, state: 'next' });
  const waiting = cases.waiting(caseFacts());
  if (waiting) lines.push({ text: waiting > 1 ? `${waiting} casos esperam a sua decisão` : 'Um caso espera a sua decisão', state: 'now', hint: 'PC → 8 Casos em aberto' });
  return lines.length ? { title: `POSTO DO KM 15 · DIA ${campaignDay}`, under: now ? 'Erguer o posto' : 'Posto completo', lines } : null;
}

/** Lines of the PC's width, the later ones indented. */
function wrapped(text: string, width: number, indent: number): string[] {
  const out = [''];
  for (const word of text.split(' ')) {
    if (out[out.length - 1]!.length + word.length + 1 > width) out.push(' '.repeat(indent));
    const line = out[out.length - 1]!;
    out[out.length - 1] = line.trim() ? `${line} ${word}` : line + word;
  }
  return out;
}

function pcCases(): void {
  if (!cases) return;
  const book = cases;
  const f = caseFacts();
  const list = book.list;
  const keys: Record<string, () => void> = { '0': back, Escape: back };
  list.forEach(({ id }, n) => (keys[String(n + 1)] = () => terminal.wait(() => pcCase(id))));
  terminal.show({
    lines: [
      'CASOS EM ABERTO',
      '',
      ...(list.length
        ? list.map(({ id, title, closed }, n) => ` ${n + 1}  ${row([plain(title), 24], [closed ? `FIM: ${closed}` : book.choices(id, f).length ? 'AGUARDA DECISAO' : 'EM ANDAMENTO', 26])}`)
        : ['  NENHUM CASO ABERTO.']),
      '',
      'TECLE O NUMERO DO CASO    0 VOLTA',
    ],
    keys,
  });
}

function pcCase(id: CaseId): void {
  if (!cases) return;
  const book = cases;
  const out = (): void => terminal.wait(pcCases, 300, false);
  const keys: Record<string, () => void> = { '0': out, Escape: out };
  const f = caseFacts();
  const log = book.log(id).flatMap(({ day, text }) => wrapped(`DIA ${String(day).padStart(2, '0')}  ${plain(text)}`, 60, 8));
  const list = id === 'inspecao' ? book.checklist(f) : null;
  const choices = book.choices(id, f);
  choices.forEach((choice, n) => {
    if (choice.no) return;
    keys[String(n + 1)] = () =>
      terminal.wait(
        () => {
          applyNews(choice.take());
          pcCase(id);
        },
        900,
        false,
      );
  });
  terminal.show({
    lines: [
      `CASO - ${plain(TITLES[id])}`,
      '',
      // The latest of it: the screen holds so many lines.
      ...log.slice(-(list ? 6 : 11)),
      '',
      ...(list ? [`VISITA NO DIA ${book.visitDay} (HOJE E DIA ${campaignDay}). SE FOSSE HOJE:`, ...list.map(([what, ok]) => ` ${ok ? '[X]' : '[ ]'} ${plain(what)}`), ''] : []),
      ...choices.map((choice, n) => ` ${n + 1}  ${choice.label}${choice.no ? ` (${choice.no})` : ''}`),
      ...(choices.length ? [''] : []),
      '0 VOLTA',
    ],
    keys,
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
/** The day whose orders the superintendency has already weighed. */
let ordersCounted = -1;

function dateOf(day: number): string {
  const when = new Date(TODAY.year, TODAY.month - 1, TODAY.day + day - 1);
  return `${String(when.getDate()).padStart(2, '0')}/${String(when.getMonth() + 1).padStart(2, '0')}/${when.getFullYear()}`;
}

function shiftClock(): void {
  const passed = (sky.hour - lastHour + 24) % 24;
  lastHour = sky.hour;
  // A racha has no shift to end: the report used to open over the race.
  if (racha) return;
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
  // The captain's orders weigh too: once a day, on the shift they were for.
  if (act && (!act.order || !act.mayClose(nightShift)) && ordersCounted !== act.chapter * 100 + campaignDay) {
    ordersCounted = act.chapter * 100 + campaignDay;
    const point = act.order ? -3 : 3;
    change.superintendencia += point;
    reputation.superintendencia = Math.max(0, Math.min(100, reputation.superintendencia + point));
    notes.push(act.order ? 'Ordem do dia incompleta: o que faltou fica para amanhã.' : 'Ordem do dia cumprida: o capitão elogiou.');
  }
  if (did.wrong) notes.push(`${did.wrong} auto${did.wrong > 1 ? 's' : ''} com erro: a superintendência anulou.`);
  if (did.victims) notes.push(`${did.victims} ${did.victims > 1 ? 'vítimas' : 'vítima'} na estrada neste turno.`);
  if (did.refused) notes.push(`${did.refused} ${did.refused > 1 ? 'chamados perdidos' : 'chamado perdido'}.`);
  if (worn) notes.push(`${worn} ${worn > 1 ? 'policiais exaustos' : 'policial exausto'} no fim do turno.`);
  notes.push(...lessons());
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
      // The desk job lets the sergeant go home, unless the order is for the night.
      other: (act || act2) && !night && !act?.order?.night ? { label: 'Ir para casa e voltar às 6h', act: goHome } : undefined,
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
  for (const officer of [me, ...patrols.map((patrol) => patrol.officer)]) Object.assign(officer, { fatigue: Math.max(0, officer.fatigue - rest), gained: noSkills() });
  atStart = shiftStart();
  lotChange(nightShift);
  dropStreetRace();
  streetAt = null;
  if (act && !nightShift) {
    if (act.chapter === 0) sendCaptainAway();
    const next = act.morning();
    if (next) escorted = letterRead = false;
    // Not walked to the desk yesterday: from the gate again.
    if (act.order?.id === 'follow') act.step -= 1;
    talk.clear();
    if (next || act.order) takeTurn(act.begin(facts()));
  }
  if (cases) {
    dropSmuggler();
    applyNews(cases.shift(caseFacts()));
  }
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
  crew: { name: string; fatigue: number; morale: number; conduct: number; skills: Skills; gained: Skills; kit: Kit }[];
  store: Store;
  post: PostSave;
  /** What the masons and the lorries still have to do there. */
  works?: WorksSave;
  /** Older saves have neither: the campaign, without the wrecker. */
  mode?: GameMode;
  wrecker?: boolean;
  /** The campaign's first act, while it lasts, and what its desk keeps. */
  act1?: Act1Save & { seen: typeof seen; letter: boolean };
  /** The second act: the works, the cases and the warnings given. */
  act2?: Act2Save & { cases: CasesSave; warned: [string, number][] };
  schedule?: [string, Duty][];
  reports?: Report[];
  fuel?: number;
}

/** `post`: another post than the one that stands (the promotion's empty lot). */
function saveGame(post?: PostSave): void {
  if (racha || switches.has('obras')) return;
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
    crew: [me, ...patrols.map((patrol) => patrol.officer)].map((officer) => ({ name: officer.name, fatigue: officer.fatigue, morale: officer.morale, conduct: officer.conduct, skills: officer.skills, gained: officer.gained, kit: officer.kit })),
    store,
    post: post ?? base.snapshot(),
    ...(post ? {} : { works: works.snapshot() }),
    mode: gameMode,
    wrecker: wreckerOwned,
    ...(gameMode === 'campanha' ? { schedule: [...schedule], reports, fuel: player.model.kind === 'patrol' ? player.fuel : undefined } : {}),
  };
  const kept = act?.snapshot();
  if (kept) save.act1 = { ...kept, seen: { ...seen }, letter: letterRead };
  if (act2 && cases) save.act2 = { ...act2.snapshot(), cases: cases.snapshot(), warned: [...warned] };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Private mode or full storage: the game goes on unsaved.
  }
}

/** A save gave everyone their equipment; without one, the game's start does. */
let outfitted = false;
function loadGame(): boolean {
  let save: GameSave;
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (!text) return false;
    save = JSON.parse(text) as GameSave;
    // From before the equipment (owner, 21/12: old saves need not be kept): a new game starts.
    if (save.version !== 1 || !save.store) return false;
  } catch {
    return false;
  }
  campaignDay = save.day;
  nightShift = save.night;
  gameMode = save.mode ?? 'campanha';
  act = null;
  if (gameMode === 'campanha' && save.act1) {
    act = new Act1();
    act.restore(save.act1);
    Object.assign(seen, save.act1.seen);
    letterRead = save.act1.letter;
  }
  act2 = cases = null;
  warned.clear();
  if (gameMode === 'campanha' && !act && secondAct) {
    openCommand(save.act2?.start ?? campaignDay);
    if (save.act2) {
      act2!.restore(save.act2);
      cases!.restore(save.act2.cases);
      for (const [name, count] of save.act2.warned) warned.set(name, count);
    }
  }
  schedule.clear();
  for (const [name, duty] of save.schedule ?? []) schedule.set(name, duty);
  if (save.reports) {
    reports.splice(0, reports.length, ...save.reports);
    reportNumber = Math.max(reportNumber, ...reports.map((one) => one.number));
  }
  if (save.fuel !== undefined) player.fuel = save.fuel;
  rankMe();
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
  outfitted = true;
  store = { ...save.store };
  for (const officer of [me, ...patrols.map((patrol) => patrol.officer)]) {
    const kept = save.crew.find((one) => one.name === officer.name);
    if (kept) Object.assign(officer, { fatigue: kept.fatigue, morale: kept.morale, conduct: kept.conduct, skills: { ...kept.skills }, gained: { ...kept.gained }, kit: { ...kept.kit } });
  }
  const kinds = ['hatch', 'sedan', 'suv', 'van'] as const;
  const colours = ['#8a2a22', '#d8d2c2', '#3a5a3a', '#5a5a62', '#c9a227'];
  // A free game saved with the old plan (garage and workshop behind the building) is laid out again.
  if (save.mode === 'livre' && (save.post.layout ?? 1) < POST_LAYOUT) base.budget = save.post.budget;
  else base.restore(save.post, () => buildCar({ kind: kinds[Math.floor(Math.random() * kinds.length)]!, color: colours[Math.floor(Math.random() * colours.length)]! }).root);
  works.restore(save.works, sky.hour);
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
  musicVolume = o.music;
  score?.setVolume(musicVolume);
  if (o.resolution !== internalHeight) {
    internalHeight = o.resolution;
    resize();
  }
  if (view.follows !== o.follow) view.toggleFollow();
  view.shakeScale = o.shake;
}
/** The racha's choice of vehicle, drawn in the world's place while that menu is open. */
const carPicker = new CarPicker(
  renderer,
  RACERS.map((racer) => ({ maker: racer.maker, name: racer.name, type: racer.type, build: () => racerModel(racer, RACHA_RED) })),
);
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
    racha: (id, awd) => {
      sessionStorage.setItem('tresvias.rachaAwd', awd ? '1' : '0');
      // A test: the saved game stays as it is.
      sessionStorage.setItem('tresvias.skipTitle', '1');
      sessionStorage.setItem('tresvias.newMode', 'racha');
      sessionStorage.setItem('tresvias.rachaCar', id);
      location.reload();
    },
    racers: RACERS.map(({ id, kind, maker, name, type }) => ({ id, maker, name, type, emblem: EMBLEM[kind], signature: kind === 'policeMoto' ? null : SIGNATURE[kind] })),
    figures: (id, awd) => {
      const racer = RACERS.find((one) => one.id === id)!;
      return measure(racerModel(racer, RACHA_RED), racer.spec(), awd);
    },
    lastRacer: () => sessionStorage.getItem('tresvias.rachaCar') ?? 'beetle',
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
        '  4 .............. liga e desliga o 4x4, em quem tem',
        '  F .............. desce · I chave · K troca de policial',
        '',
        'NA MOTO',
        '  ↑ .............. deita no tanque: corre mais',
        '  ↓ .............. corpo para trás: freia melhor com S; acelerando, empina',
        '',
        'A PÉ',
        '  mouse .......... para onde ele olha e anda (a linha pontilhada)',
        '  W S / A D ...... frente e trás / de lado · Shift corre · C agacha',
        '  E .............. socorre, aborda, usa a sala · F sobe no carro',
        '  1 2 3 4 ........ revólver, escopeta, submetralhadora, FAL',
        '  6 equipamento dos soldados · L lanterna',
        '  botão direito .. mira · clique atira',
        '',
        'NO POSTO',
        '  O obras (1 a 8 cômodo, R gira, clique constrói) · P situação do posto',
        '',
        'SEMPRE',
        '  botão direito ou H manda parar',
        '  R rádio (viatura, moto ou HT): 1 ambulância · 2 guincho · 3 atende chamado',
        '    4 passa chamado · 5 blitz · 6 interdita a pista (as duas não vão pelo HT)',
        '  Backspace recomeça depois de capotar ou cair',
        '  Tab mapa · rodinha zoom · G câmera gira/fixa · M mudo · - + volume',
        '  Esc pausa · F1 lista de teclas',
      ].join('\n'),
    version: `Três Vias · alfa ${VERSION.replace('-alpha', '')}`,
  },
  options,
);
applyOptions(options);
window.addEventListener('keydown', (event) => {
  if (event.code !== 'Escape' || terminal.open || fichario.open || kitScreen.open || handset.open || radioMenu.classList.contains('open') || menu.open || papersOpen || shiftReport.open || base.building) return;
  if (document.querySelector<HTMLElement>('#catalog')?.style.display === 'block') return;
  if (keysPanel.classList.contains('open')) {
    keysPanel.classList.remove('open');
    return;
  }
  // The map and the post's sheet hold the game: Esc puts them away first.
  if (mapOpen || postOpen) {
    if (mapOpen) unfoldMap();
    postOpen = false;
    showPost();
    event.preventDefault();
    event.stopImmediatePropagation();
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
  // Closed while loading, the saved game may not have been read yet: writing now would lose it.
  if (!wiped && !isLoading()) saveGame();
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
  aftermath.clear();
  player.model.root.removeFromParent();
  for (const car of parked) car.model.root.removeFromParent();
  parked = [];
  dropTow(false);
  for (const driver of traffic) driver.vehicle.model.root.removeFromParent();
  onFoot?.figure.removeFromParent();
  onFoot?.shadow.removeFromParent();
  works.clearPeople();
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
  removeBackup();
  radioLine = '';
  if (checkpoint) {
    for (const sign of checkpoint.signs) sign.removeFromParent();
    dropPartner(checkpoint);
  }
  checkpoint = null;
  closure = null;
  casualties.clear();
  thrownOfficer = null;
  Object.assign(tally, { stops: 0, tickets: 0, wrong: 0, blind: 0, bribes: 0, escaped: 0, held: 0, arrests: 0 });
  radio.time = 0;
  debris.clear();
  stream.crops.reset();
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
  // The scene starts over, not the people: what they learned and carry stays.
  const before = crewNow();
  startPatrols();
  for (const officer of crewNow()) {
    const same = before.find((one) => one.unit === officer.unit);
    if (same) Object.assign(officer, { skills: same.skills, gained: same.gained, kit: same.kit });
  }
  Object.assign(calls, { done: 0, refused: 0, arrival: 0 });
  broken.length = 0;
  glass.clear();
  spawnAll();
}
window.addEventListener('keydown', (event) => {
  if (event.repeat || papersOpen) return;
  // Backspace starts the scene over, only once the player is stuck (rolled over, thrown out, run
  // over); with Shift any time in development. R is the radio (owner, 21/12).
  if (event.code === 'Backspace' && (stuck() || (DEV_TOOLS && event.shiftKey))) reset();
  if (event.code === 'KeyR' && !base.building) toggleRadio();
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
      if (!useDoor() && !talkStaff() && !towKey() && !buyWrecker() && !armoury() && !postRooms()) approach();
    } else shift(1);
  }
  if (DEV_TOOLS && event.code === 'KeyN') sky.hour = (sky.hour + 2) % 24;
  if (DEV_TOOLS && event.code === 'KeyU') sky.raining = !sky.raining;
  if (event.code === 'KeyL') {
    // By the patrol's door L is still its lamps; away from it, the torch.
    if (onFoot && !radioReach()) toggleTorch();
    else toggleLamps();
  }
  if (event.code === 'Digit6' && !base.building) openKit();
  if (event.code === 'KeyB') toggleBelt();
  if (event.code === 'Digit4') toggleAwd();
  // Y answers and Shift+Y passes anywhere, without opening the radio; the arrows too, except on a
  // motorcycle, where they move the rider.
  const riding = astride();
  if (event.code === 'KeyY') (event.shiftKey ? passCall : answerCall)();
  if (event.code === 'ArrowUp' && !riding) answerCall();
  if (event.code === 'ArrowDown' && !riding) passCall();
  if (event.code === 'ArrowLeft') indicate('left');
  if (event.code === 'ArrowRight') indicate('right');
  if (event.code === 'KeyK') switchOfficer();
  if (event.code === 'KeyI') turnKey();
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
/** 4: a 4x4's front axle in or out (owner, 21/12). */
function toggleAwd(): void {
  if (onFoot || !playerAboard) return;
  if (!player.selectable) return note(player.spec.frontDrive ? 'Este só tem tração dianteira.' : 'Este só tem tração traseira.');
  player.awd = !player.awd;
  note(player.awd ? '4x4 ligado: agarra mais, corre menos.' : '4x4 desligado: só tração traseira.');
}

function toggleBelt(): void {
  if (onFoot || !playerAboard) return;
  if (player.ride) return note('Moto não tem cinto: se bater, você voa.');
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
  if (v.neutral) return;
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
  siren: toggleGiro,
  tone: cycleTone,
  spotlight: toggleSearchlight,
  ignition: turnKey,
  turn: (side) => indicate(side),
  lamps: toggleLamps,
  belt: toggleBelt,
  awd: toggleAwd,
  hazard: () => indicate('hazard'),
  wiper: cycleWiper,
  call: (what) => {
    if (!radioReach()) return;
    if (what === 'ambulance') callAmbulance();
    else if (what === 'answer') answerCall();
    else if (what === 'pass') passCall();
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
  // On foot there is no dashboard (owner, 21/12), unless leaning in at the driver's window for the radio.
  const shown = !watching() && (!onFoot || radioReach());
  const wanted = shown ? 'block' : 'none';
  if (dashCanvas.style.display !== wanted) dashCanvas.style.display = wanted;
  if (!shown) return;
  const v = player;
  if (miniCar !== v.model.root || frames % 30 === 0) markMini();
  const velocity = new THREE.Vector2(v.vx, v.vz);
  const jolt = Math.min(1.5, velocity.distanceTo(lastVelocity) / Math.max(dt, 1e-3) / 60);
  lastVelocity = velocity;
  dash.update(
    {
      kmh: Math.abs(v.forwardSpeed) * 3.6,
      rpm: v.running ? v.rpm : 0,
      gear: v.neutral ? 'N' : v.reversing ? 'R' : String(v.gear),
      fuel: v.fuel,
      tank: v.tank,
      heat: v.heat,
      health: v.health,
      fuelLeak: v.fuelLeak > 0,
      radiatorLeak: v.radiatorLeak,
      lamps: playerLamps ?? sky.lampsOn,
      siren,
      giroflex: siren,
      sirenTone,
      searchlight: searchlightOn,
      ignition: player.ignition,
      hazardOn: playerIndicator === 'hazard',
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
      awd: v.selectable && v.awd,
      moving: v.speed > 1.5,
      offered: call?.phase === 'offered',
      info: infoLine(),
      steer: v.steer,
      indicator: playerIndicator,
      hazard: playerIndicator === 'hazard' && clockTime % 0.7 < 0.38,
      wiper,
      bike: v.ride && {
        kind: v.model.kind === 'policeMoto' ? 'police' : 'street',
        paint: v.model.root.userData.paint as string,
        aboard: playerAboard && !onFoot,
        throttle: v.throttle,
        brake: v.brake,
        lean: v.ride.lean,
        pitch: v.ride.pitch,
      },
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

/** The central mirror under its strip of roof, from the driver's seat of anything with a roof; or a motorcycle's two. */
const mirror = new Mirror(document.querySelector<HTMLCanvasElement>('#mirror')!, renderer);
function drawMirror(inside: boolean): void {
  const v = player;
  const on = inside && !v.ride && !base.building;
  mirror.show(on);
  const bars = inside && v.ride && !base.building ? dash.rear : null;
  if (!on && !bars) return;
  // The land just behind and further back, against the land here.
  const reach = 30;
  const rise = land.height(v.x - Math.sin(v.heading) * reach, v.z - Math.cos(v.heading) * reach) - land.height(v.x, v.z);
  const behind = { x: v.x, z: v.z, heading: v.heading, halfLength: v.model.length / 2, slope: Math.max(-0.12, Math.min(0.12, rise / reach)) };
  if (!bars) mirror.render(scene, behind);
  else if (mirror.rear.shoot(scene, behind, bars.w, bars.h, bars.spread)) dash.reflect(mirror.rear.picture);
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
  if (watching()) return '';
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
/** Pixels left free between the middle of the screen, where the player drives, and the radio's balloon. */
const BALLOON_CLEAR = 60;
keysPanel.textContent =
  'NA VIATURA  WASD dirige · ESPAÇO freio de mão · Q reduz e E sobe a marcha · T giroflex (lento, rápido, desliga)\n' +
  '            L farol · Z/X ou ←/→ setas · V pisca-alerta · J limpador · B cinto · I chave de ignição · 4 liga o 4x4 · F desce · K troca de policial\n' +
  'NA MOTO     ↑ deita no tanque e corre mais · ↓ corpo para trás: com S freia melhor, com W empina (demais, cai)\n' +
  '            atravessou demais, cai · caída, F ao lado dela ergue e segue, se não estragou muito\n' +
  'A PÉ        mouse mira · W/S frente e trás · A/D de lado · SHIFT corre · E socorre/aborda · F sobe na viatura\n' +
  '            C agacha · 1 revólver · 2 escopeta · 3 submetralhadora · 4 FAL (equipar na sala de armas com E)\n' +
  '            6 equipamento e atributos dos soldados · L lanterna, longe da viatura\n' +
  '            o alvo no chão segue o mouse até o alcance da arma · segure o botão direito para mirar · clique atira\n' +
  'NO POSTO    O obras: 1 a 8 escolhe o cômodo, R gira, clique constrói, botão direito demole\n' +
  '            P situação do posto (equipe, cansaço, moral) · E no alojamento dorme, no refeitório come\n' +
  'SEMPRE      botão direito (ou H) manda parar · R rádio (na viatura, na moto ou o HT a pé):\n' +
  '            1 ambulância · 2 guincho · 3 atende chamado · 4 passa · 5 blitz · 6 interdita a pista (5 e 6 não vão pelo HT)\n' +
  '            TAB mapa · rodinha zoom · C volta o zoom · G câmera gira/fixa · M mudo · - e + volume\n' +
  '            BACKSPACE recomeça depois de capotar ou cair · F1 fecha esta lista';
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
  // The racha starts over with Enter.
  if (racha) return false;
  return Boolean(onFoot?.down) || (!onFoot && !playerAboard) || (!onFoot && player.rolledOver);
}

function drawHud(): void {
  const v = player;
  let status = '';
  if (watching()) status = '';
  else if (onFoot?.down) status = '<span class="warn">POLICIAL ATROPELADO · Backspace recomeça</span>';
  else if (raising()) status = '<span class="dim">ERGUENDO A MOTO</span>';
  else if (onFoot) status = `<span class="dim">A PÉ · ${v.fall && !v.unfit ? 'F ergue a moto' : v.fall ? 'moto sem condição: guincho pelo rádio' : 'F volta pra viatura'}</span>`;
  else if (thrownOfficer && !thrownOfficer.serious) status = '<span class="warn">VOCÊ CAIU · já se levanta</span>';
  else if (!playerAboard) status = '<span class="warn">POLICIAL EJETADO · Backspace recomeça</span>';
  else if (v.fall) status = '<span class="warn">CAIU · Backspace recomeça</span>';
  else if (v.rolledOver) status = '<span class="warn">CAPOTOU · Backspace recomeça</span>';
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
  // On foot there is no dash to hang from: inside the screen, clear of the status line; and always
  // above whoever is talking.
  // Driving, it keeps to the right of the middle: at speed the vehicle comes down the screen there and
  // went behind it (owner, 22/12). The tail still points at the radio when it can.
  const clear = !onFoot && playerAboard ? innerWidth / 2 + BALLOON_CLEAR : 0;
  balloon.style.maxWidth = clear ? `${Math.min(420, innerWidth - clear - 14)}px` : '';
  const width = lines.length ? balloon.offsetWidth : 0;
  const tail = clear && width ? Math.max(0.08, Math.min(0.9, (anchor - clear) / width)) : 0.7;
  balloon.style.setProperty('--tail', `${tail * 100}%`);
  balloon.style.left = `${clear ? clear + tail * width : Math.max(anchor, width * 0.7 + 14)}px`;
  balloon.style.bottom = `${dashCanvas.clientHeight + (talk.open ? 214 : onFoot ? 54 : 14)}px`;
}

// --- loop

let frames = 0;
/** Off while a test runs time ahead without showing it. */
let drawing = true;
/** A screen over the game (owner, 21/12: the map and the other menus pause it). */
function screenOpen(): boolean {
  return mapOpen || postOpen || terminal.open || fichario.open || kitScreen.open || staffOpen !== null || towMenuOpen !== null || keysPanel.classList.contains('open');
}

function tick(dt: number): void {
  // The game waits while the officer reads the papers, the shift's report, the map or a menu.
  if (papersOpen || shiftReport.open || menu.open || screenOpen()) {
    audio?.setQuiet(true);
    score?.update(mood());
    markMap();
    // At the desk the captain still talks, and the PC's orders are ticked off.
    if (terminal.open && (act || act2)) {
      talk.update(dt, 0, drawing);
      actTick(dt);
    }
    talk.hide(!(terminal.open && (act || act2)));
    if (drawing) drawOrders();
    // Behind the title, the view circles the post slowly.
    if (menu.open && titleOrbit) {
      titleAngle += dt * 0.06;
      const here = onFoot ?? player;
      view.camera.position.set(here.x + Math.sin(titleAngle) * 26, 15, here.z + Math.cos(titleAngle) * 26);
      view.camera.lookAt(here.x, 1, here.z);
    }
    if (menu.picking !== null) carPicker.draw(dt, menu.picking, window.innerWidth / window.innerHeight);
    else renderer.render(scene, view.camera);
    if (drawing) kitScreen.update(dt);
    return;
  }
  clockTime += dt;
  talk.hide(false);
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
    } else if (driver.backup) {
      if (driver.backup.phase === 'leaving' && far > 220 && !driver.vehicle.wrecked) removeBackup();
    } else if (driver.patrol) {
      if (far > GONE) shelve(driver.patrol);
    } else if (far > GONE && !driver.call && driver !== smuggler) retire(driver);
  }
  drivePlayer(dt);
  rachaTick(dt);
  for (const driver of traffic) wearOut(driver, dt);
  for (const driver of traffic) driveTraffic(driver);
  const steps = Math.max(1, Math.ceil(dt / SUBSTEP));
  for (let index = 0; index < steps; index += 1) physics(dt / steps);
  people(dt);
  aftermath.pose();
  guns(dt);
  kitTick(dt);
  workshop(dt);
  postLife(dt);
  commute(dt);
  works.update(dt, sky.hour, onFoot ?? player);
  lotTraffic(dt);
  rescue(dt);
  backupTick(dt);
  calling(dt);
  guiding(dt);
  patrolling(dt);
  towing(dt);
  towRide(dt);
  sedeVisit();
  swingDoors(dt);
  witnessCall(dt);
  towUpdate(dt);
  radio.time = Math.max(0, radio.time - dt);
  refuel(dt);
  cattle(dt);
  fireUpdate(dt);
  const eye = onFoot ?? player;
  for (const v of allVehicles()) {
    v.sync(dt);
    // A bike left standing has nobody on it.
    if (v.model.rider) v.model.rider.visible = !parked.includes(v) && (v !== player || (playerAboard && !onFoot));
    // Past the fog's end nobody sees it.
    v.model.root.visible = Math.hypot(v.x - eye.x, v.z - eye.z) < 170;
  }
  beacons(dt);
  blitz();
  partnerWork(dt);
  escortPrisoners();
  sky.update(dt, onFoot ? onFoot.figure.position : player.model.root.position);
  shiftClock();
  actTick(dt);
  act2Tick(dt);
  streetRace(dt);
  talk.update(dt, dashCanvas.style.display === 'none' ? 34 : dashCanvas.clientHeight, drawing);
  vehicleLights();
  fadeRoofs(dt);
  visuals(dt, frames);
  effects.update(dt);
  debris.update(dt);
  stream.crops.update(dt, view.camera, allVehicles());
  setLandBase(land.height(eye.x, eye.z) + eye.height);
  base.update(dt, base.building ? view.groundUnderCursor() : null, onFoot ?? player);
  if (base.building) view.update(dt, base.centre, new THREE.Vector3(), null);
  else if (watching()) {
    const way = aftermath.site?.direction ?? 1;
    view.update(dt, aftermath.focus().clone().add(lookAround), new THREE.Vector3(), track.heading(player.trackIndex) + (way < 0 ? Math.PI : 0), true);
  }
  else if (onFoot) {
    // Owner, 21/12: on foot too the view comes round behind him, or the places can't be seen. He
    // walks toward the mouse, so a view that turned with him would turn the cursor's spot too and
    // walk him in circles: it only follows while he heads up the screen, and then gently, like
    // steering (the cursor a little right of ahead turns the view a little right). Walking
    // sideways or back, aiming or standing, the view holds.
    const pace = Math.hypot(onFoot.vx, onFoot.vz);
    const going = Math.atan2(onFoot.vx, onFoot.vz);
    const off = Math.atan2(Math.sin(going - view.heading), Math.cos(going - view.heading));
    const ahead = pace > 1.2 && Math.abs(off) < 0.5 && !armed && !riding && !onFoot.down;
    view.update(dt, footFocus(), new THREE.Vector3(onFoot.vx, 0, onFoot.vz), ahead ? going : null, true, 0.25);
  }
  else {
    const decel = Math.max(0, -player.ax - 3);
    if (decel > 0 && player.forwardSpeed > 3) view.surge(Math.sin(player.heading) * decel * 0.35, Math.cos(player.heading) * decel * 0.35);
    view.update(dt, new THREE.Vector3(player.x, 0, player.z), new THREE.Vector3(player.vx, 0, player.vz), player.heading);
  }
  sound(dt);
  if (drawing) {
    drawHud();
    drawOrders();
    // Out of the car there is no glass to see through.
    const inside = !onFoot && playerAboard;
    const dirt = inside ? thrownUp() : 0;
    glass.update(dt, inside ? sky.wet : 0, inside ? wiper : 0, innerHeight - dashCanvas.clientHeight, dirt, sky.wet > 0.3, playerAboard && !onFoot ? player.forwardSpeed : 0);
    readBoards(dt);
    markMap();
    drawDashboard(dt);
    drawMirror(inside);
    renderer.render(scene, view.camera);
  }
  frames += 1;
}

// --- testing hook: in development only (pnpm dev)

/** Handed to the page once it has loaded: the test runners start as soon as it is there. */
let testHooks: unknown;
if (DEV_TOOLS) {
  testHooks = {
    /** What each vehicle does on the flat, or what it would do with other numbers (tests). */
    figures: (changes: Record<string, Partial<VehicleSpec>> = {}, awd = true): Record<string, Figures> =>
      Object.fromEntries(RACERS.map((racer) => [racer.id, measure(racerModel(racer, RACHA_RED), { ...racer.spec(), ...changes[racer.id] }, awd)])),
    /** Seconds to 60 km/h flat out on another surface or in the rain (tests). */
    pull: (surface: 'asphalt' | 'dirt' | 'grass', weather = 1, awd = true): Record<string, number | null> =>
      Object.fromEntries(RACERS.map((racer) => [racer.id, pullAway(racerModel(racer, RACHA_RED), racer.spec(), surface, weather, awd)])),
    castShot,
    shotAt,
    /** The dashboard, or a motorcycle's handlebars, and what it last showed (tools/playtest/bars.js). */
    dash,
    dashState: () => dash.shown,
    /** The officers' equipment and skills (tools/playtest/kit.js). */
    kit: {
      open: openKit,
      screen: kitScreen,
      handset,
      rows: kitRows,
      change: changeKit,
      buy: buyKit,
      practise,
      radioOpen,
      signal: handsetSignal,
      crew: crewNow,
      get store() {
        return store;
      },
      get spread() {
        return spreadNow();
      },
      get torch() {
        return torchOn && searchlight.intensity;
      },
    },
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
    /** The campaign's first act: where it is, its facts, and the captain. */
    act: {
      get now() {
        return act && { day: campaignDay, chapter: act.chapter, order: act.order?.id ?? null, captain: captain && { ...sedeLocal(captain.walker.x, captain.walker.z), leading: captain.leading } };
      },
      facts,
      seen,
      close: () => pcClose(true),
      goHome,
      letter: pcLetter,
      get saying() {
        return talk.saying;
      },
    },
    schedule,
    /** The campaign's second act: the works, the cases, the box truck. */
    act2: {
      get now() {
        return act2 && cases && { day: campaignDay, ...act2.snapshot(), id: act2.now?.id ?? null, under: postFacts().sedeUnder, list: cases.list, cases: cases.snapshot() };
      },
      get cases() {
        return cases;
      },
      get works() {
        return works;
      },
      get smuggler() {
        return smuggler;
      },
      facts: caseFacts,
      news: applyNews,
      goHome,
      sede: sedeRaised,
    },
    /** The illegal race on the highway: sends one now, and what became of it. */
    street: {
      send: sendStreetRace,
      get cars() {
        return street?.cars ?? null;
      },
    },
    get motoHere() {
      return motoHere;
    },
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
    /** The post's PC: a report to type, the list, and whether it is on. */
    pc: {
      file: (kind: CallKind) => fileReport(kind, player.trackIndex, me, kind === 'acidente' ? 'ferido' : 'nenhuma'),
      reports,
      start: () => terminal.start(pcMenu),
      get open() {
        return terminal.open;
      },
    },
    /** The headquarters' rooms (loaded or not) and the filing cabinet. */
    lot: {
      get cars() {
        return lotCars.map((car) => ({ kind: car.vehicle.model.kind, phase: car.phase, s: car.s, wait: car.wait, ...sedeLocal(car.vehicle.x, car.vehicle.z) }));
      },
      change: lotChange,
    },
    /** The door nearest a spot in the headquarters' frame, for tests. */
    doorAt: (along: number, out: number) => doorAt(sedeAt(along, out).x, sedeAt(along, out).z, 1.5),
    sede: {
      at: (along: number, out: number) => sedeAt(along, out),
      get loaded() {
        return !!inside;
      },
      cabinet: () => openCabinet(true),
      /** A person's 3x4 as a data URL, and the box the camera framed. */
      photo: (seed: string, police: boolean) => portrait(seed, police ? UNIFORM : '#b8b0a0'),
      /** Walks in a straight line from one spot to another, as the walls allow: where he ends up. */
      walk: (along: number, out: number, toAlong: number, toOut: number) => {
        let at = sedeAt(along, out);
        const end = sedeAt(toAlong, toOut);
        for (let n = 0; n < 400; n += 1) {
          const gap = Math.hypot(end.x - at.x, end.z - at.z);
          if (gap < 0.05) break;
          const step = Math.min(0.08, gap);
          at = sedeConfine(at, { x: at.x + ((end.x - at.x) / gap) * step, z: at.z + ((end.z - at.z) / gap) * step });
        }
        const local = sedeLocal(at.x, at.z);
        return [Math.round(local.along * 10) / 10, Math.round(local.out * 10) / 10];
      },
      get open() {
        return fichario.open;
      },
    },
    get commute() {
      return { bus: bus && { s: bus.s, phase: bus.phase, run: bus.run, x: bus.vehicle.x, z: bus.vehicle.z }, staff: staff.map((one) => [one.name, one.state ?? '', !!one.figure]) };
    },
    get onFoot() {
      return onFoot;
    },
    get aboard() {
      return playerAboard;
    },
    get playerAboard() {
      return playerAboard;
    },
    get prisoners() {
      return prisoners;
    },
    /** Someone under arrest standing at (x, z), for tests of who takes them. */
    arrest(x: number, z: number) {
      const walker = new Walker(x, z, 0, SHIRTS[0]!);
      walkers.push(walker);
      scene.add(walker.figure, walker.shadow);
      prisoners.push(walker);
      return walker;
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
    works,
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
    /** A hard knock on the nose, as if it had hit something (tests). */
    crash(v: Vehicle, deltaV: number): void {
      const [sin, cos] = [Math.sin(v.heading), Math.cos(v.heading)];
      damage({ vehicle: v, other: null, x: v.x + sin * v.halfLength, z: v.z + cos * v.halfLength, nx: sin, nz: cos, deltaV } as unknown as Impact);
    },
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
    aftermath,
    /** The racha under way (tests). */
    get racha() {
      return racha;
    },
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
    Score,
    mood,
    get score() {
      return score;
    },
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

await loadStep('Botando os carros na pista...', 0.65, 0.5);
spawnAll();
startPatrols();

const clock = new THREE.Clock();
function frame(): void {
  tick(Math.min(clock.getDelta(), 1 / 20));
  requestAnimationFrame(frame);
}
await loadStep('Montando o posto...', 0.8, 0.5);
// Pick up the saved game, unless the address sets up a fresh one (a test hour, or ?novo).
const fresh = switches;
const newMode = sessionStorage.getItem('tresvias.newMode');
sessionStorage.removeItem('tresvias.newMode');
const rachaCar = newMode === 'racha' ? sessionStorage.getItem('tresvias.rachaCar') : switches.get('racha') ?? null;
if (newMode === 'livre' || fresh.has('livre') || fresh.has('obras') || rachaCar) gameMode = 'livre';
// A new campaign opens on the first act; ?debug and ?hora keep the bare post, unless ?ato=1 asks for it.
if (switches.get('ato') === '1' || (gameMode === 'campanha' && !fresh.has('debug') && !fresh.has('hora') && !fresh.has('ato'))) {
  gameMode = 'campanha';
  act = new Act1();
  // ?ato=1&dia=4 (tests): straight to that day.
  act.chapter = Math.min(DAYS.length, Math.max(1, Number(switches.get('dia') ?? 1))) - 1;
  campaignDay = act.chapter + 1;
  sky.hour = lastHour = 6;
  nightShift = false;
  shiftLeft = 12;
}
// ?ato=2 (tests): the second act from its first morning, or with &dia=5 on its fifth.
if (switches.get('ato') === '2') {
  gameMode = 'campanha';
  const first = DAYS.length + 1;
  openCommand(first);
  campaignDay = first + Math.max(1, Number(switches.get('dia') ?? 1)) - 1;
  sky.hour = lastHour = 6;
  nightShift = false;
  shiftLeft = 12;
}
if (!fresh.has('hora') && !fresh.has('novo') && !fresh.has('ato') && !fresh.has('obras') && !rachaCar) loadGame();
// While the campaign is closed (the public alpha), every game is free play.
if (!CAMPAIGN_OPEN) {
  gameMode = 'livre';
  act = act2 = cases = null;
}
// Free play opens with the whole post built (once: after that the save keeps it).
rankMe();
if (!outfitted) outfit();
if (givenPost() && base.rooms.length === 0) buildFullPost();
// ?obras (tests): free play with the armoury, the mess and the dormitory still to build and the
// armoury just approved, at 7:30. Never saved.
if (switches.has('obras')) {
  const standing = base.snapshot();
  const gone = ['armas', 'refeitorio', 'alojamento'];
  const doors = Object.entries(PLAN_DOORS).filter(([kind]) => !gone.includes(kind)).map(([, key]) => key);
  base.restore({ ...standing, budget: 900, rooms: standing.rooms.filter((room) => !gone.includes(room.kind)), doors }, () => null);
  works.settle(sky.hour);
  const [kind, i, j, along, out] = PLAN_ROOMS.find(([one]) => one === 'armas')!;
  works.room(kind, i, j, along, out, [PLAN_DOORS.armas!]);
}
// In the campaign the post starts as a wooden booth by the road (GDD), until the main building exists.
postLook.full = fullPost;
stream.rebuildNear(base.centre.x, base.centre.z, 400);
spawnParked();
startOnFoot();
yardStart();
openAct();
if (rachaCar) startRacha(rachaCar);
// The title screen, unless the address is a test (?debug, ?hora, ?novo) or "new game" just reloaded.
const skipTitle = fresh.has('debug') || fresh.has('obras') || fresh.has('hora') || fresh.has('ato') || fresh.has('novo') || sessionStorage.getItem('tresvias.skipTitle') === '1';
sessionStorage.removeItem('tresvias.skipTitle');
if (!skipTitle) {
  titleOrbit = true;
  menu.showTitle();
}
if (act) takeTurn(act.begin(facts()));
if (sessionStorage.getItem('tresvias.promoted') || switches.get('ato') === '2') {
  sessionStorage.removeItem('tresvias.promoted');
  captainSays(['Então é aí, chefe: km 15 da RE-34. Uma guarita, um rádio e muito mato. O resto o senhor constrói.', 'O PC está na guarita, com a obra da sede para aprovar. Boa sorte.'], true);
}
// The first frames are the slow ones (every shader is compiled), so they are drawn behind the
// loading screen: the whole surroundings, with the pictures in, before the player sees any of it.
await loadStep('Quase lá...', 1, 1);
const opening = onFoot ?? player!;
stream.update(opening.x, opening.z, true);
await picturesIn();
tick(1 / 60);
await loadStep('Quase lá...', 1, 0.2);
tick(1 / 60);
if (DEV_TOOLS) (window as unknown as { __tresvias: unknown }).__tresvias = testHooks;
loadDone();
requestAnimationFrame(frame);
