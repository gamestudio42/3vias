// Frames drawn and timed (GPU included, readPixels) in the mode the page opened.
(async () => { const T = window.__tresvias, v = T.player, g = T.renderer.getContext(); const px = new Uint8Array(4); window.requestAnimationFrame = () => 0;
  if (T.onFoot) { T.onFoot.x = v.x + Math.cos(v.heading) * (v.halfWidth + 0.7); T.onFoot.z = v.z - Math.sin(v.heading) * (v.halfWidth + 0.7); }
  const measure = (n) => { const t = []; for (let k = 0; k < n; k += 1) { const a = performance.now(); T.pump(1, 1 / 60, true); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); t.push(performance.now() - a); } t.sort((a, b) => a - b); return { med: +t[n >> 1].toFixed(1), p95: +t[Math.floor(n * 0.95)].toFixed(1), calls: T.renderer.info.render.calls, tri: T.renderer.info.render.triangles }; };
  measure(60); const post = measure(200); let road = null;
  if (T.onFoot) T.getIn(); const K = T.track, i = K.along(K.nearest(v.x, v.z).index, 700, 0), q = K.offset(i, K.layout.home(i, 1)); v.place(q.x, q.z, K.heading(i), 20); v.trackIndex = i; v.ignition = true; T.setAutopilot(true); T.keys.add('KeyW'); T.stream.update(v.x, v.z, true); measure(60); road = measure(300);
  window.result = { mode: T.gameMode, post, road, gpu: (() => { const e = g.getExtension('WEBGL_debug_renderer_info'); return e && g.getParameter(e.UNMASKED_RENDERER_WEBGL); })() }; window.done = true; })();
