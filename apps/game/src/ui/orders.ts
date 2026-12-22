import type { Act1 } from '../game/act1';

/** What the clipboard holds: a heading, a line under it, and the orders, each with its keys. */
export interface Sheet {
  title: string;
  under: string;
  lines: { text: string; state: 'done' | 'now' | 'next'; hint?: string }[];
}
export function daySheet(act: Act1, day: number, closing: string): Sheet {
  return {
    title: `ORDEM DO DIA ${day}`,
    under: act.day.title,
    lines: [
      ...act.day.orders.map((order, n) => ({ text: order.text, hint: order.hint, state: n < act.step ? ('done' as const) : n > act.step ? ('next' as const) : ('now' as const) })),
      ...(closing ? [{ text: closing, state: 'now' as const }] : []),
    ],
  };
}

/**
 * The captain's orders for the day on a clipboard, top left (GDD: "Briefing"): done ones struck
 * out, the one in hand with its keys. It stays over the old PC, where some orders are carried out.
 */
const STYLE = `
#orders { display:none; position:fixed; left:14px; top:14px; width:236px; box-sizing:border-box; padding:16px 12px 10px; background:#efe6cf; color:#2b2620;
  font:12px/1.4 'Courier New',monospace; border:2px solid #2b2620; box-shadow:4px 4px 0 rgb(0 0 0 / 35%); pointer-events:none; z-index:21 }
#orders::before { content:''; position:absolute; top:-6px; left:50%; width:70px; height:12px; transform:translateX(-50%); background:#9a9a96; border:2px solid #2b2620; border-radius:3px }
#orders b { display:block; margin-bottom:5px; letter-spacing:1px }
#orders p { margin:4px 0; padding-left:18px; text-indent:-18px }
#orders .done { color:#7d745f; text-decoration:line-through }
#orders .next { color:#7d745f }
#orders .hint { display:block; text-indent:0; color:#a8281e; font-weight:bold }
`;

export class OrdersPanel {
  private readonly element = document.createElement('div');
  private shown = '';

  constructor() {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.element.id = 'orders';
    document.body.appendChild(this.element);
  }

  render(sheet: Sheet | null): void {
    const html = sheet
      ? `<b>${sheet.title}</b>${sheet.under}` +
        sheet.lines
          .map(({ text, state, hint }) => {
            if (state === 'done') return `<p class="done">✓ ${text}</p>`;
            if (state === 'next') return `<p class="next">· ${text}</p>`;
            return `<p>► ${text}${hint ? `<span class="hint">${hint}</span>` : ''}</p>`;
          })
          .join('')
      : '';
    if (html === this.shown) return;
    this.shown = html;
    this.element.innerHTML = html;
    this.element.style.display = html ? 'block' : 'none';
  }
}
