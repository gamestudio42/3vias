/**
 * The campaign's second act (GDD, "Campanha em dois atos"; owner, 21/12): the sergeant is given a
 * post that is an empty lot by the highway, and raises it from nothing with the masons. These are
 * the works the superintendency expects, in order, and the money it releases for each. What the
 * weeks bring besides is in game/cases.ts. No drawing and no world: main.ts reports the facts.
 */

/** What stands at the post. */
export interface PostFacts {
  sede: boolean;
  /** The headquarters are ordered or going up: how far, as the works say it. */
  sedeUnder: string | null;
  room: (kind: string) => boolean;
  items: (kind: string) => number;
}

export interface Step {
  id: string;
  text: string;
  hint: string;
  /** Thousands of cruzeiros released once it stands. */
  grant: number;
  /** What the superintendency says then. */
  say: string;
  done: (post: PostFacts) => boolean;
}

/** What the lot comes with: enough for the headquarters and a little over. */
export const FIRST_BUDGET = 600;

export const STEPS: Step[] = [
  {
    id: 'sede',
    text: 'Erguer a sede',
    hint: 'PC da guarita (E) → 6 Obras → S',
    grant: 200,
    say: 'A sede está de pé. Agora aquilo tem cara de posto. Liberei Cr$ 200 mil para o alojamento.',
    done: (post) => post.sede,
  },
  {
    id: 'alojamento',
    text: 'Alojamento com duas beliches',
    hint: 'PC → 6 Obras, depois 9 Equipamentos',
    grant: 200,
    say: 'Tropa que dorme no posto rende mais. Vão mais Cr$ 200 mil, para o refeitório.',
    done: (post) => post.room('alojamento') && post.items('beliche') >= 2,
  },
  {
    id: 'refeitorio',
    text: 'Refeitório com fogão e mesa',
    hint: 'PC → 6 Obras, depois 9 Equipamentos',
    grant: 250,
    say: 'Já tem até comida quente. Seguem Cr$ 250 mil: preciso de garagem e de um pátio para apreensão.',
    done: (post) => post.room('refeitorio') && post.items('fogao') > 0 && post.items('mesa') > 0,
  },
  {
    id: 'patio',
    text: 'Garagem e pátio de apreensão',
    hint: 'PC → 6 Obras',
    grant: 300,
    say: 'Agora dá para apreender sem deixar carro no acostamento. Cr$ 300 mil para a sala de armas.',
    done: (post) => post.room('garagem') && post.room('patio'),
  },
  {
    id: 'armas',
    text: 'Sala de armas com balcão e escopetas',
    hint: 'PC → 6 Obras, depois 9 Equipamentos',
    grant: 300,
    say: 'Armamento em ordem. Os últimos Cr$ 300 mil são da oficina e da bomba.',
    done: (post) => post.room('armas') && post.items('balcao') > 0 && post.items('rackEscopeta') > 0,
  },
  {
    id: 'oficina',
    text: 'Oficina com elevador e bomba',
    hint: 'PC → 6 Obras, depois 9 Equipamentos',
    grant: 200,
    say: 'Posto completo, sargento. De terreno baldio a isso aí, e foi o senhor quem levantou.',
    done: (post) => post.room('oficina') && post.items('elevador') > 0 && post.room('bomba'),
  },
];

export interface Act2Save {
  start: number;
  step: number;
  sede: boolean;
}

export class Act2 {
  /** The day the command began. */
  start: number;
  step = 0;
  /** The headquarters stand. */
  sede = false;

  constructor(start: number) {
    this.start = start;
  }

  get now(): Step | null {
    return STEPS[this.step] ?? null;
  }

  /** The step that has just been finished, or null. */
  update(post: PostFacts): Step | null {
    const step = this.now;
    if (!step?.done(post)) return null;
    this.step += 1;
    return step;
  }

  snapshot(): Act2Save {
    return { start: this.start, step: this.step, sede: this.sede };
  }

  restore(save: Act2Save): void {
    Object.assign(this, { start: save.start, step: save.step, sede: save.sede });
  }
}
