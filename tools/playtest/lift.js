// After a fall the officer gets up, walks to the motorcycle, stands it up with F and rides on. Use with "?debug=1&livre=1&hora=10".
// ARG: [km/h when it goes down, "low" | "high", what is broken first: "" | "wheel" | "engine" | "fire"].
(() => { const [kmh, kind, broken] = __ARG__, T = window.__tresvias, K = T.track; window.requestAnimationFrame = () => 0; T.renderer.render = () => {};
  const press = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code })), pump = (s) => T.pump(Math.round(s * 60), 1 / 60, false), said = [];
  const note = () => said.at(-1) !== T.said && said.push(T.said);
  const bike = T.parked.find((v) => v.model.kind === 'policeMoto'); T.pump(30, 1 / 30, false); if (!T.onFoot) T.getOut();
  const o = bike.halfWidth + 0.7; T.onFoot.x = bike.x + Math.cos(bike.heading) * o; T.onFoot.z = bike.z - Math.sin(bike.heading) * o; press('KeyF'); pump(0.5);
  const start = K.strands.find((s) => s.last - s.first > 4000).first + 1800, p = K.offset(start, K.layout.edge(start, 1) - 5); for (const d of T.traffic) d.waiting = true;
  const v = T.player; v.place(p.x, p.z, K.heading(start), kmh / 3.6); v.trackIndex = start; v.gear = 4; T.stream.update(p.x, p.z, true); v.fuel = v.tank; if (!v.ignition) v.ignition = true;
  T.pump(2, 1 / 60, false); v.fell = kind; v.goDown(1); pump(0.1); const out = { mounted: v.model.kind, aboard: T.aboard, riderOff: !v.model.rider };
  if (broken === 'engine') v.health = 0.1; if (broken === 'fire') v.burning = true; if (broken === 'wheel') v.model.wheels[1] = null;
  let t = 0; for (; t < 40 && !T.onFoot; t += 0.25) { pump(0.25); note(); } out.upAfter = +t.toFixed(1); const him = T.onFoot;
  if (him) { out.walk = Math.round(Math.hypot(him.x - v.x, him.z - v.z)); press('KeyF'); pump(0.2); out.liftedFromAfar = v.fall?.raised != null && out.walk > 4;
    him.x = v.x + 1.3; him.z = v.z; Object.assign(out, { lay: Math.round(v.roll * 57.3), speedWhenUp: +v.speed.toFixed(2), wheels: v.model.wheels.map(Boolean).join() }); press('KeyF'); pump(0.9); note(); out.halfway = v.fall && Math.round(v.roll * 57.3); pump(1.5); note();
    out.up = !v.fall; out.back = !T.onFoot; out.rider = !!v.model.rider; out.health = +v.health.toFixed(2); out.pull = +v.steerBias.toFixed(3);
    if (out.up) { const q = K.offset(start + 60, K.layout.edge(start + 60, 1) - 5); v.x = q.x; v.z = q.z; v.trackIndex = start + 60; v.heading = K.heading(start + 60); T.setAutopilot(true); T.keys.add('KeyW'); pump(9); out.rides = { kmh: Math.round(v.speed * 3.6), fell: v.fell, wrecked: v.wrecked, lateral: +v.lateral.toFixed(1), roll: Math.round(v.roll * 57.3) }; } }
  note(); out.said = said; window.result = out; window.done = true; })();
