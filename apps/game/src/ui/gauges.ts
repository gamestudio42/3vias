import * as THREE from 'three';

// What the car's dashboard (dash3d.ts) and the motorcycles' (bars3d.ts) are both made of.

/** How far a round dial's needle turns from zero to the end of its scale. */
export const SWEEP = (240 * Math.PI) / 180;
export const PLASTIC = '#22211f';

/** A dial face painted on a canvas: ticks and numbers, by day and lit at night. `white` is a white face with black numbers. */
export function dialFace(max: number, step: number, label: string, night: boolean, red?: number, white = false): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  const r = size / 2;
  g.fillStyle = white ? (night ? '#8fb096' : '#e6e8e2') : '#0d0d0c';
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  const ink = white ? '#161615' : night ? '#7cf09a' : '#e4ded0';
  const ticks = max / (step / 2);
  for (let index = 0; index <= ticks; index += 1) {
    const value = (index * step) / 2;
    const angle = -SWEEP / 2 + (value / max) * SWEEP - Math.PI / 2;
    const major = index % 2 === 0;
    const hot = red !== undefined && value >= red;
    g.strokeStyle = hot ? '#e04a36' : ink;
    g.lineWidth = major ? 5 : 3;
    g.beginPath();
    g.moveTo(r + Math.cos(angle) * (r - (major ? 30 : 20)), r + Math.sin(angle) * (r - (major ? 30 : 20)));
    g.lineTo(r + Math.cos(angle) * (r - 8), r + Math.sin(angle) * (r - 8));
    g.stroke();
    if (major) {
      g.fillStyle = hot ? '#e04a36' : ink;
      g.font = `bold ${max >= 100 ? 24 : 30}px Courier New, monospace`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(value), r + Math.cos(angle) * (r - 54), r + Math.sin(angle) * (r - 54));
    }
  }
  g.fillStyle = white ? '#3a3a38' : night ? '#4aa86a' : '#8a8478';
  g.font = '22px Courier New, monospace';
  g.textAlign = 'center';
  g.fillText(label, r, r + 40);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A small half dial (fuel, water): an arc with its two end letters and a label. */
export function halfFace(low: string, high: string, label: string, night: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#0d0d0c';
  g.beginPath();
  g.arc(64, 64, 64, 0, Math.PI * 2);
  g.fill();
  const ink = night ? '#7cf09a' : '#e4ded0';
  g.strokeStyle = ink;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(64, 70, 44, Math.PI * 1.2, Math.PI * 1.8);
  g.stroke();
  g.fillStyle = ink;
  g.font = 'bold 20px Courier New, monospace';
  g.textAlign = 'center';
  g.fillText(low, 26, 56);
  g.fillText(high, 102, 56);
  g.fillStyle = night ? '#4aa86a' : '#8a8478';
  g.font = '15px Courier New, monospace';
  g.fillText(label, 64, 104);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A short text on a little canvas: lamp labels, the gear window, the radio's display. */
export class Label {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private last = '';
  constructor(
    width: number,
    height: number,
    private readonly font: string,
    private readonly ink: string,
    private readonly paper: string,
  ) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }
  set(text: string, ink = this.ink): void {
    const key = `${text}|${ink}`;
    if (key === this.last) return;
    this.last = key;
    const g = this.canvas.getContext('2d')!;
    g.fillStyle = this.paper;
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.fillStyle = ink;
    g.font = this.font;
    g.textBaseline = 'top';
    // Wrapped on words, as many lines as fit.
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > this.canvas.width - 8 && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    const size = Number.parseInt(this.font.match(/(\d+)px/)?.[1] ?? '16', 10);
    const single = lines.length === 1;
    g.textAlign = single ? 'center' : 'left';
    lines.forEach((text, index) =>
      g.fillText(text, single ? this.canvas.width / 2 : 4, single ? (this.canvas.height - size) / 2 : 3 + index * (size + 2)),
    );
    this.texture.needsUpdate = true;
  }
}

/** The needle's angle for a value on a round dial. */
export function needleAngle(value: number, max: number): number {
  return SWEEP / 2 - (Math.max(0, Math.min(max, value)) / max) * SWEEP;
}

/** The switches' backlit symbols, each drawn in a 64x64 square with the pen already set. */
export const SYMBOL: Record<'farol' | 'giroflex' | 'sirene' | 'holofote' | 'alerta', (g: CanvasRenderingContext2D) => void> = {
  farol: (g) => {
    // The headlamp: a D facing left, its beams out to the left.
    g.beginPath();
    g.moveTo(40, 12);
    g.bezierCurveTo(62, 12, 62, 52, 40, 52);
    g.closePath();
    g.stroke();
    for (const y of [18, 28, 38, 48]) {
      g.beginPath();
      g.moveTo(30, y);
      g.lineTo(8, y + 3);
      g.stroke();
    }
  },
  giroflex: (g) => {
    // The beacon: a dome on a base, rays round its top.
    g.beginPath();
    g.arc(32, 44, 13, Math.PI, 0);
    g.closePath();
    g.fill();
    g.fillRect(14, 46, 36, 6);
    for (const a of [-2.6, -2, -1.57, -1.1, -0.5]) {
      g.beginPath();
      g.moveTo(32 + Math.cos(a) * 19, 42 + Math.sin(a) * 19);
      g.lineTo(32 + Math.cos(a) * 28, 42 + Math.sin(a) * 28);
      g.stroke();
    }
  },
  sirene: (g) => {
    // A horn speaker and its sound waves.
    g.beginPath();
    g.moveTo(8, 26);
    g.lineTo(20, 26);
    g.lineTo(34, 14);
    g.lineTo(34, 50);
    g.lineTo(20, 38);
    g.lineTo(8, 38);
    g.closePath();
    g.fill();
    for (const r of [10, 19]) {
      g.beginPath();
      g.arc(36, 32, r, -0.8, 0.8);
      g.stroke();
    }
  },
  holofote: (g) => {
    // The lamp on its bracket, its beam out to the right.
    g.beginPath();
    g.arc(20, 30, 12, 0, Math.PI * 2);
    g.fill();
    g.fillRect(16, 42, 8, 12);
    g.beginPath();
    g.moveTo(34, 22);
    g.lineTo(58, 12);
    g.moveTo(34, 38);
    g.lineTo(58, 48);
    g.moveTo(36, 30);
    g.lineTo(60, 30);
    g.stroke();
  },
  alerta: (g) => {
    g.beginPath();
    g.moveTo(32, 10);
    g.lineTo(55, 52);
    g.lineTo(9, 52);
    g.closePath();
    g.stroke();
    g.beginPath();
    g.moveTo(32, 24);
    g.lineTo(44, 45);
    g.lineTo(20, 45);
    g.closePath();
    g.stroke();
  },
};
