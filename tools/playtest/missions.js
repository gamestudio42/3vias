// The special jobs. ARG: 'fuga' (the getaway, driven to the end), 'pego' (caught: free play, or with ?ato=2&dia=4 prison),
// 'regras' (who may have them, ?ato=2&dia=4 or 1), 'banco' (the special chase), 'foto-orelhao', 'foto-fuga', 'foto-banco', 'foto-mapa'.
// ARG='"fuga"' node tools/playtest/run.mjs fuga "?livre=1&novo=1&debug=1&missao=fuga" missions.js 90
(async () => { const T = window.__tresvias, part = __ARG__ ?? 'fuga', photo = part.startsWith('foto'); const res = (window.result = []);
  if (!photo) T.renderer.render = () => {}; window.requestAnimationFrame = () => 0;
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`);
  const run = (sec, each) => { for (let k = 0; k < sec * 15; k += 1) { if (each?.() === true) return true; T.pump(4, 1 / 60, false); } return false; };
  const J = T.jobs, K = T.track, L = K.layout;
  const enter = (v) => { const m = T.onFoot; m.x = v.x + Math.cos(v.heading) * (v.halfWidth + 0.7); m.z = v.z - Math.sin(v.heading) * (v.halfWidth + 0.7); T.getIn(); };
  const put = (v, x, z, heading, index, speed = 0) => { v.place(x, z, heading, speed); v.trackIndex = index; T.stream.update(x, z, true); };
  const toPhone = () => { const p = J.phones[0]; put(T.player, p.yard.x, p.yard.z, p.yard.heading, p.index); if (!T.onFoot) T.getOut(); T.onFoot.x = p.x; T.onFoot.z = p.z; T.stream.update(p.x, p.z, true); };
  try {
    if (part === 'regras') {
      const day = T.shift.day, me = T.me; toPhone();
      const tryIt = (conduct, days, no = 0) => { me.conduct = conduct; J.state.day = days; J.state.no = no; return [J.open('chase'), J.open('getaway')].map(Number).join(''); };
      if (!location.search.includes('dia=4')) { log('2º ato, primeiro dia: nada', tryIt(-1, -9) === '00' && tryIt(1, -9) === '00'); window.done = true; return; }
      log('4º dia: bom só o rádio', tryIt(0.6, -9) === '10'); log('4º dia: mau só o orelhão', tryIt(-0.8, -9) === '01'); log('no meio: nada', tryIt(0, -9) === '00' && tryIt(0.5, -9) === '00' && tryIt(-0.7, -9) === '00');
      log('uma a cada três dias', tryIt(-0.8, day - 2) === '00' && tryIt(-0.8, day - 3) === '01'); log('recusou três: seis dias', tryIt(-0.8, day - 5, 3) === '00' && tryIt(-0.8, day - 6, 3) === '01');
      const ask = (conduct) => { me.conduct = conduct; J.state.day = -9; J.state.no = 0; J.state.offer = 0; T.talk?.clear?.(); J.use(); return J.state.offer > 0; };
      log('orelhão não oferece ao bom', !ask(0.8), T.said); log('nem ao regular', !ask(0)); log('nem ao que é pouco mau', !ask(-0.5)); log('oferece ao mau', ask(-0.9));
      T.onFoot.x += 8; run(0.3); log('afastou: recusa contada', J.state.offer === 0 && J.state.no === 1, T.said); window.done = true; return; }
    if (part === 'banco' || part === 'foto-banco') {
      T.heist.offer('banco'); const c = T.call; log('chamado pelo rádio', c?.kind === 'banco', T.said); if (T.onFoot) enter(T.player); T.answerCall();
      const go = (d) => { const i = K.along(c.index, -c.side * d, 0), p = K.offset(i, L.home(i, c.side)); put(T.player, p.x, p.z, K.heading(i) + (c.side < 0 ? Math.PI : 0), i); };
      go(300); run(0.6); const H = T.heist.now; log('cena e helicóptero', !!H && !!J.helicopter, H && `${H.cars.length} carros, ${H.phase}`);
      const base = T.base.budget; let sec = 0, top = 0, heli = 0, marks = 0; const trail = [];
      const tail = (limit) => run(limit, () => { sec += 1 / 15; const car = H.fleeing; if (!car) return true; const v = car.unit.vehicle; top = Math.max(top, v.speed * 3.6); if (J.helicopter && Math.hypot(J.helicopter.x - v.x, J.helicopter.z - v.z) < 40) heli += 1; if (T.call && Math.hypot(T.call.x - v.x, T.call.z - v.z) < 12) marks += 1;
        if (part === 'foto-banco' && sec > 6 && v.speed > 20) return true;
        const d = car.unit.direction, i = K.along(v.trackIndex, -d * 18, 0), p = K.offset(i, v.lateral); T.player.place(p.x, p.z, K.heading(i) + (d < 0 ? Math.PI : 0), v.speed); T.player.trackIndex = i; if (sec > 12 && Math.floor(sec * 15) % 30 === 0) H.rammed(v, 4); });
      if (T.onFoot) enter(T.player); tail(40);
      if (part === 'foto-banco') { for (let n = 0; n < 40; n += 1) T.pump(1, 1 / 60); window.done = true; return; }
      log('perseguiu', H.cars.some((o) => o.phase === 'caught'), `${Math.round(sec)} s, ${Math.round(top)} km/h, helicóptero em cima ${heli}, mapa seguindo ${marks}, carros ${H.cars.map((o) => o.phase)}`); if (H.fleeing) tail(30);
      T.view.groundUnderCursor = () => { const f = T.heist.fight.standing('bandit')[0]?.walker; return f ? { x: f.x, z: f.z } : null; };
      T.player.throttle = 0; T.player.brake = 1; run(1);
      run(100, () => { sec += 1 / 15; if (!T.heist.now) return true; T.me.hurt = 0; if (!T.onFoot) { T.player.place(T.player.x, T.player.z, T.player.heading, 0); T.getOut(); return; } const f = T.onFoot; if (f.down) { trail.push('caí'); return true; }
        for (const one of [...T.heist.fight.standing('bandit')]) if (Math.random() < 0.2) T.heist.fight.surrender(one); const g = H.surrendered(f.x, f.z, 3000); if (g) { f.x = g.walker.x + 1; f.z = g.walker.z; T.heist.cuff(); } });
      log('encerrou', !T.heist.now && !T.call, JSON.stringify({ fim: H.outcome, dito: T.said, verba: T.base.budget - base, fase: H.phase, carros: H.cars.map((o) => o.phase), homens: T.heist.fight.fighters.map((o) => o.state), trail })); run(30); log('helicóptero foi embora', !J.helicopter || J.helicopter.leaving); window.done = true; return; }
    // The getaway.
    if (part === 'foto-orelhao') { T.pump(90, 1 / 60, false); J.use(); T.pump(140, 1 / 60, false); T.pump(3, 1 / 60); window.done = true; return; }
    if (part === 'foto-mapa') { if (!T.onFoot) toPhone(); T.pump(5, 1 / 60); document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', bubbles: true })); T.pump(3, 1 / 60); window.done = true; return; }
    const jail = location.search.includes('ato=2'), name = T.me.name; if (jail) T.me.conduct = -0.9;
    if (!T.onFoot || Math.hypot(T.onFoot.x - J.phones[0].x, T.onFoot.z - J.phones[0].z) > 3) { const near = J.phones.find((p) => T.onFoot && Math.hypot(T.onFoot.x - p.x, T.onFoot.z - p.z) < 3); if (!near) toPhone(); }
    run(1); const cash = T.me.dirty, lean = T.me.conduct; J.use(); log('a voz oferece', J.state.offer > 0); J.use(); const G = J.getaway, own = T.player; log('aceitou, com carro no pátio', !!G && !!J.state.lent, T.said); if (!G) { window.done = true; return; }
    const v = J.state.lent; run(1); enter(v); run(0.5); log('no carro preto', T.player === v && G.phase === 'going', T.said);
    const s = G.site, way = K.heading(s.index); put(v, s.x, s.z, way + (s.side < 0 ? Math.PI : 0), s.index); /* Taken there, not driven: the way back starts here. */ G.trail.length = 0; for (let n = 200; n > 0; n -= 5) { const q = K.along(s.index, -n * s.side, 0); G.trail.push(K.offset(q, L.home(q, s.side))); } v.brake = 1; let t = 0; run(40, () => { t += 1 / 15; return G.phase === 'run' || G.phase === 'over'; }); log('os três entraram', G.phase === 'run' && G.aboard === 3, `${G.aboard} dentro em ${Math.round(t)} s · ${T.said}`);
    if (part === 'pego') { let c = 0; const seen = []; run(70, () => { c += 1 / 15; if (Math.round(c * 15) % 75 === 0) seen.push(Math.round(c) + 's ' + G.hunters.map((h) => `${Math.round(Math.hypot(h.vehicle.x - v.x, h.vehicle.z - v.z))}m/${Math.round(h.vehicle.forwardSpeed * 3.6)}${h.vehicle.wrecked ? 'batida' : ''}`).join(' ')); if (c < 12) { const i = K.along(v.trackIndex, 1.2 * s.side, 0), p = K.offset(i, L.home(i, s.side)); v.place(p.x, p.z, K.heading(i) + (s.side < 0 ? Math.PI : 0), 16); v.trackIndex = i; } else { v.brake = 1; v.throttle = 0; } return G.phase === 'over'; });
      log('pego', G.ending === 'caught', `${G.hunters.length} viaturas, ${Math.round(c)} s · ${seen.join(', ')}`); run(2); log(jail ? 'preso, assume outro' : 'volta ao posto', !J.getaway && !J.state.lent && T.player.model.kind === 'patrol' && (jail ? T.me.name !== name && T.team.gone.includes(name) : T.me.name === name), `${T.me.name} · ${T.said}`); window.done = true; return; }
    let sec = 0, top = 0, near = 0, seen = []; /* Straight on at full throttle, it would leave the road after some 20 s. */ const goal = part === 'foto-fuga' ? 25 : 14;
    T.setAutopilot(true); document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW", bubbles: true })); { const i = s.index, p = K.offset(i, L.home(i, 1)); put(v, p.x, p.z, K.heading(i), i); G.trail.length = 0; G.hunters.length = 0; G.sent = 0; G.time = 0; for (let n = 200; n > 0; n -= 5) { const q = K.along(i, -n, 0); G.trail.push(K.offset(q, L.home(q, 1))); } }
    run(goal, () => { sec += 1 / 15; top = Math.max(top, v.speed * 3.6); const d = G.hunters.map((h) => Math.round(Math.hypot(h.vehicle.x - v.x, h.vehicle.z - v.z))); if (d.some((n) => n < 25)) near += 1; if (Math.round(sec * 15) % 60 === 0) seen.push(`${Math.round(sec)}s ${Math.round(v.speed * 3.6)}km/h ${d.join('/')}${window.TRACE ? ' ' + G.hunters.map((h) => JSON.stringify([Math.round(h.vehicle.forwardSpeed * 3.6), +h.vehicle.throttle.toFixed(1), +h.vehicle.brake.toFixed(1), h.at, G.trail.length, +h.back.toFixed(1), h.vehicle.wrecked, h.vehicle.surface, +h.vehicle.lateral.toFixed(1), +h.vehicle.steerTarget.toFixed(2)])).join('') : ''}`); if (part === 'foto-fuga' && sec > 5 && d.some((n) => n < 22)) return true; return G.phase !== 'run'; });
    if (part === 'foto-fuga') { for (let n = 0; n < 30; n += 1) T.pump(1, 1 / 60); window.done = true; return; }
    log('fuga', G.hunters.length > 1, `${Math.round(sec)} s, máxima ${Math.round(top)}, ${G.hunters.length} viaturas, perto ${Math.round(near / 15)} s, fase ${G.phase}/${G.ending} · ${seen.join(' ')}`); T.setAutopilot(false); document.body.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW", bubbles: true }));
    if (G.phase === 'run') { const i = K.along(v.trackIndex, 700, 0), p = K.offset(i, L.home(i, 1)); put(v, p.x, p.z, K.heading(i), i); run(25, () => G.phase !== 'run'); } log('despistou', G.phase === 'home', T.said);
    put(v, G.home.x, G.home.z, 0, G.home.index); v.brake = 1; run(3); log('pago', G.ending === 'paid', `+${T.me.dirty - cash} mil, conduta ${(T.me.conduct - lean).toFixed(2)}, suspeita ${T.me.suspicion.toFixed(2)} · ${T.talk?.saying ?? T.said}`);
    log('de volta à viatura dele', T.player === own && !!T.onFoot, T.player.model.kind); enter(own); log('entra na viatura', !T.onFoot && T.player === own); const i = K.along(G.home.index, 300, 0), p = K.offset(i, L.home(i, 1)); put(own, p.x, p.z, K.heading(i), i); run(1); log('o carro sumiu', !J.state.lent && !J.getaway);
  } catch (e) { res.push('ERRO ' + (e.stack ?? e)); }
  window.done = true; })();
