/**
 * The post's other officers on the shift, each in a patrol of their own. Everyone here
 * is made up. Each keeps a record of their own (GDD, "Evolução dos policiais"): what
 * they did on duty moves them towards the good cop or the bad one, a story that later
 * opens missions of its own (game/conduct.ts).
 */
import { firstKit, firstSkills, noSkills, type Kit, type Skills } from './kit';

export interface Officer {
  /** The patrol's number on the radio: "Viatura 02". */
  unit: string;
  rank: string;
  name: string;
  /** -1 bad cop .. +1 good cop. Moves with what they do (game/conduct.ts). */
  conduct: number;
  /** Cr$ mil of their own on the side, and all they took since they last came clean. */
  dirty: number;
  taken: number;
  /** 0 .. 1: how much the internal affairs suspect; crooked acts on this shift. */
  suspicion: number;
  crooked: number;
  /** Warned by the internal affairs: the next time it is prison. */
  noticed: boolean;
  /** Marks on the file: warnings and confessions. */
  marks: number;
  /** Calls closed on this shift. */
  closed: number;
  /** 0 rested .. 1 worn out: hours on duty; sleep at the post's dormitory clears it. */
  fatigue: number;
  /** 0 unhurt .. 1 down: shot at (game/gunfight.ts). */
  hurt: number;
  /** 0 .. 1: closed calls and the mess hall lift it, mistakes and casualties sink it. */
  morale: number;
  /** 0 .. 10 each, better with use (kit.ts); and how much each grew on this shift. */
  skills: Skills;
  gained: Skills;
  /** What they wear and carry. */
  kit: Kit;
}

/** The whole shift: the first is the one the player starts as, in Viatura 01. */
export function crew(given = true): Officer[] {
  const list = [
    { unit: '01', rank: 'Sd.', name: 'Arruda', conduct: 0, closed: 0, fatigue: 0, morale: 0.6 },
    { unit: '02', rank: 'Sd.', name: 'Moraes', conduct: 0.2, closed: 0, fatigue: 0.1, morale: 0.6 },
    { unit: '03', rank: 'Cb.', name: 'Teodoro', conduct: -0.1, closed: 0, fatigue: 0.2, morale: 0.5 },
  ];
  return list.map((one) => ({ ...one, ...CLEAN, hurt: 0, skills: firstSkills(`${one.rank} ${one.name}`), gained: noSkills(), kit: firstKit(one.unit, given) }));
}

export const CLEAN = { dirty: 0, taken: 0, suspicion: 0, crooked: 0, noticed: false, marks: 0 } as const;

const ROOKIES = ['Bastos', 'Nogueira', 'Leme', 'Furtado', 'Queiroz', 'Sampaio', 'Vilela', 'Peçanha', 'Rezende', 'Damião'];
/** Someone new for a patrol left without its officer; `known`: the names that have been here. */
export function recruit(unit: string, known: readonly string[], given: boolean): Officer {
  const free = ROOKIES.filter((name) => !known.includes(name));
  const name = free[0] ?? `${ROOKIES[known.length % ROOKIES.length]} ${known.length}`;
  return { unit, rank: 'Sd.', name, conduct: 0, ...CLEAN, closed: 0, fatigue: 0, hurt: 0, morale: 0.6, skills: firstSkills(`Sd. ${name}`), gained: noSkills(), kit: firstKit(unit, given) };
}

export function callSign(officer: Officer): string {
  return `Viatura ${officer.unit}`;
}
