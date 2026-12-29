// Attitude indicator (artificial horizon), drawn like a glass-cockpit PFD.
const DEG = Math.PI / 180;

function fitCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

export function drawAttitude(canvas, { roll = 0, pitch = 0, yaw = 0 }) {
  const { ctx, w, h } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2;
  const R = Math.min(w, h) / 2 - 6;
  const ppd = R / 32; // pixels per degree of pitch

  // --- Moving sky/ground ---
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll * DEG);
  ctx.translate(0, pitch * ppd);

  const big = R * 8;
  const sky = ctx.createLinearGradient(0, -R * 2, 0, 0);
  sky.addColorStop(0, '#0d4f8f');
  sky.addColorStop(1, '#3b8fd9');
  ctx.fillStyle = sky;
  ctx.fillRect(-big, -big, big * 2, big);
  const gnd = ctx.createLinearGradient(0, 0, 0, R * 2);
  gnd.addColorStop(0, '#8a5a2b');
  gnd.addColorStop(1, '#4a2f15');
  ctx.fillStyle = gnd;
  ctx.fillRect(-big, 0, big * 2, big);

  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-big, 0);
  ctx.lineTo(big, 0);
  ctx.stroke();

  // Pitch ladder
  ctx.fillStyle = '#fff';
  ctx.font = `600 ${Math.max(10, R * 0.085)}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1.5;
  for (let p = -90; p <= 90; p += 5) {
    if (p === 0 || Math.abs(p - pitch) > 28) continue;
    const y = -p * ppd;
    const major = p % 10 === 0;
    const half = major ? R * 0.28 : R * 0.13;
    ctx.beginPath();
    ctx.moveTo(-half, y);
    ctx.lineTo(half, y);
    ctx.stroke();
    if (major) {
      ctx.textAlign = 'right';
      ctx.fillText(Math.abs(p), -half - 5, y);
      ctx.textAlign = 'left';
      ctx.fillText(Math.abs(p), half + 5, y);
    }
  }
  ctx.restore();

  // --- Fixed roll scale ---
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#fff';
  ctx.fillStyle = '#fff';
  ctx.lineWidth = 2;
  const arcR = R * 0.86;
  ctx.beginPath();
  ctx.arc(0, 0, arcR, (-90 - 60) * DEG, (-90 + 60) * DEG);
  ctx.stroke();
  for (const a of [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60]) {
    const len = Math.abs(a) === 30 || Math.abs(a) === 60 ? R * 0.1 : R * 0.055;
    const ang = (a - 90) * DEG;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * arcR, Math.sin(ang) * arcR);
    ctx.lineTo(Math.cos(ang) * (arcR + len), Math.sin(ang) * (arcR + len));
    ctx.stroke();
  }
  // Zero mark
  ctx.beginPath();
  ctx.moveTo(0, -arcR - 1);
  ctx.lineTo(-R * 0.05, -arcR - R * 0.09);
  ctx.lineTo(R * 0.05, -arcR - R * 0.09);
  ctx.closePath();
  ctx.fill();

  // Roll pointer (moves with bank)
  ctx.rotate(-roll * DEG);
  ctx.fillStyle = '#ffb400';
  ctx.beginPath();
  ctx.moveTo(0, -arcR + 2);
  ctx.lineTo(-R * 0.06, -arcR + R * 0.1);
  ctx.lineTo(R * 0.06, -arcR + R * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // --- Fixed aircraft symbol ---
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#111';
  ctx.fillStyle = '#ffb400';
  ctx.lineWidth = 1.5;
  const wingW = R * 0.42, t = R * 0.045;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * R * 0.12, -t / 2);
    ctx.lineTo(s * wingW, -t / 2);
    ctx.lineTo(s * wingW, t / 2);
    ctx.lineTo(s * R * 0.16, t / 2);
    ctx.lineTo(s * R * 0.16, t * 2.4);
    ctx.lineTo(s * R * 0.12, t * 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillRect(-t / 2, -t / 2, t, t);
  ctx.strokeRect(-t / 2, -t / 2, t, t);
  ctx.restore();

  // Bezel
  ctx.strokeStyle = '#2a3441';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, R + 2, 0, Math.PI * 2);
  ctx.stroke();

  // Heading box
  const hdg = String(Math.round(((yaw % 360) + 360) % 360) % 360).padStart(3, '0');
  ctx.font = `700 ${Math.max(12, R * 0.12)}px ui-monospace, Menlo, Consolas, monospace`;
  const bw = R * 0.42, bh = R * 0.2;
  ctx.fillStyle = 'rgba(8,12,16,0.85)';
  ctx.strokeStyle = '#5fd4a8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.rect(cx - bw / 2, cy + R * 0.62, bw, bh);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5fd4a8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${hdg}°`, cx, cy + R * 0.62 + bh / 2 + 1);
}
