// The score (game/music.ts). ARG='"levels"' measures every scene, slow and fast; '"game"' reads what the game
// asks for in each situation; '"cost"' how long 10 s take to compute; '["demo","http://localhost:5399"]' posts there a WAV of a shift: post, road, siren, chase, crash, night, racha.
(async () => {
  const T = window.__tresvias;
  const [what, address] = [__ARG__ ?? 'game'].flat();
  const RATE = 24000;
  async function play(seconds, at, crashes = [], road = false) {
    const context = new OfflineAudioContext(1, seconds * RATE, RATE);
    // Alone, at what the volume keys give at 70%; or through the road's own sound (its silent beds cost time).
    const out = context.createGain();
    out.gain.value = 3 * 0.7 * 0.7;
    out.connect(context.destination);
    const score = road ? new T.Score(context, new T.RoadAudio(context).master) : new T.Score(context, out);
    const log = [];
    // As in the game: the notes are written a moment ahead while it plays (all of them beforehand is far slower).
    const STEP = 0.1;
    const write = (t) => {
      for (let f = t; f < t + STEP - 1e-6; f += STEP / 4) {
        if (crashes.some((c) => c >= f && c < f + STEP / 4)) score.daze(0.8);
        score.update({ muffled: false, ...at(f) }, f);
      }
      const { scene, bpm } = score.now;
      if (log.at(-1)?.[1] !== scene) log.push([Math.round(t * 10) / 10, scene, bpm]);
    };
    write(0);
    for (let n = 1; n * STEP < seconds; n += 1) void context.suspend(n * STEP).then(() => { write(n * STEP); void context.resume(); });
    const began = performance.now();
    const buffer = await context.startRendering();
    return { cost: Math.round(performance.now() - began), data: [buffer.getChannelData(0)], log, bpm: score.now.bpm };
  }
  const stats = (data, from = 0) => {
    let sum = 0;
    let peak = 0;
    for (let i = from; i < data.length; i += 1) { sum += data[i] ** 2; peak = Math.max(peak, Math.abs(data[i])); }
    return { rms: +Math.sqrt(sum / (data.length - from)).toFixed(3), peak: +peak.toFixed(2) };
  };
  if (what === 'levels') {
    const out = {};
    await Promise.all(['title', 'postDay', 'postNight', 'road', 'response', 'chase', 'race'].flatMap((scene) => [0, 1].map(async (pace) => {
      const { data, bpm } = await play(14, () => ({ scene, pace }));
      out[`${scene} ${pace}`] = { ...stats(data[0], 6 * RATE), bpm };
    })));
    window.result = out;
  } else if (what === 'cost') {
    // Milliseconds of sound thread for 10 s of the busiest music, and the road's sound with it.
    const race = () => ({ scene: 'race', pace: 1 });
    window.result = { music: (await play(10, race)).cost, both: (await play(10, race, [], true)).cost };
  } else if (what === 'demo') {
    const story = [[12, 'postDay', 0, 0], [30, 'road', 0, 0.9], [40, 'response', 0.8, 1], [56, 'chase', 0.95, 1], [66, 'road', 0.05, 0], [78, 'postNight', 0, 0], [92, 'race', 0.2, 1]];
    const { data, log } = await play(92, (t) => {
      const n = story.findIndex(([end]) => t < end);
      const [end, scene, a, b] = story[n < 0 ? story.length - 1 : n];
      const start = n > 0 ? story[n - 1][0] : 0;
      return { scene, pace: a + ((b - a) * (t - start)) / (end - start) };
    }, [54]);
    const frames = data[0].length;
    const bytes = new Uint8Array(44 + frames * 2);
    const view = new DataView(bytes.buffer);
    const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF'); view.setUint32(4, 36 + frames * 2, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, frames * 2, true);
    for (let i = 0; i < frames; i += 1) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[0][i] * 1.8)) * 32767, true);
    // Too big to come back through run.mjs: sent to whoever listens at the address given.
    await fetch(address, { method: 'POST', mode: 'no-cors', body: new Blob([bytes]) });
    window.result = { log, ...stats(data[0]) };
  } else {
    const seen = {};
    const look = (name) => { const m = T.mood(); seen[name] = `${m.scene} ${m.pace.toFixed(2)}${m.muffled ? ' muffled' : ''}`; };
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }));
    seen.score = !!T.score;
    look('start');
    if (T.racha) { T.pump(60 * 12, 1 / 60, false); T.keys.add('KeyW'); T.pump(60 * 6, 1 / 60, false); look('racha'); }
    else {
      if (T.onFoot) T.getIn();
      T.pump(2, 1 / 60, false);
      look('aboard');
      T.setAutopilot(true); T.keys.add('KeyW'); T.pump(60 * 12, 1 / 60, false);
      look('driving');
      T.setSiren(true); look('siren');
      const near = T.traffic.find((d) => !d.waiting);
      if (near) { const v = near.vehicle; const p = T.player; v.x = p.x + 30; v.z = p.z; near.stop = { phase: 'fleeing', timer: 0, papers: {}, checked: false }; look('fugitive'); near.stop = undefined; }
      T.setSiren(false); T.crash(T.player, 14); seen.dazed = T.score.now.dazed;
      T.keys.clear();
      T.sky.hour = 23; if (T.player.speed < 8) look('night, stopped');
    }
    window.result = seen;
  }
  window.done = true;
})().catch((e) => { window.result = String(e && e.stack); window.done = true; });
