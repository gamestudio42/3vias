import * as THREE from 'three';
import { onLand } from '../render/ps1';
import type { Debris, Piece } from './debris';

/**
 * People hurt on the road: thrown out of a car, knocked down, off a motorcycle.
 * No gore: a figure lying on the asphalt that moves and calls for help, with a
 * cross over it so it reads from the camera's height.
 *
 * A light casualty gets up after a while and walks off. A serious one stays down
 * and dies if nobody helps in time: first aid (an officer on foot, a few seconds)
 * stabilises it, and the ambulance takes it away. Severity comes from how fast
 * the person was thrown.
 */
export type VictimState = 'down' | 'stable' | 'dead' | 'up' | 'gone';

export interface Victim {
  piece: Piece;
  /** Still in the vehicle they were hurt in: `figure` waits, unseen, by the door. */
  inside?: Inside;
  readonly figure: THREE.Object3D;
  readonly shirt: string;
  readonly serious: boolean;
  /** Lightly hurt and seen to at the scene: up as soon as may be. */
  recovered?: boolean;
  /** Gets up only once they have stopped sliding. */
  waitsToStop?: boolean;
  /** Puts them back astride the motorcycle they fell from, once it stands (traffic only). */
  remount?: { driver: unknown; sit: () => void };
  state: VictimState;
  /** Seconds left: until death (serious) or until getting up (light). */
  timer: number;
  /** Seconds of first aid given so far. */
  aid: number;
  /** An ambulance is coming for this one. */
  called: boolean;
  readonly marker: THREE.Group;
  readonly label: HTMLDivElement;
  /** Seconds until the next call for help, and how long the current one still shows. */
  nextShout: number;
  shouting: number;
  phase: number;
}

/** Somebody hurt inside a vehicle, until they are taken out of it. */
export interface Inside {
  /** The vehicle (tells whose casualties are in it). */
  readonly of: unknown;
  /** The spot by the door; null once the vehicle is not on the road any more. */
  at: () => { x: number; z: number } | null;
  /** They leave the seat. */
  out: () => void;
}

/** A piece that is not on the road: what a casualty has while still in the vehicle. */
function seated(mesh: THREE.Object3D): Piece {
  return { mesh, velocity: new THREE.Vector3(), spin: new THREE.Vector3(), radius: 0.32, mass: 70, person: true, kind: 'person', half: null, rolling: false, turn: 0, resting: true };
}

/** Seconds of first aid that stabilise a casualty. */
export const AID_TIME = 3;

const CROSS = new THREE.BoxGeometry(0.5, 0.16, 0.16);
const CROSS_UP = new THREE.BoxGeometry(0.16, 0.5, 0.16);
const COLORS = { serious: '#e0302a', light: '#e8b62a', stable: '#4ac26a' } as const;

export class Victims {
  readonly list: Victim[] = [];
  rescued = 0;
  private time = 0;
  private readonly projected = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly debris: Debris,
    private readonly layer: HTMLElement,
  ) {}

  /** A person who was just thrown (`speed` m/s when it happened) becomes a casualty; how badly hurt follows from it unless told. */
  add(piece: Piece, speed: number, shirt: string, serious = speed > 9 || Math.random() < 0.25): Victim {
    const material = onLand(new THREE.MeshBasicMaterial({ color: serious ? COLORS.serious : COLORS.light, fog: false }));
    const marker = new THREE.Group();
    marker.add(new THREE.Mesh(CROSS, material), new THREE.Mesh(CROSS_UP, material));
    this.scene.add(marker);
    const label = document.createElement('div');
    label.className = 'shout';
    label.textContent = Math.random() < 0.5 ? 'SOCORRO!' : 'AJUDA!';
    this.layer.appendChild(label);
    const victim: Victim = {
      piece,
      figure: piece.mesh,
      shirt,
      serious,
      state: 'down',
      // A harder throw leaves less time.
      timer: serious ? Math.max(45, Math.min(150, 190 - speed * 5)) : 12 + Math.random() * 14,
      aid: 0,
      called: false,
      marker,
      label,
      nextShout: 1 + Math.random() * 2,
      shouting: 0,
      phase: Math.random() * 10,
    };
    this.list.push(victim);
    return victim;
  }

  /** Hurt inside a vehicle: they stay in the seat until somebody takes them out. */
  addInside(figure: THREE.Object3D, inside: Inside, speed: number, shirt: string, serious: boolean): Victim {
    figure.visible = false;
    this.scene.add(figure);
    const victim = this.add(seated(figure), speed, shirt, serious);
    victim.inside = inside;
    const at = inside.at();
    if (at) figure.position.set(at.x, 0.5, at.z);
    return victim;
  }

  /** Out of the vehicle and onto the ground beside it. */
  takeOut(victim: Victim): void {
    const { inside } = victim;
    if (!inside) return;
    victim.inside = undefined;
    inside.out();
    victim.figure.visible = true;
    victim.piece = this.debris.launch(victim.figure, new THREE.Vector3(), 0.32, 70, true);
  }

  /** Those hurt still in this vehicle. */
  within(vehicle: unknown): Victim[] {
    return this.waiting().filter((victim) => victim.inside?.of === vehicle);
  }

  /** Alive and still on the ground (down or stabilised). */
  waiting(): Victim[] {
    return this.list.filter((v) => v.state === 'down' || v.state === 'stable' || v.state === 'dead');
  }

  /** The closest casualty that still needs first aid, within `reach` m. */
  nearestNeedingAid(x: number, z: number, reach: number): Victim | null {
    let best: Victim | null = null;
    let distance = reach;
    for (const victim of this.list) {
      if (victim.state !== 'down') continue;
      const d = Math.hypot(victim.figure.position.x - x, victim.figure.position.z - z);
      if (d < distance) {
        distance = d;
        best = victim;
      }
    }
    return best;
  }

  /** First aid, a frame at a time: true once the casualty is stable. */
  giveAid(victim: Victim, dt: number): boolean {
    victim.aid += dt;
    if (victim.aid > 1) this.takeOut(victim);
    if (victim.aid < AID_TIME) return false;
    victim.state = 'stable';
    ((victim.marker.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(COLORS.stable);
    victim.shouting = 0;
    return true;
  }

  /** First aid was all this one needed. */
  recover(victim: Victim): void {
    victim.state = 'down';
    victim.recovered = true;
    victim.timer = 0;
  }

  die(victim: Victim): void {
    victim.state = 'dead';
    victim.marker.visible = false;
    victim.label.style.display = 'none';
  }

  /** The ambulance took them: off the road. */
  remove(victim: Victim): void {
    if (victim.state !== 'dead') this.rescued += 1;
    this.leaveSeat(victim);
    victim.state = 'gone';
    this.debris.remove(victim.piece);
    victim.marker.removeFromParent();
    victim.label.remove();
  }

  /** Gone from the vehicle without lying on the road first. */
  private leaveSeat(victim: Victim): void {
    if (!victim.inside) return;
    victim.inside.out();
    victim.inside = undefined;
    victim.figure.removeFromParent();
  }

  /**
   * Time passes for each casualty: the serious ones weaken (and may die), the light
   * ones get up. Returns those who got up this frame, for the caller to walk them off.
   */
  update(dt: number, camera: THREE.Camera, width: number, height: number): Victim[] {
    this.time += dt;
    const risen: Victim[] = [];
    for (const victim of this.list) {
      if (victim.state === 'gone' || victim.state === 'up') continue;
      const figure = victim.figure;
      const alive = victim.state !== 'dead';
      if (victim.inside) {
        const at = victim.inside.at();
        if (at) figure.position.set(at.x, 0.5, at.z);
        else this.takeOut(victim);
      }
      if (victim.state === 'down') {
        victim.timer -= dt;
        const still = Math.hypot(victim.piece.velocity.x, victim.piece.velocity.z) < 0.3;
        if (victim.timer <= 0 && (still || !victim.waitsToStop)) {
          if (victim.serious) this.die(victim);
          else {
            victim.state = 'up';
            victim.marker.removeFromParent();
            victim.label.remove();
            this.leaveSeat(victim);
            this.debris.remove(victim.piece);
            risen.push(victim);
            continue;
          }
        }
      }
      // Moving on the ground: arms and legs, weaker as a serious casualty fades.
      const resting = !victim.inside && Math.hypot(victim.piece.velocity.x, victim.piece.velocity.z) < 0.3;
      if (alive && resting) {
        victim.phase += dt * (victim.state === 'stable' ? 1.5 : 4);
        const strength = victim.state === 'stable' ? 0.15 : victim.serious ? Math.min(0.6, victim.timer / 60) : 0.7;
        const [, , armL, armR, legL, legR] = figure.children;
        if (armL) armL.rotation.z = Math.sin(victim.phase) * strength;
        if (armR) armR.rotation.z = -Math.sin(victim.phase * 1.3 + 1) * strength;
        if (legL) legL.rotation.x = Math.sin(victim.phase * 0.7) * strength * 0.5;
        if (legR) legR.rotation.x = -Math.sin(victim.phase * 0.9 + 2) * strength * 0.5;
      }
      // The cross floats and turns over them.
      victim.marker.position.set(figure.position.x, 2.2 + Math.sin(this.time * 3 + victim.phase) * 0.15, figure.position.z);
      victim.marker.rotation.y += dt * 1.5;
      // A call for help now and then, written over them.
      if (alive && victim.state === 'down' && (resting || victim.inside)) {
        victim.nextShout -= dt;
        if (victim.nextShout <= 0) {
          victim.shouting = 1.6;
          victim.nextShout = 3 + Math.random() * 4;
        }
      }
      victim.shouting = Math.max(0, victim.shouting - dt);
      const label = victim.label;
      if (victim.shouting > 0) {
        this.projected.set(figure.position.x, 2.9, figure.position.z).project(camera);
        const onScreen = this.projected.z < 1 && Math.abs(this.projected.x) < 1.1 && Math.abs(this.projected.y) < 1.1;
        label.style.display = onScreen ? 'block' : 'none';
        label.style.left = `${((this.projected.x + 1) / 2) * width}px`;
        label.style.top = `${((1 - this.projected.y) / 2) * height}px`;
      } else label.style.display = 'none';
    }
    return risen;
  }

  counts(): { hurt: number; dead: number } {
    let hurt = 0;
    let dead = 0;
    for (const victim of this.list) {
      if (victim.state === 'down' || victim.state === 'stable') hurt += 1;
      if (victim.state === 'dead') dead += 1;
    }
    return { hurt, dead };
  }

  clear(): void {
    for (const victim of this.list) {
      victim.marker.removeFromParent();
      victim.label.remove();
      if (victim.inside) victim.figure.removeFromParent();
    }
    this.list.length = 0;
    this.rescued = 0;
  }
}
