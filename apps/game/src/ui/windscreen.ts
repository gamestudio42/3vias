/**
 * The windscreen over the road: in the rain drops gather on the glass, and the wiper
 * (off, slow, fast) sweeps them away. Two blades on pivots just above the dash, drawn on
 * a flat canvas over the 3D view, under the dash and the HUD.
 */
interface Drop {
  x: number;
  y: number;
  r: number;
}
/** A splash of dirt or mud thrown up from the road or by the car ahead. */
interface Splat {
  x: number;
  y: number;
  r: number;
  /** How opaque: each pass of the blade wears it down, faster on wet glass. */
  a: number;
  /** A few blobs around the centre, so it is not a plain disc. */
  blobs: [number, number, number][];
  color: string;
}

/** Seconds for one sweep out and back, slow and fast. */
const CYCLE = [0, 1.6, 0.85];
/** How far each blade swings, from lying flat to the right of its pivot. */
const SWING = (150 * Math.PI) / 180;

export class Windscreen {
  private readonly g: CanvasRenderingContext2D;
  private drops: Drop[] = [];
  private splats: Splat[] = [];
  /** The angle the blades were at last frame: a splat between it and now was wiped. */
  private lastAngle = 0;
  private phase = 0;
  /** The blades lie at rest until the cycle under way is done. */
  private sweeping = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
  }

  /** Throws everything off the glass (a new car, a restart). */
  clear(): void {
    this.drops = [];
    this.splats = [];
  }

  /**
   * `rain` 0..1 how hard it falls; `mud` 0..1 how much dirt is flying at the glass, and
   * `muddy` whether it is wet mud (dark) or dust (pale); `speed` 0 off, 1 slow, 2 fast;
   * `bottom` where the dash starts (px); `airflow` the car's forward speed (m/s).
   */
  update(dt: number, rain: number, speed: number, bottom: number, mud = 0, muddy = false, airflow = 0): void {
    const { canvas, g } = this;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      this.drops = [];
    }
    // New drops land in proportion to the rain and the size of the glass.
    const landing = rain * dt * (width * bottom) / 2500;
    for (let n = Math.floor(landing + Math.random()); n > 0; n -= 1) {
      if (this.drops.length > 600) this.drops.shift();
      this.drops.push({ x: Math.random() * width, y: Math.random() * bottom, r: 1.5 + Math.random() * 3.5 });
    }
    // The wind of the drive pushes the drops up the glass, the big ones first; once the rain
    // stops they also dry, slowly standing still, fast on the road (owner, 21/12).
    const wind = Math.max(0, airflow);
    const drying = rain < 0.5 ? (0.5 - rain) * 2 * (0.06 + wind * 0.025) : 0;
    for (const drop of this.drops) {
      if (wind > 8) drop.y -= (wind - 8) * dt * drop.r * 0.8;
      drop.r -= drying * dt;
    }
    this.drops = this.drops.filter((drop) => drop.r > 0.7 && drop.y > -drop.r);
    for (let n = Math.floor(mud * dt * 14 + Math.random()); n > 0 && mud > 0; n -= 1) {
      if (this.splats.length > 260) this.splats.shift();
      const r = 4 + Math.random() * (muddy ? 14 : 8);
      const blobs: [number, number, number][] = Array.from({ length: 3 + Math.floor(Math.random() * 4) }, () => [
        (Math.random() - 0.5) * r * 1.6,
        (Math.random() - 0.5) * r * 1.6,
        r * (0.3 + Math.random() * 0.5),
      ]);
      const tone = muddy ? ['#3a2a1a', '#4a3520', '#2e2216'] : ['#8a7458', '#9a8466', '#7a6650'];
      this.splats.push({ x: Math.random() * width, y: Math.random() * bottom * 0.9, r, a: muddy ? 0.85 : 0.55, blobs, color: tone[Math.floor(Math.random() * 3)]! });
    }
    if (speed > 0 || this.sweeping) {
      this.sweeping = true;
      const cycle = CYCLE[speed] || CYCLE[1]!;
      this.phase += dt / cycle;
      if (this.phase >= 1) {
        this.phase = 0;
        this.sweeping = speed > 0;
      }
    }
    const angle = SWING * Math.sin(this.phase * Math.PI);
    const from = Math.min(angle, this.lastAngle) - 0.05;
    const to = Math.max(angle, this.lastAngle) + 0.05;
    this.lastAngle = angle;
    const blades = [
      { x: width * 0.28, y: bottom + 6 },
      { x: width * 0.72, y: bottom + 6 },
    ];
    const length = Math.min(width * 0.36, bottom * 0.95);
    // The blades wipe what they pass: drops within reach of a blade at this angle go.
    if (this.sweeping) {
      this.drops = this.drops.filter((drop) =>
        blades.every(({ x, y }) => {
          const dx = drop.x - x;
          const dy = y - drop.y;
          const reach = Math.hypot(dx, dy);
          if (reach > length) return true;
          const at = Math.atan2(dy, dx);
          return Math.abs(at - angle) > 0.08;
        }),
      );
      // Dirt only smears thinner at each pass: on wet glass it goes in two or three,
      // on dry glass it takes many (no washer fluid in this patrol).
      const wear = rain > 0.3 ? 0.45 : 0.12;
      for (const splat of this.splats) {
        for (const { x, y } of blades) {
          const at = Math.atan2(y - splat.y, splat.x - x);
          if (Math.hypot(splat.x - x, y - splat.y) <= length + splat.r && at >= from && at <= to) {
            splat.a -= wear;
            splat.x += Math.cos(at + Math.PI / 2) * 3;
          }
        }
      }
      this.splats = this.splats.filter((splat) => splat.a > 0.06);
    }
    // Rain washes dirt off by itself, slowly.
    if (rain > 0.3) for (const splat of this.splats) splat.a -= dt * 0.01 * rain;

    g.clearRect(0, 0, width, height);
    for (const splat of this.splats) {
      g.globalAlpha = Math.max(0, Math.min(1, splat.a));
      g.fillStyle = splat.color;
      g.beginPath();
      g.arc(splat.x, splat.y, splat.r, 0, Math.PI * 2);
      for (const [dx, dy, r] of splat.blobs) {
        g.moveTo(splat.x + dx + r, splat.y + dy);
        g.arc(splat.x + dx, splat.y + dy, r, 0, Math.PI * 2);
      }
      g.fill();
    }
    g.globalAlpha = 1;
    for (const drop of this.drops) {
      g.fillStyle = 'rgb(200 214 224 / 32%)';
      g.beginPath();
      g.arc(drop.x, drop.y, drop.r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgb(255 255 255 / 45%)';
      g.fillRect(drop.x - drop.r * 0.4, drop.y - drop.r * 0.5, Math.max(1, drop.r * 0.4), Math.max(1, drop.r * 0.4));
    }
    if (!this.sweeping && this.phase === 0) return;
    for (const { x, y } of blades) {
      const ex = x + Math.cos(angle) * length;
      const ey = y - Math.sin(angle) * length;
      const thick = Math.max(6, width / 160);
      g.lineCap = 'round';
      g.strokeStyle = '#141312';
      g.lineWidth = thick;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(ex, ey);
      g.stroke();
      // The rubber along the outer two thirds.
      g.strokeStyle = '#2a2826';
      g.lineWidth = thick * 2.2;
      g.beginPath();
      g.moveTo(x + (ex - x) * 0.3, y + (ey - y) * 0.3);
      g.lineTo(ex, ey);
      g.stroke();
    }
  }
}
