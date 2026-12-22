// The racha's choice of vehicle, from the title: opens it, steps to the car in ARG ([steps, 'go' to press Enter]) and reports what shows.
{ const [steps, go = ''] = __ARG__; const press = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
  const T = window.__tresvias, rows = () => [...document.querySelectorAll('#menu .item')];
  rows().find((r) => r.textContent.startsWith('Racha')).click();
  const names = [], read = () => document.querySelector('#menu .pick .name').textContent;
  names.push(read()); for (let n = 0; n < Math.abs(steps); n++) { press(steps > 0 ? 'ArrowRight' : 'ArrowLeft'); names.push(read()); }
  const facts = () => [...document.querySelectorAll('#menu .sheet .fact')].map((f) => f.textContent);
  const on = facts(); press('Digit4'); const off = facts(), moving = document.getAnimations().length; press('Digit4');
  const a = performance.now(); T.pump(120, 1 / 30); const ms = (performance.now() - a) / 120;
  window.result = { names, on, off, moving, ms: +ms.toFixed(2) }; 
  // The race reloads the page, so with 'go' the script never reports done: give the run a short limit and look at the photo.
  if (go) setTimeout(() => press('Enter'), 300); else window.done = true; }
