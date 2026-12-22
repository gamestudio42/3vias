// The illegal race on the highway: two cars come by, stopped or lost. ARG: 'chase' or 'pass'.
// ARG='"chase"' node tools/playtest/run.mjs street "?livre=1&novo=1" street.js 90
(async () => { const T = window.__tresvias, part = __ARG__ ?? 'chase'; const res = (window.result = []);
  T.renderer.render = () => {}; window.requestAnimationFrame = () => 0;
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more ? ' · ' + more : ''}`);
  const until = (test, sec) => { for (let k = 0; k < sec * 10; k += 1) { if (test()) return true; T.pump(6, 1 / 60, false); } return test(); };
  try {
    const K = T.track, i = K.nearest(T.base.centre.x, T.base.centre.z).index;
    log('moto no posto', T.motoHere && T.parked.some((v) => v.model.kind === 'policeMoto'));
    { const d = T.player; T.onFoot.x = d.x + Math.cos(d.heading) * (d.halfWidth + 0.7); T.onFoot.z = d.z - Math.sin(d.heading) * (d.halfWidth + 0.7); T.getIn(); }
    const p = K.offset(i, K.layout.edge(i, 1) + 1.5); T.player.place(p.x, p.z, K.heading(i), 0); T.player.trackIndex = i; T.player.ignition = true;
    T.pump(2, 1 / 60, false);
    log('dois carros entram', until(() => T.street.send(), 20) && T.street.cars?.length === 2, T.said);
    const cars = T.street.cars; let top = [0, 0];
    const track = () => cars.forEach((d, n) => (top[n] = Math.max(top[n], d.vehicle.speed * 3.6)));
    const passed = until(() => { track(); return cars.every((d) => d.vehicle.trackIndex > i); }, 30);
    log('passam pelo posto', passed, JSON.stringify({ kmh: top.map(Math.round), state: cars.map((d) => d.street) }));
    const jobs = T.me.closed, budget = T.base.budget;
    if (part === 'pass') { T.player.brake = 1; until(() => { track(); return !T.street.cars; }, 90); log('somem sem ninguém atrás', cars.every((d) => d.street !== 'racing') && !T.street.cars, JSON.stringify({ kmh: top.map(Math.round), state: cars.map((d) => d.street), said: T.said })); }
    else { T.setSiren(true, true);
      // Kept 25 m behind each in turn, as a good driver would, ordering it to stop.
      for (const d of cars) { let orders = 0; until(() => { track(); if (d.street !== 'racing' || d.stop?.phase === 'pulling' || d.stop?.phase === 'stopped') return true; const at = K.along(d.vehicle.trackIndex, -25, 0), q = K.offset(at, d.vehicle.lateral); T.player.place(q.x, q.z, K.heading(at), d.vehicle.speed); T.player.trackIndex = at; T.pump(2, 1 / 60, false); if (orders < 40) { orders += 1; T.orderStop(d); } return false; }, 60);
        { const at = K.along(d.vehicle.trackIndex, -70, 0), q = K.offset(at, K.layout.edge(at, 1) + 1.5); T.player.place(q.x, q.z, K.heading(at), 0); T.player.trackIndex = at; }
        const ok = until(() => d.stop?.phase === 'stopped', 30); log('encosta', ok || d.street !== 'racing', `${orders} ordens, ${d.street}, ${d.stop?.phase}`);
        if (!ok) continue; const v = d.vehicle; if (!T.onFoot) { T.player.place(v.x - Math.sin(v.heading) * 12, v.z - Math.cos(v.heading) * 12, v.heading, 0); T.getOut(); }
        T.onFoot.x = v.x + Math.cos(v.heading) * (v.halfWidth + 0.9); T.onFoot.z = v.z - Math.sin(v.heading) * (v.halfWidth + 0.9); T.approach();
        const panel = document.querySelector('#papers'), names = ['expired', 'unlicensed', 'overdue', 'plate', 'category', 'cargo', 'drunk']; panel.querySelectorAll('.auto > label input').forEach((box, n) => (box.checked = d.papers.issues.includes(names[n]))); panel.querySelector('input.hold').checked = true;
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' })); T.pump(6, 1 / 60, false); log('retido', d.street === 'caught', JSON.stringify([d.street, d.papers.issues, T.said]));
        const c = T.player; T.onFoot.x = c.x + Math.cos(c.heading) * (c.halfWidth + 0.7); T.onFoot.z = c.z - Math.sin(c.heading) * (c.halfWidth + 0.7); T.getIn(); T.setSiren(true, true); }
      until(() => !T.street.cars, 90); log('racha encerrado', !T.street.cars, JSON.stringify([cars.map((d) => d.street), T.said])); if (cars.some((d) => d.street === 'caught')) log('conta como ocorrência', T.me.closed > jobs && T.base.budget > budget, `${budget} → ${T.base.budget}`); }
  } catch (e) { res.push('ERRO ' + (e.stack ?? e)); }
  window.done = true; })();
