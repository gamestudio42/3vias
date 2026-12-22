/**
 * The good officer and the bad one (owner, 22/12): the path is each officer's own. What they do at
 * the driver's window moves their conduct; what they take goes to a cash of their own, apart from
 * the post's budget, and the internal affairs ("corregedoria") grow suspicious. First a warning,
 * then prison, and that officer is off the team for good. The way back: own up and return it all.
 */
import type { Officer } from './officers';

/** How much each act weighs. An honest mistake weighs on the post's name only, never here. */
export const WEIGHT = {
  ticket: 0.01,
  arrest: 0.03,
  /** Ticketed the one who offered the "cafezinho". */
  refused: 0.04,
  /** Let go with something wrong. */
  blind: -0.03,
  bribe: -0.1,
  /** A getaway driven to the end; a special chase that took somebody in. */
  getaway: -0.08,
  chase: 0.05,
} as const;

/** Where the special jobs open, and where the pay phone starts to be worth a look. */
export const TRUSTED = { chase: 0.55, phone: -0.35, getaway: -0.75 } as const;

/** What each crooked thing adds to the suspicion (0..1), and how much of it a clean shift clears. */
const TALK = { bribe: 0.12, envelope: 0.2, pass: 0.06 } as const;
const FORGET = 0.08;
/** Warned from here on; taken away from there on, if they went on after the warning. */
const WARN_AT = 0.45;
const JAIL_AT = 0.6;

export function sway(officer: Officer, by: number): void {
  officer.conduct = Math.max(-1, Math.min(1, officer.conduct + by));
}

/** What a driver slips over, in Cr$ mil: more with more to hide, and from a truck. */
export function cafezinho(issues: number, truck: boolean, random = Math.random()): number {
  return Math.round((10 + issues * 6 + (truck ? 10 : 0)) * (0.8 + random * 0.4));
}

/** Money taken: to the officer's own cash. */
export function pocket(officer: Officer, amount: number, how: 'bribe' | 'envelope'): void {
  officer.dirty += amount;
  officer.taken += amount;
  officer.crooked += 1;
  officer.suspicion = Math.min(1, officer.suspicion + TALK[how]);
}

/** Money of theirs put into the post's budget, which somebody has to explain. Returns how much. */
export function passOn(officer: Officer, amount: number): number {
  const given = Math.min(amount, officer.dirty);
  if (given <= 0) return 0;
  officer.dirty -= given;
  officer.crooked += 1;
  officer.suspicion = Math.min(1, officer.suspicion + TALK.pass);
  return given;
}

/** What is missing from their own cash to return everything they ever took. */
export function owed(officer: Officer): number {
  return Math.max(0, officer.taken - officer.dirty);
}

/** Owned up, with all of it returned: marked on the file, and a clean start from a little below even. */
export function confess(officer: Officer): void {
  officer.dirty = officer.taken = officer.crooked = 0;
  officer.suspicion = 0;
  officer.noticed = false;
  officer.marks += 1;
  officer.conduct = Math.max(officer.conduct, Math.min(0, officer.conduct + 0.6));
}

/** The end of a shift, by the internal affairs. `jail`: false where nobody is taken away (the first act). */
export function review(officer: Officer, jail: boolean): 'warned' | 'jailed' | null {
  const at = officer.crooked;
  officer.crooked = 0;
  if (at === 0) {
    officer.suspicion = Math.max(0, officer.suspicion - FORGET);
    // Long clean, and with nothing left to find, the warning is forgotten too.
    if (officer.suspicion === 0) officer.noticed = false;
    return null;
  }
  if (!officer.noticed) {
    if (officer.suspicion < WARN_AT) return null;
    officer.noticed = true;
    officer.marks += 1;
    return 'warned';
  }
  return jail && officer.suspicion >= JAIL_AT ? 'jailed' : null;
}

/** As the PC's file has it. */
export function standing(officer: Officer): string {
  if (officer.noticed) return 'INVESTIGADO';
  return officer.conduct > 0.15 ? 'EXEMPLAR' : officer.conduct < -0.15 ? 'SOB OBSERVACAO' : 'REGULAR';
}
