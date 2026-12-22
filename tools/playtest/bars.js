// The motorcycles' handlebars in the dashboard's place (owner, 21/12). Use with "?debug=1&livre=1&hora=10" for the PRB's and
// "?racha=moto" for the 125. ARG: "cliques" (every control answers its own click, at 3 window widths), or a photo with SHOT=1:
// "foto", "curva", "deita", "atras", "noite", "alerta", "acelera", "freia", "marcha". "filme" returns the strip frame by frame (WebP data URLs), for a GIF. "espelhos" puts a car behind on each side and looks for it in the mirrors. "suave" measures the bars going into and out of a bend, "curvas" films it. "balao" checks that the radio's balloon never covers the rider. "maos" checks the throttle, brake and clutch hands.
(async () => { const part = __ARG__ ?? 'foto', T = window.__tresvias, res = (window.result = []); window.requestAnimationFrame = () => 0;
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`);
  try {
    const run = (sec) => T.pump(Math.round(sec * 30), 1 / 30, false), draw = (n = 2) => T.pump(n, 1 / 30);
    if (T.player.model.kind !== 'moto') {
      const bike = T.parked.find((v) => v.model.kind === 'policeMoto'); log('tem moto da PRB', !!bike);
      if (!T.onFoot) T.getOut(); draw(1); T.onFoot.x = bike.x + Math.cos(bike.heading) * (bike.halfWidth + 0.7); T.onFoot.z = bike.z - Math.sin(bike.heading) * (bike.halfWidth + 0.7); T.getIn(); run(0.2);
      const K = T.track, at = K.strands.find((s) => s.code === 'RE-34').first + 4600, p = K.offset(at, K.layout.edge(at, 1) - 1.8);
      T.player.place(p.x, p.z, K.heading(at), 0); T.player.trackIndex = at; T.stream.update(p.x, p.z, true); T.view.settle(K.heading(at));
    }
    T.player.ignition = true; run(0.3); draw();
    const bars = T.dash.bars; log('guidão no lugar do painel', !!bars, `${document.querySelector('#dash').clientHeight} px`);
    if (part === 'cliques') {
      const canvas = document.querySelector('#dash'), menu = document.querySelector('#radiomenu');
      const read = () => ({ ...T.dashState() });
      const does = { farol: (a, b) => a.lamps !== b.lamps, giroflex: (a, b) => a.giroflex !== b.giroflex, sirene: (a, b) => a.sirenTone !== b.sirenTone, holofote: (a, b) => a.searchlight !== b.searchlight, alerta: (a, b) => a.hazardOn !== b.hazardOn, ignicao: (a, b) => a.ignition !== b.ignition, setaBaixo: (a, b) => a.indicator !== b.indicator && b.indicator === 'left', setaCima: (a, b) => a.indicator !== b.indicator && b.indicator === 'right', radio: () => menu.classList.contains('open') };
      for (const lean of [0, 1, -1]) { T.player.ride.lean = lean; T.player.ride.wanted = lean; T.pump(1, 1 / 1000);
        for (const zone of bars.clickable) { const name = zone.userData.action; const r = canvas.getBoundingClientRect(); const c = zone.getWorldPosition(zone.position.clone()).project(bars.camera);
          const { width: w, height: h } = zone.geometry.parameters; const wrong = [];
          // The middle and near the four corners.
          for (const [dx, dy] of [[0, 0], [-0.4, -0.35], [0.4, -0.35], [-0.4, 0.35], [0.4, 0.35]]) { const q = zone.localToWorld(zone.position.clone().set(dx * w, dy * h, 0)).project(bars.camera);
            const x = r.left + ((q.x + 1) / 2) * r.width, y = Math.min(r.bottom - 1, r.top + ((1 - q.y) / 2) * r.height);
            const a = read(); window.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, bubbles: true })); T.pump(1, 1 / 1000); const b = read(); const hit = Object.keys(does).filter((k) => does[k](a, b)); if (hit.join() !== name) wrong.push(`${dx},${dy}→${hit.join() || 'nada'}`);
            // Back to where it was.
            menu.classList.remove('open'); if (name.startsWith('seta') || name === 'alerta') { if (T.dashState().indicator) { const k = { left: 'KeyZ', right: 'KeyX', hazard: 'KeyV' }[T.dashState().indicator]; window.dispatchEvent(new KeyboardEvent('keydown', { code: k })); T.pump(1, 1 / 1000); } } }
          const px = ((w / 2) * canvas.clientHeight) / 0.66; log(`corpo ${lean}: ${name}`, wrong.length === 0, `${Math.round(px)} px de largura ${wrong.join(' ')}`); void c; } }
      // Above the fairing the click still belongs to the road.
      log('fora do guidão o clique é da pista', !T.dash.onDash({ clientX: 5, clientY: canvas.getBoundingClientRect().top + 5 }));
    } else if (part === 'filme') {
      const shot = () => { draw(1); res.push(document.querySelector('#dash').toDataURL('image/webp', 0.8)); };
      const bike = T.player.model.kind === 'moto'; if (bike) run(5); T.player.place(T.player.x, T.player.z, T.player.heading, bike ? 8 : 17); draw(20); res.length = 0;
      for (let n = 0; n < 8; n++) shot(); T.keys.add('KeyW'); for (let n = 0; n < 62; n++) shot(); T.keys.delete('KeyW'); for (let n = 0; n < 6; n++) shot(); T.keys.add('KeyS'); for (let n = 0; n < 24; n++) shot(); T.keys.delete('KeyS'); for (let n = 0; n < 10; n++) shot();
    } else if (part === 'espelhos') {
      // Two vehicles behind, one to each side: each mirror has to change on its own side when they go.
      if (T.player.model.kind === 'moto') run(5);
      const v = T.player, g = () => { const p = bars.behind.image, d = p.getContext('2d').getImageData(0, 0, p.width, p.height).data, half = [0, 0]; for (let i = 0; i < d.length; i += 4) half[(i / 4) % p.width < p.width / 2 ? 0 : 1] += Math.abs(d[i] - was[i]) + Math.abs(d[i + 1] - was[i + 1]); was = d.slice(); return half; };
      let was = new Uint8ClampedArray(1e6); const near = T.traffic.filter((d) => !d.waiting).slice(0, 1).map((d) => d.vehicle), put = (side) => { v.place(v.x, v.z, v.heading, 0); near[0].place(v.x - Math.sin(v.heading) * 7 + Math.cos(v.heading) * side, v.z - Math.cos(v.heading) * 7 - Math.sin(v.heading) * side, v.heading, 0); T.pump(4, 1e-4); };
      put(60); g(); put(60); const still = g(); put(2.6); const left = g(); put(60); g(); put(-2.6); const right = g();
      log('parado, o espelho não muda', still[0] + still[1] < 3000, still.join(' ')); log('carro à esquerda aparece no da esquerda', left[0] > left[1] * 2 && left[0] > 3000, left.join(' ')); log('carro à direita aparece no da direita', right[1] > right[0] * 2 && right[1] > 3000, right.join(' '));
      put(2.6);
    } else if (part === 'suave') {
      const at = (goal, frames) => { const list = []; for (let n = 0; n < frames; n++) { T.pump(1, 1 / 60); list.push([bars.turn.at, Math.tanh(T.dashState().steer * 7)]); } return list; };
      T.player.place(T.player.x, T.player.z, T.player.heading, 14); at(0, 30); T.keys.add('KeyA'); const into = at(1, 45); T.keys.delete('KeyA'); T.keys.add('KeyD'); const over = at(-1, 45); T.keys.delete('KeyD'); const out = at(0, 60);
      const all = [...into, ...over, ...out], step = (k) => Math.max(...all.slice(1).map((p, i) => Math.abs(p[k] - all[i][k]))), kick = (k) => Math.max(...all.slice(2).map((p, i) => Math.abs(p[k] - 2 * all[i + 1][k] + all[i][k])));
      res.push(`guidão: maior passo ${step(0).toFixed(3)}, maior tranco ${kick(0).toFixed(3)}; direção crua: passo ${step(1).toFixed(3)}, tranco ${kick(1).toFixed(3)}`);
      log('entra e sai da curva sem tranco', kick(0) < 0.03 && step(0) < 0.12); log('acompanha a direção', into.at(-1)[0] > 0.5 && over.at(-1)[0] < -0.5, `${into.at(-1)[0].toFixed(2)} e ${over.at(-1)[0].toFixed(2)}`); // After such a flick the bike may slide and countersteer by itself (main.ts, `assist`): the bars show that too.
      log('segue a direção na saída', Math.abs(out.at(-1)[0] - out.at(-1)[1]) < 0.15, `${out.at(-1)[0].toFixed(2)} para ${out.at(-1)[1].toFixed(2)}`);
      T.player.place(T.player.x, T.player.z, T.player.heading, 14); at(0, 30); T.keys.add('KeyA'); const tap = Math.max(...at(1, 12).map((p) => p[0])); T.keys.delete('KeyA'); const back = at(0, 90).at(-1); log('de uma curva leve volta ao meio', tap > 0.15 && Math.abs(back[0]) < 0.1, `${tap.toFixed(2)} e depois ${back[0].toFixed(2)}`);
    } else if (part === 'curvas') {
      const shot = () => { draw(1); res.push(document.querySelector('#dash').toDataURL('image/webp', 0.8)); }, hold = (code, frames) => { T.keys.add(code); for (let n = 0; n < frames; n++) shot(); T.keys.delete(code); };
      if (T.player.model.kind === 'moto') run(5); T.player.place(T.player.x, T.player.z, T.player.heading, 14); draw(20); res.length = 0;
      hold('KeyW', 14); T.keys.add('KeyW'); hold('KeyA', 16); T.keys.delete('KeyW'); hold('KeyS', 8); T.keys.add('KeyW'); hold('KeyD', 22); T.keys.delete('KeyW'); for (let n = 0; n < 20; n++) shot();
    } else if (part === 'balao') {
      const box = document.querySelector('#balloon'); if (T.player.model.kind === 'moto') run(5); T.keys.add('KeyW'); let low = 0, seen = 0, hits = 0, nearest = 1e9;
      for (const speed of [0, 12, 25, 40, 52]) { T.player.place(T.player.x, T.player.z, T.player.heading, speed); for (let n = 0; n < 24; n++) { draw(1); const r = box.getBoundingClientRect(); if (!r.width) continue; seen += 1;
        const p = T.player.model.root.getWorldPosition(T.player.model.root.position.clone()).project(T.view.camera), x = ((p.x + 1) / 2) * innerWidth, y = ((1 - p.y) / 2) * innerHeight; low = Math.max(low, y); nearest = Math.min(nearest, r.left - x);
        if (x > r.left - 25 && x < r.right + 25 && y > r.top - 30 && y < r.bottom + 30) hits += 1; } }
      log('balão nunca cobre a moto', seen > 20 && hits === 0, `${seen} quadros, ${hits} cobertos, folga ${Math.round(nearest)} px, moto até y ${Math.round(low)} de ${innerHeight}`);
    } else if (part === 'maos') {
      const right = bars.grips.find((g) => g.side > 0), left = bars.grips.find((g) => g.side < 0), key = (code, on) => (on ? T.keys.add(code) : T.keys.delete(code)), deg = (r) => `${Math.round(r * 57.3)}°`;
      if (T.player.model.kind === 'moto') run(5); // the racha holds the brake until the start
      T.player.place(T.player.x, T.player.z, T.player.heading, 12); draw(10); const rest = right.fingers[0].near.rotation.x;
      let clutched = 0, gears = new Set(); key('KeyW', true); for (let n = 0; n < 90; n++) { draw(1); gears.add(T.dashState().gear); clutched = Math.max(clutched, left.pull); }
      let open = 0; for (let n = 0; n < 30; n++) { draw(1); open = Math.max(open, right.fist.rotation.x); }
      log('acelerar gira a mão e a manopla juntas', open > 0.5 && right.fist.rotation.x === right.rubber.rotation.x, deg(open)); log('sem frear os dedos ficam fechados', right.pull === 0 && right.reach === 0);
      log('trocar de marcha puxa a embreagem', gears.size > 1 && clutched > 0.8, `${[...gears]} · ${clutched.toFixed(2)}`); log('e a mão esquerda não gira', left.fist.rotation.x === 0);
      key('KeyW', false); key('KeyS', true); draw(12); log('frear solta o acelerador e puxa o manete', right.fist.rotation.x < 0.05 && right.pull > 0.8, right.pull.toFixed(2)); log('com dois dedos', right.fingers.length === 2 && right.fingers[0].near.rotation.x !== rest);
      key('KeyS', false); draw(20); log('soltar fecha a mão', right.pull === 0 && right.reach === 0);
    } else {
      T.player.fuel = T.player.tank * 0.7; if (part === 'noite') T.sky.hour = 21; T.setSiren?.(part !== 'atras', false);
      if (part === 'curva') { T.keys.add('KeyA'); T.keys.add('KeyW'); }
      if (part === 'deita') { T.keys.add('ArrowUp'); T.keys.add('KeyW'); T.player.place(T.player.x, T.player.z, T.player.heading, 45); }
      if (part === 'atras') { T.keys.add('ArrowDown'); T.keys.add('KeyS'); T.player.place(T.player.x, T.player.z, T.player.heading, 25); }
      if (part === 'foto' || part === 'noite') T.player.place(T.player.x, T.player.z, T.player.heading, 22);
      if (part === 'alerta') window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
      if (['acelera', 'freia', 'marcha'].includes(part)) { T.player.place(T.player.x, T.player.z, T.player.heading, 20); T.keys.add(part === 'freia' ? 'KeyS' : 'KeyW'); draw(12); if (part === 'acelera') for (let n = 0; n < 60 && bars.twist.at < 0.98; n++) draw(1); if (part === 'marcha') for (let n = 0; n < 200 && bars.grips.find((g) => g.side < 0).pull < 0.9; n++) draw(1); return void (window.done = true); }
      run(0.6); if (part === 'alerta') for (let n = 0; n < 40 && !T.dashState().left; n++) T.pump(1, 1 / 60); if (part === 'noite') { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' })); T.sky.hour = 21; T.player.ignition = true; T.setSiren(true, false); run(0.3); } draw(3);
    }
  } catch (e) { res.push('ERRO ' + (e.stack ?? e)); }
  window.done = true; })();
