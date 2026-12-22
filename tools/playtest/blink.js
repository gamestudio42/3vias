// Paint that blinks on the racha's row: each vehicle in ARG (numbers in the row; [] for all) turns once in small steps, and a pixel
// counts when it changes for one frame and is back in the next. Edges give a few by themselves; two faces fighting give patches (`patch`: with blinking neighbours).
{ const P = window.__tresvias.carPicker, list = __ARG__.length ? __ARG__ : P.cars.map((_, n) => n), out = {};
  window.requestAnimationFrame = () => 0;
  const gl = P.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  for (const n of list) {
    for (let k = 0; k < 40; k++) P.draw(0.2, n, '#2a5aa8', w / h);
    const shots = []; let blinks = 0, patch = 0, worst = 0;
    for (let k = 0; k < 420; k++) {
      P.draw(1 / 30, n, '#2a5aa8', w / h);
      const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); shots.push(px); if (shots.length > 3) shots.shift();
      if (shots.length < 3) continue;
      const [a, b, c] = shots, on = new Uint8Array(w * h);
      const far = (p, q, i) => Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]);
      for (let y = Math.floor(h * 0.4); y < h; y++) for (let x = Math.floor(w * 0.3); x < w * 0.7; x++) { const i = y * w + x; if (far(a, b, i * 4) > 60 && far(b, c, i * 4) > 60 && far(a, c, i * 4) < 25) { on[i] = 1; blinks++; } }
      let here = 0; for (let i = w; i < w * (h - 1); i++) if (on[i] && on[i - 1] + on[i + 1] + on[i - w] + on[i + w] >= 2) here++;
      patch += here; worst = Math.max(worst, here);
    }
    out[P.cars[n].name] = { blinks, patch, worst };
  }
  window.result = { size: [w, h], ...out }; window.done = true; }
