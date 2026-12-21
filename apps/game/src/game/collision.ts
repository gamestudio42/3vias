import type { Collider } from '../world/road';
import type { Piece } from './debris';
import type { Vehicle } from './vehicle';

/** What a collision tells the damage system: where, how hard, along which normal. */
export interface Impact {
  vehicle: Vehicle;
  /** What it hit: another vehicle, a roadside collider, a loose piece, an animal. */
  other: unknown;
  /** Contact point on the ground plane. */
  x: number;
  z: number;
  /** Unit normal pointing away from `vehicle`, into what it hit. */
  nx: number;
  nz: number;
  /** Change of speed this vehicle took, m/s. */
  deltaV: number;
}

const RESTITUTION = 0.18;
const FRICTION = 0.45;

interface Axes {
  fx: number;
  fz: number;
  lx: number;
  lz: number;
}

function axes(v: Vehicle): Axes {
  const sin = Math.sin(v.heading);
  const cos = Math.cos(v.heading);
  return { fx: sin, fz: cos, lx: cos, lz: -sin };
}

function corners(v: Vehicle, a: Axes): [number, number][] {
  const out: [number, number][] = [];
  for (const sf of [1, -1]) {
    for (const sl of [1, -1]) {
      out.push([
        v.x + a.fx * v.halfLength * sf + a.lx * v.halfWidth * sl,
        v.z + a.fz * v.halfLength * sf + a.lz * v.halfWidth * sl,
      ]);
    }
  }
  return out;
}

function inside(v: Vehicle, a: Axes, px: number, pz: number): boolean {
  const dx = px - v.x;
  const dz = pz - v.z;
  return Math.abs(dx * a.fx + dz * a.fz) <= v.halfLength && Math.abs(dx * a.lx + dz * a.lz) <= v.halfWidth;
}

/**
 * Resolves an impulse between two bodies at a contact (cx, cz) along normal n
 * (from A to B). B may be immovable (mass Infinity) or a vehicle.
 */
function resolve(
  a: Vehicle,
  b: Vehicle | null,
  bMass: number,
  cx: number,
  cz: number,
  nx: number,
  nz: number,
): number {
  const rax = cx - a.x;
  const raz = cz - a.z;
  const va = a.pointVelocity(rax, raz);
  let rbx = 0;
  let rbz = 0;
  let vb = { x: 0, z: 0 };
  if (b) {
    rbx = cx - b.x;
    rbz = cz - b.z;
    vb = b.pointVelocity(rbx, rbz);
  }
  const rvx = vb.x - va.x;
  const rvz = vb.z - va.z;
  const closing = rvx * nx + rvz * nz;
  if (closing > 0) return 0;

  const cross = (rx: number, rz: number, x: number, z: number): number => rz * x - rx * z;
  const raN = cross(rax, raz, nx, nz);
  const rbN = cross(rbx, rbz, nx, nz);
  const inverse =
    1 / a.spec.mass + raN * raN / a.inertia + (b ? 1 / b.spec.mass + rbN * rbN / b.inertia : 1 / bMass);
  const j = (-(1 + RESTITUTION) * closing) / inverse;
  a.applyImpulse(-j * nx, -j * nz, rax, raz);
  b?.applyImpulse(j * nx, j * nz, rbx, rbz);

  // Friction along the contact, so cars scrape and spin instead of gliding off.
  const tx = -nz;
  const tz = nx;
  const sliding = rvx * tx + rvz * tz;
  const raT = cross(rax, raz, tx, tz);
  const rbT = cross(rbx, rbz, tx, tz);
  const inverseT =
    1 / a.spec.mass + raT * raT / a.inertia + (b ? 1 / b.spec.mass + rbT * rbT / b.inertia : 1 / bMass);
  const jt = Math.max(-FRICTION * j, Math.min(FRICTION * j, -sliding / inverseT));
  a.applyImpulse(-jt * tx, -jt * tz, rax, raz);
  b?.applyImpulse(jt * tx, jt * tz, rbx, rbz);
  return j;
}

/** Vehicle against vehicle: two boxes, separating axis test, one contact point. */
export function collideVehicles(a: Vehicle, b: Vehicle): Impact[] {
  const reach = Math.hypot(a.halfLength, a.halfWidth) + Math.hypot(b.halfLength, b.halfWidth);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  if (dx * dx + dz * dz > reach * reach) return [];
  const axA = axes(a);
  const axB = axes(b);
  let depth = Infinity;
  let nx = 0;
  let nz = 0;
  for (const [ux, uz] of [
    [axA.fx, axA.fz],
    [axA.lx, axA.lz],
    [axB.fx, axB.fz],
    [axB.lx, axB.lz],
  ] as const) {
    const extentA = a.halfLength * Math.abs(axA.fx * ux + axA.fz * uz) + a.halfWidth * Math.abs(axA.lx * ux + axA.lz * uz);
    const extentB = b.halfLength * Math.abs(axB.fx * ux + axB.fz * uz) + b.halfWidth * Math.abs(axB.lx * ux + axB.lz * uz);
    const distance = dx * ux + dz * uz;
    const overlap = extentA + extentB - Math.abs(distance);
    if (overlap <= 0) return [];
    if (overlap < depth) {
      depth = overlap;
      const sign = distance >= 0 ? 1 : -1;
      nx = ux * sign;
      nz = uz * sign;
    }
  }
  // Contact: the corners that went in, averaged.
  let cx = 0;
  let cz = 0;
  let count = 0;
  for (const [px, pz] of corners(b, axB)) {
    if (inside(a, axA, px, pz)) {
      cx += px;
      cz += pz;
      count += 1;
    }
  }
  for (const [px, pz] of corners(a, axA)) {
    if (inside(b, axB, px, pz)) {
      cx += px;
      cz += pz;
      count += 1;
    }
  }
  if (count === 0) {
    cx = (a.x + b.x) / 2;
    cz = (a.z + b.z) / 2;
  } else {
    cx /= count;
    cz /= count;
  }
  // Push apart by mass, so they never stay inside each other.
  const shareA = b.spec.mass / (a.spec.mass + b.spec.mass);
  a.x -= nx * depth * shareA;
  a.z -= nz * depth * shareA;
  b.x += nx * depth * (1 - shareA);
  b.z += nz * depth * (1 - shareA);

  const j = resolve(a, b, b.spec.mass, cx, cz, nx, nz);
  if (j <= 0) return [];
  return [
    { vehicle: a, other: b, x: cx, z: cz, nx, nz, deltaV: j / a.spec.mass },
    { vehicle: b, other: a, x: cx, z: cz, nx: -nx, nz: -nz, deltaV: j / b.spec.mass },
  ];
}

/** Vehicle against a roadside circle (tree, post, marker). */
export function collideCollider(v: Vehicle, c: Collider): Impact | null {
  return circle(v, c.x, c.z, c.radius, c.mass, c, c.along)?.impact ?? null;
}

/**
 * Vehicle against a loose piece on the road (a wheel, a post, a person). The
 * piece is pushed away with the impulse; the vehicle takes the jolt.
 */
export function collidePiece(v: Vehicle, piece: Piece): { impact: Impact; jx: number; jz: number } | null {
  if (piece.mesh.position.y > 1.6) return null;
  return circle(v, piece.mesh.position.x, piece.mesh.position.z, piece.radius, piece.mass, piece);
}

/** Vehicle against any movable round body on the ground (an animal): it gets the impulse back. */
export function collideBody(v: Vehicle, x: number, z: number, radius: number, mass: number, other: unknown): { impact: Impact; jx: number; jz: number } | null {
  return circle(v, x, z, radius, mass, other);
}

function circle(
  v: Vehicle,
  x: number,
  z: number,
  radius: number,
  mass: number,
  other: unknown,
  rail?: { x: number; z: number },
): { impact: Impact; jx: number; jz: number } | null {
  const c = { x, z, radius, mass };
  const dx = c.x - v.x;
  const dz = c.z - v.z;
  const reach = Math.hypot(v.halfLength, v.halfWidth) + c.radius;
  if (dx * dx + dz * dz > reach * reach) return null;
  const a = axes(v);
  const along = dx * a.fx + dz * a.fz;
  const across = dx * a.lx + dz * a.lz;
  const clampedAlong = Math.max(-v.halfLength, Math.min(v.halfLength, along));
  const clampedAcross = Math.max(-v.halfWidth, Math.min(v.halfWidth, across));
  let localAlong = along - clampedAlong;
  let localAcross = across - clampedAcross;
  let distance = Math.hypot(localAlong, localAcross);
  let depth: number;
  if (distance > 1e-6) {
    if (distance >= c.radius) return null;
    depth = c.radius - distance;
    localAlong /= distance;
    localAcross /= distance;
  } else {
    // The centre is inside the box: out through the nearest face.
    const toFront = v.halfLength - Math.abs(along);
    const toSide = v.halfWidth - Math.abs(across);
    if (toFront < toSide) {
      localAlong = Math.sign(along) || 1;
      localAcross = 0;
      depth = toFront + c.radius;
    } else {
      localAlong = 0;
      localAcross = Math.sign(across) || 1;
      depth = toSide + c.radius;
    }
    distance = 0;
  }
  let nx = a.fx * localAlong + a.lx * localAcross;
  let nz = a.fz * localAlong + a.lz * localAcross;
  if (rail) {
    // Straight off the rail, toward it from the car.
    const toward = Math.sign(-rail.z * dx + rail.x * dz) || 1;
    nx = -rail.z * toward;
    nz = rail.x * toward;
  }
  const cx = v.x + a.fx * clampedAlong + a.lx * clampedAcross;
  const cz = v.z + a.fz * clampedAlong + a.lz * clampedAcross;
  if (c.mass === Infinity) {
    v.x -= nx * depth;
    v.z -= nz * depth;
  }
  const j = resolve(v, null, c.mass, cx, cz, nx, nz);
  if (j <= 0) return null;
  return { impact: { vehicle: v, other, x: cx, z: cz, nx, nz, deltaV: j / v.spec.mass }, jx: j * nx, jz: j * nz };
}
