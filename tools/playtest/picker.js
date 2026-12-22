// The racha's choice, from the title: presses the keys in ARG (codes, in order; 'Enter' starts the race) and reports what shows.
{ const keys = __ARG__, press = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
  const T = window.__tresvias, all = (q) => [...document.querySelectorAll('#menu ' + q)].map((e) => e.textContent);
  localStorage.removeItem('tresvias.racha'); sessionStorage.removeItem('tresvias.racha');
  [...document.querySelectorAll('#menu .item')].find((r) => r.textContent.startsWith('Racha')).click();
  const a = performance.now();
  for (const key of keys.filter((k) => k !== 'Enter')) { press(key); T.pump(2, 1 / 30); }
  T.pump(60, 1 / 30); const ms = (performance.now() - a) / (60 + keys.length * 2);
  window.result = { sides: all('.sides div'), name: all('.pick .name'), level: all('.level .on'), duel: all('.duel .fact'), rows: all('tbody tr').length, first: all('tbody tr')[0], ms: +ms.toFixed(1) };
  // The race reloads the page, so with Enter the script never reports done: give the run a short limit and look at the photo.
  if (keys.includes('Enter')) setTimeout(() => press('Enter'), 300); else window.done = true; }
