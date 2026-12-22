import * as THREE from 'three';
import { ps1Material } from '../render/ps1';
import { gunModel, type WeaponKind } from './weapons';

/**
 * What each officer wears and carries, and what they get better at (owner, 21/12: "um inventário
 * por soldado, no estilo RPG, que combina com a ficha de evolução"). Everything belongs to the
 * post: a thing on one officer is not in the store for another. The rules only; the screen is in
 * ui/kit.ts and main.ts ties both to the game.
 */
export type LongGun = Exclude<WeaponKind, 'revolver'>;
export const LONG_GUNS: readonly LongGun[] = ['escopeta', 'submetralhadora', 'fuzil'];
/** The handheld radio: the old one hisses and does not reach far. */
export type Handset = 'velho' | 'novo';

/** The service revolver is always in the holster, so it is not listed. */
export interface Kit {
  long: LongGun | null;
  vest: boolean;
  radio: Handset | null;
  torch: boolean;
}

/** How many of each the post owns, on the officers and on the shelf together. The guns are the armoury's racks. */
export interface Store {
  vest: number;
  velho: number;
  novo: number;
  torch: number;
  /** The aerial on the post's roof: every handset reaches twice as far. */
  aerial: boolean;
}

/** Long guns in each of the armoury's racks. */
export const GUNS_PER_RACK = 2;
/** Cr$ mil. The old handset is not made any more. */
export const PRICE = { vest: 25, novo: 30, torch: 2, aerial: 120 } as const;
export const HANDSET: Record<Handset, { name: string; reach: number }> = {
  velho: { name: 'HT velho', reach: 4000 },
  novo: { name: 'HT novo', reach: 12000 },
};

export function firstStore(given: boolean): Store {
  return given ? { vest: 2, velho: 2, novo: 1, torch: 3, aerial: false } : { vest: 0, velho: 2, novo: 0, torch: 2, aerial: false };
}

/** What each of the crew has on the first day; the sergeant's patrol has the best radio there is. */
export function firstKit(unit: string, given: boolean): Kit {
  if (unit === '01') return { long: null, vest: false, radio: given ? 'novo' : 'velho', torch: true };
  return { long: null, vest: false, radio: given ? 'velho' : null, torch: given || unit === '02' };
}

export type StoreItem = LongGun | Handset | 'vest' | 'torch';

/** How many are left on the shelf. `racks`: the armoury's racks for a gun. */
export function onShelf(item: StoreItem, store: Store, kits: readonly Kit[], racks: (gun: LongGun) => number): number {
  const out = kits.filter((kit) => (item === 'vest' || item === 'torch' ? kit[item] : kit.radio === item || kit.long === item)).length;
  const owned = item === 'vest' || item === 'torch' || item === 'velho' || item === 'novo' ? store[item] : racks(item) * GUNS_PER_RACK;
  return Math.max(0, owned - out);
}

/** How well a handset hears the post from `metres` away, 0 (nothing) .. 1. */
export function signal(radio: Handset | null, metres: number, aerial: boolean): number {
  if (!radio) return 0;
  return Math.max(0, 1 - metres / (HANDSET[radio].reach * (aerial ? 2 : 1)));
}

// --- what they get better at

export type Skill = 'pontaria' | 'volante' | 'faro' | 'calma';
export type Skills = Record<Skill, number>;
export const SKILLS: readonly { id: Skill; name: string; from: string }[] = [
  { id: 'pontaria', name: 'PONTARIA', from: 'sobe acertando tiro · fecha a mira' },
  { id: 'volante', name: 'VOLANTE', from: 'sobe em perseguição · segura melhor o carro' },
  { id: 'faro', name: 'FARO', from: 'sobe com auto certo · avisa o que não bate' },
  { id: 'calma', name: 'CALMA', from: 'sobe no socorro · estabiliza mais rápido' },
];
export const noSkills = (): Skills => ({ pontaria: 0, volante: 0, faro: 0, calma: 0 });

/** The most any one skill grows in a shift: it takes weeks, not an afternoon at the range. */
export const SHIFT_CAP = 0.6;

/** What a name starts with, 3 to 9 of 10, always the same (the aim and driving the old files showed). */
export function firstSkills(name: string): Skills {
  let hash = 7;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 100003;
  const pick = (salt: number): number => 3 + Math.floor((((hash * (salt * 7919 + 13)) % 9973) / 9973) * 7);
  return { pontaria: pick(3), volante: pick(4), faro: pick(9), calma: pick(10) };
}

/** Practice: the better they are, the slower it comes. Returns how much it grew. */
export function train(skills: Skills, gained: Skills, skill: Skill, amount: number): number {
  const step = Math.max(0, Math.min(amount * (1.1 - skills[skill] / 10), SHIFT_CAP - gained[skill], 10 - skills[skill]));
  skills[skill] += step;
  gained[skill] += step;
  return step;
}

/** A skill as a multiplier: 1 in the middle, `each` more or less for every point off it. */
export function knack(level: number, each: number): number {
  return 1 + (level - 5) * each;
}

// --- on the figure

const box = (parent: THREE.Object3D, w: number, h: number, d: number, colour: string, x: number, y: number, z: number): void => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ps1Material(colour));
  mesh.position.set(x, y, z);
  parent.add(mesh);
};

/** Dresses a figure (effects.ts, buildFigure) in the kit; `inHand`, a gun that is not on the back now. */
export function wearKit(figure: THREE.Group, kit: Kit, inHand: WeaponKind | null = null): void {
  const key = `${kit.long}|${kit.vest}|${kit.radio}|${kit.torch}|${inHand === kit.long}`;
  if (figure.userData.kit === key) return;
  figure.userData.kit = key;
  const torso = figure.children[1] as THREE.Mesh<THREE.BoxGeometry>;
  const old = torso.getObjectByName('kit');
  old?.traverse((part) => {
    const mesh = part as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
  old?.removeFromParent();
  const worn = new THREE.Group();
  worn.name = 'kit';
  torso.add(worn);
  const width = torso.geometry.parameters.width;
  const front = kit.vest ? 0.17 : 0.135;
  if (kit.vest) {
    box(worn, width + 0.05, 0.42, 0.31, '#20252c', 0, -0.05, 0);
    // Light strips on the chest and across the back, to read from above.
    box(worn, width * 0.7, 0.07, 0.01, '#e2c04a', 0, -0.06, 0.16);
    box(worn, width * 0.8, 0.09, 0.01, '#e2c04a', 0, 0.02, -0.16);
    for (const side of [-1, 1]) box(worn, 0.11, 0.05, 0.3, '#20252c', side * width * 0.3, 0.19, 0);
  }
  if (kit.radio) {
    const fresh = kit.radio === 'novo';
    box(worn, fresh ? 0.07 : 0.09, fresh ? 0.13 : 0.17, 0.05, fresh ? '#0d0e10' : '#4a4c40', -0.11, 0.05, front + 0.015);
    box(worn, 0.016, fresh ? 0.1 : 0.22, 0.016, '#0a0a0a', -0.135, fresh ? 0.16 : 0.24, front + 0.015);
    box(worn, 0.02, 0.02, 0.01, '#e0402a', -0.09, 0.09, front + 0.045);
  }
  if (kit.torch) {
    box(worn, 0.05, 0.2, 0.05, '#17181a', width / 2 + 0.04, -0.43, 0.03);
    box(worn, 0.07, 0.05, 0.07, '#c8ccd0', width / 2 + 0.04, -0.32, 0.03);
  }
  if (kit.long && inHand !== kit.long) {
    // Slung across the back, muzzle up over the left shoulder; the gun's middle on the spine.
    const gun = gunModel(kit.long);
    gun.rotation.set(0, 0, 2.55);
    const middle = new THREE.Vector3(0, -0.42, 0).applyEuler(gun.rotation);
    gun.position.set(-middle.x, -middle.y, -(front + 0.06));
    worn.add(gun);
  }
}
