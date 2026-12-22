// A car running into the side of a moving motorcycle (main.ts, damage). Use with "?debug=1&racha=policeMoto|moto&hora=10".
// ARG: list of [motorcycle km/h, the car's km/h towards it]. Stops at the first one that takes the rider off.
(() => { const list = __ARG__, T = window.__tresvias, K = T.track, v = T.player, out = []; window.requestAnimationFrame = () => 0; T.renderer.render = () => {}; T.pump(200, 1 / 60, false); T.setAutopilot(false);
  const at = v.trackIndex + 300, h = K.heading(at), d = T.traffic.find((q) => !q.vehicle.ride), c = d.vehicle; let worst = 0; T.onCrash = null;
  for (const [mine, his] of list) { T.keys.clear(); const p = K.offset(at, K.layout.edge(at, 1) - 5); v.place(p.x, p.z, h, mine / 3.6); v.trackIndex = at; v.gear = 3;
    c.place(p.x + Math.cos(h) * 2.2 + Math.sin(h) * 1, p.z - Math.sin(h) * 2.2 + Math.cos(h) * 1, h, mine / 3.6); c.trackIndex = at; c.vx -= Math.cos(h) * (his / 3.6); c.vz += Math.sin(h) * (his / 3.6); d.waiting = false; d.aboard = true;
    const n = T.crashLog.length; T.pump(90, 1 / 60, false); out.push({ mine, his, dv: T.crashLog.slice(n).map((k) => +(k.dv ?? 0).toFixed(1)), down: !!v.fall, fell: v.fell, aboard: T.playerAboard }); if (v.fall) break; }
  window.result = out; window.done = true; })();
