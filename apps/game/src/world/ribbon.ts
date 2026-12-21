import * as THREE from 'three';
import { flatMaterial } from '../render/ps1';
import type { Track } from './track';

/** A piece of one road, as samples: what is built and thrown away together. */
export interface Range {
  from: number;
  to: number;
}

type Along = number | ((metre: number) => number);
const value = (along: Along, metre: number): number => (typeof along === 'number' ? along : along(metre));

/**
 * A flat strip along a piece of road between two lateral offsets (metres, + is right), each
 * fixed or changing along the way, drawn where `on(metre)` holds. Flat layers write no depth
 * and draw in the order of `layer`: the higher one wins, on any graphics card.
 */
export function ribbon(
  track: Track,
  range: Range,
  from: Along,
  to: Along,
  y: number,
  color: string,
  layer: number,
  on: (metre: number) => boolean = () => true,
  step = 1,
): THREE.Object3D {
  const positions: number[] = [];
  const normals: number[] = [];
  for (let metre = range.from; metre < range.to; metre += step) {
    if (!on(metre)) continue;
    const next = Math.min(range.to, metre + step);
    const a0 = track.offset(metre, value(from, metre));
    const a1 = track.offset(metre, value(to, metre));
    const b0 = track.offset(next, value(from, next));
    const b1 = track.offset(next, value(to, next));
    for (const p of [a0, b0, a1, a1, b0, b1]) {
      positions.push(p.x, y, p.z);
      normals.push(0, 1, 0);
    }
  }
  if (!positions.length) return new THREE.Object3D();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  const mesh = new THREE.Mesh(geometry, flatMaterial(color));
  mesh.renderOrder = -10 + layer;
  return mesh;
}
