/**
 * motor3d.js — Realistic 3D Three-Phase Induction Motor (Three.js)
 *
 * Motor shaft axis: +X (drive end +X, non-drive / cooling fan end -X)
 * All parts are built modularly and organized into visibility groups:
 *   housing, stator, windings, rotor, shaft, fan
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------------------------------------------------------------------------
// Component metadata (hover tooltips & click inspection panel)
// ---------------------------------------------------------------------------
export const PART_INFO = {
  frame:     { name: 'Stator Frame (Motor Housing)', text: 'Die-cast aluminum frame housing the laminated stator core. Longitudinal exterior cooling fins maximize surface area to dissipate winding and core heat into the ambient air.' },
  endshield: { name: 'End Shield (Bearing Bracket)', text: 'Drive-end and non-drive-end cast shields house the ball bearings, center the rotor concentrically inside the stator bore, and maintain a uniform air gap.' },
  feet:      { name: 'Mounting Feet (IM B3)', text: 'Integral base mounting feet with bolt holes used to anchor the motor rigidly to a bedplate or foundation (IEC IM B3 mounting arrangement).' },
  terminal:  { name: 'Terminal Box (Conduit Box)', text: 'Houses the six winding terminals (U1-V1-W1 / W2-U2-V2). Brass jumper links configure the stator windings in Star (Y) or Delta (Δ) where the three-phase R-S-T supply cables connect.' },
  nameplate: { name: 'Rating Nameplate', text: 'Displays rated line voltage, frequency, rated mechanical output power, full-load current, rated speed, power factor (cos φ), efficiency class (IE3), and enclosure protection (IP55).' },
  eyebolt:   { name: 'Lifting Eyebolt', text: 'Forged steel eyebolt threaded into the top of the frame for safe crane hoisting and installation.' },
  stator:    { name: 'Laminated Stator Core', text: 'Stationary magnetic core that produces the rotating magnetic field. Built from insulated silicon-steel laminations to minimize eddy-current and hysteresis core losses; three-phase coils sit inside its inner slots.' },
  windings:  { name: 'Three-Phase Stator Windings', text: 'Enameled copper coils for phases R, S, and T distributed 120° apart electrically. When energized by balanced 120° phase-shifted AC currents, they establish a constant-amplitude magnetic field rotating at synchronous speed n_s = 120f/P.' },
  rotor:     { name: 'Squirrel-Cage Rotor Core', text: 'Rotating laminated silicon-steel core. The stator rotating magnetic field sweeps across the rotor, inducing EMF and currents according to Faraday’s law; interaction of rotor current and air-gap flux produces electromagnetic torque. It always rotates slightly slower than n_s (slip).' },
  rotorbars: { name: 'Rotor Conductor Bars & End Rings', text: 'Die-cast aluminum conductor bars short-circuited at both ends by end rings, forming a rugged "squirrel cage". Slight bar skew reduces cogging torque and slot harmonics, while integral end-ring fins circulate internal air.' },
  shaft:     { name: 'Drive Shaft & Keyway', text: 'Precision-machined alloy steel shaft transmitting mechanical output power (P_out = T · ω_r) to the driven load via a coupling or pulley. The parallel keyway locks the coupling against torsional slip.' },
  bearing:   { name: 'Deep-Groove Ball Bearings', text: 'Precision rolling-element bearings supporting radial and axial rotor loads on the end shields with minimal mechanical friction.' },
  fan:       { name: 'Shaft-Mounted Cooling Fan', text: 'Centrifugal/axial impeller coupled directly to the non-drive shaft end, drawing ambient air and blowing it across the housing fins whenever the rotor spins (IC411 TEFC cooling).' },
  cowl:      { name: 'Fan Cover (Shroud)', text: 'Perforated sheet-steel protective shroud guarding the rotating fan blades and directing cooling airflow along the finned stator housing.' },
  field:     { name: 'Rotating Magnetic Field (n_s)', text: 'Color-coded ring visualizing the stator rotating magnetic field poles (Red: North, Blue: South) spinning at synchronous speed n_s = 120f/P. The white pointer tracks mechanical rotor angle (n_r); their relative lag represents slip.' },
};

const PHASE_COLORS = { R: 0xef4444, S: 0xfacc15, T: 0x3b82f6 };
const COPPER = 0xb87333;

// Motor dimensions (unit ≈ dm)
const D = {
  frameL: 3.0, frameR: 1.0, frameRi: 0.93,
  coreL: 2.2, coreRo: 0.93, bore: 0.52, slotR: 0.74, slots: 36,
  rotorR: 0.505, rotorBars: 28,
  shaftR: 0.14,
  footY: -1.28,
};

// Aligns LatheGeometry along the X axis. pts: [ [r, x], ... ]
function latheX(pts, segments = 96) {
  const g = new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), segments);
  g.rotateZ(-Math.PI / 2);
  return g;
}

function cylX(r, len, seg = 48, rTop = r) {
  const g = new THREE.CylinderGeometry(rTop, r, len, seg);
  g.rotateZ(-Math.PI / 2);
  return g;
}

function laminationTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8a929c'; ctx.fillRect(0, 0, 32, 512);
  for (let y = 0; y < 512; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? '#5f6770' : '#7b838d';
    ctx.fillRect(0, y, 32, 1.4);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function nameplateTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 512, 256);
  grd.addColorStop(0, '#d9dde2'); grd.addColorStop(1, '#aab1b9');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#333'; g.lineWidth = 6; g.strokeRect(6, 6, 500, 244);
  g.fillStyle = '#0f2a4a'; g.fillRect(6, 6, 500, 48);
  g.fillStyle = '#fff'; g.font = 'bold 30px Arial'; g.fillText('3~ INDUCTION MOTOR  IE3', 16, 41);
  g.fillStyle = '#111'; g.font = 'bold 24px monospace';
  const lines = ['400 V Y / 230 V Δ   50 Hz', '7.5 kW   15.2 A   cos φ 0.86', '1440 rpm   IP55   Ins.Cl. F', 'Duty S1   IM B3   TPML-2026'];
  lines.forEach((l, i) => g.fillText(l, 20, 92 + i * 42));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class Motor3D {
  constructor(container) {
    this.container = container;
    this.parts = {};            // visibility groups
    this.partMaterials = {};    // part -> [materials]
    this.pickables = [];
    this.poles = 4;
    this.rotorAngle = 0;
    this.fieldAngle = 0;
    this.nr = 0;
    this.ns = 0;
    this.elecPhase = 0;         // ωt (slow-motion scaled)
    this.currentPhi = 0;
    this.currentLevel = 0;      // 0..1 visual current intensity
    this.slowmo = 0.05;
    this.running = false;
    this.cut = 0; this.cutTarget = 0;
    this.phaseColorMode = false;
    this.hovered = null;
    this.onPartClick = null;
    this.clock = new THREE.Clock();

    this._initRenderer();
    this._initScene();
    this._buildMotor();
    this._initPicking();
    this._animate = this._animate.bind(this);
    this.renderer.setAnimationLoop(this._animate);
  }

  // ------------------------------------------------------------------ setup
  _initRenderer() {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.localClippingEnabled = true;
    this.container.appendChild(r.domElement);
    this.renderer = r;

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    this.camera.position.set(5.2, 2.6, 6.0);

    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.target.set(0.1, -0.05, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 16;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.autoRotateSpeed = 0.8;

    this._resize = () => {
      const w = this.container.clientWidth, h = this.container.clientHeight;
      if (!w || !h) return;
      r.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    new ResizeObserver(this._resize).observe(this.container);
    this._resize();
  }

  _initScene() {
    const scene = new THREE.Scene();
    this.scene = scene;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(this.renderer), 0.04).texture;

    scene.add(new THREE.HemisphereLight(0xbcd7ff, 0x1a2233, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 7, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
    key.shadow.bias = -0.0004;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x7dd3fc, 1.2);
    rim.position.set(-6, 3, -5);
    scene.add(rim);

    // floor & grid
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.35 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = D.footY - 0.001;
    ground.receiveShadow = true;
    scene.add(ground);
    const grid = new THREE.GridHelper(16, 32, 0x2b4a6f, 0x1a2a40);
    grid.position.y = D.footY;
    grid.material.transparent = true;
    grid.material.opacity = 0.45;
    scene.add(grid);

    // Cutaway clipping planes: slices front-top quadrant where y > c AND z > c
    this.cutPlanes = [
      new THREE.Plane(new THREE.Vector3(0, -1, 0), 10),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), 10),
    ];

    this.motor = new THREE.Group();
    scene.add(this.motor);
  }

  _mat(part, params, clip = true) {
    const m = new THREE.MeshStandardMaterial(params);
    m.side = THREE.DoubleSide;
    if (clip) {
      m.clippingPlanes = this.cutPlanes;
      m.clipIntersection = true;
      m.clipShadows = true;
      m.side = THREE.DoubleSide;
    }
    (this.partMaterials[part] ||= []).push(m);
    return m;
  }

  _group(key) {
    const g = new THREE.Group();
    g.name = key;
    this.parts[key] = g;
    return g;
  }

  _add(parent, geo, mat, infoKey, opts = {}) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = opts.cast !== false;
    mesh.receiveShadow = true;
    mesh.userData.info = infoKey;
    if (opts.pos) mesh.position.set(...opts.pos);
    if (opts.rot) mesh.rotation.set(...opts.rot);
    parent.add(mesh);
    this.pickables.push(mesh);
    return mesh;
  }

  // ------------------------------------------------------------------ model
  _buildMotor() {
    const housing = this._group('housing');
    const stator = this._group('stator');
    const windings = this._group('windings');
    const fan = this._group('fan');
    const shaftStatic = this._group('shaft');

    // rotating assembly: rotor + shaft + cooling impeller
    this.spinner = new THREE.Group();
    this.rotorGroup = this._group('rotor');
    this.shaftSpin = new THREE.Group();
    this.fanSpin = new THREE.Group();
    this.spinner.add(this.rotorGroup, this.shaftSpin, this.fanSpin);

    this.motor.add(housing, stator, windings, fan, shaftStatic, this.spinner);

    this._createFrame(housing);
    this._createCoolingFins(housing);
    this._createEndShields(housing);
    this._createFeet(housing);
    this._createTerminalBox(housing);
    this._createEyeBolt(housing);
    this._createStatorCore(stator);
    this._createWindings(windings);
    this._createRotor(this.rotorGroup);
    this._createShaft(this.shaftSpin, shaftStatic);
    this._createFan(this.fanSpin, fan);
    this._createFieldIndicator();

    // link spinning sub-assemblies to their visibility toggles
    this._spinLinks = { fan: this.fanSpin, shaft: this.shaftSpin };
  }

  _createFrame(g) {
    const m = this._mat('housing', { color: 0xb3bcc6, metalness: 0.82, roughness: 0.34 });
    const L = D.frameL / 2, R = D.frameR, Ri = D.frameRi;
    const geo = latheX([[Ri, -L], [R - 0.02, -L], [R, -L + 0.02], [R, L - 0.02], [R - 0.02, L], [Ri, L], [Ri, -L]], 128);
    this._add(g, geo, m, 'frame');
    // front/rear flange collars
    const ringGeo = latheX([[R - 0.02, -0.06], [R + 0.05, -0.06], [R + 0.05, 0.06], [R - 0.02, 0.06], [R - 0.02, -0.06]], 128);
    [-L + 0.06, L - 0.06].forEach((x) => this._add(g, ringGeo, m, 'frame', { pos: [x, 0, 0] }));
  }

  _createCoolingFins(g) {
    const m = this._mat('housing', { color: 0xaab3bd, metalness: 0.8, roughness: 0.38 });
    const n = 44;
    const finLen = D.frameL - 0.32;
    const h = 0.17, t = 0.032;
    const geo = new THREE.BoxGeometry(finLen, h, t);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const deg = THREE.MathUtils.radToDeg(a);
      // leave clearance for top terminal box and bottom mounting feet
      if (Math.abs(deg - 90) < 27 || Math.abs(deg - 270) < 22) continue;
      const r = D.frameR + h / 2 - 0.01;
      const mesh = this._add(g, geo, m, 'frame');
      mesh.position.set(0, Math.sin(a) * r, Math.cos(a) * r);
      mesh.rotation.x = -(a - Math.PI / 2);
    }
  }

  _createEndShields(g) {
    const m = this._mat('housing', { color: 0x9ba5b0, metalness: 0.75, roughness: 0.45 });
    const bolt = this._mat('housing', { color: 0x3b4048, metalness: 0.9, roughness: 0.3 });
    const front = [[0.16, 0.30], [0.34, 0.30], [0.38, 0.21], [0.92, 0.14], [1.06, 0.07], [1.06, 0.0], [0.94, 0.0], [0.9, 0.06], [0.33, 0.12], [0.16, 0.12], [0.16, 0.30]];
    const L = D.frameL / 2;
    const geoF = latheX(front.map(([r, x]) => [r, L + x]), 96);
    const geoB = latheX(front.map(([r, x]) => [r, -L - x]).reverse(), 96);
    this._add(g, geoF, m, 'endshield');
    this._add(g, geoB, m, 'endshield');
    // end-shield tie bolts
    const bgeo = cylX(0.045, 0.08, 12);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      [L + 0.08, -L - 0.08].forEach((x) =>
        this._add(g, bgeo, bolt, 'endshield', { pos: [x, Math.sin(a) * 0.99, Math.cos(a) * 0.99] }));
    }
    // radial bearing boss ribs (drive end)
    const rib = new THREE.BoxGeometry(0.1, 0.5, 0.05);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const mesh = this._add(g, rib, m, 'endshield');
      mesh.position.set(L + 0.2, Math.sin(a) * 0.62, Math.cos(a) * 0.62);
      mesh.rotation.x = -(a - Math.PI / 2);
    }
  }

  _createFeet(g) {
    const m = this._mat('housing', { color: 0xa3acb6, metalness: 0.78, roughness: 0.42 });
    const hole = this._mat('housing', { color: 0x111418, metalness: 0.2, roughness: 0.9 });
    [-0.95, 0.95].forEach((x) => {
      this._add(g, new THREE.BoxGeometry(0.55, 0.12, 2.1), m, 'feet', { pos: [x, D.footY + 0.06, 0] });
      [-0.62, 0.62].forEach((z) => {
        const web = this._add(g, new THREE.BoxGeometry(0.42, 0.42, 0.18), m, 'feet', { pos: [x, D.footY + 0.3, z] });
        web.rotation.x = z > 0 ? -0.55 : 0.55;
        this._add(g, new THREE.CylinderGeometry(0.06, 0.06, 0.125, 16), hole, 'feet', { pos: [x, D.footY + 0.065, z * 1.45] });
      });
    });
  }

  _createTerminalBox(g) {
    const body = this._mat('housing', { color: 0xa7b0ba, metalness: 0.8, roughness: 0.38 });
    const dark = this._mat('housing', { color: 0x1d2229, metalness: 0.3, roughness: 0.7 });
    const brass = this._mat('housing', { color: 0xd4a62a, metalness: 1, roughness: 0.25 });
    const x = 0.15, base = D.frameR;
    this._add(g, new THREE.BoxGeometry(0.95, 0.16, 0.95), body, 'terminal', { pos: [x, base + 0.05, 0] });
    this._add(g, new THREE.BoxGeometry(0.86, 0.4, 0.86), body, 'terminal', { pos: [x, base + 0.33, 0] });
    this._add(g, new THREE.BoxGeometry(0.94, 0.06, 0.94), body, 'terminal', { pos: [x, base + 0.56, 0] });
    // lid screws
    const sc = new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) =>
      this._add(g, sc, dark, 'terminal', { pos: [x + a * 0.4, base + 0.6, b * 0.4] }));
    // cable glands
    const gland = new THREE.CylinderGeometry(0.08, 0.09, 0.16, 20);
    [-0.2, 0.2].forEach((dx) => {
      const mm = this._add(g, gland, dark, 'terminal', { pos: [x + dx, base + 0.3, 0.5] });
      mm.rotation.x = Math.PI / 2;
    });
    // brass terminal studs (visible in cutaway mode)
    const term = new THREE.CylinderGeometry(0.035, 0.035, 0.14, 12);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      this._add(g, term, brass, 'terminal', { pos: [x - 0.22 + i * 0.22, base + 0.2, -0.12 + j * 0.24] });
    }
    this._add(g, new THREE.BoxGeometry(0.66, 0.06, 0.5), dark, 'terminal', { pos: [x, base + 0.14, 0] });

    // rating nameplate
    const plateMat = new THREE.MeshStandardMaterial({ map: nameplateTexture(), metalness: 0.4, roughness: 0.45 });
    plateMat.clippingPlanes = this.cutPlanes; plateMat.clipIntersection = true;
    (this.partMaterials.housing ||= []).push(plateMat);
    const plate = this._add(g, new THREE.PlaneGeometry(0.72, 0.36), plateMat, 'nameplate', { cast: false });
    plate.position.set(x, base + 0.33, 0.432);
  }

  _createEyeBolt(g) {
    const m = this._mat('housing', { color: 0x9aa1a9, metalness: 0.95, roughness: 0.25 });
    const eye = this._add(g, new THREE.TorusGeometry(0.12, 0.035, 12, 32), m, 'eyebolt', { pos: [-0.85, D.frameR + 0.3, 0] });
    eye.rotation.y = Math.PI / 2;
    this._add(g, new THREE.CylinderGeometry(0.04, 0.04, 0.2, 12), m, 'eyebolt', { pos: [-0.85, D.frameR + 0.1, 0] });
  }

  _createStatorCore(g) {
    const m = this._mat('stator', { color: 0x6b7480, metalness: 0.7, roughness: 0.42 });
    const shape = new THREE.Shape();
    shape.absarc(0, 0, D.coreRo, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    const n = D.slots;
    const aOpen = (Math.PI * 2 / n) * 0.16;   // slot opening
    const aBody = (Math.PI * 2 / n) * 0.27;   // slot body width
    const pts = [];
    for (let i = 0; i < n; i++) {
      const c = (i / n) * Math.PI * 2;
      const next = ((i + 1) / n) * Math.PI * 2;
      const P = (r, a) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
      pts.push(P(D.bore, c - aOpen), P(D.bore + 0.03, c - aOpen), P(D.bore + 0.05, c - aBody * 0.8),
        P(D.slotR, c - aBody), P(D.slotR + 0.02, c), P(D.slotR, c + aBody), P(D.bore + 0.05, c + aBody * 0.8),
        P(D.bore + 0.03, c + aOpen), P(D.bore, c + aOpen));
      for (let k = 1; k < 4; k++) pts.push(P(D.bore, c + aOpen + (next - aOpen - c - aOpen) * k / 4));
    }
    hole.setFromPoints(pts);
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: D.coreL, bevelEnabled: false, curveSegments: 96 });
    geo.translate(0, 0, -D.coreL / 2);
    geo.rotateY(Math.PI / 2);
    this._add(g, geo, m, 'stator');
    // lamination stack seam rings
    const ringM = this._mat('stator', { color: 0x4a525c, metalness: 0.6, roughness: 0.5 });
    const rg = latheX([[D.coreRo - 0.002, -0.006], [D.coreRo + 0.004, -0.006], [D.coreRo + 0.004, 0.006], [D.coreRo - 0.002, 0.006], [D.coreRo - 0.002, -0.006]], 96);
    for (let i = 0; i <= 10; i++) this._add(g, rg, ringM, 'stator', { pos: [-D.coreL / 2 + (i * D.coreL) / 10, 0, 0], cast: false });
  }

  _createWindings(g) {
    // per-phase material (for live phase current glow)
    this.phaseMats = {};
    ['R', 'S', 'T'].forEach((p) => {
      this.phaseMats[p] = this._mat('windings', { color: COPPER, metalness: 0.95, roughness: 0.28, emissive: PHASE_COLORS[p], emissiveIntensity: 0 });
    });
    this.windingGroup = g;
    this._buildWindingLayout(this.poles);
  }

  /** Rebuilds stator phase belts (A, C', B, A', C, B') according to pole count P. */
  _buildWindingLayout(P) {
    const g = this.windingGroup;
    [...g.children].forEach((c) => {
      g.remove(c);
      c.geometry.dispose();
      this.pickables = this.pickables.filter((p) => p !== c);
    });
    const seq = ['R', 'T', 'S', 'R', 'T', 'S'];  // phase belt sequence: R, -T, S, -R, T, -S
    const belts = 3 * P;
    const n = D.slots;
    const slotPhase = (i) => seq[Math.floor((i * belts) / n) % 6];

    // in-slot coil sides
    const slotGeo = new THREE.BoxGeometry(D.coreL + 0.12, 0.17, 0.065);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const mesh = this._add(g, slotGeo, this.phaseMats[slotPhase(i)], 'windings');
      const r = D.bore + 0.13;
      mesh.position.set(0, Math.sin(a) * r, Math.cos(a) * r);
      mesh.rotation.x = -(a - Math.PI / 2);
    }
    // end-turn overhangs: torus arc per phase belt
    const span = (Math.PI * 2) / belts;
    const phaseIdx = { R: 0, S: 1, T: 2 };
    for (let b = 0; b < belts; b++) {
      const ph = seq[b % 6];
      const layer = phaseIdx[ph];
      const r = 0.6 + layer * 0.055;
      const tube = 0.06;
      const geo = new THREE.TorusGeometry(r, tube, 10, 24, span * 1.55);
      geo.rotateY(Math.PI / 2);
      const theta0 = Math.PI - (b + 1) * span - span * 0.27;
      [1, -1].forEach((side) => {
        const mesh = this._add(g, geo, this.phaseMats[ph], 'windings');
        mesh.position.x = side * (D.coreL / 2 + 0.1 + layer * 0.045);
        mesh.rotation.x = theta0;
      });
    }
  }

  _createRotor(g) {
    const lam = laminationTexture();
    lam.repeat.set(1, 6);
    const core = this._mat('rotor', { color: 0xffffff, map: lam, metalness: 0.75, roughness: 0.4 }, false);
    const alu = this._mat('rotor', { color: 0xd3d8de, metalness: 0.92, roughness: 0.28 }, false);
    const L = D.coreL;
    this._add(g, cylX(D.rotorR - 0.012, L, 96), core, 'rotor');
    // skewed squirrel-cage rotor bars
    const n = D.rotorBars;
    const skew = 0.12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const bar = new THREE.Mesh(cylX(0.026, L + 0.04, 10), alu);
      const holder = new THREE.Group();
      bar.position.set(0, D.rotorR - 0.018, 0);
      bar.rotation.y = skew * 0.25;
      bar.userData.info = 'rotorbars';
      bar.castShadow = true;
      holder.add(bar);
      holder.rotation.x = a;
      g.add(holder);
      this.pickables.push(bar);
    }
    // short-circuit end rings + circulation fins
    const ringGeo = latheX([[0.3, -0.06], [D.rotorR + 0.005, -0.06], [D.rotorR + 0.005, 0.06], [0.3, 0.06], [0.3, -0.06]], 96);
    const fin = new THREE.BoxGeometry(0.1, 0.13, 0.025);
    [1, -1].forEach((s) => {
      this._add(g, ringGeo, alu, 'rotorbars', { pos: [s * (L / 2 + 0.06), 0, 0] });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const f = this._add(g, fin, alu, 'rotorbars');
        f.position.set(s * (L / 2 + 0.16), Math.sin(a) * 0.42, Math.cos(a) * 0.42);
        f.rotation.x = -(a - Math.PI / 2);
      }
    });
  }

  _createShaft(spin, stat) {
    const steel = this._mat('shaft', { color: 0xc7ccd2, metalness: 1, roughness: 0.18 }, false);
    const keyM = this._mat('shaft', { color: 0x777e86, metalness: 0.9, roughness: 0.35 }, false);
    const L = D.frameL / 2;
    // stepped shaft profile
    const geo = latheX([[0, -2.12], [0.12, -2.12], [0.12, -1.7], [D.shaftR, -1.7], [D.shaftR, 1.65], [0.16, 1.65], [0.16, 1.8], [D.shaftR, 1.8], [D.shaftR, 2.75], [0.12, 2.8], [0, 2.8]], 48);
    this._add(spin, geo, steel, 'shaft');
    // drive key
    this._add(spin, new THREE.BoxGeometry(0.62, 0.05, 0.07), keyM, 'shaft', { pos: [2.38, D.shaftR + 0.012, 0] });

    // stationary ball bearings
    const outer = this._mat('shaft', { color: 0xaeb4bb, metalness: 1, roughness: 0.22 });
    const ball = this._mat('shaft', { color: 0xe6e9ec, metalness: 1, roughness: 0.1 });
    const bGeo = latheX([[0.17, -0.07], [0.3, -0.07], [0.3, 0.07], [0.17, 0.07], [0.17, -0.07]], 48);
    const ballGeo = new THREE.SphereGeometry(0.045, 12, 10);
    [L + 0.2, -L - 0.2].forEach((x) => {
      this._add(stat, bGeo, outer, 'bearing', { pos: [x, 0, 0] });
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        this._add(stat, ballGeo, ball, 'bearing', { pos: [x, Math.sin(a) * 0.235, Math.cos(a) * 0.235], cast: false });
      }
    });
  }

  _createFan(spin, stat) {
    const plastic = this._mat('fan', { color: 0x252a31, metalness: 0.1, roughness: 0.65 }, false);
    const x = -D.frameL / 2 - 0.5;
    this._add(spin, cylX(0.22, 0.16, 32), plastic, 'fan', { pos: [x, 0, 0] });
    this._add(spin, cylX(0.85, 0.03, 64), plastic, 'fan', { pos: [x + 0.07, 0, 0] });
    const blade = new THREE.BoxGeometry(0.16, 0.66, 0.035);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const holder = new THREE.Group();
      holder.rotation.x = a;
      holder.position.x = x - 0.02;
      const b = this._add(holder, blade, plastic, 'fan');
      b.position.y = 0.52;
      b.rotation.y = 0.45;   // blade pitch
      spin.add(holder);
    }

    // sheet-metal fan cover & grille
    const cowl = this._mat('fan', { color: 0x34516f, metalness: 0.55, roughness: 0.42 });
    const L = D.frameL / 2;
    const shell = latheX([[1.02, -L + 0.02], [1.09, -L + 0.02], [1.09, -L - 0.82], [1.0, -L - 0.92], [0.98, -L - 0.9], [1.05, -L - 0.8], [1.05, -L + 0.02], [1.02, -L + 0.02]], 96);
    this._add(stat, shell, cowl, 'cowl');
    const grillX = -L - 0.92;
    for (let i = 1; i <= 5; i++) {
      const t = this._add(stat, new THREE.TorusGeometry(i * 0.19, 0.018, 8, 64), cowl, 'cowl', { pos: [grillX, 0, 0] });
      t.rotation.y = Math.PI / 2;
    }
    const rib = new THREE.BoxGeometry(0.035, 1.95, 0.035);
    for (let i = 0; i < 6; i++) {
      const r = this._add(stat, rib, cowl, 'cowl', { pos: [grillX, 0, 0] });
      r.rotation.x = (i / 6) * Math.PI;
    }
    this._add(stat, cylX(0.12, 0.04, 24), cowl, 'cowl', { pos: [grillX, 0, 0] });
  }

  /** Rotating magnetic field ring (n_s) + rotor pointer needle (n_r) around the drive shaft. */
  _createFieldIndicator() {
    this.fieldGroup = new THREE.Group();
    this.fieldGroup.visible = false;
    this.motor.add(this.fieldGroup);
    const x = 2.15;
    const ringGeo = new THREE.RingGeometry(0.62, 0.92, 128, 1);
    ringGeo.rotateY(Math.PI / 2);
    const colors = new Float32Array(ringGeo.attributes.position.count * 3);
    ringGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false });
    this.fieldRing = new THREE.Mesh(ringGeo, mat);
    this.fieldRing.position.x = x;
    this.fieldRing.userData.info = 'field';
    this.fieldGroup.add(this.fieldRing);
    this.pickables.push(this.fieldRing);
    this._paintField(this.poles);

    // rotor pointer needle (rotates synchronously with the shaft)
    const needleM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.needle = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.55, 0.05), needleM);
    bar.position.y = 0.42;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 12), needleM);
    tip.position.y = 0.74;
    bar.userData.info = tip.userData.info = 'field';
    this.needle.add(bar, tip);
    this.needle.position.x = x + 0.02;
    this.fieldGroup.add(this.needle);
    this.pickables.push(bar, tip);
  }

  _paintField(P) {
    const geo = this.fieldRing.geometry;
    const pos = geo.attributes.position, col = geo.attributes.color;
    const N = new THREE.Color(0xef4444), S = new THREE.Color(0x3b82f6), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const a = Math.atan2(pos.getY(i), pos.getZ(i));
      const v = Math.cos((P / 2) * a);               // +1: North, -1: South
      c.copy(v >= 0 ? N : S).multiplyScalar(0.25 + 0.75 * Math.abs(v));
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }

  // ------------------------------------------------------------------ picking
  _initPicking() {
    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    const tip = document.getElementById('tooltip');
    const el = this.renderer.domElement;
    let downPos = null;

    const pick = (ev) => {
      const r = el.getBoundingClientRect();
      ptr.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
      ptr.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
      ray.setFromCamera(ptr, this.camera);
      const hits = ray.intersectObjects(this.pickables.filter((o) => this._isVisible(o)), false);
      const c = this.cutPlanes[0].constant;
      for (const h of hits) {
        const m = h.object.material;
        // ignore hits inside the clipped cutaway quadrant
        if (m.clippingPlanes && h.point.y > c && h.point.z > c) continue;
        return h.object;
      }
      return null;
    };

    el.addEventListener('pointermove', (ev) => {
      const obj = pick(ev);
      const info = obj && PART_INFO[obj.userData.info];
      this._setHover(info ? obj.userData.info : null);
      if (info && tip) {
        const r = el.getBoundingClientRect();
        tip.hidden = false;
        tip.textContent = info.name;
        tip.style.left = `${ev.clientX - r.left}px`;
        tip.style.top = `${ev.clientY - r.top}px`;
        el.style.cursor = 'pointer';
      } else if (tip) {
        tip.hidden = true;
        el.style.cursor = 'grab';
      }
    });
    el.addEventListener('pointerleave', () => { if (tip) tip.hidden = true; this._setHover(null); });
    el.addEventListener('pointerdown', (ev) => { downPos = [ev.clientX, ev.clientY]; });
    el.addEventListener('pointerup', (ev) => {
      if (!downPos || Math.hypot(ev.clientX - downPos[0], ev.clientY - downPos[1]) > 5) return;
      const obj = pick(ev);
      if (obj && this.onPartClick) this.onPartClick(obj.userData.info, PART_INFO[obj.userData.info]);
    });
  }

  _isVisible(o) {
    let p = o;
    while (p) { if (!p.visible) return false; p = p.parent; }
    return true;
  }

  _partOfInfo(info) {
    for (const [k, g] of Object.entries(this.parts)) {
      let found = false;
      g.traverse((o) => { if (o.userData.info === info) found = true; });
      if (found) return k;
    }
    if (info === 'fan') return 'fan';
    if (info === 'shaft') return 'shaft';
    return null;
  }

  _setHover(info) {
    if (this.hovered === info) return;
    this.hovered = info;
    const part = info ? this._partOfInfo(info) : null;
    Object.entries(this.partMaterials).forEach(([k, mats]) => {
      if (k === 'windings') return;
      mats.forEach((m) => {
        m.emissive.setHex(k === part ? 0x0ea5e9 : 0x000000);
        m.emissiveIntensity = k === part ? 0.35 : 0;
      });
    });
    this._hoverPart = part;
  }

  // ------------------------------------------------------------------ public API
  /** Visual rotational speeds (rpm). nr: rotor, ns: synchronous field (0 when de-energized). */
  setSpeeds(nr, ns) { this.nr = nr; this.ns = ns; }

  /** Electrical state for winding phase-current glow animation */
  setElectrical({ frequency, phi, level, running }) {
    this.frequency = frequency;
    this.currentPhi = phi || 0;
    this.currentLevel = level || 0;
    this.running = !!running;
  }

  setPoles(P) {
    if (P === this.poles) return;
    this.poles = P;
    this._buildWindingLayout(P);
    this._paintField(P);
  }

  setSlowmo(f) { this.slowmo = f; }
  setCutaway(on) { this.cutTarget = on ? 1 : 0; }
  setFieldVisible(on) { this.fieldGroup.visible = on; }
  setAutoRotate(on) { this.controls.autoRotate = on; }

  setPhaseColors(on) {
    this.phaseColorMode = on;
    Object.entries(this.phaseMats).forEach(([p, m]) => m.color.setHex(on ? PHASE_COLORS[p] : COPPER));
  }

  setPartVisible(key, on) {
    if (this.parts[key]) this.parts[key].visible = on;
    if (this._spinLinks[key]) this._spinLinks[key].visible = on;
  }

  resetView() {
    this.camera.position.set(5.2, 2.6, 6.0);
    this.controls.target.set(0.1, -0.05, 0);
    this.controls.update();
  }

  /** Slow-motion electrical phase angle — synchronized with live waveform charts */
  get electricalTime() { return this.elecPhase; }

  // ------------------------------------------------------------------ loop
  _animate() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const k = this.slowmo;

    // rotor mechanical angle: n_r [rpm] -> rad/s
    this.rotorAngle += (this.nr / 60) * Math.PI * 2 * dt * k;
    this.spinner.rotation.x = this.rotorAngle;

    // electrical phase & rotating magnetic field
    if (this.running && this.frequency) {
      this.elecPhase += 2 * Math.PI * this.frequency * dt * k;
    }
    this.fieldAngle = this.elecPhase / (this.poles / 2);
    if (this.fieldGroup.visible) {
      this.fieldRing.rotation.x = this.fieldAngle;
      this.needle.rotation.x = this.rotorAngle;
    }

    // winding emissive glow proportional to instantaneous phase currents
    const shifts = { R: 0, S: -2 * Math.PI / 3, T: 2 * Math.PI / 3 };
    Object.entries(this.phaseMats).forEach(([p, m]) => {
      let e = 0;
      if (this.running && this.phaseColorMode) {
        e = Math.abs(Math.sin(this.elecPhase + shifts[p] - this.currentPhi)) * (0.25 + 0.9 * this.currentLevel);
      }
      if (this._hoverPart === 'windings') e = Math.max(e, 0.3);
      m.emissiveIntensity = e;
    });

    // smooth cutaway plane transition
    this.cut += (this.cutTarget - this.cut) * Math.min(1, dt * 5);
    const c = (1 - this.cut) * 3.4 + 0.0;
    this.cutPlanes[0].constant = c;
    this.cutPlanes[1].constant = c;

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
