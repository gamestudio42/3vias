// A motorcycle going down and breaking up (game/fall.ts). Use with "?debug=1&racha=policeMoto&hora=10" or racha=moto.
// ARG: [km/h, "carro" | "lado" | "solta", seconds]: into the back of a stopped car, its corner, or only let go.
// With SHOT=1 it stops where the bike lies, the camera on it.
(() => { const [kmh, what, seconds = 12] = __ARG__, T = window.__tresvias, K = T.track, v = T.player; window.requestAnimationFrame = () => 0;
  const at = v.trackIndex + 60, p = K.offset(at, K.layout.edge(at, 1) - 2.2), h = K.heading(at); v.place(p.x, p.z, h, kmh / 3.6); v.trackIndex = at; v.neutral = false;
  const parts = v.model.parts.length, log = [];
  if (what === 'carro' || what === 'lado') { const d = T.traffic.find((q) => q.vehicle.model.kind !== 'moto' && q.vehicle.model.kind !== 'policeMoto'); const c = d.vehicle; d.waiting = false; c.model.root.visible = true; const f = what === 'lado' ? 0.7 : 0; c.place(p.x + Math.sin(h) * 14 + Math.cos(h) * f, p.z + Math.cos(h) * 14 - Math.sin(h) * f, h + (what === 'lado' ? 0.5 : 0), 0); c.trackIndex = at + 14; d.aboard = false; }
  else if (what === 'solta') v.goDown(1);
  const from = { x: v.x, z: v.z }; let peak = 0, flips = 0, still = null, badHeight = 0;
  for (let n = 0; n < seconds * 30; n++) { T.pump(1, 1 / 30, false); if (!v.fall) continue; peak = Math.max(peak, v.fall.height); flips = Math.max(flips, Math.abs(v.fall.flip)); if (n % 15 === 0 && log.length < 14) log.push([+(v.speed * 3.6).toFixed(0), +(v.roll * 57.3).toFixed(0), +(v.fall.flip * 57.3).toFixed(0), +v.fall.height.toFixed(1), v.model.parts.filter((q) => q.hp > 0).length]); if (still === null && v.speed < 0.2) still = +(n / 30).toFixed(1); }
  T.pump(1, 1 / 30); T.pump(20, 1 / 30);
  window.result = { down: !!v.fall, rider: !!v.model.rider, aboard: T.playerAboard, slid: +Math.hypot(v.x - from.x, v.z - from.z).toFixed(1), still, peak: +peak.toFixed(2), turnsOver: +(flips / 6.283).toFixed(2), tumbles: v.tumbles, parts: `${v.model.parts.filter((q) => q.hp > 0).length}/${parts}`, wheels: v.model.wheels.filter(Boolean).length, screen: !!v.model.windscreen, burning: v.burning, onSide: +Math.abs(Math.sin(v.roll)).toFixed(2), lying: +Math.abs(Math.cos(v.fall?.flip ?? 0)).toFixed(2), log };
  window.done = true; })();
