// The patrol through a crop: 'cane', 'coffee' or 'pasture', the last of ARG: ARG [mode, metres out, frames, speed, zoom, on foot, crop]. mode 'hurt' drives 100 m and says what it cost; 'measure' times drawn
// frames beside and inside the cane; 'photo' leaves it standing there; 'drive' runs through it.
{
  const [mode = 'measure', out = 12, frames = 120, speed = 16, zoom = 1, foot = false, crop = 'cane'] = __ARG__ ?? [];
  const T = window.__tresvias, K = T.track, gl = T.renderer.getContext();
  T.getIn?.();
  // The first long stretch with cane on a side, found from what stands (the row blocks).
  let found = null;
  if (crop === 'mata' || crop === 'eucalipto') {
    // No rows: a spot with plenty of its trees.
    for (let i = K.strands[0].first + 300; i < K.strands[0].last - 300 && !found; i += 200) { const c = K.offset(i, 0); T.stream.update(c.x, c.z, true); for (const piece of T.stream.pieces) { if (!piece.built || i < piece.from || i >= piece.to) continue; const thin = crop === 'eucalipto'; const trees = piece.built.colliders.filter((q) => q.mass === Infinity && q.radius === (thin ? 0.3 : 0.45)); if (trees.length > (thin ? 20 : 100)) { const t = trees[trees.length >> 1], at = K.locate(t.x, t.z, i); found = { i: at.index, side: Math.sign(at.lateral), count: trees.length }; } } }
  }
  const seen = [];
  for (let i = K.strands[0].first + 300; i < K.strands[0].last - 300 && !found; i += 200) {
    const c = K.offset(i, 0);
    T.stream.update(c.x, c.z, true);
    for (const piece of T.stream.pieces) {
      if (!piece.built || i < piece.from || i >= piece.to) continue;
      let mesh = null;
      piece.built.group.traverse((m) => { if (m.userData.crops?.[0].crop === crop && m.count > 400) mesh = m; });
      if (mesh) {
        const e = mesh.instanceMatrix.array;
        const slot = Math.floor(mesh.count / 60) * 30;
        const at = K.locate(e[slot * 16 + 12], e[slot * 16 + 14], i);
        found = { i: at.index, side: Math.sign(at.lateral), count: mesh.count };
      }
    }
  }
  const put = (o) => { const p = K.offset(found.i, found.side * (K.layout.edge(found.i, found.side) + o)); T.player.place(p.x, p.z, K.heading(found.i), 0); T.player.trackIndex = found.i; T.view.settle(T.player.heading); T.stream.update(p.x, p.z, true); T.pump(20, 1 / 60, false); T.pump(5, 1 / 60); };
  const time = (n) => { const px = new Uint8Array(4), all = []; for (let k = 0; k < n; k += 1) { const t = performance.now(); T.pump(1, 1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); all.push(performance.now() - t); } all.sort((a, b) => a - b); return { median: +all[n >> 1].toFixed(2), p95: +all[Math.floor(n * 0.95)].toFixed(2) }; };
  const drive = (n) => { const v = T.player, h = v.heading; for (let k = 0; k < n; k += 1) { v.vx = Math.sin(h) * speed; v.vz = Math.cos(h) * speed; T.pump(1, 1 / 60, false); } };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const result = { found, gpu: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) };
  if (found) {
    put(out);
    if (mode === 'measure') {
      // Blocks and canes turn about on the same spot, so whatever else the computer is doing weighs on both.
      const C = T.stream.crops;
      const versus = () => { const r = { blocks: [], canes: [] }; for (let k = 0; k < 6; k += 1) for (const kind of ['blocks', 'canes']) { if (C) { C.detailed = kind === 'canes'; C.stale = true; } if (crop === 'mata') T.stream.pieces.forEach((q) => q.built?.group.traverse((m) => { if (m.isInstancedMesh && m.geometry.index?.count > 200 && m.material.vertexColors) m.geometry.setDrawRange(0, kind === 'canes' ? Infinity : 60); })); T.pump(6, 1 / 60); r[kind].push(time(frames / 3).median); r[kind + 'Triangles'] = T.renderer.info.render.triangles; } for (const kind of ['blocks', 'canes']) r[kind] = r[kind].sort((a, b) => a - b).slice(1, 5).reduce((a, b) => a + b) / 4; return r; };
      result.beside = versus();
      put(out + 25);
      result.inside = versus();
      const v = T.player, h = v.heading, px = new Uint8Array(4), all = [];
      for (let k = 0; k < frames; k += 1) { v.vx = Math.sin(h) * speed; v.vz = Math.cos(h) * speed; const t = performance.now(); T.pump(1, 1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); all.push(performance.now() - t); }
      all.sort((a, b) => a - b);
      result.driving = { median: +all[frames >> 1].toFixed(2), p95: +all[Math.floor(frames * 0.95)].toFixed(2), ...T.renderer.info.render };
    } else if (mode === 'hurt') {
      // What 100 m of the crop cost at this speed, by car: health, lamps, front dents.
      const v = T.player, h = v.heading, was = v.health, lamps = () => v.model.lights.filter((l) => l.userData.broken).length, dark = lamps();
      let gone = 0;
      while (gone < 100 && !v.wrecked) { v.heading = h; v.vx = Math.sin(h) * speed; v.vz = Math.cos(h) * speed; T.pump(1, 1 / 60, false); gone += speed / 60; }
      result.hurt = { speed, metres: Math.round(gone), health: [+was.toFixed(3), +v.health.toFixed(3)], lamps: lamps() - dark, front: +v.dents.front.toFixed(1), parts: v.model.parts.filter((p) => !p.mesh.parent).length };
    } else if (mode === 'moto') {
      // A motorcycle from the traffic, sent in at this speed: does its rider stay on?
      let d = null;
      for (let k = 0; k < 60 && !d; k += 1) { T.pump(60, 1 / 60, false); d = T.traffic.find((q) => !q.waiting && q.aboard && q.vehicle.model.rider); }
      if (d) {
        const v = d.vehicle, h = K.heading(found.i), p = K.offset(found.i, found.side * (K.layout.edge(found.i, found.side) + out));
        v.place(p.x, p.z, h, 0); v.trackIndex = found.i;
        for (let k = 0; k < 90 && v.model.rider; k += 1) { v.heading = h; v.vx = Math.sin(h) * speed; v.vz = Math.cos(h) * speed; T.pump(1, 1 / 60, false); }
        result.moto = { speed, thrown: !v.model.rider };
      } else result.moto = 'none came';
    } else if (mode === 'drive') {
      T.view.zoomTarget = zoom;
      drive(frames);
      if (foot) { const v = T.player; T.player.place(v.x, v.z, v.heading, 0); T.pump(30, 1 / 60, false); T.getOut(); result.out = !!T.onFoot; }
      T.pump(90, 1 / 60, false);
    }
    else if (mode === 'check') {
      // Holds it back, stays laid after going away and back, and grows back on a new start.
      const C = T.stream.crops, v = T.player, h = v.heading;
      const coast = (o) => { put(o); v.vx = Math.sin(h) * speed; v.vz = Math.cos(h) * speed; T.pump(60, 1 / 60, false); return +v.speed.toFixed(2); };
      C.detailed = true;
      // Before the field starts there is only grass.
      const lanes = [25, 25];
      result.first = coast(lanes[0]);
      const laid = C.trails.size;
      result.again = coast(lanes[1]);
      result.laid = laid;
      T.keys.add('KeyW');
      put(32); T.pump(240, 1 / 60, false);
      result.throttle = +v.speed.toFixed(2);
      T.keys.delete('KeyW');
      put(25);
      const flat = C.stats[crop].flat;
      const away = K.offset(found.i + 1500, 0);
      T.player.place(away.x, away.z, h, 0); T.player.trackIndex = found.i + 1500; T.stream.update(away.x, away.z, true); T.pump(20, 1 / 60, false);
      result.awayFlat = C.stats[crop].flat;
      put(25);
      result.flat = [flat, C.stats[crop].flat];
      T.pump(2, 1 / 60);
      const start = performance.now();
      for (let k = 0; k < 200; k += 1) { C.cut = true; C.look(C.lookX, C.lookZ, 45); }
      result.layMs = +((performance.now() - start) / 200).toFixed(2);
      T.reset(); T.pump(5, 1 / 60, false);
      result.afterReset = C.stats;
    }
    result.crops = T.stream.crops?.stats;
    T.pump(2, 1 / 60);
  }
  window.result = result; window.done = true;
}
