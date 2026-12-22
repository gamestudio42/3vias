// The people inside the vehicles (game/crew.ts). Use with "?livre=1&novo=1&hora=10". ARG null.
// Who sits where, what a crash does to them by speed and belt, and that somebody hurt inside is taken out.
(async () => { const T = window.__tresvias, K = T.track, L = K.layout, res = (window.result = []); window.requestAnimationFrame = () => 0; T.renderer.render = () => {};
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`);
  const run = (sec) => T.pump(Math.round(sec * 60), 1 / 60, false);
  run(0.5); const p = T.player;
  if (T.onFoot) { T.onFoot.x = p.x + Math.cos(p.heading) * (p.halfWidth + 0.7); T.onFoot.z = p.z - Math.sin(p.heading) * (p.halfWidth + 0.7); log('viatura vazia', !T.insideOf(p).driver.shown); T.getIn(); }
  run(0.2); log('policial e parceiro na viatura', T.insideOf(p).sitters.filter((s) => s.shown).length === 2);
  T.getOut(); run(0.1); log('desceu: só o parceiro', T.insideOf(p).sitters.filter((s) => s.shown).length === 1); T.getIn(); run(0.1);
  const s = K.strands.filter((q) => L.kind(Math.round((q.first + q.last) / 2)) === 'dual' && q.last - q.first > 2500)[0]; const base = Math.round((s.first + s.last) / 2);
  const put = (v, i, speed, lat) => { const at = K.offset(i, lat ?? L.home(i, 1)); v.place(at.x, at.z, K.heading(i), speed); v.trackIndex = i; };
  put(p, base, 0, L.edge(base, 1) + 6); T.stream.update(p.x, p.z, true);
  const count = (d) => T.insideOf(d.vehicle)?.sitters.length ?? 0;
  log('ônibus cheio', T.traffic.filter((d) => d.vehicle.model.kind === 'bus').every((d) => count(d) > 28), T.traffic.filter((d) => d.vehicle.model.kind === 'bus').map(count).join());
  log('todo carro com motorista', T.traffic.filter((d) => !d.vehicle.ride).every((d) => T.insideOf(d.vehicle)?.driver));
  // Every fate by blow, over many crashes of the traffic's own cars.
  const cars = T.traffic.filter((d) => !d.vehicle.ride && d.vehicle.model.kind !== 'bus' && !d.patrol);
  for (const d of T.traffic) { d.waiting = true; d.vehicle.place(-5000, -5000, 0, 0); }
  const d = cars[0]; d.waiting = false; d.direction = 1; d.road = s.first; d.vehicle.model.root.visible = true; put(d.vehicle, base + 20, 12); run(0.05);
  const inside = T.insideOf(d.vehicle); inside.sitters.forEach((q) => { q.who.belt = false; }); let tries = 0;
  while (tries++ < 20 && !T.casualties.within(d.vehicle).length) { T.crash(d.vehicle, 11); if (!T.casualties.within(d.vehicle).length && T.casualties.waiting().length) break; }
  const hurt = T.casualties.within(d.vehicle)[0]; log('ferido fica dentro', !!hurt && !hurt.figure.visible, `${tries} batidas`);
  let far = 0; for (let n = 0; n < 40; n += 1) { T.pump(1, 1 / 60, false); far = Math.max(far, ...inside.sitters.map((q) => q.lean)); } log('corpo jogado', far > 0.25, far.toFixed(2));
  if (hurt) { d.vehicle.vx = d.vehicle.vz = 0; for (let n = 0; n < 5; n += 1) T.casualties.giveAid(hurt, 0.5); run(0.5); log('socorrido sai do carro', !hurt.inside && hurt.figure.visible, hurt.state); }
  window.done = true; })().catch((e) => { window.result = String(e.stack) + JSON.stringify(window.result); window.done = true; });
