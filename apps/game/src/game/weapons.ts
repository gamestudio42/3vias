import * as THREE from 'three';
import { ps1Material } from '../render/ps1';

/**
 * The officer's guns (GDD: revólver, escopeta, submetralhadora). The revolver is always in the
 * holster; the long guns come from the post's armoury. Shots are instant rays along the way the
 * officer looks (the mouse), with each gun's spread; the shotgun fires a spray of pellets.
 */
export type WeaponKind = 'revolver' | 'escopeta' | 'submetralhadora' | 'fuzil';

export interface WeaponSpec {
  name: string;
  /** Rounds in the cylinder or magazine. */
  rounds: number;
  /** Seconds between shots, and to reload. */
  interval: number;
  reload: number;
  /** How far a shot counts, m, and how far off the line it may go, rad. */
  range: number;
  spread: number;
  pellets: number;
  /** Keeps firing while the button is held. */
  automatic: boolean;
  twoHands: boolean;
  /** How loud and how low its report is. */
  loud: number;
  pitch: number;
}

export const WEAPONS: Record<WeaponKind, WeaponSpec> = {
  // Reach (owner, 21/12): the shotgun least, the revolver middling, the submachine gun more, the FAL far.
  revolver: { name: 'Revólver .38', rounds: 6, interval: 0.45, reload: 2.4, range: 32, spread: 0.03, pellets: 1, automatic: false, twoHands: false, loud: 0.7, pitch: 1 },
  escopeta: { name: 'Escopeta calibre 12', rounds: 5, interval: 0.95, reload: 3.4, range: 20, spread: 0.08, pellets: 8, automatic: false, twoHands: true, loud: 1, pitch: 0.7 },
  submetralhadora: { name: 'Submetralhadora 9 mm', rounds: 30, interval: 0.09, reload: 2.8, range: 45, spread: 0.06, pellets: 1, automatic: true, twoHands: true, loud: 0.55, pitch: 1.25 },
  fuzil: { name: 'Fuzil FAL 7,62', rounds: 20, interval: 0.3, reload: 3.2, range: 90, spread: 0.012, pellets: 1, automatic: false, twoHands: true, loud: 1.3, pitch: 0.8 },
};
export const ARMS: WeaponKind[] = ['revolver', 'escopeta', 'submetralhadora', 'fuzil'];

/**
 * The gun, to hang on the right arm: the arm's own -y runs out of the hand, so the barrel
 * lies along -y. Sizes are before the figure's scale.
 */
export function gunModel(kind: WeaponKind): THREE.Group {
  const gun = new THREE.Group();
  const steel = ps1Material('#1c1c1e');
  const wood = ps1Material('#5a3a22');
  const part = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number): void => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    gun.add(mesh);
  };
  // Seen from above at a few metres, each gun should read by its outline: the revolver short with a
  // fat cylinder, the shotgun a long double tube with a wooden pump, the FAL long with its magazine,
  // carry handle and flash hider, the submachine gun short and boxy with a magazine and a wire stock.
  // Along the gun, -y is towards the muzzle; when aiming, +z is up.
  const black = ps1Material('#0e0e10');
  const grey = ps1Material('#3a3a3e');
  let muzzleAt: number;
  if (kind === 'revolver') {
    part(0.034, 0.17, 0.034, steel, 0, -0.45, 0.035);
    part(0.075, 0.08, 0.075, grey, 0, -0.34, 0.02);
    part(0.04, 0.1, 0.06, steel, 0, -0.29, 0.02);
    part(0.02, 0.02, 0.025, steel, 0, -0.52, 0.06);
    part(0.02, 0.03, 0.03, steel, 0, -0.27, 0.055);
    part(0.05, 0.07, 0.15, wood, 0, -0.27, -0.06);
    part(0.012, 0.05, 0.04, steel, 0, -0.32, -0.03);
    muzzleAt = -0.54;
  } else if (kind === 'escopeta') {
    part(0.042, 0.7, 0.042, steel, 0, -0.6, 0.045);
    part(0.038, 0.52, 0.038, grey, 0, -0.55, -0.005);
    part(0.075, 0.2, 0.075, wood, 0, -0.66, 0.0);
    part(0.06, 0.2, 0.1, steel, 0, -0.22, 0.02);
    part(0.05, 0.08, 0.1, wood, 0, -0.18, -0.07);
    part(0.06, 0.28, 0.12, wood, 0, 0.0, -0.02);
    part(0.065, 0.03, 0.14, black, 0, 0.15, -0.02);
    part(0.015, 0.02, 0.02, steel, 0, -0.94, 0.075);
    muzzleAt = -0.96;
  } else if (kind === 'fuzil') {
    part(0.032, 0.32, 0.032, steel, 0, -0.86, 0.03);
    part(0.045, 0.08, 0.045, black, 0, -1.05, 0.03);
    part(0.07, 0.3, 0.08, wood, 0, -0.56, 0.02);
    part(0.07, 0.26, 0.1, steel, 0, -0.3, 0.02);
    part(0.05, 0.08, 0.2, black, 0, -0.38, -0.12);
    part(0.02, 0.18, 0.02, black, 0, -0.3, 0.1);
    part(0.05, 0.06, 0.1, wood, 0, -0.17, -0.08);
    part(0.06, 0.35, 0.12, wood, 0, -0.005, 0.0);
    part(0.02, 0.03, 0.05, steel, 0, -0.98, 0.07);
    muzzleAt = -1.09;
  } else {
    part(0.065, 0.38, 0.085, steel, 0, -0.45, 0.02);
    part(0.032, 0.12, 0.032, black, 0, -0.69, 0.03);
    part(0.04, 0.055, 0.22, grey, 0, -0.42, -0.13);
    part(0.045, 0.06, 0.1, black, 0, -0.28, -0.06);
    part(0.015, 0.28, 0.015, steel, 0.025, -0.12, 0.03);
    part(0.015, 0.28, 0.015, steel, -0.025, -0.12, 0.03);
    part(0.07, 0.02, 0.07, steel, 0, 0.02, 0.0);
    part(0.02, 0.02, 0.03, steel, 0, -0.62, 0.075);
    muzzleAt = -0.76;
  }
  // Where the shots leave: the end of the barrel (the gun points down the arm, -y).
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, muzzleAt, 0.03);
  gun.add(muzzle);
  // The other end of the bore, in the hand: with the muzzle, the line every shot follows.
  const breech = new THREE.Object3D();
  breech.name = 'breech';
  breech.position.set(0, -0.3, 0.03);
  gun.add(breech);
  return gun;
}
