// The police after a crash in the racha (game/aftermath.ts). Use with "?debug=1&racha=<id>" (or "&novo=1"): with the title screen up the game stands still. ARG: [case, seconds, stopAt]:
// "fogo" (the car on fire, three patrols against it: the owner's picture), "capota" (on its roof, the driver trapped),
// "morto" (a body to collect), "rival" (both crash), "sozinho" (before the post: the Central sends patrols),
// "so-rival" (the rival alone). stopAt: stops at that status (part of it) and draws it, for SHOT=1.
(async () => { const [part, limit = 460, stopAt = null] = __ARG__, T = window.__tresvias, K = T.track, res = (window.result = []); window.requestAnimationFrame = () => 0;
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`);
  const run = (sec) => T.pump(Math.round(sec * 30), 1 / 30, false), A = T.aftermath; run(3.5);
  const r = T.racha, p = T.player, rv = r.rival.vehicle, L = K.layout, solo = part === 'sozinho';
  if (r.phase === 'count') throw new Error('o racha não largou: a tela de título está aberta? Use ?debug=1');
  const spot = r.start + 9000 > r.finish ? r.finish - 2500 : r.start + 9000;
  const put = (v, i, inner, speed) => { const at = K.offset(i, L.home(i, 1, inner)); v.place(at.x, at.z, K.heading(i), speed); v.trackIndex = i; };
  const base = solo ? r.start + 500 : spot; put(p, base, false, 28); put(rv, base + (part.includes('rival') ? 12 : 600), true, 28); T.stream.update(p.x, p.z, true);
  if (!solo) { r.called = false; run(0.05); r.chasers.forEach((c, n) => put(c.vehicle, part === 'fogo' ? base - 5.2 - n * 5 : base - 20 - n * 14, part !== 'fogo' && n === 1, 28)); }
  const hit = (v, dv) => { v.hurt(dv, true); };
  if (part === 'morto' || solo) { p.vx *= 0.3; p.vz *= 0.3; T.crash(p, 14); } if (part === 'fogo') hit(p, 30);
  if (part === 'capota') { p.roll = Math.PI; p.wrecked = true; hit(p, 30); }
  if (part.includes('rival')) { rv.wrecked = true; T.crash(rv, 14); if (part === 'rival') { T.crash(p, 14); hit(p, 30); } }
  run(0.1); if (part === 'morto') for (const v of T.casualties.waiting()) T.casualties.die(v);
  if (part === 'so-rival') { put(p, base + 160, false, 0); T.keys.delete('KeyW'); }
  const early = []; if (__ARG__[4]) for (let n = 0; n < 24; n++) { run(0.25); early.push(r.chasers.map((c) => `${Math.round(c.vehicle.trackIndex - base)}/${c.vehicle.lateral.toFixed(1)}/${c.vehicle.speed.toFixed(0)}/${(Math.atan2(Math.sin(c.vehicle.heading - K.heading(c.vehicle.trackIndex)), Math.cos(c.vehicle.heading - K.heading(c.vehicle.trackIndex))) * 57).toFixed(0)}°b${c.vehicle.brake.toFixed(1)}`).join(' ') + ` eu ${Math.round(p.trackIndex - base)}/${p.lateral.toFixed(1)}/${p.speed.toFixed(0)}`); }
  const seen = [], trace = []; const who = (d, job) => d && job && `${job.phase}/${job.step ?? ''} ${Math.round(K.between(d.vehicle.trackIndex, A.site?.index ?? base))}m ${d.vehicle.speed.toFixed(1)}m/s`;
  let cones = 0, gapMin = 99, t = 0, extra = 0; const parked = {}; const knocks = T.crashLog.length;
  for (; t < limit && !(A.finished && ++extra > 20); t += 0.5) { run(0.5); if (t % 5 === 0) await new Promise((f) => setTimeout(f));
    if (seen.at(-1)?.[1] !== A.status) seen.push([Math.round(t), A.status]); cones = Math.max(cones, A.cones.length);
    A.posts.forEach((q, n) => { if (q.parked) parked[n] = Math.round(Math.hypot(q.unit.vehicle.x - A.centre().x, q.unit.vehicle.z - A.centre().z)); });
    if (t % 20 === 0) trace.push([t, T.casualties.waiting().map((v) => v.state + (v.called ? '+' : '')).join(), who(T.ambulance, T.ambulance?.rescue), who(T.towTruck, T.towTruck?.tow), T.towTruck && `t${T.towTruck.tow?.timer.toFixed(1)} lat${T.towTruck.vehicle.lateral.toFixed(1)}`, `eu ${Math.round(K.between(p.trackIndex, A.site?.index ?? base))} lat${p.lateral.toFixed(1)}`, 'of ' + A.agents.map((g) => typeof g.on === 'string' ? g.on : g.on ? 'x' : '-').join(), 'bat ' + T.traffic.filter((d) => !d.waiting && Math.abs(K.between(d.vehicle.trackIndex, A.site?.index ?? base)) < 70 && !d.scene).map((d) => `${d.vehicle.model.kind}${d.vehicle.wrecked ? '*' : ''}${Math.round(K.between(d.vehicle.trackIndex, A.site?.index ?? base))}/${d.vehicle.lateral.toFixed(1)}`).join(' '), A.posts.map((q) => `${Math.round(K.between(q.unit.vehicle.trackIndex, A.site?.index ?? base))}/${q.unit.vehicle.lateral.toFixed(1)}`).join(' ')].join('|'));
    if (stopAt && A.status.includes(stopAt)) { run(Number(__ARG__[3] ?? 3)); T.pump(2, 1 / 30); window.result = { t, status: A.status }; return (window.done = true); } }
  log('terminou', part === 'so-rival' ? seen.length > 3 : A.finished, `${t} s`); log('fases', true, JSON.stringify(seen)); log('viaturas paradas longe', Object.values(parked).length > 0 && Object.values(parked).every((d) => d > 10), JSON.stringify(parked)); log('cones', cones >= 10, cones);
  const down = T.casualties.waiting().map((v) => { const at = v.figure.position, c = A.centre(); return [v.state, Math.round(Math.hypot(at.x - c.x, at.z - c.z))]; }); log('ninguém no chão', !down.some(([, d]) => d < 150), JSON.stringify(down)); log('pista aberta', !T.closure); log('sem carro batido', T.traffic.every((d) => d.waiting || !d.vehicle.wrecked || Math.hypot(d.vehicle.x - p.x, d.vehicle.z - p.z) > 100));
  log('conta', true, JSON.stringify(A.tally)); log('batidas durante o atendimento', true, JSON.stringify(T.crashLog.slice(knocks).map((c) => [c.kind, c.other, c.dv])));
  if (__ARG__[4]) res.push(early, trace);
  window.done = true; })().catch((e) => { window.result = String(e.stack); window.done = true; });
