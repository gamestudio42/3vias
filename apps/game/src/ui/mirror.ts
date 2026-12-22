import * as THREE from 'three';
import { setSnapResolution } from '../render/ps1';

/**
 * The top of the car from the inside (owner, 21/12: "só o central", "meio que o teto do carro,
 * pegando bem pouquinho da parte de cima"): a thin strip of the roof lining along the top of the
 * screen, and the central mirror hanging from it with what comes behind, live.
 *
 * The mirror's picture is drawn by the game's own renderer in a corner of the view, copied here,
 * and then the view is drawn over it: one more pass of the scene, but no second copy of it.
 */

/** Screen pixels to each pixel of the mirror: finer than the road's, or a far car is a smudge. */
const GRAIN = 1.25;
/** How wide the mirror sees, side to side. */
const SPREAD = (52 * Math.PI) / 180;
/**
 * The picture is a slice of a much taller one. The land lifts the vertices in the shader, so three
 * culls by where things would be on flat ground: the tall view keeps what a slope brings in.
 */
const TALL = 44;
/** Where the eye is: just past the car's tail, so the car itself is never in the way. */
const EYE = 1.55;
const PAST_TAIL = 0.15;

export interface Behind {
  x: number;
  z: number;
  heading: number;
  /** Half the car's length, m. */
  halfLength: number;
  /** How the road behind climbs away from the car, rise over run. */
  slope: number;
}

/** What lies behind the vehicle, drawn small: the central mirror's picture, and the motorcycles' two. */
export class RearView {
  private readonly camera = new THREE.PerspectiveCamera(TALL, 1, 0.3, 170);
  readonly picture = document.createElement('canvas');
  private readonly p: CanvasRenderingContext2D;
  private readonly size = new THREE.Vector2();
  private turn = false;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.p = this.picture.getContext('2d')!;
  }

  /**
   * A picture this many pixels across, seeing `spread` rad side to side; false on the frames it skips.
   * Call right before the view itself is drawn: it borrows the view's canvas.
   */
  shoot(scene: THREE.Scene, from: Behind, across: number, high: number, spread = SPREAD): boolean {
    // Every other frame is plenty for a mirror, and halves what it costs.
    this.turn = !this.turn;
    if (!this.turn) return false;
    const { renderer, camera, picture, size } = this;
    renderer.getSize(size);
    const w = Math.min(size.x, Math.round(across));
    const h = Math.min(size.y, Math.round(high));
    if (picture.width !== w || picture.height !== h) {
      picture.width = w;
      picture.height = h;
    }

    const tall = Math.round((w * Math.tan((TALL * Math.PI) / 360)) / Math.tan(spread / 2));
    camera.aspect = w / tall;
    camera.updateProjectionMatrix();
    const ahead = { x: Math.sin(from.heading), z: Math.cos(from.heading) };
    const back = from.halfLength + PAST_TAIL;
    camera.position.set(from.x - ahead.x * back, EYE, from.z - ahead.z * back);
    // A touch down, so the road fills the lower half; and along the slope, as the car sits on it.
    camera.lookAt(camera.position.x - ahead.x * 20, EYE + (from.slope - 0.035) * 20, camera.position.z - ahead.z * 20);
    renderer.setViewport(0, Math.round((h - tall) / 2), w, tall);
    renderer.setScissor(0, 0, w, h);
    renderer.setScissorTest(true);
    setSnapResolution(w, tall);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size.x, size.y);
    setSnapResolution(size.x, size.y);
    // A mirror: left stays left.
    this.p.setTransform(-1, 0, 0, 1, w, 0);
    this.p.drawImage(renderer.domElement, 0, size.y - h, w, h, 0, 0, w, h);
    return true;
  }
}

export class Mirror {
  readonly rear: RearView;
  private readonly g: CanvasRenderingContext2D;
  private shown = true;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    renderer: THREE.WebGLRenderer,
  ) {
    this.g = canvas.getContext('2d')!;
    this.rear = new RearView(renderer);
  }

  show(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    this.canvas.style.display = on ? 'block' : 'none';
  }

  /** Call right before the view itself is drawn. */
  render(scene: THREE.Scene, from: Behind): void {
    const { canvas } = this;
    const width = window.innerWidth;
    const glassWidth = Math.round(Math.max(180, Math.min(295, width * 0.2)));
    const glassHeight = Math.round(glassWidth * 0.22);
    if (!this.rear.shoot(scene, from, glassWidth / GRAIN, glassHeight / GRAIN)) return;
    if (canvas.width !== width || canvas.height !== glassHeight + 18) {
      canvas.width = width;
      canvas.height = glassHeight + 18;
    }
    this.draw(width, glassWidth, glassHeight);
  }

  private draw(width: number, w: number, h: number): void {
    const { g } = this;
    const middle = width / 2;
    g.clearRect(0, 0, width, this.canvas.height);
    // The roof lining, arched: thinner in the middle, and the windscreen's rubber along its edge.
    const edge = (): void => {
      g.beginPath();
      g.moveTo(0, 14);
      g.quadraticCurveTo(width * 0.16, 5, middle, 4);
      g.quadraticCurveTo(width * 0.84, 5, width, 14);
    };
    edge();
    g.lineTo(width, 0);
    g.lineTo(0, 0);
    g.closePath();
    g.fillStyle = '#4b463d';
    g.fill();
    edge();
    g.lineWidth = 3;
    g.strokeStyle = '#161513';
    g.stroke();
    // The stem, the shell and the glass.
    const x = Math.round(middle - w / 2);
    const y = 9;
    g.fillStyle = '#161513';
    g.fillRect(middle - 11, 0, 22, 5);
    g.fillRect(middle - 4, 4, 8, 5);
    const shell = (grow: number): void => {
      g.beginPath();
      g.roundRect(x - grow, y - grow, w + grow * 2, h + grow * 2, 6 + grow);
    };
    shell(4);
    g.fillStyle = '#161513';
    g.fill();
    shell(2.5);
    g.strokeStyle = '#3a3732';
    g.lineWidth = 1;
    g.stroke();
    g.save();
    shell(0);
    g.clip();
    g.imageSmoothingEnabled = false;
    g.drawImage(this.rear.picture, x, y, w, h);
    g.restore();
  }
}
