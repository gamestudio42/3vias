/**
 * The steel filing cabinet in the sergeant's room (owner, 21/12): a cardboard folder for each
 * officer and each member of staff, with the typed file, a stapled 3x4 photo, rubber stamps
 * and the warnings written in by hand. The PC is for the day's running; the paper is the mood.
 */

export interface Sheet {
  name: string;
  role: string;
  police: boolean;
  age: number;
  years: number;
  /** 1-10, police only. */
  skills: [string, number][];
  /** What they have signed for, police only. */
  gear?: string;
  /** Cr$ mil a month, staff only. */
  pay: number;
  habit: string;
  /** Handwritten, one per warning: the date and why. */
  warnings: string[];
  /** Pencilled in the margin. */
  remark: string;
  shirt: string;
  /** The 3x4, a picture of the person's own figure (main.ts renders it). */
  photo?: string;
  /** Picks the face in the photo. */
  seed: number;
}

const css = `
#fichario{position:fixed;inset:0;display:none;z-index:12;background:rgba(10,10,8,.72);font-family:'Courier New',monospace;color:#2a2620}
#fichario.open{display:flex;align-items:center;justify-content:center}
#fichario .drawer{background:#6e726c;border:3px solid #4a4e48;border-radius:4px;padding:18px 18px 22px;width:min(560px,92vw);box-shadow:0 10px 40px #000a}
#fichario .drawer h2{margin:0 0 10px;font:bold 13px 'Courier New',monospace;color:#e8e4d8;letter-spacing:1px}
#fichario .tabs{display:flex;flex-direction:column;gap:3px}
#fichario .tab{background:#d6b984;border:1px solid #a88a58;border-radius:3px 3px 0 0;padding:5px 10px;cursor:pointer;display:flex;justify-content:space-between;font-size:13px}
#fichario .tab:nth-child(odd){margin-left:24px}
#fichario .tab.on{background:#ecd5a0;outline:2px solid #f2c230}
#fichario .tab small{color:#6a5a3a}
#fichario .hint{margin-top:12px;color:#d8d4c8;font-size:11px}
#fichario .folder{position:relative;background:#d6b984;border:1px solid #a88a58;border-radius:4px;padding:16px;width:min(760px,94vw);box-shadow:0 10px 40px #000a;display:flex;gap:14px}
#fichario .flap{width:150px;flex:none;border-right:1px dashed #a88a58;padding-right:12px;font-size:12px;line-height:1.5}
#fichario .flap b{display:block;font-size:13px;margin-bottom:6px}
#fichario .paper{position:relative;flex:1;background:#f4efdf;padding:18px 20px 22px;box-shadow:1px 2px 0 #b8a880;font-size:13px;line-height:1.55;min-height:330px}
#fichario .paper h3{margin:0 0 2px;font-size:14px;letter-spacing:1px}
#fichario .paper .sub{font-size:11px;margin-bottom:12px;border-bottom:1px solid #2a2620;padding-bottom:4px}
#fichario .photo{position:absolute;right:18px;top:16px;width:72px;height:96px;border:1px solid #8a8070;background:#fff;padding:3px;box-sizing:border-box}
#fichario .photo canvas,#fichario .photo img{width:100%;height:100%;display:block;image-rendering:pixelated}
#fichario .staple{position:absolute;right:46px;top:12px;width:18px;height:3px;background:#9aa0a4;border:1px solid #6a6e68}
#fichario .row{white-space:pre}
#fichario .hand{font-family:'Segoe Print','Bradley Hand','Comic Sans MS',cursive;color:#1f3f9a;font-size:14px;line-height:1.35}
#fichario .pencil{font-family:'Segoe Print','Bradley Hand','Comic Sans MS',cursive;color:#6a6a6a;font-size:12px;position:absolute;left:20px;bottom:6px;transform:rotate(-1.5deg)}
#fichario .stamp{position:absolute;border:3px solid currentColor;border-radius:4px;padding:2px 8px;font:bold 15px 'Courier New',monospace;letter-spacing:2px;opacity:.72}
#fichario .hint2{position:absolute;left:16px;bottom:-26px;color:#d8d4c8;font-size:11px}
`;

export class Fichario {
  open = false;
  private readonly root = document.createElement('div');
  private sheets: Sheet[] = [];
  private pick = 0;
  /** null: the drawer of folders; a number: that folder open. */
  private reading: number | null = null;

  constructor() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    this.root.id = 'fichario';
    document.body.appendChild(this.root);
    this.root.addEventListener('click', (event) => {
      const tab = (event.target as HTMLElement).closest<HTMLElement>('[data-n]');
      if (tab) this.read(Number(tab.dataset.n));
    });
    window.addEventListener(
      'keydown',
      (event) => {
        if (!this.open) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        this.key(event.code, event.key);
      },
      true,
    );
  }

  show(sheets: Sheet[]): void {
    this.sheets = sheets;
    this.pick = Math.min(this.pick, Math.max(0, sheets.length - 1));
    this.reading = null;
    this.open = true;
    this.root.classList.add('open');
    this.draw();
  }

  close(): void {
    this.open = false;
    this.root.classList.remove('open');
  }

  private read(n: number): void {
    if (!this.sheets[n]) return;
    this.pick = n;
    this.reading = n;
    this.draw();
  }

  private key(code: string, key: string): void {
    const count = this.sheets.length;
    if (code === 'Escape' || key === '0') {
      if (this.reading === null) this.close();
      else {
        this.reading = null;
        this.draw();
      }
      return;
    }
    if (this.reading === null) {
      if (code === 'ArrowDown' || code === 'KeyS') this.pick = (this.pick + 1) % count;
      else if (code === 'ArrowUp' || code === 'KeyW') this.pick = (this.pick + count - 1) % count;
      else if (code === 'Enter' || code === 'KeyE' || code === 'Space') return this.read(this.pick);
      else if (/^[1-9]$/.test(key)) return this.read(Number(key) - 1);
      this.draw();
      return;
    }
    if (code === 'ArrowRight' || code === 'KeyD') this.read((this.reading + 1) % count);
    else if (code === 'ArrowLeft' || code === 'KeyA') this.read((this.reading + count - 1) % count);
    else if (code === 'KeyE') {
      this.reading = null;
      this.draw();
    }
  }

  private draw(): void {
    if (this.reading === null) {
      this.root.innerHTML = `<div class="drawer"><h2>ARQUIVO · PESSOAL DO POSTO</h2><div class="tabs">${this.sheets
        .map(
          (sheet, n) =>
            `<div class="tab${n === this.pick ? ' on' : ''}" data-n="${n}"><span>${n < 9 ? n + 1 + '. ' : ''}${sheet.name.toUpperCase()}</span><small>${sheet.police ? 'PRB' : 'CIVIL'}</small></div>`,
        )
        .join('')}</div><div class="hint">↑↓ escolhe · Enter ou número abre a pasta · Esc fecha a gaveta</div></div>`;
      return;
    }
    const sheet = this.sheets[this.reading]!;
    const bar = (value: number): string => '■'.repeat(value) + '□'.repeat(10 - value);
    const rows = [
      `NOME .......... ${sheet.name.toUpperCase()}`,
      `FUNÇÃO ........ ${sheet.role}`,
      `VÍNCULO ....... ${sheet.police ? 'POLÍCIA RODOVIÁRIA BRASILEIRA' : 'CIVIL · FOLHA DO POSTO'}`,
      `IDADE ......... ${sheet.age} ANOS`,
      `TEMPO DE CASA . ${sheet.years} ANO${sheet.years > 1 ? 'S' : ''}`,
      ...(sheet.police ? [...sheet.skills.map(([name, level]) => `${name} ${'.'.repeat(14 - name.length)} ${bar(Math.floor(level))}`), ...(sheet.gear ? [`EQUIPAMENTO ... ${sheet.gear.toUpperCase()}`] : [])] : [`SALÁRIO ....... Cr$ ${sheet.pay} MIL/MÊS`]),
      `VÍCIOS ........ ${sheet.habit}`,
    ];
    const tilt = ((sheet.seed % 7) - 3) * 2;
    this.root.innerHTML = `<div class="folder">
      <div class="flap"><b>PRB · POSTO</b>PASTA Nº ${String(100 + (sheet.seed % 900)).padStart(4, '0')}<br>${sheet.police ? 'EFETIVO' : 'CONTRATADO'}<br><br><span class="hand">${sheet.name}</span></div>
      <div class="paper">
        <div class="staple"></div>
        <div class="photo">${sheet.photo ? `<img src="${sheet.photo}" alt="">` : '<canvas width="60" height="80"></canvas>'}</div>
        <h3>FICHA FUNCIONAL</h3>
        <div class="sub">POLÍCIA RODOVIÁRIA BRASILEIRA · SEÇÃO DE PESSOAL</div>
        ${rows.map((line) => `<div class="row">${line}</div>`).join('')}
        <div class="row" style="margin-top:10px">ADVERTÊNCIAS:</div>
        ${sheet.warnings.length ? sheet.warnings.map((line) => `<div class="hand">· ${line}</div>`).join('') : '<div class="hand">nada consta</div>'}
        <div class="stamp" style="color:#b8262a;right:22px;top:128px;transform:rotate(${tilt - 8}deg)">CONFERIDO</div>
        ${sheet.warnings.length > 1 ? `<div class="stamp" style="color:#b8262a;right:18px;top:186px;transform:rotate(${tilt + 6}deg)">SOB OBSERVAÇÃO</div>` : ''}
        <div class="stamp" style="color:#1f3f9a;right:26px;bottom:10px;transform:rotate(${-tilt - 4}deg);font-size:12px">ARQUIVO · PRB</div>
        <div class="pencil">${sheet.remark}</div>
      </div><div class="hint2">← → outra pasta · Esc volta à gaveta</div></div>`;
    const blank = this.root.querySelector<HTMLCanvasElement>('.photo canvas');
    if (blank) this.face(blank, sheet);
  }

  /** The 3x4: a grey backdrop, shoulders in the shirt, a face, hair, sometimes a moustache. */
  private face(canvas: HTMLCanvasElement, sheet: Sheet): void {
    const g = canvas.getContext('2d')!;
    const pick = (n: number, salt: number): number => Math.floor((((sheet.seed * (salt * 7919 + 13)) % 9973) / 9973) * n);
    const skins = ['#e8c4a0', '#d0a070', '#b07a4a', '#8a5a34', '#6a4024', '#f0d0b0'];
    const hairs = ['#1a1410', '#3a2a1a', '#5a4a3a', '#8a8a8a', '#2a1a10'];
    g.fillStyle = '#c8ccd0';
    g.fillRect(0, 0, 60, 80);
    g.fillStyle = sheet.shirt;
    g.beginPath();
    g.ellipse(30, 82, 28, 20, 0, Math.PI, 0);
    g.fill();
    const skin = skins[pick(skins.length, 1)]!;
    g.fillStyle = skin;
    g.fillRect(25, 50, 10, 10);
    g.beginPath();
    g.ellipse(30, 38, 13, 16, 0, 0, Math.PI * 2);
    g.fill();
    const hair = hairs[pick(hairs.length, 2)]!;
    g.fillStyle = hair;
    g.beginPath();
    g.ellipse(30, 27, 14, 8 + pick(4, 3), 0, Math.PI, 0);
    g.fill();
    g.fillStyle = '#1a1410';
    g.fillRect(24, 37, 3, 2);
    g.fillRect(33, 37, 3, 2);
    if (pick(3, 4) === 0) {
      g.fillStyle = hair;
      g.fillRect(25, 46, 10, 2);
    }
    g.fillStyle = '#7a4a3a';
    g.fillRect(27, 49, 6, 1);
  }
}
