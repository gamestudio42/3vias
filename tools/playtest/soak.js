{ const list = __ARG__, secs = 120, T = window.__tresvias, K = T.track; T.renderer.render = () => {}; window.requestAnimationFrame = () => 0; const hist = new WeakMap(); const snap = () => { for (const d of T.traffic) { if (d.waiting) continue; const v = d.vehicle, h = hist.get(v) ?? []; h.push([v.trackIndex, +v.lateral.toFixed(1), +v.speed.toFixed(1), d.lane?.toFixed(1), d.turn ? (d.turn.go ? 'GO' : 'w') + (d.turn.fromSide ? 'S' : 'M') + (d.turn.right ? 'R' : 'L') : '', 'h' + d.vehicle.height.toFixed(1), d.stop?.phase ?? '', d.detour ? 'det' : ''].join()); if (h.length > 40) h.shift(); hist.set(v, h); } };
  const traces = []; let lastT = -9, clock = 0; T.onCrash = (v, o) => { if (clock - lastT < 3 || traces.length > 4) return; lastT = clock; const f = (x) => (hist.get(x) ?? []).filter((_, i, a) => (a.length - 1 - i) % 6 === 0); traces.push([v.model?.kind, f(v), o?.model?.kind ?? 'x', f(o)]); };

  const rows = (window.result = []); let slot = 0;
  const step = () => {
    if (slot >= list.length) { window.done = true; (Array.isArray(window.result) ? window.result : window.result.log).push({ traces }); return; }
    const m = typeof list[slot] === 'string' ? { name: 'ramp' + list[slot], main: K.ramps[+list[slot]].apex, side: 1 } : K.meets[list[slot]]; T.reset();
    const p = K.offset(m.main, -m.side * (K.layout.edge(m.main, -m.side) + (T.track.meets.some((o) => o !== m && o.name === m.name) ? 45 : 45))); if (m.name.startsWith('ramp')) { const q = K.offset(m.main, 48); p.x = q.x; p.z = q.z; } else if (K.meets.some((o) => o !== m && o.name === m.name)) { const q = K.offset(m.main + 60, -m.side * (K.layout.edge(m.main, -m.side) + 40)); p.x = q.x; p.z = q.z; }
    T.player.place(p.x, p.z, 0); T.player.trackIndex = m.main; T.stream.update(p.x, p.z, true);
    const c0 = T.crashLog.length, row = { name: m.name, i: list[slot], turns: 0, stuck: 0, wrecks: [] }, seen = new WeakSet(), still = new Map(); let t = 0;
    const chunk = () => { const a = performance.now();
      while (performance.now() - a < 400 && t < secs) { T.pump(6, 1 / 60, false); t += 0.1; clock += 0.1; snap();
        for (const d of T.traffic) { if (d.waiting) { still.delete(d); continue; }
          if (d.turn?.go && !seen.has(d.turn)) { seen.add(d.turn); row.turns++; if (d.turn.ramp) row.ramps = (row.ramps ?? 0) + 1; }
          if (d.vehicle.speed < 0.3 && d.aboard) { const s = (still.get(d) ?? 0) + 0.1; still.set(d, s); if (s > row.stuck) { row.stuck = Math.round(s); row.v = [d.vehicle.throttle, d.vehicle.brake, d.vehicle.fuel, d.stop?.phase].join(); row.near = T.traffic.filter((q) => !q.waiting && q !== d && Math.hypot(q.vehicle.x - d.vehicle.x, q.vehicle.z - d.vehicle.z) < 22).map((q) => [q.vehicle.model.kind, q.vehicle.trackIndex, +q.vehicle.lateral.toFixed(1), +q.vehicle.speed.toFixed(1), q.turn?.go].join()); row.who = [d.vehicle.model.kind, d.vehicle.trackIndex, +d.vehicle.lateral.toFixed(1), d.turn ? [d.turn.go, d.turn.fromSide, d.turn.right, Math.round(d.turn.time)] : null, d.vehicle.wrecked]; } } else still.delete(d);
          if ((d.vehicle.wrecked || !d.aboard) && !seen.has(d)) { seen.add(d); row.wrecks.push([d.vehicle.model.kind, d.vehicle.trackIndex, +d.vehicle.lateral.toFixed(1), Math.round(t)]); } } }
      if (t < secs) setTimeout(chunk, 5); else { row.n = T.traffic.filter((d) => !d.waiting).length; row.crashes = T.crashLog.slice(c0).map((c) => [c.kind, c.other, c.dv, c.index]); rows.push(row); slot++; setTimeout(step, 5); } };
    chunk(); };
  step(); }
