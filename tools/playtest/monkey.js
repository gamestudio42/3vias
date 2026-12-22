// Anyone at the keyboard: random keys, holds, clicks and wheel in whatever mode the page opened, with the
// menus and papers answered blindly. Reports errors, places that stop being numbers, falls out of the map and
// how long the player could not do anything. ARG: [seed, simulated minutes].
// ARG='[1,12]' node tools/playtest/run.mjs monkey "?livre=1&novo=1" monkey.js 80
(async () => { const [seed, minutes, start = ''] = __ARG__, T = window.__tresvias; window.requestAnimationFrame = () => 0; T.renderer.render = () => {};
  let s = seed * 7919; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); const pick = (a) => a[Math.floor(rnd() * a.length)];
  const DOWN = ['KeyW', 'KeyW', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'ArrowUp', 'ArrowDown', 'ShiftLeft'];
  const TAP = [...(start ? [] : ['KeyF', 'KeyF']), 'KeyE', 'KeyE', 'KeyR', 'KeyT', 'KeyI', 'KeyB', 'KeyL', 'KeyZ', 'KeyX', 'KeyV', 'KeyJ', 'KeyK', 'KeyY', 'KeyC', 'KeyG', 'KeyH', 'KeyO', 'KeyP', 'KeyQ', 'Tab', 'Escape', 'Escape', 'Enter', 'Enter', 'Backspace', 'F1', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ...'1234567890'.split('').map((d) => 'Digit' + d)];
  // Enter starts the racha over, which reloads the page.
  const RACHA = location.search.includes('racha'); if (RACHA) TAP.splice(0, TAP.length, ...TAP.filter((c) => c !== 'Enter'));
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: /^Key|^Digit/.test(code) ? code.replace(/^(Key|Digit)/, '').toLowerCase() : code, bubbles: true, cancelable: true }));
  const canvas = document.querySelector('canvas'); const mouse = (type, button = 0) => canvas.dispatchEvent(new MouseEvent(type, { button, clientX: rnd() * innerWidth, clientY: rnd() * innerHeight, bubbles: true }));
  const errors = {}, odd = new Set(), seen = { aboard: 0, foot: 0, moto: 0, frozen: 0 }; let last = [], clock = T.sky.hour, still = 0, worst = 0, worstAt = ''; const traps = {}; const screens = () => [...document.querySelectorAll('body > *')].filter((e) => e.id !== 'dash' && e.tagName !== 'SCRIPT' && e.tagName !== 'CANVAS' && getComputedStyle(e).display !== 'none' && e.innerText?.trim()).map((e) => (e.id || e.className) + ':' + e.innerText.trim().slice(0, 30).replace(/\n/g, '/')).join(' | ');
  const guard = (what, f) => { try { f(); } catch (e) { const k = `${e.message} @ ${(e.stack ?? '').split('\n').slice(1, 4).map((l) => l.trim().replace(/http.*\/src\//, '')).join(' < ')}`; (errors[k] ??= { n: 0, after: [...last].slice(-6).join(' ') }).n += 1; } };
  window.onerror = (m, f, l) => { (errors['evento: ' + m + ' ' + l] ??= { n: 0, after: [...last].slice(-6).join(' ') }).n += 1; };
  const held = new Set(); const steps = minutes * 60 * 2;
  // 'viatura' or 'moto': begins aboard, on the road.
  if (start && T.onFoot) { const v = start === 'moto' ? T.parked.find((c) => c.model.kind === 'policeMoto') : T.player; T.onFoot.x = v.x + Math.cos(v.heading) * (v.halfWidth + 0.6); T.onFoot.z = v.z - Math.sin(v.heading) * (v.halfWidth + 0.6); T.getIn(); const K = T.track, i = K.nearest(v.x, v.z).index, q = K.offset(i, K.layout.home(i, 1)); T.player.place(q.x, q.z, K.heading(i), 8); T.player.trackIndex = i; T.player.ignition = true; }
  for (let n = 0; n < steps; n += 1) {
    if (rnd() < 0.5) { const c = pick(DOWN); if (held.has(c)) { held.delete(c); key('keyup', c); } else { held.add(c); key('keydown', c); } }
    if (rnd() < 0.45) { const c = pick(TAP); last.push(c); guard(c, () => { key('keydown', c); key('keyup', c); }); }
    if (rnd() < 0.2) guard('mouse', () => { mouse('mousemove'); const b = pick([0, 0, 2]); last.push('clique' + b); mouse('mousedown', b); mouse('mouseup', b); });
    guard('quadro', () => T.pump(15, 1 / 30, false));
    if (last.length > 40) last = last.slice(-20);
    const p = T.player, w = T.onFoot ?? p; if (![p.x, p.z, p.heading, w.x, w.z, T.sky.hour, T.base.budget].every(Number.isFinite)) { odd.add('posição ou número inválido após ' + last.slice(-5).join(' ')); break; }
    T.traffic.forEach((d) => { if (!Number.isFinite(d.vehicle.x + d.vehicle.z)) odd.add('trânsito inválido: ' + d.vehicle.model.kind); });
    if (T.base.budget < 0) odd.add('verba negativa');
    if (T.onFoot) seen.foot += 1; else if (p.model.kind === 'policeMoto') seen.moto += 1; else seen.aboard += 1;
    // The clock standing still for long: some screen holds the game and nothing random gets out of it.
    if (T.sky.hour === clock) { still += 0.5; seen.frozen += 1; if (still > worst) { worst = still; worstAt = last.slice(-4).join(' '); }
      // Someone who wants out presses Escape, then Enter: whatever still holds after that is a trap.
      if (still > 3) { let out = false; const what = screens(); for (const c of RACHA ? ['Escape', 'Escape'] : ['Escape', 'Escape', 'Enter', 'Escape', 'Enter', 'Escape']) { const h = T.sky.hour; key('keydown', c); key('keyup', c); await new Promise((r) => setTimeout(r, 5)); guard('sair', () => T.pump(3, 1 / 30, false)); if (T.sky.hour !== h) { out = true; break; } } if (!out) traps[what] = (traps[what] ?? 0) + 1; else still = 0; } } else still = 0; clock = T.sky.hour;
    if (n % 40 === 0) await new Promise((r) => setTimeout(r)); }
  held.forEach((c) => key('keyup', c));
  window.result = { mode: T.racha ? 'racha' : T.gameMode, seed, errors, odd: [...odd], seen, traps, worst, worstAt, day: T.shift, hour: +T.sky.hour.toFixed(1), traffic: T.traffic.length, act: T.act.now?.order ?? T.act2.now?.id ?? null }; window.done = true; })();
