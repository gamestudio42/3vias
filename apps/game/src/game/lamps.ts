import * as THREE from 'three';
import { onLand } from '../render/ps1';

/**
 * A vehicle's lamps: headlamps, tail and brake lamps, reversing lamps and indicators.
 * From above a lamp's face is under a pixel, so each lit lamp also throws light around it
 * (a cheap trick: a glowing shape, not a real light).
 */

/** What the driver is showing. */
export interface Signals {
  /** Headlamps and tail lamps. */
  on: boolean;
  brake: boolean;
  reverse: boolean;
  /** Indicators, already blinking (true while the lamp is lit). */
  left: boolean;
  right: boolean;
}

function canvasTexture(width: number, height: number, alpha: (x: number, y: number) => number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(width, height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      image.data.fill(255, at, at + 3);
      image.data[at + 3] = Math.round(255 * Math.max(0, Math.min(1, alpha((x + 0.5) / width, (y + 0.5) / height))));
    }
  }
  context.putImageData(image, 0, 0);
  return new THREE.CanvasTexture(canvas);
}

/** The headlamp's reach and the width of its light at the far end, m. */
const REACH = 15;
const SPREAD = 5.2;
/** The width of the light at the lamp itself, m. */
const MOUTH = 0.3;

// The canvas top is the lamp end (on the flat plane it lands nearest the car). The light
// leaves the lamp as wide as the lamp and opens ahead, with soft edges.
const BEAM = canvasTexture(64, 128, (x, y) => {
  const half = (MOUTH + (SPREAD - MOUTH) * y ** 0.85) / SPREAD / 2;
  const across = Math.abs(x - 0.5) / half;
  return across >= 1 ? 0 : (1 - across * across) * (1 - y) ** 1.2 * 0.8;
});
const GLOW = canvasTexture(32, 32, (x, y) => (1 - Math.hypot(x - 0.5, y - 0.5) * 2) ** 1.5 || 0);

const PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

function glow(map: THREE.Texture, color: THREE.ColorRepresentation): THREE.MeshBasicMaterial {
  return onLand(new THREE.MeshBasicMaterial({ map, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
}
const HEAD = glow(BEAM, '#fff0c8');
const TAIL = glow(GLOW, '#ff3c1e');
const BRAKE = glow(GLOW, '#ff2010');
const REVERSE = glow(GLOW, '#f4f2ff');
const BLINK = glow(GLOW, '#ff9a10');

/** Head and tail light read at night (by day in the rain, a hint); signals read by day too. */
export function setLampLevels(darkness: number, wet: number): void {
  HEAD.opacity = Math.min(1, darkness * 1.1 + wet * 0.12);
  TAIL.opacity = Math.min(0.6, darkness * 0.66 + wet * 0.2);
}

type Kind = 'head' | 'tail' | 'brake' | 'reverse' | 'left' | 'right';

export class Lamps {
  private readonly glows: { lamp: THREE.Mesh; mesh: THREE.Mesh; kind: Kind }[] = [];

  /** `lights` hang from `root`, whose world matrices must be up to date. */
  constructor(
    private readonly root: THREE.Object3D,
    private readonly lights: THREE.Mesh[],
  ) {
    for (const lamp of lights) {
      const at = root.worldToLocal(lamp.getWorldPosition(new THREE.Vector3()));
      const type = lamp.userData.lamp as string | undefined;
      if (type === 'head') {
        // From the lamp down to the road ahead: seen from any side it leaves the lamp itself.
        const beam = this.add(lamp, 'head', HEAD, SPREAD, REACH);
        beam.position.set(at.x, (at.y + 0.06) / 2, at.z + REACH / 2);
        beam.rotation.x = Math.atan2(at.y - 0.06, REACH);
      } else if (type === 'tail') {
        this.add(lamp, 'tail', TAIL, 1.2, 1.2).position.set(at.x, at.y, at.z - 0.3);
        this.add(lamp, 'brake', BRAKE, 1.9, 1.9).position.set(at.x, at.y, at.z - 0.35);
      } else if (type === 'reverse') {
        this.add(lamp, 'reverse', REVERSE, 1.7, 3).position.set(at.x, at.y * 0.6, at.z - 1);
      } else if (type === 'indicator') {
        // The model's +x is its left. Clear of the body, at the corner.
        const side = at.x > 0 ? 1 : -1;
        lamp.userData.side = side > 0 ? 'left' : 'right';
        this.add(lamp, side > 0 ? 'left' : 'right', BLINK, 1.5, 1.5).position.set(at.x + side * 0.25, at.y, at.z + Math.sign(at.z) * 0.25);
      }
    }
  }

  private add(lamp: THREE.Mesh, kind: Kind, material: THREE.Material, width: number, length: number): THREE.Mesh {
    const mesh = new THREE.Mesh(PLANE, material);
    mesh.scale.set(width, 1, length);
    mesh.renderOrder = 2;
    mesh.visible = false;
    this.root.add(mesh);
    this.glows.push({ lamp, mesh, kind });
    return mesh;
  }

  update(signals: Signals, upright: boolean): void {
    const lit: Record<Kind, boolean> = {
      head: signals.on,
      tail: signals.on,
      brake: signals.brake,
      reverse: signals.reverse,
      left: signals.left,
      right: signals.right,
    };
    for (const { lamp, mesh, kind } of this.glows) mesh.visible = lit[kind] && upright && !lamp.userData.broken;
    for (const lamp of this.lights) {
      const base = lamp.userData.color as THREE.Color | undefined;
      if (lamp.userData.broken || !base) continue;
      const color = (lamp.material as THREE.MeshBasicMaterial).color;
      // Unlit, a lamp's face is its dull glass.
      switch (lamp.userData.lamp) {
        case 'head':
          color.set(signals.on ? '#fffbe8' : base);
          break;
        case 'tail':
          color.set(signals.brake ? '#ff5a40' : signals.on ? '#e02a18' : base);
          break;
        case 'reverse':
          color.set(signals.reverse ? '#ffffff' : base);
          break;
        default:
          color.set(lit[lamp.userData.side as 'left' | 'right'] ? '#ffc040' : base);
      }
    }
  }
}
