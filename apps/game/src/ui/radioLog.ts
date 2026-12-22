/**
 * The radio, in the top left corner (owner, 22/12): the call in hand, the last things said, each
 * fading out as it gets old, and under them whoever is talking now (ui/talk.ts draws that into
 * `slot`). Dark and green like the radio's display, so it is never taken for the captain's
 * clipboard, which has the corner first: the radio goes under it, or beside it when the screen is short.
 */
interface Entry {
  element: HTMLDivElement;
  age: number;
}

/** Lines kept, seconds each one stays, and the last seconds of those spent fading. */
const KEPT = 4;
const STAYS = 24;
const FADES = 5;
/** Px: the margins, the panel's width, and the height worth going under the clipboard for. */
const EDGE = 14;
const GAP = 12;
const WIDTH = 310;
const ROOM = 210;

const STYLE = `
#radio { display:none; position:fixed; box-sizing:border-box; padding:6px 10px 8px; background:rgb(14 20 15 / 84%); color:#dfe8d8; font:12px/1.4 'Courier New',monospace;
  border:2px solid #0c0b0a; border-left:4px solid #4fae62; z-index:21; pointer-events:none; overflow:hidden }
#radio .top { font-size:10px; font-weight:bold; letter-spacing:2px; color:#7dff9a }
#radio .call { margin-top:4px; padding:3px 6px; background:#6e1c16; color:#ffe9d8; font-weight:bold }
#radio .call:empty { display:none }
#radio .line { margin-top:5px }
#radio .line b { color:#7dff9a }
#radio .slot { margin-top:7px }
#radio .slot:empty { display:none }
#radio.desk { left:50% !important; top:auto !important; bottom:12px; width:min(480px,94vw) !important; transform:translateX(-50%) }
#radio.desk .call, #radio.desk .lines { display:none }
`;

export class RadioLog {
  private readonly root = document.createElement("div");
  private readonly call = document.createElement("div");
  private readonly lines = document.createElement("div");
  /** Where the one talking now is drawn. */
  readonly slot = document.createElement("div");
  private entries: Entry[] = [];

  constructor() {
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.root.id = "radio";
    const top = document.createElement("div");
    top.className = "top";
    top.textContent = "RÁDIO";
    this.call.className = "call";
    this.lines.className = "lines";
    this.slot.className = "slot";
    this.root.append(top, this.call, this.lines, this.slot);
    document.body.appendChild(this.root);
  }

  add(who: string, text: string): void {
    const element = document.createElement("div");
    element.className = "line";
    if (who) {
      const name = document.createElement("b");
      name.textContent = `${who}: `;
      element.append(name);
    }
    element.append(text);
    this.lines.append(element);
    this.entries.push({ element, age: 0 });
    while (this.entries.length > KEPT) this.entries.shift()!.element.remove();
  }

  clear(): void {
    for (const { element } of this.entries) element.remove();
    this.entries = [];
  }

  /** The old ones go. Not called while the game is paused, so nothing is missed behind a menu. */
  update(dt: number): void {
    for (const entry of this.entries) {
      entry.age += dt;
      entry.element.style.opacity = String(
        Math.min(1, Math.max(0, (STAYS - entry.age) / FADES)),
      );
    }
    while (this.entries.length && this.entries[0]!.age >= STAYS)
      this.entries.shift()!.element.remove();
  }

  /**
   * `call`: the call in hand, or ''. `talking`: somebody is on the air. `corner`: what else may be
   * in the top left corner; `floor`: how far down the screen is free, px. `desk`: at the old PC only
   * who is talking shows, at the foot of the screen, off the PC's list.
   */
  draw(
    shown: boolean,
    call: string,
    talking: boolean,
    corner: Element[],
    floor: number,
    desk: boolean,
  ): void {
    const on =
      shown && (talking || (!desk && (!!call || this.entries.length > 0)));
    this.root.classList.toggle("desk", desk);
    this.root.style.display = on ? "block" : "none";
    if (!on) return;
    if (this.call.textContent !== call) this.call.textContent = call;
    const taken = corner
      .map((one) => one.getBoundingClientRect())
      .filter((rect) => rect.width > 0);
    const under = Math.max(EDGE, ...taken.map((rect) => rect.bottom + GAP));
    const beside = floor - under < ROOM;
    const left = beside
      ? Math.max(EDGE, ...taken.map((rect) => rect.right + GAP))
      : EDGE;
    const top = beside ? EDGE : under;
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
    this.root.style.width = `${Math.min(WIDTH, innerWidth - left - EDGE)}px`;
    // Short of room, the oldest give way first.
    for (const { element } of this.entries) element.style.display = "";
    for (const { element } of this.entries) {
      if (top + this.root.offsetHeight <= floor) break;
      element.style.display = "none";
    }
  }
}
