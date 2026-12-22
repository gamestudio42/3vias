// Each officer's equipment and skills: the armoury's counter, the shelf, the handset and the torch
// on foot, practice, and the save (an old one starts a new game). ARG picks the part (regras, radio, foto-tela, foto-costas, foto-ficha, foto-ht):
// ARG='"regras"' node tools/playtest/run.mjs kit "?ato=1&dia=3" kit.js 60
(async () => { const T = window.__tresvias, K = T.kit, part = __ARG__ ?? 'regras'; const res = (window.result = []);
  // From the body, as a real key: sent to the window itself, its listeners would run in the wrong order.
  const key = (code) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace(/^(Digit|Key)/, ''), bubbles: true }));
  const run = (sec) => T.pump(Math.round(sec * 30), 1 / 30, false);
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`);
  const put = (p) => { T.onFoot.x = p.x; T.onFoot.z = p.z; T.pump(1, 1 / 30, false); };
  const worn = () => { const kit = T.onFoot.figure.children[1].getObjectByName('kit'); return kit ? kit.children.length : 0; };
  try {
    if (!T.onFoot) { T.getOut(); run(0.3); }
    const room = T.base.rooms.find((one) => one.kind === 'armas');
    const counter = () => { for (let i = 0; i < 24; i += 0.5) for (let j = -2; j < 12; j += 0.5) { const p = T.base.spot(i, j); if (T.base.insideWith('armas', 'balcao', p.x, p.z) === 'ok') return p; } return null; };
    const me = () => K.crew().find((one) => one === T.me);
    if (part === 'regras') {
      log('tem sala de armas', !!room && !!counter());
      put(T.base.spot(2, 2)); const away = K.change(0, 1, 1); log('arma longa só no balcão', !me().kit.long, away);
      put(counter()); K.open(); log('a tela abre e pausa', K.screen.open); key('Escape'); log('e fecha', !K.screen.open);
      const said = K.change(0, 1, 1); log('assina a escopeta', me().kit.long === 'escopeta', said);
      K.change(1, 1, 1); K.change(2, 1, 1); const guns = K.crew().map((one) => one.kit.long); log('duas por armário, a terceira é outra', guns.filter((g) => g === 'escopeta').length === 2 && guns[2] !== 'escopeta', guns.join());
      T.pump(1, 1 / 30, false); const slung = worn(); key('Digit2'); T.pump(1, 1 / 30, false); log('saca e some das costas', T.armed === 'escopeta' && worn() < slung, `${slung} → ${worn()}`); key('Digit2');
      const vest = worn(); K.change(0, 2, 1); T.pump(1, 1 / 30, false); log('colete aparece no boneco', worn() > vest); K.change(1, 2, 1); log('acabou o colete', /estoque/.test(K.change(2, 2, 1)) && !K.crew()[2].kit.vest);
      const b = T.base.budget; K.buy(2); log('compra um', T.base.budget === b - 25 && K.store.vest === 3, String(T.base.budget)); K.change(2, 2, 1); log('e equipa', K.crew()[2].kit.vest);
      const far = (m) => { put({ x: T.base.centre.x + m, z: T.base.centre.z }); };
      far(3000); T.player.place(T.base.centre.x, T.base.centre.z, 0, 0); log('HT novo pega a 3 km', K.radioOpen(), K.signal().toFixed(2)); far(13000); log('a 13 km não', !K.radioOpen());
      put(counter()); T.base.budget = 500; K.buy(5); far(13000); log('com a antena pega', K.radioOpen(), K.signal().toFixed(2));
      put(counter()); K.change(0, 3, 1); log('tira o HT', me().kit.radio === null); far(3000); T.offerCall(); log('sem HT não ouve', /não dá para ouvir/.test(T.said), T.said); T.answerCall(); log('nem responde', !T.call || T.call.phase === 'offered'); put(counter()); K.change(0, 3, -1); log('volta o HT', me().kit.radio === 'novo', String(me().kit.radio)); far(3000); if (!T.call) T.offerCall(); T.answerCall(); log('com HT responde a pé', T.call?.phase === 'going');
      put(counter()); key('Digit1'); run(1); const wide = K.spread, was = me().skills.pontaria; for (let n = 0; n < 200; n += 1) K.practise(T.me, 'pontaria', 0.03); log('treino para no teto do turno', Math.abs(me().skills.pontaria - was - 0.6) < 0.01, `${was} → ${me().skills.pontaria.toFixed(2)}`); log('a mira fecha', K.spread < wide, `${wide.toFixed(4)} → ${K.spread.toFixed(4)}`); key('Digit1');
      // Last of the live checks: moving the clock can end the shift, and its report takes the keys.
      T.sky.hour = 17.8; key('KeyL'); run(0.2); log('lanterna acende', K.torch > 5, String(K.torch)); key('KeyL'); run(0.1); log('e apaga', !K.torch); T.sky.hour = 10;
      const now = JSON.stringify(K.crew().map((one) => [one.name, one.skills, one.kit]).sort()); T.saveGame(); K.crew().forEach((one) => { one.kit = { long: null, vest: false, radio: null, torch: false }; one.skills = { pontaria: 0, volante: 0, faro: 0, calma: 0 }; }); T.loadGame(); log('salva e retoma', JSON.stringify(K.crew().map((one) => [one.name, one.skills, one.kit]).sort()) === now && K.store.vest === 3 && K.store.aerial);
      const save = JSON.parse(localStorage.getItem('tresvias.save.v1')); delete save.store; localStorage.setItem('tresvias.save.v1', JSON.stringify(save)); log('jogo salvo antigo é ignorado sem travar', T.loadGame() === false);
      const skills = JSON.stringify(me().skills); T.reset(); log('recomeçar não apaga o soldado', JSON.stringify(T.me.skills) === skills && T.me.kit.long === 'escopeta');
    } else if (part === 'radio') {
      const menu = document.querySelector('#radiomenu'), up = () => menu.classList.contains('open'); const car = T.player;
      put(T.base.spot(2, 2)); T.player.place(T.base.centre.x + 400, T.base.centre.z, 0, 0); T.pump(1, 1 / 30, false);
      key('KeyR'); log('a pé, R abre o HT', K.handset.open && !up()); T.offerCall(); key('Digit3'); log('3 atende', T.call?.phase === 'going' && !K.handset.open);
      const ride = (v, name) => { const o = v.halfWidth + 0.7; put({ x: v.x + Math.cos(v.heading) * o, z: v.z - Math.sin(v.heading) * o }); T.getIn(); run(0.3); log(`${name}: subiu`, !T.onFoot && T.player === v); const gear = v.awd;
        const offer = () => { if (T.call) T.call.phase = 'offered'; T.pump(1, 1 / 30); };
        offer(); key('KeyR'); log(`${name}: R abre o rádio`, up()); key('Digit4'); log(`${name}: 4 passa, sem mexer no 4x4`, (!T.call || /nenhuma outra|ninguém/.test(T.said)) && v.awd === gear && !up(), JSON.stringify([T.call?.phase, gear, v.awd, up(), T.said]));
        if (!T.call) T.offerCall(); offer(); key('KeyR'); key('Digit3'); log(`${name}: 3 atende`, T.call?.phase === 'going'); offer(); key('KeyY'); log(`${name}: Y atende`, T.call?.phase === 'going'); key('KeyR'); key('Escape'); log(`${name}: Esc fecha`, !up()); const same = T.player; key('Backspace'); log(`${name}: Backspace não recomeça à toa`, T.player === same); T.getOut(); run(0.2); };
      ride(car, 'viatura'); const bike = T.parked.find((v) => v.model.kind === 'policeMoto'); log('tem moto da PRB', !!bike); if (bike) ride(bike, 'moto');
    } else {
      if (part === 'foto-ht') { T.sky.hour = 17.99; for (let n = 0; n < 60 && !T.shift.open; n += 1) T.pump(6, 1 / 30, false); key('Enter'); T.pump(2, 1 / 30, false); T.sky.hour = 22; } for (let n = 0; n < 12; n += 1) key('Enter'); put(counter()); K.change(0, 1, 1); if (part !== 'foto-costas') K.change(0, 1, 1); K.change(0, 2, 1); K.practise(T.me, 'pontaria', 0.5); K.practise(T.me, 'calma', 0.3);
      if (part === 'foto-tela') { K.open(); key('ArrowDown'); }
      if (part === 'foto-ficha') { T.sede.cabinet(); key('Digit1'); }
      if (part === 'foto-costas' || part === 'foto-ht') { const i = T.track.nearest(T.base.centre.x, T.base.centre.z).index; put(T.track.offset(i + 60, T.track.layout.edge(i + 60, 1) + 5)); T.onFoot.heading = 0; if (part === 'foto-ht') { key('KeyL'); key('KeyR'); } run(1); }
      if (part === 'foto-pc') { T.pc.start(); }
    }
  } catch (e) { res.push('ERRO ' + (e.stack ?? e)); }
  window.done = true; })();
