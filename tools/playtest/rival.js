// The racha's rival by himself for ARG seconds (?debug=1&racha=<id>&rival=<id>&nivel=...): the player is kept 90 m behind, out of his way. How far he gets, and what he hits.
{ const [seconds] = __ARG__, T = window.__tresvias, K = T.track; window.requestAnimationFrame = () => 0;
  const d = T.traffic.find((q) => q.racer), r = d.vehicle, from = r.trackIndex; let top = 0; const at = [];
  const log = T.crashLog.length, trail = [];
  T.pump(200, 1 / 60, false); // the count and the start, side by side
  const start = r.trackIndex - from;
  for (let n = 0; n < seconds * 4 && !r.wrecked; n++) { T.pump(15, 1 / 60, false); top = Math.max(top, r.speed); trail.push([r.trackIndex - from, +r.lateral.toFixed(1), Math.round(r.speed * 3.6), +r.throttle.toFixed(1), +r.brake.toFixed(1), d.inner ? 'i' : 'o', 'aim ' + (d.aim ?? 0).toFixed(1), 'turned ' + Math.round((Math.atan2(Math.sin(r.heading - K.heading(r.trackIndex)), Math.cos(r.heading - K.heading(r.trackIndex))) * 180) / Math.PI), 'wheel ' + Math.round((r.steerTarget * 180) / Math.PI), 'slip ' + Math.round((r.slipAngleRear * 180) / Math.PI), T.traffic.filter((q) => q !== d && !q.waiting && Math.abs(q.vehicle.trackIndex - r.trackIndex) < 70 && Math.abs(q.vehicle.lateral) < 40).map((q) => [q.vehicle.model.kind, q.vehicle.trackIndex - r.trackIndex, Math.round(q.vehicle.lateral), Math.round(q.vehicle.speed * 3.6), q.direction].join(' ')).join('; ')].join()); if (n % 80 === 79) at.push(r.trackIndex - from);
    const i = r.trackIndex - 90; if (i > from) { const p = K.offset(i, r.lateral); T.player.place(p.x, p.z, K.heading(i), r.speed * 0.98); T.player.trackIndex = i; } }
  // The moment it begins to slide, or the last ones.
  const slide = trail.findIndex((line) => Math.abs(Number(/slip (-?\d+)/.exec(line)[1])) > 5), first = slide < 0 ? trail.length : slide;
  window.result = { start, at, end: r.trackIndex - from, top: Math.round(top * 3.6), wrecked: r.wrecked, crashes: T.crashLog.slice(log).slice(0, 4), trail: trail.slice(Math.max(0, first - 9), first + 3) }; window.done = true; }
