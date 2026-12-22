import * as THREE from 'three';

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
 * The top-down camera, as in Precinct: it follows the car from above, a little
 * ahead of where it is going. The scroll wheel zooms a little in or out. The
 * mouse buttons are for orders (right: stop that vehicle), not for the view.
 * It turns with the car, so ahead is always up the screen; G fixes north up instead.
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
  /** Backs off further while aiming a gun that reaches far (set each frame by the game). */
  reach = 1;
  private reachNow = 1;
  /** Right click: the game decides what it means (the order to stop). */
  onRightClick: (() => void) | null = null;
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
        this.zoomTarget = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoomTarget * (event.deltaY > 0 ? 1.06 : 1 / 1.06)));
      },
      { passive: false },
    );
    window.addEventListener('keydown', (event) => {
      if (event.code === 'KeyC' && this.zoomKey) this.zoomTarget = 1;
    });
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
   * the car points, or where the officer walks (null: the view stays as it is).
   */
  update(dt: number, target: THREE.Vector3, velocity: THREE.Vector3, facing: number | null, close = false, pace = 1): void {
    const wanted = this.follows ? facing : Math.PI;
    if (wanted !== null) {
      const off = Math.atan2(Math.sin(wanted - this.heading), Math.cos(wanted - this.heading));
      // Never as fast as the car spins: the view would make one sick. `pace` slows it (on foot).
      const most = TURN_MAX * pace * dt;
      this.heading += Math.max(-most, Math.min(most, off * (1 - Math.exp(-TURN_EASE * pace * dt))));
    }
    const upX = Math.sin(this.heading);
    const upZ = Math.cos(this.heading);
    const ease = 1 - Math.exp(-3 * dt);
    this.zoom += (this.zoomTarget - this.zoom) * (1 - Math.exp(-8 * dt));
    this.reachNow += (this.reach - this.reachNow) * (1 - Math.exp(-4 * dt));
    const closer = Math.max(0, Math.min(1, (1 - this.zoom) / (1 - ZOOM_MIN)));
    const further = Math.max(0, Math.min(1, (this.zoom - 1) / (ZOOM_MAX - 1)));
    const tilt = (1 + IN_BACK * closer) * (1 - OUT_BACK * further);
    this.closer = closer;
    this.height += ((close ? 27 : HEIGHT) * this.zoom * (1 - IN_LOWER * closer) * this.reachNow - this.height) * ease;
    this.back += ((close ? 14 : BACK) * this.zoom * tilt * this.reachNow - this.back) * ease;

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
  }
}
