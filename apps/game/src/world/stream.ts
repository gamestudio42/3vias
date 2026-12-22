import * as THREE from 'three';
import { Crops, type CropBlock } from './crops';
import { passingZones, type Passing } from './markings';
import type { Range } from './ribbon';
import { GROUND, buildGround, buildPiece, dipVeil, services, takenAt, type Collider } from './road';
import { planSigns, type Sign } from './signs';
import type { Track } from './track';

/** Pieces of road this long are built and thrown away whole. */
const PIECE = 200;
/** Built when this near (the fog ends at 150 m), dropped when this far. */
const NEAR = 330;
const FAR = 620;
/** Colliders are kept by stretches of road this long, so each vehicle checks only its own. */
export const BUCKET = 8;

interface Piece extends Range {
  x: number;
  z: number;
  built: { group: THREE.Group; colliders: Collider[]; keys: Set<number> } | null;
}

/** The region around the player: roads and roadside come up ahead and go away behind. */
export class RoadStream {
  readonly buckets = new Map<number, Collider[]>();
  /** Roofs the camera looks through, and the fuel pumps, standing now. */
  readonly roofs = new Set<THREE.Mesh>();
  pumps: Collider[] = [];
  /** Every sign of the region, standing or not. */
  readonly signs: readonly Sign[];
  /** The crops near the player, and the trails through them. */
  readonly crops: Crops;
  private readonly ground = buildGround();
  private readonly pieces: Piece[] = [];
  private readonly passing: Passing;
  private clock = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly track: Track,
  ) {
    scene.add(this.ground);
    this.crops = new Crops(scene);
    this.passing = passingZones(track);
    this.signs = planSigns(track, takenAt(track), services(track));
    for (const { first, last } of track.strands) {
      for (let from = first; from < last; from += PIECE) {
        const to = Math.min(last, from + PIECE);
        const middle = Math.round((from + to) / 2);
        this.pieces.push({ from, to, x: track.x(middle), z: track.z(middle), built: null });
      }
    }
  }

  /** What stands now by the roads near the player. */
  *colliders(): Generator<Collider> {
    for (const { built } of this.pieces) if (built) yield* built.colliders;
  }

  /** Keeps the surroundings of a spot built: one piece a call, or all at once (`everything`). */
  update(x: number, z: number, everything = false): void {
    // Snapped to its own grid, so its vertices never crawl.
    const [gx, gz] = [Math.round(x / GROUND) * GROUND, Math.round(z / GROUND) * GROUND];
    if (gx !== this.ground.position.x || gz !== this.ground.position.z) {
      this.ground.position.x = gx;
      this.ground.position.z = gz;
      dipVeil(this.ground, this.track);
    }
    this.clock += 1;
    if (!everything && this.clock % 6 !== 0) return;
    let next: Piece | null = null;
    let nearest = NEAR;
    for (const piece of this.pieces) {
      const distance = Math.hypot(piece.x - x, piece.z - z);
      if (piece.built) {
        if (distance > FAR) this.drop(piece);
      } else if (distance < NEAR) {
        if (everything) this.build(piece);
        else if (distance < nearest) {
          nearest = distance;
          next = piece;
        }
      }
    }
    if (next) this.build(next);
    if (everything) this.crops.look(x, z);
  }

  /** Builds again what stands near a spot (the post's look changed with the game mode). */
  rebuildNear(x: number, z: number, reach: number): void {
    for (const piece of this.pieces) {
      if (!piece.built || Math.hypot(piece.x - x, piece.z - z) > reach) continue;
      this.drop(piece);
      this.build(piece);
    }
    this.crops.look(x, z);
  }

  private build(piece: Piece): void {
    const { group, colliders } = buildPiece(this.track, this.passing, this.signs, piece);
    const keys = new Set<number>();
    let hint = piece.from;
    for (const collider of colliders) {
      const located = this.track.locate(collider.x, collider.z, hint);
      hint = located.index;
      if (Math.abs(located.lateral) > 110) continue;
      const key = Math.floor(located.index / BUCKET);
      keys.add(key);
      const list = this.buckets.get(key);
      if (list) list.push(collider);
      else this.buckets.set(key, [collider]);
    }
    piece.built = { group, colliders, keys };
    this.scene.add(group);
    this.pumps.push(...colliders.filter((collider) => collider.ignites));
    group.traverse((part) => {
      const mesh = part as THREE.Mesh;
      if (mesh.userData.crops) this.crops.add(mesh as THREE.InstancedMesh, mesh.userData.crops as CropBlock[]);
      if (!mesh.isMesh || !mesh.userData.roof) return;
      (mesh.material as THREE.Material).transparent = true;
      this.roofs.add(mesh);
    });
  }

  private drop(piece: Piece): void {
    const { built } = piece;
    if (!built) return;
    const gone = new Set(built.colliders);
    for (const key of built.keys) {
      const left = (this.buckets.get(key) ?? []).filter((collider) => !gone.has(collider));
      if (left.length) this.buckets.set(key, left);
      else this.buckets.delete(key);
    }
    this.pumps = this.pumps.filter((pump) => !gone.has(pump));
    built.group.removeFromParent();
    built.group.traverse((part) => {
      const mesh = part as THREE.Mesh;
      if (part.userData.crops) this.crops.remove(part.userData.crops as CropBlock[]);
      if (part instanceof THREE.InstancedMesh) part.dispose();
      this.roofs.delete(mesh);
      if (mesh.isMesh && !mesh.geometry.userData.shared) mesh.geometry.dispose();
    });
    piece.built = null;
  }
}
