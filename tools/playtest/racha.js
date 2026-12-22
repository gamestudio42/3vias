// Runs the racha at ?racha=<id> (&rival=<id>&nivel=facil|normal|dificil) for ARG seconds on the autopilot, flat out, and reports how the two cars did.
{ const [seconds] = __ARG__, T = window.__tresvias; window.requestAnimationFrame = () => 0;
  const v = T.player, from = v.trackIndex, rival = T.traffic.find((d) => d.racer); T.setAutopilot(true); T.keys.add('KeyW');
  let top = 0, rivalTop = 0; const lead = []; for (let n = 0; n < seconds * 2; n++) { T.pump(30, 1 / 60, false); if (n % 20 === 19) lead.push(rival.vehicle.trackIndex - v.trackIndex); top = Math.max(top, v.speed); rivalTop = Math.max(rivalTop, rival.vehicle.speed); }
  T.pump(3, 1 / 60);
  window.result = { lead, kind: v.model.kind, same: T.player === v, metres: v.trackIndex - from, top: Math.round(top * 3.6), rival: rival.vehicle.trackIndex - from, rivalTop: Math.round(rivalTop * 3.6), wrecked: [v.wrecked, rival.vehicle.wrecked], rider: !!v.model.rider,
    panel: [...document.querySelectorAll('body > div')].map((d) => d.textContent).find((t) => /RACHA {2}|BATEU|PRESO|Enter corre/.test(t)) }; window.done = true; }
