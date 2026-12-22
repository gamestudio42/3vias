import { SKILLS, type Skills } from '../game/kit';

/**
 * The officers' equipment (game/kit.ts), on a table of the armoury: the crew on the left, the
 * officer's own figure turning in what they wear, five places to fill and the four skills. Choosing
 * and paying is main.ts's; here is only the drawing and the keys.
 */
export interface KitRow {
  slot: string;
  value: string;
  detail: string;
  /** What is left on the shelf, e.g. "2 no estoque". */
  shelf: string;
  /** "Comprar HT novo · Cr$ 30 mil", where the post can buy one. */
  buy?: string;
  /** Cannot be changed here and now. */
  fixed?: boolean;
}
export interface KitHost {
  crew(): { name: string; unit: string; photo: string; skills: Skills; gained: Skills }[];
  rows(officer: number): KitRow[];
  /** Next or previous thing in that place; says what happened. */
  change(officer: number, row: number, way: 1 | -1): string;
  buy(officer: number, row: number): string;
  budget(): number;
  /** Draws the officer from head to foot, turned by `angle`. */
  figure(canvas: HTMLCanvasElement, officer: number, angle: number): void;
}

const css = `
#kit{position:fixed;inset:0;display:none;z-index:12;background:rgba(10,10,8,.78);font-family:'Courier New',monospace;color:#ece6d8;align-items:center;justify-content:center}
#kit.open{display:flex}
#kit .table{background:#3c4238;border:3px solid #23271f;border-radius:4px;padding:16px;width:min(900px,95vw);max-height:94vh;overflow:auto;box-shadow:0 10px 40px #000a;display:grid;grid-template-columns:150px 200px 1fr;gap:14px}
#kit h2{grid-column:1/-1;margin:0;font-size:14px;letter-spacing:1px;display:flex;justify-content:space-between}
#kit .who{display:flex;gap:8px;align-items:center;padding:6px;margin-bottom:6px;background:#2c3129;border:2px solid transparent;cursor:pointer;font-size:12px}
#kit .who.on{border-color:#f2c230;background:#4a5144}
#kit .who img{width:36px;height:48px;image-rendering:pixelated}
#kit canvas{width:200px;height:300px;image-rendering:pixelated;background:#23271f}
#kit .row{display:grid;grid-template-columns:96px 1fr auto;gap:2px 10px;align-items:center;padding:6px 8px;margin-bottom:5px;background:#2c3129;border:2px solid transparent;cursor:pointer;font-size:13px}
#kit .row.on{border-color:#f2c230}
#kit .row.fixed .value{opacity:.75}
#kit .row.hit{animation:kit-hit .45s ease-out}
#kit .slot{color:#a9b09c;font-size:11px}
#kit .detail{grid-column:2/-1;color:#a9b09c;font-size:11px}
#kit .shelf{font-size:11px;color:#d6b984}
#kit button{font:bold 11px 'Courier New',monospace;background:#d6b984;color:#2a2620;border:0;padding:3px 7px;cursor:pointer}
#kit .skills{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:6px 18px}
#kit .skill{font-size:12px}
#kit .skill small{color:#a9b09c;font-size:10px}
.kit-bar{position:relative;height:9px;background:#15170f;margin:3px 0;overflow:hidden}
.kit-bar i{position:absolute;inset:0 auto 0 0;background:#8fbf5a;transition:width .6s cubic-bezier(.2,.9,.3,1.2)}
.kit-bar b{position:absolute;top:0;bottom:0;background:#f2c230;transition:left .6s,width .6s}
#kit .said{grid-column:1/-1;min-height:16px;font-size:12px;color:#f2c230}
#kit .hint{grid-column:1/-1;font-size:11px;color:#a9b09c}
@keyframes kit-hit{0%{transform:scale(1);background:#7d8a52}35%{transform:scale(1.03)}100%{transform:scale(1)}}
#growth{position:fixed;left:16px;bottom:236px;z-index:8;width:210px;padding:8px 10px;background:rgba(28,32,24,.88);border-left:4px solid #f2c230;font:12px 'Courier New',monospace;color:#ece6d8;opacity:0;transform:translateX(-30px);transition:opacity .25s,transform .35s cubic-bezier(.2,.9,.3,1.3);pointer-events:none}
#growth.on{opacity:1;transform:none}
#growth.up{animation:kit-up .7s ease-out}
@keyframes kit-up{0%{background:#f2c230}100%{background:rgba(28,32,24,.88)}}
#handset{position:fixed;right:28px;bottom:-340px;z-index:9;width:172px;background:#17191a;border:3px solid #0a0b0b;border-radius:10px 10px 6px 6px;padding:12px;font:12px 'Courier New',monospace;color:#cfe8b0;transition:bottom .3s cubic-bezier(.2,.9,.3,1.15);box-shadow:0 8px 26px #000a}
#handset.on{bottom:calc(22px + var(--foot,0px))}
#handset.old{background:#4a4c40;border-color:#2c2e26}
#handset:before{content:'';position:absolute;left:18px;top:-74px;width:9px;height:74px;background:#0a0b0b;border-radius:5px 5px 0 0}
#handset .screen{background:#26331f;padding:6px;margin-bottom:8px;min-height:44px}
#handset .bars{display:flex;gap:3px;align-items:flex-end;height:16px;margin-top:4px}
#handset .bars i{width:9px;background:#cfe8b0;opacity:.18}
#handset .bars i.lit{opacity:1}
#handset .bars i:nth-child(1){height:20%}#handset .bars i:nth-child(2){height:40%}#handset .bars i:nth-child(3){height:60%}#handset .bars i:nth-child(4){height:80%}#handset .bars i:nth-child(5){height:100%}
#handset button{display:block;width:100%;text-align:left;margin-top:4px;padding:5px 6px;font:bold 12px 'Courier New',monospace;background:#2e3230;color:#ece6d8;border:0;cursor:pointer}
`;
const style = document.createElement('style');
style.textContent = css;
document.head.append(style);

export class KitScreen {
  open = false;
  private readonly root = document.createElement('div');
  private officer = 0;
  private row = 0;
  private said = '';
  private hit = -1;
  /** The figure's turn, and a quick extra spin when something is put on. */
  private angle = 0;
  private spin = 0;

  constructor(private readonly host: KitHost) {
    this.root.id = 'kit';
    document.body.append(this.root);
    this.root.addEventListener('click', (event) => {
      const at = (event.target as HTMLElement).closest<HTMLElement>('[data-officer],[data-row],[data-buy]');
      if (!at) return;
      if (at.dataset.officer) this.turnTo(Number(at.dataset.officer));
      else if (at.dataset.buy) this.pay(Number(at.dataset.buy));
      else {
        this.row = Number(at.dataset.row);
        this.swap(1);
      }
    });
    window.addEventListener(
      'keydown',
      (event) => {
        if (!this.open) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat) return;
        this.key(event.code);
      },
      true,
    );
  }

  show(officer = 0): void {
    this.officer = officer;
    this.row = 1;
    this.said = '';
    this.open = true;
    this.root.classList.add('open');
    this.build();
  }

  close(): void {
    this.open = false;
    this.root.classList.remove('open');
  }

  /** Each frame while open: the figure turns. */
  update(dt: number): void {
    if (!this.open) return;
    this.spin *= Math.exp(-4 * dt);
    this.angle += (0.6 + this.spin) * dt;
    const canvas = this.root.querySelector('canvas');
    if (canvas) this.host.figure(canvas, this.officer, this.angle);
  }

  private key(code: string): void {
    const rows = this.host.rows(this.officer).length;
    const crew = this.host.crew().length;
    if (code === 'Escape' || code === 'Digit6') return this.close();
    if (code === 'ArrowDown' || code === 'KeyS') this.row = (this.row + 1) % rows;
    else if (code === 'ArrowUp' || code === 'KeyW') this.row = (this.row + rows - 1) % rows;
    else if (code === 'ArrowRight' || code === 'KeyD' || code === 'Enter' || code === 'Space') return this.swap(1);
    else if (code === 'ArrowLeft' || code === 'KeyA') return this.swap(-1);
    else if (code === 'Tab' || code === 'KeyE') return this.turnTo((this.officer + 1) % crew);
    else if (code === 'KeyQ') return this.turnTo((this.officer + crew - 1) % crew);
    else if (code === 'KeyC') return this.pay(this.row);
    else return;
    this.draw();
  }

  private turnTo(officer: number): void {
    this.officer = officer;
    this.said = '';
    this.spin = 5;
    this.draw();
  }

  private swap(way: 1 | -1): void {
    const before = this.host.rows(this.officer)[this.row]?.value;
    this.said = this.host.change(this.officer, this.row, way);
    if (this.host.rows(this.officer)[this.row]?.value !== before) {
      this.hit = this.row;
      this.spin = 9;
    }
    this.draw();
  }

  private pay(row: number): void {
    this.row = row;
    const before = this.host.budget();
    this.said = this.host.buy(this.officer, row);
    if (this.host.budget() !== before) this.hit = row;
    this.draw();
  }

  /** The frame and the skill bars stay in the page, so the bars run to their new length. */
  private build(): void {
    this.root.innerHTML = `<div class="table"><h2><span>EQUIPAMENTO DO EFETIVO</span><span class="budget"></span></h2>
      <div class="crew"></div><canvas width="100" height="150"></canvas><div class="rows"></div>
      <div class="skills">${SKILLS.map(({ name, from }) => `<div class="skill">${name} <span class="level"></span><div class="kit-bar"><i></i><b></b></div><small>${from}</small></div>`).join('')}</div>
      <div class="said"></div>
      <div class="hint">↑↓ lugar · ←→ troca o que vai nele · C compra · Q E troca de soldado · Esc fecha</div></div>`;
    this.draw();
  }

  private draw(): void {
    const crew = this.host.crew();
    const one = crew[this.officer]!;
    const part = (name: string): HTMLElement => this.root.querySelector<HTMLElement>(name)!;
    part('.budget').textContent = `VERBA Cr$ ${this.host.budget()} mil`;
    part('.crew').innerHTML = crew
      .map((officer, n) => `<div class="who${n === this.officer ? ' on' : ''}" data-officer="${n}"><img src="${officer.photo}" alt=""><span>${officer.name}<br>VTR ${officer.unit}</span></div>`)
      .join('');
    part('.rows').innerHTML = this.host
      .rows(this.officer)
      .map(
        (row, n) =>
          `<div class="row${n === this.row ? ' on' : ''}${row.fixed ? ' fixed' : ''}${n === this.hit ? ' hit' : ''}" data-row="${n}"><span class="slot">${row.slot}</span><b class="value">${row.value}</b><span class="shelf">${row.shelf}</span><span class="detail">${row.detail}${row.buy ? ` <button data-buy="${n}">${row.buy}</button>` : ''}</span></div>`,
      )
      .join('');
    this.hit = -1;
    this.root.querySelectorAll<HTMLElement>('.skill').forEach((element, n) => {
      const { id } = SKILLS[n]!;
      const level = one.skills[id];
      const gained = one.gained[id];
      element.querySelector('.level')!.textContent = `${level.toFixed(1).replace('.', ',')}${gained >= 0.05 ? ` (+${gained.toFixed(1).replace('.', ',')} no turno)` : ''}`;
      element.querySelector<HTMLElement>('i')!.style.width = `${level * 10}%`;
      const fresh = element.querySelector<HTMLElement>('b')!;
      fresh.style.left = `${(level - gained) * 10}%`;
      fresh.style.width = `${gained * 10}%`;
    });
    part('.said').textContent = this.said;
  }
}

/** The notice at the side when the player's officer gets better at something: the bar runs up. */
export class Growth {
  private readonly root = document.createElement('div');
  private left = 0;
  private shown = '';

  constructor() {
    this.root.id = 'growth';
    this.root.innerHTML = '<span></span><div class="kit-bar"><i></i></div>';
    document.body.append(this.root);
  }

  show(name: string, before: number, after: number): void {
    const bar = this.root.querySelector<HTMLElement>('i')!;
    // Another skill's bar starts from where this one was, not from the last one's length.
    if (this.shown !== name || this.left <= 0) {
      bar.style.transition = 'none';
      bar.style.width = `${before * 10}%`;
      void bar.offsetWidth;
      bar.style.transition = '';
    }
    this.shown = name;
    const level = Math.floor(after);
    const up = level > Math.floor(before);
    this.root.querySelector('span')!.textContent = up ? `${name} SUBIU PARA ${level}!` : `${name} ${after.toFixed(1).replace('.', ',')}`;
    bar.style.width = `${after * 10}%`;
    this.root.classList.add('on');
    this.root.classList.remove('up');
    if (up) {
      void this.root.offsetWidth;
      this.root.classList.add('up');
    }
    this.left = up ? 4 : 2.6;
  }

  update(dt: number): void {
    if (this.left <= 0) return;
    this.left -= dt;
    if (this.left <= 0) this.root.classList.remove('on', 'up');
  }
}

/** The handset in the officer's hand: who to call, and how well it hears the post. */
export class HandsetPanel {
  open = false;
  private readonly root = document.createElement('div');
  private time = 0;

  constructor(private readonly options: readonly [string, () => void][]) {
    this.root.id = 'handset';
    this.root.innerHTML = `<div class="screen"><span></span><div class="bars">${'<i></i>'.repeat(5)}</div></div>${options.map(([label], n) => `<button data-n="${n}">${n + 1} ${label}</button>`).join('')}`;
    document.body.append(this.root);
    this.root.addEventListener('click', (event) => {
      const n = (event.target as HTMLElement).dataset.n;
      if (n) this.press(Number(n));
    });
    window.addEventListener(
      'keydown',
      (event) => {
        if (!this.open) return;
        const digit = /^Digit([1-9])$/.exec(event.code);
        const n = digit ? Number(digit[1]) - 1 : -1;
        if (event.code !== 'Escape' && !this.options[n]) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat) return;
        if (event.code === 'Escape') this.close();
        else this.press(n);
      },
      true,
    );
  }

  private press(n: number): void {
    this.close();
    this.options[n]?.[1]();
  }

  show(): void {
    this.open = true;
    this.root.classList.add('on');
  }

  close(): void {
    this.open = false;
    this.root.classList.remove('on');
  }

  update(dt: number, name: string, old: boolean, strength: number): void {
    if (!this.open) return;
    this.time += dt;
    this.root.classList.toggle('old', old);
    this.root.querySelector('span')!.textContent = strength > 0 ? name : `${name}: SEM SINAL`;
    // The needle never sits still, the old one's least of all.
    const now = strength > 0 ? strength + Math.sin(this.time * 7) * Math.sin(this.time * 2.3) * (old ? 0.14 : 0.05) : 0;
    this.root.querySelectorAll('.bars i').forEach((bar, n) => bar.classList.toggle('lit', now * 5 > n + 0.1));
  }
}
