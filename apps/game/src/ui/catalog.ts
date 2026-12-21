import { Base, DOOR_COST, ITEM_ORDER, ITEMS, ZONE_ORDER, ZONES, type ItemKind, type Zone } from '../game/base';

/**
 * The works catalogue (owner, 21/12): 2D and vector, with a 90s look, like a requisition form
 * on a clipboard. Three tabs: rooms, passages (corridors and doors) and equipment, each line
 * with a line-drawn icon, its size and its price. A click picks; the keys 1 to 9 too, Tab
 * changes the tab.
 */
type Tab = 'comodos' | 'passagens' | 'equipamentos';

const ICONS: Record<string, string> = {
  // 24×24 line drawings.
  alojamento: 'M3 18V8M3 14h18v4M3 10h6v4M21 18V12',
  refeitorio: 'M4 11h16M6 11v7M18 11v7M8 7v4M12 6v5M16 7v4',
  armas: 'M3 9h14l2-2h2v3h-4l-1 2H9l-1 3H5l1-3H3z',
  tiro: 'M12 3a9 9 0 1 0 .01 0M12 7a5 5 0 1 0 .01 0M12 11a1 1 0 1 0 .01 0',
  patio: 'M3 4v16M21 4v16M3 8h18M3 16h18M6 12h4M14 12h4',
  garagem: 'M3 20V9l9-5 9 5v11M6 20v-7h12v7M6 16h12',
  oficina: 'M14 4a4 4 0 0 0-5 5L3 15l3 3 6-6a4 4 0 0 0 5-5l-2 2-2-1-1-2z',
  bomba: 'M5 20V5h8v15M5 10h8M13 8h3l2 3v6a1 1 0 0 0 2 0V9',
  corredor: 'M4 3v18M20 3v18M8 7h8M8 12h8M8 17h8',
  porta: 'M5 21V3h12v18M5 21h14M14 12h.01',
  beliche: 'M4 4v17M20 4v17M4 9h16M4 16h16M6 7h3M6 14h3',
  armario: 'M4 3h16v18H4zM12 3v18M10 11v2M14 11v2',
  mesa: 'M3 10h18M5 10l-1 8M19 10l1 8M8 14h8',
  fogao: 'M4 6h16v14H4zM4 10h16M8 8h.01M12 8h.01M16 8h.01M8 13h8v5H8z',
  geladeira: 'M6 3h12v18H6zM6 9h12M9 5v2M9 12v3',
  balcao: 'M3 10h18v9H3zM3 13h18M8 6h8v4',
  rackEscopeta: 'M5 3h14v18H5zM8 6v12M12 6v12M16 6v12',
  rackSubmetralhadora: 'M5 3h14v18H5zM8 8v6M12 8v6M16 8v6M7 14h10',
  rackFuzil: 'M5 3h14v18H5zM8 5v14M12 5v14M16 5v14M7 11h2M11 11h2M15 11h2',
  raia: 'M3 12h14M17 7v10M20 9a3 3 0 1 0 .01 0M5 9v6',
  vagaReserva: 'M4 4v16M20 4v16M8 9h8l1 4v4H7v-4zM9 17v1M15 17v1',
  elevador: 'M5 21V5M19 21V5M5 12h14M8 9h8l1-2H7z',
  bancada: 'M3 11h18v3H3zM5 14v6M19 14v6M7 7h4v4M14 8h3v3',
};

function icon(name: string): string {
  return `<svg viewBox="0 0 24 24" width="26" height="26"><path d="${ICONS[name] ?? ''}" fill="none" stroke="#2b2620" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

const STYLE = `
#catalog { display:none; position:fixed; top:12px; left:12px; width:430px; max-height:calc(100vh - 190px); overflow:auto;
  background:#efe6cf; color:#2b2620; font:13px 'Courier New',monospace; border:2px solid #2b2620;
  box-shadow:6px 6px 0 rgb(0 0 0 / 35%); user-select:none; z-index:6 }
#catalog .clip { height:14px; margin:-2px auto 0; width:120px; background:#9a9a96; border:2px solid #2b2620; border-top:none; border-radius:0 0 8px 8px }
#catalog .head { padding:6px 12px 4px; border-bottom:2px solid #2b2620 }
#catalog .head b { font-size:15px; letter-spacing:1px }
#catalog .head .stamp { float:right; color:#a8281e; border:2px solid #a8281e; padding:0 5px; transform:rotate(-4deg); font-weight:bold }
#catalog .tabs { display:flex; border-bottom:2px solid #2b2620 }
#catalog .tabs div { flex:1; text-align:center; padding:4px 0; cursor:pointer; border-right:1px solid #2b2620 }
#catalog .tabs div:last-child { border-right:none }
#catalog .tabs .on { background:#2b2620; color:#efe6cf; font-weight:bold }
#catalog .row { display:flex; gap:8px; align-items:center; padding:3px 10px; cursor:pointer; border-bottom:1px dashed #b8ab8c }
#catalog .row:hover { background:#e4d8b8 }
#catalog .row.on { background:#d8c89a; outline:2px solid #2b2620; outline-offset:-2px }
#catalog .row.off { opacity:.45 }
#catalog .row .n { width:14px; font-weight:bold }
#catalog .row .t { flex:1; line-height:1.25 }
#catalog .row .t i { display:block; font-style:normal; font-size:11px; color:#5a5040 }
#catalog .row .c { text-align:right; white-space:nowrap }
#catalog .group { padding:4px 10px 2px; font-weight:bold; font-size:11px; letter-spacing:1px; background:#e4d8b8; border-bottom:1px solid #2b2620 }
#catalog .foot { padding:6px 12px; font-size:11px; line-height:1.5; border-top:2px solid #2b2620 }
#catalog .foot .warn { color:#a8281e }
`;

export class Catalog {
  private readonly element: HTMLDivElement;
  private tab: Tab = 'comodos';
  /** What the keys 1 to 9 pick in the tab shown. */
  private picks: (() => void)[] = [];

  constructor(private readonly base: Base) {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.element = document.createElement('div');
    this.element.id = 'catalog';
    document.body.appendChild(this.element);
    this.element.addEventListener('mousedown', (event) => event.stopPropagation());
    this.element.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-pick],[data-tab]');
      if (!target) return;
      if (target.dataset.tab) this.tab = target.dataset.tab as Tab;
      if (target.dataset.pick) this.picks[Number(target.dataset.pick)]?.();
      this.render();
    });
  }

  /** Keys while the works are open: true when taken. */
  key(code: string): boolean {
    if (code === 'Tab') {
      const tabs: Tab[] = ['comodos', 'passagens', 'equipamentos'];
      this.tab = tabs[(tabs.indexOf(this.tab) + 1) % tabs.length]!;
      this.render();
      return true;
    }
    const digit = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'].indexOf(code);
    if (digit >= 0 && this.picks[digit]) {
      this.picks[digit]!();
      this.render();
      return true;
    }
    return false;
  }

  render(): void {
    const base = this.base;
    this.element.style.display = base.building ? 'block' : 'none';
    if (!base.building) return;
    this.picks = [];
    const rows: string[] = [];
    const row = (on: boolean, afford: boolean, name: string, title: string, what: string, cost: string, pick: () => void): void => {
      const n = this.picks.length;
      this.picks.push(pick);
      rows.push(
        `<div class="row${on ? ' on' : ''}${afford ? '' : ' off'}" data-pick="${n}"><span class="n">${n < 9 ? n + 1 : ''}</span>${icon(name)}<span class="t">${title}<i>${what}</i></span><span class="c">${cost}</span></div>`,
      );
    };
    const zoneRow = (zone: Zone): void => {
      const spec = ZONES[zone];
      row(base.tool === 'room' && base.choice === zone, base.budget >= spec.perCell * spec.min[0] * spec.min[1], zone, spec.name, `${spec.what} · mín. ${spec.min[0]}×${spec.min[1]}`, `Cr$ ${spec.perCell}/q`, () => {
        base.tool = 'room';
        base.choice = zone;
      });
    };
    if (this.tab === 'comodos') for (const zone of ZONE_ORDER) if (zone !== 'corredor') zoneRow(zone);
    if (this.tab === 'passagens') {
      zoneRow('corredor');
      row(base.tool === 'door', base.budget >= DOOR_COST, 'porta', 'Porta', 'clique numa parede; cômodo sem porta não funciona', `Cr$ ${DOOR_COST}`, () => {
        base.tool = 'door';
      });
    }
    if (this.tab === 'equipamentos') {
      let room = '';
      for (const kind of ITEM_ORDER as ItemKind[]) {
        const spec = ITEMS[kind];
        if (spec.room !== room) {
          room = spec.room;
          rows.push(`<div class="group">${ZONES[spec.room].name.toUpperCase()}${base.has(spec.room) ? '' : ' (não construído)'}</div>`);
        }
        row(base.tool === 'item' && base.item === kind, base.budget >= spec.cost && base.has(spec.room), kind, spec.name, `${spec.what} · ${spec.w}×${spec.d}`, `Cr$ ${spec.cost}`, () => {
          base.tool = 'item';
          base.item = kind;
        });
      }
    }
    const tabs = (['comodos', 'passagens', 'equipamentos'] as Tab[])
      .map((tab) => `<div data-tab="${tab}" class="${tab === this.tab ? 'on' : ''}">${{ comodos: 'Cômodos', passagens: 'Passagens', equipamentos: 'Equipamentos' }[tab]}</div>`)
      .join('');
    const needs = base.needs();
    const how =
      base.tool === 'room'
        ? 'arraste no terreno para marcar o cômodo'
        : base.tool === 'door'
          ? 'clique na parede onde vai a porta'
          : 'clique dentro do cômodo · R gira';
    this.element.innerHTML =
      `<div class="clip"></div><div class="head"><span class="stamp">PRB</span><b>REQUISIÇÃO DE OBRAS</b><br>Verba: Cr$ ${base.budget} mil${base.dragging ? ` · marcando ${base.dragging}` : ''}</div>` +
      `<div class="tabs">${tabs}</div>${rows.join('')}` +
      `<div class="foot">${how} · botão direito desfaz (volta metade) · Tab troca a aba · O ou ESC fecha` +
      (needs.length ? `<br><span class="warn">Pendências: ${needs.slice(0, 4).join(' · ')}${needs.length > 4 ? ' …' : ''}</span>` : '') +
      `</div>`;
  }
}
