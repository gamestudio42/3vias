// The radio's voices (game/mutter.ts), through the game's own sound. ARG: null measures them; "amostra" gives
// back a sample (16-bit, base64, 24 kHz) in the result:
// ARG='"amostra"' node tools/playtest/run.mjs vozes "?debug=1&hora=10" voices.js 60 > saida.txt
(async () => { const T = window.__tresvias, what = __ARG__, RATE = 24000, res = [];
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`);
  const player = Object.create(T.player); const spec = T.player.spec;
  const drive = (on) => { for (const [key, value] of Object.entries({ running: on, rpm: on ? spec.redline * 0.62 : 900, throttle: on ? 0.8 : 0, speed: on ? 28 : 0 })) Object.defineProperty(player, key, { value, configurable: true }); };
  /** `lines`: [second, seed, text, clear]; `road(t)`: { on, siren, sirenFast } heard at that second. */
  async function play(seconds, lines, road = () => ({})) {
    const context = new OfflineAudioContext(1, seconds * RATE, RATE), audio = new T.RoadAudio(context); audio.setVolume(0.7);
    const heard = (t) => { const r = road(t); drive(!!r.on); audio.update({ x: player.x, z: player.z, rightX: 1, rightZ: 0, player, aboard: true, others: [], siren: !!r.siren, sirenFast: !!r.siren, ambulance: null, wet: 0 }); };
    let cost = 0; const say = (t) => { heard(t); for (const [at, seed, text, clear = 1] of lines) if (at >= t - 0.001 && at < t + 0.099) { const began = performance.now(); audio.radio({ seed, text, seconds: text.length / 42, clear }); cost = Math.max(cost, performance.now() - began); } };
    say(0); for (let n = 1; n < seconds * 10; n += 1) void context.suspend(n / 10).then(() => { say(n / 10); void context.resume(); });
    return { data: (await context.startRendering()).getChannelData(0), cost }; }
  const db = (data, from, to) => { let sum = 0; const a = Math.floor(from * RATE), b = Math.floor(to * RATE); for (let i = a; i < b; i += 1) sum += data[i] ** 2; return 10 * Math.log10(sum / (b - a) + 1e-9); };
  const peak = (data) => data.reduce((top, x) => Math.max(top, Math.abs(x)), 0);
  const call = 'Acidente com vítima na RE-34, km doze, sentido Franco. Viatura, pode atender?', central = 'Central · Op. Marlene', cap = 'Cap. Siqueira', moraes = 'Sd. Moraes', teodoro = 'Cb. Teodoro';
  try {
    if (what === 'amostra') {
      const lines = [[0.3, central, call], [3.2, moraes, 'QSL, Central. Viatura zero dois a caminho pela marginal.'], [6, cap, 'Sargento, o boletim de ontem ainda não chegou na minha mesa. Resolva isso hoje.'], [9.2, teodoro, 'Estou perto de Jardinal, o sinal aqui está muito ruim.', 0.25], [12.5, central, call], [15.5, moraes, 'QSL, Central. Chego em dois minutos.'], [19, central, 'Todas as viaturas, racha na RE-34, dois carros em alta velocidade.']];
      const { data } = await play(22, lines, (t) => ({ on: t > 11.5, siren: t > 17.8 }));
      const top = Math.max(1, peak(data) / 0.95), bytes = new Uint8Array(new Int16Array(data.map((x) => (x / top) * 32767)).buffer); let text = ''; for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      window.result = btoa(text); window.done = true; return; }
    const one = [[0.5, central, call]], span = [0.9, 2.4];
    const [voice, engine, both, siren, nothing] = await Promise.all([play(4, one), play(4, [], () => ({ on: true })), play(4, one, () => ({ on: true })), play(4, [], () => ({ on: true, siren: true })), play(4, [])]);
    const v = db(voice.data, ...span), e = db(engine.data, ...span), s = db(siren.data, ...span);
    log('ouve parado', v > db(nothing.data, ...span) + 12, `${v.toFixed(1)} dB, fundo ${db(nothing.data, ...span).toFixed(1)}`);
    log('acima do motor, sem cobrir (dono, 22/12: mais alto)', v > e && v < e + 5, `voz ${v.toFixed(1)}, motor ${e.toFixed(1)}, motor com sirene ${s.toFixed(1)} dB`); log('não estoura', peak(both.data) < 1, peak(both.data).toFixed(2));
    log('barato de fazer', voice.cost < 16, `${voice.cost.toFixed(1)} ms`);
    const row = await play(20, [0, 1, 2, 3, 4].map((n) => [0.5 + n * 2.5, central, call]).concat([]));
    const levels = [0, 1, 2, 3, 4].map((n) => db(row.data, 0.9 + n * 2.5, 2.4 + n * 2.5)); log('em sequência vai baixando', levels[4] < levels[0] - 3 && levels.every((x, n) => !n || x < levels[n - 1] + 0.5), levels.map((x) => x.toFixed(1)).join(' '));
    const all = await Promise.all([central, cap, moraes, teodoro, 'Superint. Valadares'].map(async (who) => { const { data } = await play(3, [[0.1, who, call]]); return `${who} ${db(data, 0.5, 1.9).toFixed(1)}`; })); log('todos no mesmo volume', Math.max(...all.map((x) => +x.split(' ').at(-1))) - Math.min(...all.map((x) => +x.split(' ').at(-1))) < 6, all.join(' | '));
    // In the game itself: who is heard, for how long, and that Enter cuts the voice.
    const said = [], proto = T.RoadAudio.prototype, { radio, hush } = proto; let cut = 0;
    proto.radio = function (line) { said.push(line); return radio.call(this, line); }; proto.hush = function () { cut += 1; return hush.call(this); };
    const key = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code })); key('ShiftLeft');
    const { racha } = Object.fromEntries(new URLSearchParams(location.search)), before = said.length; T.callAmbulance(); T.pump(10, 1 / 30, false); const heard = said.at(-1);
    log('a Central fala no jogo', said.length > before && heard.seed.startsWith('Central') && heard.clear === 1 && heard.seconds > 0.3, JSON.stringify(heard));
    if (!racha) { const n = cut; key('Enter'); log('Enter corta a voz', cut > n); T.pump(200, 1 / 30, false); const m = said.length; T.pump(60, 1 / 30, false); log('sem mensagem, sem voz', said.length === m || said.at(-1) !== heard); }
  } catch (error) { res.push('ERRO ' + (error.stack ?? error)); }
  window.result = res; window.done = true; })();
