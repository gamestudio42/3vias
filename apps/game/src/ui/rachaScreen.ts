/**
 * The racha's choice of cars (owner, 21 and 22/12): the player's and the rival's, each with its
 * model and colour, how hard the rival is, a radar with one over the other, their figures side by
 * side, and a board with every vehicle. The menu (menu.ts) gives it the panel and the keys.
 */

import { BASE_URL } from '../env';
import type { Figures } from '../game/bench';
import { LEVELS, PAINTS, RIVALS, type RachaChoice } from './rachaChoice';

export interface RachaHooks {
  racers: readonly { id: string; maker: string; name: string; type: string; emblem: number; signature: number | null }[];
  /** What a vehicle does, measured on the game's physics; a 4x4 with its front axle in or out. */
  figures(id: string, awd: boolean): Figures;
  /** The cars and colours of the last racha, to open the choice on. */
  lastChoice(): RachaChoice;
}

/** The two sides on the sheets: the chart's own colours, since a car may be black. */
const SIDES = { mine: '#f0b52a', rival: '#4fb3dc' } as const;
type Side = keyof typeof SIDES;
const BOTH = ['mine', 'rival'] as const;

const number = (value: number, digits = 0): string => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** One of the figures compared. */
interface Trait {
  /** On the radar's corner and the board's head. */
  short: string;
  label(to: number): string;
  /** What all of them can be compared by: more is better. */
  good(f: Figures): number;
  /** On the duel; `to` is the speed the two are measured by, 80 when one of them never does 100. */
  say(f: Figures, to: number): string;
  /** On the board. */
  cell(f: Figures): string;
  unit: string;
}
const TRAITS: readonly Trait[] = [
  {
    short: 'arranque',
    label: (to) => `0 a ${to}`,
    good: (f) => 1 / Math.sqrt(f.to80),
    say: (f, to) => `${number(to === 80 || f.sprint === null ? f.to80 : f.sprint, 1)} s`,
    cell: (f) => number(f.to80, 1),
    unit: '0 a 80, s',
  },
  { short: 'velocidade', label: () => 'Velocidade', good: (f) => f.top, say: (f) => `${number(f.top)} km/h`, cell: (f) => number(f.top), unit: 'km/h' },
  { short: 'aderência', label: () => 'Aderência', good: (f) => f.grip, say: (f) => `${number(f.grip, 2)} g`, cell: (f) => number(f.grip, 2), unit: 'g' },
  {
    short: 'freio',
    label: (to) => `Freia de ${to}`,
    good: (f) => 1 / f.stop80,
    say: (f, to) => `${number(to === 80 ? f.stop80 : f.stop)} m`,
    cell: (f) => number(f.stop80),
    unit: '80 a 0, m',
  },
  { short: 'resistência', label: () => 'Resistência', good: (f) => f.tough, say: (f) => `${number(f.tough * 100)}%`, cell: (f) => number(f.tough * 100), unit: '%' },
];

/** How long the bars and the radar take from one vehicle's figures to the next's, ms. */
const SLIDE = 380;

export const RACHA_STYLE = `
  #menu.picking { background: none; justify-content: flex-end; padding-bottom: 40px; box-sizing: border-box; }
  body.picking > *:not(#view):not(#menu) { visibility: hidden !important; }
  #menu.picking .panel { width: min(1180px, 97vw); height: auto; display: grid; grid-template-columns: 1fr 250px 430px; column-gap: 18px; align-items: center; padding: 10px 16px 6px; }
  #menu.picking .panel h2 { display: none; }
  #menu.picking .panel .hint { grid-column: 1 / -1; height: 16px; padding-top: 2px; }
  #menu .sides { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  #menu .sides div { display: flex; align-items: center; gap: 8px; padding: 4px 8px; font-size: 13px; cursor: pointer; color: #a89e8a; border-bottom: 3px solid #4a4438; white-space: nowrap; overflow: hidden; }
  #menu .sides div.on { color: #e9e3d2; background: rgb(233 227 210 / 10%); border-color: var(--side); }
  #menu .sides i { flex: none; width: 13px; height: 13px; border: 1px solid #e9e3d2; box-sizing: border-box; }
  #menu .pick { margin-top: 5px; display: flex; align-items: center; justify-content: space-between; }
  #menu .pick .arrow { font-size: 34px; line-height: 1; padding: 12px 14px; cursor: pointer; color: #d8b23a; user-select: none; }
  #menu .pick .arrow:hover { background: #e9e3d2; color: #1e1c18; }
  #menu .pick .car { display: grid; grid-template-columns: 72px 200px; column-gap: 12px; align-items: center; text-align: center; }
  #menu .pick .emblem { grid-row: 1 / span 3; width: 72px; height: 72px; background: url('${BASE_URL}marcas.webp'); background-size: 300% 200%; }
  #menu .pick .maker { font-size: 13px; letter-spacing: 4px; color: #d8b23a; text-transform: uppercase; }
  #menu .pick .name { width: 200px; height: 75px; background: url('${BASE_URL}modelos.webp'); background-size: 300% 400%; overflow: hidden; text-indent: 100%; white-space: nowrap; }
  /* A model whose chrome name has not been drawn yet. */
  #menu .pick .name.plain { background: none; text-indent: 0; font: italic bold 21px/75px Georgia, serif; color: #d8d6ce; }
  #menu .pick .type { font-size: 13px; color: #a89e8a; }
  #menu .paints { display: flex; justify-content: center; gap: 5px; margin-top: 4px; }
  #menu .paints span { width: 22px; height: 18px; cursor: pointer; border: 2px solid #1e1c18; box-sizing: border-box; }
  #menu .paints span.on { border-color: #e9e3d2; outline: 2px solid #d8b23a; }
  #menu .level { display: flex; justify-content: center; gap: 4px; margin-top: 7px; font-size: 13px; color: #a89e8a; }
  #menu .level span { padding: 1px 8px; cursor: pointer; }
  #menu .level span:first-child { cursor: default; }
  #menu .level span.on { background: #d8b23a; color: #1e1c18; }
  #menu .go { display: flex; justify-content: center; gap: 10px; margin-top: 6px; }
  #menu .radar { display: block; width: 250px; height: 214px; }
  #menu .radar text { font: 12px 'Courier New', monospace; fill: #cfc6b2; }
  #menu .duel { display: grid; grid-template-columns: 94px 1fr 94px 1fr 94px; gap: 7px 6px; align-items: center; font-size: 12px; white-space: nowrap; }
  #menu .duel .name { text-align: center; color: #cfc6b2; }
  #menu .duel .head { font-size: 13px; font-weight: bold; }
  #menu .duel .l { text-align: right; }
  #menu .duel .fact { color: #a89e8a; }
  #menu .duel .fact.win { color: #f2efe6; font-weight: bold; }
  #menu .duel .bar { height: 10px; background: #37332b; display: flex; }
  #menu .duel .bar.l { justify-content: flex-end; }
  #menu .duel .bar i { display: block; height: 100%; opacity: 0.45; }
  #menu .duel .bar i.win { opacity: 1; }
  #menu .duel .switch { cursor: pointer; text-decoration: underline; }
  #menu.board { justify-content: center; padding-bottom: 30px; }
  #menu.board .panel { grid-template-columns: 742px 1fr; align-items: start; background: rgb(30 28 24 / 96%); padding: 14px 18px 8px; }
  #menu.board .panel h2 { display: block; grid-column: 1 / -1; }
  #menu table { border-collapse: collapse; width: 100%; font-size: 13px; }
  #menu th { font-weight: normal; color: #a89e8a; text-align: right; padding: 2px 8px; cursor: pointer; }
  #menu th small { display: block; white-space: nowrap; font-size: 10px; color: #8a8474; }
  #menu th.on { color: #f0b52a; }
  #menu td { text-align: right; padding: 2px 8px; height: 19px; white-space: nowrap; border-top: 1px solid #37332b; }
  #menu th:first-child, #menu td:first-child { text-align: left; }
  #menu tbody tr { cursor: pointer; }
  #menu tbody tr:hover { background: rgb(233 227 210 / 10%); }
  #menu tr.mine { box-shadow: inset 4px 0 ${SIDES.mine}; background: rgb(240 181 42 / 14%); }
  #menu tr.rival { box-shadow: inset 4px 0 ${SIDES.rival}; background: rgb(79 179 220 / 14%); }
  #menu tr.mine.rival { box-shadow: inset 4px 0 ${SIDES.mine}, inset 8px 0 ${SIDES.rival}; }
  #menu td.best { color: #f0b52a; font-weight: bold; }
  #menu .field { display: block; width: 100%; height: auto; }
  #menu .field text { font: 11px 'Courier New', monospace; fill: #a89e8a; }
  #menu .field g { cursor: pointer; }
  #menu .key { font-size: 12px; color: #a89e8a; text-align: center; margin: 4px 0; }
  @media (max-width: 1150px) {
    #menu .radar, #menu .field, #menu .key { display: none; }
    #menu.picking .panel { grid-template-columns: 1fr 430px; }
    #menu.board .panel { grid-template-columns: 1fr; }
  }
  @media (max-width: 860px) {
    #menu.picking .panel { grid-template-columns: 1fr; }
  }
`;

function el(tag: string, kind = '', text = ''): HTMLElement {
  const element = document.createElement(tag);
  element.className = kind;
  element.textContent = text;
  return element;
}

export class RachaScreen {
  readonly choice: RachaChoice;
  /** Which of the two is being picked. */
  private side: Side = 'mine';
  private readonly sheets = new Map<string, Figures>();
  /** Where the bars and the radar's corners stand on the screen, to slide from. */
  private readonly bars = new Map<string, number>();
  private readonly shape: Record<Side, number[] | null> = { mine: null, rival: null };
  /** The trait the board is in order of; -1 is the row's own order. */
  private sort = 0;

  /** `redraw` draws the menu again after a click. */
  constructor(
    private readonly hooks: RachaHooks,
    private readonly redraw: () => void,
  ) {
    this.choice = hooks.lastChoice();
  }

  /** The vehicle in the middle of the row behind the panel, and its colour. */
  get showing(): { racer: number; color: string } {
    return { racer: this.racer(this.side), color: this.choice[this.side].color };
  }

  get who(): string {
    return this.side === 'mine' ? 'você' : 'o rival';
  }

  /** Fills the panel, with the menu's own rows (`list`) in their place. */
  draw(panel: HTMLElement, list: HTMLElement, board: boolean): void {
    const left = el('div');
    if (board) {
      left.append(...this.field(), list);
      panel.append(this.table(), left);
    } else {
      left.append(this.tabs(), this.pickRow(), this.paints(), this.levels(), list);
      panel.append(left, this.radar(), this.duel());
    }
  }

  /** The choice's own keys; false for any other. */
  key(code: string, board: boolean): boolean {
    const across = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[code];
    const down = { ArrowUp: -1, KeyW: -1, ArrowDown: 1, KeyS: 1 }[code];
    if (code === 'Tab') this.side = this.side === 'mine' ? 'rival' : 'mine';
    else if (code === 'Digit4') this.switchAwd(this.side);
    else if (code === 'KeyN') this.choice.level = LEVELS[(LEVELS.indexOf(this.choice.level) + 1) % LEVELS.length]!;
    else if (across && board) this.sort = ((this.sort + 1 + across + TRAITS.length + 1) % (TRAITS.length + 1)) - 1;
    else if (across) this.pick(across);
    else if (down && board) this.pick(down, this.order());
    else if (down) this.paint(down);
    else return false;
    return true;
  }

  /** The rival takes the player's car until he is given one. */
  private carOf(side: Side): string {
    return this.choice[side].car ?? this.choice.mine.car;
  }

  private racer(side: Side): number {
    const id = this.carOf(side);
    return Math.max(0, this.hooks.racers.findIndex((racer) => racer.id === id));
  }

  /** On to another vehicle for the side being picked, round from the last to the first. */
  private pick(by: number, among = this.hooks.racers.map((_, n) => n)): void {
    const at = among.indexOf(this.racer(this.side));
    this.take(among[(at + by + among.length) % among.length]!);
  }

  private take(n: number): void {
    this.choice[this.side].car = this.hooks.racers[n]!.id;
  }

  private paint(by: number): void {
    const pick = this.choice[this.side];
    const at = PAINTS.findIndex(([, hex]) => hex === pick.color);
    pick.color = PAINTS[(at + by + PAINTS.length) % PAINTS.length]![1];
  }

  private switchAwd(side: Side): void {
    if (this.figures(side).drive === '4x4') this.choice[side].awd = !this.choice[side].awd;
  }

  private figures(side: Side): Figures {
    return this.figuresOf(this.carOf(side), this.choice[side].awd);
  }

  private figuresOf(id: string, awd = true): Figures {
    const key = `${id} ${awd}`;
    let f = this.sheets.get(key);
    if (!f) {
      f = this.hooks.figures(id, awd);
      // Only a 4x4 changes with the switch.
      for (const other of f.drive === '4x4' ? [awd] : [true, false]) this.sheets.set(`${id} ${other}`, f);
    }
    return f;
  }

  /** How a figure stands between the worst and the best of them all, 0.12 to 1. */
  private share(trait: Trait, f: Figures): number {
    const all = this.hooks.racers.map(({ id }) => trait.good(this.figuresOf(id)));
    const low = Math.min(...all);
    return Math.max(0.12, Math.min(1, 0.12 + (0.88 * (trait.good(f) - low)) / (Math.max(...all) - low)));
  }

  private on(element: Element, act: () => void): void {
    element.addEventListener('click', () => {
      act();
      this.redraw();
    });
  }

  /** Who is being picked: the player or the rival. */
  private tabs(): HTMLElement {
    const tabs = el('div', 'sides');
    for (const side of BOTH) {
      const tab = el('div', side === this.side ? 'on' : '');
      tab.style.setProperty('--side', SIDES[side]);
      const chip = el('i');
      chip.style.background = this.choice[side].color;
      tab.append(chip, `${side === 'mine' ? 'VOCÊ' : 'RIVAL'}: ${this.hooks.racers[this.racer(side)]!.name}`);
      this.on(tab, () => (this.side = side));
      tabs.appendChild(tab);
    }
    return tabs;
  }

  /** The vehicle's maker, name and type, between the two arrows. */
  private pickRow(): HTMLElement {
    const at = this.racer(this.side);
    const racer = this.hooks.racers[at]!;
    const car = el('div', 'car');
    const emblem = el('div', 'emblem');
    emblem.style.backgroundPosition = `${(racer.emblem % 3) * 50}% ${racer.emblem < 3 ? 0 : 100}%`;
    // The name is its chrome signature; the text stays under it for whoever cannot see the picture.
    const name = el('div', racer.signature === null ? 'name plain' : 'name', racer.name);
    if (racer.signature !== null) name.style.backgroundPosition = `${(racer.signature % 3) * 50}% ${(Math.floor(racer.signature / 3) * 100) / 3}%`;
    car.append(emblem, el('div', 'maker', racer.maker), name, el('div', 'type', `${racer.type} · ${at + 1} de ${this.hooks.racers.length}`));
    const arrow = (text: string, by: number): HTMLElement => {
      const button = el('div', 'arrow', text);
      this.on(button, () => this.pick(by));
      return button;
    };
    const row = el('div', 'pick');
    row.append(arrow('◀', -1), car, arrow('▶', 1));
    return row;
  }

  private paints(): HTMLElement {
    const row = el('div', 'paints');
    for (const [name, hex] of PAINTS) {
      const chip = el('span', hex === this.choice[this.side].color ? 'on' : '');
      chip.title = name;
      chip.style.background = hex;
      this.on(chip, () => (this.choice[this.side].color = hex));
      row.appendChild(chip);
    }
    return row;
  }

  private levels(): HTMLElement {
    const row = el('div', 'level');
    row.appendChild(el('span', '', 'Rival:'));
    for (const level of LEVELS) {
      const button = el('span', level === this.choice.level ? 'on' : '', RIVALS[level].label);
      button.title = RIVALS[level].hint;
      this.on(button, () => (this.choice.level = level));
      row.appendChild(button);
    }
    return row;
  }

  /** The two cars on one radar, each corner a trait, from the worst of all the vehicles to the best. */
  private radar(): SVGSVGElement {
    const [cx, cy, size] = [125, 112, 76];
    const at = (n: number, r: number): [number, number] => {
      const angle = (n / TRAITS.length) * Math.PI * 2 - Math.PI / 2;
      return [cx + Math.cos(angle) * r * size, cy + Math.sin(angle) * r * size];
    };
    const outline = (shares: readonly number[]): string => shares.map((share, n) => at(n, share).map((c) => c.toFixed(1)).join()).join(' ');
    const rings = [1, 0.75, 0.5, 0.25].map((r) => `<polygon points="${outline(TRAITS.map(() => r))}" fill="${r === 1 ? 'rgb(20 18 14 / 55%)' : 'none'}" stroke="#5a4e3a"/>`).join('');
    // The words: on top, over the two side corners, and under the two low ones.
    const words = [[cx, 26, 'middle'], [249, 64, 'end'], [178, 192, 'middle'], [72, 192, 'middle'], [1, 64, 'start']] as const;
    const corners = TRAITS.map((trait, n) => {
      const [x, y] = at(n, 1);
      const [tx, ty, anchor] = words[n]!;
      return `<path d="M${cx} ${cy}L${x} ${y}" stroke="#5a4e3a"/><text x="${tx}" y="${ty}" text-anchor="${anchor}">${trait.short}</text>`;
    }).join('');
    const box = el('div');
    box.innerHTML = `<svg class="radar" viewBox="0 0 250 214">${rings}${corners}${(['rival', 'mine'] as const)
      .map((side) => `<polygon class="${side}" fill="${SIDES[side]}" fill-opacity="0.24" stroke="${SIDES[side]}" stroke-width="2.5" stroke-linejoin="round"/>`)
      .join('')}</svg>`;
    const svg = box.firstElementChild as SVGSVGElement;
    for (const side of BOTH) {
      const f = this.figures(side);
      const goal = TRAITS.map((trait) => this.share(trait, f));
      const from = this.shape[side] ?? TRAITS.map(() => 0);
      const polygon = svg.querySelector(`.${side}`)!;
      polygon.setAttribute('points', outline(from));
      const start = performance.now();
      const slide = (): void => {
        const t = Math.min(1, (performance.now() - start) / SLIDE);
        const now = goal.map((share, n) => from[n]! + (share - from[n]!) * (1 - (1 - t) ** 3));
        polygon.setAttribute('points', outline(now));
        // Drawn again meanwhile, the new one goes on from here.
        if (!svg.isConnected) return;
        this.shape[side] = now;
        if (t < 1) requestAnimationFrame(slide);
      };
      requestAnimationFrame(slide);
    }
    return svg;
  }

  /** The two cars' figures against each other, the better one lit. */
  private duel(): HTMLElement {
    const mine = this.figures('mine');
    const his = this.figures('rival');
    const board = el('div', 'duel');
    const add = (kind = '', text = ''): HTMLElement => board.appendChild(el('span', kind, text));
    const bar = (key: string, share: number, side: Side, win: boolean): void => {
      const box = board.appendChild(el('div', side === 'mine' ? 'bar l' : 'bar'));
      const fill = box.appendChild(el('i', win ? 'win' : ''));
      const width = Math.round(share * 100);
      const from = this.bars.get(key);
      this.bars.set(key, width);
      fill.style.background = SIDES[side];
      fill.style.width = `${width}%`;
      if (from !== undefined && from !== width) fill.animate([{ width: `${from}%` }, { width: `${width}%` }], { duration: SLIDE, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
    };
    add('head l', 'VOCÊ').style.color = SIDES.mine;
    for (let n = 0; n < 3; n += 1) add();
    add('head', 'RIVAL').style.color = SIDES.rival;
    const to = [mine, his].some((f) => f.sprint === null || f.sprintTo === 80) ? 80 : 100;
    for (const trait of TRAITS) {
      const [a, b] = [trait.good(mine), trait.good(his)];
      // Too close to tell on the road: a draw, and both are lit.
      const even = Math.abs(a - b) < 0.005 * Math.max(a, b);
      const [left, right] = [even || a > b, even || b > a];
      add(left ? 'fact l win' : 'fact l', trait.say(mine, to));
      bar(`${trait.short} mine`, this.share(trait, mine), 'mine', left);
      add('name', trait.label(to));
      bar(`${trait.short} rival`, this.share(trait, his), 'rival', right);
      add(right ? 'fact win' : 'fact', trait.say(his, to));
    }
    const plain = (label: string, left: HTMLElement, right: HTMLElement): void => {
      board.append(left, el('span'), el('span', 'name', label), el('span'), right);
    };
    const drive = (side: Side, f: Figures): HTMLElement => {
      const { awd } = this.choice[side];
      const cell = el('span', side === 'mine' ? 'fact l' : 'fact', f.drive === '4x4' ? `4x4 ${awd ? 'ligado' : 'desligado'}` : f.drive);
      if (f.drive === '4x4') {
        cell.classList.add('switch');
        cell.title = 'Clique, ou tecla 4, liga e desliga';
        if (awd) cell.style.color = '#ffb020';
        this.on(cell, () => this.switchAwd(side));
      }
      return cell;
    };
    plain('Tração', drive('mine', mine), drive('rival', his));
    plain('Peso', el('span', 'fact l', `${number(mine.mass)} kg`), el('span', 'fact', `${number(his.mass)} kg`));
    return board;
  }

  /** The vehicles in the board's order. */
  private order(): number[] {
    const rows = this.hooks.racers.map((_, n) => n);
    const trait = TRAITS[this.sort];
    if (!trait) return rows;
    const good = rows.map((n) => trait.good(this.figuresOf(this.hooks.racers[n]!.id)));
    return rows.sort((a, b) => good[b]! - good[a]!);
  }

  /** Every vehicle's figures, the best of each column lit. */
  private table(): HTMLTableElement {
    const table = document.createElement('table');
    const head = table.createTHead().insertRow();
    const title = (text: string, unit: string, sort: number | null): void => {
      const cell = head.appendChild(el('th', sort === this.sort ? 'on' : '', text));
      cell.appendChild(el('small', '', unit || '\u00a0'));
      if (sort !== null) this.on(cell, () => (this.sort = sort));
    };
    title('veículo', '', -1);
    TRAITS.forEach((trait, n) => title(trait.short, trait.unit, n));
    title('tração', '', null);
    title('peso', 'kg', null);
    const body = table.createTBody();
    const best = TRAITS.map((trait) => Math.max(...this.hooks.racers.map(({ id }) => trait.good(this.figuresOf(id)))));
    for (const n of this.order()) {
      const racer = this.hooks.racers[n]!;
      const f = this.figuresOf(racer.id);
      const row = body.insertRow();
      row.className = BOTH.filter((side) => this.racer(side) === n).join(' ');
      row.insertCell().textContent = racer.name;
      TRAITS.forEach((trait, k) => {
        const cell = row.insertCell();
        cell.textContent = trait.cell(f);
        if (trait.good(f) >= best[k]! * 0.9999) cell.className = 'best';
      });
      row.insertCell().textContent = f.drive;
      row.insertCell().textContent = number(f.mass);
      this.on(row, () => this.take(n));
    }
    return table;
  }

  /**
   * Every vehicle by top speed (across) and pull (up), and the line through the cars no other car
   * beats at both (owner, 21/12: the trade-off of the old racing games); the big motorcycle beats
   * them all.
   */
  private field(): HTMLElement[] {
    const [w, h] = [400, 330];
    const figures = this.hooks.racers.map(({ id }) => this.figuresOf(id));
    const spread = (trait: Trait): number[] => figures.map((f) => (this.share(trait, f) - 0.12) / 0.88);
    const [pull, top] = [spread(TRAITS[0]!), spread(TRAITS[1]!)];
    const spots = figures.map((_, n) => ({ x: 34 + top[n]! * (w - 74), y: h - 44 - pull[n]! * (h - 84) }));
    const cars = spots.filter((_, n) => !this.hooks.racers[n]!.type.startsWith('moto'));
    const best = cars.filter((a) => !cars.some((b) => b !== a && b.x >= a.x && b.y <= a.y)).sort((a, b) => a.x - b.x);
    // Each name goes where it covers the fewest dots and names.
    const taken = spots.map((s) => ({ x: s.x - 5, y: s.y - 5, w: 10, h: 10 }));
    const marks = spots.map((s, n) => {
      const { name } = this.hooks.racers[n]!;
      const long = name.length * 6.7;
      const places = [8, -8 - long, -long / 2].flatMap((dx) => [-5, 6, -17, 18, -29, 30].map((dy) => ({ x: s.x + dx, y: s.y + dy - (dy > 0 ? 0 : 1), w: long, h: 11 })));
      const crowd = (p: (typeof taken)[number]): number =>
        taken.filter((q) => p.x < q.x + q.w && p.x + p.w > q.x && p.y < q.y + q.h && p.y + p.h > q.y).length + (p.x < 14 || p.x + p.w > w || p.y < 14 || p.y + p.h > h - 22 ? 5 : 0);
      const place = places.reduce((a, b) => (crowd(b) < crowd(a) ? b : a));
      taken.push(place);
      const side = BOTH.find((one) => this.racer(one) === n);
      const r = side ? 5 : 3;
      // A name that ended up away from its dot is tied to it.
      const far = place.y + 11 < s.y - 10 || place.y > s.y + 10;
      const tie = far ? `<path d="M${s.x} ${s.y}L${Math.max(place.x, Math.min(place.x + long, s.x))} ${place.y < s.y ? place.y + 11 : place.y}" stroke="#6e6658"/>` : '';
      return `<g data-n="${n}">${tie}<rect x="${s.x - r}" y="${s.y - r}" width="${r * 2}" height="${r * 2}" fill="${side ? SIDES[side] : '#8a8474'}"${side ? ' stroke="#f2efe6"' : ''}/><text x="${place.x}" y="${place.y + 9}"${side ? ` style="fill:${SIDES[side]};font-weight:bold"` : ''}>${name}</text></g>`;
    }).join('');
    const box = el('div');
    box.innerHTML = `<svg class="field" viewBox="0 0 ${w} ${h}"><path d="M10 14V${h - 20}H${w - 4}" fill="none" stroke="#5a4e3a" stroke-width="2"/>
      <polyline points="${best.map((s) => `${s.x},${s.y}`).join(' ')}" fill="none" stroke="#d8b23a" stroke-dasharray="4 3"/>${marks}
      <text x="4" y="10">arranque ▲</text><text x="${w - 4}" y="${h - 6}" text-anchor="end">velocidade ▶</text></svg>`;
    box.querySelectorAll('g').forEach((mark) => this.on(mark, () => this.take(Number(mark.dataset.n))));
    return [box, el('div', 'key', 'Tracejado: os carros que nenhum outro bate nos dois.')];
  }
}
