// CSV parsing, column auto-detection, and flight building.
/* global Papa */

export const ROLES = ['time', 'roll', 'pitch', 'yaw', 'alt', 'speed'];

const PATTERNS = {
  time: [/^(time|t|timestamp|elapsed|sec|seconds)$/i, /^time[_ ]?(s|sec|ms|us)$/i, /^timeus$/i, /time|stamp/i],
  roll: [/^roll/i, /roll|phi|bank/i],
  pitch: [/^pitch/i, /pitch|theta/i],
  yaw: [/^(yaw|heading|hdg)/i, /yaw|heading|hdg|psi|course/i],
  alt: [/^alt/i, /alt|height|baro|elev/i],
  speed: [/^(airspeed|ias|tas|speed)/i, /speed|spd|ias|tas|groundspeed|vel/i],
};

export function parseCSV(text) {
  const res = Papa.parse(text.trim(), {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
    comments: '#',
  });
  const rows = res.data;
  const columns = {};
  for (const rawName of res.meta.fields || []) {
    const name = String(rawName).trim();
    if (!name) continue;
    const arr = new Float64Array(rows.length);
    let numeric = 0;
    for (let i = 0; i < rows.length; i++) {
      const v = rows[i][rawName];
      const n = typeof v === 'number' ? v : parseFloat(v);
      arr[i] = n;
      if (Number.isFinite(n)) numeric++;
    }
    if (numeric > rows.length * 0.5) columns[name] = arr;
  }
  return { columns, rowCount: rows.length };
}

export function autoDetect(names) {
  const mapping = {};
  const used = new Set();
  for (const role of ROLES) {
    mapping[role] = '';
    for (const re of PATTERNS[role]) {
      const hit = names.find((n) => !used.has(n) && re.test(n));
      if (hit) { mapping[role] = hit; used.add(hit); break; }
    }
  }
  return mapping;
}

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

export function detectUnits(columns, mapping) {
  const units = { time: 's', angle: 'deg' };
  const tName = mapping.time || '';
  if (/us$|usec|micro/i.test(tName)) units.time = 'us';
  else if (/ms$|msec|milli/i.test(tName)) units.time = 'ms';
  else if (columns[tName]) {
    const t = columns[tName];
    const diffs = [];
    for (let i = 1; i < Math.min(t.length, 500); i++) {
      const d = t[i] - t[i - 1];
      if (Number.isFinite(d) && d > 0) diffs.push(d);
    }
    const dt = median(diffs);
    if (dt >= 1000) units.time = 'us';
    else if (dt >= 5) units.time = 'ms';
  }

  const angleNames = [mapping.roll, mapping.pitch, mapping.yaw].filter(Boolean);
  if (angleNames.some((n) => /rad/i.test(n))) units.angle = 'rad';
  else if (angleNames.some((n) => /deg/i.test(n))) units.angle = 'deg';
  else {
    let maxAbs = 0;
    for (const n of angleNames) {
      const a = columns[n];
      for (let i = 0; i < a.length; i++) if (Number.isFinite(a[i])) maxAbs = Math.max(maxAbs, Math.abs(a[i]));
    }
    if (angleNames.length && maxAbs > 0 && maxAbs <= 6.3) units.angle = 'rad';
  }
  return units;
}

/** Build a clean, time-sorted flight from raw columns. Angles come out in degrees, time in seconds from 0. */
export function buildFlight(columns, mapping, units) {
  const tRaw = columns[mapping.time];
  if (!tRaw) throw new Error('Pick a time column to load this log.');
  const timeScale = units.time === 'us' ? 1e-6 : units.time === 'ms' ? 1e-3 : 1;
  const angScale = units.angle === 'rad' ? 180 / Math.PI : 1;

  let idx = [];
  for (let i = 0; i < tRaw.length; i++) if (Number.isFinite(tRaw[i])) idx.push(i);
  // Sort by time and drop duplicate timestamps.
  idx.sort((a, b) => tRaw[a] - tRaw[b]);
  idx = idx.filter((v, k) => k === 0 || tRaw[v] > tRaw[idx[k - 1]]);
  if (idx.length < 2) throw new Error('Not enough rows with a valid time value.');

  const n = idx.length;
  const t0 = tRaw[idx[0]];
  const t = new Float64Array(n);
  for (let k = 0; k < n; k++) t[k] = (tRaw[idx[k]] - t0) * timeScale;

  const pick = (name, scale = 1) => {
    if (!name || !columns[name]) return null;
    const src = columns[name];
    const out = new Float64Array(n);
    let last = 0;
    for (let k = 0; k < n; k++) {
      const v = src[idx[k]];
      if (Number.isFinite(v)) last = v * scale;
      out[k] = last; // carry forward gaps
    }
    return out;
  };

  const flight = {
    n,
    t,
    duration: t[n - 1],
    roll: pick(mapping.roll, angScale),
    pitch: pick(mapping.pitch, angScale),
    yaw: pick(mapping.yaw, angScale),
    alt: pick(mapping.alt),
    speed: pick(mapping.speed),
    channels: {},
  };
  if (flight.yaw) for (let k = 0; k < n; k++) flight.yaw[k] = ((flight.yaw[k] % 360) + 360) % 360;
  for (const name of Object.keys(columns)) {
    if (name !== mapping.time) flight.channels[name] = pick(name);
  }
  return flight;
}

export function indexAt(t, time) {
  let lo = 0, hi = t.length - 1;
  if (time <= t[0]) return 0;
  if (time >= t[hi]) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t[mid] <= time) lo = mid; else hi = mid;
  }
  return lo;
}

/** Interpolated state at a given time (seconds). */
export function sampleFlight(f, time) {
  const i = indexAt(f.t, time);
  const j = Math.min(i + 1, f.n - 1);
  const span = f.t[j] - f.t[i];
  const a = span > 0 ? Math.min(Math.max((time - f.t[i]) / span, 0), 1) : 0;
  const lerp = (arr) => (arr ? arr[i] + (arr[j] - arr[i]) * a : null);
  const lerpAngle = (arr) => {
    if (!arr) return null;
    const d = ((arr[j] - arr[i] + 540) % 360) - 180;
    return (arr[i] + d * a + 360) % 360;
  };
  const wrap180 = (v) => (v == null ? null : ((v + 540) % 360) - 180);
  return {
    index: i,
    roll: wrap180(lerpAngle(f.roll)) ?? 0,
    pitch: lerp(f.pitch) ?? 0,
    yaw: lerpAngle(f.yaw) ?? 0,
    alt: lerp(f.alt),
    speed: lerp(f.speed),
  };
}

export function flightStats(f) {
  const maxAbs = (a) => { let m = 0; if (a) for (const v of a) m = Math.max(m, Math.abs(v)); return m; };
  const range = (a) => { if (!a) return null; let lo = Infinity, hi = -Infinity; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; };
  const pr = range(f.pitch);
  return {
    duration: f.duration,
    rows: f.n,
    rate: (f.n - 1) / f.duration,
    maxBank: f.roll ? maxAbs(f.roll) : null,
    pitchRange: pr,
    altRange: range(f.alt),
    maxSpeed: f.speed ? range(f.speed)[1] : null,
  };
}
