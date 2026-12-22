// What the officer carries, along the bottom on foot (ui/footHud.ts). ARG null for the whole test, or a photo with SHOT=1:
// 'armado' (vest, FAL in hand, reloading), 'ht' (the handset up), 'janela' (the dash with its radio).
// SIZE=1024x600 node tools/playtest/run.mjs foothud "?livre=1&novo=1" foothud.js 60
(async () => { const T = window.__tresvias, part = __ARG__, res = (window.result = []); window.requestAnimationFrame = () => 0; const V = T.view;
  const log = (name, ok, more = '') => res.push(`${ok ? 'ok ' : 'FALHOU '}${name}${more !== '' ? ' · ' + more : ''}`), key = (code) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })), go = (n = 3) => T.pump(n, 1 / 60);
  const el = document.querySelector('#foot'), text = () => el.innerText.replace(/\s+/g, ' '), on = () => getComputedStyle(el).display !== 'none', box = (q) => document.querySelector(q).getBoundingClientRect(), dash = () => getComputedStyle(document.querySelector('#dash')).display !== 'none';
  const over = (a, b) => a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  try { go(); const d = T.player, door = () => { T.onFoot.x = d.x + Math.cos(d.heading) * (d.halfWidth + 0.7); T.onFoot.z = d.z - Math.sin(d.heading) * (d.halfWidth + 0.7); go(); };
    if (part) { T.me.kit.vest = true; T.me.kit.long = 'fuzil'; T.me.hurt = 0.35; T.pocket.smokes = 7; if (part === 'janela') { door(); key('KeyR'); } if (part === 'ht') key('KeyR'); if (part === 'armado') key('Digit4'); go(60); await new Promise((r) => setTimeout(r, 500)); window.result = text(); window.done = true; return; }
    log('aparece a pé', on(), text()); const r = el.getBoundingClientRect(); log('cabe na tela', r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, `${Math.round(r.width)} de ${innerWidth}`); log('sem tapar a linha de aviso', !over(r, box('#hud')));
    for (const pic of el.querySelectorAll('img')) if (pic.src.length < 200) log('figura vazia', false);
    key('Digit1'); go(); log('revólver na mão', !!el.querySelector('.gun.on') && T.armed === 'revolver'); for (let n = 0; n < 6; n += 1) { T.fire(); go(40); } log('gasta e recarrega', /RECARREGANDO/.test(text()), text()); go(180); log('recarregado', /6\/6/.test(text())); key('Digit1');
    T.me.kit.long = 'fuzil'; T.me.kit.vest = true; go(); log('arma longa e colete', /FAL.*20\/20.*COLETE/.test(text())); T.me.kit.long = null; T.me.kit.vest = false;
    const spread = T.kit.spread; void spread; key('Digit7'); go(); log('cigarro', T.pocket.smokes === 9 && /x9/.test(text()), T.said); key('Digit7'); go(); log('um de cada vez', T.pocket.smokes === 9); go(300); T.me.fatigue = 0.5; key('Digit8'); go(); log('chiclete', T.pocket.gum === 4 && T.me.fatigue < 0.46, T.said);
    key('F2'); go(); log('F2 troca a câmera', V.rigName === 'perto', T.said); key('F2'); go(); log('e volta', V.rigName === 'medio');
    door(); log('na janela, rádio da viatura e sem painel do carro', /VIATURA/.test(text()) && !dash()); key('KeyR'); go(); const m = box('#radiomenu'); log('R traz o painel com o rádio', dash() && !on() && m.width > 0 && m.left >= 0 && m.right <= innerWidth && m.top >= 0, `${Math.round(m.left)},${Math.round(m.top)}`); key('KeyR'); go(); log('e guarda', !dash() && on());
    T.getIn(); go(); log('na viatura some', !on() && dash());
  } catch (e) { res.push('ERRO ' + e.stack); } window.done = true; })();
