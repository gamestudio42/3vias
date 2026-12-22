/** The racha's two cars, as picked (owner, 22/12: the colours, and different models). */

/** What each side races in. */
export interface Pick {
  /** RACERS' id; the rival's is null while he takes the same car as the player. */
  car: string | null;
  color: string;
  /** A 4x4 with all four wheels engaged. */
  awd: boolean;
}

export interface RachaChoice {
  mine: Pick & { car: string };
  rival: Pick;
  level: Level;
}

/**
 * How hard the rival is (owner, 22/12: at the start too). `power`: the most throttle he gives;
 * `bend`: his speed in the bends against the careful one; `late`: seconds he takes to see the
 * green; `revs`: shares of the redline he may hold on the line (vehicle.ts LAUNCH: 0.42 to 0.68
 * goes well, less bogs down, more spins the tyres).
 */
interface Rival {
  label: string;
  hint: string;
  power: number;
  bend: number;
  late: readonly [number, number];
  revs: readonly (readonly [number, number])[];
}
export type Level = 'facil' | 'normal' | 'dificil';
export const RIVALS: Record<Level, Rival> = {
  facil: { label: 'fácil', hint: 'larga mal e alivia nas curvas', power: 0.72, bend: 0.86, late: [0.5, 1.1], revs: [[0.12, 0.3], [0.8, 0.95]] },
  normal: { label: 'normal', hint: 'larga direito e erra pouco', power: 0.9, bend: 1, late: [0.15, 0.45], revs: [[0.36, 0.72]] },
  dificil: { label: 'difícil', hint: 'larga no verde e não alivia', power: 1, bend: 1.05, late: [0, 0.12], revs: [[0.52, 0.64]] },
};
export const LEVELS = Object.keys(RIVALS) as Level[];

export const PAINTS: readonly [string, string][] = [
  ['vermelho', '#c23b2e'],
  ['azul', '#2a5aa8'],
  ['amarelo', '#d8b23a'],
  ['verde', '#3d6b4a'],
  ['branco', '#e9e4d4'],
  ['preto', '#2a2b2f'],
  ['prata', '#9a9da2'],
  ['laranja', '#d8702a'],
  ['vinho', '#6a2430'],
  ['azul-claro', '#7aa6c8'],
  ['marrom', '#7a5638'],
  ['rosa', '#c86a8a'],
];

const KEY = 'tresvias.racha';

/** Kept for the next race, in this tab and after it; the saved game is not touched. */
export function storeChoice(choice: RachaChoice): void {
  const text = JSON.stringify(choice);
  try {
    sessionStorage.setItem(KEY, text);
    localStorage.setItem(KEY, text);
  } catch {
    // Private windows may refuse storage: the next race opens on the usual cars.
  }
}

/** The last choice, with anything the game no longer knows put back to the usual. */
export function loadChoice(ids: readonly string[]): RachaChoice {
  let saved: { mine?: Partial<Pick>; rival?: Partial<Pick>; level?: Level } = {};
  try {
    saved = (JSON.parse(sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY) ?? '{}') as typeof saved | null) ?? {};
  } catch {
    // Unreadable: the usual cars.
  }
  const known = (car: string | null | undefined): string | null => (car && ids.includes(car) ? car : null);
  const paint = (color: string | undefined, usual: string): string => PAINTS.find(([, hex]) => hex === color)?.[1] ?? usual;
  return {
    mine: { car: known(saved.mine?.car) ?? 'beetle', color: paint(saved.mine?.color, '#c23b2e'), awd: saved.mine?.awd !== false },
    rival: { car: known(saved.rival?.car), color: paint(saved.rival?.color, '#2a5aa8'), awd: saved.rival?.awd !== false },
    level: LEVELS.find((level) => level === saved.level) ?? 'normal',
  };
}
