import * as THREE from 'three';
import { setLampLevels } from './lamps';
import { Vehicle } from './vehicle';

/**
 * The time of day and the rain. The clock runs at a shift's pace (8 hours in about
 * 13 minutes); the light, the fog and the sky colour follow it, and at night every
 * vehicle lights its lamps and throws a pool of light ahead (a cheap trick: a
 * glowing shape on the ground, not a real light, except on the patrol).
 */
const DAY = { fog: new THREE.Color('#9aa59a'), sky: 1.7, sun: 1.3 };
const DUSK = { fog: new THREE.Color('#9c8474'), sky: 0.9, sun: 0.5 };
const NIGHT = { fog: new THREE.Color('#0d121b'), sky: 0.16, sun: 0 };
const RAIN_FOG = new THREE.Color('#6c7472');

/** Game hours per real second: an 8-hour shift in about 13 minutes. */
export const HOURS_PER_SECOND = 0.6 / 60;
const DROPS = 900;
const RAIN_BOX = 46;

export class Sky {
  hour: number;
  raining = false;
  /** 0 at full day, 1 at full night. */
  darkness = 0;
  /** 0 dry, 1 pouring: eases in and out when the rain starts or stops. */
  wet = 0;
  private readonly rain: THREE.LineSegments;
  private readonly drops: Float32Array;
  private readonly fogColor = new THREE.Color();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly fog: THREE.Fog,
    private readonly hemisphere: THREE.HemisphereLight,
    private readonly sun: THREE.DirectionalLight,
    private readonly renderer: THREE.WebGLRenderer,
    hour = 16,
  ) {
    this.hour = hour;
    this.drops = new Float32Array(DROPS * 6);
    for (let index = 0; index < DROPS; index += 1) this.respawn(index, 0, 0, Math.random() * 22);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.drops, 3));
    const material = new THREE.LineBasicMaterial({ color: '#a9b8c4', transparent: true, opacity: 0, depthWrite: false });
    this.rain = new THREE.LineSegments(geometry, material);
    this.rain.frustumCulled = false;
    scene.add(this.rain);
  }

  /** "17:40" */
  get clock(): string {
    const minutes = Math.floor(((this.hour % 24) + 24) % 24 * 60);
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }

  get night(): boolean {
    return this.darkness > 0.5;
  }

  /** Light on in the dusk already, as drivers do. */
  get lampsOn(): boolean {
    return this.darkness > 0.25 || this.wet > 0.5;
  }

  update(dt: number, focus: THREE.Vector3): void {
    this.hour = (this.hour + dt * HOURS_PER_SECOND) % 24;
    const h = this.hour;
    // Day 7–17; dusk to 19, dawn from 5; night between.
    const fromDay = h >= 17 ? Math.min(1, (h - 17) / 2) : h < 7 ? Math.min(1, (7 - h) / 2) : 0;
    this.darkness = fromDay;
    const toDusk = Math.min(1, fromDay * 2);
    const toNight = Math.max(0, fromDay * 2 - 1);
    const lit = (key: 'sky' | 'sun'): number => {
      const a = DAY[key] + (DUSK[key] - DAY[key]) * toDusk;
      return a + (NIGHT[key] - a) * toNight;
    };
    this.wet += ((this.raining ? 1 : 0) - this.wet) * Math.min(1, dt * 0.4);
    const gloom = 1 - this.wet * 0.35;
    this.hemisphere.intensity = lit('sky') * gloom;
    this.sun.intensity = lit('sun') * (1 - this.wet * 0.8);
    this.fogColor.copy(DAY.fog).lerp(DUSK.fog, toDusk).lerp(NIGHT.fog, toNight);
    this.fogColor.lerp(RAIN_FOG.clone().multiplyScalar(1 - fromDay * 0.85), this.wet * 0.6);
    this.fog.color.copy(this.fogColor);
    this.fog.near = 45 - this.wet * 20 - toNight * 10;
    this.fog.far = 150 - this.wet * 45 - toNight * 30;
    this.renderer.setClearColor(this.fogColor);
    // Wet roads: tyres grip about a quarter less.
    Vehicle.weather = 1 - this.wet * 0.25;
    // The pools of light read at night; by day in the rain they are only a hint.
    setLampLevels(this.darkness, this.wet);
    this.updateRain(dt, focus);
  }

  private respawn(index: number, x: number, z: number, y: number): void {
    const at = index * 6;
    const px = x + (Math.random() - 0.5) * RAIN_BOX;
    const pz = z + (Math.random() - 0.5) * RAIN_BOX;
    this.drops[at] = px;
    this.drops[at + 1] = y;
    this.drops[at + 2] = pz;
    // A streak: where the drop was a moment ago (wind from one side).
    this.drops[at + 3] = px - 0.25;
    this.drops[at + 4] = y + 1.1;
    this.drops[at + 5] = pz - 0.1;
  }

  private updateRain(dt: number, focus: THREE.Vector3): void {
    const material = this.rain.material as THREE.LineBasicMaterial;
    material.opacity = this.wet * (0.55 - this.darkness * 0.25);
    this.rain.visible = this.wet > 0.02;
    if (!this.rain.visible) return;
    const fall = 22 * dt;
    const drops = this.drops;
    for (let index = 0; index < DROPS; index += 1) {
      const at = index * 6;
      drops[at + 1]! -= fall;
      drops[at + 4]! -= fall;
      drops[at]! += fall * 0.22;
      drops[at + 3]! += fall * 0.22;
      const far = Math.abs(drops[at]! - focus.x) > RAIN_BOX / 2 || Math.abs(drops[at + 2]! - focus.z) > RAIN_BOX / 2;
      if (drops[at + 1]! < 0 || far) this.respawn(index, focus.x, focus.z, far ? Math.random() * 22 : 20 + Math.random() * 3);
    }
    this.rain.geometry.attributes.position!.needsUpdate = true;
  }
}
