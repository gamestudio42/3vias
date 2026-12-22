/**
 * The end-of-shift report (GDD, "Loop principal"; owner, 21/12: day and night are both
 * playable shifts). A 2D paper form like the works catalogue: what the shift did, the money in
 * and out, and the three reputations, each with how far it moved. The game waits under it.
 */
export interface ShiftSummary {
  title: string;
  date: string;
  rows: [string, string][];
  /** Name, value 0..100 and the change this shift. */
  reputations: [string, number, number][];
  notes: string[];
  next: string;
  /** A second way on (in the campaign's first act: home for the night). */
  other?: { label: string; act: () => void };
}

const STYLE = `
#report { display:none; position:fixed; inset:0; background:rgb(10 10 8 / 55%); z-index:8; align-items:center; justify-content:center }
#report .sheet { width:520px; max-height:calc(100vh - 60px); overflow:auto; background:#efe6cf; color:#2b2620;
  font:13px 'Courier New',monospace; border:2px solid #2b2620; box-shadow:8px 8px 0 rgb(0 0 0 / 40%) }
#report .clip { height:16px; margin:-2px auto 0; width:140px; background:#9a9a96; border:2px solid #2b2620; border-top:none; border-radius:0 0 9px 9px }
#report .head { padding:8px 16px 6px; border-bottom:2px solid #2b2620 }
#report .head b { font-size:16px; letter-spacing:1px }
#report .head .stamp { float:right; color:#a8281e; border:2px solid #a8281e; padding:0 6px; transform:rotate(-5deg); font-weight:bold }
#report table { width:100%; border-collapse:collapse }
#report td { padding:3px 16px; border-bottom:1px dashed #b8ab8c }
#report td:last-child { text-align:right; font-weight:bold }
#report .rep { padding:6px 16px; border-top:2px solid #2b2620 }
#report .bar { display:flex; align-items:center; gap:8px; margin:3px 0 }
#report .bar span:first-child { width:150px }
#report .bar svg { flex:1 }
#report .up { color:#2f6a2a } #report .down { color:#a8281e }
#report .notes { padding:4px 16px 8px; font-size:12px }
#report button { display:block; margin:6px auto 14px; padding:6px 18px; font:bold 13px 'Courier New',monospace;
  background:#2b2620; color:#efe6cf; border:2px solid #2b2620; cursor:pointer }
#report button:hover { background:#4a4236 }
`;

export class ShiftReport {
  private readonly element: HTMLDivElement;
  private done: (() => void) | null = null;
  private other: (() => void) | null = null;

  constructor() {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.element = document.createElement('div');
    this.element.id = 'report';
    document.body.appendChild(this.element);
    this.element.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest('button');
      if (button) this.close(button.dataset.other !== undefined);
    });
    window.addEventListener(
      'keydown',
      (event) => {
        if (!this.open) return;
        event.stopImmediatePropagation();
        if (event.code === 'Enter' || event.code === 'Space') this.close();
        else if (event.code === 'KeyC' && this.other) this.close(true);
      },
      { capture: true },
    );
  }

  get open(): boolean {
    return this.done !== null;
  }

  show(summary: ShiftSummary, done: () => void): void {
    this.done = done;
    this.other = summary.other?.act ?? null;
    const bar = ([name, value, change]: [string, number, number]): string => {
      const width = Math.max(0, Math.min(100, value)) * 2;
      const sign = change > 0 ? `<span class="up">+${change}</span>` : change < 0 ? `<span class="down">${change}</span>` : '<span>0</span>';
      return `<div class="bar"><span>${name}</span><svg viewBox="0 0 200 12" height="12"><rect x="0.5" y="0.5" width="199" height="11" fill="none" stroke="#2b2620"/><rect x="2" y="2" width="${width - 4 > 0 ? width - 4 : 0}" height="8" fill="#2b2620"/></svg><span>${Math.round(value)} ${sign}</span></div>`;
    };
    this.element.innerHTML =
      `<div class="sheet"><div class="clip"></div>` +
      `<div class="head"><span class="stamp">PRB</span><b>${summary.title}</b><br>${summary.date}</div>` +
      `<table>${summary.rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>` +
      `<div class="rep"><b>REPUTAÇÃO</b>${summary.reputations.map(bar).join('')}</div>` +
      (summary.notes.length ? `<div class="notes">${summary.notes.map((n) => `· ${n}`).join('<br>')}</div>` : '') +
      `<button>${summary.next} (Enter)</button>` +
      (summary.other ? `<button data-other>${summary.other.label} (C)</button>` : '') +
      '</div>';
    this.element.style.display = 'flex';
  }

  private close(other = false): void {
    const done = other ? this.other : this.done;
    this.done = null;
    this.other = null;
    this.element.style.display = 'none';
    done?.();
  }
}
