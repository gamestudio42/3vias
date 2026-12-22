// A photo of the rider's pose, from the side: ARG [lean, pitch in degrees]. Use with SHOT=1 and "?debug=1&racha=moto&hora=10".
{ const [lean, pitch] = __ARG__, T = window.__tresvias, v = T.player, c = T.view.camera; window.requestAnimationFrame = () => 0;
  T.pump(2, 1 / 60, true);
  // After the frame the browser had already asked for.
  setTimeout(() => { v.ride.lean = v.ride.wanted = lean; v.ride.pitch = (pitch * Math.PI) / 180; v.sync(0);
  T.traffic.forEach((d) => (d.vehicle.model.root.visible = false)); const s = Math.sin(v.heading), k = Math.cos(v.heading), y = v.model.root.getWorldPosition(c.position.clone()).y;
  c.position.set(v.x - k * 6 + s * 1.5, y + 2, v.z + s * 6 + k * 1.5); c.lookAt(v.x, y + 1.05, v.z); c.fov = 36; c.near = 0.5; c.updateProjectionMatrix(); c.updateMatrixWorld();
  T.renderer.render(T.scene, c); window.result = 'ok'; window.done = true; }, 400); }
