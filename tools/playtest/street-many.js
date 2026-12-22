// How the street races end with nobody after them: several in a row past the post. ARG: how many.
(async () => { const T = window.__tresvias, many = __ARG__ ?? 5, out = (window.result = []); T.renderer.render = () => {}; window.requestAnimationFrame = () => 0;
  const K = T.track, i = K.nearest(T.base.centre.x, T.base.centre.z).index; const d = T.player; T.onFoot.x = d.x + Math.cos(d.heading) * (d.halfWidth + 0.7); T.onFoot.z = d.z - Math.sin(d.heading) * (d.halfWidth + 0.7); T.getIn();
  const p = K.offset(i, K.layout.edge(i, 1) + 4); d.place(p.x, p.z, K.heading(i), 0); d.trackIndex = i; d.brake = 1; T.pump(2, 1 / 60, false);
  for (let n = 0; n < many; n += 1) { let k = 0; while (!T.street.send() && k++ < 60) T.pump(30, 1 / 60, false); const cars = T.street.cars; if (!cars) { out.push('não entrou'); continue; } const from = T.crashLog.length; const where = {}; let t = 0;
    for (; t < 60 && T.street.cars; t += 0.2) { T.pump(12, 1 / 60, false); cars.forEach((c, m) => { if (c.street === 'crashed' && !where[m]) where[m] = [c.vehicle.model.kind, c.vehicle.trackIndex - i, +c.vehicle.lateral.toFixed(1), Math.round(t)]; }); if (Math.round(t * 5) % 50 === 0) await new Promise((r) => setTimeout(r)); }
    out.push([cars.map((c) => c.street).join(), Math.round(t), where, T.crashLog.slice(from).slice(0, 3).map((c) => [c.kind, c.other, c.dv])]); T.pump(300, 1 / 60, false); }
  window.done = true; })();
