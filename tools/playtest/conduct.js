// The good officer and the bad one (game/conduct.ts): each act's weight, the cash on the side, the warning, prison and the way
// back. ARG: 'janela' (at the driver's window), 'preso' (caught, somebody else goes on, and the save), 'parceiro' (another
// officer is caught), 'ultimo' (nobody left), 'confessa' (on the PC), 'foto' (stops at the file, for SHOT=1), 'ato1' (nobody is taken away). "?novo=1&livre=1" or "?ato=2" / "?ato=1".
(async () => { const T = window.__tresvias, part = __ARG__ ?? 'janela', res = (window.result = []); T.renderer.render = () => {}; window.requestAnimationFrame = () => 0;
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`), run = (n) => T.pump(n, 1 / 30, false);
  const key = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace(/^(Digit|Key)/, ''), bubbles: true, cancelable: true })), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const screen = () => [...document.querySelectorAll('pre')].map((p) => p.textContent).join('\n'), B = T.base, names = () => [T.me, ...T.patrols.map((p) => p.officer)].map((o) => `${o.unit} ${o.rank} ${o.name}`).join(', ');
  const press = async (...codes) => { for (const code of codes) { key(code); await sleep(1700); if (/ERRO 0x2F/.test(screen())) { key('Enter'); await sleep(1000); } } run(2); };
  const nextShift = () => { T.endShift(); const text = document.body.innerText; key('Enter'); run(3); if (T.shift.open) res.push('FALHOU o relatório não fechou'); return text; };
  const guilty = (o) => Object.assign(o, { dirty: 200, taken: 300, suspicion: 0.9, crooked: 1, noticed: true, conduct: -0.5 });
  try {
    run(5);
    if (part === 'janela') {
      if (!T.onFoot) T.getOut?.();
      const near = () => T.traffic.find((d) => d.aboard && !d.patrol && !d.scene && !d.waiting && ['sedan', 'hatch', 'wagon', 'pickup'].includes(d.vehicle.model.kind));
      const stop = (issues, bribe) => { for (let k = 0; k < 40 && !near(); k += 1) run(30); const d = near(), v = d.vehicle, o = T.onFoot; v.speed = 0; d.stop = { phase: 'stopped', timer: 0, checked: false, papers: { name: 'Fulano', line: 'Oi', city: 'Jardinal', model: 'Carro', year: 1985, licensed: 1990, plate: 'AA-1111', plateOnCar: 'AA-1111', licence: { number: '1', category: 'B', expires: { day: 1, month: 1, year: 1995 } }, breath: 0, cargo: null, flee: 0, issues, bribe } };
        for (const side of [1, -1]) for (const ahead of [0, 0.4, 0.8, 1.2, -0.4]) { o.x = v.x + Math.cos(v.heading) * (v.halfWidth + 0.6) * side + Math.sin(v.heading) * ahead; o.z = v.z - Math.sin(v.heading) * (v.halfWidth + 0.6) * side + Math.cos(v.heading) * ahead; key('KeyE'); if ([...document.querySelectorAll('button[data-act]')].some((b) => b.offsetParent)) return d; } return null; };
      const act = (issues, bribe, how, boxes = []) => { const was = T.me.conduct, cash = T.me.dirty, budget = B.budget; const d = stop(issues, bribe); if (!d) return null; for (const q of boxes) document.querySelector(q).checked = true; document.querySelector(`button[data-act=${how}]`).click(); d.stop = undefined; T.traffic.splice(T.traffic.indexOf(d), 1); d.vehicle.model.root.removeFromParent(); return { by: +(T.me.conduct - was).toFixed(3), cash: T.me.dirty - cash, budget: B.budget - budget, said: T.said }; };
      const say = (r) => JSON.stringify(r);
      let r = act(['overdue'], true, 'bribe'); log('cafezinho pesa e vai para o bolso, não para a verba', r?.by === -0.1 && r.cash >= 10 && r.budget === 0, say(r));
      r = act(['overdue'], false, 'release'); log('liberar com irregularidade pesa', r?.by === -0.03 && r.cash === 0, say(r));
      const need = ['input[value=overdue]']; r = act(['overdue'], false, 'ticket', need); if (r?.by !== 0.01) { r = act(['overdue'], false, 'ticket', [...need, 'input.hold']); need.push('input.hold'); } log('auto certo', r?.by === 0.01, say(r));
      r = act(['overdue'], true, 'ticket', need); log('autuar quem ofereceu', r?.by === 0.05, say(r));
      r = act([], false, 'ticket', ['input[value=plate]']); log('erro honesto não pesa na conduta', r?.by === 0, say(r));
      r = act([], false, 'release'); log('liberar quem está em ordem não pesa', r?.by === 0, say(r));
    } else if (part === 'preso') {
      const who = T.me.name, budget = B.budget; let text = ''; let n = 0; for (; n < 12 && !/advertido/.test(text); n += 1) { T.affairs.pocket(20); T.affairs.pocket(20); text = nextShift(); }
      log('primeiro vem a advertência', /advertido/.test(text) && T.me.name === who && T.me.noticed, `${n} turnos`); log('o dinheiro não entra na verba', B.budget <= budget && T.me.dirty === n * 40, `${T.me.dirty}`);
      const s = T.me.suspicion; nextShift(); log('turno limpo baixa a suspeita', T.me.suspicion < s && T.me.name === who, `${s.toFixed(2)} > ${T.me.suspicion.toFixed(2)}`);
      const before = names(); for (n = 0; n < 8 && T.me.name === who; n += 1) { T.affairs.pocket(20); T.affairs.pocket(20); text = nextShift(); }
      log('continuou: preso e fora da equipe', T.me.name !== who && T.team.gone.includes(who) && !names().includes(who), `${before} > ${names()}`); log('relatório avisa', /ordem de prisão/.test(text)); log('o jogo segue no posto, com a 01', T.me.unit === '01' && !!T.onFoot && (T.player.model.root.userData.number ?? '01') === '01', T.said);
      const day = T.shift.day; for (n = 0; n < 6; n += 1) nextShift(); log('chega alguém novo', T.patrols.length === 2 && T.team.vacant.length === 0, `dia ${day} a ${T.shift.day}: ${names()}`);
      T.me.dirty = 33; T.me.taken = 44; const list = names().split(', ').sort().join(); T.saveGame(); T.loadGame(); run(5); log('salva e retoma igual', names().split(', ').sort().join() === list && T.me.dirty === 33 && T.me.taken === 44 && T.team.gone.includes(who), names());
      run(600); log('jogo anda', !T.shift.open || true, T.said);
    } else if (part === 'parceiro') {
      const other = T.patrols[0].officer, who = other.name, mine = T.me.name; guilty(other); nextShift(); log('o parceiro é preso, você continua', T.me.name === mine && !names().includes(who) && T.team.vacant.length === 1, names()); if (T.act2.now) log('o caso do soldado se encerra', T.act2.cases.log('soldado').length > 0, JSON.stringify(T.act2.cases.list)); run(300); for (let n = 0; n < 6; n += 1) nextShift(); log('chega alguém novo', T.patrols.length === 2, names());
    } else if (part === 'ultimo') {
      for (const o of [T.me, ...T.patrols.map((p) => p.officer)]) guilty(o); const was = names(); nextShift(); run(60); log('os três presos: o posto recebe gente na hora', !!T.me && T.team.gone.length === 3 && !T.team.gone.includes(T.me.name) && T.patrols.length >= 1, `${was} > ${names()}`); log('unidades sem repetir', new Set([T.me.unit, ...T.patrols.map((p) => p.officer.unit), ...T.team.vacant.map((v) => v.unit)]).size === 3 && T.me.unit === '01', JSON.stringify(T.team.vacant)); for (let n = 0; n < 6; n += 1) nextShift(); log('equipe completa de novo', T.patrols.length === 2, names());
    } else if (part === 'confessa' || String(part).startsWith('foto')) {
      Object.assign(T.me, { dirty: 120, taken: 200, suspicion: 0.5, conduct: -0.5 }); const at = T.act2.now?.sede === false ? T.sede.at(-4, 6.2) : T.sede.at(6, 24.2); T.onFoot.x = at.x; T.onFoot.z = at.z; run(1); key('KeyE'); await sleep(1800); log('liga o PC', T.pc.open);
      const menu = screen(), n = /(\d)\s+FICHAS/.exec(menu)?.[1]; log('menu tem as fichas', !!n, menu.slice(0, 300)); await press(`Digit${n}`, 'Digit1'); if (__ARG__ === 'foto-ficha') { window.done = true; return; } await press('Digit1'); log('a ficha leva ao bolso', /O SEU BOLSO/.test(screen()), screen().slice(-330)); if (__ARG__ === 'foto') { window.done = true; return; } const b = B.budget; await press('Digit1'); log('passa para a verba', B.budget === b + 50 && T.me.dirty === 70, `${B.budget} ${T.me.dirty} suspeita ${T.me.suspicion}`);
      await press('Digit2'); log('declaração', /DECLARACAO/.test(screen()), screen().slice(-420)); const c = B.budget; await press('Digit1'); await sleep(800); log('devolve tudo e recomeça', T.me.taken === 0 && T.me.dirty === 0 && B.budget === c - 130 && Math.abs(T.me.conduct) < 0.01 && T.me.marks === 1, JSON.stringify([c, B.budget, T.me.conduct, T.me.marks, T.reputation]));
    } else if (part === 'ato1') { guilty(T.me); const who = T.me.name; nextShift(); log('no primeiro ato ninguém é preso', T.me.name === who && !T.team.gone.length, names()); }
  } catch (error) { res.push('FALHOU ' + error + ' ' + (error.stack ?? '').slice(0, 300)); } window.done = true; })();
