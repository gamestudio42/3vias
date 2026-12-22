// The land from low down: looking across the road, from the post and along the road, for holes. ARG [road sample, null
// for the post, 'ramp' or 'above' for a way under the road, turn from the road in degrees, pitch], with SHOT=1.
// SHOT=1 ARG='[null,0,0]' node tools/playtest/run.mjs low "?livre=1&novo=1" low.js 40
(async () => { const T = window.__tresvias, [at, turn, pitch, far = 0.3, old = false] = __ARG__, K = T.track, V = T.view, ramp = K.ramps[0], i = typeof at === 'string' ? ramp.apex : at; window.requestAnimationFrame = () => 0;
  // `old`: without the ground's depth, to compare.
  if (old) { const g = T.stream.ground; g.material.depthWrite = false; g.children[0].visible = false; }
  try { let m = T.onFoot; if (i !== null) { const d = T.player; m.x = d.x + Math.cos(d.heading) * (d.halfWidth + 0.7); m.z = d.z - Math.sin(d.heading) * (d.halfWidth + 0.7); T.getIn(); const p = K.offset(i, K.layout.edge(i, 1) + 3); d.place(p.x, p.z, K.heading(i), 0); d.trackIndex = i; T.stream.update(p.x, p.z, true); T.pump(60, 1 / 60, false); T.getOut(); m = T.onFoot; }
    // In the cutting of the way under the road; or over it, from the car.
    if (at === 'ramp') { const q = ramp.points[Math.round(ramp.points.length * far)]; m.x = q.x; m.z = q.z; }
    if (at === 'above') { const q = ramp.points[Math.round(ramp.points.length * far)], d = T.player; m.x = d.x + Math.cos(d.heading) * (d.halfWidth + 0.7); m.z = d.z - Math.sin(d.heading) * (d.halfWidth + 0.7); T.getIn(); d.place(q.x, q.z, K.heading(i), 0); T.pump(90, 1 / 60); window.result = [d.height]; window.done = true; return; }
    const base = i === null ? T.base.facingRoad : K.heading(i) - Math.PI / 2; V.heading = base + (turn * Math.PI) / 180; T.pump(60, 1 / 60, false); V.pitch = pitch; T.pump(5, 1 / 60);
    window.result = [T.said, T.onFoot.height]; } catch (e) { window.result = String(e.stack); } window.done = true; })();
