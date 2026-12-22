// The rider's weight on a motorcycle (game/ride.ts). Use with "?debug=1&racha=moto". ARG: ["figures"], on a flat plain: top speed,
// stops and the front wheel for each place of the body; or ["road", arrow, seconds, brakeAt, liftAt] on the real road with the
// real keys: arrow "ArrowUp", "ArrowDown" or "", S from second brakeAt (0 = never), W let go above liftAt degrees (0 = never).
(async () => { const [what, arrow, seconds, brakeAt, liftAt] = __ARG__, T = window.__tresvias, v = T.player; window.requestAnimationFrame = () => 0;
  const deg = (r) => Math.round((r * 180) / Math.PI);
  if (what === 'figures') {
    const { Vehicle } = await import('/src/game/vehicle.ts');
    const plain = { locate: () => ({ index: 0, lateral: 0, surface: 'asphalt' }), onRamp: { near: () => null }, relief: { grade: () => 0, bankAt: () => 0 }, land: { height: () => 0 }, layout: { edge: () => 1e6 }, tx: () => 0, tz: () => 1, ditchSlope: () => 0 };
    const run = (lean, speed, limit, drive) => { const b = new Vehicle(v.model, v.spec); b.place(0, 0, 0, speed); b.ride.wanted = b.ride.lean = lean; b.gear = speed > 20 ? 5 : 1; let peak = 0, up = null, t = 0;
      for (; t < limit; t += 1 / 240) { drive(b, t); b.step(1 / 240, plain); b.fuel = b.tank; peak = Math.max(peak, b.ride.pitch); if (up === null && b.ride.frontUp) up = +t.toFixed(2); if (b.ride.fallen || (b.brake && b.speed < 0.3)) break; }
      return { kmh: Math.round(b.speed * 3.6), m: +Math.hypot(b.x, b.z).toFixed(1), t: +t.toFixed(2), up, peak: deg(peak), fell: b.ride.fallen, yaw: deg(b.heading) }; };
    const out = {}, flat = (b) => (b.throttle = 1), stop = (b) => ((b.brake = 1), (b.throttle = 0));
    for (const [name, lean] of [['forward', 1], ['middle', 0], ['back', -1]]) out[name] = { top: run(lean, 25, 60, flat).kmh, stop100: run(lean, 27.78, 20, stop), stop60: run(lean, 16.7, 20, stop), start: run(lean, 0, 8, flat), from40: run(lean, 11.1, 8, flat), from60: run(lean, 16.7, 8, flat), from80: run(lean, 22.2, 8, flat) };
    out.held = run(-1, 5, 12, (b) => (b.throttle = b.ride.pitch < 0.25 && b.ride.rate < 0.8 ? 1 : 0));
    window.result = out;
  } else {
    const log = []; let peak = 0, top = 0, fell = null; T.setAutopilot(true); T.pump(181, 1 / 60, false); T.keys.add('KeyW'); if (arrow) T.keys.add(arrow);
    for (let f = 1; f <= seconds * 60; f++) { const braking = brakeAt && f > brakeAt * 60;
      if (braking || (liftAt && deg(v.ride.pitch) > liftAt)) T.keys.delete('KeyW'); else T.keys.add('KeyW'); if (braking && v.speed > 0.5) T.keys.add('KeyS'); else T.keys.delete('KeyS');
      T.pump(1, 1 / 60, false); peak = Math.max(peak, v.ride.pitch); top = Math.max(top, v.speed); if (v.ride.fallen && fell === null) fell = +(f / 60).toFixed(2);
      if (f % 60 === 0) log.push([Math.round(v.speed * 3.6), deg(v.ride.pitch), +v.lateral.toFixed(1), deg(v.roll)]); }
    T.pump(2, 1e-4); window.result = { top: Math.round(top * 3.6), peak: deg(peak), fell, rider: !!v.model.rider, wrecked: v.wrecked, log, panel: [...document.querySelectorAll('body > div')].map((d) => d.textContent).find((t) => /RACHA {2}|BATEU|PRESO/.test(t)) };
  }
  window.done = true; })().catch((e) => { window.result = String(e); window.done = true; });
