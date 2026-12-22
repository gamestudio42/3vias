// The campaign's first act from the gate to the promotion, each order done the way a player does
// it where that can be scripted. ARG: the last day to play, or an order's id to stop at (photos);
// ?dia= is the first. The days run apart, so several at once:
// ARG=2 node tools/playtest/run.mjs ato-1 "?ato=1&dia=1" act1.js 60
(async () => { const T = window.__tresvias, arg = __ARG__, stopAt = typeof arg === 'string' ? arg : null, last = typeof arg === 'number' ? arg : 7; let day = T.shift.day; const res = (window.result = []);
  if (!stopAt) T.renderer.render = () => {};
  const key = (code, up) => window.dispatchEvent(new KeyboardEvent(up ? 'keyup' : 'keydown', { code, key: code.replace(/^(Digit|Key)/, '') }));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const run = (sec) => T.pump(Math.round(sec * 30), 1 / 30, false);
  const now = () => T.act.now; const order = () => now()?.order ?? null;
  const until = (test, sec) => { for (let k = 0; k < sec * 5; k += 1) { if (test()) return true; T.pump(6, 1 / 30, false); } return test(); };
  const put = (p) => { T.onFoot.x = p.x; T.onFoot.z = p.z; T.pump(1, 1 / 30, false); };
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more ? ' · ' + more : ''}`);
  const foot = () => { if (!T.onFoot) { T.player.place(T.player.x, T.player.z, T.player.heading, 0); T.getOut(); } T.pump(1, 1 / 30, false); };
  const desk = async () => { foot(); put(T.sede.at(6, 24.2)); key('KeyE'); await sleep(1700); };
  const press = async (...codes) => { for (const code of codes) { key(code); await sleep(1700); if (/ERRO 0x2F/.test(document.body.innerText)) { key('Enter'); await sleep(1000); } } T.pump(2, 1 / 30, false); };
  const stopped = () => { if (stopAt && order() === stopAt) { window.done = true; return true; } return false; };
  const type = async (text) => { for (const c of text) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'X', key: c })); key('Enter'); await sleep(50); };
  const report = async () => { await desk(); await press('Digit3', 'Digit1'); const one = T.pc.reports.find((r) => !r.typed);
    key(one.kind === 'acidente' ? 'Digit1' : 'Digit2'); await type(one.road); await type(String(one.km)); await type(one.hour); key(one.victims === 'nenhuma' ? 'Digit1' : one.victims === 'ferido' ? 'Digit2' : 'Digit3'); await type(one.unit); key('Digit1'); await sleep(1700); key('Enter'); await sleep(500); T.pump(2, 1 / 30, false); key('Escape'); await sleep(500); key('Escape'); await sleep(100); };
  const close = async (home = true) => { await desk(); await press('Digit7'); await sleep(300); const open = T.shift.open; key(home ? 'KeyC' : 'Enter'); await sleep(50); T.pump(2, 1 / 30, false); return open; };
  const answer = (kind) => { if (!until(() => T.call?.phase === 'offered', 60)) return 'a Central não chamou'; if (T.call.kind !== kind) return 'veio ' + T.call.kind; key('ArrowUp'); T.pump(1, 1 / 30, false); return T.call.phase === 'going' || 'não atendeu'; };
  const goTo = () => { const c = T.call; if (T.onFoot) { const d = T.player; T.onFoot.x = d.x + Math.cos(d.heading) * (d.halfWidth + 0.7); T.onFoot.z = d.z - Math.sin(d.heading) * (d.halfWidth + 0.7); T.getIn(); } const i = T.track.along(c.index, -18 * c.side, 40); const p = T.track.offset(i, c.side * (T.track.layout.edge(i, c.side) + 1)); T.player.place(p.x, p.z, T.track.heading(i) + (c.side < 0 ? Math.PI : 0), 0); T.player.trackIndex = i; until(() => T.call?.driver, 5); };
  const breakdown = () => { const a = answer('pane'); if (a !== true) return a; goTo(); foot(); const v = T.call.driver.vehicle; const g = v.halfWidth + 0.9; const at = () => put({ x: v.x + Math.cos(v.heading) * g, z: v.z - Math.sin(v.heading) * g }); return until(() => { if (!T.call) return true; at(); return false; }, 20) || 'não encerrou'; };
  const park = () => { const p = T.base.spot(1, 4.6); T.player.place(p.x, p.z, T.base.facingRoad, 0); T.player.trackIndex = T.track.locate(p.x, p.z).index; T.pump(2, 1 / 30, false); };
  const enough = () => { if (day < last || stopAt) { day += 1; return false; } window.done = true; return true; };
  try {
    if (day === 1) {
    log('começa na entrada, de dia', order() === 'salute' && !T.shift.night && T.shift.day === 1, JSON.stringify(now()));
    run(3); if (stopped()) return;
    const c = T.act.now.captain; put(T.sede.at(c.along, c.out - 1.5)); key('KeyE'); run(0.2); log('fala com o capitão', order() === 'follow'); if (stopped()) { until(() => now().captain.out > 13.5, 10); return; }
    const walked = until(() => { const at = now().captain; const from = T.sede.walk; if (at) put(T.sede.at(...(at.out > 21 ? [Math.max(-0.2, at.along - 1.4), 22.3] : [0, at.out - 1.6]))); return order() !== 'follow'; }, 60); log('capitão leva até a mesa', walked && order() === 'schedule', JSON.stringify(now().captain)); if (stopped()) { put(T.sede.at(5.2, 23.4)); run(2); return; }
    await desk(); await press('Digit1'); log('abre a escala', order() === 'radio', String(order())); await press('Digit0', 'Digit0');
    until(() => T.call?.phase === 'offered', 60); if (stopped()) return; key('ArrowDown'); run(0.5); log('repassa o chamado', order() === null, T.said);
    log('encerra o 1º dia e volta às 6h', await close(), JSON.stringify(T.shift)); log('2º dia', T.shift.day === 2 && order() === 'report', String(order())); if (stopped()) { run(3); return; } if (enough()) return; }
    if (day === 2) { log('sem capitão no posto', now().captain === null); await report(); log('digita o BO', order() === 'fuel', String(order()));
    until(() => T.sky.hour > 7.4, 200); foot(); put(T.base.spot(11, 4.7)); key('KeyE'); run(0.1); key('Digit2'); run(0.5); log('mecânico enche o tanque', order() === 'kit', T.said); key('Digit6'); await sleep(100); log('abre o equipamento', T.kit.screen.open); key('Escape'); await sleep(100); run(0.3); log('ordem do HT', order() === 'handset', String(order())); key('KeyR'); run(0.3); log('abre o HT', order() === null, T.said); key('KeyR'); run(0.1);
    await close(); log('3º dia', order() === 'board' && T.shift.day === 3, String(order())); if (enough()) return; }
    if (day === 3) { const v = T.player; put({ x: v.x + Math.cos(v.heading) * (v.halfWidth + 0.7), z: v.z - Math.sin(v.heading) * (v.halfWidth + 0.7) }); T.getIn(); key('KeyI'); key('KeyB'); run(0.5); log('liga e põe o cinto', order() === 'breakdown', String(order()) + JSON.stringify({ i: T.player.ignition, b: T.belted }));
    const b = breakdown(); log('atende a pane', order() === 'return', String(b)); park(); run(0.5); log('volta ao posto', order() === null);
    const saved = T.act.now; T.saveGame(); T.loadGame(); log('salva e retoma', JSON.stringify(T.act.now) === JSON.stringify(saved), JSON.stringify(T.act.now));
    await close(); log('4º dia', order() === 'stop'); if (enough()) return; }
    if (day === 4) { T.tally.stops += 1; run(0.2); log('aborda', order() === 'checkpoint'); { const f = T.onFoot; const i = T.track.locate(f.x, f.z).index; const p = T.track.offset(i, T.track.layout.edge(i, 1) - 1); T.player.place(p.x, p.z, T.track.heading(i), 0); T.player.trackIndex = i; } T.toggleCheckpoint(); run(1); log('monta a blitz', order() === 'stops', T.said); T.tally.stops += 2; run(0.2); T.toggleCheckpoint(); run(0.5); log('desmonta', order() === null, String(order())); until(() => !T.checkpoint, 40);
    await close(); log('5º dia', order() === 'accident'); if (enough()) return; }
    if (day === 5) { const a = answer('acidente'); goTo(); T.call.victim.state = 'dead'; T.traffic.splice(T.traffic.indexOf(T.call.driver), 1); until(() => !T.call, 5); log('atende o acidente', order() === 'accident-report', String(a)); T.pc.reports.forEach((r) => { if (r.kind !== 'acidente') r.typed = true; }); await report(); log('BO do acidente', order() === null, String(order())); park();
    await close(); log('6º dia', order() === 'nights'); if (enough()) return; }
    if (day === 6) { T.schedule.set('Moraes', 'NOITE'); T.schedule.set('Teodoro', 'NOITE'); run(0.3); log('escala a noite', order() === 'night-call'); await close(false); log('assume a noite', T.shift.night && T.shift.day === 6, JSON.stringify(T.shift)); const n = breakdown(); log('atende de noite', order() === null, String(n)); await close(false);
    log('7º dia', order() === 'clear' && T.shift.day === 7, String(order()) + JSON.stringify(T.shift)); if (enough()) return; }
    T.pc.reports.forEach((r) => (r.typed = true)); run(0.3); log('BOs zerados', order() === 'car', String(order())); T.reputation.superintendencia = 40; park(); T.player.fuel = T.player.tank; run(0.5); log('viatura pronta', order() === 'name', String(order()) + JSON.stringify(T.act.facts())); T.reputation.superintendencia = 55; run(0.5); log('nome limpo', order() === 'visit'); if (stopped()) return;
    foot(); { const at = now().captain; put(T.sede.at(at.along, at.out - 1.5)); } key('KeyE'); run(0.3); log('fala da promoção', order() === 'letter'); await desk(); await press('Digit8'); T.pump(2, 1 / 30, false); if (stopAt === 'convite') { window.done = true; return; } log('lê o convite', order() === null, document.body.innerText.includes('PROMOVIDO') ? 'carta na tela' : 'sem carta'); sessionStorage.setItem('ato1', JSON.stringify(res));
  } catch (e) { res.push('ERRO ' + (e.stack ?? e)); }
  window.done = true; })();
