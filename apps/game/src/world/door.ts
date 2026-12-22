import * as THREE from 'three';
import { ps1Material } from '../render/ps1';

/**
 * A door that opens and closes (owner, 21/12: "as portas estão erradas... o E poderia abrir ou
 * fechar portas"): the frame, one leaf or two on their hinges, handles both sides. In its own
 * frame it stands across x, centred at 0, and opens towards +z; whoever builds it places `group`.
 */
export type DoorStyle = 'wood' | 'glass';

/** Leaf thickness and frame section, m. */
const LEAF = 0.05;
const FRAME = 0.08;
/** Open, the leaf stops a little short of square. */
const OPEN_ANGLE = (86 * Math.PI) / 180;
/** Seconds to swing. */
const SWING = 0.45;

export class Door {
  readonly group = new THREE.Group();
  /** What was asked with E. */
  open: boolean;
  /** Seconds it is still held open for someone of the post walking through. */
  held = 0;
  /** 0 shut, 1 open. */
  private swing: number;
  private readonly leaves: { pivot: THREE.Group; turn: number }[] = [];

  /** `width` and `height` of the opening, `depth` of the wall it is in. */
  constructor(readonly width: number, height: number, depth: number, style: DoorStyle, leaves: 1 | 2 = 1, open = false) {
    this.open = open;
    this.swing = open ? 1 : 0;
    const frame = ps1Material(style === 'glass' ? '#1a1c1e' : '#4e3420');
    const box = (parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number): void => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      parent.add(mesh);
    };
    const deep = depth + 0.04;
    for (const side of [-1, 1]) box(this.group, FRAME, height, deep, frame, side * (width / 2 - FRAME / 2), height / 2, 0);
    box(this.group, width, FRAME, deep, frame, 0, height - FRAME / 2, 0);
    const clear = width - FRAME * 2;
    const wide = clear / leaves - 0.01;
    const tall = height - FRAME - 0.03;
    const metal = ps1Material('#c8c4ba');
    for (let n = 0; n < leaves; n += 1) {
      // Hinged at the jamb on its own side: the leaf runs from there to the middle.
      const dir = n === 0 ? 1 : -1;
      const pivot = new THREE.Group();
      pivot.position.set((-dir * clear) / 2, 0, 0);
      this.group.add(pivot);
      if (style === 'wood') {
        box(pivot, wide, tall, LEAF, ps1Material('#7a5232'), (dir * wide) / 2, tall / 2 + 0.02, 0);
        const panel = ps1Material('#8c6240');
        for (const [y, h] of [[0.52, 0.72], [1.46, 0.82]] as const) box(pivot, wide - 0.28, h, LEAF + 0.02, panel, (dir * wide) / 2, y, 0);
      } else {
        const stile = 0.07;
        for (const x of [stile / 2, wide - stile / 2]) box(pivot, stile, tall, LEAF, frame, dir * x, tall / 2 + 0.02, 0);
        for (const [y, h] of [[0.12, 0.2], [tall - 0.03, 0.1]] as const) box(pivot, wide - stile * 2, h, LEAF, frame, (dir * wide) / 2, y, 0);
        const glass = ps1Material('#5f8794');
        glass.transparent = true;
        glass.opacity = 0.55;
        box(pivot, wide - stile * 2, tall - 0.3, 0.02, glass, (dir * wide) / 2, tall / 2 + 0.07, 0);
      }
      // A lever on wood, a pull bar on glass, on both faces, away from the hinge.
      const reach = dir * (wide - 0.1);
      for (const face of [-1, 1]) {
        if (style === 'wood') box(pivot, 0.14, 0.04, 0.05, metal, reach - dir * 0.03, 1.02, face * (LEAF / 2 + 0.03));
        else box(pivot, 0.04, 0.5, 0.05, metal, reach + dir * 0.03, 1.1, face * (LEAF / 2 + 0.03));
      }
      this.leaves.push({ pivot, turn: -dir * OPEN_ANGLE });
    }
    this.pose();
  }

  /** Wide enough open for someone to go through. */
  get passable(): boolean {
    return this.swing > 0.6;
  }

  toggle(): void {
    this.open = !this.open;
    this.held = 0;
  }

  update(dt: number): void {
    this.held = Math.max(0, this.held - dt);
    const want = this.open || this.held > 0 ? 1 : 0;
    if (this.swing === want) return;
    const step = dt / SWING;
    this.swing = want > this.swing ? Math.min(want, this.swing + step) : Math.max(want, this.swing - step);
    this.pose();
  }

  private pose(): void {
    const eased = this.swing * this.swing * (3 - 2 * this.swing);
    for (const { pivot, turn } of this.leaves) pivot.rotation.y = turn * eased;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      part.geometry.dispose();
      for (const material of [part.material].flat()) material.dispose();
    });
  }
}
