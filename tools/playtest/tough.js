// The same head-on blow with and without the patrol's reinforcement (VehicleSpec.tough): dents, engine and parts lost.
{ const T = window.__tresvias, K = T.track, out = (window.result = []), at = 600;
  for (const tough of [1, 1.5]) for (const speed of [8, 14, 20]) {
    T.reset(); const v = T.player, spec = v.spec; v.spec = { ...spec, tough };
    const d = T.traffic.find((q) => !q.waiting && q.vehicle.model.kind === 'hatch') ?? T.traffic.find((q) => !q.waiting);
    const h = K.heading(at), p = K.offset(at, 0), q = K.offset(at, 0); T.stream.update(p.x, p.z, true);
    v.place(p.x, p.z, h, speed); v.trackIndex = at; const parts = v.model.parts.length;
    d.vehicle.place(q.x + Math.sin(h) * 6, q.z + Math.cos(h) * 6, h, 0); d.vehicle.trackIndex = at;
    T.pump(60, 1 / 60, false);
    out.push({ tough, speed, dents: +Object.values(v.dents).reduce((a, b) => a + b, 0).toFixed(1), health: v.health, engine: v.engine, parts: parts - v.model.parts.length, wrecked: v.wrecked });
    v.spec = spec; }
  window.done = true; }
