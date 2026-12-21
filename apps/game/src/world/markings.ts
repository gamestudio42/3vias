import * as THREE from 'three';
import { onLand } from '../render/ps1';
import { ribbon, type Range } from './ribbon';
import type { Track } from './track';

/**
 * Road paint after the Brazilian rule book (fictional road, real conventions):
 * - yellow on the centre divides the two directions: a double continuous line where
 *   neither may overtake, a single dashed line where both may, and continuous beside
 *   dashed where only one may (the dashed side is the side allowed to cross);
 * - white continuous lines mark the edges, and dashed white parts lanes going the same way;
 * - dashes are 4 m of paint and 12 m of gap, as on highways;
 * - raised reflective markers (tachas, the "olho de gato") along the centre in yellow
 *   and along the edges in white, which light up in the headlights.
 */

const DASH = 4;
const GAP = 12;
/** How far ahead a driver must see a clear, straight road to be allowed to overtake (m). */
const SIGHT = 160;
/** The turn, radians, over that distance above which overtaking is forbidden. */
const BEND = 0.22;

export interface Passing {
  /** Per metre sample: overtaking allowed for traffic going with the samples (+1)... */
  forward: Uint8Array;
  /** ...and against them (-1). */
  backward: Uint8Array;
}

/** Heading of the road at each metre. */
function headings(track: Track): Float32Array {
  const out = new Float32Array(track.count + 1);
  let last = 0;
  for (let index = 0; index <= track.count; index += 1) {
    let heading = track.heading(index);
    // Unwrapped, so differences along the road are plain subtractions.
    while (heading - last > Math.PI) heading -= 2 * Math.PI;
    while (heading - last < -Math.PI) heading += 2 * Math.PI;
    out[index] = heading;
    last = heading;
  }
  return out;
}

/** Where each direction may overtake: the road ahead of it is straight for SIGHT metres. */
export function passingZones(track: Track): Passing {
  const { count, layout } = track;
  const heading = headings(track);
  // Only on a plain two-lane road: with a climbing lane or a median nobody crosses the centre.
  const plain = (index: number): boolean => layout.lanes(index, 1) < 1.05 && layout.lanes(index, -1) < 1.05 && layout.median(index) < 0.05;
  const forward = new Uint8Array(count + 1);
  const backward = new Uint8Array(count + 1);
  const turn = (from: number, to: number): number => {
    let min = Infinity;
    let max = -Infinity;
    for (let index = Math.max(0, from); index <= Math.min(count, to); index += 4) {
      const h = heading[index] ?? 0;
      min = Math.min(min, h);
      max = Math.max(max, h);
    }
    return max - min;
  };
  for (let index = 0; index <= count; index += 1) {
    // Not near the ends of the stretch either.
    forward[index] = plain(index) && plain(index + SIGHT) && index + SIGHT < count && turn(index, index + SIGHT) < BEND ? 1 : 0;
    backward[index] = plain(index) && plain(index - SIGHT) && index - SIGHT > 0 && turn(index - SIGHT, index) < BEND ? 1 : 0;
  }
  // No zone shorter than a dash and a gap: a flicker of permission reads as noise.
  for (const zone of [forward, backward]) {
    let start = -1;
    for (let index = 0; index <= count + 1; index += 1) {
      const on = index <= count && zone[index] === 1;
      if (on && start < 0) start = index;
      if (!on && start >= 0) {
        if (index - start < DASH + GAP) zone.fill(0, start, index);
        start = -1;
      }
    }
  }
  // Nobody overtakes by a junction, nor on the way into one.
  for (const { main, end, out } of track.meets) {
    for (const zone of [forward, backward]) {
      zone.fill(0, main - 80, main + 81);
      zone.fill(0, Math.min(end, end + out * 100), Math.max(end, end + out * 100) + 1);
    }
  }
  return { forward, backward };
}

/** Vehicles whose headlamps can light the markers at once: the nearest ones to the camera. */
const MAX_BEAMS = 8;
const reflect = {
  /** x, z and the forward direction (x, z) of each lit vehicle's nose. */
  beams: { value: Array.from({ length: MAX_BEAMS }, () => new THREE.Vector4()) },
  count: { value: 0 },
  /** How dim an unlit marker is: 1 by day. */
  ambient: { value: 1 },
};

/** Tells the markers which headlamps shine on them, nearest first, and how dark it is. */
export function lightMarkers(beams: { x: number; z: number; heading: number }[], darkness: number): void {
  reflect.count.value = Math.min(MAX_BEAMS, beams.length);
  for (let index = 0; index < reflect.count.value; index += 1) {
    const { x, z, heading } = beams[index]!;
    reflect.beams.value[index]!.set(x, z, Math.sin(heading), Math.cos(heading));
  }
  reflect.ambient.value = 1 - 0.7 * darkness;
}

/** Unlit, but a retro-reflector: dull at night until a headlamp finds it, then bright and larger. */
function markerMaterial(color: THREE.ColorRepresentation): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ color });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBeams = reflect.beams;
    shader.uniforms.uBeamCount = reflect.count;
    shader.uniforms.uAmbient = reflect.ambient;
    shader.vertexShader =
      `uniform vec4 uBeams[${MAX_BEAMS}];\nuniform int uBeamCount;\nuniform float uAmbient;\nvarying float vShine;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vec2 marker = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  float shine = 0.0;
  for (int i = 0; i < ${MAX_BEAMS}; i++) {
    if (i >= uBeamCount) break;
    vec2 away = marker - uBeams[i].xy;
    float ahead = dot(away, uBeams[i].zw);
    float aside = abs(away.x * uBeams[i].w - away.y * uBeams[i].z);
    // A cone about 20 degrees to each side, reaching some 60 m.
    float cone = 1.0 - smoothstep(0.7, 1.0, aside / (1.0 + max(ahead, 0.0) * 0.36));
    shine = max(shine, step(0.0, ahead) * cone * (1.0 - smoothstep(35.0, 60.0, ahead)));
  }
  shine *= 1.0 - uAmbient;
  vShine = uAmbient + shine * 2.2;
  transformed.xz *= 1.0 + shine * 0.9;`,
      );
    shader.fragmentShader =
      'varying float vShine;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= vShine;');
  };
  return onLand(material);
}

// Larger than life (a real one is 10 cm): the camera's pixel covers about 12 cm of road.
const TACHA = new THREE.BoxGeometry(0.26, 0.04, 0.18);
TACHA.userData.shared = true;
const tachaMaterials = new Map<string, THREE.Material>();

/** Raised markers every `every` metres at a lateral offset, where `on(metre)` holds. */
function tachas(
  track: Track,
  range: Range,
  lateral: (metre: number) => number,
  every: number,
  color: string,
  on: (metre: number) => boolean,
): THREE.Object3D {
  let material = tachaMaterials.get(color);
  if (!material) tachaMaterials.set(color, (material = markerMaterial(color)));
  const matrix = new THREE.Matrix4();
  const places: number[] = [];
  for (let metre = Math.ceil(range.from / every) * every; metre < range.to; metre += every) if (track.painted(metre) && on(metre)) places.push(metre);
  if (!places.length) return new THREE.Object3D();
  const mesh = new THREE.InstancedMesh(TACHA, material, places.length);
  places.forEach((metre, slot) => {
    const at = track.offset(metre, lateral(metre));
    matrix.makeRotationY(track.heading(metre));
    matrix.setPosition(at.x, 0.05, at.z);
    mesh.setMatrixAt(slot, matrix);
  });
  return mesh;
}

const YELLOW = '#d8b23a';
const WHITE = '#d9d6cc';

/** Paint and markers for a piece of any kind of road. */
export function markings(track: Track, range: Range, passing: Passing): THREE.Group {
  const group = new THREE.Group();
  const { layout } = track;
  const paint = (from: (metre: number) => number, color: string, on: (metre: number) => boolean): void => {
    // Lines 20 cm wide, against 10 to 15 on a real road, so they hold at this resolution.
    group.add(ribbon(track, range, from, (metre) => from(metre) + 0.2, 0.04, color, 3, (metre) => track.painted(metre) && on(metre)));
  };
  const dashed = (metre: number): boolean => metre % (DASH + GAP) < DASH;
  const paved = (metre: number): boolean => layout.kind(metre) !== 'dirt';
  // A vicinal has its centre line and nothing else.
  const highway = (metre: number): boolean => paved(metre) && layout.kind(metre) !== 'vicinal';
  const divided = (metre: number): boolean => layout.median(metre) > 1;
  // Traffic going with the samples drives on the right (+), so its line is the + one.
  const lineFor = (zone: Uint8Array) => (metre: number): boolean => (zone[metre] ? dashed(metre) : true);
  // Where both may overtake, a single dashed line on the centre instead of two.
  const both = (metre: number): boolean => passing.forward[metre] === 1 && passing.backward[metre] === 1;
  const centre = (metre: number): boolean => paved(metre) && !divided(metre) && !track.crossing(metre);
  paint((metre) => layout.median(metre) + 0.1, YELLOW, (metre) => centre(metre) && !both(metre) && lineFor(passing.forward)(metre));
  paint((metre) => -layout.median(metre) - 0.3, YELLOW, (metre) => centre(metre) && !both(metre) && lineFor(passing.backward)(metre));
  paint(() => -0.1, YELLOW, (metre) => centre(metre) && both(metre) && dashed(metre));
  // Where the two directions part before the median: yellow bars between the lines.
  const parting = (metre: number): boolean => paved(metre) && layout.median(metre) > 0.25 && !divided(metre) && metre % 4 < 1;
  group.add(ribbon(track, range, (metre) => -layout.median(metre), (metre) => layout.median(metre), 0.04, YELLOW, 3, parting));
  group.add(tachas(track, range, () => 0, 8, '#f2c230', (metre) => highway(metre) && layout.median(metre) < 0.05 && !track.crossing(metre)));
  for (const side of [1, -1]) {
    const outer = (metre: number): number => side * layout.edge(metre, side);
    // Edge lines: continuous white, on both edges of each carriageway when it is divided.
    const kept = (metre: number): boolean => highway(metre) && !track.mouth(metre, side);
    paint((metre) => outer(metre) - side * 0.2 - 0.1, WHITE, kept);
    paint((metre) => side * (layout.median(metre) + 0.2) - 0.1, WHITE, (metre) => highway(metre) && divided(metre) && !track.crossing(metre));
    group.add(tachas(track, range, (metre) => outer(metre) - side * 0.5, 16, '#f2f0e8', kept));
    // Between two lanes the same way: dashed white, a marker in the middle of each gap.
    const divider = (metre: number): number => side * (layout.median(metre) + layout.laneWidth(metre));
    const split = (metre: number): boolean => highway(metre) && layout.lanes(metre, side) > 1.75;
    paint((metre) => divider(metre) - 0.1, WHITE, (metre) => split(metre) && dashed(metre));
    group.add(tachas(track, range, divider, 16, '#f2f0e8', (metre) => split(metre) && !dashed(metre)));
  }
  // The stop line of a road that runs into another.
  for (const { main, end, out, side, kind } of track.meets) {
    if (kind === 'roundabout') continue;
    const line = end + out * Math.ceil(layout.edge(main, side) + 3);
    if (line < range.from || line >= range.to || !paved(line)) continue;
    const inner = (): number => -out * (layout.median(line) + 0.3);
    const outer = (): number => -out * (layout.edge(line, -out) - 0.3);
    group.add(ribbon(track, { from: line, to: line + 1 }, inner, outer, 0.04, WHITE, 3));
  }
  return group;
}
