// Generates a believable demo flight: takeoff, climb, turns, an aileron roll, descent, landing.
// Usable from both the app and Node (scripts/make-sample.js).

const DEG = Math.PI / 180;

// [time s, roll deg, pitch deg, optional flags]
const KEYS = [
  [0, 0, 0], [10, 0, 0], [13, 0, 10], [26, 0, 10], [29, 0, 3],
  [32, 30, 3], [50, 30, 3], [53, 0, 2], [58, -45, 2], [72, -45, 2], [75, 0, 0],
  [83, 0, 1], [87, 360, 1, 'roll'], [90, 360, 0],
  [94, 360, -7], [112, 375, -7], [124, 360, -4], [134, 360, -3], [140, 360, 1], [143, 360, 0], [158, 360, 0],
];

function smooth(a) { return a * a * (3 - 2 * a); }

function keyAt(t) {
  for (let k = 0; k < KEYS.length - 1; k++) {
    const [t0, r0, p0] = KEYS[k];
    const [t1, r1, p1, flag] = KEYS[k + 1];
    if (t <= t1) {
      const a = flag === 'roll' ? (t - t0) / (t1 - t0) : smooth((t - t0) / (t1 - t0));
      return { roll: r0 + (r1 - r0) * a, pitch: p0 + (p1 - p0) * a, rolling: flag === 'roll' };
    }
  }
  const last = KEYS[KEYS.length - 1];
  return { roll: last[1], pitch: last[2], rolling: false };
}

function speedAt(t) {
  if (t < 12) return 36 * smooth(t / 12);
  if (t < 94) return 36 + 2 * Math.sin(t / 9);
  if (t < 145) return 36 - 6 * smooth((t - 94) / 51);
  return 30 - 26 * smooth(Math.min((t - 145) / 13, 1));
}

// Tiny seeded RNG so the demo is identical every time.
function rng(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
}

export function makeDemoCSV(rate = 50) {
  const rand = rng(42);
  const dt = 1 / rate;
  const end = 158;
  const rows = ['time_s,roll_deg,pitch_deg,yaw_deg,alt_m,airspeed_mps,accel_z_g'];
  const data = [];
  let heading = 90, alt = 0;

  for (let t = 0; t <= end + 1e-9; t += dt) {
    const k = keyAt(t);
    const v = speedAt(t);
    const turb = t > 13 && t < 145 ? 1 : 0.2;
    const roll = k.roll + turb * (1.2 * Math.sin(t * 1.7) + 0.7 * Math.sin(t * 3.1 + 1)) + rand() * 0.4;
    const pitch = k.pitch + turb * (0.6 * Math.sin(t * 1.3 + 2)) + rand() * 0.25;
    const bank = ((roll + 540) % 360) - 180;

    if (!k.rolling && v > 5) {
      const b = Math.max(-60, Math.min(60, bank)) * DEG;
      heading += (9.81 * Math.tan(b) / v) / DEG * dt;
    }
    alt += v * Math.sin(pitch * DEG) * dt;
    if (t < 13) alt = 0;
    data.push({ t, roll: bank, pitch, heading: ((heading % 360) + 360) % 360, alt, v,
      g: Math.min(1 / Math.max(Math.cos(Math.max(-70, Math.min(70, bank)) * DEG), 0.3), 3) + rand() * 0.05 });
  }

  // Trim the descent so the wheels touch down at t = 141 s.
  const touchIdx = Math.round(141 * rate);
  const excess = data[touchIdx].alt;
  for (const d of data) {
    if (d.t >= 94) d.alt -= excess * smooth(Math.min((d.t - 94) / 47, 1));
    if (d.t >= 141 || d.alt < 0) d.alt = 0;
  }

  for (const d of data) {
    rows.push([d.t.toFixed(3), d.roll.toFixed(2), d.pitch.toFixed(2), d.heading.toFixed(2),
      d.alt.toFixed(2), d.v.toFixed(2), d.g.toFixed(3)].join(','));
  }
  return rows.join('\n') + '\n';
}
