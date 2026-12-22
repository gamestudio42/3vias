// The radio's panel in the top left corner (ui/radioLog.ts): the last lines pile up and the old ones
// go, and it never touches the clipboard, the racha's board or the status line. ARG: where to stop
// for a photo ("fala", "dirige" at the wheel, "chamado", "guardadas", "pc"), or null for the whole test. SIZE=1024x600 for another screen; the racha is
// "?racha=patrol&debug=1":
// SIZE=1024x600 node tools/playtest/run.mjs radio "?ato=1&dia=1" radio.js 60
(async () => { const T = window.__tresvias, stop = __ARG__; const res = (window.result = []);
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more ? ' · ' + more : ''}`);
  const $ = (id) => document.querySelector(id), box = (id) => $(id)?.getBoundingClientRect();
  const racha = /racha=/.test(location.search) && [...document.body.children].find((e) => e.style.whiteSpace === 'pre' && e.style.top === '22px');
  const key = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace(/^(Digit|Key)/, '') }));
  const texts = () => [...document.querySelectorAll('#radio .line')].filter((e) => e.offsetHeight).map((e) => e.textContent);
  const apart = (a, b) => !a?.width || !b?.width || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
  let hits = new Set(), seen = 0, out = 0;
  const look = () => { const r = box('#radio'); if (!r?.width) return; seen += 1;
    for (const id of ['#orders', '#catalog', '#hud', '#dash', '#route-board', '#balloon', '#growth.on']) if (!apart(r, box(id))) hits.add(id);
    if (racha && !apart(r, racha.getBoundingClientRect())) hits.add('racha');
    if (r.right > innerWidth || r.bottom > innerHeight || r.top < 0) out += 1; };
  const run = (sec) => { for (let n = 0; n < sec * 6; n += 1) { T.pump(4, 1 / 30, false); T.pump(1, 1 / 30, true); look(); } };
  const until = (test, sec) => { for (let n = 0; n < sec * 2 && !test(); n += 1) run(0.5); return test(); };
  const photo = (name) => { if (stop !== name) return false; T.pump(1, 1 / 60, true); window.done = true; return true; };
  try {
    if (/dirige/.test(stop) && T.onFoot) { T.onFoot.x = T.player.x + 1.6; T.onFoot.z = T.player.z; T.getIn(); }
    run(2);
    if (stop === 'pc') { T.pump(1, 1 / 30, false); if (!T.onFoot) T.getOut(); const at = T.sede.at(6, 24.2); T.onFoot.x = at.x; T.onFoot.z = at.z; T.pump(1, 1 / 30, false); key('KeyE'); await new Promise((r) => setTimeout(r, 1700)); T.callAmbulance(); run(1); photo('pc'); return; }
    until(() => !T.act?.saying, 20); T.callAmbulance(); run(0.8); log('quem fala aparece no canto', racha || box('#radio .slot')?.height > 40, $('#radio').innerText); if (photo('fala') || photo('dirige')) return;
    for (let n = 0; n < 5; n += 1) { T.callAmbulance(); run(1); T.toggleClosure(); run(9); }
    const kept = texts(); log('as últimas ficam', kept.length >= 2 && kept.length <= 4, JSON.stringify(kept)); if (photo('guardadas')) return;
    if (!racha) { T.offerCall(); run(1.5); log('o chamado fica no alto do rádio', !T.call || /CHAMADO|CHAMANDO/.test($('#radio .call').textContent), $('#radio .call').textContent); if (photo('chamado')) return; T.answerCall(); }
    log('nunca encosta em nada', seen > 100 && !hits.size, `${seen} quadros ${[...hits]}`); log('cabe na tela', out === 0, `${innerWidth}x${innerHeight}`);
    if (racha) { run(26); log('as antigas somem', texts().length === 0, JSON.stringify(texts())); }
    else { const old = kept[0]; run(26); log('as antigas somem', !texts().includes(old), JSON.stringify(texts())); }
  } catch (e) { res.push('ERRO ' + (e.stack ?? e)); }
  window.done = true; })();
