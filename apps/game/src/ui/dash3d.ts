import * as THREE from 'three';
import { ps1Material } from '../render/ps1';
import { Bars3D, type BikeState } from './bars3d';
import { dialFace, halfFace, Label, needleAngle, PLASTIC, SYMBOL } from './gauges';

/**
 * The patrol's dashboard in 3D, low poly, along the bottom of the screen: a moulded
 * 1990s dash seen from the driver's seat, with dials whose needles turn, warning
 * lamps, the headlight and giroflex switches, the radio, and a small screen where a
 * live miniature of the patrol itself turns slowly, showing its real damage (dents,
 * missing doors, broken glass, a crushed roof, fire).
 *
 * It draws on its own canvas, at the screen's real resolution (not the road's low
 * one), so its numbers can be read. The miniature is the road scene drawn a second
 * time with a camera that sees only layer 1, where the patrol's own meshes are.
 * Everything answers the mouse: switches toggle, the radio opens what to call.
 */
export interface DashState {
  kmh: number;
  rpm: number;
  /** "1".."5", "R". */
  gear: string;
  fuel: number;
  tank: number;
  /** 0 cold .. 1 boiling. */
  heat: number;
  /** Engine condition, 0..1. */
  health: number;
  fuelLeak: boolean;
  radiatorLeak: boolean;
  lamps: boolean;
  siren: boolean;
  /** The giroflex switch is up. */
  giroflex: boolean;
  /** The siren selector: 0 silent (lights only), 1 wail (deslocamento), 2 yelp (perseguição). */
  sirenTone: number;
  /** The searchlight's switch is up. */
  searchlight: boolean;
  /** The key is turned. */
  ignition: boolean;
  /** The hazard switch is on (steady, not the blinking repeater). */
  hazardOn: boolean;
  handbrake: boolean;
  /** Indicator repeaters, blinking with the lamps. */
  left: boolean;
  right: boolean;
  burning: boolean;
  radioReach: boolean;
  radioLine: string;
  /** Panel lights on (dusk, night): the dials glow green. */
  night: boolean;
  /** How hard the car is being shaken (crashes), for the dash to tremble. */
  jolt: number;
  /** A checkpoint is up: the radio offers to take it down. */
  blitz: boolean;
  /** The lane is closed: the radio offers to open it. */
  closed: boolean;
  /** The driver's seat belt is fastened. */
  belted: boolean;
  /** A 4x4 with its front axle engaged. */
  awd: boolean;
  /** Moving: an unfastened belt makes its lamp blink. */
  moving: boolean;
  /** The Central is offering a call: the radio can answer it. */
  offered: boolean;
  /** The little display: clock, road, km. */
  info: string;
  /** Front wheels' angle (rad, + left): the steering wheel turns some 5 times as far. */
  steer: number;
  /** The indicator stalk: up for right, down for left. */
  indicator: 'left' | 'right' | 'hazard' | null;
  /** The hazard button, lit while it blinks. */
  hazard: boolean;
  /** 0 off, 1 slow, 2 fast. */
  wiper: number;
  /** On a motorcycle: its handlebars take the dashboard's place. */
  bike: BikeState | null;
}

export interface DashActions {
  siren(): void;
  /** The siren selector, round its three positions. */
  tone(): void;
  /** The searchlight on the driver's pillar, on or off. */
  spotlight(): void;
  /** The ignition key. */
  ignition(): void;
  /** The indicator stalk, nudged up (right) or down (left). */
  turn(side: 'left' | 'right'): void;
  lamps(): void;
  belt(): void;
  awd(): void;
  hazard(): void;
  wiper(): void;
  call(what: 'ambulance' | 'tow' | 'blitz' | 'closure' | 'answer' | 'pass'): void;
}

/** The layer only the miniature camera sees: the patrol's own meshes and its light. */
export const MINI_LAYER = 1;

/** The strip's height in CSS pixels; its width is the window's. */
const HEIGHT = 215;
/** On a narrower window the strip is lower, so it never takes much of the screen. */
const HEIGHT_SHARE = 0.113;
const MIN_HEIGHT = 130;
/** Where the flat middle of the dash ends and the sides start to sweep down. */
const SHOULDER = 1.45;

interface Dial {
  needle: THREE.Object3D;
  face: THREE.Mesh;
  day: THREE.Texture;
  night: THREE.Texture;
}

interface Lamp {
  mesh: THREE.Mesh;
  label: Label;
  text: string;
  /** The lit colour. */
  color: string;
}

/** How far the stalks lean up from level, out from the column. */
const STALK_LEAN = 0.62;
/**
 * The wiper stalk stands steeper (owner, 21/12: "alavanca acima da chave"): it runs up between the
 * tachometer's face and the ignition key and ends short of the two small gauges. Its speeds push
 * it out along its own line, since a swing would cross the key or the tachometer.
 */
const WIPER = { x: -0.516, y: -0.29, lean: 0.899, push: 0.011 };

export class Dash3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  /** Drawn last, over the damage screen too: the stalks, and over them the steering wheel. */
  private readonly front = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(16, 8, 0.1, 10);
  private width = 0;
  private distance = 1.42;
  private height = HEIGHT;
  private readonly wings: THREE.Group[] = [];
  private radioAt = new THREE.Vector3();
  private offered = false;
  private readonly mini = new THREE.PerspectiveCamera(30, 1, 0.5, 60);
  private readonly dials: Dial[] = [];
  private readonly speed: Dial;
  private readonly revs: Dial;
  private readonly fuelNeedle: THREE.Object3D;
  private readonly tempNeedle: THREE.Object3D;
  private readonly gear = new Label(64, 64, 'bold 44px Courier New, monospace', '#ff9a3a', '#050505');
  private readonly radioText = new Label(320, 96, '22px Courier New, monospace', '#9aff7a', '#14200f');
  private readonly info = new Label(400, 92, 'bold 21px Courier New, monospace', '#9aff7a', '#0f1a0c');
  /** The steering wheel, the two stalks either side of it and the gear lever's knob. */
  private readonly wheel = new THREE.Group();
  private readonly turnStalk = new THREE.Group();
  private readonly wiperStalk = new THREE.Group();
  private readonly lever = new THREE.Group();
  private readonly lamps: Record<string, Lamp> = {};
  /** The toggle switches' levers, by action: each tilts between its positions. */
  private readonly toggles: Record<string, { pivot: THREE.Group; positions: number }> = {};
  /** The lit symbols over the switches (owner: "os ícones iluminados"), redrawn when they change. */
  private readonly icons: Record<string, { paint: (lit: boolean) => void; lit: boolean | null }> = {};
  /** The ignition key's head: upright off, a quarter turn on. */
  private readonly ignitionKey = new THREE.Group();
  /** The hazard's push button: its cap sinks in while on. */
  private hazardCap: THREE.Mesh | null = null;
  private readonly clickable: THREE.Object3D[] = [];
  /** The miniature's screen, in the dash's own pixels (from the top left). */
  private screen = { x: 0, y: 0, w: 1, h: 1 };
  private readonly screenCorners: THREE.Vector3[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private orbit = 0.6;
  private reach = false;
  private night = false;
  private lastRadio = '';
  private shake = 0;
  private rx: THREE.Mesh = new THREE.Mesh();
  private tx: THREE.Mesh = new THREE.Mesh();
  /** Seconds the RX lamp stays lit after the base speaks. */
  private heard = 0;
  /** The motorcycles' handlebars, each built the first time it is ridden, and the one in use. */
  private readonly bikes = new Map<string, Bars3D>();
  private bars: Bars3D | null = null;
  /** The last state shown (tests). */
  shown: DashState | null = null;
  private readonly ambient = new THREE.HemisphereLight('#e8e4d8', '#2a2622', 1.6);
  private readonly key = new THREE.DirectionalLight('#fff2dc', 1.4);

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly menu: HTMLElement,
    private readonly actions: DashActions,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.autoClear = false;
    this.camera.position.set(0, 0.16, 1.42);
    this.camera.lookAt(0, 0.01, 0);
    this.mini.layers.set(MINI_LAYER);

    this.scene.add(this.ambient, this.key);
    this.key.position.set(-1, 2, 2);
    this.front.add(this.ambient.clone(), this.key.clone());

    this.build();
    this.speed = this.dials[0]!;
    this.revs = this.dials[1]!;
    this.fuelNeedle = this.scene.getObjectByName('fuel')!;
    this.tempNeedle = this.scene.getObjectByName('temp')!;

    // The strip is see-through above the curved sides: clicks there go on to the road.
    // Only a click on the dash itself is the dash's.
    canvas.style.pointerEvents = 'none';
    window.addEventListener(
      'pointerdown',
      (event) => {
        if (!this.onDash(event)) return;
        event.stopPropagation();
        this.click(event);
      },
      true,
    );
    window.addEventListener(
      'contextmenu',
      (event) => {
        if (this.onDash(event)) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
      true,
    );
    window.addEventListener('pointermove', (event) => {
      document.body.style.cursor = this.onDash(event) && this.hit(event) ? 'pointer' : '';
    });
    for (const button of menu.querySelectorAll<HTMLButtonElement>('[data-call]')) {
      button.onclick = () => {
        menu.classList.remove('open');
        const what = button.dataset.call;
        if (what === 'ambulance' || what === 'tow' || what === 'blitz' || what === 'closure' || what === 'answer' || what === 'pass') actions.call(what);
      };
    }
    // While it is open the numbers are the radio's, the same ones as on the handset (ui/kit.ts).
    window.addEventListener(
      'keydown',
      (event) => {
        if (!menu.classList.contains('open')) return;
        const digit = /^Digit([1-6])$/.exec(event.code);
        if (!digit && event.code !== 'Escape') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat) return;
        const what = digit ? (['ambulance', 'tow', 'answer', 'pass', 'blitz', 'closure'] as const)[Number(digit[1]) - 1]! : 'close';
        const button = menu.querySelector<HTMLButtonElement>(`[data-call="${what}"]`);
        if (button?.style.display !== 'none') button?.click();
      },
      true,
    );
  }

  private box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D = this.scene): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ps1Material(color));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  /** A round instrument: chrome-ish bezel, a hood over it, the face and a needle. */
  private dial(x: number, y: number, radius: number, max: number, step: number, label: string, red?: number): Dial {
    const pod = new THREE.Group();
    pod.position.set(x, y, 0.02);
    this.scene.add(pod);
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.1, radius * 1.16, 0.04, 16).rotateX(Math.PI / 2), ps1Material('#4a4844'));
    pod.add(bezel);
    const day = dialFace(max, step, label, false, red);
    const night = dialFace(max, step, label, true, red);
    const face = new THREE.Mesh(new THREE.CircleGeometry(radius, 24), new THREE.MeshBasicMaterial({ map: day }));
    face.position.z = 0.021;
    pod.add(face);
    // The hood: half a tube over the top of the dial, against the glare.
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.2, radius * 1.2, 0.09, 12, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), ps1Material(PLASTIC));
    hood.material.side = THREE.DoubleSide;
    hood.position.z = 0.03;
    pod.add(hood);
    const needle = new THREE.Group();
    needle.position.z = 0.03;
    pod.add(needle);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.05, radius * 0.86, 0.006), new THREE.MeshBasicMaterial({ color: '#ff7a1a' }));
    blade.position.y = radius * 0.38;
    needle.add(blade);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.09, radius * 0.09, 0.02, 8).rotateX(Math.PI / 2), ps1Material('#2a2826'));
    hub.position.z = 0.035;
    pod.add(hub);
    const dial = { needle, face, day, night };
    this.dials.push(dial);
    return dial;
  }

  private halfDial(name: string, x: number, y: number, low: string, high: string, label: string): void {
    const pod = new THREE.Group();
    pod.position.set(x, y, 0.02);
    this.scene.add(pod);
    pod.add(new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.03, 12).rotateX(Math.PI / 2), ps1Material('#4a4844')));
    const day = halfFace(low, high, label, false);
    const night = halfFace(low, high, label, true);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.056, 16), new THREE.MeshBasicMaterial({ map: day }));
    face.position.z = 0.016;
    pod.add(face);
    const needle = new THREE.Group();
    needle.name = name;
    needle.position.set(0, -0.006, 0.022);
    pod.add(needle);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.04, 0.004), new THREE.MeshBasicMaterial({ color: '#ff7a1a' }));
    blade.position.y = 0.02;
    needle.add(blade);
    this.dials.push({ needle, face, day, night });
  }

  private lamp(name: string, text: string, color: string, x: number, y: number, button = false): void {
    const label = new Label(128, 40, 'bold 22px Courier New, monospace', '#6a655c', '#141312');
    label.set(text);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.034, button ? 0.03 : 0.01), [
      ps1Material('#3a3834'),
      ps1Material('#3a3834'),
      ps1Material('#3a3834'),
      ps1Material('#3a3834'),
      new THREE.MeshBasicMaterial({ map: label.texture }),
      ps1Material('#3a3834'),
    ]);
    mesh.position.set(x, y, button ? 0.03 : 0.012);
    if (button) {
      mesh.userData.action = name;
      this.clickable.push(mesh);
    }
    this.scene.add(mesh);
    this.lamps[name] = { mesh, label, text, color };
  }

  /**
   * A toggle switch (owner, 21/12: "chaves no painel... tipo um switch 3d de alavanquinhas"): a
   * chrome bat out of a hex nut, tilting down (off), level and up. Two positions skip the middle.
   * A red flip guard over the hazard's. The whole bezel takes the click.
   */
  private toggle(action: string, text: string, x: number, y: number, positions: 2 | 3, guard = false): void {
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.01, 6).rotateX(Math.PI / 2), ps1Material('#8a8478'));
    nut.position.set(x, y, 0.016);
    this.scene.add(nut);
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0.02);
    const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.046, 6).rotateX(Math.PI / 2), ps1Material('#d8d4ca'));
    bat.position.z = 0.023;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 4), ps1Material('#efece4'));
    tip.position.z = 0.047;
    pivot.add(bat, tip);
    this.scene.add(pivot);
    if (guard) {
      const cover = this.box(0.038, 0.007, 0.052, '#b8261a', x, y + 0.024, 0.042);
      cover.rotation.x = 0.35;
    }
    const hitbox = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.05), new THREE.MeshBasicMaterial({ visible: false }));
    hitbox.position.set(x, y, 0.03);
    hitbox.userData.action = action;
    this.scene.add(hitbox);
    this.clickable.push(hitbox);
    this.legend(this.scene, text, x, y - 0.036, 0.054, 0.018);
    this.toggles[action] = { pivot, positions };
  }

  /**
   * A small backlit symbol: dim grey when off, in its colour when on. `shape` draws it in a
   * 64x64 square with the pen already set.
   */
  private icon(name: string, x: number, y: number, size: number, color: string, shape: (g: CanvasRenderingContext2D) => void, z = 0.014): void {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: texture, transparent: true }));
    plate.position.set(x, y, z);
    this.scene.add(plate);
    const paint = (lit: boolean): void => {
      g.clearRect(0, 0, 64, 64);
      g.strokeStyle = g.fillStyle = lit ? color : '#9a9488';
      g.lineWidth = 7;
      g.lineCap = g.lineJoin = 'round';
      if (lit) {
        g.shadowColor = color;
        g.shadowBlur = 10;
      } else g.shadowBlur = 0;
      shape(g);
      texture.needsUpdate = true;
    };
    paint(false);
    this.icons[name] = { paint, lit: false };
  }

  /** The hazard as a real car has it: a square red push button with the white triangle, lit while on. */
  private hazardButton(x: number, y: number): void {
    this.box(0.062, 0.062, 0.012, '#141312', x, y, 0.012);
    const cap = this.box(0.052, 0.052, 0.02, '#8a1a12', x, y, 0.026);
    this.hazardCap = cap;
    cap.userData.action = 'alerta';
    this.clickable.push(cap);
    this.icon('alerta', x, y, 0.05, '#ff5a3a', SYMBOL.alerta, 0.0365);
    this.legend(this.scene, 'ALERTA', x, -0.111, 0.054, 0.018);
  }

  private knob(parent: THREE.Object3D, x: number, y: number, radius: number): void {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.08, 0.03, 10).rotateX(Math.PI / 2), ps1Material('#141312'));
    knob.position.set(x, y, 0.068);
    parent.add(knob);
    // Knurled rim and the white pointer line.
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.12, radius * 1.12, 0.012, 10).rotateX(Math.PI / 2), ps1Material('#2a2826'));
    rim.position.set(x, y, 0.056);
    parent.add(rim);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.18, radius * 0.7, 0.004), new THREE.MeshBasicMaterial({ color: '#e8e2d4' }));
    mark.position.set(x - radius * 0.3, y + radius * 0.35, 0.085);
    mark.rotation.z = 0.7;
    parent.add(mark);
  }

  /** A painted strip of small labels (button names, knob names). */
  private legend(parent: THREE.Object3D, text: string, x: number, y: number, w: number, h: number, ink = '#bdb6a6'): void {
    const label = new Label(Math.round(w * 1600), Math.round(h * 1600), `bold ${Math.round(h * 1100)}px Courier New, monospace`, ink, '#34322e');
    label.set(text);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: label.texture }));
    plate.position.set(x, y, 0.062);
    parent.add(plate);
  }

  private build(): void {
    // The dash itself: a long moulded slab, a padded lip along the top, frisos.
    this.box(SHOULDER * 2, 0.9, 0.3, PLASTIC, 0, -0.27, -0.16);
    const lip = this.box(SHOULDER * 2, 0.05, 0.22, '#1a1918', 0, 0.19, -0.05);
    lip.rotation.x = 0.25;
        const cluster = this.box(1.3, 0.32, 0.04, '#191817', -0.62, 0.005, -0.01);
    cluster.rotation.x = -0.05;

    // The miniature's screen: a dark recess with a frame; the patrol is drawn over it.
    this.box(0.36, 0.3, 0.04, '#0b0b0a', -1.2, 0.0, 0.0);
    this.box(0.39, 0.33, 0.02, '#3a3834', -1.2, 0.0, -0.005);
    this.screenCorners.push(new THREE.Vector3(-1.2 - 0.17, 0.14, 0.025), new THREE.Vector3(-1.2 + 0.17, -0.14, 0.025));

    this.dial(-0.82, 0.0, 0.145, 160, 20, 'km/h');
    this.dial(-0.47, 0.0, 0.12, 6, 1, 'x1000 rpm', 5);
    const gear = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.044), new THREE.MeshBasicMaterial({ map: this.gear.texture }));
    gear.position.set(-0.47, -0.09, 0.06);
    this.scene.add(gear);
    this.halfDial('fuel', -0.2, 0.068, 'R', 'C', 'GASOLINA');
    this.halfDial('temp', -0.2, -0.072, 'F', 'Q', 'ÁGUA');

    // Warning lamps in two columns, and the two switches under them.
    const lamps: [string, string, string][] = [
      ['motor', 'MOTOR', '#ff5a3a'],
      ['agua', 'ÁGUA', '#ff5a3a'],
      ['tanque', 'TANQUE', '#ff5a3a'],
      ['reserva', 'RESERVA', '#ffb020'],
      ['freio', 'FREIO', '#ffb020'],
      ['fogo', 'FOGO', '#ff3a1a'],
    ];
    lamps.forEach(([name, text, color], index) => this.lamp(name, text, color, 0.0 + (index % 2) * 0.125, 0.1 - Math.floor(index / 2) * 0.05));
    this.lamp('esquerda', '◄', '#7cff8a', 0.0, -0.0375);
    this.lamp('direita', '►', '#7cff8a', 0.125, -0.0375);
    // FAROL and GIROFLEX light up here; the switches below the display work them.
    this.lamp('farol', 'FAROL', '#7cff8a', 0.0, -0.075);
    this.lamp('giroflex', 'GIROFLEX', '#8ac8ff', 0.125, -0.075);
    // Red while unfastened (blinking on the move), dark once it clicks in.
    this.lamp('cinto', 'CINTO', '#ff3a1a', 0.0, -0.1125, true);
    // Amber while a 4x4 has all four wheels engaged (4, or a click).
    this.lamp('4x4', '4x4', '#ffb020', 0.125, -0.1125, true);

    // The little green display along the top: clock, road and km.
    const info = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.069), new THREE.MeshBasicMaterial({ map: this.info.texture }));
    info.position.set(0.355, 0.085, 0.02);
    this.box(0.29, 0.085, 0.02, '#3a3834', 0.355, 0.085, 0.005);
    this.scene.add(info);
    // The switch bank on its own plate under that: lights and giroflex (off, slow, fast) with
    // their symbols lit over them, the hazard's red push button, the wiper (off, slow, fast).
    this.box(0.32, 0.15, 0.012, '#191817', 0.33, -0.055, 0.006);
    this.toggle('farol', 'FAROL', 0.205, -0.075, 2);
    this.icon('farol', 0.205, -0.01, 0.046, '#7cff8a', SYMBOL.farol);
    this.toggle('giroflex', 'GIRO', 0.262, -0.075, 2);
    this.icon('giroflex', 0.262, -0.01, 0.046, '#6ab8ff', SYMBOL.giroflex);
    // The siren's selector (owner, 21/12: the fourth switch picks the siren's sound; the wiper
    // is on its stalk): down silent, level the wail, up the yelp.
    this.toggle('sirene', 'SIRENE', 0.319, -0.075, 3);
    this.icon('sirene', 0.319, -0.01, 0.046, '#ffcf4a', SYMBOL.sirene);
    this.toggle('holofote', 'HOLOF.', 0.376, -0.075, 2);
    this.icon('holofote', 0.376, -0.01, 0.046, '#fff2b0', SYMBOL.holofote);
    this.hazardButton(0.44, -0.07);

    this.buildKey();
    this.buildWheel();
    this.buildLever();
    this.buildRadio();
    for (const side of [-1, 1]) this.wing(side);
  }

  /**
   * The steering wheel in front of the instruments: only the top of the rim shows over
   * the bottom of the strip, as from the driver's seat. Thin spokes, a grip stripe at the
   * top to see it turn, and the two stalks on the column: indicators on the left, the
   * wiper on the right.
   */
  private buildWheel(): void {
    const wheel = this.wheel;
    wheel.position.set(-0.62, -0.31, 0.2);
    this.front.add(wheel);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 28), ps1Material('#262421'));
    wheel.add(rim);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.05), ps1Material('#8a8478'));
    stripe.position.set(0, 0.3, 0);
    wheel.add(stripe);
    for (const angle of [Math.PI / 2 + 0.2, -Math.PI / 2 - 0.2 + Math.PI, -Math.PI / 2]) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.02), ps1Material('#1e1d1b'));
      spoke.position.set(Math.cos(angle - Math.PI / 2) * 0.15, Math.sin(angle - Math.PI / 2) * 0.15, -0.01);
      spoke.rotation.z = angle - Math.PI / 2;
      wheel.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.05, 10).rotateX(Math.PI / 2), ps1Material('#1e1d1b'));
    wheel.add(hub);
    for (const [stalk, side, color, action] of [
      [this.turnStalk, -1, '#4a4640', 'seta'],
      [this.wiperStalk, 1, '#4a4640', 'limpador'],
    ] as const) {
      // Out of the column's shroud, low behind the wheel, leaning up and out: from the seat
      // only their ends show, past the rim (owner's sketch, 21/12).
      const wiper = action === 'limpador';
      stalk.position.set(wiper ? WIPER.x : -0.62 + side * 0.06, wiper ? WIPER.y : -0.24, 0.165);
      stalk.rotation.z = wiper ? WIPER.lean : side * STALK_LEAN;
      this.front.add(stalk);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.36, wiper ? 0.019 : 0.026, 0.026), ps1Material(color));
      arm.position.x = side * 0.18;
      // Only the grey end takes the click, on both stalks (owner, 21/12); the arm does nothing.
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.05, wiper ? 0.026 : 0.032, 0.032), ps1Material('#6a655c'));
      tip.position.x = side * 0.37;
      if (wiper) {
        tip.userData.action = action;
        this.clickable.push(tip);
      }
      stalk.add(arm, tip);
      // The indicator's end: its upper half is a nudge up (right), its lower half, down (left).
      if (action === 'seta') {
        for (const [dy, name] of [[0.01, 'setaCima'], [-0.01, 'setaBaixo']] as const) {
          const zone = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.02, 0.036), new THREE.MeshBasicMaterial({ visible: false }));
          zone.position.set(side * 0.37, dy, 0);
          zone.userData.action = name;
          stalk.add(zone);
          this.clickable.push(zone);
        }
      }
    }
  }

  /**
   * The ignition on the column's right (owner, 21/12): a chrome barrel, the key's black head
   * and its ring of keys. Upright is off; a click turns it a quarter round, and back.
   */
  private buildKey(): void {
    // Owner's mark, 21/12: in the gap between the wheel's rim and the wiper stalk. It is drawn
    // with them and stands nearer than both, so neither covers it, even with the wiper on.
    const x = -0.299;
    const y = -0.089;
    const z = 0.2;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.02, 10).rotateX(Math.PI / 2), ps1Material('#a8a49a'));
    barrel.position.set(x, y, z);
    this.front.add(barrel);
    this.ignitionKey.position.set(x, y, z + 0.015);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.02, 0.02), ps1Material('#c8c4ba'));
    blade.position.z = 0.0;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.008), ps1Material('#1e1d1b'));
    head.position.set(0, 0.012, 0.014);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.003, 4, 10), ps1Material('#c8c4ba'));
    ring.position.set(0, -0.017, 0.016);
    this.ignitionKey.add(blade, head, ring);
    this.front.add(this.ignitionKey);
    const hitbox = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.03, 12).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }));
    // No wider than the barrel: the stalk passes just above and must not turn the key.
    hitbox.position.set(x, y, z + 0.005);
    hitbox.userData.action = 'ignicao';
    this.front.add(hitbox);
    this.clickable.push(hitbox);
  }

  /** The gear lever coming up from the tunnel, its knob leaning into the gate of the gear. */
  private buildLever(): void {
    const lever = this.lever;
    // Right of the switch bank, clear of the radio.
    lever.position.set(0.53, -0.15, 0.06);
    this.scene.add(lever);
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.05, 8), ps1Material('#141312'));
    boot.position.y = 0.02;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.13, 6), ps1Material('#8a8478'));
    stick.position.y = 0.08;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), ps1Material('#5a5650'));
    knob.position.y = 0.15;
    lever.add(boot, stick, knob);
  }

  private radioOnScreen(): THREE.Vector3 {
    return this.bars ? this.bars.radioOnScreen() : this.radioAt.clone().project(this.camera);
  }

  /** Where the radio is across the page (px), for the balloon over it. */
  radioAnchor(): number {
    const rect = this.canvas.getBoundingClientRect();
    const at = this.radioOnScreen();
    return rect.left + ((at.x + 1) / 2) * rect.width;
  }

  /**
   * One side of the dash past the shoulder: it runs out to the edge of the screen and
   * sweeps down in a curve, the way the dash meets the doors, with the padded lip on
   * top following it. Built over 0..1 and stretched by fit() to reach the screen edge.
   */
  private wing(side: number): void {
    const wing = new THREE.Group();
    wing.position.x = side * SHOULDER;
    this.scene.add(wing);
    const steps = 28;
    const top = (u: number): number => 0.21 - 0.6 * Math.pow(u, 2.4);
    for (let step = 0; step < steps; step += 1) {
      const u0 = step / steps;
      const u1 = (step + 1) / steps;
      const y = top((u0 + u1) / 2);
      const height = y + 0.9;
      const slab = this.box((u1 - u0) * 1.02, height, 0.3, PLASTIC, side * (u0 + u1) / 2, y - height / 2 - 0.02, -0.16 + (u0 + u1) * 0.05, wing);
      slab.userData.u = 1;
      // The padded lip, tilted along the curve.
      const pad = this.box((u1 - u0) * 1.08, 0.05, 0.24, '#1a1918', side * (u0 + u1) / 2, y - 0.02, -0.04 + (u0 + u1) * 0.05, wing);
      pad.rotation.z = -side * Math.atan2(top(u1) - top(u0), u1 - u0);
      pad.rotation.x = 0.25;
    }
    // An air vent near the shoulder, and a speaker grille low where it meets the door.
    const vent = this.box(0.16, 0.13, 0.03, '#0e0e0d', side * 0.14, 0.03, 0.0, wing);
    for (let slat = 0; slat < 5; slat += 1) {
      const blade = this.box(0.15, 0.007, 0.03, '#3a3834', side * 0.14, -0.02 + slat * 0.025, 0.02, wing);
      blade.rotation.x = -0.6;
    }
    vent.userData.vent = true;
    const grille = this.box(0.22, 0.09, 0.02, '#141312', side * 0.62, -0.2, 0.0, wing);
    grille.rotation.z = side * 0.35;
    this.wings.push(wing);
  }

  /** Follows the window's width: the strip is as wide as the screen; the sides stretch. */
  private fit(): void {
    const width = this.canvas.clientWidth;
    if (width === this.width || width === 0) return;
    this.width = width;
    if (this.bars) {
      this.height = this.bars.fit(width);
      this.canvas.style.height = `${this.height}px`;
      this.renderer.setSize(width, this.height, false);
      return;
    }
    const frame = Math.round(Math.max(MIN_HEIGHT, Math.min(HEIGHT, width * HEIGHT_SHARE)));
    this.camera.aspect = width / frame;
    this.camera.clearViewOffset();
    // On a narrow window the camera backs off so the whole middle of the dash fits.
    const slope = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * (width / frame);
    this.distance = Math.max(1.42, (SHOULDER + 1.0) / slope);
    this.camera.position.set(0, 0.16, this.distance);
    this.camera.lookAt(0, 0.01, 0);
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();
    // The strip shows only the dash itself: from the padded lip on top down to the foot
    // of the radio. Nothing empty above or below.
    const row = (y: number, z: number): number => ((1 - new THREE.Vector3(0, y, z).project(this.camera).y) / 2) * frame;
    const top = Math.max(0, Math.floor(row(0.225, -0.02)));
    const bottom = Math.min(frame, Math.ceil(row(-0.14, 0.1)));
    this.height = bottom - top;
    this.canvas.style.height = `${this.height}px`;
    this.renderer.setSize(width, this.height, false);
    this.camera.setViewOffset(width, frame, 0, top, width, this.height);
    this.camera.updateProjectionMatrix();
    // Half the width the camera sees at the dash's face.
    const half = slope * this.distance;
    const reach = Math.max(0.2, half - SHOULDER + 0.05);
    for (const wing of this.wings) wing.scale.x = reach;
  }


  /**
   * The radio: a 1990s mobile transceiver bolted under the dash in a bracket with
   * thumbscrews, heat-sink fins on top, a bevelled face with the red channel readout,
   * the green text display, RX and TX lamps, a row of keys, VOL and SQL knobs, a
   * speaker grille, the big red talk key, and the hand microphone on its clip with the
   * coiled cord. Clicking any of it opens what to call.
   */
  private buildRadio(): void {
    const radio = new THREE.Group();
    radio.position.set(0.92, -0.01, 0.03);
    this.radioAt.set(0.92, 0.14, 0.03);
    this.scene.add(radio);
    const hit = (mesh: THREE.Object3D): void => {
      mesh.userData.action = 'radio';
      this.clickable.push(mesh);
    };
    // Bracket and thumbscrews.
    for (const side of [-1, 1]) {
      this.box(0.02, 0.2, 0.13, '#55524c', side * 0.33, 0, -0.02, radio);
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 8).rotateZ(Math.PI / 2), ps1Material('#8a8680'));
      screw.position.set(side * 0.355, 0, 0.0);
      radio.add(screw);
    }
    const body = this.box(0.62, 0.27, 0.1, '#2c2b28', 0, 0, 0, radio);
    hit(body);
    for (let fin = 0; fin < 14; fin += 1) this.box(0.006, 0.02, 0.1, '#3a3834', -0.28 + fin * 0.043, 0.143, 0, radio);
    const face = this.box(0.6, 0.25, 0.012, '#3a3834', 0, 0, 0.054, radio);
    hit(face);
    // Channel readout and the text display.
    const channel = new Label(96, 48, 'bold 38px Courier New, monospace', '#ff4a2a', '#1a0503');
    channel.set('02');
    const ch = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.035), new THREE.MeshBasicMaterial({ map: channel.texture }));
    ch.position.set(-0.24, 0.068, 0.063);
    radio.add(ch);
    this.box(0.33, 0.11, 0.008, '#0a0a09', -0.05, 0.055, 0.06, radio);
    const display = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.093), new THREE.MeshBasicMaterial({ map: this.radioText.texture }));
    display.position.set(-0.05, 0.055, 0.066);
    hit(display);
    radio.add(display);
    this.radioText.set('PRB · CANAL 2');
    this.legend(radio, 'CH', -0.24, 0.103, 0.04, 0.016);
    // RX (green) and TX (red) lamps, lit by update().
    this.rx = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.01, 0.006), new THREE.MeshBasicMaterial({ color: '#173a17' }));
    this.rx.position.set(-0.255, 0.03, 0.063);
    this.tx = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.01, 0.006), new THREE.MeshBasicMaterial({ color: '#3a1410' }));
    this.tx.position.set(-0.225, 0.03, 0.063);
    radio.add(this.rx, this.tx);
    this.legend(radio, 'RX TX', -0.24, 0.014, 0.05, 0.012);
    // A row of keys under the display, with their names.
    this.legend(radio, 'SCAN  CH▲  CH▼  PA  H/L', -0.05, -0.014, 0.3, 0.014);
    for (let key = 0; key < 5; key += 1) this.box(0.045, 0.022, 0.016, '#55524c', -0.17 + key * 0.06, -0.04, 0.062, radio);
    // Knobs, with their names.
    this.knob(radio, -0.24, -0.075, 0.026);
    this.knob(radio, -0.155, -0.09, 0.019);
    this.legend(radio, 'VOL', -0.24, -0.113, 0.04, 0.013);
    this.legend(radio, 'SQL', -0.155, -0.113, 0.04, 0.013);
    // The talk key.
    const talk = this.box(0.15, 0.05, 0.026, '#7a2a1e', 0.02, -0.088, 0.066, radio);
    hit(talk);
    const talkLabel = new Label(128, 40, 'bold 24px Courier New, monospace', '#ffc0a8', '#7a2a1e');
    talkLabel.set('RÁDIO');
    const talkFace = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.045), new THREE.MeshBasicMaterial({ map: talkLabel.texture }));
    talkFace.position.set(0.02, -0.088, 0.08);
    hit(talkFace);
    radio.add(talkFace);
    // Speaker grille: a grid of holes.
    this.box(0.15, 0.2, 0.006, '#22211f', 0.2, 0.0, 0.061, radio);
    for (let row = 0; row < 7; row += 1)
      for (let col = 0; col < 5; col += 1) {
        const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 6).rotateX(Math.PI / 2), ps1Material('#050505'));
        hole.position.set(0.15 + col * 0.025, -0.075 + row * 0.025, 0.065);
        radio.add(hole);
      }
    this.legend(radio, 'PRB', 0.2, 0.113, 0.06, 0.016, '#e8c84a');

    // The hand microphone on its clip, at the right of the radio.
    const mic = new THREE.Group();
    mic.position.set(0.44, 0.02, 0.06);
    mic.rotation.z = -0.12;
    radio.add(mic);
    this.box(0.04, 0.03, 0.02, '#55524c', 0, 0.09, -0.02, mic);
    const handset = this.box(0.085, 0.15, 0.045, '#151413', 0, 0.0, 0, mic);
    hit(handset);
    for (let slot = 0; slot < 5; slot += 1) this.box(0.05, 0.005, 0.004, '#050505', 0, 0.045 - slot * 0.013, 0.024, mic);
    const ptt = this.box(0.014, 0.05, 0.03, '#2c2b28', -0.05, 0.0, 0, mic);
    hit(ptt);
    // The coiled cord, from the bottom of the mic down and back into the radio's side.
    for (let coil = 0; coil < 16; coil += 1) {
      const t = coil / 15;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.004, 4, 8), ps1Material('#111'));
      ring.position.set(0.44 - t * 0.1 + Math.sin(t * Math.PI) * 0.03, -0.07 - Math.sin(t * Math.PI) * 0.06, 0.04 - t * 0.03);
      ring.rotation.y = 1.3;
      radio.add(ring);
    }
  }

  private pointer(event: PointerEvent): THREE.Vector2 {
    const rect = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -(((event.clientY - rect.top) / rect.height) * 2 - 1));
  }

  private hit(event: PointerEvent): THREE.Object3D | null {
    this.raycaster.setFromCamera(this.pointer(event), this.bars?.camera ?? this.camera);
    return this.raycaster.intersectObjects(this.bars?.clickable ?? this.clickable, false)[0]?.object ?? null;
  }

  /** Whether the pointer is over the dash's own surface (not the clear sky above the sides). */
  private onDash(event: MouseEvent): boolean {
    const rect = this.canvas.getBoundingClientRect();
    if (event.clientY < rect.top || event.clientX < rect.left || event.clientX > rect.right) return false;
    const pointer = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -(((event.clientY - rect.top) / rect.height) * 2 - 1));
    this.raycaster.setFromCamera(pointer, this.bars?.camera ?? this.camera);
    return this.raycaster.intersectObjects(this.bars ? this.bars.scene.children : [...this.scene.children, ...this.front.children], true).length > 0;
  }

  private click(event: PointerEvent): void {
    const target = this.hit(event);
    const action = target?.userData.action as string | undefined;
    if (action === 'farol') this.actions.lamps();
    else if (action === 'giroflex') this.actions.siren();
    else if (action === 'sirene') this.actions.tone();
    else if (action === 'holofote') this.actions.spotlight();
    else if (action === 'ignicao') this.actions.ignition();
    else if (action === 'setaCima') this.actions.turn('right');
    else if (action === 'setaBaixo') this.actions.turn('left');
    else if (action === 'cinto') this.actions.belt();
    else if (action === '4x4') this.actions.awd();
    else if (action === 'alerta') this.actions.hazard();
    else if (action === 'limpador') this.actions.wiper();
    else if (action === 'radio') this.toggleRadio(this.reach);
    else this.menu.classList.remove('open');
  }

  /** R, or a click on the radio: what to call, over it. */
  toggleRadio(reach: boolean, offered = this.offered): void {
    if (!reach) {
      this.radioText.set('Fora do alcance: entre na viatura ou encoste na janela do motorista.', '#5a8a4a');
      // Shown until the next line from the base, or the next update.
      this.lastRadio = '\u0000';
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const at = this.radioOnScreen();
    this.menu.style.left = `${rect.left + ((at.x + 1) / 2) * rect.width}px`;
    this.menu.style.bottom = `${window.innerHeight - rect.top + 6}px`;
    this.offer(offered);
    this.menu.classList.toggle('open');
  }

  /** The buttons for a call are there only while the Central is offering one. */
  private offer(offered: boolean): void {
    this.offered = offered;
    for (const button of this.menu.querySelectorAll<HTMLButtonElement>('[data-call="answer"],[data-call="pass"]')) button.style.display = offered ? '' : 'none';
  }

  update(state: DashState, dt: number): void {
    this.shown = state;
    this.speed.needle.rotation.z = needleAngle(state.kmh, 160);
    this.revs.needle.rotation.z = needleAngle(state.rpm / 1000, 6);
    const fuel = state.tank > 0 ? state.fuel / state.tank : 0;
    this.fuelNeedle.rotation.z = 0.9 - fuel * 1.8;
    this.tempNeedle.rotation.z = 0.9 - (0.35 + state.heat * 0.65) * 1.8;
    this.gear.set(state.gear);
    if (state.night !== this.night) {
      this.night = state.night;
      for (const dial of this.dials) (dial.face.material as THREE.MeshBasicMaterial).map = state.night ? dial.night : dial.day;
      // At night the cabin is dark and only the instruments glow.
      this.ambient.intensity = state.night ? 0.45 : 1.6;
      this.key.intensity = state.night ? 0.2 : 1.4;
    }
    const lit: Record<string, boolean> = {
      motor: state.health < 0.5,
      agua: state.heat > 0.5 || state.radiatorLeak,
      tanque: state.fuelLeak,
      reserva: fuel < 0.15,
      freio: state.handbrake,
      fogo: state.burning,
      esquerda: state.left,
      direita: state.right,
      farol: state.lamps,
      giroflex: state.siren,
      '4x4': state.awd,
      cinto: !state.belted && (!state.moving || performance.now() % 800 < 450),
      alerta: state.hazard,
    };
    for (const [name, lamp] of Object.entries(this.lamps)) {
      const on = lit[name] ?? false;
      lamp.label.set(lamp.text, on ? lamp.color : '#6a655c');
      lamp.mesh.position.z = lamp.mesh.userData.action ? (on ? 0.02 : 0.03) : 0.012;
    }
    const level: Record<string, number> = {
      farol: state.lamps ? 1 : 0,
      giroflex: state.giroflex ? 1 : 0,
      sirene: state.sirenTone,
      holofote: state.searchlight ? 1 : 0,
    };
    // The symbols: the hazard's triangle blinks with the lamps, the others stay lit.
    const shine: Record<string, boolean> = { farol: state.lamps, giroflex: state.giroflex, sirene: state.giroflex && state.sirenTone > 0, holofote: state.searchlight, alerta: state.hazard };
    for (const [name, icon] of Object.entries(this.icons)) {
      const on = shine[name] ?? false;
      if (icon.lit !== on) icon.paint(on);
      icon.lit = on;
    }
    if (this.hazardCap) {
      this.hazardCap.position.z = state.hazardOn ? 0.02 : 0.026;
      (this.hazardCap.material as THREE.MeshLambertMaterial).color?.set(state.hazard ? '#d8321e' : '#8a1a12');
    }
    this.ignitionKey.rotation.z = state.ignition ? -Math.PI / 2 : 0;
    for (const [name, toggle] of Object.entries(this.toggles)) {
      // Down is off; a two-way switch goes straight up.
      const step = Math.min(toggle.positions - 1, level[name] ?? 0) / (toggle.positions - 1);
      toggle.pivot.rotation.x = 0.55 - step * 1.1;
    }
    this.reach = state.radioReach;
    this.ride(state, dt);
    this.info.set(state.info);
    this.wheel.rotation.z = state.steer * 5;
    this.turnStalk.rotation.z = -STALK_LEAN + (state.indicator === 'right' ? 0.18 : state.indicator === 'left' ? -0.18 : 0);
    const out = state.wiper * WIPER.push;
    this.wiperStalk.position.set(WIPER.x + Math.cos(WIPER.lean) * out, WIPER.y + Math.sin(WIPER.lean) * out, 0.165);
    // The H gate: 1 3 5 across the top, 2 4 R along the bottom.
    const gate: Record<string, [number, number]> = { '1': [-1, 1], '2': [-1, -1], '3': [0, 1], '4': [0, -1], '5': [1, 1], R: [1, -1] };
    const [column, row] = gate[state.gear] ?? [0, 0];
    this.lever.rotation.z = -column * 0.22;
    this.lever.rotation.x = -row * 0.25;
    this.offer(state.offered);
    const blitz = this.menu.querySelector<HTMLButtonElement>('[data-call="blitz"]');
    if (blitz) blitz.textContent = state.blitz ? '5 Desmontar blitz' : '5 Montar blitz';
    const closed = this.menu.querySelector<HTMLButtonElement>('[data-call="closure"]');
    if (closed) closed.textContent = state.closed ? '6 Liberar a pista' : '6 Interditar a pista';
    if (!state.radioReach) this.menu.classList.remove('open');
    this.heard = Math.max(0, this.heard - dt);
    (this.rx.material as THREE.MeshBasicMaterial).color.set(this.heard > 0 && Math.floor(this.heard * 8) % 2 === 0 ? '#5aff5a' : '#173a17');
    (this.tx.material as THREE.MeshBasicMaterial).color.set(this.menu.classList.contains('open') ? '#ff3a2a' : '#3a1410');
    if (state.radioLine !== this.lastRadio) {
      if (state.radioLine) this.heard = 2;
      this.lastRadio = state.radioLine;
      this.radioText.set(state.radioLine || 'PRB · CANAL 2');
    }
    // Hits shake the dash with the car.
    this.shake = Math.max(this.shake * Math.exp(-6 * dt), state.jolt);
    const jolt = this.shake * this.shake * 0.004;
    this.camera.position.set((Math.random() - 0.5) * jolt, 0.16 + (Math.random() - 0.5) * jolt, this.distance);
    this.camera.lookAt(0, 0.01, 0);
    this.orbit += dt * 0.5;
  }

  /** Puts the ridden motorcycle's handlebars in the strip, or the car's dashboard back. */
  private ride(state: DashState, dt: number): void {
    const { bike } = state;
    const key = bike && `${bike.kind} ${bike.paint}`;
    let bars = key ? this.bikes.get(key) : null;
    if (bike && key && !bars) this.bikes.set(key, (bars = new Bars3D(bike.kind, bike.paint)));
    if (this.bars !== (bars ?? null)) {
      this.bars = bars ?? null;
      // The strip's height is another: fit() works it out again.
      this.width = 0;
      this.menu.classList.remove('open');
    }
    bars?.update(state, dt, this.menu.classList.contains('open'));
  }

  /** The picture the ridden motorcycle's mirrors want; null in anything else. */
  get rear(): { w: number; h: number; spread: number } | null {
    return this.bars?.rear ?? null;
  }

  /** Shows in those mirrors what is behind. */
  reflect(picture: HTMLCanvasElement): void {
    this.bars?.reflect(picture);
  }

  /** Draws the dash, then the miniature of `car` (its meshes on MINI_LAYER) on its screen. */
  render(road: THREE.Scene, car: THREE.Object3D): void {
    const renderer = this.renderer;
    this.fit();
    renderer.setScissorTest(false);
    renderer.clear();
    if (this.bars) return renderer.render(this.bars.scene, this.bars.camera);
    renderer.render(this.scene, this.camera);
    // The screen's corners, projected, give the miniature's viewport.
    const [a, b] = this.screenCorners.map((corner) => corner.clone().project(this.camera));
    if (!a || !b) return;
    const x = ((a.x + 1) / 2) * this.width;
    const y = ((b.y + 1) / 2) * this.height;
    const w = ((b.x - a.x) / 2) * this.width;
    const h = ((a.y - b.y) / 2) * this.height;
    this.screen = { x, y, w, h };
    const at = car.getWorldPosition(new THREE.Vector3());
    this.mini.aspect = w / h;
    this.mini.updateProjectionMatrix();
    this.mini.position.set(at.x + Math.sin(this.orbit) * 7.5, at.y + 4.5, at.z + Math.cos(this.orbit) * 7.5);
    this.mini.lookAt(at.x, at.y + 0.6, at.z);
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.setScissorTest(true);
    renderer.setClearColor('#0b100c', 1);
    renderer.clear();
    renderer.render(road, this.mini);
    renderer.setClearColor('#000000', 0);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, this.width, this.height);
    // Over everything, the screen included: the stalks, and the wheel in front of them.
    renderer.clearDepth();
    renderer.render(this.front, this.camera);
  }
}
