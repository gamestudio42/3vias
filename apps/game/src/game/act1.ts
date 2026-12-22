/**
 * The campaign's first act (GDD, "Campanha em dois atos"; owner, 21/12): the sergeant's desk job
 * at a finished post, 7 to 10 days, ending in the promotion. It is also the tutorial: a captain
 * meets the sergeant at the gate on the first day and walks him to his desk; after that he only
 * gives orders by radio. Here are the days, their orders and what finishes each. No drawing and
 * no world: main.ts reports the facts and carries out what an order starts.
 */

/** What main.ts sees, each tick. The counters only ever grow; an order compares them with its start. */
export interface Facts {
  day: number;
  night: boolean;
  /** Pressed E beside the captain, and he has led the sergeant to the desk. */
  saluted: number;
  escorted: boolean;
  scheduleSeen: number;
  /** Opened the equipment screen, and the handset on foot. */
  kitSeen: number;
  handsetUsed: number;
  /** Calls handed to another patrol, and the ones the player closed, by kind. */
  passed: number;
  closedBreakdowns: number;
  closedAccidents: number;
  typed: number;
  pendingReports: number;
  /** Patrols (not the sergeant's) down for the night on the schedule. */
  onNights: number;
  aboard: boolean;
  belted: boolean;
  ignition: boolean;
  /** 0..1, of the patrol's tank. */
  fuel: number;
  intact: boolean;
  carAtPost: boolean;
  stops: number;
  bribes: number;
  checkpoint: boolean;
  reputation: number;
  letterRead: boolean;
}

type Counter = 'saluted' | 'scheduleSeen' | 'kitSeen' | 'handsetUsed' | 'passed' | 'closedBreakdowns' | 'closedAccidents' | 'typed' | 'stops';
const COUNTERS: Counter[] = ['saluted', 'scheduleSeen', 'kitSeen', 'handsetUsed', 'passed', 'closedBreakdowns', 'closedAccidents', 'typed', 'stops'];
type Counts = Record<Counter, number>;

export type Goal = 'captain' | 'desk' | 'patrol' | 'mechanic' | null;

export interface Order {
  id: string;
  /** On the clipboard: what to do, and with which key. */
  text: string;
  hint?: string;
  /** What the captain says as it starts. */
  say: string[];
  /** The Central offers calls of this kind until it is done. */
  call?: 'acidente' | 'pane';
  /** Only on the night shift; the day may end with it still open. */
  night?: boolean;
  /** Does not depend on today's work: the day may end with it open, at no cost. */
  waits?: boolean;
  goal?: Goal;
  /** A report must exist to be typed. */
  needsReport?: boolean;
  /** `since`: how far each counter moved since the order began. */
  done: (now: Facts, since: Counts) => boolean;
}

export interface Day {
  title: string;
  orders: Order[];
  /** Once every order is done. */
  end: string[];
}

export const CAPTAIN = 'Cap. Siqueira';
/** The last day the promotion can wait for a better name with the superintendency. */
export const LAST_DAY = 10;
export const GOOD_NAME = 50;

export const DAYS: Day[] = [
  {
    title: 'Apresentação',
    orders: [
      {
        id: 'salute',
        text: 'Fale com o capitão, na entrada do posto',
        hint: 'mouse aponta · W anda · E fala',
        say: ['Sargento! Aqui. Aponte com o mouse e venha andando com o W. Chegando perto, aperte E.'],
        goal: 'captain',
        done: (_, since) => since.saluted > 0,
      },
      {
        id: 'follow',
        text: 'Acompanhe o capitão até a sua mesa',
        hint: 'W anda · Shift corre',
        say: [
          'Capitão Siqueira. Seja bem-vindo ao posto, sargento. Me acompanhe.',
          'Atrás da sede ficam a garagem, a oficina, a bomba, a sala de armas e o refeitório. Tudo abre para o pátio.',
        ],
        goal: 'captain',
        done: (now) => now.escorted,
      },
      {
        id: 'schedule',
        text: 'Sente ao PC e confira a escala',
        hint: 'E na mesa · opção 1',
        say: ['Esta é a sua mesa. O micro é velho, mas o posto inteiro passa por ele.', 'Sente com o E e abra a opção 1, a escala. Quem não está no turno não sai para a pista.'],
        goal: 'desk',
        done: (_, since) => since.scheduleSeen > 0,
      },
      {
        id: 'radio',
        text: 'Repasse o chamado da Central',
        hint: 'seta ↓ manda a viatura mais perto',
        say: ['Turno aberto. Agora o rádio: saia do PC com o 0 e espere a Central chamar.', 'Seta para cima, você mesmo atende. Seta para baixo, vai a viatura mais perto. Hoje o senhor é da mesa: repasse.'],
        call: 'pane',
        done: (_, since) => since.passed > 0,
      },
    ],
    end: ['É isso. De amanhã em diante eu falo com o senhor pelo rádio.', 'Quando quiser fechar o dia, use a opção 7 do PC: encerrar o expediente.'],
  },
  {
    title: 'Papelada',
    orders: [
      {
        id: 'report',
        text: 'Passe a limpo o BO de ontem',
        hint: 'PC, opção 3 · copie a via campo por campo',
        say: ['Bom dia, sargento. A viatura de ontem deixou o boletim na sua mesa.', 'Opção 3 do PC. Copie igual à via. Com erro, a superintendência devolve.'],
        goal: 'desk',
        needsReport: true,
        done: (_, since) => since.typed > 0,
      },
      {
        id: 'fuel',
        text: 'Encha o tanque da viatura 01',
        hint: 'fale com o mecânico na oficina (E), das 7h às 17h, ou pare na bomba',
        say: ['Agora o pátio. Vá até a oficina e mande o mecânico encher a viatura 01. Amanhã o senhor sai com ela.'],
        goal: 'mechanic',
        done: (now) => now.fuel > 0.94,
      },
      {
        id: 'kit',
        text: 'Confira o equipamento dos soldados',
        hint: 'tecla 6, a pé no posto · setas escolhem e trocam · C compra',
        say: ['Veja também o que cada um leva no corpo: rádio, lanterna, colete.', 'Tecla 6. O que está com um soldado falta para outro, então distribua direito.'],
        done: (_, since) => since.kitSeen > 0,
      },
      {
        id: 'handset',
        text: 'Teste o HT, a pé e longe da viatura',
        hint: 'R abre o HT · os números são os mesmos do rádio da viatura',
        say: ['Por último, o rádio de mão. Longe da viatura, aperte R e o senhor fala com a Central do mesmo jeito.', 'Quanto mais longe do posto, mais chia.'],
        done: (_, since) => since.handsetUsed > 0,
      },
    ],
    end: ['Papel em dia, tanque cheio e tropa equipada. Pode encerrar o expediente quando quiser.'],
  },
  {
    title: 'Primeira patrulha',
    orders: [
      {
        id: 'board',
        text: 'Assuma a viatura 01, na garagem',
        hint: 'F na porta do motorista · I dá a partida · B põe o cinto',
        say: ['Hoje é rua, sargento. A viatura 01 está na garagem.', 'F para entrar, I para ligar, B para o cinto. Sem cinto o senhor não sai do meu posto.'],
        goal: 'patrol',
        done: (now) => now.aboard && now.ignition && now.belted,
      },
      {
        id: 'breakdown',
        text: 'Atenda um veículo quebrado',
        hint: 'R abre o rádio, 3 atende · siga as placas · F desce e fale na janela do motorista',
        say: ['A Central vai chamar. Desta vez a seta é para cima: quem atende é o senhor.'],
        call: 'pane',
        done: (_, since) => since.closedBreakdowns > 0,
      },
      {
        id: 'return',
        text: 'Volte com a viatura para o posto',
        hint: 'Tab abre o mapa',
        say: ['Bom atendimento. Traga a viatura inteira de volta.'],
        done: (now) => now.carAtPost,
      },
    ],
    end: ['Primeira patrulha feita. O boletim já está na sua mesa, se quiser adiantar.'],
  },
  {
    title: 'Blitz',
    orders: [
      {
        id: 'stop',
        text: 'A pé, na beira da pista, aborde um veículo',
        hint: 'botão direito manda parar · E na janela abre os documentos',
        say: ['Hoje é fiscalização, na frente do posto mesmo.', 'Fique na beira da pista, clique com o botão direito no carro que vem e confira os papéis na janela.'],
        done: (_, since) => since.stops > 0,
      },
      {
        id: 'checkpoint',
        text: 'Monte uma blitz',
        hint: 'viatura parada no acostamento · R abre o rádio · 5 monta a blitz',
        say: ['Agora com cone. Pare a viatura 01 no acostamento e monte a blitz pelo rádio dela.'],
        goal: 'patrol',
        done: (now) => now.checkpoint,
      },
      {
        id: 'stops',
        text: 'Aborde mais dois veículos',
        hint: 'só autue o que está mesmo errado',
        say: ['Seu parceiro cuida da outra mão. Auto errado é pior que auto nenhum, sargento.'],
        done: (_, since) => since.stops > 1,
      },
      {
        id: 'pack',
        text: 'Desmonte a blitz',
        hint: 'pelo rádio, dentro da viatura ou na janela do motorista',
        say: ['Está bom por hoje. Recolha os cones.'],
        goal: 'patrol',
        done: (now) => !now.checkpoint,
      },
    ],
    end: ['Boa fiscalização. E café de motorista, sargento, eu prefiro nem ficar sabendo.'],
  },
  {
    title: 'Acidente',
    orders: [
      {
        id: 'accident',
        text: 'Atenda um acidente com vítima',
        hint: 'segure E para socorrer · ambulância e guincho pelo rádio da viatura',
        say: ['Hoje fique perto da viatura. Quando for acidente, a ordem é uma só: vítima, ambulância, guincho.', 'Segure E ao lado do ferido até estabilizar. Só depois pegue o rádio.'],
        call: 'acidente',
        done: (_, since) => since.closedAccidents > 0,
      },
      {
        id: 'accident-report',
        text: 'Digite o BO do acidente',
        hint: 'PC, opção 3',
        say: ['O senhor fez o que dava para fazer. Agora ponha no papel, enquanto está fresco.'],
        goal: 'desk',
        needsReport: true,
        done: (_, since) => since.typed > 0,
      },
    ],
    end: ['Dia pesado. Encerre o expediente e descanse.'],
  },
  {
    title: 'A noite',
    orders: [
      {
        id: 'nights',
        text: 'Ponha as duas viaturas no turno da noite',
        hint: 'PC, opção 1 · o número troca o turno do policial',
        say: ['Hoje quero o trecho coberto de madrugada. Passe a 02 e a 03 para a noite na escala.'],
        goal: 'desk',
        done: (now) => now.onNights > 1,
      },
      {
        id: 'night-call',
        text: 'À noite, saia com a viatura e atenda uma ocorrência',
        hint: 'L farol · K troca de patrulheiro',
        say: ['E o senhor vai junto. Encerre o expediente do dia e assuma o turno da noite.', 'De noite o senhor é patrulheiro. O K passa para outra viatura.'],
        call: 'pane',
        night: true,
        done: (now, since) => now.night && since.closedBreakdowns + since.closedAccidents > 0,
      },
    ],
    end: ['Quem manda no posto precisa conhecer a noite. Agora o senhor conhece.'],
  },
  {
    title: 'Inspeção',
    orders: [
      {
        id: 'clear',
        text: 'Zere os BOs pendentes',
        hint: 'PC, opção 3',
        say: ['Hoje tem inspeção da superintendência. Não quero um boletim parado naquela mesa.'],
        goal: 'desk',
        done: (now) => now.pendingReports === 0,
      },
      {
        id: 'car',
        text: 'Deixe a viatura 01 no posto, inteira e abastecida',
        hint: 'oficina conserta no elevador · bomba ou mecânico enchem o tanque',
        say: ['Agora a viatura 01: no posto, sem amassado que apareça e com o tanque cheio.'],
        goal: 'patrol',
        done: (now) => now.carAtPost && now.intact && now.fuel > 0.85,
      },
      {
        id: 'name',
        text: `Leve a superintendência a ${GOOD_NAME}`,
        hint: 'chamados atendidos, autos certos e BOs digitados · o turno conta quando fecha',
        say: ['A superintendência ainda não está convencida, sargento. Mais uns dias de serviço limpo.'],
        waits: true,
        done: (now) => now.reputation >= GOOD_NAME || now.day >= LAST_DAY,
      },
      {
        id: 'visit',
        text: 'Fale com o capitão, na entrada do posto',
        hint: 'E fala',
        say: ['A inspeção terminou. Estou aqui na entrada, venha falar comigo.'],
        goal: 'captain',
        done: (_, since) => since.saluted > 0,
      },
      {
        id: 'letter',
        text: 'Leia a mensagem da superintendência',
        hint: 'PC, opção 8',
        say: ['Sargento, o senhor chegou aqui para ficar atrás de uma mesa. Não fica mais.', 'Tem uma mensagem da superintendência no seu PC. Leia com calma.'],
        goal: 'desk',
        done: (now) => now.letterRead,
      },
    ],
    end: ['A decisão é sua, sargento. O convite fica no PC.'],
  },
];

export interface Act1Save {
  chapter: number;
  step: number;
  start: Counts;
}

/** What just happened, for main.ts to say and to do. */
export type Turn = { kind: 'order'; order: Order } | { kind: 'day-done'; day: Day } | null;

export class Act1 {
  chapter = 0;
  step = 0;
  /** The counters when the order began. */
  private start: Counts | null = null;

  get day(): Day {
    return DAYS[this.chapter]!;
  }
  /** The order in hand; null once the day's are all done. */
  get order(): Order | null {
    return this.day.orders[this.step] ?? null;
  }
  get last(): boolean {
    return this.chapter === DAYS.length - 1;
  }

  /** The shift may close without the captain minding. */
  mayClose(night: boolean): boolean {
    const order = this.order;
    return !order || !!order.waits || (order.night ? !night : night);
  }

  /** The first order of the day, or the one a saved game stopped at. */
  begin(now: Facts): Turn {
    const order = this.order;
    this.start ??= counts(now);
    return order ? { kind: 'order', order } : null;
  }

  update(now: Facts): Turn {
    const order = this.order;
    if (!order) return null;
    const start = (this.start ??= counts(now));
    const since = {} as Counts;
    for (const key of COUNTERS) {
      // Starting over (Backspace) puts the counters back to nought: count on from there.
      if (now[key] < start[key]) start[key] = now[key];
      since[key] = now[key] - start[key];
    }
    if (!order.done(now, since)) return null;
    this.step += 1;
    this.start = counts(now);
    const next = this.order;
    return next ? { kind: 'order', order: next } : { kind: 'day-done', day: this.day };
  }

  /** A new morning: the next day's orders, or what was left of the last one's. True if it moved on. */
  morning(): boolean {
    if (this.order || this.last) return false;
    this.chapter += 1;
    this.step = 0;
    this.start = null;
    return true;
  }

  snapshot(): Act1Save | undefined {
    return this.start ? { chapter: this.chapter, step: this.step, start: { ...this.start } } : undefined;
  }

  restore(save: Act1Save): void {
    this.chapter = Math.max(0, Math.min(DAYS.length - 1, save.chapter));
    this.step = Math.max(0, save.step);
    this.start = { ...save.start };
  }
}

function counts(now: Facts): Counts {
  const out = {} as Counts;
  for (const key of COUNTERS) out[key] = now[key];
  return out;
}
