// Somebody dead inside a car: the police cover the body, the morgue's van takes it (game/crew.ts, game/aftermath.ts), and the belt's effect by speed.
// Use with "?livre=1&novo=1&hora=10". ARG null.
(async () => { const T = window.__tresvias, K = T.track, L = K.layout, res = (window.result = []); window.requestAnimationFrame = () => 0; T.renderer.render = () => {};
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`);
  const { fate } = await import('/src/game/crew.ts'); const seat = { x: 0.3, z: 0, top: 0.5, room: 0.42, front: true };
  for (const belt of [true, false]) res.push((belt ? 'com cinto' : 'sem cinto') + ' ' + [6, 9, 12, 15, 20, 28].map((dv) => { const n = {}; for (let i = 0; i < 2000; i += 1) { const f = fate({ seat: 0, shirt: '', seed: '', belt }, seat, dv, 0); n[f] = (n[f] ?? 0) + 1; } return `${dv} m/s ` + Object.entries(n).map(([k, c]) => `${k} ${Math.round(c / 20)}%`).join(' '); }).join(' | '));
  const run = (sec) => T.pump(Math.round(sec * 30), 1 / 30, false), sleep = (ms) => new Promise((f) => setTimeout(f, ms));
  run(0.5); const p = T.player; if (T.onFoot) { T.onFoot.x = p.x + Math.cos(p.heading) * (p.halfWidth + 0.7); T.onFoot.z = p.z - Math.sin(p.heading) * (p.halfWidth + 0.7); T.getIn(); }
  const s = K.strands.filter((q) => L.kind(Math.round((q.first + q.last) / 2)) === 'dual' && q.last - q.first > 2500)[0]; const base = Math.round((s.first + s.last) / 2);
  const put = (v, i, speed, lat) => { const at = K.offset(i, lat ?? L.home(i, 1)); v.place(at.x, at.z, K.heading(i), speed); v.trackIndex = i; };
  put(p, base - 25, 0, L.edge(base, 1) + 3); T.stream.update(p.x, p.z, true); for (const d of T.traffic) if (Math.hypot(d.vehicle.x - p.x, d.vehicle.z - p.z) < 60) { d.waiting = true; d.vehicle.place(-5000, -5000, 0, 0); }
  const d = T.traffic.find((q) => q.vehicle.model.kind === 'sedan'); d.waiting = false; d.direction = 1; d.road = s.first; d.vehicle.model.root.visible = true; put(d.vehicle, base, 2);
  for (let n = 0; n < 40 && !T.casualties.within(d.vehicle).length; n += 1) { T.crash(d.vehicle, 9.5); if (!d.aboard && !T.casualties.within(d.vehicle).length) break; }
  const v = T.casualties.within(d.vehicle)[0]; log('dentro', !!v); if (!v) return (window.done = true); T.casualties.die(v); let hearse = false, t = 0;
  for (; t < 420 && v.state !== 'gone'; t += 1) { run(1); if (t % 5 === 0) await sleep(0); hearse ||= !!T.ambulance?.rescue?.hearse; }
  log('rabecão levou', v.state === 'gone' && hearse, `${t} s`); log('fora do carro', !v.inside); window.done = true; })().catch((e) => { window.result = String(e.stack) + JSON.stringify(window.result); window.done = true; });
