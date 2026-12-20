// The phosphor surface in tv.webp spans x=130..460, y=85..385.
// Work in those local 330 x 300 units so the mask scales with the layout.
export function clipTube(ctx, r) {
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.scale(r.w / 330, r.h / 300);
  ctx.beginPath();
  ctx.moveTo(26, 27);
  ctx.bezierCurveTo(80, 9, 234, 0, 300, 5);
  ctx.quadraticCurveTo(321, 6, 323, 22);
  ctx.bezierCurveTo(330, 65, 330, 234, 324, 275);
  ctx.quadraticCurveTo(322, 292, 305, 293);
  ctx.bezierCurveTo(226, 300, 82, 295, 25, 288);
  ctx.quadraticCurveTo(13, 286, 11, 272);
  ctx.bezierCurveTo(0, 212, 0, 101, 13, 43);
  ctx.quadraticCurveTo(15, 32, 26, 27);
  ctx.closePath();
  ctx.restore();
  ctx.clip();
}

// Horizontal lines converge to the left. Vary the height of each column
// with whole source pixels and a bounded draw count at every zoom.
export function projectTube(ctx, r, frame) {
  ctx.save();
  clipTube(ctx, r);
  const scale = Math.abs(ctx.getTransform().a);
  const columns = r.w * scale < 90 ? 54 : 108;
  const width = r.w / columns;
  const height = r.h / 300;
  for (let i = 0; i < columns; i++) {
    const u = (i + .5) / columns;
    const top = 18 - 25 * u;
    const bottom = 290 + 12 * u;
    const left = i * frame.width / columns;
    const right = (i + 1) * frame.width / columns;
    ctx.drawImage(frame, left, 0, right - left, frame.height,
      r.x + i * width, r.y + top * height, width, (bottom - top) * height);
  }
  ctx.restore();
}

let _gradCrtGlass, _gradCrtEdge, _crtScanPattern;
export function drawTubeFinish(cx, r, t) {
  cx.save();
  // Gentle convex glass sheen.
  cx.globalCompositeOperation = 'screen';
  if (!_gradCrtGlass) {
    _gradCrtGlass = cx.createRadialGradient(
      r.x + r.w * 0.34, r.y + r.h * 0.22, 0,
      r.x + r.w * 0.34, r.y + r.h * 0.22, r.w * 0.95
    );
    _gradCrtGlass.addColorStop(0, 'rgba(255,255,255,0.105)');
    _gradCrtGlass.addColorStop(0.28, 'rgba(160,220,255,0.040)');
    _gradCrtGlass.addColorStop(1, 'rgba(0,0,0,0)');
  }
  cx.fillStyle = _gradCrtGlass;
  cx.fillRect(r.x, r.y, r.w, r.h);

  // CRT scanlines — single fillRect with a cached 1×3 repeat pattern.
  cx.globalCompositeOperation = 'source-over';
  cx.globalAlpha = 0.16;
  if (!_crtScanPattern) {
    const pc = document.createElement('canvas');
    pc.width = 1; pc.height = 3;
    const pc2 = pc.getContext('2d');
    pc2.fillStyle = '#000';
    pc2.fillRect(0, 0, 1, 1);
    _crtScanPattern = cx.createPattern(pc, 'repeat');
  }
  cx.fillStyle = _crtScanPattern;
  cx.fillRect(r.x, r.y, r.w, r.h);

  // Subtle rolling light band.
  cx.globalAlpha = 0.08;
  cx.globalCompositeOperation = 'screen';
  const bandY = r.y + ((t * 18) % (r.h + 30)) - 15;
  const band = cx.createLinearGradient(0, bandY - 10, 0, bandY + 10);
  band.addColorStop(0, 'rgba(0,0,0,0)');
  band.addColorStop(0.5, 'rgba(190,230,255,0.55)');
  band.addColorStop(1, 'rgba(0,0,0,0)');
  cx.fillStyle = band;
  cx.fillRect(r.x, bandY - 10, r.w, 20);

  // Darkened tube edges, so video feels inside glass.
  cx.globalAlpha = 1;
  cx.globalCompositeOperation = 'source-over';
  if (!_gradCrtEdge) {
    _gradCrtEdge = cx.createRadialGradient(
      r.x + r.w * 0.5, r.y + r.h * 0.5, r.h * 0.25,
      r.x + r.w * 0.5, r.y + r.h * 0.5, r.w * 0.78
    );
    _gradCrtEdge.addColorStop(0, 'rgba(0,0,0,0)');
    _gradCrtEdge.addColorStop(1, 'rgba(0,0,0,0.36)');
  }
  cx.fillStyle = _gradCrtEdge;
  cx.fillRect(r.x, r.y, r.w, r.h);

  cx.restore();
}
