/**
 * The title screen and the pause menu (owner, 21/12: an alpha needs a logo, a main menu and
 * options). An HTML overlay over the game, which keeps drawing behind it, paused.
 *
 * The logo is the owner's art (public/logo.webp, cut out of its black from
 * docs/referencias/logo-3vias-original.png): the yellow 3, the three copies of the ticket pad, the road.
 */

import { BASE_URL } from '../env';
import type { Figures } from '../game/bench';
import changelog from '../../../../CHANGELOG.md?raw';
import readme from '../../../../docs/LEIA-ME.md?raw';
import { markdownToHtml, newestVersion } from './markdown';

const NEWS_HTML = markdownToHtml(changelog, true);
const ABOUT_HTML = markdownToHtml(readme);
const NEWEST = newestVersion(changelog);
/** The newest changelog heading the player has opened. */
const NEWS_KEY = 'tresvias.novidades-lidas';

function newsUnread(): boolean {
  try {
    return localStorage.getItem(NEWS_KEY) !== NEWEST;
  } catch {
    return false;
  }
}

export interface MenuOptions {
  /** 0..1. */
  volume: number;
  /** The music's own, 0..1, under the volume above. */
  music: number;
  /** Lines of the internal picture: fewer is chunkier. */
  resolution: number;
  /** The view turns with the patrol (G). */
  follow: boolean;
  /** How hard crashes shake the view, 0..1. */
  shake: number;
}

export const RESOLUTIONS: [number, string][] = [
  [240, '240 linhas (bem PS1)'],
  [270, '270 linhas (padrão)'],
  [360, '360 linhas'],
  [480, '480 linhas (nítida)'],
];

const OPTIONS_KEY = 'tresvias.options.v1';

export function loadOptions(volume: number): MenuOptions {
  const fallback: MenuOptions = { volume, music: 0.6, resolution: 270, follow: true, shake: 1 };
  try {
    const raw = localStorage.getItem(OPTIONS_KEY);
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<MenuOptions>) } : fallback;
  } catch {
    return fallback;
  }
}

export function saveOptions(options: MenuOptions): void {
  localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
}

/** How the figures slide from one vehicle's to the next's. */
const SLIDE: KeyframeAnimationOptions = { duration: 380, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' };

export interface MenuHooks {
  hasSave(): boolean;
  /** Closes the menu and plays on. */
  play(): void;
  /** Wipes the saved game and starts a fresh one, in the campaign or in free play. */
  fresh(mode: 'campanha' | 'livre'): void;
  /** Starts a racha (a test, not saved) in one of these cars. */
  racha(id: string, awd: boolean): void;
  racers: readonly { id: string; maker: string; name: string; type: string; emblem: number; signature: number | null }[];
  /** What a vehicle does, measured on the game's physics; a 4x4 with its front axle in or out. */
  figures(id: string, awd: boolean): Figures;
  /** The car of the last racha, to open the choice on. */
  lastRacer(): string | null;
  /** Whether the campaign can be started (it is still being tested). */
  campaign: boolean;
  /** Saves, from the pause menu. */
  save(): void;
  apply(options: MenuOptions): void;
  controls(): string;
  version: string;
}

type Screen = 'title' | 'pause' | 'options' | 'controls' | 'confirm' | 'mode' | 'racha' | 'credits' | 'news' | 'about';

interface Item {
  label: string;
  hint?: string;
  enabled?: boolean;
  /** Enter or click. */
  act?: () => void;
  /** Left and right on a setting. */
  step?: (by: -1 | 1) => void;
}

export class GameMenu {
  open = false;
  private screen: Screen = 'title';
  private back: Screen = 'title';
  private selected = 0;
  /** The car chosen in the racha's row. */
  private racer = 0;
  /** The 4x4s race with all four wheels engaged (4 on the choice, as at the wheel). */
  private awd = true;
  private readonly sheets = new Map<string, Figures>();
  /** Where the bars and the chart's mark stood last, to slide from. */
  private readonly bars = new Map<string, number>();
  private mark: { x: number; y: number } | null = null;
  private items: Item[] = [];
  private readonly root: HTMLDivElement;
  private readonly logo: HTMLDivElement;
  private readonly panel: HTMLDivElement;
  private readonly footer: HTMLDivElement;

  constructor(
    private readonly hooks: MenuHooks,
    private readonly options: MenuOptions,
  ) {
    const style = document.createElement('style');
    style.textContent = `
      #menu { position: fixed; inset: 0; z-index: 20; display: none; flex-direction: column; align-items: center;
        justify-content: center; gap: 28px; font-family: 'Courier New', ui-monospace, Consolas, monospace;
        background: radial-gradient(ellipse at center, rgb(20 18 14 / 35%) 0%, rgb(12 10 8 / 82%) 75%); color: #e9e3d2; }
      #menu.open { display: flex; }
      #menu .logo { position: relative; width: 520px; height: 150px; transform: rotate(-3deg); user-select: none; }
      #menu .logo span { position: absolute; left: 0; top: 0; width: 100%; text-align: center; font: 900 112px/1 'Arial Black', Impact, sans-serif;
        letter-spacing: 6px; padding: 6px 0; border: 6px solid currentColor; box-sizing: border-box; }
      #menu .logo .c1 { color: #f2efe6; }
      #menu .logo .c2 { color: #e8d27a; transform: translate(9px, 7px); opacity: 0.85; mix-blend-mode: multiply; }
      #menu .logo .c3 { color: #e8a0b0; transform: translate(18px, 14px); opacity: 0.7; mix-blend-mode: multiply; }
      #menu .logo .c1 { z-index: 3; text-shadow: 0 0 2px #000; }
      #menu .art { display: block; width: min(680px, 86vw); height: auto; margin: 0 auto -6px; user-select: none;
        filter: drop-shadow(0 6px 18px rgb(0 0 0 / 70%)); }
      #menu .sub { margin-top: 26px; font-size: 15px; letter-spacing: 5px; color: #d8b23a; text-align: center; }
      #menu .panel { width: min(520px, 92vw); height: 316px; display: flex; flex-direction: column; box-sizing: border-box; background: rgb(30 28 24 / 88%); border: 2px solid #5a4e3a; padding: 14px 18px; }
      #menu .panel.wide { width: min(800px, 94vw); height: auto; }
      #menu .panel h2 { margin: 0 0 10px; font-size: 14px; letter-spacing: 3px; color: #d8b23a; font-weight: bold; }
      #menu .item { display: flex; justify-content: space-between; gap: 24px; padding: 5px 10px; cursor: pointer; font-size: 16px; }
      #menu .item.sel { background: #e9e3d2; color: #1e1c18; }
      #menu .item.off { color: #6e6658; cursor: default; }
      #menu .item .val { color: #d8b23a; }
      #menu .item.sel .val { color: #7a2a24; }
      #menu .hint { margin-top: auto; padding-top: 8px; height: 32px; font-size: 12px; line-height: 16px; color: #a89e8a; overflow: hidden; }
      #menu pre { margin: 0; font: 13px/1.6 'Courier New', monospace; white-space: pre-wrap; color: #e9e3d2; max-height: 62vh; max-width: 760px; overflow: auto; }
      #menu .doc { max-height: 64vh; overflow: auto; font: 14px/1.55 'Courier New', monospace; padding-right: 10px; margin-bottom: 10px; }
      #menu .doc h1 { display: none; }
      #menu .doc h2, #menu .doc h3 { font-size: 15px; color: #d8b23a; margin: 14px 0 6px; letter-spacing: 1px; }
      #menu .doc h3 { color: #e9e3d2; }
      #menu .doc p { margin: 6px 0; }
      #menu .doc b { color: #f2d77a; }
      #menu .doc ul { margin: 4px 0 8px; padding-left: 20px; }
      #menu .doc li { margin: 2px 0; }
      #menu .doc code { color: #a89e8a; }
      /* The racha's row of cars: the picture behind is the menu, and nothing of the game shows over it. */
      #menu.picking { background: none; justify-content: flex-end; padding-bottom: 44px; box-sizing: border-box; }
      body.picking > *:not(#view):not(#menu) { visibility: hidden !important; }
      #menu.picking .panel { width: min(1100px, 96vw); height: auto; display: grid; grid-template-columns: 1fr 400px 170px; column-gap: 22px; }
      #menu.picking .panel h2 { grid-column: 1 / -1; margin-bottom: 4px; }
      #menu.picking .panel .hint { grid-column: 1 / -1; height: 16px; padding-top: 4px; }
      #menu .sheet { grid-column: 2; grid-row: 2 / span 2; align-self: center; display: grid; grid-template-columns: auto 1fr 142px; gap: 5px 12px; align-items: center; font-size: 13px; }
      #menu .sheet .bar { height: 9px; background: #4a4438; }
      /* Lit blocks, as on the car sheets of the old racing games. */
      #menu .sheet .bar i { display: block; height: 100%; background: repeating-linear-gradient(90deg, #d8b23a 0 7px, #1e1c18 7px 9px); }
      #menu .sheet .bar.plain i { background: repeating-linear-gradient(90deg, #8a8474 0 7px, #1e1c18 7px 9px); }
      #menu .curve { grid-column: 3; grid-row: 2 / span 2; align-self: center; display: block; width: 170px; height: 140px; }
      #menu .curve text { font: 11px 'Courier New', monospace; fill: #a89e8a; }
      #menu .sheet .fact { text-align: right; }
      @media (max-width: 1000px) {
        #menu .curve { display: none; }
        #menu.picking .panel { grid-template-columns: 1fr; }
        #menu .sheet { grid-column: 1; grid-row: auto; margin-top: 8px; align-self: auto; }
      }
      #menu .pick { display: flex; align-items: center; justify-content: space-between; }
      #menu .pick .arrow { font-size: 34px; line-height: 1; padding: 12px 18px; cursor: pointer; color: #d8b23a; user-select: none; }
      #menu .pick .arrow:hover { background: #e9e3d2; color: #1e1c18; }
      #menu .pick .car { display: grid; grid-template-columns: 72px 200px; column-gap: 12px; align-items: center; text-align: center; }
      #menu .pick .emblem { grid-row: 1 / span 3; width: 72px; height: 72px; background: url('${BASE_URL}marcas.webp'); background-size: 300% 200%; }
      #menu .pick .maker { font-size: 13px; letter-spacing: 4px; color: #d8b23a; text-transform: uppercase; }
      #menu .pick .name { width: 200px; height: 75px; background: url('${BASE_URL}modelos.webp'); background-size: 300% 400%; overflow: hidden; text-indent: 100%; white-space: nowrap; }
      /* A model whose chrome name has not been drawn yet. */
      #menu .pick .name.plain { background: none; text-indent: 0; font: italic bold 21px/75px Georgia, serif; color: #d8d6ce; }
      #menu .pick .type { font-size: 13px; color: #a89e8a; }
      #menu .go { display: flex; justify-content: center; gap: 14px; margin-top: 10px; }
      #menu .footer { position: fixed; bottom: 12px; left: 0; right: 0; text-align: center; font-size: 12px; color: #a89e8a; }
    `;
    document.head.appendChild(style);
    this.root = document.createElement('div');
    this.root.id = 'menu';
    this.logo = document.createElement('div');
    this.logo.innerHTML =
      `<img class="art" src="${BASE_URL}logo.webp" alt="3 Vias: Polícia Rodoviária Brasileira" draggable="false">`;
    this.panel = document.createElement('div');
    this.panel.className = 'panel';
    this.footer = document.createElement('div');
    this.footer.className = 'footer';
    this.root.append(this.logo, this.panel, this.footer);
    document.body.appendChild(this.root);
    window.addEventListener('keydown', (event) => this.key(event), true);
  }

  /** The title screen, at the start or after "back to the title". */
  showTitle(): void {
    this.show('title');
  }

  /** Esc in the game. */
  showPause(): void {
    this.show('pause');
  }

  close(): void {
    this.open = false;
    this.root.classList.remove('open');
    document.body.classList.remove('picking');
  }

  /** The car being looked at in the racha's choice; null on any other screen. */
  get picking(): number | null {
    return this.open && this.screen === 'racha' ? this.racer : null;
  }

  private show(screen: Screen): void {
    if (screen === 'racha') this.racer = Math.max(0, this.hooks.racers.findIndex((racer) => racer.id === this.hooks.lastRacer()));
    if (screen === 'title' || screen === 'pause') this.back = screen;
    this.screen = screen;
    this.selected = 0;
    this.open = true;
    this.root.classList.add('open');
    this.render();
  }

  private build(): { title: string; items: Item[]; body?: string; html?: string; hint?: string } {
    const o = this.options;
    const apply = (): void => {
      saveOptions(o);
      this.hooks.apply(o);
    };
    switch (this.screen) {
      case 'title': {
        const saved = this.hooks.hasSave();
        return {
          title: '',
          items: [
            { label: 'Continuar', enabled: saved, hint: saved ? 'Volta ao turno salvo.' : 'Nenhum jogo salvo ainda.', act: () => this.hooks.play() },
            {
              label: 'Novo jogo',
              hint: 'Um posto, três policiais e a rodovia. O jogo salva sozinho ao fim de cada turno.',
              act: () => this.show(saved ? 'confirm' : 'mode'),
            },
            {
              label: 'Racha (teste)',
              hint: 'De Franco a Ribeirão Negro contra um rival, com a polícia atrás. É um teste: não mexe no jogo salvo.',
              act: () => this.show('racha'),
            },
            { label: 'Opções', act: () => this.show('options') },
            { label: 'Controles', act: () => this.show('controls') },
            {
              label: newsUnread() ? 'Novidades · NOVO' : 'Novidades',
              hint: 'O que mudou em cada versão.',
              act: () => {
                try {
                  localStorage.setItem(NEWS_KEY, NEWEST);
                } catch {
                  // Private windows may refuse storage: the mark just stays.
                }
                this.show('news');
              },
            },
            { label: 'Sobre o jogo', hint: 'O leia-me: o que é, como jogar e o que esperar de um alfa.', act: () => this.show('about') },
            { label: 'Créditos', act: () => this.show('credits') },
          ],
        };
      }
      case 'news':
        return { title: 'NOVIDADES', html: NEWS_HTML, items: [{ label: 'Voltar', act: () => this.show(this.back) }] };
      case 'about':
        return { title: 'SOBRE O JOGO', html: ABOUT_HTML, items: [{ label: 'Voltar', act: () => this.show(this.back) }] };
      case 'pause':
        return {
          title: 'PAUSA',
          items: [
            { label: 'Voltar ao jogo', act: () => this.hooks.play() },
            { label: 'Opções', act: () => this.show('options') },
            { label: 'Controles', act: () => this.show('controls') },
            {
              label: 'Salvar e ir ao título',
              act: () => {
                this.hooks.save();
                this.show('title');
              },
            },
          ],
        };
      case 'confirm':
        return {
          title: 'NOVO JOGO',
          body: 'Começar do zero apaga o jogo salvo (dias, reputação, equipe e obras do posto).',
          items: [
            { label: 'Não, voltar', act: () => this.show('title') },
            { label: 'Sim, começar do zero', act: () => this.show('mode') },
          ],
        };
      case 'mode':
        return {
          title: 'NOVO JOGO',
          body: this.hooks.campaign ? undefined : 'Nesta versão, só o modo livre. A campanha vem numa próxima,\ndepois de bem testada.',
          items: [
            {
              label: this.hooks.campaign ? 'Campanha' : 'Campanha (em breve)',
              enabled: this.hooks.campaign,
              hint: this.hooks.campaign
                ? 'Sargento novo num posto pronto, com um capitão que ensina o serviço. Depois, a chefia de um posto do zero.'
                : 'Em breve: a campanha ainda está sendo testada. Começa como auxiliar num posto pronto e depois monta um do zero.',
              act: () => this.hooks.fresh('campanha'),
            },
            {
              label: 'Modo livre',
              hint: 'O posto já pronto, com tudo dentro: viatura, moto, a JC 20 e a JC 20 guincho.',
              act: () => this.hooks.fresh('livre'),
            },
            { label: 'Voltar', act: () => this.show('title') },
          ],
        };
      case 'racha':
        return {
          title: 'RACHA: ESCOLHA O VEÍCULO',
          items: [
            { label: 'Correr', hint: 'Você de vermelho, o rival de azul no mesmo veículo. Não mexe no jogo salvo.', step: (by) => this.pick(by), act: () => this.hooks.racha(this.hooks.racers[this.racer]!.id, this.awd) },
            { label: 'Voltar', step: (by) => this.pick(by), act: () => this.show('title') },
          ],
        };
      case 'options': {
        const resolution = RESOLUTIONS.findIndex(([lines]) => lines === o.resolution);
        return {
          title: 'OPÇÕES',
          items: [
            {
              label: 'Volume',
              hint: '← e → ajustam. No jogo, M deixa mudo.',
              step: (by) => {
                o.volume = Math.round(Math.max(0, Math.min(1, o.volume + by * 0.1)) * 10) / 10;
                apply();
              },
            },
            {
              label: 'Música',
              hint: 'Só a trilha; em 0% fica só o som da estrada.',
              step: (by) => {
                o.music = Math.round(Math.max(0, Math.min(1, o.music + by * 0.1)) * 10) / 10;
                apply();
              },
            },
            {
              label: 'Resolução',
              hint: 'Menos linhas, mais cara de PS1; mais linhas, mais nítido.',
              step: (by) => {
                const next = RESOLUTIONS[Math.max(0, Math.min(RESOLUTIONS.length - 1, (resolution < 0 ? 1 : resolution) + by))]!;
                o.resolution = next[0];
                apply();
              },
            },
            {
              label: 'Câmera gira com a viatura',
              hint: 'Desligada, o norte fica para cima (G no jogo).',
              step: () => {
                o.follow = !o.follow;
                apply();
              },
              act: () => {
                o.follow = !o.follow;
                apply();
              },
            },
            {
              label: 'Tremor nas batidas',
              step: (by) => {
                o.shake = Math.round(Math.max(0, Math.min(1, o.shake + by * 0.25)) * 100) / 100;
                apply();
              },
            },
            {
              label: 'Tela cheia',
              hint: 'Enter alterna.',
              act: () => {
                if (document.fullscreenElement) void document.exitFullscreen();
                else void document.documentElement.requestFullscreen();
              },
            },
            { label: 'Voltar', act: () => this.show(this.back) },
          ],
        };
      }
      case 'controls':
        return { title: 'CONTROLES', body: this.hooks.controls(), items: [{ label: 'Voltar', act: () => this.show(this.back) }] };
      case 'credits':
        return {
          title: 'CRÉDITOS',
          body:
            'Três Vias, uma patrulha rodoviária num Brasil de 1994 que não existiu.\n' +
            'Direção, design e blueprints: Clovis Guimarães.\n' +
            'Tudo é ficção: lugares, órgãos, pessoas, marcas e veículos.\n' +
            'Sons gerados no próprio jogo.',
          items: [{ label: 'Voltar', act: () => this.show(this.back) }],
        };
    }
  }

  private value(label: string): string {
    const o = this.options;
    if (label === 'Volume') return `${Math.round(o.volume * 100)}%`;
    if (label === 'Música') return `${Math.round(o.music * 100)}%`;
    if (label === 'Resolução') return RESOLUTIONS.find(([lines]) => lines === o.resolution)?.[1] ?? `${o.resolution} linhas`;
    if (label === 'Câmera gira com a viatura') return o.follow ? 'sim' : 'não';
    if (label === 'Tremor nas batidas') return `${Math.round(o.shake * 100)}%`;
    if (label === 'Tela cheia') return document.fullscreenElement ? 'sim' : 'não';
    return '';
  }

  private render(): void {
    const view = this.build();
    this.items = view.items;
    if (!this.usable(this.selected)) this.selected = this.items.findIndex((_, n) => this.usable(n));
    this.logo.style.display = this.screen === 'title' || this.screen === 'confirm' || this.screen === 'mode' ? 'block' : 'none';
    this.panel.innerHTML = '';
    const picking = this.screen === 'racha';
    this.root.classList.toggle('picking', picking);
    document.body.classList.toggle('picking', picking);
    // One fixed width for the menus (owner, 21/12: it should not grow and shrink with the options);
    // the reading screens (controls, news, about) get a wider fixed one.
    this.panel.classList.toggle('wide', this.screen === 'controls' || this.screen === 'news' || this.screen === 'about');
    if (view.title) {
      const h = document.createElement('h2');
      h.textContent = view.title;
      this.panel.appendChild(h);
    }
    if (view.html) {
      const doc = document.createElement('div');
      doc.className = 'doc';
      // Built from the repository's own Markdown, escaped in ui/markdown.ts.
      doc.innerHTML = view.html;
      this.panel.appendChild(doc);
    }
    if (view.body) {
      const pre = document.createElement('pre');
      pre.textContent = view.body;
      pre.style.marginBottom = '10px';
      this.panel.appendChild(pre);
    }
    if (picking) this.panel.appendChild(this.pickRow());
    const list = picking ? document.createElement('div') : this.panel;
    if (picking) {
      list.className = 'go';
      this.panel.append(list, this.sheet(), this.curve());
    }
    this.items.forEach((item, n) => {
      const row = document.createElement('div');
      row.className = `item${n === this.selected ? ' sel' : ''}${this.usable(n) ? '' : ' off'}`;
      const label = document.createElement('span');
      label.textContent = item.label;
      const value = document.createElement('span');
      value.className = 'val';
      value.textContent = item.step && !picking ? `◀ ${this.value(item.label)} ▶` : this.value(item.label);
      row.append(label, value);
      row.addEventListener('mouseenter', () => {
        if (!this.usable(n) || this.selected === n) return;
        this.selected = n;
        // Only the highlight moves: rebuilding the rows here would swallow the click that follows.
        this.panel.querySelectorAll('.item').forEach((other, k) => other.classList.toggle('sel', k === n));
        const hint = this.panel.querySelector('.hint');
        if (hint) hint.textContent = item.hint ?? '';
      });
      row.addEventListener('click', (event) => {
        if (!this.usable(n)) return;
        this.selected = n;
        if (item.step && !item.act) {
          // A click on the left half steps down, on the right half up.
          const box = row.getBoundingClientRect();
          item.step(event.clientX < box.left + box.width * 0.75 ? -1 : 1);
        } else item.act?.();
        if (this.open) this.render();
      });
      list.appendChild(row);
    });
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = this.items[this.selected]?.hint ?? '';
    this.panel.appendChild(hint);
    this.footer.textContent = picking
      ? `${this.hooks.version} · ←→ passa de veículo · Enter corre · Esc volta`
      : `${this.hooks.version} · ↑↓ escolhe · Enter confirma · ←→ ajusta · Esc volta`;
  }

  /** On to the next vehicle in the racha's row, round from the last to the first. */
  private pick(by: number): void {
    const count = this.hooks.racers.length;
    this.racer = (this.racer + by + count) % count;
  }

  private switchAwd(): void {
    if (this.figures(this.hooks.racers[this.racer]!.id).drive !== '4x4') return;
    this.awd = !this.awd;
    this.render();
  }

  private figures(id: string): Figures {
    const key = `${id} ${this.awd}`;
    let f = this.sheets.get(key);
    if (!f) {
      f = this.hooks.figures(id, this.awd);
      // Only a 4x4 changes with the switch.
      for (const awd of f.drive === '4x4' ? [this.awd] : [true, false]) this.sheets.set(`${id} ${awd}`, f);
    }
    return f;
  }

  /**
   * Every vehicle by top speed (across) and pull (up), the chosen one lit, and the line through
   * those nobody beats at both (owner, 21/12: the trade-off of the old racing games).
   */
  private curve(): SVGSVGElement {
    const spots = this.hooks.racers.map(({ id }) => {
      const f = this.figures(id);
      return { x: 14 + ((f.top - 90) / 110) * 146, y: 118 - (Math.sqrt(4.5 / f.to80) - 0.3) * 150 };
    });
    const best = spots.filter((a) => !spots.some((b) => b !== a && b.x >= a.x && b.y <= a.y)).sort((a, b) => a.x - b.x);
    const box = document.createElement('div');
    const dots = spots.map((s, n) => (n === this.racer ? '' : `<rect x="${s.x - 2.5}" y="${s.y - 2.5}" width="5" height="5" fill="#8a8474"/>`)).join('');
    const me = spots[this.racer]!;
    box.innerHTML = `<svg class="curve" viewBox="0 0 170 140"><path d="M8 4V122H166" fill="none" stroke="#5a4e3a" stroke-width="2"/>
      <polyline points="${best.map((s) => `${s.x},${s.y}`).join(' ')}" fill="none" stroke="#d8b23a" stroke-dasharray="4 3"/>${dots}
      <rect class="me" x="${me.x - 4.5}" y="${me.y - 4.5}" width="9" height="9" fill="#e0705a" stroke="#e9e3d2"/>
      <text x="14" y="12">arranque ▲</text><text x="166" y="136" text-anchor="end">velocidade ▶</text></svg>`;
    const from = this.mark;
    this.mark = me;
    if (from) box.querySelector('.me')!.animate([{ transform: `translate(${from.x - me.x}px, ${from.y - me.y}px)` }, { transform: 'none' }], SLIDE);
    return box.firstElementChild as SVGSVGElement;
  }

  /** The chosen vehicle's figures, each with a bar: longer is better, except the weight's. */
  private sheet(): HTMLDivElement {
    const f = this.figures(this.hooks.racers[this.racer]!.id);
    const say = (value: number, digits = 0): string => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    // The stop as a deceleration, in g, so 80 and 100 km/h compare.
    const bite = (f.sprintTo / 3.6) ** 2 / (2 * f.stop * 9.81);
    const sheet = document.createElement('div');
    sheet.className = 'sheet';
    for (const [label, share, fact, plain] of [
      ['Aceleração', Math.sqrt(4.5 / f.to80), f.sprint === null ? `não chega a ${f.sprintTo}` : `0 a ${f.sprintTo} em ${say(f.sprint, 1)} s`],
      ['Velocidade final', f.top / 195, `${say(f.top)} km/h`],
      ['Aderência', (f.grip - 0.5) / 0.52, `${say(f.grip, 2)} g`],
      ['Freio', (bite - 0.35) / 0.6, `${f.sprintTo} a 0 em ${say(f.stop)} m`],
      ['Resistência', (f.tough - 0.4) / 1.15, `${say(f.tough * 100)}%`],
      ['Tração', null, f.drive === '4x4' ? `4x4 ${this.awd ? 'ligado' : 'desligado'} (4)` : f.drive],
      ['Peso', Math.sqrt(f.mass / 12500), `${say(f.mass)} kg`, true],
    ] as [string, number | null, string, boolean?][]) {
      const name = document.createElement('span');
      name.textContent = label;
      const bar = document.createElement('div');
      if (share !== null) {
        bar.className = plain ? 'bar plain' : 'bar';
        const fill = document.createElement('i');
        const width = Math.round(Math.max(0.05, Math.min(1, share)) * 100);
        const from = this.bars.get(label);
        this.bars.set(label, width);
        fill.style.width = `${width}%`;
        if (from !== undefined && from !== width) fill.animate([{ width: `${from}%` }, { width: `${width}%` }], SLIDE);
        bar.appendChild(fill);
      }
      const value = document.createElement('span');
      value.className = 'fact';
      value.textContent = fact;
      if (label === 'Tração' && f.drive === '4x4') {
        value.style.cursor = 'pointer';
        value.style.color = this.awd ? '#ffb020' : '#a89e8a';
        value.addEventListener('click', () => this.switchAwd());
      }
      sheet.append(name, bar, value);
    }
    return sheet;
  }

  /** The chosen vehicle's maker, name and type, between the two arrows. */
  private pickRow(): HTMLDivElement {
    const racer = this.hooks.racers[this.racer]!;
    const row = document.createElement('div');
    row.className = 'pick';
    const car = document.createElement('div');
    car.className = 'car';
    const emblem = document.createElement('div');
    emblem.className = 'emblem';
    emblem.style.backgroundPosition = `${(racer.emblem % 3) * 50}% ${racer.emblem < 3 ? 0 : 100}%`;
    car.appendChild(emblem);
    for (const [name, text] of [['maker', racer.maker], ['name', racer.name], ['type', `${racer.type} · ${this.racer + 1} de ${this.hooks.racers.length}`]] as const) {
      const line = document.createElement('div');
      line.className = name;
      line.textContent = text;
      // The name is its chrome signature; the text stays under it for whoever cannot see the picture.
      if (name === 'name' && racer.signature === null) line.classList.add('plain');
      else if (name === 'name') line.style.backgroundPosition = `${(racer.signature! % 3) * 50}% ${(Math.floor(racer.signature! / 3) * 100) / 3}%`;
      car.appendChild(line);
    }
    const arrow = (text: string, by: number): HTMLDivElement => {
      const button = document.createElement('div');
      button.className = 'arrow';
      button.textContent = text;
      button.addEventListener('click', () => {
        this.pick(by);
        this.render();
      });
      return button;
    };
    row.append(arrow('◀', -1), car, arrow('▶', 1));
    return row;
  }

  private usable(n: number): boolean {
    const item = this.items[n];
    return !!item && item.enabled !== false;
  }

  private move(by: number): void {
    const count = this.items.length;
    for (let k = 1; k <= count; k += 1) {
      const n = (this.selected + by * k + count * k) % count;
      if (this.usable(n)) {
        this.selected = n;
        return;
      }
    }
  }

  private key(event: KeyboardEvent): void {
    if (!this.open) return;
    // While the menu is up, the game sees no keys.
    event.stopImmediatePropagation();
    const item = this.items[this.selected];
    // On a reading screen the arrows and the page keys scroll the text.
    const doc = this.panel.querySelector<HTMLDivElement>('.doc');
    const scroll = { ArrowUp: -60, KeyW: -60, ArrowDown: 60, KeyS: 60, PageUp: -300, PageDown: 300 }[event.code];
    if (doc && scroll !== undefined) {
      doc.scrollBy({ top: scroll });
      event.preventDefault();
      return;
    }
    switch (event.code) {
      case 'ArrowUp':
      case 'KeyW':
        this.move(-1);
        break;
      case 'ArrowDown':
      case 'KeyS':
        this.move(1);
        break;
      case 'ArrowLeft':
      case 'KeyA':
        item?.step?.(-1);
        break;
      case 'ArrowRight':
      case 'KeyD':
        item?.step?.(1);
        break;
      case 'Enter':
      case 'Space':
        if (item && this.usable(this.selected)) (item.act ?? (() => item.step?.(1)))();
        break;
      case 'Digit4':
        if (this.screen === 'racha') this.switchAwd();
        return;
      case 'Escape':
        if (this.screen === 'pause') this.hooks.play();
        else if (this.screen !== 'title') this.show(this.back);
        break;
      default:
        return;
    }
    event.preventDefault();
    if (this.open) this.render();
  }
}
