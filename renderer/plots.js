// Fast time-series plot: min/max decimation per pixel, cached base layer, live playhead.

function niceStep(range, target) {
  const raw = range / Math.max(target, 1);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  return step * mag;
}

export function formatTime(s) {
  if (!Number.isFinite(s)) return '--:--';
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${String(m).padStart(2, '0')}:${sec.toFixed(1).padStart(4, '0')}`;
}

export class Plot {
  constructor(canvas, { onScrub } = {}) {
    this.canvas = canvas;
    this.onScrub = onScrub;
    this.t = null;
    this.series = [];
    this.cursor = 0;
    this.base = document.createElement('canvas');
    this.m = { l: 46, r: 10, t: 8, b: 20 };

    let dragging = false;
    const scrub = (e) => {
      if (!this.t) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const w = rect.width - this.m.l - this.m.r;
      const frac = Math.min(Math.max((x - this.m.l) / w, 0), 1);
      this.onScrub?.(frac * this.t[this.t.length - 1]);
    };
    canvas.addEventListener('pointerdown', (e) => { dragging = true; canvas.setPointerCapture(e.pointerId); scrub(e); });
    canvas.addEventListener('pointermove', (e) => { if (dragging) scrub(e); });
    canvas.addEventListener('pointerup', () => { dragging = false; });

    new ResizeObserver(() => { this.renderBase(); this.draw(); }).observe(canvas);
  }

  setData(t, series) {
    this.t = t;
    this.series = series.filter((s) => s.data);
    this.renderBase();
    this.draw();
  }

  setCursor(time) {
    this.cursor = time;
    this.draw();
  }

  renderBase() {
    const dpr = window.devicePixelRatio || 1;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    if (!W || !H) return;
    this.canvas.width = this.base.width = Math.round(W * dpr);
    this.canvas.height = this.base.height = Math.round(H * dpr);
    const ctx = this.base.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const { l, r, t: top, b } = this.m;
    const pw = W - l - r, ph = H - top - b;

    ctx.fillStyle = '#0d131a';
    ctx.fillRect(l, top, pw, ph);
    if (!this.t || !this.series.length) return;

    const T = this.t, n = T.length, dur = T[n - 1];
    let lo = Infinity, hi = -Infinity;
    for (const s of this.series) for (let i = 0; i < n; i++) { const v = s.data[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (!Number.isFinite(lo)) return;
    if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.06;
    lo -= pad; hi += pad;
    this.yRange = [lo, hi];
    const X = (time) => l + (time / dur) * pw;
    const Y = (v) => top + (1 - (v - lo) / (hi - lo)) * ph;

    // Grid + labels
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = '#6b7a8c';
    ctx.strokeStyle = '#1b2632';
    ctx.lineWidth = 1;
    const ys = niceStep(hi - lo, ph / 28);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let v = Math.ceil(lo / ys) * ys; v <= hi; v += ys) {
      const y = Math.round(Y(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(l, y); ctx.lineTo(l + pw, y); ctx.stroke();
      ctx.fillText(+v.toFixed(6), l - 6, y);
    }
    const xs = niceStep(dur, pw / 90);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let s = 0; s <= dur; s += xs) {
      const x = Math.round(X(s)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + ph); ctx.stroke();
      ctx.fillText(formatTime(s).replace(/\.\d$/, ''), x, top + ph + 4);
    }
    if (lo < 0 && hi > 0) {
      ctx.strokeStyle = '#2c3b4b';
      const y = Math.round(Y(0)) + 0.5;
      ctx.beginPath(); ctx.moveTo(l, y); ctx.lineTo(l + pw, y); ctx.stroke();
    }

    // Series — min/max per pixel column keeps big logs fast and spike-accurate.
    ctx.save();
    ctx.beginPath(); ctx.rect(l, top, pw, ph); ctx.clip();
    ctx.lineWidth = 1.4;
    const cols = Math.max(1, Math.floor(pw));
    for (const s of this.series) {
      ctx.strokeStyle = s.color;
      ctx.beginPath();
      let i = 0, started = false;
      for (let c = 0; c < cols; c++) {
        const tEnd = ((c + 1) / cols) * dur;
        let mn = Infinity, mx = -Infinity, first = null, last = null;
        while (i < n && T[i] <= tEnd) {
          const v = s.data[i];
          if (first === null) first = v;
          last = v;
          if (v < mn) mn = v; if (v > mx) mx = v;
          i++;
        }
        if (first === null) continue;
        const x = l + c + 0.5;
        if (!started) { ctx.moveTo(x, Y(first)); started = true; } else ctx.lineTo(x, Y(first));
        ctx.lineTo(x, Y(mn)); ctx.lineTo(x, Y(mx)); ctx.lineTo(x, Y(last));
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  draw() {
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.base.width) ctx.drawImage(this.base, 0, 0);
    if (!this.t) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const { l, r, t: top, b } = this.m;
    const pw = W - l - r;
    const dur = this.t[this.t.length - 1];
    const x = Math.round(l + (this.cursor / dur) * pw) + 0.5;
    ctx.strokeStyle = '#ffb400';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, H - b); ctx.stroke();
  }
}
