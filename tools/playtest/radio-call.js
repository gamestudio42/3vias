// An accident on the Central's radio is the player's (owner, 22/12): the police of game/aftermath.ts leave it alone, answered or
// not. Also the yard of the post: everything parked there is dark, even with the engine left on. Use with "?debug=1&livre=1&hora=20".
(async () => { const T = window.__tresvias, K = T.track, L = K.layout, A = T.aftermath, res = (window.result = []); window.requestAnimationFrame = () => 0; T.renderer.render = () => {};
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`), run = (sec) => T.pump(Math.round(sec * 30), 1 / 30, false);
  const lit = (v) => v.model.lights.some((l) => l.userData.lamp === 'head' && !l.userData.broken && '#' + l.material.color.getHexString() === '#fffbe8');
  const p = T.player, yard = T.base.spot(4, -12); p.place(yard.x, yard.z, T.base.facingRoad, 0); p.trackIndex = K.locate(yard.x, yard.z, p.trackIndex).index; p.ignition = true; run(0.5);
  log('a bordo, farol aceso', lit(p)); T.getOut(); run(1); log('pátio, motor ligado e vazia: apagada', !lit(p), `motor ${p.running}`); log('outros do pátio apagados', T.parked.every((v) => !lit(v)), T.parked.length);
  T.getIn?.(); if (T.onFoot) { const door = { x: p.x + 2, z: p.z }; T.onFoot.x = door.x; T.onFoot.z = door.z; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' })); run(1); } log('de volta a bordo', !T.onFoot);
  for (let n = 0; n < 40 && T.call?.kind !== 'acidente'; n++) T.offerCall(); const c = T.call; log('chamado de acidente', c?.kind === 'acidente' && c.phase === 'offered');
  // Its wreck put on the road at once, and the patrol near it: still nobody else's.
  T.stageCall(c); const at = K.offset(c.index - 60, L.edge(c.index - 60, 1) + 3); p.place(at.x, at.z, K.heading(c.index), 0); p.trackIndex = c.index - 60; T.stream.update(p.x, p.z, true);
  const watch = (sec) => { let came = false; for (let t = 0; t < sec; t += 0.5) { run(0.5); if (A.running && Math.hypot(A.centre().x - c.x, A.centre().z - c.z) < 60) came = true; } return came; };
  log('à espera no rádio: ninguém vem', !watch(22) && T.call === c && c.phase === 'offered', `${c.timer.toFixed(0)} s, ${c.victim?.state}`);
  T.answerCall(); log('aceito: é do jogador', c.phase !== 'offered' && !watch(60) && T.call === c, `${c.phase}, ${c.victim?.state}, batido ${c.driver?.vehicle.wrecked}`);
  window.done = true; })().catch((e) => { window.result = String(e.stack) + JSON.stringify(window.result); window.done = true; });
