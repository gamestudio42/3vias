// The central mirror: drives, puts a van and a patrol-following car behind, and times the picture.
// ARG: [track index (or 'subida', 'descida': the steepest), frames, metres back of the two vehicles, 'foot' to get out at the end]. With SHOT=1 the photo goes to test-results/.
{ let at = 0; const [index, frames, gaps = [9, 26], end = ''] = __ARG__, T = window.__tresvias, K = T.track; window.requestAnimationFrame = () => 0;
  if (typeof index === 'number') at = index; else { const want = index === 'subida' ? 1 : -1; let best = 0; for (const s of K.strands) for (let i = s.first + 200; i < s.last - 400; i += 20) { const g = want * K.relief.grade(i); if (g > best) { best = g; at = i; } } }
  if (!new URLSearchParams(location.search).has('racha')) {
    const p = K.offset(at, K.layout.home(at, 1)); T.player.place(p.x, p.z, K.heading(at), 14); T.player.trackIndex = at;
    T.view.settle(T.player.heading); T.stream.update(p.x, p.z, true); T.setAutopilot(true);
  }
  T.keys.add('KeyW'); T.pump(frames, 1 / 60, false);
  const v = T.player, near = T.traffic.filter((d) => !d.waiting).slice(0, 2);
  // Two of the traffic right behind, at 9 m in the lane and 26 m a lane to the car's left.
  near.forEach((d, n) => { const back = v.model.length / 2 + gaps[n], side = [0, 3.4][n];
    d.vehicle.place(v.x - Math.sin(v.heading) * back + Math.cos(v.heading) * side, v.z - Math.cos(v.heading) * back - Math.sin(v.heading) * side, v.heading, v.speed); });
  T.pump(2, 1 / 60);
  const gl = T.renderer.getContext(), px = new Uint8Array(4), original = T.renderer.render.bind(T.renderer);
  const time = (skip) => { let cost = 0; const calls = [];
    T.renderer.render = (s, c) => { const small = c !== T.view.camera && T.renderer.getScissorTest(); if (skip && small) return; original(s, c); calls.push(T.renderer.info.render.calls); };
    const a = performance.now(); for (let k = 0; k < 60; k++) { T.pump(1, 1e-4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } cost = (performance.now() - a) / 60;
    T.renderer.render = original; return { ms: +cost.toFixed(2), calls: calls.slice(-2) }; };
  time(false); window.result = { without: time(true), with: time(false), on: getComputedStyle(document.querySelector('#mirror')).display, kind: v.model.kind, speed: v.speed };
  if (end === 'foot') { T.keys.clear(); T.player.vx = T.player.vz = 0; T.getOut(); T.pump(30, 1 / 60); window.result.on = getComputedStyle(document.querySelector('#mirror')).display; }
  T.pump(2, 1e-4); window.done = true; }
