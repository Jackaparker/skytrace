// Skytrace renderer: wires the UI, playback loop, 3D scene, HUD, and plots together.
import { createScene } from './scene.js';
import { drawAttitude } from './hud.js';
import { Plot, formatTime } from './plots.js';
import { parseCSV, autoDetect, detectUnits, buildFlight, sampleFlight, flightStats, ROLES } from './parser.js';
import { makeDemoCSV } from './demo.js';

const $ = (sel) => document.querySelector(sel);

const state = {
  raw: null,        // { columns, rowCount }
  fileName: '',
  mapping: null,
  units: null,
  flight: null,
  altMin: 0,
  t: 0,
  lastT: 0,
  playing: false,
  speed: 1,
  dirty: true,
};

const scene = createScene($('#view3d'));
const adi = $('#adi');

const attitudePlot = new Plot($('#plotAttitude'), { onScrub: seek });
const channelPlot = new Plot($('#plotChannel'), { onScrub: seek });

// ---------- Loading ----------

function loadText(text, name) {
  try {
    const raw = parseCSV(text);
    const names = Object.keys(raw.columns);
    if (names.length < 2) throw new Error('This file has fewer than two numeric columns. Is it a CSV with a header row?');
    state.raw = raw;
    state.fileName = name;
    state.mapping = autoDetect(names);
    state.units = detectUnits(raw.columns, state.mapping);
    renderMappingControls(names);
    rebuild();
    if (!state.mapping.roll && !state.mapping.pitch) {
      toast('Couldn’t find roll/pitch columns automatically. Pick them under Columns.', 'warn');
    }
  } catch (err) {
    toast(err.message, 'error');
  }
}

function rebuild() {
  try {
    const f = buildFlight(state.raw.columns, state.mapping, state.units);
    state.flight = f;
    state.altMin = f.alt ? f.alt.reduce((m, v) => Math.min(m, v), Infinity) : 0;
    state.t = 0;
    state.lastT = 0;
    setPlaying(false);
    $('#empty').hidden = true;
    $('#app').classList.add('loaded');
    $('#fileName').textContent = state.fileName;
    $('#scrub').max = f.duration;
    $('#scrub').step = Math.max(f.duration / 5000, 0.001);
    renderStats(f);
    renderChannelPicker(f);
    attitudePlot.setData(f.t, [
      { name: 'Roll', color: '#4fc3f7', data: f.roll },
      { name: 'Pitch', color: '#ffb400', data: f.pitch },
    ]);
    setChannel($('#channelPick').value);
    state.dirty = true;
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ---------- Sidebar ----------

function renderMappingControls(names) {
  const labels = { time: 'Time', roll: 'Roll', pitch: 'Pitch', yaw: 'Heading / Yaw', alt: 'Altitude', speed: 'Airspeed' };
  const box = $('#mapping');
  box.innerHTML = '';
  for (const role of ROLES) {
    const row = document.createElement('label');
    row.className = 'field';
    row.innerHTML = `<span>${labels[role]}</span>`;
    const sel = document.createElement('select');
    sel.append(new Option(role === 'time' ? '— pick one —' : '— none —', ''));
    for (const n of names) sel.append(new Option(n, n));
    sel.value = state.mapping[role] || '';
    sel.addEventListener('change', () => {
      state.mapping[role] = sel.value;
      rebuild();
    });
    row.append(sel);
    box.append(row);
  }
  $('#unitTime').value = state.units.time;
  $('#unitAngle').value = state.units.angle;
}

$('#unitTime').addEventListener('change', (e) => { state.units.time = e.target.value; if (state.raw) rebuild(); });
$('#unitAngle').addEventListener('change', (e) => { state.units.angle = e.target.value; if (state.raw) rebuild(); });

function renderStats(f) {
  const s = flightStats(f);
  const fmt = (v, d = 1, u = '') => (v == null ? '—' : `${v.toFixed(d)}${u}`);
  const items = [
    ['Duration', formatTime(s.duration)],
    ['Samples', `${s.rows.toLocaleString()} @ ${fmt(s.rate, 0, ' Hz')}`],
    ['Max bank', fmt(s.maxBank, 1, '°')],
    ['Pitch range', s.pitchRange ? `${fmt(s.pitchRange[0], 1)}° / ${fmt(s.pitchRange[1], 1)}°` : '—'],
    ['Altitude range', s.altRange ? `${fmt(s.altRange[0], 0)} – ${fmt(s.altRange[1], 0)}` : '—'],
    ['Max speed', fmt(s.maxSpeed, 1)],
  ];
  $('#stats').innerHTML = items.map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('');
}

function renderChannelPicker(f) {
  const sel = $('#channelPick');
  const prev = sel.value;
  sel.innerHTML = '';
  const names = Object.keys(f.channels);
  for (const n of names) sel.append(new Option(n, n));
  const preferred = [prev, state.mapping.alt, state.mapping.speed, state.mapping.yaw].find((n) => n && names.includes(n));
  sel.value = preferred || names[0] || '';
}

$('#channelPick').addEventListener('change', (e) => setChannel(e.target.value));

function setChannel(name) {
  const f = state.flight;
  if (!f || !name) return;
  channelPlot.setData(f.t, [{ name, color: '#5fd4a8', data: f.channels[name] }]);
  $('#channelLegendName').textContent = name;
  state.dirty = true;
}

// ---------- Playback ----------

function setPlaying(on) {
  if (on && state.flight && state.t >= state.flight.duration) state.t = 0;
  state.playing = on && !!state.flight;
  $('#play').textContent = state.playing ? '❚❚' : '▶';
  $('#play').title = state.playing ? 'Pause (Space)' : 'Play (Space)';
}

function seek(time) {
  if (!state.flight) return;
  state.t = Math.min(Math.max(time, 0), state.flight.duration);
  state.dirty = true;
}

$('#play').addEventListener('click', () => setPlaying(!state.playing));
$('#scrub').addEventListener('input', (e) => seek(parseFloat(e.target.value)));
$('#speed').addEventListener('change', (e) => { state.speed = parseFloat(e.target.value); });
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

function setView(v) {
  scene.setView(v);
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
}

function update() {
  const f = state.flight;
  if (!f) return;
  const s = sampleFlight(f, state.t);

  scene.setAttitude(s.roll, s.pitch, s.yaw);
  scene.setAltitude(s.alt == null ? null : s.alt - state.altMin);
  const dT = state.t - state.lastT;
  if (s.speed != null && dT > 0 && dT < 1) scene.advance(s.speed * dT);
  state.lastT = state.t;

  if (state.dirty || state.playing) {
    drawAttitude(adi, s);
    attitudePlot.setCursor(state.t);
    channelPlot.setCursor(state.t);
    const num = (v, d = 1) => (v == null ? '—' : v.toFixed(d));
    $('#roRoll').textContent = num(s.roll);
    $('#roPitch').textContent = num(s.pitch);
    $('#roHdg').textContent = String(Math.round(s.yaw) % 360).padStart(3, '0');
    $('#roAlt').textContent = num(s.alt, 1);
    $('#roSpd').textContent = num(s.speed, 1);
    $('#legRoll').textContent = num(s.roll);
    $('#legPitch').textContent = num(s.pitch);
    const ch = f.channels[$('#channelPick').value];
    $('#legChannel').textContent = ch ? num(ch[s.index], 2) : '—';
    $('#time').textContent = `${formatTime(state.t)} / ${formatTime(f.duration)}`;
    if (document.activeElement !== $('#scrub')) $('#scrub').value = state.t;
    state.dirty = false;
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (state.playing && state.flight) {
    state.t += dt * state.speed;
    if (state.t >= state.flight.duration) {
      state.t = state.flight.duration;
      setPlaying(false);
      state.dirty = true;
    }
  }
  update();
  scene.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- Input ----------

async function openFile() {
  const res = await window.skytrace?.openLog();
  if (res) loadText(res.text, res.name);
}

function loadDemo() {
  loadText(makeDemoCSV(), 'demo_flight.csv');
}

$('#openBtn').addEventListener('click', openFile);
$('#emptyOpen').addEventListener('click', openFile);
$('#demoBtn').addEventListener('click', loadDemo);
$('#emptyDemo').addEventListener('click', loadDemo);
$('#helpBtn').addEventListener('click', () => $('#help').showModal());
$('#helpClose').addEventListener('click', () => $('#help').close());

function handleAction(action) {
  const f = state.flight;
  switch (action) {
    case 'open': openFile(); break;
    case 'demo': loadDemo(); break;
    case 'toggle': setPlaying(!state.playing); break;
    case 'back': seek(state.t - 5); break;
    case 'fwd': seek(state.t + 5); break;
    case 'start': seek(0); break;
    case 'end': if (f) seek(f.duration); break;
    case 'view-orbit': setView('orbit'); break;
    case 'view-chase': setView('chase'); break;
    case 'help': $('#help').showModal(); break;
  }
}
window.skytrace?.onMenu(handleAction);

window.addEventListener('keydown', (e) => {
  if (e.target.matches('select, input:not([type=range])') || e.metaKey || e.ctrlKey) return;
  const map = { ' ': 'toggle', ArrowLeft: 'back', ArrowRight: 'fwd', Home: 'start', End: 'end', 1: 'view-orbit', 2: 'view-chase' };
  if (map[e.key]) { e.preventDefault(); handleAction(map[e.key]); }
});

// Drag and drop
const dropZone = document.body;
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
dropZone.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
dropZone.addEventListener('drop', async (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  const file = e.dataTransfer.files[0];
  if (file) loadText(await file.text(), file.name);
});

// ---------- Toasts ----------

let toastTimer;
function toast(msg, kind = 'info') {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 5000);
}

// Draw an idle instrument before any file is loaded.
drawAttitude(adi, { roll: 0, pitch: 0, yaw: 0 });
window.addEventListener('resize', () => { state.dirty = true; });

// Hook for automated screenshots / testing.
window.__skytrace = { loadDemo, seek, setView, setPlaying, state };
