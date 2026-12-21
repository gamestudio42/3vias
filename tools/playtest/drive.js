{ const [from, to, vmax] = __ARG__, T = window.__tresvias, K = T.track; T.renderer.render = () => {}; window.requestAnimationFrame = () => 0;
  const d = (window.result = { max: 0, slow: 0, frames: 0, off: 0, geo: [] }); T.reset();
  const p = K.offset(from, K.layout.home(from, 1)); T.player.place(p.x, p.z, K.heading(from), 12); T.player.trackIndex = from; T.stream.update(p.x, p.z, true); T.setAutopilot(true); let n = 0;
  const chunk = () => { const a = performance.now();
    while (performance.now() - a < 400) { const v = T.player, i = v.trackIndex; let want = vmax;
      for (const s of [10, 30, 50, 70, 100]) { let h = K.heading(i + s + 15) - K.heading(i + s - 15); h = Math.abs(Math.atan2(Math.sin(h), Math.cos(h))); if (h > 0.01) { const w = Math.sqrt((3 * 30) / h); want = Math.min(want, Math.sqrt(w * w + 6 * s)); } }
      if (K.layout.kind(i) === 'dirt') want = Math.min(want, 12);
      for (const q of T.traffic) { if (q.waiting) continue; const o = q.vehicle, g = o.trackIndex - i; if (g > 0 && g < 90 && Math.abs(o.lateral - v.lateral) < 2.3) want = Math.min(want, Math.sqrt(Math.max(0, o.speed * Math.cos(o.heading - v.heading)) ** 2 + 8 * Math.max(0, g - 14))); }
      T.keys.clear(); if (v.speed < want - 0.5) T.keys.add('KeyW'); else if (v.speed > want + 2) T.keys.add('KeyS');
      for (let k = 0; k < 4; k++) { const b = performance.now(); T.pump(1, 1 / 60, false); const c = performance.now() - b; d.frames++; if (c > d.max) d.max = c; if (c > 16) d.slow++; }
      if (v.surface === 'grass') d.off++;
      if (++n % 600 === 0) d.geo.push([i, Math.round(v.speed), T.traffic.filter((q) => !q.waiting).length, T.renderer.info.memory.geometries]);
      if (i >= to || v.wrecked || d.frames > 60 * 900) { d.end = [i, v.wrecked, v.lateral]; d.crashes = T.crashLog; T.keys.clear(); window.done = true; return; } }
    setTimeout(chunk, 5); };
  chunk(); }
