import type { VehicleKind } from './car';

/**
 * The papers of a stopped driver and what is wrong with them, and the panel where
 * the officer checks them and decides: release, write the ticket (the "auto de
 * infração", which must name exactly what is wrong) or take the "cafezinho".
 * Everything is fictional: names, cities and plates are made up here.
 */
export type Issue = 'expired' | 'unlicensed' | 'overdue' | 'plate' | 'category' | 'cargo' | 'drunk';

export const ISSUES: Record<Issue, string> = {
  expired: 'CNH vencida',
  unlicensed: 'Dirigir sem CNH',
  overdue: 'Licenciamento atrasado',
  plate: 'Placa não confere',
  category: 'Categoria da CNH errada',
  cargo: 'Carga não confere com a nota',
  drunk: 'Embriaguez ao volante',
};

/**
 * What the regulation asks besides the ticket (GDD § Blitz): the vehicle is held when it
 * cannot go on legally (licensing overdue, nobody fit to drive it, cargo without a matching
 * invoice), and the driver is arrested for a crime (a plate that does not match, drunk
 * driving over the limit), and then the vehicle stays too.
 */
const HOLD: Issue[] = ['overdue', 'unlicensed', 'cargo', 'drunk', 'plate'];
const ARREST: Issue[] = ['plate', 'drunk'];
/** The breathalyser's limit, in mg of alcohol per litre of breath (fictional rule). */
export const LIMIT = 0.3;

/** What a truck carries, and what the invoice can say instead. */
const GOODS = ['sacas de café', 'caixas de laranja', 'sacos de cimento', 'tábuas de pinho', 'caixas de cerveja', 'bobinas de arame', 'sacos de adubo', 'telhas de barro'];

/** The game's date, for now: the first year of the calendar (GDD § Sandbox). */
export const TODAY = { day: 14, month: 6, year: 1990 };

export interface Papers {
  name: string;
  /** null: no licence on them. */
  licence: { number: string; category: string; expires: { day: number; month: number; year: number } } | null;
  plate: string;
  city: string;
  model: string;
  year: number;
  /** The last year the vehicle was licensed. */
  licensed: number;
  /** The plate on the vehicle itself. */
  plateOnCar: string;
  issues: Issue[];
  /** A truck's invoice and what is on the bed; null for anything else. */
  cargo: { invoice: string; invoiceCount: number; seen: string; seenCount: number } | null;
  /** The breathalyser's reading, mg/L (shown only when the officer uses it). */
  breath: number;
  /** Chance of running from the order to stop. */
  flee: number;
  bribe: boolean;
  /** What the driver says when the officer comes to the window. */
  line: string;
}

const FIRST = ['João', 'Antônio', 'Francisco', 'Carlos', 'Paulo', 'Pedro', 'Luiz', 'Marcos', 'José', 'Sebastião', 'Maria', 'Ana', 'Rosângela', 'Cleusa', 'Valdir', 'Osvaldo', 'Edson', 'Nilton', 'Raimundo', 'Sueli'];
const LAST = ['da Silva', 'Pereira', 'Souza', 'Ferreira', 'Rodrigues', 'Almeida', 'Lima', 'Gomes', 'Ribeiro', 'Carvalho', 'Moreira', 'Barbosa', 'Teixeira', 'Nogueira', 'Pacheco', 'Siqueira'];
/** Made-up towns along the made-up highway. */
const CITIES = ['ALTO SERRANO', 'PORTO SECO', 'CAMPO ERMO', 'VALE DAS BRUMAS', 'SÃO TIBÚRCIO', 'PEDRA REDONDA', 'NOVA ESPERA', 'BARRA FUNDA DO SUL'];
const MODEL: Record<VehicleKind, string> = {
  patrol: 'utilitário',
  hatch: 'compacto',
  sedan: 'sedã',
  van: 'perua',
  suv: 'utilitário',
  dually: 'caminhonete',
  beetle: 'besouro',
  wagon: 'perua',
  notch: 'sedã',
  truck: 'caminhão',
  bus: 'ônibus',
  moto: 'motocicleta 125',
  policeMoto: 'motocicleta 750',
};
const NEEDS: Record<VehicleKind, string> = { patrol: 'B', hatch: 'B', sedan: 'B', van: 'B', suv: 'B', dually: 'B', beetle: 'B', wagon: 'B', notch: 'B', truck: 'C', bus: 'D', moto: 'A', policeMoto: 'A' };

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const digits = (count: number): string => Array.from({ length: count }, () => Math.floor(Math.random() * 10)).join('');
const letters = (count: number): string => Array.from({ length: count }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');
const plate = (): string => `${letters(3)}-${digits(4)}`;

const before = (a: { day: number; month: number; year: number }, b: typeof TODAY): boolean =>
  a.year !== b.year ? a.year < b.year : a.month !== b.month ? a.month < b.month : a.day < b.day;

export function makePapers(kind: VehicleKind): Papers {
  const issues: Issue[] = [];
  // About half the drivers are in order; the rest carry one problem, a few two.
  const roll = Math.random();
  const problems = roll < 0.5 ? 0 : roll < 0.88 ? 1 : 2;
  const wanted = new Set<Issue>();
  const possible: Issue[] = ['expired', 'unlicensed', 'overdue', 'plate', 'category', 'drunk'];
  if (kind === 'truck') possible.push('cargo', 'cargo');
  for (let tries = 0; wanted.size < problems && tries < 20; tries += 1) wanted.add(pick<Issue>(possible));
  if (wanted.has('unlicensed')) {
    wanted.delete('expired');
    wanted.delete('category');
  }
  // A motorcycle licence (A) cannot be the wrong category for a car in this check: keep it simple.
  const needs = NEEDS[kind];
  let licence: Papers['licence'] = null;
  if (!wanted.has('unlicensed')) {
    const expires = wanted.has('expired')
      ? { day: 1 + Math.floor(Math.random() * 28), month: 1 + Math.floor(Math.random() * 12), year: TODAY.year - 1 - Math.floor(Math.random() * 2) }
      : { day: 1 + Math.floor(Math.random() * 28), month: 1 + Math.floor(Math.random() * 12), year: TODAY.year + 1 + Math.floor(Math.random() * 4) };
    const lower = needs === 'D' ? 'C' : needs === 'C' ? 'B' : needs === 'B' ? 'A' : 'B';
    licence = { number: digits(9), category: wanted.has('category') ? lower : needs, expires };
    if (before(expires, TODAY)) wanted.add('expired');
  }
  const registered = plate();
  for (const issue of wanted) issues.push(issue);
  let cargo: Papers['cargo'] = null;
  if (kind === 'truck') {
    const invoice = pick(GOODS);
    const invoiceCount = 20 * (2 + Math.floor(Math.random() * 15));
    // Not matching: other goods, or many more than the invoice covers.
    const other = GOODS.filter((good) => good !== invoice);
    const swap = Math.random() < 0.5;
    cargo = wanted.has('cargo')
      ? { invoice, invoiceCount, seen: swap ? pick(other) : invoice, seenCount: swap ? invoiceCount : invoiceCount + 20 * (2 + Math.floor(Math.random() * 6)) }
      : { invoice, invoiceCount, seen: invoice, seenCount: invoiceCount };
  }
  // Over the limit when drunk; a little (or nothing) otherwise, some close to the line.
  const breath = wanted.has('drunk')
    ? Math.round((LIMIT + 0.04 + Math.random() * 0.6) * 100) / 100
    : Math.random() < 0.7
      ? 0
      : Math.round(Math.random() * (LIMIT - 0.02) * 100) / 100;
  const papers: Papers = {
    name: `${pick(FIRST)} ${pick(LAST)}`,
    licence,
    plate: registered,
    city: pick(CITIES),
    model: MODEL[kind],
    year: 1972 + Math.floor(Math.random() * 18),
    licensed: wanted.has('overdue') ? TODAY.year - 1 - Math.floor(Math.random() * 3) : TODAY.year,
    plateOnCar: wanted.has('plate') ? plate() : registered,
    issues,
    cargo,
    breath,
    flee: wanted.has('plate') ? 0.6 : wanted.has('unlicensed') ? 0.35 : issues.length ? 0.1 : 0.03,
    bribe: issues.length > 0 && Math.random() < 0.45,
    line: '',
  };
  papers.line = papers.bribe
    ? pick(['Não dá pra gente resolver isso aqui mesmo, chefe? Um cafezinho...', 'Seu guarda, tô com pressa. Quanto fica pra liberar?', 'Olha, eu tenho aqui um agrado pro senhor...'])
    : issues.length
      ? pick(['Algum problema, seu guarda?', 'Tô só indo ali na cidade, chefe.', 'Eu esqueci uma coisa em casa, sabe...'])
      : pick(['Boa tarde, seu guarda.', 'Pois não, chefe.', 'Tá aqui, tudo certinho.']);
  return papers;
}

const date = (d: { day: number; month: number; year: number }): string =>
  `${String(d.day).padStart(2, '0')}/${String(d.month).padStart(2, '0')}/${d.year}`;

export type Verdict =
  | { kind: 'release' }
  | { kind: 'ticket'; issues: Issue[]; hold: boolean; arrest: boolean }
  | { kind: 'bribe' };

/** What the regulation asks for these papers. */
export function required(papers: Papers): { hold: boolean; arrest: boolean } {
  return { hold: papers.issues.some((issue) => HOLD.includes(issue)), arrest: papers.issues.some((issue) => ARREST.includes(issue)) };
}

/** Shows the papers; calls `decide` once, when the officer chooses. */
export function showPapers(panel: HTMLElement, papers: Papers, decide: (verdict: Verdict) => void, hunch = ''): void {
  const licence = papers.licence
    ? `<div class="doc">
        <h4>CARTEIRA DE HABILITAÇÃO</h4>
        <p><b>${papers.name.toUpperCase()}</b></p>
        <p>Registro ${papers.licence.number}</p>
        <p>Categoria <b>${papers.licence.category}</b></p>
        <p>Validade <b>${date(papers.licence.expires)}</b></p>
      </div>`
    : `<div class="doc missing"><h4>CARTEIRA DE HABILITAÇÃO</h4><p>"Esqueci em casa, seu guarda."</p></div>`;
  const checks = (Object.keys(ISSUES) as Issue[])
    .map((issue, index) => `<label><input type="checkbox" value="${issue}"> ${index + 1}. ${ISSUES[issue]}</label>`)
    .join('');
  panel.innerHTML = `
    <div class="say">“${papers.line}”</div>
    ${hunch ? `<div class="hunch" style="margin:6px 0;font-weight:bold;color:#8a4a10">${hunch}</div>` : ''}
    <div class="docs">
      ${licence}
      <div class="doc">
        <h4>CERTIFICADO DO VEÍCULO</h4>
        <p>Placa <b>${papers.plate}</b> · ${papers.city}</p>
        <p>${papers.model} · ano ${papers.year}</p>
        <p>Licenciado em <b>${papers.licensed}</b></p>
        <p>Proprietário ${papers.name}</p>
      </div>
      <div class="doc seen">
        <h4>NO VEÍCULO</h4>
        <p>Placa <b>${papers.plateOnCar}</b></p>
        <p>${papers.model}</p>
        <p class="dim">Hoje: ${date(TODAY)}</p>
      </div>
      ${
        papers.cargo
          ? `<div class="doc">
        <h4>NOTA FISCAL</h4>
        <p>${papers.cargo.invoiceCount} ${papers.cargo.invoice}</p>
        <p class="dim">Destino ${papers.city}</p>
      </div>
      <div class="doc seen">
        <h4>NA CARROCERIA</h4>
        <p>${papers.cargo.seenCount} ${papers.cargo.seen}</p>
        <p class="dim">contado pelo policial</p>
      </div>`
          : ''
      }
      <div class="doc breath">
        <h4>BAFÔMETRO</h4>
        <p class="reading dim">não usado</p>
        <p class="dim">limite ${LIMIT.toFixed(2)} mg/L</p>
      </div>
    </div>
    <div class="auto"><h4>AUTO DE INFRAÇÃO</h4>${checks}
      <div class="measures">
        <label><input type="checkbox" class="hold"> R. Reter o veículo</label>
        <label><input type="checkbox" class="arrest"> P. Dar voz de prisão</label>
      </div>
    </div>
    <div class="buttons">
      <button data-act="breath">Bafômetro (B)</button>
      <button data-act="ticket">Autuar (Enter)</button>
      <button data-act="release">Liberar (Esc)</button>
      ${papers.bribe ? '<button data-act="bribe" class="bribe">Aceitar o cafezinho</button>' : ''}
    </div>`;
  panel.style.display = 'block';
  let done = false;
  const finish = (verdict: Verdict): void => {
    if (done) return;
    done = true;
    panel.style.display = 'none';
    window.removeEventListener('keydown', onKey, true);
    decide(verdict);
  };
  const ticked = (): Issue[] => [...panel.querySelectorAll<HTMLInputElement>('.auto > label input:checked')].map((box) => box.value as Issue);
  const flag = (name: string): boolean => panel.querySelector<HTMLInputElement>(`input.${name}`)?.checked ?? false;
  const act = (name: string | undefined): void => {
    if (name === 'breath') {
      const reading = panel.querySelector<HTMLElement>('.breath .reading');
      if (reading) {
        reading.textContent = `${papers.breath.toFixed(2)} mg/L`;
        reading.className = `reading ${papers.breath > LIMIT ? 'over' : ''}`;
      }
      return;
    }
    if (name === 'ticket') finish({ kind: 'ticket', issues: ticked(), hold: flag('hold'), arrest: flag('arrest') });
    else if (name === 'release') finish({ kind: 'release' });
    else if (name === 'bribe') finish({ kind: 'bribe' });
  };
  for (const button of panel.querySelectorAll<HTMLButtonElement>('button')) button.onclick = () => act(button.dataset.act);
  const onKey = (event: KeyboardEvent): void => {
    // The panel takes the keyboard while it is open: the game's own keys (R starts over)
    // listen on the same window, so stop those too.
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (event.code === 'Enter') act('ticket');
    else if (event.code === 'Escape') act('release');
    else if (event.code === 'KeyB') act('breath');
    const toggle = (box: HTMLInputElement | null | undefined): void => {
      if (box) box.checked = !box.checked;
    };
    if (event.code === 'KeyR') toggle(panel.querySelector<HTMLInputElement>('input.hold'));
    if (event.code === 'KeyP') toggle(panel.querySelector<HTMLInputElement>('input.arrest'));
    const number = Number(event.key);
    if (number >= 1 && number <= 7) toggle(panel.querySelectorAll<HTMLInputElement>('.auto > label input')[number - 1]);
  };
  window.addEventListener('keydown', onKey, true);
}

/** Where a good nose for trouble tells the officer to look, without saying what is wrong. */
const HUNCH: Record<Issue, string> = {
  expired: 'olha bem essa carteira',
  unlicensed: 'essa história da carteira está mal contada',
  overdue: 'confere o ano do licenciamento',
  plate: 'confere a placa de novo',
  category: 'olha bem essa carteira',
  cargo: 'essa carga não me cheira bem',
  drunk: 'esse bafo aí... passa o bafômetro',
};
export function hunchOf(papers: Papers): string {
  const issue = papers.issues[0];
  return issue ? HUNCH[issue] : 'não tem nada estranho aqui';
}

/** Right when the ticket names exactly what is wrong. */
export function judge(papers: Papers, verdict: Verdict): 'right' | 'wrong' | 'blind' | 'bribe' {
  if (verdict.kind === 'bribe') return 'bribe';
  if (verdict.kind === 'release') return papers.issues.length === 0 ? 'right' : 'blind';
  const wanted = new Set(papers.issues);
  const given = new Set(verdict.issues);
  if (given.size === 0 && !verdict.hold && !verdict.arrest) return papers.issues.length === 0 ? 'right' : 'blind';
  const asked = required(papers);
  const exact = wanted.size === given.size && [...given].every((issue) => wanted.has(issue));
  return exact && asked.hold === verdict.hold && asked.arrest === verdict.arrest ? 'right' : 'wrong';
}
