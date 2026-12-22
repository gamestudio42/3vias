/**
 * The cases of the campaign's second act (docs/design/livre-e-campanha.md; owner, 21/12): stories
 * that run for weeks beside the post's own work, each with its clues, its choices at the PC and
 * what they lead to. Everything here is fictional. No drawing and no world: main.ts says when a
 * shift begins and what was seen on the road, and carries out the news this hands back.
 *
 * - A rota da madrugada: a box truck with its lights off, every other night at about three.
 * - O soldado que some: the soldier of patrol 02 misses his shifts. Why changes from game to game.
 * - A inspeção: the superintendent comes on a fixed day and looks at everything.
 */

export type CaseId = 'rota' | 'soldado' | 'inspecao';
/** Why the soldier goes missing. In the last one he also warns the truck. */
export type Truth = 'divida' | 'bebida' | 'esquema';
export type Voice = 'central' | 'capitao' | 'superintendente' | 'soldado' | 'cabo' | 'motorista' | 'anonimo';

/** What main.ts sees as a shift begins or a choice is made. */
export interface CaseFacts {
  day: number;
  night: boolean;
  hour: number;
  budget: number;
  sede: boolean;
  beds: boolean;
  mess: boolean;
  pound: boolean;
  /** Reports still to be typed. */
  pending: number;
  carIntact: boolean;
  /** The other patrols (unit) down for the night on the schedule and able to go out. */
  onNights: string[];
  /** 0..1, how the soldier's spirits are. */
  morale: number;
}

export interface Effects {
  budget?: number;
  superintendencia?: number;
  populacao?: number;
  equipe?: number;
  /** The soldier of the second case. */
  morale?: number;
  conduct?: number;
  warning?: boolean;
  /** To the own cash of whoever made the deal; negative, returned. */
  envelope?: number;
  /** Whoever made the deal owned up, or is suspected more. */
  confessed?: boolean;
  suspicion?: number;
}

export interface News {
  voice: Voice;
  lines: string[];
  effects?: Effects;
}

export interface Choice {
  label: string;
  /** Why it cannot be taken now. */
  no?: string;
  take: () => News[];
}

interface CaseState {
  stage: string;
  /** The day it opened, and the day this stage began. */
  opened: number;
  since: number;
  log: { day: number; text: string }[];
  /** How it ended, once it has. */
  closed: string | null;
}

export interface CasesSave {
  start: number;
  cases: Partial<Record<CaseId, CaseState>>;
  sightings: number;
  lastPass: number;
  envelope: number;
  envelopes: number;
  /** Who made the deal, by name. */
  taker?: string;
  truth: Truth;
  tailed: boolean;
  away: [number, number] | null;
  visit: number;
  visits: number;
}

export const TITLES: Record<CaseId, string> = {
  rota: 'A rota da madrugada',
  soldado: 'O soldado que some',
  inspecao: 'A inspeção',
};
const ORDER: CaseId[] = ['rota', 'soldado', 'inspecao'];

/** Days after taking command that each case opens. */
const OPENS: Record<CaseId, number> = { rota: 2, soldado: 5, inspecao: 7 };
/** Days between the superintendent's letter and the visit. */
const NOTICE = 14;
/** The truck is due between these hours. */
export const TRUCK_HOURS = [2.75, 3.4] as const;
/** The soldier of the second case, by his patrol. */
export const SOLDIER = '02';
const ENVELOPE = 120;
/** Sightings before there is anything to decide on. */
const ENOUGH = 3;

/** What the superintendent looks at, and whether it passes. */
export function inspection(f: CaseFacts, dirty: boolean): [string, boolean][] {
  return [
    ['Sede de pé', f.sede],
    ['Alojamento com cama', f.beds],
    ['Refeitório funcionando', f.mess],
    ['Boletins em dia (até 1 a digitar)', f.pending <= 1],
    ['Viatura inteira', f.carIntact],
    ['Nada de errado nas contas', !dirty],
  ];
}

export class Cases {
  private state: CasesSave;

  constructor(start: number, random: () => number = Math.random) {
    const roll = random();
    this.state = {
      start,
      cases: {},
      sightings: 0,
      lastPass: 0,
      envelope: 0,
      envelopes: 0,
      truth: roll < 0.4 ? 'divida' : roll < 0.7 ? 'bebida' : 'esquema',
      tailed: false,
      away: null,
      visit: 0,
      visits: 0,
    };
  }

  snapshot(): CasesSave {
    return JSON.parse(JSON.stringify(this.state)) as CasesSave;
  }
  restore(save: CasesSave): void {
    this.state = JSON.parse(JSON.stringify(save)) as CasesSave;
  }

  get truth(): Truth {
    return this.state.truth;
  }
  set truth(value: Truth) {
    this.state.truth = value;
  }

  // --- for the PC

  get list(): { id: CaseId; title: string; stage: string; closed: string | null }[] {
    return ORDER.flatMap((id) => {
      const one = this.state.cases[id];
      return one ? [{ id, title: TITLES[id], stage: one.stage, closed: one.closed }] : [];
    });
  }
  log(id: CaseId): readonly { day: number; text: string }[] {
    return this.state.cases[id]?.log ?? [];
  }
  /** Something waits on the sergeant's word. */
  waiting(f: CaseFacts): number {
    return this.list.filter(({ id }) => this.choices(id, f).some((choice) => !choice.no)).length;
  }

  // --- the machinery

  private at(id: CaseId, ...stages: string[]): boolean {
    const one = this.state.cases[id];
    return !!one && !one.closed && (!stages.length || stages.includes(one.stage));
  }
  private go(id: CaseId, stage: string, day: number, text: string): void {
    const one = (this.state.cases[id] ??= { stage, opened: day, since: day, log: [], closed: null });
    one.stage = stage;
    one.since = day;
    one.log.push({ day, text });
  }
  private write(id: CaseId, day: number, text: string): void {
    this.state.cases[id]?.log.push({ day, text });
  }
  private end(id: CaseId, day: number, how: string, text: string): void {
    this.go(id, 'fim', day, text);
    this.state.cases[id]!.closed = how;
  }
  /** Whole days in this stage. */
  private been(id: CaseId, day: number): number {
    return day - (this.state.cases[id]?.since ?? day);
  }

  // --- the truck

  /** The soldier tells it when he is on nights: it does not come. */
  private warned(f: Pick<CaseFacts, 'onNights'>): boolean {
    return this.state.truth === 'esquema' && f.onNights.includes(SOLDIER) && !this.state.cases.soldado?.closed;
  }

  /** The truck goes by the post on the night of this day. */
  passes(day: number, f: Pick<CaseFacts, 'onNights'>): boolean {
    if (!this.at('rota', 'boato', 'vigia', 'galpao', 'acerto')) return false;
    if (this.warned(f)) return false;
    return (day - this.state.cases.rota!.opened) % 2 === 1;
  }
  /** It has gone by, or been dealt with, on this night. */
  passed(day: number): boolean {
    return this.state.lastPass === day;
  }

  /** It went by in front of the sergeant, or of the patrol on nights (`who`). */
  saw(day: number, who: string | null = null): News[] {
    if (!this.at('rota') || this.passed(day)) return [];
    this.state.lastPass = day;
    if (!this.at('rota', 'boato', 'vigia')) return [];
    this.state.sightings += 1;
    const n = this.state.sightings;
    const clue =
      n === 1
        ? 'Baú azul, farol apagado, perto das 3h.'
        : n === 2
          ? 'O mesmo baú azul, outra placa. Passa noite sim, noite não.'
          : 'Baú azul de novo, arriado de peso. Placa trocada outra vez.';
    this.go('rota', 'vigia', day, who ? `${who} anotou: ${clue}` : `Visto: ${clue}`);
    if (n !== ENOUGH) return who ? [{ voice: 'cabo', lines: [`Sargento, passou de madrugada. ${clue}`] }] : [{ voice: 'central', lines: [n === 1 ? 'Farol apagado a essa hora? Anotado, sargento.' : `Anotado. ${clue}`] }];
    return [{ voice: 'capitao', lines: ['Três vezes, no mesmo horário e com três placas. Isso é carga do Paraguai, sargento.', 'Pode parar e prender, ou ir atrás sem giroflex e ver onde ele descarrega. Os papéis do caso estão no seu PC.'] }];
  }

  /** What was decided at the driver's window. */
  stopped(day: number, how: 'held' | 'released' | 'bribe', by = ''): News[] {
    if (!this.at('rota', 'boato', 'vigia', 'galpao', 'acerto')) return [];
    this.state.lastPass = day;
    if (how === 'held') {
      const more = this.at('rota', 'acerto') ? ' O motorista conta do envelope que o posto recebia.' : '';
      this.go('rota', 'carga', day, `Caminhão retido: uísque e eletrônicos sem nota.${more}`);
      return [
        {
          voice: 'central',
          lines: ['Central: carga de contrabando confirmada. Bom serviço, sargento. O caminhão fica à disposição do juiz.'],
          effects: { superintendencia: more ? -4 : 8, populacao: 4 },
        },
      ];
    }
    if (how === 'bribe') {
      this.state.envelope = day;
      this.state.envelopes = 1;
      this.state.taker = by;
      this.go('rota', 'acerto', day, `Acerto aceito: Cr$ ${ENVELOPE} mil por semana para ninguém ver o baú.`);
      return [{ voice: 'motorista', lines: ['Assim que se conversa. Toda semana chega um envelope igual a esse.'], effects: { envelope: ENVELOPE } }];
    }
    this.go('rota', this.at('rota', 'acerto', 'galpao') ? this.state.cases.rota!.stage : 'vigia', day, 'Caminhão parado e liberado. A nota fala em peças, a carga não.');
    return [{ voice: 'motorista', lines: ['Obrigado, chefe. O pessoal do galpão vai saber que o senhor é gente boa.'] }];
  }

  /** Followed with the lights off to where it unloads. */
  followed(day: number, where: string): News[] {
    if (!this.at('rota', 'boato', 'vigia', 'acerto')) return [];
    this.state.lastPass = day;
    this.go('rota', 'galpao', day, `Seguido até perto de um galpão ${where}. No rádio PX ele avisou que ia descarregar.`);
    return [{ voice: 'capitao', lines: [`Um galpão ${where}. Aí está o ninho, sargento.`, 'Agora é papel: peça o mandado no PC. O juiz leva uma semana.'] }];
  }

  get taker(): string {
    return this.state.taker ?? '';
  }

  /** Whoever took the envelopes owned up on the PC, or was taken away: no more of them. */
  dealOver(name: string, day: number, jailed: boolean): void {
    if (name !== this.taker || !this.at('rota', 'acerto', 'corregedoria')) return;
    if (jailed) this.end('rota', day, 'ACERTO DESFEITO', 'A corregedoria prendeu quem recebia os envelopes. O baú mudou de estrada.');
    else this.end('rota', day, 'CONFESSADO', 'Contado à corregedoria, com o dinheiro devolvido. O baú foi pego na divisa.');
  }

  /** The soldier of the second case is no longer on the team. */
  soldierGone(day: number, why: string): void {
    this.state.away = null;
    this.state.tailed = false;
    if (this.state.cases.soldado?.closed) return;
    this.end('soldado', day, 'ENCERRADO', why);
  }

  // --- the soldier

  /** Not at his post on this day. */
  absent(unit: string, day: number): boolean {
    const away = this.state.away;
    return unit === SOLDIER && !!away && day >= away[0] && day <= away[1];
  }

  // --- as a shift begins

  shift(f: CaseFacts): News[] {
    const news: News[] = [];
    const { day } = f;
    const s = this.state;
    if (f.night) return news;
    // Last night on the road, by the eyes of whoever was on.
    const watch = f.onNights.filter((unit) => !this.absent(unit, day - 1));
    if (watch.length && !this.passed(day - 1) && this.passes(day - 1, f)) news.push(...this.saw(day - 1, watch.includes('03') ? 'Vtr 03' : `Vtr ${watch[0]}`));
    for (const id of ORDER) if (!s.cases[id] && day - s.start >= OPENS[id]) news.push(...this.open(id, day));
    if (s.cases.rota) news.push(...this.route(f));
    if (s.cases.soldado) news.push(...this.soldier(f));
    if (s.cases.inspecao) news.push(...this.visiting(f));
    return news;
  }

  private open(id: CaseId, day: number): News[] {
    if (id === 'rota') {
      this.go('rota', 'boato', day, 'Um caminhoneiro contou no posto: um baú passa de madrugada com o farol apagado.');
      return [{ voice: 'anonimo', lines: ['O senhor é novo aí, né? Então olhe a pista de madrugada, por volta das três. Passa um baú azul de farol apagado.', 'Não fui eu que falei.'] }];
    }
    if (id === 'soldado') {
      this.state.away = [day, day];
      this.go('soldado', 'faltas', day, 'Sd. Moraes não veio para a rendição. Não avisou.');
      return [{ voice: 'central', lines: ['Central: a viatura 02 não saiu hoje, sargento. O Moraes não apareceu e não atende em casa.'], effects: { equipe: -2 } }];
    }
    this.state.visit = day + NOTICE;
    this.go('inspecao', 'marcada', day, `Ofício: o superintendente vem no dia ${this.state.visit}, às 10h.`);
    return [
      {
        voice: 'superintendente',
        lines: [`Sargento, eu vou ver esse posto com os meus olhos. Dia ${this.state.visit}, às dez.`, 'Quero sede, cama, comida, boletim em dia e viatura inteira. A lista está no seu PC.'],
      },
    ];
  }

  private route(f: CaseFacts): News[] {
    const { day } = f;
    const s = this.state;
    const been = this.been('rota', day);
    if (this.at('rota', 'carga') && been >= 4) {
      this.go('rota', 'pressao', day, 'Um advogado pede a devolução do caminhão. Diz que conhece gente na capital.');
      return [{ voice: 'anonimo', lines: ['Sargento, sou advogado da transportadora. Foi um engano de nota. O senhor libera o caminhão e ninguém se aborrece.', 'O senhor tem família na região, não tem?'] }];
    }
    if (this.at('rota', 'juiz') && been >= 7) {
      this.end('rota', day, 'CARGA APREENDIDA', 'O juiz manteve a apreensão. A transportadora fechou, o dono do galpão não foi achado.');
      return [{ voice: 'superintendente', lines: ['O juiz manteve a apreensão, sargento. Vai Cr$ 250 mil da carga para a verba do posto.', 'Pena que o dono do galpão ninguém sabe quem é.'], effects: { budget: 250, superintendencia: 6 } }];
    }
    if (this.at('rota', 'mandado') && been >= 7) {
      this.go('rota', 'batida', day, 'Mandado assinado. Falta marcar a noite da batida.');
      return [{ voice: 'central', lines: ['Central: o mandado do galpão saiu. Marque a noite no PC, sargento, e ponha gente na escala.'] }];
    }
    if (this.at('rota', 'noite') && been >= 1) {
      if (s.truth === 'esquema' && !s.cases.soldado?.closed) {
        this.go('rota', 'vigia', day, 'Batida: galpão vazio, varrido. Alguém avisou.');
        return [{ voice: 'capitao', lines: ['Galpão vazio e chão varrido. Isso não é azar: alguém de dentro avisou.', 'Descubra quem, sargento, antes de tentar de novo.'], effects: { superintendencia: -4 } }];
      }
      if (!f.onNights.length) {
        this.go('rota', 'batida', day, 'A batida não saiu: ninguém na escala da noite.');
        return [{ voice: 'central', lines: ['Central: a batida não saiu, sargento. Não tinha ninguém na escala da noite.'], effects: { superintendencia: -2 } }];
      }
      this.end('rota', day, 'QUADRILHA PRESA', 'Batida no galpão: seis presos, três caminhões e o caderno com os nomes.');
      return [{ voice: 'superintendente', lines: ['Seis presos, três caminhões e um caderno cheio de nomes. Saiu até no rádio, sargento.', 'O posto fica com Cr$ 500 mil do que foi apreendido.'], effects: { budget: 500, superintendencia: 15, populacao: 10, equipe: 5 } }];
    }
    if (this.at('rota', 'acerto') && day - s.envelope >= 7) {
      s.envelope = day;
      s.envelopes += 1;
      if (s.envelopes > 3) {
        this.go('rota', 'corregedoria', day, 'A corregedoria perguntou pelo baú azul. Alguém falou dos envelopes.');
        return [{ voice: 'superintendente', lines: ['Sargento, a corregedoria recebeu uma carta sobre um baú azul e uns envelopes.', 'Responda por escrito, no PC. E pense bem no que vai escrever.'] }];
      }
      this.write('rota', day, `Chegou outro envelope: Cr$ ${ENVELOPE} mil.`);
      return [{ voice: 'anonimo', lines: ['Deixei a encomenda na guarita, chefe. Igual à outra.'], effects: { envelope: ENVELOPE, equipe: -2 } }];
    }
    if (this.at('rota', 'corregedoria') && been >= 3) return this.answer(day, false);
    return [];
  }

  /** What the sergeant writes back about the envelopes (or nothing at all). */
  private answer(day: number, honest: boolean): News[] {
    const paid = this.state.envelopes * ENVELOPE;
    if (honest) {
      this.end('rota', day, 'CONFESSADO', 'O senhor contou tudo e devolveu o dinheiro. O baú foi pego na divisa.');
      return [{ voice: 'superintendente', lines: ['O senhor errou, mas contou. Com isso pegaram o baú na divisa.', `Os Cr$ ${paid} mil saem do seu bolso, e o que faltar, da verba do posto. A sua ficha fica marcada.`], effects: { confessed: true, superintendencia: -8, populacao: -3 } }];
    }
    this.end('rota', day, 'SUSPEITA', 'O senhor negou. A corregedoria não provou, mas não esqueceu. O baú mudou de estrada.');
    return [{ voice: 'superintendente', lines: ['Não provaram nada, sargento. Mas ninguém aqui acreditou.'], effects: { superintendencia: -18, equipe: -8, populacao: -6, suspicion: 0.3 } }];
  }

  private soldier(f: CaseFacts): News[] {
    const { day } = f;
    const s = this.state;
    const been = this.been('soldado', day);
    const why = s.truth;
    if (this.at('soldado', 'faltas') && been > 0 && been % 3 === 0) {
      s.away = [day, day];
      this.write('soldado', day, been >= 6 ? 'Faltou outra vez. A equipe já comenta.' : 'Faltou de novo à rendição.');
      return [{ voice: been >= 6 ? 'cabo' : 'central', lines: [been >= 6 ? 'Sargento, o Moraes faltou de novo. A gente cobre, mas cansa.' : 'Central: a 02 parada de novo, sargento. O Moraes faltou.'], effects: { equipe: -3 } }];
    }
    if (s.tailed && this.at('soldado', 'faltas', 'seguindo') && been >= 4) {
      s.tailed = false;
      const found = { divida: 'O cabo viu: ele faz bico de segurança num bingo, para pagar agiota.', bebida: 'O cabo viu: ele passa o dia num boteco de Jardinal, e sai carregado.', esquema: 'O cabo viu: ele se encontra com o motorista do baú azul.' }[why];
      this.go('soldado', 'sabido', day, found);
      return [{ voice: 'cabo', lines: ['Segui o Moraes, sargento, como o senhor mandou.', found.replace('O cabo viu: ele', 'Ele')] }];
    }
    if (this.at('soldado', 'ajuda') && been >= 10) {
      this.end('soldado', day, 'RECUPERADO', why === 'bebida' ? 'Voltou do tratamento sóbrio, e chegou antes da hora.' : 'Quitou o agiota. Não faltou mais.');
      return [{ voice: 'soldado', lines: ['Sargento, eu não vou esquecer o que o senhor fez. Pode contar comigo.'], effects: { morale: 0.4, conduct: 0.4, equipe: 8 } }];
    }
    if (this.at('soldado', 'isca') && been >= 3) {
      this.end('soldado', day, 'VIROU TESTEMUNHA', 'Moraes contou à corregedoria quem paga e onde. Vai responder, mas do lado certo.');
      const rota = s.cases.rota;
      if (rota && !rota.closed && ['boato', 'vigia'].includes(rota.stage)) this.go('rota', 'galpao', day, 'Moraes entregou o endereço do galpão.');
      return [{ voice: 'soldado', lines: ['Falei tudo, sargento. O galpão, os nomes, o dia. Agora é com o senhor.'], effects: { conduct: 0.5, superintendencia: 4 } }];
    }
    if (this.at('soldado', 'corregedoria') && been >= 7) {
      const guilty = why === 'esquema';
      this.end('soldado', day, guilty ? 'CONDENADO' : 'PUNIDO', guilty ? 'A corregedoria achou o dinheiro. Moraes foi rebaixado e trabalha vigiado.' : 'Trinta dias de detenção por faltas. Voltou calado.');
      s.away = null;
      return [{ voice: 'superintendente', lines: [guilty ? 'Seu soldado recebia para avisar contrabandista. O senhor fez bem em mandar para cá.' : 'O soldado foi punido pelas faltas. Problema particular não é desculpa, sargento.'], effects: guilty ? { superintendencia: 8, equipe: -3 } : { superintendencia: 2, equipe: -8, morale: -0.3, conduct: -0.3 } }];
    }
    if (this.at('soldado', 'faltas') && been >= 21) {
      this.end('soldado', day, 'IGNORADO', 'Ninguém fez nada. Ele aprendeu a faltar sem avisar, e a equipe aprendeu junto.');
      return [{ voice: 'cabo', lines: ['Todo mundo viu que não deu em nada, sargento. Depois não reclame.'], effects: { equipe: -10, conduct: -0.3 } }];
    }
    return [];
  }

  private visiting(f: CaseFacts): News[] {
    const { day } = f;
    if (!this.at('inspecao', 'marcada')) return [];
    const left = this.state.visit - day;
    // The day went by with nobody at ten (hours skipped): he looked all the same.
    if (left < 0) return this.inspect(f);
    if (left === 7 || left === 1) return [{ voice: 'capitao', lines: [left === 1 ? 'É amanhã, sargento, às dez. Boletim digitado, viatura inteira e bota engraxada.' : 'Falta uma semana para a visita do homem. Confira a lista no PC.'] }];
    return left === 0 ? [{ voice: 'central', lines: ['Central: o carro do superintendente já saiu de Franco. Chega às dez.'] }] : [];
  }

  /** Each tick: ten o'clock on the day of the visit. */
  tick(f: CaseFacts): News[] {
    if (!this.at('inspecao', 'marcada') || f.night || f.day !== this.state.visit || f.hour < 10) return [];
    return this.inspect(f);
  }

  /** The books are not clean while the envelopes come, or while that is being asked about. */
  private get dirty(): boolean {
    return this.at('rota', 'acerto', 'corregedoria');
  }

  private inspect(f: CaseFacts): News[] {
    const { day } = f;
    const s = this.state;
    const list = inspection(f, this.dirty);
    const good = list.filter(([, ok]) => ok).length;
    const missing = list.filter(([, ok]) => !ok).map(([what]) => what.toLowerCase());
    s.visits += 1;
    if (good >= 5) {
      this.end('inspecao', day, 'APROVADO', `Visita: ${good} de ${list.length}. ${missing.length ? `Faltou: ${missing.join(', ')}.` : 'Sem ressalvas.'}`);
      return [{ voice: 'superintendente', lines: ['Isso aqui era mato, sargento. Gostei do que vi.', 'Vou liberar mais Cr$ 400 mil. Gaste bem.'], effects: { budget: 400, superintendencia: 12, equipe: 4 } }];
    }
    if (s.visits < 2) {
      s.visit = day + NOTICE;
      this.go('inspecao', 'marcada', day, `Visita: ${good} de ${list.length}. Faltou: ${missing.join(', ')}. Ele volta no dia ${s.visit}.`);
      return [{ voice: 'superintendente', lines: [`Anotei aqui o que falta: ${missing.join(', ')}.`, `Volto no dia ${s.visit}. Da próxima vez não venho para conversar.`], effects: { superintendencia: good >= 3 ? -3 : -8 } }];
    }
    this.end('inspecao', day, 'REPROVADO', `Segunda visita: ${good} de ${list.length}. Faltou: ${missing.join(', ')}.`);
    return [{ voice: 'superintendente', lines: ['Duas visitas e o posto continua pela metade. Cortei Cr$ 150 mil da sua verba.', 'Tem gente na fila por essa cadeira, sargento.'], effects: { budget: -150, superintendencia: -15 } }];
  }

  // --- the sergeant's word

  choices(id: CaseId, f: CaseFacts): Choice[] {
    const { day } = f;
    const s = this.state;
    if (id === 'rota') {
      if (this.at('rota', 'galpao'))
        return [
          { label: 'PEDIR O MANDADO DO GALPAO', take: () => (this.go('rota', 'mandado', day, 'Mandado pedido. O juiz leva uma semana.'), [{ voice: 'central', lines: ['Central: pedido protocolado, sargento. Uma semana, se o juiz não viajar.'] }]) },
        ];
      if (this.at('rota', 'batida'))
        return [
          {
            label: 'FAZER A BATIDA ESTA NOITE',
            no: f.onNights.length ? undefined : 'PONHA ALGUEM NA ESCALA DA NOITE',
            take: () => (this.go('rota', 'noite', day, 'Batida marcada para esta noite.'), [{ voice: 'capitao', lines: ['Boa sorte, sargento. Amanhã cedo o senhor me conta.'] }]),
          },
        ];
      if (this.at('rota', 'pressao'))
        return [
          {
            label: 'MANTER O CAMINHAO RETIDO',
            take: () => (
              this.go('rota', 'juiz', day, 'O senhor não devolveu. De noite apedrejaram a guarita. O caso está com o juiz.'),
              [{ voice: 'central', lines: ['Central: jogaram pedra na guarita e fugiram. Conserto de Cr$ 40 mil. O juiz decide em uma semana.'], effects: { budget: -40, populacao: 4, equipe: 3 } }]
            ),
          },
          {
            label: 'DEVOLVER O CAMINHAO',
            take: () => (
              this.end('rota', day, 'CARGA DEVOLVIDA', 'Caminhão devolvido com a carga. A rota continua, agora por outra estrada.'),
              [{ voice: 'capitao', lines: ['Devolveu, sargento? Então passamos a madrugada na estrada por nada.'], effects: { superintendencia: -8, equipe: -8 } }]
            ),
          },
        ];
      if (this.at('rota', 'corregedoria'))
        return [
          { label: 'CONTAR TUDO E DEVOLVER O DINHEIRO', take: () => this.answer(day, true) },
          { label: 'NEGAR POR ESCRITO', take: () => this.answer(day, false) },
        ];
      return [];
    }
    if (id === 'soldado') {
      const send = (): Choice => ({
        label: 'MANDAR PARA A CORREGEDORIA',
        take: () => {
          s.away = [day, day + 7];
          this.go('soldado', 'corregedoria', day, 'Caso enviado à corregedoria. Moraes afastado por uma semana.');
          return [{ voice: 'soldado', lines: ['Era só conversar comigo, sargento.'], effects: { warning: true, morale: -0.2 } }];
        },
      });
      if (this.at('soldado', 'faltas'))
        return [
          {
            label: 'CHAMAR PARA CONVERSAR',
            take: () => {
              // He opens up to whoever has kept his spirits up; about the truck he never does.
              if (s.truth !== 'esquema' && f.morale >= 0.45) {
                this.go('soldado', 'sabido', day, s.truth === 'divida' ? 'Ele contou: deve a um agiota e faz bico de segurança num bingo.' : 'Ele contou: está bebendo, e tem dia que não levanta.');
                return [{ voice: 'soldado', lines: [s.truth === 'divida' ? 'Eu devo dinheiro para gente ruim, sargento. Faço bico de dia para pagar.' : 'É a bebida, sargento. Tem dia que eu não levanto. Me desculpe.'] }];
              }
              this.write('soldado', day, s.truth === 'esquema' ? 'Conversa: disse que é a mãe doente. Estava de relógio novo.' : 'Conversa: disse que não é nada. Está desanimado demais para falar.');
              return [{ voice: 'soldado', lines: [s.truth === 'esquema' ? 'É minha mãe, sargento, está doente. Bonito o relógio? Ganhei de presente.' : 'Não é nada, sargento. Coisa minha.'] }];
            },
          },
          {
            label: 'MANDAR O CB. TEODORO SEGUIR ELE',
            no: s.tailed ? 'O CABO JA ESTA ATRAS DELE' : undefined,
            take: () => {
              s.tailed = true;
              this.go('soldado', 'seguindo', day, 'Cb. Teodoro vai seguir o Moraes por uns dias.');
              return [{ voice: 'cabo', lines: ['Não gosto disso, sargento, mas vou. Me dê uns quatro dias.'], effects: { equipe: -1 } }];
            },
          },
          send(),
        ];
      if (this.at('soldado', 'sabido')) {
        const help: Choice =
          s.truth === 'divida'
            ? {
                label: 'ADIANTAR Cr$ 80 MIL DA VERBA',
                no: f.budget < 80 ? 'VERBA INSUFICIENTE' : undefined,
                take: () => (this.go('soldado', 'ajuda', day, 'Adiantamento de Cr$ 80 mil para quitar o agiota.'), [{ voice: 'soldado', lines: ['Eu pago cada centavo, sargento.'], effects: { budget: -80, morale: 0.2 } }]),
              }
            : s.truth === 'bebida'
              ? {
                  label: 'AFASTAR PARA TRATAMENTO (10 DIAS)',
                  take: () => {
                    s.away = [day, day + 9];
                    this.go('soldado', 'ajuda', day, 'Moraes afastado por dez dias para se tratar. A 02 fica parada.');
                    return [{ voice: 'soldado', lines: ['Dez dias, sargento. Volto outro homem.'] }];
                  },
                }
              : {
                  label: 'APERTAR ELE PARA VIRAR TESTEMUNHA',
                  take: () => (this.go('soldado', 'isca', day, 'Moraes aceitou contar tudo em troca de proteção.'), [{ voice: 'soldado', lines: ['Eles pagam por noite, sargento. Se eu falar, o senhor segura a minha barra?'] }]),
                };
        return [
          help,
          send(),
          {
            label: 'DEIXAR COMO ESTA',
            take: () => (
              this.end('soldado', day, 'IGNORADO', 'O senhor soube e não fez nada.'),
              [{ voice: 'cabo', lines: ['O senhor é quem sabe, sargento.'], effects: { equipe: -8, conduct: -0.4 } }]
            ),
          },
        ];
      }
    }
    return [];
  }

  /** For the PC: what the inspection would find today. */
  checklist(f: CaseFacts): [string, boolean][] | null {
    return this.at('inspecao', 'marcada') ? inspection(f, this.dirty) : null;
  }
  get visitDay(): number {
    return this.state.visit;
  }
}
