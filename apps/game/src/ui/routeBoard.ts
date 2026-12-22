/**
 * The way to the call as a column of road signs down the right of the screen (owner, 21/12:
 * "chegar no local da ocorrência está difícil... as placas aparecendo na sequência ali do lado
 * direito, ou só as próximas que vão descendo e sumindo conforme vamos virando"). Green signs
 * like the ones on the road: the next turn on top, the ones after it below, the call itself
 * last. A turn left behind slides off and fades; a new one slides in.
 */

export interface RouteSign {
  /** Stays the same while the sign is on the board (the junction, or "call"). */
  key: string;
  arrow: '←' | '→' | '↑' | '↻' | '⟲';
  title: string;
  sub: string;
  metres: number;
  /** The call itself, or "turn round": drawn in the PRB's colours instead of road green. */
  tone?: 'call' | 'warn';
}

/** At most this many signs at once: the next turns, then the call. */
const SHOWN = 4;

function distance(metres: number): string {
  if (metres < 1000) return `${Math.max(0, Math.round(metres / 50) * 50)} m`;
  return `${(metres / 1000).toFixed(1).replace('.', ',')} km`;
}

export class RouteBoard {
  private readonly root: HTMLDivElement;
  private readonly cards = new Map<string, { el: HTMLDivElement; metres: HTMLSpanElement }>();

  constructor() {
    const style = document.createElement('style');
    style.textContent = `
      #route-board { position: fixed; right: 14px; top: 76px; z-index: 6; display: flex; flex-direction: column;
        gap: 8px; width: 210px; pointer-events: none; font-family: 'Arial Narrow', Arial, sans-serif; }
      #route-board .sign { display: grid; grid-template-columns: 40px 1fr; align-items: center; gap: 6px;
        padding: 6px 8px; border: 2px solid #f2efe6; border-radius: 5px; background: #1d6a3a; color: #f2efe6;
        box-shadow: 0 2px 0 #0b2a17, 0 4px 10px rgb(0 0 0 / 35%);
        transition: transform 0.45s ease, opacity 0.45s ease, max-height 0.45s ease, margin 0.45s ease;
        max-height: 80px; overflow: hidden; }
      #route-board .sign.call { background: #22305a; border-color: #f2c230; }
      #route-board .sign.warn { background: #f2c230; color: #1e1c18; border-color: #1e1c18; }
      #route-board .sign.next { transform: scale(1.04); }
      #route-board .sign.later { opacity: 0.78; transform: scale(0.94); }
      #route-board .sign.in { transform: translateY(-14px); opacity: 0; }
      #route-board .sign.gone { transform: translateX(60px); opacity: 0; max-height: 0; margin-bottom: -8px; padding-top: 0; padding-bottom: 0; }
      #route-board .arrow { font: bold 30px/1 Arial, sans-serif; text-align: center; }
      #route-board .title { font-weight: bold; font-size: 15px; letter-spacing: 0.5px; text-transform: uppercase; }
      #route-board .sub { font-size: 12px; opacity: 0.9; }
      #route-board .metres { display: block; margin-top: 2px; font: bold 13px 'Courier New', monospace; }
    `;
    document.head.appendChild(style);
    this.root = document.createElement('div');
    this.root.id = 'route-board';
    document.body.appendChild(this.root);
  }

  /** The signs to show now, the next first; an empty list clears the board. */
  show(signs: RouteSign[]): void {
    const wanted = signs.slice(0, SHOWN);
    const keys = new Set(wanted.map((sign) => sign.key));
    for (const [key, card] of this.cards) {
      if (keys.has(key)) continue;
      this.cards.delete(key);
      card.el.classList.add('gone');
      setTimeout(() => card.el.remove(), 500);
    }
    wanted.forEach((sign, n) => {
      let card = this.cards.get(sign.key);
      if (!card) {
        const el = document.createElement('div');
        el.className = 'sign in';
        const arrow = document.createElement('div');
        arrow.className = 'arrow';
        const text = document.createElement('div');
        const title = document.createElement('div');
        title.className = 'title';
        const sub = document.createElement('div');
        sub.className = 'sub';
        const metres = document.createElement('span');
        metres.className = 'metres';
        text.append(title, sub, metres);
        el.append(arrow, text);
        arrow.textContent = sign.arrow;
        title.textContent = sign.title;
        sub.textContent = sign.sub;
        this.root.appendChild(el);
        card = { el, metres };
        this.cards.set(sign.key, card);
        // Laid out once as it comes in, then let go: the transition slides it into place.
        void el.offsetWidth;
        el.classList.remove('in');
      }
      card.el.classList.toggle('call', sign.tone === 'call');
      card.el.classList.toggle('warn', sign.tone === 'warn');
      card.el.classList.toggle('next', n === 0);
      card.el.classList.toggle('later', n > 0);
      card.el.style.order = String(n);
      card.metres.textContent = distance(sign.metres);
    });
  }
}
