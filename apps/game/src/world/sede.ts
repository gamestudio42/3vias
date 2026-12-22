import * as THREE from 'three';
import { ps1Material } from '../render/ps1';
import { Door } from './door';

/**
 * The inside of the post's headquarters (owner, 21/12: "ambientes bem completos com caixas de
 * arquivo, máquina de datilografia, computador velho e etc, para não pesar carrega ao entrar e
 * descarrega ao sair"). Built when the officer walks in, thrown away when he walks out.
 *
 * Everything is laid out in the post's own frame: `along` the road (the door at 0, the building
 * from -9 to 9) and `out` from the road's edge (the front wall at 20.5, the back at 28.5).
 *
 *   along  -9 ........ -3 ........ 3 ........ 9
 *   out 20.5  RÁDIO   |  PLANTÃO   |  SALA DO
 *       24.5 -------- | ---  ----- |  SARGENTO
 *       28.5  ARQUIVO |   COPA     |
 */

/** A rectangle on the floor in the post's frame, that nobody walks through. */
export interface Solid {
  along: [number, number];
  out: [number, number];
}

export const SEDE = { along: [-9, 9] as const, out: [20.5, 28.5] as const, door: [-1, 1] as const };

/** The steel filing cabinet in the sergeant's room: where to stand to open it. */
export const CABINET = { along: 8.0, out: 26.4 };

/** Cut away to the waist, so the rooms read from the camera above (the dado and a cream cap). */
const WALL_HEIGHT = 1.25;
const THICK = 0.14;

export interface Inside {
  group: THREE.Group;
  solids: Solid[];
  /** The doors, and the floor each one bars while it is shut. */
  doors: { door: Door; solid: Solid; along: number; out: number }[];
}

export function buildSede(): Inside {
  const group = new THREE.Group();
  const solids: Solid[] = [];
  const doors: Inside['doors'] = [];
  /** A box `w` along by `d` out, its foot at `y`, centred at (along, out). */
  const put = (w: number, h: number, d: number, color: string, along: number, y: number, out: number, solid = false): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ps1Material(color));
    mesh.position.set(along, y + h / 2, out);
    group.add(mesh);
    if (solid) solids.push({ along: [along - w / 2, along + w / 2], out: [out - d / 2, out + d / 2] });
    return mesh;
  };
  const cylinder = (r: number, h: number, color: string, along: number, y: number, out: number, sides = 8): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, sides), ps1Material(color));
    mesh.position.set(along, y + h / 2, out);
    group.add(mesh);
    return mesh;
  };

  /** The flag's yellow lozenge and blue disc, on both faces of a flag that hangs across `along`. */
  const lozenge = (along: number, y: number, out: number): void => {
    const box = put(0.04, 0.3, 0.3, '#f2c230', along, y - 0.15, out);
    box.rotation.x = Math.PI / 4;
    const disc = cylinder(0.11, 0.05, '#22408a', along, y - 0.025, out, 10);
    disc.rotation.z = Math.PI / 2;
  };

  // Floors: granite chips in the public rooms, wooden blocks in the sergeant's.
  put(12, 0.03, 8, '#b4ae9f', -3, 0, 24.5);
  put(6, 0.035, 8, '#8a5c36', 6, 0, 24.5);
  // The dark lines of the wood blocks.
  for (let out = 21; out < 28.5; out += 0.5) put(5.9, 0.04, 0.02, '#6e4628', 6, 0, out);

  /** A wall, painted the way public buildings are: a green oil-paint dado and cream above, gaps for doors. */
  const wall = (axis: 'along' | 'out', at: number, from: number, to: number, doors: [number, number][] = []): void => {
    const pieces: [number, number][] = [];
    let start = from;
    for (const [a, b] of [...doors].sort((p, q) => p[0] - q[0])) {
      if (a > start) pieces.push([start, a]);
      start = b;
    }
    if (to > start) pieces.push([start, to]);
    for (const [a, b] of pieces) {
      const mid = (a + b) / 2;
      const span = b - a;
      if (axis === 'along') {
        put(THICK, 1.1, span, '#6f8a72', at, 0, mid, true);
        put(THICK, WALL_HEIGHT - 1.1, span, '#e6e0d0', at, 1.1, mid);
      } else {
        put(span, 1.1, THICK, '#6f8a72', mid, 0, at, true);
        put(span, WALL_HEIGHT - 1.1, THICK, '#e6e0d0', mid, 1.1, at);
      }
    }
  };
  /**
   * A door in a wall's gap, full height though the walls are cut away, so that it reads as a door
   * from above. `into` is the way it opens, along its wall's axis; the front one starts shut.
   */
  const hang = (axis: 'along' | 'out', at: number, from: number, to: number, into: 1 | -1, front = false): void => {
    const middle = (from + to) / 2;
    const door = new Door(to - from, 2.1, THICK, front ? 'glass' : 'wood', front ? 2 : 1, !front);
    const [along, out] = axis === 'along' ? [at, middle] : [middle, at];
    door.group.position.set(along, 0, out);
    door.group.rotation.y = axis === 'along' ? (into * Math.PI) / 2 : into > 0 ? 0 : Math.PI;
    group.add(door.group);
    const half = THICK / 2;
    const solid: Solid = axis === 'along' ? { along: [at - half, at + half], out: [from, to] } : { along: [from, to], out: [at - half, at + half] };
    doors.push({ door, solid, along, out });
  };
  // The shell, seen from inside.
  wall('out', 20.6, -9, 9, [[-1, 1]]);
  hang('out', 20.6, -1, 1, 1, true);
  wall('out', 28.4, -9, 9);
  wall('along', -8.9, 20.5, 28.5);
  wall('along', 8.9, 20.5, 28.5);
  // The rooms.
  wall('along', -3, 20.5, 28.5, [[21.7, 22.9], [25.7, 26.9]]);
  wall('along', 3, 20.5, 28.5, [[21.7, 22.9]]);
  wall('out', 24.5, -9, -3);
  wall('out', 24.5, -3, 3, [[-0.6, 0.6]]);
  // Radio room, file room (opening onto the pantry, clear of the typist), sergeant, pantry.
  hang('along', -3, 21.7, 22.9, -1);
  hang('along', -3, 25.7, 26.9, 1);
  hang('along', 3, 21.7, 22.9, 1);
  hang('out', 24.5, -0.6, 0.6, 1);

  // --- PLANTÃO: the counter, the waiting bench, the flag and the notice board.
  put(1.8, 1.05, 0.55, '#7a5a3a', -1.9, 0, 23.9, true);
  put(1.9, 0.05, 0.62, '#4a3a2a', -1.9, 1.05, 23.9);
  // The book of calls and a phone on it.
  put(0.42, 0.05, 0.3, '#2a3a5a', -2.2, 1.1, 23.85);
  put(0.22, 0.08, 0.18, '#1a1a1a', -1.4, 1.1, 23.85);
  put(1.5, 0.45, 0.42, '#5a4a3a', 1.9, 0, 20.95, true);
  put(1.5, 0.45, 0.06, '#5a4a3a', 1.9, 0.45, 20.75);
  cylinder(0.025, 2.0, '#c9a33c', 2.5, 0, 24.0);
  put(0.03, 0.6, 0.9, '#2a7a3a', 2.5, 1.35, 23.5);
  lozenge(2.5, 1.65, 23.5);
  // The notice board on its feet by the wall, notes pinned on it.
  put(1.4, 0.9, 0.04, '#a8783e', 1.55, 0.9, 24.3);
  for (const a of [0.95, 2.15]) put(0.04, 0.9, 0.04, '#4a3a2a', a, 0, 24.3);
  for (const [a, y, color] of [
    [1.15, 1.4, '#f2efe6'],
    [1.55, 1.25, '#f2e8a0'],
    [1.95, 1.45, '#f2efe6'],
    [1.35, 1.0, '#e8d0d0'],
    [1.85, 1.05, '#f2efe6'],
  ] as const)
    put(0.28, 0.3, 0.02, color, a, y, 24.27);

  // --- RÁDIO: the base station on its desk, the region's map with pins, a chair, the binders.
  put(2.8, 0.76, 0.7, '#6a6e66', -6, 0, 24.0, true);
  put(0.9, 0.36, 0.42, '#3a3a36', -6.6, 0.76, 24.05);
  put(0.7, 0.14, 0.02, '#1a3a1e', -6.6, 0.95, 23.83);
  put(0.5, 0.28, 0.4, '#4a4a44', -5.6, 0.76, 24.1);
  cylinder(0.05, 0.03, '#1a1a1a', -5.9, 0.76, 23.75);
  cylinder(0.012, 0.22, '#2a2a2a', -5.9, 0.79, 23.75);
  put(0.07, 0.1, 0.05, '#1a1a1a', -5.9, 1.0, 23.75);
  put(0.46, 0.06, 0.46, '#3a3a40', -6, 0.46, 23.3);
  put(0.46, 0.5, 0.06, '#3a3a40', -6, 0.5, 23.05);
  cylinder(0.03, 0.46, '#2a2a2a', -6, 0, 23.3);
  cylinder(0.2, 0.04, '#2a2a2a', -6, 0, 23.3, 6);
  // The region's map on an easel, pins in it.
  put(0.03, 1.2, 2.2, '#d8d0b0', -8.5, 0.8, 22.9);
  for (const o of [21.95, 23.85]) put(0.05, 0.8, 0.05, '#4a3a2a', -8.5, 0, o);
  for (let n = 0; n < 9; n += 1) put(0.03, 0.05, 0.05, n % 3 ? '#c82a2a' : '#2a4ac8', -8.47, 1.0 + ((n * 37) % 9) / 10, 22.0 + ((n * 53) % 18) / 10);
  put(1.2, 1.8, 0.4, '#6a6e66', -4.0, 0, 20.95, true);
  for (let shelf = 0; shelf < 3; shelf += 1)
    for (let n = 0; n < 6; n += 1) put(0.08, 0.32, 0.3, ['#2a4a7a', '#7a2a2a', '#3a5a3a'][n % 3]!, -4.45 + n * 0.16, 0.2 + shelf * 0.55, 21.18);

  // --- ARQUIVO: steel shelves of archive boxes, the typewriter desk, boxes on the floor.
  const shelves = (along: number, out: number, wide: number, deep: number, turned: boolean): void => {
    const w = turned ? deep : wide;
    const d = turned ? wide : deep;
    put(w, 2.0, d, '#8a8e88', along, 0, out, true);
    for (let level = 0; level < 4; level += 1) {
      const count = Math.floor(wide / 0.32);
      for (let n = 0; n < count; n += 1) {
        const offset = -wide / 2 + 0.17 + n * 0.32;
        const color = (n + level) % 4 === 0 ? '#6a7e9a' : '#c8b08a';
        if (turned) put(deep + 0.02, 0.3, 0.28, color, along, 0.12 + level * 0.48, out + offset);
        else put(0.28, 0.3, deep + 0.02, color, along + offset, 0.12 + level * 0.48, out);
      }
    }
  };
  shelves(-6.4, 28.05, 4.4, 0.45, false);
  shelves(-8.55, 26.0, 2.6, 0.45, true);
  put(1.2, 0.74, 0.65, '#6a6e66', -4.6, 0, 26.2, true);
  // The typewriter: the body, the roller, a sheet in it.
  put(0.46, 0.14, 0.38, '#3d4a3a', -4.6, 0.74, 26.15);
  cylinder(0.045, 0.5, '#1a1a1a', -4.6, 0.86, 26.3).rotation.z = Math.PI / 2;
  put(0.3, 0.32, 0.01, '#f2efe6', -4.6, 0.9, 26.33);
  put(0.46, 0.06, 0.46, '#3a3a40', -4.6, 0.46, 25.55);
  put(0.46, 0.5, 0.06, '#3a3a40', -4.6, 0.5, 25.3);
  cylinder(0.03, 0.46, '#2a2a2a', -4.6, 0, 25.55);
  cylinder(0.2, 0.04, '#2a2a2a', -4.6, 0, 25.55, 6);
  for (const [a, o, y] of [
    [-3.6, 27.9, 0],
    [-3.6, 27.9, 0.3],
    [-3.95, 27.95, 0],
    [-7.6, 25.2, 0],
  ] as const)
    put(0.34, 0.3, 0.28, '#c8b08a', a, y, o, y === 0);
  // Forms on the desk.
  put(0.24, 0.05, 0.32, '#efe8d0', -4.15, 0.74, 26.1);

  // --- COPA: the sink counter, the clay water filter, the thermos, the fridge, a table.
  put(2.0, 0.9, 0.6, '#d8d4ca', -1.6, 0, 28.0, true);
  put(0.5, 0.05, 0.4, '#9aa0a4', -1.9, 0.9, 28.0);
  cylinder(0.14, 0.42, '#a8583a', -1.0, 0.9, 28.0);
  cylinder(0.14, 0.04, '#c8c4ba', -1.0, 1.32, 28.0);
  cylinder(0.06, 0.3, '#c82a2a', -2.4, 0.9, 28.05);
  put(0.65, 1.6, 0.6, '#e8e4d8', 2.4, 0, 28.0, true);
  put(0.62, 0.02, 0.02, '#8a8a84', 2.4, 1.12, 27.695);
  put(0.03, 0.3, 0.04, '#9aa0a4', 2.16, 0.75, 27.68);
  put(0.03, 0.2, 0.04, '#9aa0a4', 2.16, 1.2, 27.68);
  put(1.2, 0.05, 0.8, '#d8c8a0', 0.6, 0.69, 26.6);
  for (const a of [0.06, 1.14]) for (const o of [26.26, 26.94]) put(0.05, 0.69, 0.05, '#8a8e88', a, 0, o);
  solids.push({ along: [0, 1.2], out: [26.2, 27] });
  for (const [a, o] of [
    [-0.25, 26.6],
    [1.45, 26.6],
  ] as const) {
    cylinder(0.17, 0.05, '#b8302a', a, 0.42, o, 10);
    for (const x of [-0.1, 0.1]) for (const z of [-0.1, 0.1]) put(0.03, 0.42, 0.03, '#8a8e88', a + x, 0, o + z);
  }
  cylinder(0.04, 0.1, '#f2efe6', 0.5, 0.74, 26.5);
  cylinder(0.04, 0.1, '#f2efe6', 0.8, 0.74, 26.7);

  // --- SALA DO SARGENTO (the PC's desk is main.ts's): the steel filing cabinet, the safe, the
  // steel cupboard, the flag, two chairs for visitors, the coat stand.
  put(0.62, 1.35, 0.5, '#7a7e78', 8.55, 0, 26.4, true);
  for (let drawer = 0; drawer < 4; drawer += 1) {
    put(0.02, 0.28, 0.46, '#6a6e68', 8.23, 0.08 + drawer * 0.32, 26.4);
    put(0.03, 0.04, 0.16, '#c8c4ba', 8.21, 0.25 + drawer * 0.32, 26.4);
    put(0.02, 0.05, 0.1, '#efe8d0', 8.21, 0.33 + drawer * 0.32, 26.4);
  }
  put(0.6, 0.7, 0.55, '#2a2c2e', 3.6, 0, 28.0, true);
  cylinder(0.06, 0.03, '#c8c4ba', 3.6, 0.42, 27.71).rotation.x = Math.PI / 2;
  put(1.0, 1.9, 0.5, '#7a7e78', 7.6, 0, 28.1, true);
  put(0.01, 1.8, 0.02, '#4a4e48', 7.6, 0.05, 27.84);
  cylinder(0.025, 2.0, '#c9a33c', 4.6, 0, 27.9);
  put(0.03, 0.6, 0.9, '#2a7a3a', 4.6, 1.35, 27.4);
  lozenge(4.6, 1.65, 27.4);
  for (const a of [5.6, 6.5]) {
    put(0.44, 0.06, 0.44, '#4a3a2a', a, 0.44, 26.35);
    put(0.44, 0.5, 0.06, '#4a3a2a', a, 0.5, 26.57);
    for (const x of [-0.19, 0.19]) for (const z of [-0.19, 0.19]) put(0.04, 0.44, 0.04, '#2a2018', a + x, 0, 26.35 + z);
  }
  cylinder(0.025, 1.75, '#3a2a1a', 3.4, 0, 21.0);
  // The cap on the stand.
  cylinder(0.14, 0.08, '#22305a', 3.4, 1.72, 21.0, 10);
  // A floor fan in the corner.
  cylinder(0.025, 1.3, '#3a3a3a', 8.4, 0, 21.0);
  cylinder(0.22, 0.05, '#9aa0a4', 8.4, 1.3, 21.0, 10).rotation.x = Math.PI / 2;
  return { group, solids, doors };
}
