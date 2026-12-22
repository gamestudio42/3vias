import * as THREE from 'three';
import { setSnapResolution } from '../render/ps1';

const HEIGHT = 38;
const BACK = 20;
/**
 * The scroll wheel's reach: a small zoom, never a different view (owner, 20/12). Out, the view
 * turns more straight down; in, it drops a little behind the car (owner, 21/12: "aproximar poderia
 * jogar a câmera um pouquinho por trás... mas pouco, não é primeira pessoa").
 */
const ZOOM_MIN = 0.65;
const ZOOM_MAX = 1.35;
/** At the closest zoom the camera is this much further back and this much lower, as shares. */
const IN_BACK = 0.8;
const IN_LOWER = 0.3;
/** At the furthest zoom it pulls this share of its distance back in, looking straighter down. */
const OUT_BACK = 0.4;
/** How fast the view comes round behind the car: its share per second, and the most, rad/s. */
const TURN_EASE = 2.4;
const TURN_MAX = 1.5;
const FOLLOW_KEY = 'tresvias.camera';

/**
 * On foot (owner, 22/12: "não segue o policial pelas costas... como em outros jogos em 3ª pessoa"):
 * right behind the officer, turning with the mouse and he with it, so what he faces is what shows.
 */
const FOOT = {
  /** The view turns about a point this high on him: standing, crouched. */
  eye: 1.95,
  eyeLow: 1.5,
  /** Metres higher, to see over a car that stands right behind him. */
  lift: 0.8,
  /** Radians per pixel of the mouse, through a lens of `lens` degrees. */
  turn: 0.0024,
  lens: 55,
  /** Without the mouse held by the page, its edge turns the view: from this far out, at most rad/s. */
  edge: 0.8,
  edgeTurn: 2.4,
  /** Aiming, the sights roam this far from the middle of the screen (1: its edge) before the view turns. */
  roamX: 0.42,
  roamY: 0.5,
} as const;

/** One way of standing behind him. */
interface FootRig {
  /** Metres behind him and to his right, and the lens in degrees: walking, and with the sights up. */
  back: number;
  side: number;
  lens: number;
  aimBack: number;
  aimSide: number;
  /** With the sights up the camera comes down by this much, rad, and the lens is this one at 0 m of reach, less so much a metre. */
  aimDrop: number;
  aimLens: number;
  aimLensPerMetre: number;
  aimLensLeast: number;
  /**
   * How far down it looks: at first, the least and the most, rad. Below `low` the camera goes down
   * no more and only looks up.
   */
  start: number;
  low: number;
  up: number;
  down: number;
  /** It looks this much over his head, rad: he stands low in the picture and what is ahead shows. */
  over: number;
  /** The wheel's reach. */
  near: number;
  far: number;
}
/**
 * F2 changes between them. 'medio' (owner, 22/12: "ainda quero eles pequenos tipo foxhole"): high and
 * far, coming down and closer to aim. 'perto': at his shoulder, as in most third-person games.
 */
export const RIGS = {
  medio: { back: 10, side: 0.4, lens: 45, aimBack: 6.8, aimSide: 0.55, aimDrop: 0.14, aimLens: 44, aimLensPerMetre: 0.11, aimLensLeast: 34, start: 0.42, low: -0.04, up: -0.35, down: 1.15, over: 0.09, near: 0.6, far: 1.6 },
  perto: { back: 5.2, side: 0.55, lens: 55, aimBack: 2.7, aimSide: 0.75, aimDrop: 0, aimLens: 46, aimLensPerMetre: 0.22, aimLensLeast: 26, start: 0.14, low: -0.3, up: -0.45, down: 1, over: 0, near: 0.6, far: 2.4 },
} satisfies Record<string, FootRig>;
export type RigName = keyof typeof RIGS;
const RIG_KEY = 'tresvias.camera.ape';
/** Seconds to go from the view over the car to the one behind the officer, and back. */
const SWAP = 0.6;

/** What the view behind the officer must not go through or under, asked of the game. */
export interface FootSpace {
  /** Something solid at this spot, this high above the ground he stands on. */
  solid(x: number, y: number, z: number): boolean;
  /** How high the ground is there, against the ground he stands on. */
  ground(x: number, z: number): number;
}

/**
 * The top-down camera, as in Precinct: it follows the car from above, a little
 * ahead of where it is going. The scroll wheel zooms a little in or out. The
 * mouse buttons are for orders (right: stop that vehicle), not for the view.
 * It turns with the car, so ahead is always up the screen; G fixes north up instead.
 * On foot it comes down behind the officer (`behind`), and the mouse turns it.
 */
export class TopDownCamera {
  readonly camera: THREE.PerspectiveCamera;
  private readonly ahead = new THREE.Vector3();
  /** Where the mouse is, in screen coordinates from -1 to 1. */
  readonly cursor = new THREE.Vector2();
  /** The wheel's zoom: 1, a little closer below it, a little further above. */
  private zoom = 1;
  private zoomTarget = 1;
  /** 0 at the normal zoom, 1 at the closest: how far the view has dropped behind the car. */
  private closer = 0;
  /** Right click: the game decides what it means (the order to stop). */
  onRightClick: (() => void) | null = null;
  /** Behind the officer: the mouse turns the view instead of pointing at things. */
  foot = false;
  /** Something to click is open: the mouse is for that, not for turning. */
  hold = false;
  /** How far down it looks there, rad, and how far the wheel has moved it out. */
  rigName: RigName = localStorage.getItem(RIG_KEY) === 'perto' ? 'perto' : 'medio';
  private pitch: number = this.rig.start;
  private footZoom = 1;
  private footBack: number = this.rig.back;
  private footEye: number = FOOT.eye;
  /** 0 .. 1: the share of that distance free of walls and vehicles. */
  private room = 1;
  /** Which shoulder it looks over: 1 the right, -1 the left; how far to that side it is, and how far up. */
  private over = 1;
  private sideNow: number = this.rig.side;
  private liftNow = 0;
  /** Metres from his head: too near, he is not drawn. */
  gap = Infinity;
  /** Where the sights are on the screen, -1 .. 1 each way: the middle, but for when he aims. */
  readonly aim = new THREE.Vector2();
  private aiming = false;
  /** 0 walking .. 1 with the sights up. */
  private sighted = 0;
  /** The view it is leaving, from the target, while one gives way to the other. */
  private swap = 0;
  private readonly leftAt = new THREE.Vector3();
  private readonly leftTurn = new THREE.Quaternion();
  private readonly lastTarget = new THREE.Vector3();
  onLeftClick: (() => void) | null = null;
  onLeftUp: (() => void) | null = null;
  /** The left button is down (automatic fire). */
  held = false;
  /** The right button held down: on foot with a gun, aiming. */
  aimHeld = false;
  /** C puts the zoom back; on foot it crouches instead. */
  zoomKey = true;
  /** Metres of shake left, from crashes; it dies away quickly. */
  private trauma = 0;
  /** Current height and distance back; closer when the officer is on foot. */
  private height = HEIGHT;
  private back = BACK;

  /** The heading that points up the screen, and whether it goes round with the car. */
  heading = Math.PI;
  follows = localStorage.getItem(FOLLOW_KEY) !== 'norte';

  toggleFollow(): void {
    this.follows = !this.follows;
    localStorage.setItem(FOLLOW_KEY, this.follows ? 'viatura' : 'norte');
  }

  /** Straight behind the car at once (a new start), or north up. */
  settle(heading: number): void {
    this.heading = this.follows ? heading : Math.PI;
  }

  constructor(element: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(45, 16 / 9, 8, 260);
    element.addEventListener('contextmenu', (event) => event.preventDefault());
    element.addEventListener('pointermove', (event) => {
      this.look(event.movementX, event.movementY);
      if (document.pointerLockElement) return;
      this.cursor.set((event.clientX / window.innerWidth) * 2 - 1, -((event.clientY / window.innerHeight) * 2 - 1));
    });
    // Mouse events, not pointer ones: a second button pressed while one is held (shooting
    // while aiming) comes as a pointermove, never a pointerdown.
    element.addEventListener('mousedown', (event) => {
      this.cursor.set((event.clientX / window.innerWidth) * 2 - 1, -((event.clientY / window.innerHeight) * 2 - 1));
      if (event.button === 2) {
        this.aimHeld = true;
        this.onRightClick?.();
      }
      if (event.button === 0) {
        this.held = true;
        this.onLeftClick?.();
      }
    });
    window.addEventListener('mouseup', (event) => {
      if (event.button === 0) {
        if (this.held) this.onLeftUp?.();
        this.held = false;
      }
      if (event.button === 2) this.aimHeld = false;
    });
    element.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        if (this.foot) {
          this.footZoom = Math.max(this.rig.near, Math.min(this.rig.far, this.footZoom * (event.deltaY > 0 ? 1.1 : 1 / 1.1)));
          return;
        }
        this.zoomTarget = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoomTarget * (event.deltaY > 0 ? 1.06 : 1 / 1.06)));
      },
      { passive: false },
    );
    window.addEventListener('keydown', (event) => {
      if (event.code === 'KeyC' && this.zoomKey) this.zoomTarget = 1;
    });
  }

  get rig(): FootRig {
    return RIGS[this.rigName];
  }
  swapRig(): RigName {
    this.rigName = this.rigName === 'medio' ? 'perto' : 'medio';
    localStorage.setItem(RIG_KEY, this.rigName);
    this.pitch = this.rig.start;
    this.footZoom = 1;
    return this.rigName;
  }

  /** The mouse moved this many pixels: behind the officer, the view turns. */
  look(x: number, y: number): void {
    if (!this.foot || this.hold) return;
    // Aiming, the mouse moves the sights over the screen (owner, 22/12: "liberar a mira para o cursor
    // decidir"); only what goes past their limits turns the view.
    if (this.aiming) {
      const to = new THREE.Vector2(this.aim.x + (x * 2) / window.innerWidth, this.aim.y - (y * 2) / window.innerHeight);
      this.aim.set(Math.max(-FOOT.roamX, Math.min(FOOT.roamX, to.x)), Math.max(-FOOT.roamY, Math.min(FOOT.roamY, to.y)));
      x = ((to.x - this.aim.x) * window.innerWidth) / 2;
      y = (-(to.y - this.aim.y) * window.innerHeight) / 2;
    }
    // Through a longer lens the same hand moves the view less.
    const scale = FOOT.turn * (this.camera.fov / FOOT.lens);
    this.heading -= x * scale;
    this.pitch = Math.max(this.rig.up, Math.min(this.rig.down, this.pitch + y * scale));
  }

  /** The line out of the camera through the sights. */
  aimLine(): THREE.Ray {
    this.camera.updateMatrixWorld();
    const at = this.camera.position;
    return new THREE.Ray(at.clone(), new THREE.Vector3(this.aim.x, this.aim.y, 0.5).unproject(this.camera).sub(at).normalize());
  }

  /** Into the view behind the officer, or out of it: from wherever the camera is now. */
  private enter(foot: boolean, target: THREE.Vector3): void {
    if (this.foot === foot) return;
    this.foot = foot;
    this.swap = this.lastTarget.distanceTo(target) < 12 ? 1 : 0;
    this.leftAt.copy(this.camera.position).sub(target);
    this.leftTurn.copy(this.camera.quaternion);
    this.camera.near = foot ? 0.25 : 8;
    if (foot) {
      this.pitch = this.rig.start;
      this.room = 1;
      this.sighted = 0;
      this.aim.set(0, 0);
      this.over = 1;
      this.sideNow = this.rig.side;
      this.liftNow = 0;
    } else {
      this.gap = Infinity;
      this.camera.fov = 45;
      this.ahead.set(0, 0, 0);
    }
    this.camera.updateProjectionMatrix();
  }

  /** The old view gives way to the new one, set just before. */
  private give(dt: number, target: THREE.Vector3): void {
    this.lastTarget.copy(target);
    if (this.swap <= 0) return;
    this.swap = Math.max(0, this.swap - dt / SWAP);
    const left = this.swap * this.swap * (3 - 2 * this.swap);
    this.camera.position.lerp(this.leftAt.clone().add(target), left);
    this.camera.quaternion.slerp(this.leftTurn, left);
  }

  /** Behind the officer at `target` (his feet). `reach`: of the gun he aims, m; null when he does not. */
  behind(dt: number, target: THREE.Vector3, facing: number, crouched: boolean, reach: number | null, space: FootSpace): void {
    // North up over the car: his own way is where it starts.
    if (!this.foot && !this.follows) this.heading = facing;
    this.enter(true, target);
    if (!this.hold && !document.pointerLockElement && document.hasFocus() && Math.abs(this.cursor.x) > FOOT.edge) {
      this.heading -= Math.sign(this.cursor.x) * ((Math.abs(this.cursor.x) - FOOT.edge) / (1 - FOOT.edge)) * FOOT.edgeTurn * dt;
    }
    const { rig } = this;
    const lens = reach === null ? rig.lens : Math.max(rig.aimLensLeast, rig.aimLens - reach * rig.aimLensPerMetre);
    const quick = 1 - Math.exp(-10 * dt);
    this.aiming = reach !== null;
    if (!this.aiming) {
      // The sights go back to the middle and the view turns by as much: he still faces the same thing.
      const half = Math.tan((this.camera.fov * Math.PI) / 360);
      this.heading -= this.aim.x * quick * half * this.camera.aspect;
      this.pitch = Math.max(rig.up, Math.min(rig.down, this.pitch - this.aim.y * quick * half));
      this.aim.multiplyScalar(1 - quick);
    }
    this.sighted += ((reach === null ? 0 : 1) - this.sighted) * quick;
    const back = reach === null ? rig.back * this.footZoom : rig.aimBack;
    this.footBack += (back - this.footBack) * quick;
    this.footEye += ((crouched ? FOOT.eyeLow : FOOT.eye) - this.footEye) * quick;
    const fov = this.camera.fov + (lens - this.camera.fov) * quick;
    if (Math.abs(fov - this.camera.fov) > 0.001) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
    // Aiming, it comes down behind him.
    const pitch = this.pitch - rig.aimDrop * this.sighted;
    const gaze = pitch - rig.over;
    const stand = Math.max(rig.low, pitch);
    const level = Math.cos(stand);
    const wide = rig.side + (rig.aimSide - rig.side) * this.sighted;
    const eye = new THREE.Vector3(target.x, target.y + this.footEye, target.z);
    // From him out to where the camera would like to be, over one shoulder or the other, stopping
    // short of what is in between. `from`: how high on him the line starts, that he is seen from.
    const arm = new THREE.Vector3();
    const clear = (side: number, lift: number, from: number): number => {
      arm.set(-cos * side - sin * level * this.footBack, Math.sin(stand) * this.footBack + lift, sin * side - cos * level * this.footBack);
      const length = arm.length();
      for (let d = 0.3; d <= length + 0.3; d += 0.15) {
        const t = Math.min(1, d / length);
        const y = target.y + from + (this.footEye + arm.y - from) * t;
        if (space.solid(eye.x + arm.x * t, y, eye.z + arm.z * t)) return Math.max(0.05, d - 0.3) / length;
      }
      return 1;
    };
    const chest = this.footEye * 0.62;
    // The shoulder it is over, unless the other one has clearly more room; over the top of a low
    // car right behind him; and failing all, in close.
    let over = this.over;
    let lift = 0;
    let free = clear(over * wide, 0, chest);
    if (free < 0.9) {
      const other = clear(-over * wide, 0, chest);
      if (other > Math.min(0.95, free + 0.25)) [over, free] = [-over, other];
    }
    if (free < 0.6) {
      const above = clear(over * wide, FOOT.lift, this.footEye + 0.35);
      if (above > free + 0.25) [lift, free] = [FOOT.lift, above];
    }
    this.over = over;
    this.sideNow += (over * wide - this.sideNow) * (1 - Math.exp(-8 * dt));
    this.liftNow += (lift - this.liftNow) * (1 - Math.exp(-8 * dt));
    // Changing shoulders or rising, it goes through what neither end does: where it is counts too.
    free = Math.min(free, clear(this.sideNow, this.liftNow, this.footEye + (this.liftNow > 0.1 ? 0.35 : 0)));
    // In at once, or the wall would show from inside; back out gently.
    this.room = free < this.room ? free : this.room + (free - this.room) * (1 - Math.exp(-5 * dt));
    const at = eye.clone().addScaledVector(arm, this.room);
    this.gap = at.distanceTo(eye);
    at.y = Math.max(at.y, target.y + space.ground(at.x, at.z) + 0.45);

    this.trauma *= Math.exp(-5 * dt);
    const jolt = this.trauma * this.trauma * 0.2;
    this.camera.position.set(at.x + (Math.random() - 0.5) * jolt, at.y + (Math.random() - 0.5) * jolt, at.z + (Math.random() - 0.5) * jolt);
    this.camera.lookAt(this.camera.position.x + sin * Math.cos(gaze), this.camera.position.y - Math.sin(gaze), this.camera.position.z + cos * Math.cos(gaze));
    this.give(dt, target);
  }

  private readonly wide = new THREE.PerspectiveCamera();
  /**
   * Draws the scene. The land lifts things in the shader, so three culls them by where they would be
   * on flat ground (ui/mirror.ts): from low down, a slope would come out with holes. There the
   * picture drawn is a much taller one, and the canvas shows its middle.
   */
  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const { camera, wide } = this;
    if (!this.foot) return renderer.render(scene, camera);
    const size = renderer.getSize(new THREE.Vector2());
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const tall = Math.round((size.y * Math.tan(Math.min(110, camera.fov + 55) * (Math.PI / 360))) / half / 2) * 2 + (size.y % 2);
    wide.fov = (Math.atan((half * tall) / size.y) * 360) / Math.PI;
    wide.aspect = size.x / tall;
    wide.near = camera.near;
    wide.far = camera.far;
    wide.updateProjectionMatrix();
    wide.position.copy(camera.position);
    wide.quaternion.copy(camera.quaternion);
    camera.updateMatrixWorld();
    renderer.setViewport(0, (size.y - tall) / 2, size.x, tall);
    setSnapResolution(size.x, tall);
    renderer.render(scene, wide);
    renderer.setViewport(0, 0, size.x, size.y);
    setSnapResolution(size.x, size.y);
  }

  /** Far back over the post's ground while building there, and back after. */
  overview(on: boolean): void {
    this.zoomTarget = on ? 2.1 : 1;
  }

  /** The point on the ground (y = 0) under the mouse. */
  groundUnderCursor(): THREE.Vector3 | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(this.cursor, this.camera);
    const point = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), point);
  }

  /** How far the view lurches ahead (m, world x and z): set each frame under hard braking. */
  private surgeTarget = new THREE.Vector3();
  private surgeNow = new THREE.Vector3();
  surge(x: number, z: number): void {
    this.surgeTarget.set(x, 0, z);
  }

  /** A crash shakes the view, more for a harder hit. */
  /** The options' "shake in crashes", 0..1. */
  shakeScale = 1;
  shake(amount: number): void {
    this.trauma = Math.min(2.5, this.trauma + amount * this.shakeScale);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Follows `target`; `velocity` (m/s) sets how far ahead the camera leads and `facing` where
   * the car points, (null: the view stays as it is).
   */
  update(dt: number, target: THREE.Vector3, velocity: THREE.Vector3, facing: number | null, close = false): void {
    this.enter(false, target);
    const wanted = this.follows ? facing : Math.PI;
    if (wanted !== null) {
      const off = Math.atan2(Math.sin(wanted - this.heading), Math.cos(wanted - this.heading));
      // Never as fast as the car spins: the view would make one sick.
      const most = TURN_MAX * dt;
      this.heading += Math.max(-most, Math.min(most, off * (1 - Math.exp(-TURN_EASE * dt))));
    }
    const upX = Math.sin(this.heading);
    const upZ = Math.cos(this.heading);
    const ease = 1 - Math.exp(-3 * dt);
    this.zoom += (this.zoomTarget - this.zoom) * (1 - Math.exp(-8 * dt));
    const closer = Math.max(0, Math.min(1, (1 - this.zoom) / (1 - ZOOM_MIN)));
    const further = Math.max(0, Math.min(1, (this.zoom - 1) / (ZOOM_MAX - 1)));
    const tilt = (1 + IN_BACK * closer) * (1 - OUT_BACK * further);
    this.closer = closer;
    this.height += ((close ? 27 : HEIGHT) * this.zoom * (1 - IN_LOWER * closer) - this.height) * ease;
    this.back += ((close ? 14 : BACK) * this.zoom * tilt - this.back) * ease;

    const lead = velocity.clone().multiplyScalar(0.6);
    if (lead.length() > 14) lead.setLength(14);
    this.ahead.lerp(lead, 1 - Math.exp(-3 * dt));

    // A hard stop throws the view a little ahead, and it settles back.
    this.surgeNow.lerp(this.surgeTarget, 1 - Math.exp(-6 * dt));
    this.surgeTarget.multiplyScalar(Math.exp(-4 * dt));
    const focus = target.clone().add(this.ahead).add(this.surgeNow);
    // The dashboard covers the bottom of the screen: aim a little lower so the car sits above it.
    // Tilted behind the car, the car would sink under the dash: aim further back still.
    focus.x -= upX * (4 + 5 * this.closer);
    focus.z -= upZ * (4 + 5 * this.closer);
    this.trauma *= Math.exp(-5 * dt);
    const jolt = this.trauma * this.trauma;
    const shakeX = (Math.random() - 0.5) * jolt;
    const shakeZ = (Math.random() - 0.5) * jolt;
    this.camera.position.set(focus.x - upX * this.back + shakeX, focus.y + this.height, focus.z - upZ * this.back + shakeZ);
    this.camera.lookAt(focus.x + shakeX * 0.5, focus.y, focus.z + shakeZ * 0.5);
    this.give(dt, target);
  }
}
