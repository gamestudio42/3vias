import type { RoadKind } from './layout';

/**
 * The region the game takes place in: every road, junction and town, all fictional. The
 * layout is loosely the owner's sketch of stretch 1, shrunk to the size of a shift: roads
 * pass by the towns and never enter them.
 *
 * Points are in map units, x to the east and y to the south, METRES_PER_UNIT apart.
 */

export const METRES_PER_UNIT = 23;
/** The map point at the world's origin. */
const ORIGIN = [440, 420] as const;

export type Point = readonly [x: number, y: number];

/** What a junction is meant to be. For now all are built level, with a stop on the side road. */
export type JunctionKind = 'interchange' | 'roundabout' | 'tee';

export interface Junction {
  at: Point;
  kind: JunctionKind;
}

export const JUNCTIONS = {
  francoWest: { at: [606, 118], kind: 'interchange' },
  francoSouth: { at: [652, 182], kind: 'interchange' },
  francoEast: { at: [722, 176], kind: 'roundabout' },
  restingal: { at: [616, 232], kind: 'tee' },
  mill: { at: [646, 300], kind: 'tee' },
  batateiraNorth: { at: [530, 376], kind: 'interchange' },
  batateiraWest: { at: [502, 424], kind: 'interchange' },
  batateiraSouth: { at: [514, 462], kind: 'interchange' },
  batateiraEast: { at: [572, 470], kind: 'roundabout' },
  farm: { at: [630, 500], kind: 'tee' },
  bordoski: { at: [492, 530], kind: 'interchange' },
  jardinalNorth: { at: [398, 530], kind: 'roundabout' },
  jardinalSouth: { at: [420, 602], kind: 'interchange' },
  jardinalWest: { at: [326, 562], kind: 'interchange' },
  ringNorthEast: { at: [388, 640], kind: 'interchange' },
  ringNorth: { at: [326, 620], kind: 'interchange' },
  ringEast: { at: [408, 692], kind: 'interchange' },
  ringWest: { at: [276, 690], kind: 'interchange' },
  sertaozao: { at: [140, 690], kind: 'interchange' },
  pontal: { at: [122, 590], kind: 'tee' },
} satisfies Record<string, Junction>;

export type JunctionName = keyof typeof JUNCTIONS;

/** A junction by name, a point the road bends through, or the kind of road from there on. */
export type Stop = JunctionName | Point | { kind: RoadKind };

export interface Road {
  code: string;
  kind: RoadKind;
  /**
   * From one end to the other. A junction in the middle is on this road; one at an end is on
   * another road, which this one runs into. Any other end leaves the map.
   */
  through: readonly Stop[];
  /** Comes back to its first point. */
  ring?: boolean;
}

export const ROADS: readonly Road[] = [
  // The main highway, Franco to Ribeirão Negro.
  {
    code: 'RE-34',
    kind: 'dual',
    through: [
      [692, 40], [636, 62], 'francoWest', [618, 158], 'francoSouth', 'restingal', [608, 290], [566, 338], 'batateiraNorth',
      'batateiraWest', 'batateiraSouth', [500, 492], 'bordoski', [462, 580], 'jardinalSouth', 'ringNorthEast',
    ],
  },
  // The old road, over the hills.
  { code: 'RE-36', kind: 'single', through: ['francoEast', [694, 214], [656, 246], 'mill', { kind: 'climb' }, [636, 338], [604, 366], { kind: 'single' }, [574, 372], 'batateiraNorth'] },
  { code: 'RE-45', kind: 'single', through: [[500, 122], [548, 114], 'francoWest'] },
  { code: 'RE-45', kind: 'single', through: ['francoSouth', [686, 186], 'francoEast', [764, 170], [806, 186]] },
  { code: 'RE-51', kind: 'single', through: [[440, 384], [470, 400], 'batateiraWest'] },
  { code: 'RE-65', kind: 'climb', through: ['batateiraSouth', [542, 474], 'batateiraEast', [600, 484], { kind: 'single' }, 'farm', [672, 516], [706, 536]] },
  { code: 'RE-50', kind: 'dual', through: [[284, 488], [306, 526], 'jardinalWest', 'ringNorth'] },
  // Round Ribeirão Negro.
  { code: 'RE-99', kind: 'dual', ring: true, through: [[346, 760], [298, 742], 'ringWest', [294, 638], 'ringNorth', [358, 620], 'ringNorthEast', 'ringEast', [396, 738]] },
  { code: 'RE-22', kind: 'single', through: ['ringEast', [444, 704], [484, 728]] },
  { code: 'RE-33', kind: 'dual', through: ['ringWest', [232, 684], [184, 694], { kind: 'single' }, 'sertaozao', [104, 684], [72, 696]] },
  { code: 'RE-38', kind: 'single', through: ['sertaozao', [128, 640], 'pontal', [122, 552], [138, 512]] },
  // Local paved roads.
  { code: 'VIC-12', kind: 'vicinal', through: ['bordoski', [450, 508], 'jardinalNorth', [362, 520], 'jardinalWest'] },
  { code: 'VIC-14', kind: 'vicinal', through: ['jardinalNorth', [416, 566], 'jardinalSouth'] },
  { code: 'VIC-20', kind: 'vicinal', through: ['restingal', [630, 262], 'mill'] },
  // Dirt, through the cane and the coffee.
  { code: 'terra', kind: 'dirt', through: ['mill', [690, 330], [676, 400], [650, 450], 'farm'] },
  { code: 'terra', kind: 'dirt', through: ['batateiraEast', [566, 520], [530, 546], 'bordoski'] },
  { code: 'terra', kind: 'dirt', through: ['pontal', [170, 574], [214, 592], [262, 560], 'jardinalWest'] },
];

export interface Town {
  name: string;
  at: Point;
  /** How far its streets reach: no road goes in there. */
  radius: number;
  /** The junctions one turns off at for it. */
  access: readonly JunctionName[];
}

export const TOWNS: readonly Town[] = [
  { name: 'Franco', at: [690, 112], radius: 44, access: ['francoWest', 'francoSouth', 'francoEast'] },
  { name: 'Restingal', at: [586, 208], radius: 10, access: ['restingal'] },
  { name: 'Batateira', at: [548, 424], radius: 20, access: ['batateiraNorth', 'batateiraWest', 'batateiraSouth', 'batateiraEast'] },
  { name: 'Bordoski', at: [470, 482], radius: 12, access: ['bordoski'] },
  { name: 'Jardinal', at: [372, 562], radius: 13, access: ['jardinalNorth', 'jardinalSouth', 'jardinalWest'] },
  { name: 'Ribeirão Negro', at: [342, 694], radius: 40, access: ['ringNorth', 'ringNorthEast', 'ringEast', 'ringWest'] },
  { name: 'Sertãozão', at: [178, 652], radius: 22, access: ['sertaozao'] },
  { name: 'Pontalão', at: [156, 540], radius: 10, access: ['pontal'] },
];

/** The patrol's post, where the owner marked it: on the main highway, south of Franco. */
export const POLICE_POST: Point = [611, 153];
/**
 * The post the sergeant is given in the second act (owner, 21/12: a place of its own): km 15 of the
 * same highway, between Bordoski and Jardinal, near the dirt road.
 */
export const SECOND_POST: Point = [472.21, 567.96];
/**
 * Which post the game is played from, and the finished one that stands elsewhere on the map, if any.
 * main.ts sets it before the roads are built, and it holds until the page reloads.
 */
export const posts: { own: Point; former: Point | null } = { own: POLICE_POST, former: null };

/** A map point in the world, metres. */
export function toWorld([x, y]: Point): { x: number; z: number } {
  return { x: (x - ORIGIN[0]) * METRES_PER_UNIT, z: (y - ORIGIN[1]) * METRES_PER_UNIT };
}

export function toMap(x: number, z: number): Point {
  return [x / METRES_PER_UNIT + ORIGIN[0], z / METRES_PER_UNIT + ORIGIN[1]];
}
