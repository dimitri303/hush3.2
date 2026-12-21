// Coordinates are in the original 640 x 427 turntable artwork. Only the
// printing turns. Keep the studio reflection and the metal spindle stationary.
export function drawVinyl(ctx, r, angle) {
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.scale(r.w / 640, r.h / 427);
  ctx.translate(289, 231.5);
  ctx.beginPath();
  ctx.ellipse(0, 0, 149, 23.5, 0, 0, 2 * Math.PI);
  ctx.rect(5, -14, -10, 15);
  ctx.clip('evenodd');
  ctx.scale(1, .167);
  ctx.rotate(angle);
  // The asymmetric label and fine lead-out marks show speed even at room scale.
  ctx.fillStyle = '#ffda95';
  ctx.textAlign = 'center';
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillText('HUSH', 0, -19, 57);
  ctx.fillStyle = '#ffbf79';
  ctx.beginPath();
  ctx.arc(0, 32, 5, 0, 2 * Math.PI);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,154,.7)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 42, .4, 2.74);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,226,178,.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 59, 2.1, 3.25);
  ctx.stroke();
  // Short arcs of groove wear rotate under the fixed window reflection.
  ctx.strokeStyle = 'rgba(221,199,178,.32)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 121, .28, .74);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 115, .17, .56);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(166,175,205,.24)';
  ctx.beginPath();
  ctx.arc(0, 0, 88, 3.4, 4.25);
  ctx.stroke();
  ctx.restore();
}

// Both resolutions of the cabinet share the same 1536 x 1024 layout.
let dialLight;
function needle(ctx, x, level) {
  ctx.save();
  ctx.translate(x, 749);
  ctx.beginPath();
  ctx.rect(-30, -32, 60, 32);
  ctx.clip();
  // Mask the fixed pointers below the painted scale with the dial's amber light.
  if (!dialLight) {
    dialLight = ctx.createRadialGradient(0, 2, 1, 0, 2, 33);
    dialLight.addColorStop(0, '#ffdf83');
    dialLight.addColorStop(.45, '#ffab31');
    dialLight.addColorStop(.75, '#b85808');
    dialLight.addColorStop(1, '#592704');
  }
  ctx.fillStyle = dialLight;
  ctx.beginPath();
  ctx.moveTo(-24, 1);
  ctx.lineTo(-17, -16);
  ctx.quadraticCurveTo(0, -22, 17, -16);
  ctx.lineTo(24, 1);
  ctx.fill();
  ctx.fillStyle = '#7d3b10';
  ctx.font = 'bold 5px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VU', 0, -4);
  ctx.rotate(-.94 + 1.88 * level);
  ctx.fillStyle = '#321708';
  ctx.beginPath();
  ctx.moveTo(-1.7, 0);
  ctx.lineTo(-.85, -28);
  ctx.lineTo(.85, -28);
  ctx.lineTo(1.7, 0);
  ctx.fill();
  ctx.fillStyle = '#fff2ba';
  ctx.fillRect(-.9, -29, 1.8, 4);
  ctx.restore();
}

export function drawMeters(ctx, r, state) {
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.scale(r.w / 1536, r.h / 1024);
  needle(ctx, 370, state.vuLeft);
  needle(ctx, 444, state.vuRight);
  ctx.restore();
}
