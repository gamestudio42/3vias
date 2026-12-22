/**
 * The loading screen (owner, 22/12: no more plain beige while the map loads). It is markup in
 * index.html, so it shows before any of this code arrives; the game only moves its bar, and takes
 * it away once the place the player opens on is built, drawn and with its pictures in.
 *
 * Building the map holds the page for a second or two at a time, so the bar is a CSS transition on
 * `transform`, which keeps running meanwhile.
 */

import * as THREE from 'three';

const root = document.querySelector<HTMLDivElement>('#loading')!;
const label = root.querySelector<HTMLParagraphElement>('p')!;
const fill = root.querySelector<HTMLElement>('.road i')!;
/** Pictures that never arrive must not hold the game. */
const PATIENCE = 8000;

let loading = true;
/** The game is still being put together: nothing may be saved or played yet. */
export const isLoading = (): boolean => loading;

// The game's handlers are set up before what they use: until it is ready, no key or click gets to them.
for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'wheel']) {
  window.addEventListener(type, (event) => { if (loading) event.stopImmediatePropagation(); }, true);
}

let pictures = false;
let arrived = (): void => {};
THREE.DefaultLoadingManager.onStart = () => { pictures = true; };
THREE.DefaultLoadingManager.onLoad = () => {
  pictures = false;
  arrived();
};

/** Until the screen has been painted. The timer is for a page that gets no frames. */
function painted(): Promise<void> {
  if (document.hidden) return Promise.resolve();
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    setTimeout(resolve, 100);
  });
}

/** Says what comes next and sends the bar to `to` (0..1), over about as long as that takes. */
export async function loadStep(text: string, to: number, seconds: number): Promise<void> {
  label.textContent = text;
  fill.style.transitionDuration = `${seconds}s`;
  fill.style.transform = `translateX(${(to - 1) * 100}%)`;
  await painted();
}

/** Until every picture asked for so far has arrived (or failed). */
export function picturesIn(): Promise<void> {
  if (!pictures) return Promise.resolve();
  return new Promise((resolve) => {
    arrived = resolve;
    setTimeout(resolve, PATIENCE);
  });
}

export function loadDone(): void {
  loading = false;
  root.classList.add('done');
  setTimeout(() => root.remove(), 400);
}
