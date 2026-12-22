import * as THREE from 'three';
import type { RoadKind } from '../world/layout';
import { JUNCTIONS, METRES_PER_UNIT, posts, toMap, TOWNS } from '../world/region';
import type { Track } from '../world/track';

/**
 * The region drawn as a folded road map of the time, from the same track the game drives
 * on: the map in the patrol's glove box (TAB), and `/mapa.html` to check the layout by eye.
 * It also checks that no road enters a town.
 */

/** The size of the paper, in map units (world/region.ts). */
export const WIDTH = 860;
export const HEIGHT = 800;

const STYLE: Record<RoadKind, { label: string; casing: string; fill: string; width: number; dash?: number[] }> = {
  dual: { label: 'pista dupla', casing: '#7a1f14', fill: '#d8452e', width: 6 },
  climb: { label: 'terceira faixa', casing: '#7a4a10', fill: '#f09a2a', width: 4.5 },
  single: { label: 'pista simples', casing: '#7a4a10', fill: '#f4cf4a', width: 3.4 },
  vicinal: { label: 'vicinal', casing: '#6a6250', fill: '#fffbe8', width: 2.4 },
  dirt: { label: 'terra', casing: '#8a5a34', fill: '#8a5a34', width: 1.4, dash: [5, 4] },
};
const ORDER: readonly RoadKind[] = ['dirt', 'vicinal', 'single', 'climb', 'dual'];

/** Draws it with the paper's corner at the origin, a map unit per unit of `g`. */
export function drawRegion(g: CanvasRenderingContext2D, track: Track): void {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  /** Each road cut where its kind changes. */
  const drawn = track.strands.flatMap(({ code, first, last }) => {
    const pieces: { code: string; kind: RoadKind; points: THREE.Vector3[]; km: number }[] = [];
    for (let from = first; from < last; ) {
      const kind = track.layout.kind(from);
      let to = from;
      const points: THREE.Vector3[] = [];
      for (; to <= last && track.layout.kind(to) === kind; to += 1) {
        if ((to - from) % 10 && to !== last) continue;
        const [x, y] = toMap(track.x(to), track.z(to));
        points.push(new THREE.Vector3(x, 0, y));
      }
      pieces.push({ code, kind, points, km: (to - from) / 1000 });
      from = to;
    }
    return pieces;
  });

  g.fillStyle = '#efe6c8';
  g.fillRect(0, 0, WIDTH, HEIGHT);
  // The folds of the paper.
  for (const x of [WIDTH / 3, (WIDTH * 2) / 3]) {
    g.fillStyle = 'rgba(90, 70, 30, 0.08)';
    g.fillRect(x - 2, 0, 4, HEIGHT);
  }

  for (const { name, at, radius } of TOWNS) {
    g.fillStyle = '#d9bf94';
    g.strokeStyle = '#a5875a';
    g.beginPath();
    g.arc(at[0], at[1], radius, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    for (const { code, points } of drawn) {
      const nearest = Math.min(...points.map((p) => Math.hypot(p.x - at[0], p.z - at[1])));
      if (nearest < radius) console.error(`${code} enters ${name}`);
    }
  }

  function trace(points: readonly THREE.Vector3[]): void {
    g.beginPath();
    for (const p of points) g.lineTo(p.x, p.z);
    g.stroke();
  }
  for (const layer of ['casing', 'fill'] as const) {
    for (const kind of ORDER) {
      const style = STYLE[kind];
      g.strokeStyle = style[layer];
      g.lineWidth = style.width + (layer === 'casing' && kind !== 'dirt' ? 2 : 0);
      g.setLineDash(style.dash ?? []);
      for (const { kind: is, points } of drawn) if (is === kind) trace(points);
    }
  }
  g.setLineDash([]);

  for (const { at, kind } of Object.values(JUNCTIONS)) {
    g.fillStyle = kind === 'tee' ? '#3a3428' : '#fffbe8';
    g.strokeStyle = '#3a3428';
    g.lineWidth = 1.6;
    g.beginPath();
    if (kind === 'interchange') g.rect(at[0] - 4.5, at[1] - 4.5, 9, 9);
    else g.arc(at[0], at[1], kind === 'roundabout' ? 5 : 2.6, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 9px "Courier New", monospace';
  const labelled: [number, number][] = [];
  for (const { code, points, km } of drawn) {
    if (!code.startsWith('RE') || km < 0.8) continue;
    // Away from the towns, the junctions and the other plates.
    const taken = [...labelled, ...Object.values(JUNCTIONS).map((j) => j.at)];
    const room = (p: THREE.Vector3): number =>
      Math.min(...taken.map(([x, y]) => Math.hypot(p.x - x, p.z - y)), p.x - 20, WIDTH - 20 - p.x);
    const spot = points.reduce((best, p) => (room(p) > room(best) ? p : best));
    if (room(spot) < 18) continue;
    labelled.push([spot.x, spot.z]);
    g.fillStyle = '#fffbe8';
    g.strokeStyle = '#3a3428';
    g.lineWidth = 1;
    g.beginPath();
    g.rect(spot.x - 16, spot.z - 6.5, 32, 13);
    g.fill();
    g.stroke();
    g.fillStyle = '#2a2620';
    g.fillText(code, spot.x, spot.z + 0.5);
  }
  for (const { name, at, radius } of TOWNS) {
    g.font = `bold ${radius > 30 ? 17 : 12.5}px Georgia, serif`;
    const y = radius > 30 ? at[1] : at[1] - radius - 8;
    g.lineWidth = 3.5;
    g.strokeStyle = '#efe6c8';
    g.strokeText(name, at[0], y);
    g.fillStyle = '#2a2620';
    g.fillText(name, at[0], y);
  }

  // The police posts: the player's, and in greyer blue the one he left.
  g.font = 'bold 9px "Courier New", monospace';
  for (const at of [posts.former, posts.own]) {
    if (!at) continue;
    g.fillStyle = at === posts.own ? '#22305a' : '#6a7186';
    g.fillRect(at[0] - 24, at[1] - 6, 24, 12);
    g.fillStyle = at === posts.own ? '#f2c230' : '#e4e0d0';
    g.fillText('PRB', at[0] - 12, at[1] + 0.5);
  }

  // Legend, with how much there is of each.
  g.textAlign = 'left';
  g.fillStyle = '#2a2620';
  g.font = 'bold 20px Georgia, serif';
  g.fillText('REGIÃO DE FRANCO', 40, 44);
  g.font = '12px "Courier New", monospace';
  [...ORDER].reverse().forEach((kind, row) => {
    const y = 74 + row * 20;
    const style = STYLE[kind];
    const km = drawn.reduce((sum, d) => sum + (d.kind === kind ? d.km : 0), 0);
    for (const layer of ['casing', 'fill'] as const) {
      g.strokeStyle = style[layer];
      g.lineWidth = style.width + (layer === 'casing' && kind !== 'dirt' ? 2 : 0);
      g.setLineDash(style.dash ?? []);
      g.beginPath();
      g.moveTo(42, y);
      g.lineTo(76, y);
      g.stroke();
    }
    g.setLineDash([]);
    g.fillText(`${style.label.padEnd(15)}${km.toFixed(1).replace('.', ',').padStart(5)} km`, 88, y);
  });
  g.fillText('□ trevo   ○ rotatória   • entroncamento', 40, 182);
  g.strokeStyle = '#2a2620';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(42, 206);
  g.lineTo(42 + 2000 / METRES_PER_UNIT, 206);
  g.stroke();
  g.fillText('2 km', 138, 206);
}

/** A canvas as large as fits in `room` (0 to 1 of the window) with the map on it. */
export function mapCanvas(canvas: HTMLCanvasElement, track: Track, room = 1): { g: CanvasRenderingContext2D; scale: number } {
  const zoom = Math.min(innerWidth / WIDTH, innerHeight / HEIGHT) * room;
  canvas.style.width = `${WIDTH * zoom}px`;
  canvas.style.height = `${HEIGHT * zoom}px`;
  canvas.width = Math.round(WIDTH * zoom * devicePixelRatio);
  canvas.height = Math.round(HEIGHT * zoom * devicePixelRatio);
  const g = canvas.getContext('2d')!;
  const scale = zoom * devicePixelRatio;
  g.setTransform(scale, 0, 0, scale, 0, 0);
  drawRegion(g, track);
  return { g, scale };
}
