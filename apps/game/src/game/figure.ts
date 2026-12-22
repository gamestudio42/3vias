import * as THREE from 'three';
import { ps1Material } from '../render/ps1';

/**
 * A low-poly person (no gore), PS1 style (owner, 22/12: "vamos ter que trabalhar mais ainda nos
 * modelos dos hominhos"). Rounded, tapering limbs on a jointed rig: neck, shoulders, elbows, hips
 * and knees. Faces and the cloth's detail come from one sheet of small pictures, everything else
 * from vertex colours, so every person in the game shares one material and costs ten meshes.
 *
 * The figure's own first six children are, in order, the head, the torso, the right arm,
 * the left arm, the right leg and the left leg (the figure faces +z; its right is -x).
 * Arms and legs are pivots at the shoulder and hip; each holds `userData.joint`, the elbow
 * or knee pivot, and the arm's joint holds the hand (`userData.hand`) where a gun goes.
 * `userData.shirt` and `userData.skin` are its colours; the torso's `userData.width`, its chest.
 */
export const FIGURE_SCALE = 1.15;

/** The officers' shirt: a figure in it wears the cap, belt and holster. */
export const UNIFORM = '#c8b27a';
const NAVY = '#2a3350';
const HAIR = ['#1b1512', '#3a2618', '#5a3a22', '#8a6a3a', '#8a8a84', '#c8c4ba'];
const SKIN = ['#e8bc98', '#d8a47c', '#c08c66', '#9a6a48', '#7a5034', '#5a3824'];
const TROUSERS = ['#2f3440', '#3a3a3a', '#46504a', '#4a3a2a', '#34507a', '#4a6a94', '#6a6050', '#8a7a5c'];
const HATS = ['#a8281e', '#2a5a2a', '#e8e2d0', '#2a3a6a'];

/** Lengths along the limbs, before the figure's scale. */
export const RIG = {
  shoulder: { x: 0.27, y: 0.34 },
  upperArm: 0.27,
  /** The hand's middle, below the elbow. */
  hand: 0.29,
  hip: { x: 0.11, y: -0.15 },
  thigh: 0.31,
  shin: 0.27,
  neck: 0.4,
};

// --- the sheet of pictures: 16 by 16 cells of 32 texels, faces first, cloth in the last row

const CELL = 32;
const ACROSS = 16;
const FACES = ['man', 'moustache', 'beard', 'glasses', 'woman', 'old'] as const;
type Face = (typeof FACES)[number];
const CLOTH = ['blank', 'buttons', 'uniform', 'uniformBack', 'stripes', 'plaid', 'print', 'trousers', 'flowers', 'jersey'] as const;
type Cloth = (typeof CLOTH)[number];
const clothCell = (cloth: Cloth): number => ACROSS * (ACROSS - 1) + CLOTH.indexOf(cloth);
const faceCell = (skin: number, hair: number, face: Face): number => (skin * HAIR.length + hair) * FACES.length + FACES.indexOf(face);

function drawFace(g: CanvasRenderingContext2D, skin: string, hair: string, face: Face): void {
  const tone = (amount: number): string => new THREE.Color(skin).multiplyScalar(amount).getStyle();
  const woman = face === 'woman';
  const fill = (color: string, x: number, y: number, w: number, h: number): void => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  fill(skin, 0, 0, 32, 32);
  // The hairline, cheeks and the shade under the chin.
  fill(hair, 0, 0, 32, woman ? 6 : face === 'old' ? 1 : 4);
  if (woman) fill(hair, 0, 6, 9, 2);
  fill(tone(0.86), 0, 20, 4, 9);
  fill(tone(0.86), 28, 20, 4, 9);
  fill(tone(0.75), 0, 30, 32, 2);
  for (const x of [5, 20]) {
    fill(hair, x, woman ? 12 : 11, 7, woman ? 1 : 2);
    fill(tone(0.8), x, 13, 7, 1);
    fill('#f6f0e6', x, 14, 7, 4);
    fill('#241810', x + 2, 14, 3, 4);
    if (woman) fill('#241810', x, 13, 7, 1);
    fill(tone(0.82), x, 18, 7, 1);
  }
  // Nose and mouth.
  fill(tone(0.8), 14, 21, 4, 2);
  fill(woman ? '#a8403a' : tone(0.55), 11, 26, 10, woman ? 2 : 1);
  if (face === 'moustache') fill(hair, 9, 23, 14, 3);
  if (face === 'beard') {
    fill(hair, 0, 19, 4, 13);
    fill(hair, 28, 19, 4, 13);
    fill(hair, 4, 23, 24, 3);
    fill(hair, 4, 28, 24, 4);
    fill(hair, 4, 26, 6, 2);
    fill(hair, 22, 26, 6, 2);
  }
  if (face === 'old') for (const y of [7, 9]) fill(tone(0.85), 6, y, 20, 1);
  if (face === 'glasses') {
    fill('#1a1a1c', 14, 14, 4, 1);
    for (const x of [4, 18]) {
      g.strokeStyle = '#1a1a1c';
      g.strokeRect(x + 0.5, 12.5, 9, 7);
    }
  }
}

/** Grey detail that the cloth's own colour tints: white is the cloth itself. */
function drawCloth(g: CanvasRenderingContext2D, cloth: Cloth): void {
  const fill = (color: string, x: number, y: number, w: number, h: number): void => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  fill('#ffffff', 0, 0, 32, 32);
  const placket = (): void => {
    fill('#6a6a6a', 13, 0, 6, 3);
    fill('#cacaca', 15, 3, 3, 29);
    for (let y = 6; y < 32; y += 6) fill('#5a5a5a', 16, y, 1, 2);
  };
  const pocket = (x: number): void => {
    fill('#c4c4c4', x, 9, 8, 7);
    fill('#f4f4f4', x + 1, 12, 6, 3);
    fill('#8a8a8a', x, 9, 8, 1);
  };
  if (cloth === 'buttons') {
    placket();
    pocket(21);
  } else if (cloth === 'uniform') {
    placket();
    pocket(3);
    pocket(21);
  } else if (cloth === 'uniformBack') {
    fill('#b4b4b4', 0, 6, 32, 1);
    // The post's letters across the back: the view on foot is from behind him.
    // Drawn square by square: a font this small blurs away.
    const letters = [['###.', '#..#', '###.', '#...', '#...'], ['###.', '#..#', '###.', '#.#.', '#..#'], ['###.', '#..#', '###.', '#..#', '###.']];
    letters.forEach((letter, n) => letter.forEach((row, y) => [...row].forEach((dot, x) => dot === '#' && fill('#26304c', 2 + n * 10 + x * 2, 9 + y * 2, 2, 2))));
  } else if (cloth === 'stripes') {
    for (let y = 1; y < 32; y += 8) fill('#7a7a86', 0, y, 32, 3);
  } else if (cloth === 'plaid') {
    for (let n = 1; n < 32; n += 8) {
      fill('rgba(50,40,60,0.45)', 0, n, 32, 3);
      fill('rgba(50,40,60,0.45)', n, 0, 3, 32);
    }
  } else if (cloth === 'print') {
    fill('#8a8a8a', 11, 0, 10, 2);
    fill('#5a5a6a', 9, 9, 14, 9);
    fill('#e0e0e0', 12, 11, 8, 5);
  } else if (cloth === 'trousers') {
    fill('#cfcfcf', 15, 0, 1, 32);
    fill('#b4b4b4', 0, 0, 32, 2);
  } else if (cloth === 'flowers') {
    for (let n = 0; n < 14; n += 1) fill(n % 2 ? '#a86a7a' : '#7a8a6a', (n * 11) % 29, (n * 7) % 29, 3, 3);
  } else if (cloth === 'jersey') {
    fill('#3a3a4a', 13, 9, 7, 3);
    fill('#3a3a4a', 17, 12, 3, 11);
    fill('#8a8a9a', 0, 28, 32, 2);
  }
}

let shared: THREE.MeshLambertMaterial | null = null;
let seated: THREE.MeshLambertMaterial | null = null;
/** The same for people inside a vehicle, lighter: they are seen through tinted glass. */
export function seatedMaterial(): THREE.MeshLambertMaterial {
  if (seated) return seated;
  seated = ps1Material('#ffffff');
  seated.color.setScalar(1.6);
  seated.vertexColors = true;
  seated.map = figureMaterial().map;
  seated.userData.shared = true;
  return seated;
}
/** The one material of all the people in the game. */
export function figureMaterial(): THREE.MeshLambertMaterial {
  if (shared) return shared;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = CELL * ACROSS;
  const g = canvas.getContext('2d')!;
  const paint = (cell: number, draw: () => void): void => {
    g.save();
    g.translate((cell % ACROSS) * CELL, Math.floor(cell / ACROSS) * CELL);
    g.beginPath();
    g.rect(0, 0, CELL, CELL);
    g.clip();
    draw();
    g.restore();
  };
  SKIN.forEach((skin, s) => HAIR.forEach((hair, h) => FACES.forEach((face) => paint(faceCell(s, h, face), () => drawFace(g, skin, hair, face)))));
  for (const cloth of CLOTH) paint(clothCell(cloth), () => drawCloth(g, cloth));
  const texture = new THREE.CanvasTexture(canvas);
  // Big crisp texels, the PS1 way.
  texture.magFilter = texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  shared = ps1Material('#ffffff');
  shared.vertexColors = true;
  shared.map = texture;
  // Everybody wears it: a burning car must not char it (main.ts).
  shared.userData.shared = true;
  return shared;
}

// --- building shapes

/** One level of a rounded column: its height, width, depth, how far its corners are cut, and its middle. */
type Ring = [y: number, w: number, d: number, cut: number, x?: number, z?: number];
interface Skin {
  front?: number;
  back?: number;
  sides?: number;
  /** The width and the heights that the front and back pictures cover. */
  over?: [w: number, low: number, high: number];
  /** The front picture has its own colours. */
  bare?: boolean;
}

class Shape {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly uvs: number[] = [];

  /** A column through the rings, from the bottom up, its ends closed. */
  loft(color: THREE.ColorRepresentation, rings: Ring[], skin: Skin = {}): this {
    const tint = new THREE.Color(color);
    const square = rings.every(([, , , cut]) => cut === 0);
    const round = rings.map(([y, w, d, cut, x = 0, z = 0]) => {
      const [W, D] = [w / 2, d / 2];
      const [a, b] = [W - cut, D - cut];
      const flat = square
        ? [[-W, D], [W, D], [W, -D], [-W, -D]]
        : [[-a, D], [a, D], [W, b], [W, -b], [a, -D], [-a, -D], [-W, -b], [-W, b]];
      return flat.map(([px, pz]) => [px! + x, y, pz! + z] as const);
    });
    const sides = square ? 4 : 8;
    const [over, low, high] = skin.over ?? [0.4, rings[0]![0], rings[rings.length - 1]![0]];
    const blank = clothCell('blank');
    const put = (p: readonly [number, number, number], cell: number, bare: boolean, across: number): void => {
      this.positions.push(p[0], p[1], p[2]);
      if (bare) this.colors.push(1, 1, 1);
      else this.colors.push(tint.r, tint.g, tint.b);
      const u = Math.max(0.02, Math.min(0.98, cell === blank ? 0.5 : across));
      const v = Math.max(0.02, Math.min(0.98, (p[1] - low) / (high - low)));
      this.uvs.push(((cell % ACROSS) + u) / ACROSS, (ACROSS - 1 - Math.floor(cell / ACROSS) + v) / ACROSS);
    };
    for (let level = 0; level + 1 < rings.length; level += 1) {
      for (let n = 0; n < sides; n += 1) {
        const m = (n + 1) % sides;
        const [a, b, c, d] = [round[level]![n]!, round[level]![m]!, round[level + 1]![m]!, round[level + 1]![n]!];
        const front = n === 0;
        const back = n === (square ? 2 : 4);
        const cell = (front ? skin.front : back ? skin.back : skin.sides) ?? blank;
        const at = (p: readonly [number, number, number]): number => (front ? p[0] / over + 0.5 : back ? 0.5 - p[0] / over : p[2] / over + 0.5);
        for (const p of [a, b, c, a, c, d]) put(p, cell, front && !!skin.bare, at(p));
      }
    }
    const [bottom, top] = [round[0]!, round[round.length - 1]!];
    for (let n = 1; n + 1 < sides; n += 1) {
      for (const p of [top[0]!, top[n]!, top[n + 1]!]) put(p, blank, false, 0);
      for (const p of [bottom[0]!, bottom[n + 1]!, bottom[n]!]) put(p, blank, false, 0);
    }
    return this;
  }

  block(color: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number): this {
    return this.loft(color, [[y - h / 2, w, d, 0, x, z], [y + h / 2, w, d, 0, x, z]]);
  }

  mesh(): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, figureMaterial());
  }
}

function hash(text: string): number {
  let h = 7;
  for (const char of text) h = (h * 31 + char.charCodeAt(0)) >>> 0;
  return h;
}

/** How a figure looks; left out, it is drawn at random (an officer's from their name). */
export interface Look {
  seed?: string;
}

export function buildFigure(shirt: THREE.ColorRepresentation, look: Look = {}): THREE.Group {
  const figure = new THREE.Group();
  const officer = shirt === UNIFORM;
  // The same seed gives the same person.
  const seed = look.seed ?? `alguém ${Math.random()}`;
  let state = hash(seed);
  const rand = (): number => {
    state = (Math.imul(state ^ (state >>> 15), 2246822507) + 0x6d2b79f5) >>> 0;
    return state / 2 ** 32;
  };
  const index = (list: readonly unknown[]): number => Math.floor(rand() * list.length);
  const pick = <T,>(list: readonly T[]): T => list[index(list)]!;
  const darker = (color: THREE.ColorRepresentation, amount: number): THREE.Color => new THREE.Color(color).multiplyScalar(amount);

  const skinAt = index(SKIN);
  const skin = SKIN[skinAt]!;
  const old = !officer && rand() < 0.12;
  const hairAt = old ? 5 : Math.floor(rand() * (skinAt > 2 ? 3 : 5));
  const hair = HAIR[hairAt]!;
  const woman = !officer && rand() < 0.4;
  const roll = rand();
  const face: Face = woman ? 'woman' : roll < (officer ? 0.5 : 0.25) ? 'moustache' : roll < 0.4 && !officer ? 'beard' : roll < 0.55 && !officer ? 'glasses' : old ? 'old' : 'man';
  // Build: slim to heavy; a belly on some.
  const g = (woman ? 0.86 : 0.92) + rand() * 0.2;
  const belly = !woman && rand() < 0.35 ? 0.04 + rand() * 0.05 : 0;
  // What they wear.
  const cut = rand();
  const front: Cloth = officer ? 'uniform' : woman ? (cut < 0.3 ? 'flowers' : cut < 0.5 ? 'stripes' : 'blank') : cut < 0.35 ? 'buttons' : cut < 0.5 ? 'plaid' : cut < 0.65 ? 'stripes' : cut < 0.85 ? 'print' : 'jersey';
  const allOver = front === 'plaid' || front === 'stripes' || front === 'flowers';
  const back: Cloth = officer ? 'uniformBack' : allOver || front === 'jersey' ? front : 'blank';
  const longSleeves = !officer && rand() < 0.25;
  const skirt = woman && rand() < 0.45;
  const shorts = !officer && !skirt && rand() < 0.22;
  const trousers = officer ? NAVY : pick(TROUSERS);
  const lower = skirt && rand() < 0.6 ? shirt : trousers;
  const shoes = officer ? '#141210' : pick(['#1e1c1a', '#4a3020', '#2a2a2e', '#d8d4c8']);

  const pivot = (parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  };

  // 0, the head: a pivot at the neck, the face on its front.
  const head = pivot(figure, 0, RIG.neck, 0);
  const skull = new Shape();
  skull.loft(skin, [[-0.07, 0.12, 0.12, 0.03, 0, -0.01], [0.05, 0.11, 0.12, 0.03, 0, -0.01]]);
  skull.loft(
    skin,
    [[0.012, 0.16, 0.17, 0.035, 0, 0.015], [0.07, 0.228, 0.235, 0.035], [0.2, 0.252, 0.255, 0.036], [0.285, 0.235, 0.235, 0.045]],
    { front: faceCell(skinAt, hairAt, face), over: [0.182, 0.012, 0.285], bare: true },
  );
  skull.loft(darker(skin, 0.96), [[0.09, 0.05, 0.05, 0, 0, 0.128], [0.15, 0.026, 0.02, 0, 0, 0.125]]);
  for (const side of [-1, 1]) skull.block(darker(skin, 0.9), 0.025, 0.065, 0.045, side * 0.131, 0.14, -0.005);
  const crown = (low: number, high: number, wide = 0.268): void => void skull.loft(hair, [[low, wide, wide, 0.04, 0, -0.008], [(low + high) / 2, wide, wide, 0.045, 0, -0.008], [high, wide - 0.07, wide - 0.07, 0.05, 0, -0.012]]);
  if (officer) {
    // The cap (quepe): the band with the badge, the crown wider over it, tipping up in front, the peak.
    skull.loft(NAVY, [[0.245, 0.27, 0.275, 0.05], [0.305, 0.275, 0.28, 0.05], [0.35, 0.335, 0.34, 0.07, 0, 0.005], [0.385, 0.3, 0.3, 0.07, 0, 0]]);
    skull.loft('#c9a227', [[0.262, 0.278, 0.284, 0.05], [0.284, 0.28, 0.286, 0.05]]);
    skull.block('#e0c050', 0.05, 0.055, 0.02, 0, 0.325, 0.158);
    skull.loft('#141210', [[0.235, 0.17, 0.09, 0.03, 0, 0.19], [0.256, 0.225, 0.11, 0.03, 0, 0.165]]);
    skull.loft(hair, [[0.12, 0.2, 0.05, 0.015, 0, -0.115], [0.25, 0.262, 0.08, 0.02, 0, -0.1]]);
    for (const side of [-1, 1]) skull.block(hair, 0.02, 0.07, 0.07, side * 0.124, 0.215, 0.02);
  } else {
    const style = rand();
    if (woman) {
      crown(0.235, 0.34);
      for (const side of [-1, 1]) skull.loft(hair, [[style < 0.65 ? 0.03 : 0.17, 0.03, 0.12, 0.008, side * 0.132, -0.05], [0.26, 0.035, 0.2, 0.01, side * 0.128, -0.02]]);
      if (style < 0.4) skull.loft(hair, [[-0.12, 0.2, 0.06, 0.02, 0, -0.14], [0.1, 0.27, 0.09, 0.03, 0, -0.125], [0.27, 0.262, 0.1, 0.03, 0, -0.09]]);
      else if (style < 0.65) skull.loft(hair, [[0.02, 0.26, 0.09, 0.03, 0, -0.12], [0.27, 0.262, 0.1, 0.03, 0, -0.09]]);
      else {
        // Tied up: a bun, or a tail down the back.
        skull.loft(hair, [[0.1, 0.23, 0.06, 0.02, 0, -0.11], [0.27, 0.262, 0.1, 0.03, 0, -0.09]]);
        if (style < 0.82) skull.loft(hair, [[-0.1, 0.05, 0.05, 0.015, 0, -0.17], [0.16, 0.09, 0.08, 0.02, 0, -0.17], [0.23, 0.07, 0.06, 0.02, 0, -0.14]]);
        else skull.loft(hair, [[0.27, 0.08, 0.08, 0.02, 0, -0.13], [0.33, 0.13, 0.12, 0.035, 0, -0.12], [0.39, 0.08, 0.08, 0.02, 0, -0.11]]);
      }
    } else {
      skull.loft(hair, [[0.1, 0.21, 0.05, 0.015, 0, -0.115], [0.27, 0.262, 0.09, 0.025, 0, -0.09]]);
      for (const side of [-1, 1]) skull.block(hair, 0.02, 0.08, 0.1, side * 0.126, 0.225, -0.015);
      if (style < 0.18) {
        // A cap of the farm or the football club, peak to the front.
        const cap = pick(HATS);
        skull.loft(cap, [[0.24, 0.272, 0.275, 0.045], [0.31, 0.265, 0.27, 0.05], [0.355, 0.17, 0.18, 0.05]]);
        skull.loft(cap, [[0.236, 0.18, 0.1, 0.035, 0, 0.185], [0.256, 0.21, 0.11, 0.02, 0, 0.165]]);
      } else if (style < 0.28) {
        // Straw, from the fields.
        skull.loft('#d8bc78', [[0.248, 0.5, 0.52, 0.13], [0.266, 0.48, 0.5, 0.13]]);
        skull.loft('#c8a860', [[0.266, 0.28, 0.29, 0.06], [0.37, 0.22, 0.25, 0.06]]);
      } else if (old && style < 0.6) skull.loft(skin, [[0.28, 0.23, 0.23, 0.05], [0.315, 0.14, 0.14, 0.04]]);
      else if (skinAt > 2 && style > 0.75) crown(0.24, 0.4, 0.33);
      else crown(0.245, 0.335);
    }
  }
  head.add(skull.mesh());

  // 1, the torso: hips, belt, belly, chest and the slope up to the neck. The buttons and pockets
  // only on the front (owner, 21/12: with them on every face, front and back looked the same).
  const body = new Shape();
  const hips = woman ? 0.375 : 0.345;
  const waist = woman ? 0.29 : 0.33;
  const cloth: Skin = { front: clothCell(front), back: clothCell(back), sides: allOver ? clothCell(front) : undefined, over: [0.32, -0.27, 0.17] };
  body.loft(lower, [[-0.42, hips * g - 0.05, 0.19, 0.04], [-0.36, hips * g + belly * 0.4, 0.225, 0.045], [-0.27, waist * g + 0.02 + belly, 0.215 + belly, 0.045, 0, belly / 2]]);
  body.loft(officer ? '#1b1815' : '#3a2c20', [[-0.292, waist * g + 0.03 + belly, 0.226 + belly, 0.045, 0, belly / 2], [-0.247, waist * g + 0.03 + belly, 0.226 + belly, 0.045, 0, belly / 2]]);
  body.block('#c8b068', 0.05, 0.04, 0.015, 0, -0.27, 0.116 + belly);
  const bust = woman ? 0.035 : 0;
  body.loft(
    shirt,
    [
      [-0.27, waist * g + 0.015 + belly, 0.21 + belly, 0.04, 0, belly / 2],
      [-0.15, waist * g + 0.02 + belly, 0.215 + belly, 0.045, 0, belly / 2],
      [0.02, 0.4 * g, 0.235 + bust, 0.05, 0, bust / 2],
      [0.12, 0.42 * g, 0.235, 0.055],
      [0.175, 0.32 * g, 0.18, 0.05, 0, -0.005],
      [0.205, 0.16, 0.14, 0.03, 0, -0.01],
    ],
    cloth,
  );
  // The collar: two points in front, the band behind.
  if (officer || front === 'buttons' || front === 'plaid') {
    const collar = darker(shirt, 0.88);
    body.loft(collar, [[0.17, 0.19, 0.17, 0.04, 0, -0.012], [0.222, 0.15, 0.15, 0.035, 0, -0.012]]);
    for (const side of [-1, 1]) body.loft(collar, [[0.115, 0.03, 0.02, 0, side * 0.05, 0.12], [0.185, 0.065, 0.03, 0, side * 0.04, 0.085]]);
  }
  if (skirt) body.loft(lower, [[-0.62, hips * g + 0.13, 0.36, 0.09], [-0.45, hips * g + 0.05, 0.29, 0.07], [-0.27, waist * g + 0.035, 0.23, 0.045]], { sides: undefined });
  if (officer) {
    // Holster and its flap on the right hip, pouches, badge and name on the chest, shoulder straps.
    const out = (waist * g + belly) / 2;
    body.loft('#1b1815', [[-0.47, 0.06, 0.07, 0.015, -out - 0.045, 0.01], [-0.29, 0.075, 0.12, 0.02, -out - 0.045, 0]]);
    body.block('#4a3a26', 0.05, 0.07, 0.05, -out - 0.05, -0.27, -0.015);
    body.block('#1b1815', 0.05, 0.08, 0.08, out + 0.03, -0.29, 0.03);
    body.block('#1b1815', 0.09, 0.07, 0.045, -0.06, -0.28, -0.125);
    body.block('#d8b84a', 0.05, 0.06, 0.015, 0.09, 0.075, 0.123);
    body.block('#1e1c1a', 0.08, 0.02, 0.012, -0.09, 0.085, 0.122);
    for (const side of [-1, 1]) body.loft(NAVY, [[0.135, 0.12, 0.1, 0.02, side * 0.145 * g, 0], [0.18, 0.1, 0.08, 0.02, side * 0.125 * g, 0]]);
    // A whistle cord from the shoulder strap.
    body.block('#e8e0c8', 0.014, 0.13, 0.012, 0.145 * g, 0.06, 0.12);
  }
  const torso = body.mesh();
  torso.position.set(0, 0.2, 0);
  torso.userData.width = 0.42 * g;
  figure.add(torso);

  // 2 and 3, the arms: shoulder → elbow → hand.
  const bareArms = woman && !longSleeves && rand() < 0.35;
  for (const side of [-1, 1]) {
    const shoulder = pivot(figure, side * (RIG.shoulder.x * g - 0.02), RIG.shoulder.y, 0);
    const upper = new Shape();
    const thick = woman ? 0.85 : 1;
    const sleeve = longSleeves ? -RIG.upperArm - 0.01 : bareArms ? -0.05 : -0.17;
    const wrap: Skin = allOver ? { front: clothCell(front), back: clothCell(front), sides: clothCell(front), over: [0.3, -0.27, 0.17] } : {};
    upper.loft(shirt, [[sleeve, 0.118 * thick, 0.125 * thick, 0.03], [-0.04, 0.128 * thick, 0.145 * thick, 0.035], [0.02, 0.105 * thick, 0.125 * thick, 0.035], [0.045, 0.055, 0.07, 0.02, -side * 0.015]], wrap);
    if (!longSleeves) upper.loft(skin, [[-RIG.upperArm - 0.005, 0.085 * thick, 0.09 * thick, 0.025], [sleeve + 0.01, 0.1 * thick, 0.105 * thick, 0.03]]);
    if (officer) {
      upper.loft(darker(shirt, 0.82), [[-0.178, 0.124, 0.131, 0.03], [-0.158, 0.124, 0.131, 0.03]]);
      // The PRB patch on the sleeve.
      upper.block(NAVY, 0.012, 0.075, 0.065, side * 0.066, -0.09, 0);
      upper.block('#e8b62a', 0.012, 0.025, 0.045, side * 0.069, -0.09, 0);
    }
    shoulder.add(upper.mesh());
    const elbow = pivot(shoulder, 0, -RIG.upperArm, 0);
    const fore = new Shape();
    const wrist = -RIG.hand + 0.055;
    fore.loft(longSleeves ? shirt : skin, [[wrist, 0.062 * thick, 0.066 * thick, 0.018], [-0.08, 0.092 * thick, 0.096 * thick, 0.028], [0.02, 0.086 * thick, 0.092 * thick, 0.026]], longSleeves ? wrap : {});
    // The hand: the palm, the fingers a little closed, the thumb to the front.
    fore.loft(skin, [[-RIG.hand - 0.055, 0.04, 0.06, 0.012, -side * 0.012, 0.015], [-RIG.hand - 0.01, 0.052, 0.085, 0.015], [wrist + 0.005, 0.05, 0.066, 0.015]]);
    fore.block(skin, 0.028, 0.055, 0.028, -side * 0.012, -RIG.hand + 0.005, 0.052);
    if (officer && side === 1) fore.loft('#1a1a1a', [[wrist + 0.01, 0.074, 0.078, 0.02], [wrist + 0.035, 0.076, 0.08, 0.02]]);
    elbow.add(fore.mesh());
    shoulder.userData.joint = elbow;
    elbow.userData.hand = pivot(elbow, 0, -RIG.hand, 0);
  }

  // 4 and 5, the legs: hip → knee → foot.
  const bare = shorts || skirt;
  for (const side of [-1, 1]) {
    const hip = pivot(figure, side * RIG.hip.x * g * (woman ? 0.9 : 1), RIG.hip.y, 0);
    const thigh = new Shape();
    const seam: Skin = { front: clothCell('trousers'), over: [0.16, -RIG.thigh, 0] };
    if (skirt) thigh.loft(skin, [[-RIG.thigh, 0.105, 0.11, 0.03], [0, 0.15, 0.17, 0.045]]);
    else {
      const end = shorts ? -0.22 : -RIG.thigh;
      thigh.loft(trousers, [[end, shorts ? 0.155 : 0.13, shorts ? 0.165 : 0.14, 0.035], [-0.1, 0.16, 0.175, 0.045], [0.03, 0.155, 0.17, 0.045]], seam);
      if (shorts) thigh.loft(skin, [[-RIG.thigh, 0.105, 0.115, 0.03], [end + 0.01, 0.125, 0.135, 0.035]]);
    }
    // The yellow stripe down the uniform's side.
    if (officer) thigh.loft('#d8b03a', [[-RIG.thigh, 0.012, 0.03, 0, side * 0.064], [-0.1, 0.012, 0.03, 0, side * 0.079], [0.02, 0.012, 0.03, 0, side * 0.077]]);
    hip.add(thigh.mesh());
    const knee = pivot(hip, 0, -RIG.thigh, 0);
    const shin = new Shape();
    const low = -RIG.shin;
    if (bare) shin.loft(skin, [[low + 0.04, 0.068, 0.075, 0.02], [-0.09, 0.1, 0.118, 0.03, 0, -0.012], [0.02, 0.1, 0.11, 0.03]]);
    else shin.loft(trousers, [[officer ? low + 0.13 : low + 0.035, 0.108, 0.125, 0.03], [-0.08, 0.122, 0.14, 0.035, 0, -0.008], [0.02, 0.126, 0.138, 0.035]], { front: seam.front, over: [0.16, low, 0] });
    // Boots halfway up the shin; shoes; or sandals on a bare foot.
    if (officer) shin.loft(shoes, [[low + 0.03, 0.1, 0.115, 0.03], [low + 0.15, 0.122, 0.138, 0.035]]);
    const foot = bare && shoes !== '#d8d4c8' ? skin : shoes;
    shin.loft(foot, [[low - 0.005, 0.1, 0.235, 0.03, 0, 0.045], [low + 0.03, 0.095, 0.215, 0.035, 0, 0.04], [low + 0.062, 0.075, 0.1, 0.025, 0, -0.005]]);
    shin.loft(foot === skin ? '#3a2a1c' : '#15130f', [[low - 0.022, 0.108, 0.25, 0.03, 0, 0.045], [low, 0.108, 0.25, 0.03, 0, 0.045]]);
    if (foot === skin) shin.block('#3a2a1c', 0.1, 0.02, 0.03, 0, low + 0.032, 0.09);
    knee.add(shin.mesh());
    hip.userData.joint = knee;
  }

  figure.userData.shirt = `#${new THREE.Color(shirt).getHexString()}`;
  figure.userData.skin = skin;
  // To build the same person again, on a stretcher or back on their feet.
  figure.userData.seed = seed;
  // A little larger than life, so a person reads from the camera high above.
  figure.scale.setScalar(FIGURE_SCALE);
  return figure;
}
