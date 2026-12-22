// Pictures of the people inside the vehicles, with SHOT=1. Use with "?livre=1&novo=1&hora=10". ARG: "road" (from the shoulder), "crash" (hurt inside after a hit), "above" (from the patrol).
(async () => { const part = __ARG__, T = window.__tresvias, K = T.track, L = K.layout, V = T.view; window.requestAnimationFrame = () => 0; T.pump(5, 1 / 60, false);
  const v = T.player; if (T.onFoot) { T.onFoot.x = v.x + Math.cos(v.heading) * (v.halfWidth + 0.7); T.onFoot.z = v.z - Math.sin(v.heading) * (v.halfWidth + 0.7); T.getIn(); }
  const i = 3000, h = K.heading(i), p = K.offset(i - 20, L.edge(i, 1) + 3); v.place(p.x, p.z, h, 0); v.trackIndex = i - 20; T.stream.update(p.x, p.z, true); T.pump(60, 1 / 60, false);
  for (const d of T.traffic) { d.waiting = true; d.vehicle.place(-5000, -5000, 0, 0); }
  const put = (kind, along, lat) => { const d = T.traffic.find((q) => q.waiting && q.vehicle.model.kind === kind); d.waiting = false; d.held = true; d.direction = 1; const q = K.offset(i + along, lat); d.vehicle.place(q.x, q.z, h, 0); d.vehicle.trackIndex = i + along; d.vehicle.model.root.visible = true; d.vehicle.brake = 1; return d; };
  const near = L.edge(i, 1);
  if (part === 'above') { const q = K.offset(i, L.home(i, 1)); v.place(q.x, q.z, h, 0); put('bus', 9, L.home(i, 1) - 3.6); put('sedan', -7, L.home(i, 1) - 3.6); T.pump(90, 1 / 60); }
  else { T.getOut(); const m = T.onFoot, at = K.offset(i, near + (part === 'crash' ? 2 : 5.5)); m.x = at.x; m.z = at.z; const cars = part === 'road' ? [put('bus', 3, near - 5.6), put('sedan', -4, near - 1.6), put('truck', 7, near - 1.4)] : [put('sedan', 0, near - 1.6)];
    if (part === 'crash') { T.pump(5, 1 / 60, false); for (let n = 0; n < 20 && !T.casualties.within(cars[0].vehicle).length; n += 1) T.crash(cars[0].vehicle, 10); }
    const look = Math.atan2(cars[0].vehicle.x - m.x, cars[0].vehicle.z - m.z); for (let n = 0; n < 100; n += 1) { V.heading = look; for (const d of cars) { d.vehicle.vx = d.vehicle.vz = 0; d.vehicle.burning = false; d.vehicle.heat = 0; } m.x = at.x; m.z = at.z; T.pump(1, 1 / 60, n > 97); } }
  window.result = T.renderer.info.render; window.done = true; })().catch((e) => { window.result = String(e.stack); window.done = true; });
