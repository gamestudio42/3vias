import * as THREE from 'three';
import { ps1Material } from '../render/ps1';
import { gunModel, WEAPONS, type WeaponKind } from '../game/weapons';

/**
 * What the officer has on him, along the bottom of the screen on foot (owner, 22/12: "um hud, com as
 * armas equipadas, rádio e etc, na parte de baixo"): how he is, the guns with the rounds in them, and
 * the rest of the belt, each with its key. The pictures are the game's own models, drawn once.
 */
export interface FootState {
  /** 0 .. 1. */
  health: number;
  rest: number;
  morale: number;
  armed: WeaponKind | null;
  long: WeaponKind | null;
  loaded: Record<WeaponKind, number>;
  /** 0 .. 1 of the reload under way, null when none is. */
  reload: number | null;
  vest: boolean;
  /** The handset's name and how well it hears, 0 .. 1; null without one. */
  radio: { name: string; signal: number } | null;
  /** The patrol's own radio is at hand. */
  atWindow: boolean;
  calling: boolean;
  torch: 'none' | 'off' | 'on';
  smokes: number;
  gum: number;
}

type Picture = WeaponKind | 'radio' | 'torch' | 'vest' | 'smokes' | 'gum';
const KEY: Record<WeaponKind, string> = { revolver: '1', escopeta: '2', submetralhadora: '3', fuzil: '4' };
const SHORT: Record<WeaponKind, string> = { revolver: 'REVÓLVER .38', escopeta: 'ESCOPETA 12', submetralhadora: 'SUBMETR. 9 MM', fuzil: 'FAL 7,62' };

const css = `
#foot{position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:6;display:none;gap:5px;align-items:stretch;max-width:98vw;font:bold 11px 'Courier New',monospace;color:#ece6d8;pointer-events:none;user-select:none}
#foot.on{display:flex}
#foot>div{position:relative;box-sizing:border-box;height:66px;background:rgb(30 28 24 / 86%);border:2px solid #5a4e3a;padding:4px 6px;overflow:hidden}
#foot .state{width:118px;display:grid;align-content:space-evenly}
#foot .state div{display:grid;grid-template-columns:48px 1fr;align-items:center;font-size:10px}
#foot .bar{height:7px;background:#12110e}
#foot .bar i{display:block;height:100%;background:#8fbf5a}
#foot .bar i.low{background:#e0402a}
#foot .gun{width:138px}
#foot .gear{width:62px;text-align:center}
#foot .on{border-color:#f2c230;background:rgb(58 54 40 / 92%)}
#foot .none{opacity:.45}
#foot b{position:absolute;left:4px;top:2px;color:#f2c230;font-size:12px}
#foot img{display:block;margin:0 auto;height:32px;image-rendering:pixelated}
#foot .gun img{height:34px;background:#77735f}
#foot .gun span{position:absolute;left:6px;bottom:3px;font-size:10px}
#foot .gun em{position:absolute;right:6px;bottom:1px;font-style:normal;font-size:15px}
#foot .gun em.low{color:#ff6a4a}
#foot .gun u{position:absolute;left:0;bottom:0;height:3px;background:#f2c230}
#foot .gear span{position:absolute;left:0;right:0;bottom:3px;font-size:10px}
#foot .calling{animation:foot-call .5s steps(2) infinite}
@keyframes foot-call{50%{border-color:#e0402a}}
@media (max-width:900px){#foot{gap:3px}#foot .state{width:92px}#foot .state div{grid-template-columns:40px 1fr;font-size:9px}#foot .gun{width:112px}#foot .gun span{font-size:9px}#foot .gear{width:52px}#foot .gear span{font-size:9px}}
`;

function model(what: Picture): THREE.Group {
  if (what in WEAPONS) return gunModel(what as WeaponKind);
  const group = new THREE.Group();
  // The guns lie along y with z up, so these do too.
  const box = (w: number, h: number, d: number, colour: string, x: number, y: number, z: number): void => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(d, w, h), ps1Material(colour));
    mesh.position.set(z, x, y);
    group.add(mesh);
  };
  if (what === 'radio') {
    box(0.3, 0.6, 0.16, '#3a3d34', 0, 0, 0);
    box(0.05, 0.4, 0.05, '#101010', 0.1, 0.48, 0);
    box(0.2, 0.12, 0.02, '#8fbf5a', 0, 0.17, -0.09);
    for (const y of [0, -0.08, -0.16]) box(0.2, 0.03, 0.02, '#15160f', 0, y, -0.09);
  } else if (what === 'torch') {
    box(0.55, 0.15, 0.15, '#2a2c30', -0.12, 0, 0);
    box(0.17, 0.26, 0.26, '#8d9298', 0.24, 0, 0);
    box(0.04, 0.2, 0.2, '#ffe9a0', 0.34, 0, 0);
    box(0.08, 0.04, 0.04, '#e0402a', -0.02, 0.09, 0);
  } else if (what === 'vest') {
    box(0.6, 0.6, 0.2, '#39444f', 0, -0.08, 0);
    for (const x of [-0.2, 0.2]) box(0.15, 0.2, 0.2, '#39444f', x, 0.3, 0);
    box(0.5, 0.09, 0.02, '#e2c04a', 0, 0, -0.11);
  } else if (what === 'smokes') {
    box(0.36, 0.5, 0.16, '#e8e2d0', 0, -0.05, 0);
    box(0.36, 0.2, 0.17, '#a8322a', 0, 0.02, 0);
    for (const x of [-0.08, 0.02]) {
      box(0.06, 0.16, 0.06, '#f4f1e8', x, 0.26, 0);
      box(0.06, 0.06, 0.06, '#c98a4a', x, 0.36, 0);
    }
  } else {
    box(0.6, 0.18, 0.12, '#3f9a5a', 0, 0.06, 0);
    box(0.6, 0.05, 0.13, '#f4f1e8', 0, 0.06, 0);
    box(0.5, 0.12, 0.1, '#d9a0b0', 0.08, -0.14, 0);
  }
  return group;
}

export class FootHud {
  readonly element = document.createElement('div');
  private readonly pictures = new Map<Picture, string>();
  private last = '';

  /** `shoot`: draws a small scene by itself, w by h, with nothing behind it. */
  constructor(private readonly shoot: (scene: THREE.Scene, camera: THREE.Camera, w: number, h: number) => string) {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    this.element.id = 'foot';
    document.body.append(this.element);
  }

  /** Pixels it takes up from the bottom of the screen. */
  get height(): number {
    return this.last ? 74 : 0;
  }

  private picture(what: Picture): string {
    let url = this.pictures.get(what);
    if (url) return url;
    const scene = new THREE.Scene();
    const thing = model(what);
    scene.add(thing, new THREE.HemisphereLight('#ffffff', '#8a857a', 3.2));
    const lamp = new THREE.DirectionalLight('#fff2d8', 2);
    lamp.position.set(-3, -1, 3);
    scene.add(lamp);
    const box = new THREE.Box3().setFromObject(thing);
    const middle = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const wide = what in WEAPONS;
    const [w, h] = wide ? [116, 34] : [44, 34];
    // The guns to one scale, so the long ones look long.
    const half = wide ? Math.max(0.34, (size.y / 2) * 1.05) : Math.max(size.z / 2, (size.y / 2) * (h / w)) * 1.08;
    const [x, y] = wide ? [half, (half * h) / w] : [(half * w) / h, half];
    const camera = new THREE.OrthographicCamera(-x, x, y, -y, 0.1, 10);
    camera.up.set(0, 0, 1);
    camera.position.set(middle.x - 4, middle.y, middle.z);
    camera.lookAt(middle);
    url = this.shoot(scene, camera, w, h);
    this.pictures.set(what, url);
    return url;
  }

  draw(state: FootState | null): void {
    if (!state) {
      if (this.last) this.element.classList.remove('on');
      this.last = '';
      return;
    }
    const bar = (name: string, value: number): string => `<div>${name}<div class="bar"><i class="${value < 0.3 ? 'low' : ''}" style="width:${Math.round(Math.max(0, Math.min(1, value)) * 100)}%"></i></div></div>`;
    const gun = (kind: WeaponKind): string => {
      const inHand = state.armed === kind;
      const left = state.loaded[kind];
      const { rounds } = WEAPONS[kind];
      const reload = inHand && state.reload !== null ? state.reload : null;
      return `<div class="gun ${inHand ? 'on' : ''}"><b>${KEY[kind]}</b><img src="${this.picture(kind)}"><span>${reload === null ? SHORT[kind] : 'RECARREGANDO'}</span><em class="${left <= rounds * 0.2 ? 'low' : ''}">${left}/${rounds}</em>${reload === null ? '' : `<u style="width:${Math.round(reload * 100)}%"></u>`}</div>`;
    };
    const gear = (what: Picture, key: string, text: string, has: boolean, lit = '') => `<div class="gear ${has ? lit : 'none'}"><b>${key}</b><img src="${this.picture(what)}"><span>${text}</span></div>`;
    const { radio } = state;
    const bars = radio ? '▮'.repeat(Math.ceil(radio.signal * 4)) + '▯'.repeat(4 - Math.ceil(radio.signal * 4)) : '';
    const html =
      `<div class="state">${bar('VIDA', state.health)}${bar('FÔLEGO', state.rest)}${bar('MORAL', state.morale)}</div>` +
      gun('revolver') +
      (state.long ? gun(state.long) : `<div class="gun none"><span>SEM ARMA LONGA</span></div>`) +
      gear('vest', '', state.vest ? 'COLETE' : 'SEM COL.', state.vest) +
      gear('radio', 'R', state.atWindow ? 'VIATURA' : radio ? bars : 'SEM HT', !!radio || state.atWindow, state.calling ? 'calling' : '') +
      gear('torch', 'L', state.torch === 'on' ? 'LIGADA' : state.torch === 'off' ? 'LANT.' : 'SEM', state.torch !== 'none', state.torch === 'on' ? 'on' : '') +
      gear('smokes', '7', `x${state.smokes}`, state.smokes > 0) +
      gear('gum', '8', `x${state.gum}`, state.gum > 0);
    if (html === this.last) return;
    this.last = html;
    this.element.innerHTML = html;
    this.element.classList.add('on');
  }
}
