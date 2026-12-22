// The racha's standing start. ARG: [how W is held in the count: revs to hold as a share of the red line (0 = no W,
// 1 = flat out), 'hold' or 'lift' (off W while the tyres spin), frame to stop at for a photo with SHOT=1: under 180 in the count, over it after the green]. Use with "?debug=1&racha=<kind>".
{ const [share, after, photo = 0] = __ARG__, T = window.__tresvias, v = T.player, rival = T.traffic.find((d) => d.racer).vehicle;
  window.requestAnimationFrame = () => 0;
  const w = (on) => (on ? T.keys.add('KeyW') : T.keys.delete('KeyW')), from = { x: v.x, z: v.z }, blue = { x: rival.x, z: rival.z };
  let creep = 0, frames = 0;
  T.pump(1, 1 / 60, false); const hint = [...document.querySelectorAll('div')].find((d) => /^RACHA\n3/.test(d.textContent) && !d.children.length)?.textContent.split('\n')[2];
  while (v.neutral && frames++ < 400 && !(photo && frames > photo)) { w(v.rpm < v.spec.redline * share); T.pump(1, 1 / 60, false); creep = Math.max(creep, v.neutral ? v.speed : 0); }
  const gone = (c, o) => +Math.hypot(c.x - o.x, c.z - o.z).toFixed(1), out = { frames, creep, spin0: +v.wheelspin.toFixed(1), at: [] };
  let spun = 0, slide = 0;
  for (let f = 1; f <= (photo ? Math.max(0, photo - 181) : 480); f++) { w(!(after === 'lift' && v.wheelspin > 0.5)); T.pump(1, 1 / 60, false);
    if (v.wheelspin > 0) spun = f / 60; slide = Math.max(slide, v.slideRear);
    if ([60, 120, 240, 480].includes(f)) out.at.push({ s: f / 60, m: gone(v, from), kmh: Math.round(v.speed * 3.6), gear: v.gear, rpm: Math.round(v.rpm), blue: gone(rival, blue) }); }
  if (photo) T.pump(2, 1e-4);
  window.result = { ...out, hint, spun, slide, lateral: +v.lateral.toFixed(1), wrecked: v.wrecked }; window.done = true; }
