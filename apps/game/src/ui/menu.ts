/**
 * The title screen and the pause menu (owner, 21/12: an alpha needs a logo, a main menu and
 * options). An HTML overlay over the game, which keeps drawing behind it, paused.
 *
 * The logo is the owner's art (public/logo.webp, cut out of its black from
 * docs/referencias/logo-3vias-original.png): the yellow 3, the three copies of the ticket pad, the road.
 */

import { BASE_URL } from '../env';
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
  const fallback: MenuOptions = { volume, resolution: 270, follow: true, shake: 1 };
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

export interface MenuHooks {
  hasSave(): boolean;
  /** Closes the menu and plays on. */
  play(): void;
  /** Wipes the saved game and starts a fresh one, in the campaign or in free play. */
  fresh(mode: 'campanha' | 'livre'): void;
  /** Whether the campaign can be started (it is still being tested). */
  campaign: boolean;
  /** Saves, from the pause menu. */
  save(): void;
  apply(options: MenuOptions): void;
  controls(): string;
  version: string;
}

type Screen = 'title' | 'pause' | 'options' | 'controls' | 'confirm' | 'mode' | 'credits' | 'news' | 'about';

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
      #menu .panel { width: min(520px, 92vw); box-sizing: border-box; background: rgb(30 28 24 / 88%); border: 2px solid #5a4e3a; padding: 14px 18px; }
      #menu .panel.wide { width: min(800px, 94vw); }
      #menu .panel h2 { margin: 0 0 10px; font-size: 14px; letter-spacing: 3px; color: #d8b23a; font-weight: bold; }
      #menu .item { display: flex; justify-content: space-between; gap: 24px; padding: 5px 10px; cursor: pointer; font-size: 16px; }
      #menu .item.sel { background: #e9e3d2; color: #1e1c18; }
      #menu .item.off { color: #6e6658; cursor: default; }
      #menu .item .val { color: #d8b23a; }
      #menu .item.sel .val { color: #7a2a24; }
      #menu .hint { min-height: 16px; margin-top: 8px; font-size: 12px; color: #a89e8a; }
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
  }

  private show(screen: Screen): void {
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
                ? 'O posto começa vazio e a verba é curta: você constrói, contrata e compra (a JC 20 guincho, na garagem).'
                : 'Em breve: a campanha ainda está sendo testada. Começa como auxiliar num posto pronto e depois monta um do zero.',
              act: () => this.hooks.fresh('campanha'),
            },
            {
              label: 'Modo livre',
              hint: 'O posto já pronto, com tudo dentro, a JC 20 e a JC 20 guincho no pátio da frente.',
              act: () => this.hooks.fresh('livre'),
            },
            { label: 'Voltar', act: () => this.show('title') },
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
    this.items.forEach((item, n) => {
      const row = document.createElement('div');
      row.className = `item${n === this.selected ? ' sel' : ''}${this.usable(n) ? '' : ' off'}`;
      const label = document.createElement('span');
      label.textContent = item.label;
      const value = document.createElement('span');
      value.className = 'val';
      value.textContent = item.step ? `◀ ${this.value(item.label)} ▶` : this.value(item.label);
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
      this.panel.appendChild(row);
    });
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = this.items[this.selected]?.hint ?? '';
    this.panel.appendChild(hint);
    this.footer.textContent = `${this.hooks.version} · ↑↓ escolhe · Enter confirma · ←→ ajusta · Esc volta`;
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
