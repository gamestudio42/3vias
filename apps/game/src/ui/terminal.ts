/**
 * The post's old PC (owner, 21/12: "fazer tudo na tela de um pc velho, num sistema precário"):
 * green phosphor text on a curved dark glass, numbered menus, screens that take their time
 * ("AGUARDE...") and now and then an error to call the data centre about. Only the display and
 * the keyboard live here; main.ts says what each screen holds.
 */

/** A key and what it does: "1".."9", "0", or a named key such as "Escape". */
export type Keys = Record<string, () => void>;

export interface Screen {
  lines: string[];
  keys?: Keys;
  /** A field being typed into: its label, and what to do with the text on Enter. */
  input?: { label: string; value?: string; max?: number; enter: (text: string) => void };
  /** The handwritten draft beside the keyboard, to copy from. */
  paper?: string[];
  /** A picture on the screen (the planning map), under the text. */
  picture?: HTMLCanvasElement;
  /** A 3x4 inside the box drawn at lines 3 to 8, columns 2 to 9 (a file), in phosphor green. */
  photo?: string;
}

const COLS = 64;

export class Terminal {
  private readonly root = document.createElement('div');
  private readonly glass = document.createElement('div');
  private readonly text = document.createElement('pre');
  private readonly picture = document.createElement('div');
  /** Laid over the text in the same font, so a photo sits in the box the text draws. */
  private readonly photo = document.createElement('div');
  private readonly paper = document.createElement('div');
  private screen: Screen | null = null;
  private typed = '';
  private busy = false;
  private blink = 0;
  open = false;

  constructor(private readonly onClose: () => void) {
    this.root.style.cssText =
      'position:fixed;inset:0;background:rgba(10,9,8,0.92);display:none;align-items:center;justify-content:center;gap:28px;z-index:20';
    // The monitor: a beige case round a dark, slightly curved screen.
    const monitor = document.createElement('div');
    monitor.style.cssText = 'background:#cfc6ae;padding:26px 30px 44px;border-radius:14px;box-shadow:inset -6px -8px 0 #a89e84,0 10px 30px #000';
    this.glass.style.cssText =
      'position:relative;width:min(62vw,820px);height:min(64vh,560px);background:radial-gradient(ellipse at center,#0c1a0e 0%,#050a06 75%,#020302 100%);border-radius:22px/18px;overflow:hidden;box-shadow:inset 0 0 40px #000';
    this.text.style.cssText =
      'position:absolute;inset:18px 26px;margin:0;font:bold clamp(11px,1.45vw,17px)/1.25 "Courier New",monospace;color:#5dff7e;text-shadow:0 0 4px #2bd44f,0 0 9px #1a8a33;white-space:pre-wrap;overflow:hidden';
    this.picture.style.cssText = 'position:absolute;inset:60px 26px 54px;display:flex;align-items:center;justify-content:center;pointer-events:none';
    // Scanlines and a faint flicker.
    const lines = document.createElement('div');
    lines.style.cssText =
      'position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(to bottom,rgba(0,0,0,0) 0,rgba(0,0,0,0) 2px,rgba(0,0,0,0.28) 3px);mix-blend-mode:multiply';
    this.photo.style.cssText = this.text.style.cssText + ';color:transparent;text-shadow:none;pointer-events:none';
    this.glass.append(this.picture, this.text, this.photo, lines);
    const badge = document.createElement('div');
    badge.textContent = 'MICROTEC XT-286   ▮ ▮';
    badge.style.cssText = 'margin-top:12px;font:bold 11px monospace;color:#6e6650;letter-spacing:2px';
    monitor.append(this.glass, badge);
    // The draft: a sheet in ballpoint, a little crooked.
    this.paper.style.cssText =
      'width:min(24vw,300px);min-height:300px;background:#efe8d0;color:#1f2a6a;padding:18px 18px 22px;font:italic 15px/1.55 "Segoe Script","Comic Sans MS",cursive;transform:rotate(2.2deg);box-shadow:4px 6px 0 rgba(0,0,0,0.4);white-space:pre-wrap;display:none;background-image:repeating-linear-gradient(to bottom,transparent 0,transparent 22px,#b8c4dc 23px)';
    this.root.append(monitor, this.paper);
    document.body.appendChild(this.root);
    window.addEventListener('keydown', (event) => this.key(event), true);
    setInterval(() => {
      this.blink += 1;
      if (this.open && this.screen?.input) this.draw();
    }, 450);
  }

  show(screen: Screen): void {
    this.screen = screen;
    this.typed = screen.input?.value ?? '';
    this.picture.replaceChildren(...(screen.picture ? [screen.picture] : []));
    this.photo.replaceChildren();
    if (screen.photo) {
      // Grey on the phosphor: the green shows through the picture's light parts.
      const frame = document.createElement('div');
      frame.style.cssText = 'position:absolute;top:5.4em;left:2ch;width:8ch;height:5.6em;background:#5dff7e;opacity:0.85;box-shadow:0 0 9px #1a8a33';
      const image = document.createElement('img');
      image.src = screen.photo;
      image.style.cssText = 'width:100%;height:100%;object-fit:cover;image-rendering:pixelated;filter:grayscale(1) contrast(1.25);mix-blend-mode:multiply;display:block';
      frame.append(image);
      this.photo.append(frame);
    }
    this.paper.style.display = screen.paper ? 'block' : 'none';
    this.paper.textContent = screen.paper?.join('\n') ?? '';
    this.draw();
  }

  /** Opens the machine: it boots, slowly. */
  start(first: () => void): void {
    this.open = true;
    this.root.style.display = 'flex';
    this.show({ lines: ['MICROTEC BIOS v2.04  (C) 1988', '', 'MEMORIA ........ 640K OK', 'DISCO C: ........ 20 MB', '', 'CARREGANDO SISPRB 1.3 ...'] });
    this.wait(first, 1400, false);
  }

  close(): void {
    this.open = false;
    this.busy = false;
    this.root.style.display = 'none';
    this.onClose();
  }

  /** "AGUARDE...", then the next screen; one time in a dozen the system falls over first. */
  wait(then: () => void, ms = 500 + Math.random() * 900, canFail = true): void {
    this.busy = true;
    const before = this.text.textContent ?? '';
    this.text.textContent = `${before}\n\nAGUARDE...`;
    window.setTimeout(() => {
      if (!this.open) return;
      this.busy = false;
      if (canFail && Math.random() < 1 / 12) {
        // Esc goes back where it was before the error.
        const back = this.screen?.keys?.Escape;
        this.show({
          lines: ['', '', '   *** ERRO 0x2F - CONTATE O CPD ***', '', '   Falha de leitura no setor 0413.', '', '   ENTER tenta de novo     ESC volta'],
          keys: { Enter: () => this.wait(then, 700, false), ...(back ? { Escape: back } : {}) },
        });
        return;
      }
      then();
    }, ms);
  }

  private draw(): void {
    const screen = this.screen;
    if (!screen) return;
    const head = 'SISPRB 1.3 ' + '─'.repeat(COLS - 24) + ' POSTO PRB';
    const out = [head, '', ...screen.lines];
    if (screen.input) {
      const cursor = this.blink % 2 ? '█' : ' ';
      out.push('', `${screen.input.label}: ${this.typed}${cursor}`);
    }
    this.text.textContent = out.join('\n');
  }

  private key(event: KeyboardEvent): void {
    if (!this.open) return;
    // The game sees none of this while the PC is on.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (this.busy || !this.screen) return;
    const screen = this.screen;
    if (event.code === 'Escape') {
      const back = screen.keys?.Escape;
      if (back) back();
      else this.close();
      return;
    }
    if (screen.input) {
      const input = screen.input;
      if (event.code === 'Enter') return input.enter(this.typed.trim());
      if (event.code === 'Backspace') this.typed = this.typed.slice(0, -1);
      else if (event.key.length === 1 && this.typed.length < (input.max ?? 24)) this.typed += event.key.toUpperCase();
      this.draw();
      return;
    }
    const name = /^Digit(\d)$/.exec(event.code)?.[1] ?? /^Numpad(\d)$/.exec(event.code)?.[1] ?? (event.code === 'NumpadEnter' ? 'Enter' : event.code);
    screen.keys?.[name]?.();
  }
}
