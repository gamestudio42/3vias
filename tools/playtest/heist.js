// The robberies and the gunfight. ARG: [kind, part]: kind 'forte' or 'carga'; part 'fight' (the
// player shoots back), 'hide' (keeps out of it: the gang gets away), 'shot' (goes down: back at the post, the game goes on), 'vest' (hits with and without it).
// ARG='["forte","fight"]' node tools/playtest/run.mjs heist "?livre=1&novo=1" heist.js 90
(async () => { const T = window.__tresvias, [kind, part, vest, far = 60] = __ARG__ ?? ['forte', 'fight']; const res = (window.result = []); window.TRACE = part === 'hide';
  if (part !== 'photo') T.renderer.render = () => {}; window.requestAnimationFrame = () => 0;
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`);
  const run = (sec, each) => { for (let k = 0; k < sec * 15; k += 1) { if (each?.() === true) return true; T.pump(4, 1 / 60, false); } return false; };
  const H = T.heist, K = T.track;
  try {
    if (part === 'vest') {
      const downs = (on) => { let total = 0; for (let n = 0; n < 300; n += 1) { T.me.hurt = 0; T.me.kit.vest = on; let shots = 0; while (T.me.hurt < 0.9 && shots < 60) { const was = T.me.hurt; T.me.hurt = 0; H.strike('revolver'); const harm = T.me.hurt; T.me.hurt = was + harm; shots += 1; } total += shots; } T.me.hurt = 0; return total / 300; };
      const [bare, worn] = [downs(false), downs(true)]; log('colete aguenta mais tiros', worn > bare * 1.5, `${bare.toFixed(1)} sem, ${worn.toFixed(1)} com`); window.done = true; return; }
    if (T.onFoot) { const d = T.player; T.onFoot.x = d.x + Math.cos(d.heading) * (d.halfWidth + 0.7); T.onFoot.z = d.z - Math.sin(d.heading) * (d.halfWidth + 0.7); T.getIn(); }
    H.offer(kind); log('a Central chama', T.call?.kind === kind, T.said);
    const c = T.call; T.answerCall(); const [first] = [T.said]; log('atende', c.phase === 'going', first);
    const index = K.along(c.index, -c.side * far, 0), way = K.heading(index) + (c.side < 0 ? Math.PI : 0), at = K.offset(index, K.layout.home(index, c.side));
    // Seen from 300 m first, so that the scene is built out of sight.
    { const far = K.along(c.index, -c.side * 300, 0), p = K.offset(far, K.layout.home(far, c.side)); T.player.place(p.x, p.z, way, 0); T.player.trackIndex = far; T.stream.update(p.x, p.z, true); run(1); }
    log('a cena existe', !!H.now, H.now && JSON.stringify({ phase: H.now.phase, men: H.now.left, cars: H.now.cars.length }));
    run(3); const heist = H.now;
    T.me.kit.vest = vest ?? true;
    T.player.place(at.x, at.z, way + 0.6, 0); T.player.trackIndex = index; T.player.brake = 1; T.stream.update(at.x, at.z, true); run(0.3);
    T.getOut(); const m = T.onFoot;
    // Behind the car, from where they are.
    const t = heist.truck.vehicle, away = Math.atan2(T.player.x - t.x, T.player.z - t.z); m.x = T.player.x + Math.sin(away) * 2.6; m.z = T.player.z + Math.cos(away) * 2.6;
    const key = (code) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    run(0.2); if (T.armed !== 'revolver') key('Digit1'); T.view.aimHeld = true; let mark = null; { const was = T.view.behind.bind(T.view); T.view.behind = (dt, at, ...more) => { if (mark) T.aimAt({ x: mark.x, y: mark.height + (mark.crouch ? 1.1 : 1.45), z: mark.z }); was(dt, at, ...more); }; }
    const trail = [], shot = { bandit: 0, police: 0 }; { const host = H.fight.host, was = host.shoot; host.shoot = (from, angle, weapon, side, first) => { if (first) shot[side] += 1; was(from, angle, weapon, side, first); }; } { const was = H.fight.struck.bind(H.fight); H.fight.struck = (f, w) => { shot[f.side + ' atingido'] = (shot[f.side + ' atingido'] ?? 0) + 1; was(f, w); }; } let mine = 0; let last = '', shots = 0, worst = 0, sec = 0, fightTime = 0, hot = 0;
    const foes = () => H.fight.standing('bandit');
    let cycle = 0, wasUp = false;
    run(part === 'photo' ? 14 : 260, () => { sec += 1 / 15; cycle += 1 / 15; worst = Math.max(worst, T.me.hurt); if (H.fight.hot) hot += 1 / 15;
      if (heist.phase !== last) trail.push(`${Math.round(sec)}s ${(last = heist.phase)} (${heist.left} de pé)`);
      for (const one of heist.cars) if (one.phase !== one.seen) { const v = one.unit.vehicle; trail.push(`carro ${one.seen} para ${(one.seen = one.phase)} ${JSON.stringify({ kmh: Math.round(v.speed * 3.6), flat: v.flat.filter(Boolean).length, wrecked: v.wrecked, burning: v.burning, roll: v.rolledOver, aboard: one.unit.aboard, heart: one.heart, slow: +one.slow.toFixed(1), thrown: one.thrown })}`); }
      if (window.TRACE) { const f = heist.fleeing, n = Math.round(sec * 15), q = heist.truck.vehicle; if (f && n % 5 === 0 && trail.length < 40) { const v = f.unit.vehicle; trail.push(`[${JSON.stringify({ d: f.unit.direction, at: K.between(q.trackIndex, v.trackIndex), lat: +v.lateral.toFixed(1), lane: +(f.unit.lane ?? 0).toFixed(1), t: +q.lateral.toFixed(1), v: +v.speed.toFixed(1), gas: v.throttle, br: +v.brake.toFixed(1), st: +v.steerTarget.toFixed(2) })}]`); }
        const s1 = H.fight.fighters.find((o) => o.side === 'police' && o.state === 'run'), g1 = heist.phase === 'mopping' && heist.surrendered(m.x, m.z, 900); if (s1 && g1 && n % 60 === 0 && trail.length < 60) trail.push(`<apoio ${[s1.walker.x - g1.walker.x, s1.walker.z - g1.walker.z, s1.walker.speed, s1.goal && s1.goal.x - g1.walker.x].map((o) => +(o ?? 0).toFixed(1))}>`); }
      if (m.down) { trail.push(`caí: ${T.said} · perto ${T.vehicles?.().filter((v) => Math.hypot(v.x - m.x, v.z - m.z) < 6).map((v) => v.model.kind + Math.round(v.speed * 3.6))}`); return true; }
      if (part === 'shot' && sec > 6) { while (T.me.hurt < 1) H.strike('fuzil'); return true; }
      if (part === 'hide' || part === 'shot') { m.crouch = true; return heist.phase === 'over'; }
      mark = foes().map((f) => f.walker).sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0] ?? null;
      const up = cycle % 4 < 2.2; m.crouch = !up; if (up && mark && Math.random() < 0.25) { const p = m.kick; m.kick = 0; T.fire(); if (m.kick === 1) mine += 1; else m.kick = p; shots += 1; }
      if (heist.phase === 'mopping' || heist.phase === 'over') { const g = heist.surrendered(m.x, m.z, 400); if (g) { m.x = g.walker.x + 1; m.z = g.walker.z; H.cuff(); } }
      if (heist.phase === 'chase' && part === 'fight') return true;
      return heist.phase === 'over' && !H.now; });
    if (part === 'photo') { T.pump(1, 1 / 60); window.done = true; return; }
    log('houve tiroteio', hot > 3, `${Math.round(hot)} s de tiroteio, ${mine} tiros meus, ${JSON.stringify(shot)}`); log('fases', true, trail.join(' > ')); log('policial', true, `ferimento máximo ${worst.toFixed(2)}, ${m.down ? 'caiu' : 'de pé'}`);
    log('apoio', true, JSON.stringify(H.fight.fighters.map((f) => [f.side, f.state, f.weapon, +f.health.toFixed(2)])));
    if (heist.phase === 'chase') { const car = heist.fleeing, v = car.unit.vehicle; let top = 0, chased = 0; const from = v.trackIndex; const { x, z } = T.player; { const d = T.player; m.x = d.x + Math.cos(d.heading) * (d.halfWidth + 0.7); m.z = d.z - Math.sin(d.heading) * (d.halfWidth + 0.7); } T.getIn(); void x; void z;
      // Kept 18 m behind, and into its back every two seconds.
      run(60, () => { chased += 1 / 15; top = Math.max(top, v.speed * 3.6); if (car.phase !== 'fleeing') return true; const dir = car.unit.direction, i = K.along(v.trackIndex, -dir * 18, 0), p = K.offset(i, v.lateral); T.player.place(p.x, p.z, K.heading(i) + (dir < 0 ? Math.PI : 0), v.speed); T.player.trackIndex = i; if (chased > 12 && Math.floor(chased * 15) % 30 === 0) heist.rammed(v, 4); return T.playerDown; });
      log('perseguição', true, JSON.stringify({ kmh: Math.round(top), seg: Math.round(chased), carro: car.phase, apoio: T.said }));
      T.player.throttle = 0; T.player.brake = 1; run(1); if (!T.onFoot && car.phase === 'caught') T.getOut();
      // The cuffing takes its time, one after another.
      run(150, () => { const f = T.onFoot; if (!f || f.down) return !H.now; mark = foes()[0]?.walker ?? null; f.crouch = false; if (mark && Math.random() < 0.3) T.fire(); const g = heist.surrendered(f.x, f.z, 400); if (g && !foes().length) { f.x = g.walker.x + 1; f.z = g.walker.z; H.cuff(); } return !H.now; }); }
    if (part === 'shot') { log('caiu baleado', !!T.onFoot?.down || T.me.hurt >= 1, T.said); let back = 0, reports = 0; until: for (let k = 0; k < 700; k += 1) { T.pump(30, 1 / 30, false); back += 1; /* The shift's report stops the clock until it is read. */ if (T.shift.open) { trail.push(`${k}s relatório de turno`); reports += 1; document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', bubbles: true })); } if (k % 40 === 0 || k < 60 && k % 10 === 0) trail.push(`${k}s ${JSON.stringify([!!H.now, !!T.onFoot, T.onFoot?.down, +T.me.hurt.toFixed(2), T.aftermath.running, T.aftermath.status, (() => { const a = T.ambulance; if (!a) return 'sem ambulância'; const v = a.vehicle, r = a.rescue, q = r.target?.figure.position, near = T.traffic.filter((d) => d !== a && Math.hypot(d.vehicle.x - v.x, d.vehicle.z - v.z) < 14).map((d) => `${d.vehicle.model.kind}/${d.gang ?? ''}${d.scene ? 'cena' : ''}${d.aboard ? 'dentro' : ''}`); return [r.phase, r.step, +v.speed.toFixed(1), v.wrecked, q && Math.round(Math.hypot(q.x - v.x, q.z - v.z)), a.direction, Math.round(v.lateral), near.join('+'), Math.round(Math.hypot(v.x - T.player.x, v.z - T.player.z)), r.medics?.length, Math.round(r.stall ?? 0)]; })()])}`); if (T.onFoot && !T.onFoot.down && T.me.hurt === 0) break until; if (!T.onFoot && T.playerAboard !== false && T.me.hurt === 0) break until; } log('volta ao posto e segue', T.me.hurt === 0 && !H.now && !T.onFoot?.down, `${back} s, relatórios ${reports}, ${T.said}`, back > 600 && log('rastro', true, trail.slice(-20).join('; '))); window.done = true; return; }
    log('encerra', !H.now || heist.phase === 'over', JSON.stringify({ fase: heist.phase, fim: heist.outcome, dito: T.said, verba: T.base.budget, detidos: T.walkers.length }));
    run(20); log('some da memória', !H.now && !T.call, JSON.stringify([H.fight.fighters.length, T.call?.phase, T.said]));
  } catch (e) { res.push('ERRO ' + (e.stack ?? e)); }
  window.done = true; })();
