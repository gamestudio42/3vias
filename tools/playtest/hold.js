// The mouse held by the page on foot, and let go for what is clicked. The headless browser cannot hold a mouse, so
// the page's own request is played here: what is tested is when the game asks, lets go, and what an Esc does.
// node tools/playtest/run.mjs hold "?livre=1&novo=1" hold.js 60
(async () => { const T = window.__tresvias, V = T.view, res = (window.result = []); T.renderer.render = () => {}; window.requestAnimationFrame = () => 0;
  const canvas = T.renderer.domElement, log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`), key = (code) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
  let held = null; const say = () => document.dispatchEvent(new Event('pointerlockchange')); Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => held }); document.hasFocus = () => true;
  canvas.requestPointerLock = () => { held = canvas; say(); return Promise.resolve(); }; document.exitPointerLock = () => { held = null; say(); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), go = () => T.pump(3, 1 / 60, false), paused = () => /Voltar ao jogo/i.test(document.body.innerText);
  const move = (x) => canvas.dispatchEvent(new PointerEvent('pointermove', { movementX: x, movementY: 0, clientX: 600, clientY: 300 }));
  try { go(); await sleep(1600); go(); log('a pé, prende o mouse', held === canvas); let h = V.heading; move(100); log('mouse para a direita vira para a direita', V.heading < h - 0.1, (V.heading - h).toFixed(2));
    for (const [name, code] of [['mapa', 'Tab'], ['equipamento', 'Digit6']]) { key(code); go(); log(`${name} solta`, held === null); h = V.heading; move(100); log(`${name}: a câmera não vira`, V.heading === h); key(code); go(); await sleep(1600); go(); log(`${name} fecha, prende de novo`, held === canvas && !paused()); }
    held = null; say(); go(); log('Esc do navegador abre a pausa', paused()); key('Enter'); await sleep(1700); go(); log('continuar prende de novo', held === canvas && !paused());
    const d = T.player; T.onFoot.x = d.x + Math.cos(d.heading) * (d.halfWidth + 0.7); T.onFoot.z = d.z - Math.sin(d.heading) * (d.halfWidth + 0.7); T.getIn(); go(); log('na viatura solta, sem pausar', held === null && !paused()); log('e a câmera volta para cima', !V.foot);
  } catch (e) { res.push('ERRO ' + e.stack); } window.done = true; })();
