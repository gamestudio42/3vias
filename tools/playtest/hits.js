// hit rate on one bandit standing in the open, and on one behind his car
(async () => { const T = window.__tresvias, K = T.track, H = T.heist, res = (window.result = []); T.renderer.render = () => {}; window.requestAnimationFrame = () => 0;
  try { const d = T.player; T.onFoot.x = d.x + Math.cos(d.heading) * (d.halfWidth + 0.7); T.onFoot.z = d.z - Math.sin(d.heading) * (d.halfWidth + 0.7); T.getIn();
  const i = 3000, p = K.offset(i, K.layout.edge(i, 1) + 3); d.place(p.x, p.z, K.heading(i), 0); d.trackIndex = i; T.stream.update(p.x, p.z, true); T.pump(30, 1 / 60, false); T.getOut(); const m = T.onFoot;
  document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', bubbles: true })); T.view.aimHeld = true;
  const h = K.heading(i), at = (far) => ({ x: d.x + Math.sin(h) * far + Math.cos(h) * 3, z: d.z + Math.cos(h) * far - Math.sin(h) * 3 }); const home = at(4); let mark = null;
  { const was = T.view.behind.bind(T.view); T.view.behind = (dt, a, ...more) => { if (mark) T.aimAt({ x: mark.x, y: mark.height + 1.2, z: mark.z }); was(dt, a, ...more); }; }
  let hits = 0; const was = H.fight.struck.bind(H.fight); H.fight.struck = (f, w) => { hits += 1; }; void was;
  for (const far of [5, 12, 20, 30]) { const q = at(4 + far), w = new T.Walker(q.x, q.z, h, '#803030'); const f = H.fight.join(w, 'bandit', 'revolver', { state: 'busy' }); mark = w; hits = 0; let shots = 0;
    for (let n = 0; n < 1200 && shots < 30; n += 1) { m.x = home.x; m.z = home.z; T.me.hurt = 0; f.state = 'busy'; w.x = q.x; w.z = q.z; T.pump(1, 1 / 60, false); if (n > 60 && n % 30 === 0) { m.kick = 0; T.fire(); if (m.kick === 1) shots += 1; } }
    res.push(`${far} m: ${hits} de ${shots}`); H.fight.leave(f); } } catch (e) { res.push(String(e.stack)); }
  window.done = true; })();
