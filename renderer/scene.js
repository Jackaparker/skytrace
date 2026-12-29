// 3D view: aircraft model, ground grid, compass, and camera modes.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEG = Math.PI / 180;
const GRID_CELL = 2;

function buildAircraft() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0xdfe4ea, metalness: 0.35, roughness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a3340, metalness: 0.3, roughness: 0.6 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xff9f1c, metalness: 0.2, roughness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1b3a5c, metalness: 0.9, roughness: 0.1 });
  const light = (c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2 });

  // Nose points toward -Z, right wing toward +X, up is +Y.
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.18, 6, 20), body);
  fuselage.rotation.x = Math.PI / 2;
  g.add(fuselage);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.3, 20), body);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -3.65;
  g.add(nose);

  const spinner = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), dark);
  spinner.position.z = -4.3;
  g.add(spinner);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14), glass);
  canopy.scale.set(0.9, 0.75, 2.2);
  canopy.position.set(0, 0.3, -1.4);
  g.add(canopy);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.1, 1.4), body);
  wing.position.set(0, 0, -0.4);
  g.add(wing);

  const stripeL = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.11, 1.41), accent);
  stripeL.position.set(-3.4, 0, -0.4);
  const stripeR = stripeL.clone();
  stripeR.position.x = 3.4;
  g.add(stripeL, stripeR);

  const hstab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.85), body);
  hstab.position.set(0, 0.05, 2.65);
  g.add(hstab);

  const vstab = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.4, 1.0), body);
  vstab.position.set(0, 0.72, 2.7);
  g.add(vstab);
  const vstabTip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 1.01), accent);
  vstabTip.position.set(0, 1.3, 2.7);
  g.add(vstabTip);

  // Navigation lights: red = left, green = right, white = tail.
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), light(0xff2a2a));
  navL.position.set(-4.22, 0, -0.4);
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), light(0x22ff66));
  navR.position.set(4.22, 0, -0.4);
  const navT = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), light(0xffffff));
  navT.position.set(0, 0.2, 3.2);
  g.add(navL, navR, navT);

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function textSprite(text, color = '#5fd4a8') {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.font = 'bold 72px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(4, 4, 1);
  return s;
}

export function createScene(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const bg = new THREE.Color(0x0a0e13);
  scene.background = bg;
  scene.fog = new THREE.Fog(bg, 50, 160);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
  camera.position.set(10, 5.5, 12);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 5;
  controls.maxDistance = 60;
  controls.target.set(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xbcd7ff, 0x1a1410, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(8, 20, 6);
  scene.add(sun);

  // World stays put around the aircraft; the ground slides underneath to show motion.
  const ground = new THREE.Group();
  // Grid is a texture on one big plane (works on every GPU; scrolling it shows motion).
  const gc = document.createElement('canvas');
  gc.width = gc.height = 128;
  const g2 = gc.getContext('2d');
  g2.fillStyle = '#0c141b';
  g2.fillRect(0, 0, 128, 128);
  g2.strokeStyle = '#1f5a52';
  g2.lineWidth = 3;
  g2.strokeRect(0, 0, 128, 128);
  g2.strokeStyle = '#163038';
  g2.lineWidth = 1;
  g2.beginPath(); g2.moveTo(64, 0); g2.lineTo(64, 128); g2.moveTo(0, 64); g2.lineTo(128, 64); g2.stroke();
  const gridTex = new THREE.CanvasTexture(gc);
  gridTex.wrapS = gridTex.wrapT = THREE.RepeatWrapping;
  gridTex.repeat.set(240 / (GRID_CELL * 2), 240 / (GRID_CELL * 2));
  gridTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  gridTex.colorSpace = THREE.SRGBColorSpace;
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshBasicMaterial({ map: gridTex }));
  grid.rotation.x = -Math.PI / 2;
  ground.add(grid);
  scene.add(ground);

  const compass = new THREE.Group();
  const marks = [['N', 0, -40], ['E', 40, 0], ['S', 0, 40], ['W', -40, 0]];
  for (const [label, x, z] of marks) {
    const s = textSprite(label, label === 'N' ? '#ff9f1c' : '#5fd4a8');
    s.position.set(x, 1.5, z);
    compass.add(s);
  }
  ground.add(compass);

  // Altitude stalk: a thin line from the aircraft to the ground.
  const stalkGeom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]);
  const stalk = new THREE.Line(stalkGeom, new THREE.LineDashedMaterial({ color: 0x5fd4a8, dashSize: 0.4, gapSize: 0.3, transparent: true, opacity: 0.5 }));
  scene.add(stalk);

  const aircraft = buildAircraft();
  scene.add(aircraft);

  let view = 'orbit';
  let heading = 0;
  const travel = { x: 0, z: 0 };

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(container);
  resize();

  return {
    setAttitude(roll, pitch, yaw) {
      heading = yaw;
      aircraft.rotation.set(pitch * DEG, -yaw * DEG, -roll * DEG, 'YXZ');
    },
    setAltitude(altAboveMin) {
      // Compress altitude so high flights still show ground within the fog.
      const h = altAboveMin == null ? 0 : Math.log1p(Math.max(altAboveMin, 0)) * 1.8;
      const y = -3 - h;
      ground.position.y = y;
      stalk.scale.y = -y;
      stalk.computeLineDistances();
    },
    /** Move the ground opposite to the direction of flight. distance in meters. */
    advance(distance) {
      if (!distance) return;
      const s = 0.25; // scene units per meter
      travel.x += Math.sin(heading * DEG) * distance * s;
      travel.z -= Math.cos(heading * DEG) * distance * s;
      const cell = GRID_CELL * 2; // one texture tile
      gridTex.offset.set(((travel.x / cell) % 1 + 1) % 1, ((-travel.z / cell) % 1 + 1) % 1);
    },
    setView(v) {
      view = v;
      controls.enabled = v === 'orbit';
      if (v === 'orbit') {
        camera.position.set(10, 5.5, 12);
        controls.target.set(0, 0, 0);
      }
    },
    render() {
      if (view === 'chase') {
        const r = heading * DEG;
        // Sit behind the tail: the nose points along (sin h, 0, -cos h).
        const target = new THREE.Vector3(-Math.sin(r) * 14, 4.5, Math.cos(r) * 14);
        camera.position.lerp(target, 0.12);
        camera.lookAt(0, 0.5, 0);
      } else {
        controls.update();
      }
      renderer.render(scene, camera);
    },
  };
}
