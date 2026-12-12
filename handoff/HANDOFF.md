# HANDOFF — Three-Phase Motor Lab (3D Three-Phase Induction Motor Simulator)

This document contains everything required to embed or integrate the project into another web application:
system architecture, integration methods, REST API contract, required DOM IDs, and **the complete source code of every file**.

## 1. Deliverables

| File | Description |
|---|---|
| `three-phase-motor-lab.html` | **Single-file standalone build**: HTML + CSS + all JS modules merged. Runs directly in any browser without Python. |
| `HANDOFF.md` | This integration guide + full source code listing. |

External CDN dependencies: Three.js 0.160.0 (via import map), Plotly 2.35.2, Google Fonts (Inter, JetBrains Mono).
For air-gapped offline environments, download these assets locally and update the URLs in `index.html`.

## 2. Architecture

```
UI (index.html + style.css)
  └─ main.js ── UI controls, state, START/STOP inertia ramp, API/local solver switching
       ├─ motor3d.js ─ Three.js scene, procedural 3D motor, cutaway clipping, rotating field, part inspector
       ├─ charts.js ── Plotly: 3-phase voltages, 3-phase currents, speed vs. time, torque-speed curve
       └─ solver: POST /api/simulate (Flask, motor_model.py)
                  └─ fallback: motor_model_local.js (identical equivalent-circuit math in browser)
```

## 3. Integration Options

### A) Easiest — Single-File Embed (Recommended)
Place `three-phase-motor-lab.html` inside your host application's static directory (e.g., `public/labs/`) and embed via `<iframe>`:

```html
<iframe src="/labs/three-phase-motor-lab.html" style="width:100%;height:1080px;border:0" title="Three-Phase Motor Lab"></iframe>
```

### B) Direct DOM Integration into an Existing Page
1. Include `style.css` (scope selectors under a wrapper class such as `.motor-lab` if your host stylesheet defines `.panel` or `.btn`).
2. Copy the `<header class="topbar">` and `<main class="layout">…</main>` markup from `index.html` — **preserve all DOM IDs** (see Section 6).
3. Add the Three.js `<script type="importmap">` and Plotly `<script>` tags to `<head>`.
4. Load the JavaScript either as the merged `<script type="module">` block or via the four modular ES files.

### C) React / Vue / Next.js Component Lifecycle
Placing `three-phase-motor-lab.html` in `public/` and rendering an `<iframe>` avoids global CSS/WebGL lifecycle conflicts. If wrapping directly in a framework component, instantiate `new Motor3D(containerEl)` on mount and call `motor.renderer.setAnimationLoop(null)` plus `motor.renderer.dispose()` on unmount.

### D) With Python Flask Backend + Gemini AI Engineer
Copy `backend/`, install dependencies (`pip install -r requirements.txt`), and run `python app.py`.
Flask serves `/api/simulate`, `/api/ai/chat`, `/motor/`, and the main transformer + motor platform.
To force API mode in the standalone HTML, set `<script>window.MOTOR_LAB_API = '/api';</script>` prior to the module script.

## 4. API Contract

`POST /api/simulate` (or `GET` with query parameters)

Request payload:
```json
{ "frequency": 50, "voltage": 400, "poles": 4, "connection": "star",
  "slip_mode": "manual", "slip": 0.04, "load_torque": 40, "running": true }
```

| Field | Valid Range |
|---|---|
| frequency | 10–100 Hz |
| voltage | 100–500 V (Line-to-Line RMS) |
| poles | 2, 4, 6, 8 |
| connection | `star` / `delta` |
| slip_mode | `manual` / `load` (solves slip from mechanical load torque) |
| slip | 0.01–0.10 |
| load_torque | 0–200 Nm |

Response fields: `synchronous_speed_rpm`, `rotor_speed_rpm`, `rotor_speed_target_rpm`, `slip`, `slip_percent`,
`electrical_angular_frequency_rad_s`, `voltage{line_rms_v, phase_rms_v, phase_peak_v, connection}`,
`operating_point{phase_current_a, line_current_a, phase_angle_deg, power_factor, input_active_power_w,
input_reactive_power_var, apparent_power_va, output_power_w, electromagnetic_torque_nm, efficiency, …}`,
`current_peak_a`, `breakdown{slip, torque_nm, rpm}`, `torque_speed_curve{rpm[], torque[]}`,
`waveforms{t_ms[], voltage{R,S,T}, current{R,S,T}}`, `stalled`, `warnings[]`.
Invalid input returns `400 {"error": "..."}`. Additional endpoints: `GET /api/health`, `GET /api/limits`, `POST /api/ai/chat`.

## 5. Electromechanical Calculation Model

- $n_s = 120 \cdot f / P$, $n_r = n_s \cdot (1 - s)$
- $V_R = V_p \sin(\omega t)$, $V_S = V_p \sin(\omega t - 120^\circ)$, $V_T = V_p \sin(\omega t + 120^\circ)$; phase currents lag by $\varphi$
- Star (Y): $V_{ph} = V_{LL} / \sqrt{3}$; Delta ($\Delta$): $V_{ph} = V_{LL}$, $I_{line} = \sqrt{3} \cdot I_{ph}$
- Torque via Thevenin equivalent circuit: $T = 3 I_2^2 (R_2/s) / \omega_s$, including pull-out torque & stall detection
- **Assumed** per-phase equivalent circuit (~7.5 kW, 400 V, 50 Hz): $R_1=0.6$, $X_1=1.2$, $R_2=0.5$, $X_2=1.2$, $X_m=40\,\Omega$ (at 50 Hz), $P_{fw}=120\text{ W}$.
  To customize motor parameters, update both `motor_model.py` (`EquivalentCircuit`) and `motor_model_local.js` (`CIRCUIT`).

## 6. Required DOM IDs

Controls: `btn-start`, `btn-stop`, `frequency`, `voltage`, `slip`, `load_torque`, `slowmo` (+ `<id>-out` for each),
`poles`, `connection`, `slip_mode` (segmented button groups with `data-value`), `slip-field`,
`btn-cutaway`, `btn-field`, `btn-phasecolor`, `btn-autorotate`, `btn-reset`, `.parts input[data-part]`
(`housing|stator|windings|rotor|shaft|fan`).
3D Viewport: `scene`, `tooltip`, `loading`, `hud-ns`, `hud-nr`, `part-info`, `part-info-title`, `part-info-text`, `part-info-close`.
Telemetry Readouts: `v-rpm`, `v-rpm-sub`, `v-ns`, `v-slip`, `v-freq`, `v-omega`, `v-vll`, `v-vph`, `v-iline`, `v-torque`,
`v-pf`, `v-pin`, `v-pout`, `v-eff`, `v-conn`, `v-tmax`, `v-q`, `v-phi`, `warnings`, `api-status`, `run-status`.
Charts: `chart-voltage`, `chart-current`, `chart-rpm`, `chart-ts`.

## 7. Motor3D Public JavaScript API

```js
const motor = new Motor3D(containerEl);
motor.setSpeeds(nrRpm, nsRpm);          // called every animation frame
motor.setElectrical({ frequency, phi, level, running });
motor.setPoles(4);                       // rebuilds stator phase belts & rotating magnetic field poles
motor.setCutaway(true); motor.setFieldVisible(true); motor.setPhaseColors(true);
motor.setAutoRotate(true); motor.setSlowmo(0.05); motor.setPartVisible('rotor', false);
motor.resetView();
motor.onPartClick = (key, info) => { /* info.name, info.text */ };
```
Component descriptions are defined in `PART_INFO`.

## 8. Engineering Notes
- Visual rotation uses slow-motion scaling (default 1/20) to prevent 60 Hz monitor wagon-wheel aliasing at 1,440 RPM.
- Current, torque, $\cos\varphi$, and efficiency are educational estimates from the Steinmetz equivalent circuit, not physical test bench measurements.
- Cutaway mode slices the front-upper quadrant using intersection clipping planes (`clipIntersection`) while leaving the spinning rotor and shaft intact.

---

## 9. Complete Source Files

### `frontend/index.html`

````html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Three-Phase Motor Lab · 3D Induction Motor Simulator</title>
  <meta name="description" content="Realistic 3D three-phase induction motor simulation: interactive electrical engineering laboratory with frequency, voltage, pole count, slip, and load torque controls." />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="style.css" />
  <script src="https://cdn.plot.ly/plotly-2.35.2.min.js" charset="utf-8"></script>
  <script type="importmap">
    {
      "imports": {
        "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
        "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"
      }
    }
  </script>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <div class="logo" aria-hidden="true">
        <span style="--c:var(--phase-r)"></span><span style="--c:var(--phase-s)"></span><span style="--c:var(--phase-t)"></span>
      </div>
      <div>
        <h1>Three-Phase Motor Lab</h1>
        <p>3D Three-Phase Induction Motor Simulator</p>
      </div>
    </div>
    <div class="status">
      <span id="api-status" class="pill pill-wait" title="Backend connection status">API: connecting…</span>
      <span id="run-status" class="pill pill-stop">STOPPED</span>
    </div>
  </header>

  <main class="layout">
    <!-- LEFT: CONTROL PANEL -->
    <aside class="panel controls" aria-label="Motor control panel">
      <h2>Control Panel</h2>

      <div class="btn-row">
        <button id="btn-start" class="btn btn-start">▶ START</button>
        <button id="btn-stop" class="btn btn-stop" disabled>■ STOP</button>
      </div>

      <div class="field">
        <label for="frequency">Frequency <output id="frequency-out">50 Hz</output></label>
        <input type="range" id="frequency" min="10" max="100" step="1" value="50" />
      </div>

      <div class="field">
        <label for="voltage">Voltage (Line-to-Line RMS) <output id="voltage-out">400 V</output></label>
        <input type="range" id="voltage" min="100" max="500" step="5" value="400" />
      </div>

      <div class="field">
        <span class="label">Number of Poles (P)</span>
        <div class="seg" id="poles" role="radiogroup">
          <button data-value="2">2</button>
          <button data-value="4" class="active">4</button>
          <button data-value="6">6</button>
          <button data-value="8">8</button>
        </div>
      </div>

      <div class="field">
        <span class="label">Winding Connection</span>
        <div class="seg" id="connection" role="radiogroup">
          <button data-value="star" class="active">Star (Y)</button>
          <button data-value="delta">Delta (Δ)</button>
        </div>
      </div>

      <div class="field">
        <span class="label">Slip Mode</span>
        <div class="seg" id="slip_mode" role="radiogroup">
          <button data-value="manual" class="active">Manual</button>
          <button data-value="load">From Load</button>
        </div>
      </div>

      <div class="field" id="slip-field">
        <label for="slip">Slip (s) <output id="slip-out">4.0%</output></label>
        <input type="range" id="slip" min="0.01" max="0.10" step="0.001" value="0.04" />
      </div>

      <div class="field">
        <label for="load_torque">Load Torque <output id="load_torque-out">40 Nm</output></label>
        <input type="range" id="load_torque" min="0" max="200" step="1" value="40" />
      </div>

      <h3>3D Visualization</h3>
      <div class="btn-grid">
        <button id="btn-cutaway" class="btn btn-ghost">✂ Cutaway View</button>
        <button id="btn-field" class="btn btn-ghost">🧲 Rotating Field</button>
        <button id="btn-phasecolor" class="btn btn-ghost">🎨 Phase Colors</button>
        <button id="btn-autorotate" class="btn btn-ghost">⟳ Auto-Orbit</button>
      </div>

      <div class="parts">
        <span class="label">Component Visibility</span>
        <label><input type="checkbox" data-part="housing" checked /> Frame &amp; End Shields</label>
        <label><input type="checkbox" data-part="stator" checked /> Stator Core</label>
        <label><input type="checkbox" data-part="windings" checked /> Stator Windings</label>
        <label><input type="checkbox" data-part="rotor" checked /> Rotor (Squirrel Cage)</label>
        <label><input type="checkbox" data-part="shaft" checked /> Shaft &amp; Bearings</label>
        <label><input type="checkbox" data-part="fan" checked /> Cooling Fan &amp; Cowl</label>
      </div>

      <div class="field">
        <label for="slowmo">Animation Slow-Motion <output id="slowmo-out">1/20</output></label>
        <input type="range" id="slowmo" min="1" max="6" step="1" value="3" />
      </div>

      <button id="btn-reset" class="btn btn-ghost wide">↺ Reset</button>
    </aside>

    <!-- CENTER: 3D VIEWPORT -->
    <section class="viewer panel" aria-label="3D motor viewport">
      <div id="scene"></div>
      <div id="tooltip" class="tooltip" hidden></div>
      <div class="viewer-hud">
        <div><span>n<sub>s</sub></span><b id="hud-ns">1,500</b> rpm</div>
        <div><span>n<sub>r</sub></span><b id="hud-nr">0</b> rpm</div>
      </div>
      <div class="viewer-hint">🖱 Drag: orbit · Scroll: zoom · Right-click: pan · Click component: inspect</div>
      <div id="loading" class="loading">Loading 3D motor model…</div>
      <div id="part-info" class="part-info" hidden>
        <button class="close" id="part-info-close" aria-label="Close">×</button>
        <h4 id="part-info-title"></h4>
        <p id="part-info-text"></p>
      </div>
    </section>

    <!-- RIGHT: LIVE TELEMETRY READOUTS -->
    <aside class="panel readouts" aria-label="Live electrical readouts">
      <h2>Live Telemetry</h2>
      <div class="gauge-grid">
        <div class="gauge big"><span>RPM (Rotor)</span><b id="v-rpm">0</b><small id="v-rpm-sub">target 1,440 rpm</small></div>
        <div class="gauge"><span>Synchronous Speed</span><b id="v-ns">1,500</b><small>rpm · 120f/P</small></div>
        <div class="gauge"><span>Slip</span><b id="v-slip">4.00</b><small>%</small></div>
        <div class="gauge"><span>Frequency</span><b id="v-freq">50</b><small>Hz · ω=<i id="v-omega">314</i> rad/s</small></div>
        <div class="gauge"><span>Line Voltage</span><b id="v-vll">400</b><small>V RMS</small></div>
        <div class="gauge"><span>Phase Voltage</span><b id="v-vph">231</b><small>V RMS</small></div>
        <div class="gauge"><span>Line Current</span><b id="v-iline">0.0</b><small>A RMS</small></div>
        <div class="gauge"><span>Torque (EM)</span><b id="v-torque">0.0</b><small>Nm</small></div>
        <div class="gauge"><span>Power Factor</span><b id="v-pf">–</b><small>cos φ</small></div>
        <div class="gauge"><span>Input Power</span><b id="v-pin">0.00</b><small>kW</small></div>
        <div class="gauge"><span>Output Power</span><b id="v-pout">0.00</b><small>kW</small></div>
        <div class="gauge"><span>Efficiency</span><b id="v-eff">–</b><small>%</small></div>
      </div>

      <div class="info-box">
        <div class="row"><span>Connection</span><b id="v-conn">Star (Y)</b></div>
        <div class="row"><span>Breakdown Torque</span><b id="v-tmax">–</b></div>
        <div class="row"><span>Reactive Power</span><b id="v-q">–</b></div>
        <div class="row"><span>Phase Angle φ</span><b id="v-phi">–</b></div>
      </div>

      <div id="warnings" class="warnings"></div>

      <details class="formulas" open>
        <summary>Governing Equations</summary>
        <p><code>n<sub>s</sub> = 120·f / P</code></p>
        <p><code>n<sub>r</sub> = n<sub>s</sub>·(1 − s)</code></p>
        <p><code>V<sub>R</sub> = V<sub>p</sub>·sin(ωt)</code></p>
        <p><code>V<sub>S</sub> = V<sub>p</sub>·sin(ωt − 120°)</code></p>
        <p><code>V<sub>T</sub> = V<sub>p</sub>·sin(ωt + 120°)</code></p>
        <p><code>T = 3·I<sub>2</sub>²·(R<sub>2</sub>/s) / ω<sub>s</sub></code></p>
      </details>
      <p class="model-note" id="model-note">Current, torque, power factor, and efficiency are estimated using assumed equivalent-circuit parameters and do not represent physical test measurements.</p>
    </aside>

    <!-- BOTTOM: LIVE CHARTS -->
    <section class="charts panel" aria-label="Electrical waveform and performance charts">
      <div class="chart-tabs">
        <h2>Live Waveforms &amp; Performance Curves</h2>
      </div>
      <div class="chart-grid">
        <div class="chart" id="chart-voltage"></div>
        <div class="chart" id="chart-current"></div>
        <div class="chart" id="chart-rpm"></div>
        <div class="chart" id="chart-ts"></div>
      </div>
    </section>
  </main>

  <footer class="foot">
    Three-Phase Motor Lab · Python Flask + Three.js + Plotly.js · Educational Engineering Simulation
  </footer>

  <script type="module" src="main.js"></script>
</body>
</html>
````

### `frontend/style.css`

````css
:root {
  --bg: #0b1220;
  --bg2: #0f1a2e;
  --panel: rgba(20, 30, 50, 0.78);
  --panel-border: rgba(120, 160, 220, 0.14);
  --text: #e3ebf7;
  --muted: #8a9bb8;
  --accent: #38bdf8;
  --accent2: #22d3ee;
  --ok: #22c55e;
  --danger: #ef4444;
  --warn: #f59e0b;
  --phase-r: #ef4444;
  --phase-s: #facc15;
  --phase-t: #3b82f6;
  --radius: 14px;
  --mono: 'JetBrains Mono', ui-monospace, monospace;
}

* { box-sizing: border-box; }
html, body { margin: 0; }
body {
  font-family: 'Inter', system-ui, sans-serif;
  color: var(--text);
  background:
    radial-gradient(1200px 600px at 50% -10%, rgba(56, 189, 248, 0.10), transparent 60%),
    linear-gradient(180deg, var(--bg2), var(--bg) 40%, #090e19);
  min-height: 100vh;
}

/* ---------- Header ---------- */
.topbar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 14px 22px;
  border-bottom: 1px solid var(--panel-border);
  background: rgba(10, 16, 28, 0.7);
  backdrop-filter: blur(10px);
  position: sticky; top: 0; z-index: 20;
}
.brand { display: flex; align-items: center; gap: 14px; }
.brand h1 { font-size: 1.15rem; margin: 0; letter-spacing: .3px; }
.brand p { margin: 2px 0 0; color: var(--muted); font-size: .8rem; }
.logo { display: flex; gap: 4px; align-items: flex-end; height: 30px; }
.logo span { width: 7px; background: var(--c); border-radius: 3px; animation: wave 1.2s ease-in-out infinite; box-shadow: 0 0 12px var(--c); }
.logo span:nth-child(1) { height: 60%; }
.logo span:nth-child(2) { height: 100%; animation-delay: .4s; }
.logo span:nth-child(3) { height: 75%; animation-delay: .8s; }
@keyframes wave { 50% { transform: scaleY(.45); } }

.status { display: flex; gap: 8px; }
.pill { font-size: .72rem; font-weight: 600; padding: 5px 11px; border-radius: 999px; border: 1px solid; letter-spacing: .4px; }
.pill-ok { color: var(--ok); border-color: rgba(34,197,94,.4); background: rgba(34,197,94,.1); }
.pill-wait { color: var(--warn); border-color: rgba(245,158,11,.4); background: rgba(245,158,11,.1); }
.pill-err { color: var(--danger); border-color: rgba(239,68,68,.4); background: rgba(239,68,68,.1); }
.pill-run { color: var(--ok); border-color: rgba(34,197,94,.5); background: rgba(34,197,94,.12); animation: blink 1.6s infinite; }
.pill-stop { color: var(--muted); border-color: var(--panel-border); }
@keyframes blink { 50% { opacity: .55; } }

/* ---------- Layout ---------- */
.layout {
  display: grid;
  grid-template-columns: 290px minmax(0, 1fr) 320px;
  grid-template-areas:
    "controls viewer readouts"
    "charts charts charts";
  gap: 14px;
  padding: 14px;
}
.panel {
  background: var(--panel);
  border: 1px solid var(--panel-border);
  border-radius: var(--radius);
  box-shadow: 0 10px 30px rgba(0,0,0,.25);
}
.panel h2 { font-size: .8rem; text-transform: uppercase; letter-spacing: 1.4px; color: var(--muted); margin: 0 0 14px; font-weight: 600; }
.panel h3 { font-size: .72rem; text-transform: uppercase; letter-spacing: 1.2px; color: var(--muted); margin: 20px 0 10px; font-weight: 600; }

.controls { grid-area: controls; padding: 16px; }
.viewer { grid-area: viewer; position: relative; min-height: 600px; overflow: hidden; padding: 0; }
.readouts { grid-area: readouts; padding: 16px; }
.charts { grid-area: charts; padding: 16px; }

/* ---------- Controls ---------- */
.btn-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 16px; }
.btn {
  font: inherit; font-weight: 600; font-size: .85rem;
  padding: 10px 12px; border-radius: 10px; cursor: pointer;
  border: 1px solid var(--panel-border); color: var(--text);
  background: rgba(255,255,255,.04);
  transition: transform .08s, background .2s, border-color .2s, box-shadow .2s;
}
.btn:hover:not(:disabled) { background: rgba(255,255,255,.08); border-color: rgba(120,160,220,.35); }
.btn:active:not(:disabled) { transform: translateY(1px); }
.btn:disabled { opacity: .4; cursor: not-allowed; }
.btn-start { background: linear-gradient(180deg, #16a34a, #15803d); border-color: #22c55e; letter-spacing: 1px; }
.btn-start:hover:not(:disabled) { background: linear-gradient(180deg, #22c55e, #16a34a); box-shadow: 0 0 18px rgba(34,197,94,.35); }
.btn-stop { background: linear-gradient(180deg, #dc2626, #b91c1c); border-color: #ef4444; letter-spacing: 1px; }
.btn-stop:hover:not(:disabled) { background: linear-gradient(180deg, #ef4444, #dc2626); box-shadow: 0 0 18px rgba(239,68,68,.35); }
.btn-ghost.active { border-color: var(--accent); background: rgba(56,189,248,.14); color: #bae6fd; }
.btn-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.btn-grid .btn { font-size: .76rem; padding: 9px 6px; }
.wide { width: 100%; margin-top: 12px; }

.field { margin-bottom: 14px; }
.field label, .label { display: flex; justify-content: space-between; font-size: .8rem; color: var(--muted); margin-bottom: 7px; }
.field output { font-family: var(--mono); color: var(--accent); font-weight: 700; }

input[type="range"] { -webkit-appearance: none; appearance: none; width: 100%; height: 6px; border-radius: 6px; outline: none;
  background: linear-gradient(90deg, var(--accent) var(--p, 50%), rgba(255,255,255,.1) var(--p, 50%)); }
input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; border-radius: 50%; background: #fff; border: 3px solid var(--accent); cursor: pointer; box-shadow: 0 0 10px rgba(56,189,248,.5); }
input[type="range"]::-moz-range-thumb { width: 12px; height: 12px; border-radius: 50%; background: #fff; border: 3px solid var(--accent); cursor: pointer; }
input[type="range"]:disabled { opacity: .35; }

.seg { display: flex; gap: 4px; padding: 3px; background: rgba(0,0,0,.25); border-radius: 10px; border: 1px solid var(--panel-border); }
.seg button { flex: 1; font: inherit; font-size: .78rem; font-weight: 600; padding: 7px 4px; border: 0; border-radius: 7px; background: transparent; color: var(--muted); cursor: pointer; transition: .15s; }
.seg button:hover { color: var(--text); }
.seg button.active { background: var(--accent); color: #062033; }

.parts { display: flex; flex-direction: column; gap: 6px; margin: 16px 0; font-size: .8rem; }
.parts label { display: flex; gap: 8px; align-items: center; cursor: pointer; color: var(--text); }
.parts input { accent-color: var(--accent); }

/* ---------- Viewer ---------- */
#scene { position: absolute; inset: 0; }
#scene canvas { display: block; }
.tooltip { position: absolute; pointer-events: none; z-index: 5; background: rgba(8,14,26,.92); border: 1px solid var(--accent); color: #e0f2fe; padding: 5px 10px; border-radius: 8px; font-size: .78rem; font-weight: 600; transform: translate(12px, 12px); white-space: nowrap; }
.viewer-hud { position: absolute; top: 14px; left: 14px; display: flex; gap: 10px; z-index: 3; }
.viewer-hud div { background: rgba(8,14,26,.75); border: 1px solid var(--panel-border); padding: 7px 12px; border-radius: 10px; font-size: .78rem; color: var(--muted); backdrop-filter: blur(6px); }
.viewer-hud span { margin-right: 6px; }
.viewer-hud b { font-family: var(--mono); color: var(--text); font-size: 1rem; }
.viewer-hint { position: absolute; bottom: 12px; left: 50%; transform: translateX(-50%); z-index: 3; font-size: .72rem; color: var(--muted); background: rgba(8,14,26,.6); padding: 5px 12px; border-radius: 999px; white-space: nowrap; }
.loading { position: absolute; inset: 0; display: grid; place-items: center; color: var(--muted); z-index: 4; }
.part-info { position: absolute; right: 14px; top: 14px; width: 270px; z-index: 6; background: rgba(8,14,26,.94); border: 1px solid var(--accent); border-radius: 12px; padding: 14px 16px; box-shadow: 0 10px 30px rgba(0,0,0,.4); animation: pop .2s ease-out; }
.part-info h4 { margin: 0 0 6px; color: var(--accent); font-size: .95rem; }
.part-info p { margin: 0; font-size: .82rem; line-height: 1.5; color: #cbd5e1; }
.part-info .close { position: absolute; right: 8px; top: 6px; background: none; border: 0; color: var(--muted); font-size: 1.2rem; cursor: pointer; }
@keyframes pop { from { opacity: 0; transform: translateY(-6px); } }

/* ---------- Readouts ---------- */
.gauge-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.gauge { background: rgba(0,0,0,.25); border: 1px solid var(--panel-border); border-radius: 10px; padding: 9px 11px; display: flex; flex-direction: column; }
.gauge span { font-size: .68rem; color: var(--muted); text-transform: uppercase; letter-spacing: .6px; }
.gauge b { font-family: var(--mono); font-size: 1.2rem; margin: 3px 0 1px; color: #f1f5f9; }
.gauge small { font-size: .68rem; color: var(--muted); }
.gauge.big { grid-column: span 2; background: linear-gradient(135deg, rgba(56,189,248,.14), rgba(0,0,0,.2)); border-color: rgba(56,189,248,.35); }
.gauge.big b { font-size: 2rem; color: var(--accent); }

.info-box { margin-top: 12px; border: 1px solid var(--panel-border); border-radius: 10px; padding: 8px 12px; font-size: .78rem; }
.info-box .row { display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dashed rgba(255,255,255,.06); }
.info-box .row:last-child { border-bottom: 0; }
.info-box span { color: var(--muted); }
.info-box b { font-family: var(--mono); font-weight: 500; }

.warnings { margin-top: 10px; display: flex; flex-direction: column; gap: 6px; }
.warnings div { font-size: .75rem; padding: 8px 10px; border-radius: 8px; background: rgba(245,158,11,.1); border: 1px solid rgba(245,158,11,.35); color: #fcd34d; }
.warnings div.err { background: rgba(239,68,68,.1); border-color: rgba(239,68,68,.4); color: #fca5a5; }

.formulas { margin-top: 12px; font-size: .78rem; border: 1px solid var(--panel-border); border-radius: 10px; padding: 8px 12px; }
.formulas summary { cursor: pointer; color: var(--muted); font-weight: 600; }
.formulas p { margin: 6px 0; }
.formulas code { font-family: var(--mono); color: #a5f3fc; }
.model-note { font-size: .7rem; color: var(--muted); line-height: 1.45; margin: 10px 0 0; }

/* ---------- Charts ---------- */
.chart-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.chart { height: 270px; background: rgba(0,0,0,.2); border-radius: 10px; border: 1px solid var(--panel-border); overflow: hidden; }

.foot { text-align: center; color: var(--muted); font-size: .72rem; padding: 6px 0 20px; }

/* ---------- Responsive ---------- */
@media (max-width: 1400px) {
  .chart-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 1150px) {
  .layout { grid-template-columns: 280px minmax(0, 1fr); grid-template-areas: "controls viewer" "readouts readouts" "charts charts"; }
  .gauge-grid { grid-template-columns: repeat(4, 1fr); }
  .gauge.big { grid-column: span 2; }
}
@media (max-width: 760px) {
  .layout { grid-template-columns: 1fr; grid-template-areas: "viewer" "controls" "readouts" "charts"; padding: 10px; }
  .viewer { min-height: 420px; }
  .gauge-grid { grid-template-columns: 1fr 1fr; }
  .chart-grid { grid-template-columns: 1fr; }
  .viewer-hint { display: none; }
  .topbar { padding: 10px 14px; }
  .brand p { display: none; }
}
````

### `frontend/main.js`

````javascript
/**
 * main.js — UI controls, Flask API integration, 3D motor & Plotly chart synchronization
 */
import { Motor3D } from './motor3d.js';
import { Charts } from './charts.js';
import { simulateLocal } from './motor_model_local.js';

// window.MOTOR_LAB_API = null -> standalone in-browser solver only (no API requests)
const API_BASE = window.MOTOR_LAB_API === undefined ? '/api' : window.MOTOR_LAB_API;
const DEFAULTS = { frequency: 50, voltage: 400, poles: 4, connection: 'star', slip_mode: 'manual', slip: 0.04, load_torque: 40 };
const SLOWMO = [1, 0.2, 0.1, 0.05, 0.02, 0.01];
const SLOWMO_LABEL = ['1/1 (real-time)', '1/5', '1/10', '1/20', '1/50', '1/100'];

const $ = (id) => document.getElementById(id);
const state = {
  params: { ...DEFAULTS },
  running: false,
  result: null,
  apiMode: 'unknown',   // 'api' | 'local'
  rpmNow: 0,
  nsNow: 0,
};

// ----------------------------------------------------------------- init 3D
let motor;
try {
  motor = new Motor3D($('scene'));
  $('loading').remove();
} catch (e) {
  console.error(e);
  $('loading').textContent = 'Failed to initialize WebGL: ' + e.message;
}
const charts = new Charts();

// ----------------------------------------------------------------- helpers
const fmt = (v, d = 0) => (Number.isFinite(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');

function setRangeFill(input) {
  const p = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--p', `${p}%`);
}

function setApiStatus(mode, msg) {
  const el = $('api-status');
  el.className = 'pill ' + (mode === 'api' ? 'pill-ok' : mode === 'local' ? 'pill-wait' : 'pill-err');
  el.textContent = msg;
}

// ----------------------------------------------------------------- API
let reqId = 0;
async function compute() {
  const id = ++reqId;
  const body = { ...state.params, running: state.running };
  let result;
  try {
    if (!API_BASE) throw new Error('local-only');
    const res = await fetch(`${API_BASE}/simulate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { validation: res.status === 400 });
    result = data;
    if (state.apiMode !== 'api') setApiStatus('api', 'API: Python connected');
    state.apiMode = 'api';
  } catch (err) {
    if (err.validation) { showWarnings([], err.message); return; }
    // Fallback to in-browser equivalent-circuit solver
    try {
      result = simulateLocal(body);
      if (state.apiMode !== 'local') setApiStatus('local', 'Local solver active');
      state.apiMode = 'local';
    } catch (e2) { showWarnings([], e2.message); return; }
  }
  if (id !== reqId) return; // stale response
  state.result = result;
  render(result);
  // Broadcast live 3D motor telemetry to parent frame (for AI Engineer diagnostics)
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({
        type: 'MOTOR_LAB_TELEMETRY',
        payload: {
          running: state.running,
          frequency_hz: result.inputs.frequency,
          line_voltage_v: result.voltage.line_rms_v,
          phase_voltage_v: Number(result.voltage.phase_rms_v.toFixed(1)),
          connection: result.voltage.connection,
          poles: result.inputs.poles,
          synchronous_speed_rpm: result.synchronous_speed_rpm,
          rotor_speed_rpm: Number(result.rotor_speed_target_rpm.toFixed(1)),
          slip_percent: Number(result.slip_percent.toFixed(2)),
          line_current_a: Number(result.operating_point.line_current_a.toFixed(2)),
          torque_nm: Number(result.operating_point.electromagnetic_torque_nm.toFixed(2)),
          power_factor: Number(result.operating_point.power_factor.toFixed(3)),
          efficiency_pct: Number((result.operating_point.efficiency * 100).toFixed(1)),
          stalled: result.stalled,
          warnings: result.warnings,
        },
      }, '*');
    }
  } catch {}
}

let debounceT;
function scheduleCompute() {
  clearTimeout(debounceT);
  debounceT = setTimeout(compute, 60);
}

// ----------------------------------------------------------------- render
function showWarnings(list, error) {
  const box = $('warnings');
  box.innerHTML = '';
  if (error) { const d = document.createElement('div'); d.className = 'err'; d.textContent = '⚠ ' + error; box.appendChild(d); }
  (list || []).forEach((w) => { const d = document.createElement('div'); d.textContent = '⚠ ' + w; box.appendChild(d); });
}

function render(r) {
  const op = r.operating_point;
  const on = state.running && !r.stalled;
  $('v-ns').textContent = fmt(r.synchronous_speed_rpm);
  $('hud-ns').textContent = fmt(r.synchronous_speed_rpm);
  $('v-rpm-sub').textContent = `target ${fmt(r.rotor_speed_target_rpm)} rpm`;
  $('v-slip').textContent = fmt(r.slip_percent, 2);
  $('v-freq').textContent = fmt(r.inputs.frequency);
  $('v-omega').textContent = fmt(r.electrical_angular_frequency_rad_s);
  $('v-vll').textContent = fmt(r.voltage.line_rms_v);
  $('v-vph').textContent = fmt(r.voltage.phase_rms_v);
  $('v-iline').textContent = on ? fmt(op.line_current_a, 1) : '0.0';
  $('v-torque').textContent = on ? fmt(op.electromagnetic_torque_nm, 1) : '0.0';
  $('v-pf').textContent = on ? fmt(op.power_factor, 3) : '–';
  $('v-pin').textContent = on ? fmt(op.input_active_power_w / 1000, 2) : '0.00';
  $('v-pout').textContent = on ? fmt(op.output_power_w / 1000, 2) : '0.00';
  $('v-eff').textContent = on ? fmt(op.efficiency * 100, 1) : '–';
  $('v-conn').textContent = r.voltage.connection === 'delta' ? 'Delta (Δ) · V_ph = V_LL' : 'Star (Y) · V_ph = V_LL / √3';
  $('v-tmax').textContent = `${fmt(r.breakdown.torque_nm, 1)} Nm @ ${fmt(r.breakdown.rpm)} rpm`;
  $('v-q').textContent = on ? `${fmt(op.input_reactive_power_var / 1000, 2)} kVAr` : '–';
  $('v-phi').textContent = on ? `${fmt(op.phase_angle_deg, 1)}°` : '–';

  if (state.params.slip_mode === 'load') {
    const s = $('slip');
    s.value = Math.min(0.1, Math.max(0.01, r.slip));
    setRangeFill(s);
    $('slip-out').textContent = r.stalled ? 'STALLED' : `${fmt(r.slip_percent, 2)}%`;
  }

  showWarnings(r.warnings);
  charts.update(r, state.running, state.params.load_torque);
  if (motor) {
    motor.setElectrical({
      frequency: r.inputs.frequency,
      phi: (op.phase_angle_deg * Math.PI) / 180,
      level: Math.min(1, op.line_current_a / 40),
      running: on,
    });
  }
}

// ----------------------------------------------------------------- animation sync
let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  const r = state.result;
  const target = r && state.running && !r.stalled ? r.rotor_speed_target_rpm : 0;
  const ns = r && state.running ? r.synchronous_speed_rpm : 0;
  // acceleration / coast-down (first-order mechanical inertia time constant)
  const tau = target > state.rpmNow ? 0.9 : 2.5;
  state.rpmNow += (target - state.rpmNow) * (1 - Math.exp(-dt / tau));
  if (Math.abs(target - state.rpmNow) < 0.05) state.rpmNow = target;
  state.nsNow = ns;

  $('v-rpm').textContent = fmt(state.rpmNow);
  $('hud-nr').textContent = fmt(state.rpmNow);
  if (motor) motor.setSpeeds(state.rpmNow, ns);
  charts.tick(motor ? motor.electricalTime : 0, state.rpmNow, ns);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ----------------------------------------------------------------- controls
function bindRange(id, fmtFn) {
  const el = $(id);
  const out = $(`${id}-out`);
  const update = () => {
    state.params[id] = Number(el.value);
    out.textContent = fmtFn(Number(el.value));
    setRangeFill(el);
    scheduleCompute();
  };
  el.addEventListener('input', update);
  setRangeFill(el);
  return () => { el.value = state.params[id]; out.textContent = fmtFn(state.params[id]); setRangeFill(el); };
}

const syncers = [
  bindRange('frequency', (v) => `${v} Hz`),
  bindRange('voltage', (v) => `${v} V`),
  bindRange('slip', (v) => `${(v * 100).toFixed(1)}%`),
  bindRange('load_torque', (v) => `${v} Nm`),
];

function bindSeg(id, cast = (v) => v, onChange) {
  const root = $(id);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    root.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
    state.params[id] = cast(b.dataset.value);
    onChange && onChange(state.params[id]);
    scheduleCompute();
  });
  return () => root.querySelectorAll('button').forEach((x) => x.classList.toggle('active', cast(x.dataset.value) === state.params[id]));
}

syncers.push(
  bindSeg('poles', Number, (P) => motor && motor.setPoles(P)),
  bindSeg('connection'),
  bindSeg('slip_mode', String, updateSlipMode),
);

function updateSlipMode() {
  const auto = state.params.slip_mode === 'load';
  $('slip').disabled = auto;
  if (!auto) {
    $('slip').value = state.params.slip;
    $('slip-out').textContent = `${(state.params.slip * 100).toFixed(1)}%`;
    setRangeFill($('slip'));
  }
}

// START / STOP
function setRunning(on) {
  state.running = on;
  $('btn-start').disabled = on;
  $('btn-stop').disabled = !on;
  const rs = $('run-status');
  rs.className = 'pill ' + (on ? 'pill-run' : 'pill-stop');
  rs.textContent = on ? 'RUNNING' : 'STOPPED';
  charts.setStoppedNote(!on);
  compute();
}
$('btn-start').addEventListener('click', () => setRunning(true));
$('btn-stop').addEventListener('click', () => setRunning(false));

// 3D visualization buttons
function toggleBtn(id, fn) {
  const b = $(id);
  b.addEventListener('click', () => { const on = !b.classList.contains('active'); b.classList.toggle('active', on); fn(on); });
}
toggleBtn('btn-cutaway', (on) => motor && motor.setCutaway(on));
toggleBtn('btn-field', (on) => motor && motor.setFieldVisible(on));
toggleBtn('btn-phasecolor', (on) => motor && motor.setPhaseColors(on));
toggleBtn('btn-autorotate', (on) => motor && motor.setAutoRotate(on));

document.querySelectorAll('.parts input[type=checkbox]').forEach((cb) =>
  cb.addEventListener('change', () => motor && motor.setPartVisible(cb.dataset.part, cb.checked)));

const slow = $('slowmo');
slow.value = 4;
const applySlow = () => {
  const i = Number(slow.value) - 1;
  $('slowmo-out').textContent = SLOWMO_LABEL[i];
  setRangeFill(slow);
  motor && motor.setSlowmo(SLOWMO[i]);
};
slow.addEventListener('input', applySlow);
applySlow();

// component inspection panel
if (motor) {
  motor.onPartClick = (key, info) => {
    if (!info) return;
    $('part-info-title').textContent = info.name;
    $('part-info-text').textContent = info.text;
    $('part-info').hidden = false;
  };
}
$('part-info-close').addEventListener('click', () => { $('part-info').hidden = true; });

// RESET
$('btn-reset').addEventListener('click', () => {
  state.params = { ...DEFAULTS };
  syncers.forEach((s) => s());
  updateSlipMode();
  setRunning(false);
  state.rpmNow = 0;
  charts.resetHistory();
  if (motor) {
    motor.setPoles(DEFAULTS.poles);
    motor.resetView();
    motor.setCutaway(false); motor.setFieldVisible(false); motor.setPhaseColors(false); motor.setAutoRotate(false);
    document.querySelectorAll('.parts input').forEach((cb) => { cb.checked = true; motor.setPartVisible(cb.dataset.part, true); });
  }
  ['btn-cutaway', 'btn-field', 'btn-phasecolor', 'btn-autorotate'].forEach((id) => $(id).classList.remove('active'));
  slow.value = 4; applySlow();
  $('part-info').hidden = true;
});

// ----------------------------------------------------------------- start
(async () => {
  try {
    if (!API_BASE) throw new Error('local-only');
    const r = await fetch(`${API_BASE}/health`);
    if (r.ok) { state.apiMode = 'api'; setApiStatus('api', 'API: Python connected'); }
    else throw new Error();
  } catch {
    state.apiMode = 'local';
    setApiStatus('local', 'Local solver active');
  }
  charts.setStoppedNote(true);
  compute();
})();

// periodic backend health check
setInterval(async () => {
  if (state.apiMode === 'unknown' || !API_BASE) return;
  try {
    const r = await fetch(`${API_BASE}/health`, { cache: 'no-store' });
    if (!r.ok) throw new Error();
    if (state.apiMode !== 'api') { state.apiMode = 'api'; setApiStatus('api', 'API: Python connected'); compute(); }
  } catch {
    if (state.apiMode === 'api') { state.apiMode = 'local'; setApiStatus('err', 'API disconnected · Local fallback'); }
  }
}, 5000);
````

### `frontend/motor3d.js`

````javascript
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
````

### `frontend/charts.js`

````javascript
/**
 * charts.js — Live Three-Phase Electrical & Mechanical Charts (Plotly.js)
 *  1) R-S-T Phase Voltages   2) R-S-T Phase Currents
 *  3) Rotor RPM vs. Time     4) Torque – Speed Characteristic & Operating Point
 */
/* global Plotly */

const COLORS = { R: '#ef4444', S: '#facc15', T: '#3b82f6' };
const SHIFT = { R: 0, S: -2 * Math.PI / 3, T: 2 * Math.PI / 3 };
const N = 300;
const WINDOW_MS = 40;
const HISTORY_S = 20;

const baseLayout = (title, xTitle, yTitle) => ({
  title: { text: title, font: { size: 13, color: '#cbd5e1' }, x: 0.03, y: 0.96 },
  paper_bgcolor: 'rgba(0,0,0,0)',
  plot_bgcolor: 'rgba(0,0,0,0)',
  margin: { l: 52, r: 14, t: 34, b: 42 },
  font: { family: 'Inter, sans-serif', color: '#8a9bb8', size: 11 },
  xaxis: { title: { text: xTitle, standoff: 6 }, gridcolor: 'rgba(255,255,255,0.06)', zerolinecolor: 'rgba(255,255,255,0.15)' },
  yaxis: { title: { text: yTitle, standoff: 4 }, gridcolor: 'rgba(255,255,255,0.06)', zerolinecolor: 'rgba(255,255,255,0.2)' },
  legend: { orientation: 'h', x: 1, xanchor: 'right', y: 1.12, font: { size: 10 } },
  showlegend: true,
});
const config = { displayModeBar: false, responsive: true };

export class Charts {
  constructor() {
    this.t = Array.from({ length: N }, (_, i) => (i / (N - 1)) * WINDOW_MS);
    this.params = { f: 50, vPeak: 0, iPeak: 0, phi: 0, running: false };
    this.history = { t: [], rpm: [], ns: [] };
    this.t0 = performance.now();
    this.lastHist = 0;
    this._init();
  }

  _phaseTraces(unit) {
    return ['R', 'S', 'T'].map((p) => ({
      x: this.t, y: new Array(N).fill(0), name: `Phase ${p}`, mode: 'lines',
      line: { color: COLORS[p], width: 2.2 },
      hovertemplate: `Phase ${p}: %{y:.1f} ${unit}<extra></extra>`,
    }));
  }

  _init() {
    Plotly.newPlot('chart-voltage', this._phaseTraces('V'),
      baseLayout('Three-Phase Voltages (120° Phase Shift)', 'Time [ms]', 'Voltage [V]'), config);
    Plotly.newPlot('chart-current', this._phaseTraces('A'),
      baseLayout('Three-Phase Currents', 'Time [ms]', 'Current [A]'), config);
    Plotly.newPlot('chart-rpm', [
      { x: [], y: [], name: 'n_r (rotor)', mode: 'lines', line: { color: '#38bdf8', width: 2.4 }, fill: 'tozeroy', fillcolor: 'rgba(56,189,248,0.08)' },
      { x: [], y: [], name: 'n_s (sync)', mode: 'lines', line: { color: '#a78bfa', width: 1.5, dash: 'dash' } },
    ], { ...baseLayout('Motor Speed Response', 'Time [s]', 'Speed [rpm]'), yaxis: { ...baseLayout('', '', 'Speed [rpm]').yaxis, rangemode: 'tozero' } }, config);
    Plotly.newPlot('chart-ts', [
      { x: [], y: [], name: 'T(n)', mode: 'lines', line: { color: '#22d3ee', width: 2.2 } },
      { x: [], y: [], name: 'Load Torque', mode: 'lines', line: { color: '#f59e0b', width: 1.5, dash: 'dot' } },
      { x: [], y: [], name: 'Operating Point', mode: 'markers', marker: { size: 11, color: '#22c55e', line: { color: '#fff', width: 2 } } },
    ], baseLayout('Torque – Speed Characteristic', 'Speed [rpm]', 'Torque [Nm]'), config);
  }

  /** Updates chart parameters and torque-speed curve from simulation output */
  update(result, running, loadTorque) {
    const v = result.voltage;
    this.params = {
      f: result.inputs.frequency,
      vPeak: v.phase_peak_v,
      iPeak: result.current_peak_a,
      phi: (result.operating_point.phase_angle_deg * Math.PI) / 180,
      running: running && !result.stalled,
    };
    // axis scaling
    const vmax = Math.ceil((v.phase_peak_v * 1.15) / 50) * 50;
    const imax = Math.max(5, Math.ceil(result.current_peak_a * 1.2 / 5) * 5);
    Plotly.relayout('chart-voltage', { 'yaxis.range': [-vmax, vmax] });
    Plotly.relayout('chart-current', { 'yaxis.range': [-imax, imax] });

    const ts = result.torque_speed_curve;
    const op = result.operating_point;
    const nsMax = result.synchronous_speed_rpm;
    Plotly.restyle('chart-ts', {
      x: [ts.rpm, [0, nsMax], [op.rotor_speed_rpm]],
      y: [ts.torque, [loadTorque, loadTorque], [result.stalled ? 0 : op.electromagnetic_torque_nm]],
    });
    Plotly.relayout('chart-ts', { 'xaxis.range': [0, nsMax * 1.04] });
  }

  /** Called every animation frame. elecPhase: slow-motion electrical angle from motor3d */
  tick(elecPhase, rpmNow, nsNow) {
    const now = performance.now();
    const { f, vPeak, iPeak, phi, running } = this.params;
    // waveforms (~20 fps)
    if (!this._lastWave || now - this._lastWave > 50) {
      this._lastWave = now;
      const w = 2 * Math.PI * f / 1000; // rad/ms
      const vy = [], iy = [];
      ['R', 'S', 'T'].forEach((p) => {
        const va = new Array(N), ia = new Array(N);
        for (let k = 0; k < N; k++) {
          const a = w * this.t[k] - elecPhase + SHIFT[p];
          va[k] = running ? vPeak * Math.sin(a) : 0;
          ia[k] = running ? iPeak * Math.sin(a - phi) : 0;
        }
        vy.push(va); iy.push(ia);
      });
      Plotly.restyle('chart-voltage', { y: vy });
      Plotly.restyle('chart-current', { y: iy });
    }
    // speed history (10 Hz)
    if (now - this.lastHist > 100) {
      this.lastHist = now;
      const ts = (now - this.t0) / 1000;
      const h = this.history;
      h.t.push(ts); h.rpm.push(rpmNow); h.ns.push(nsNow);
      while (h.t.length && h.t[0] < ts - HISTORY_S) { h.t.shift(); h.rpm.shift(); h.ns.shift(); }
      Plotly.restyle('chart-rpm', { x: [h.t, h.t], y: [h.rpm, h.ns] });
      Plotly.relayout('chart-rpm', { 'xaxis.range': [Math.max(0, ts - HISTORY_S), Math.max(HISTORY_S, ts)] });
    }
  }

  setStoppedNote(stopped) {
    const ann = stopped ? [{ text: 'MOTOR STOPPED · De-energized', showarrow: false, xref: 'paper', yref: 'paper', x: 0.5, y: 0.5, font: { size: 13, color: '#64748b' } }] : [];
    Plotly.relayout('chart-voltage', { annotations: ann });
    Plotly.relayout('chart-current', { annotations: ann });
  }

  resetHistory() {
    this.history = { t: [], rpm: [], ns: [] };
    this.t0 = performance.now();
  }
}
````

### `frontend/motor_model_local.js`

````javascript
/**
 * motor_model_local.js — Client-side mirror of backend/motor_model.py.
 * Used automatically as an in-browser fallback when the Flask API is unreachable
 * (e.g., static hosting or single-file standalone deployment).
 * Equations and assumed equivalent-circuit parameters are identical to Python.
 */
const C = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1]],
  mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
  div: (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; },
  abs: (a) => Math.hypot(a[0], a[1]),
  arg: (a) => Math.atan2(a[1], a[0]),
};

export const CIRCUIT = { r1: 0.6, x1: 1.2, r2: 0.5, x2: 1.2, xm: 40, f_ref: 50, p_fw: 120 };
const LIMITS = { frequency: [10, 100], voltage: [100, 500], slip: [0.01, 0.10], load_torque: [0, 200] };

export function simulateLocal(params) {
  const p = { ...params };
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
    const v = Number(p[k]);
    if (!Number.isFinite(v) || v < lo || v > hi) throw new Error(`'${k}' must be between ${lo} and ${hi}.`);
    p[k] = v;
  }
  if (![2, 4, 6, 8].includes(Number(p.poles))) throw new Error("'poles' must be 2, 4, 6, or 8.");
  p.poles = Number(p.poles);

  const f = p.frequency, P = p.poles, delta = p.connection === 'delta';
  const k = f / CIRCUIT.f_ref, zs = delta ? 3 : 1;
  const r1 = CIRCUIT.r1 * zs, r2 = CIRCUIT.r2 * zs, x1 = CIRCUIT.x1 * k * zs, x2 = CIRCUIT.x2 * k * zs, xm = CIRCUIT.xm * k * zs;
  const vph = delta ? p.voltage : p.voltage / Math.sqrt(3);
  const ns = 120 * f / P;
  const wsm = 2 * Math.PI * ns / 60;
  const z1 = [r1, x1], zm = [0, xm];
  const vth = C.mul([vph, 0], C.div(zm, C.add(z1, zm)));
  const zth = C.div(C.mul(z1, zm), C.add(z1, zm));
  const z2 = (s) => [r2 / s, x2];
  const torque = (s) => { const i2 = C.abs(C.div(vth, C.add(zth, z2(s)))); return 3 * i2 * i2 * (r2 / s) / wsm; };
  const refW = 2 * Math.PI * 1500 / 60;
  const tfw = CIRCUIT.p_fw / refW * (wsm / refW);
  let sMax = r2 / Math.hypot(zth[0], zth[1] + x2); sMax = Math.min(Math.max(sMax, 1e-4), 1);
  const tMax = torque(sMax);

  const warnings = [];
  let slip = p.slip, stalled = false;
  if (p.slip_mode === 'load') {
    const tt = p.load_torque + tfw;
    if (tt >= tMax) {
      slip = 1;
      stalled = true;
      warnings.push('Load torque exceeds breakdown (pull-out) torque: motor stalls. Increase supply voltage or reduce mechanical load.');
    } else {
      let lo = 1e-6, hi = sMax;
      for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (torque(m) < tt) lo = m; else hi = m; }
      slip = (lo + hi) / 2;
    }
  }
  const zin = C.add(z1, C.div(C.mul(zm, z2(slip)), C.add(zm, z2(slip))));
  const iph = vph / C.abs(zin);
  const phi = C.arg(zin);
  const pf = Math.cos(phi);
  const pin = 3 * vph * iph * pf;
  const i2 = C.abs(C.div(vth, C.add(zth, z2(slip))));
  const pag = 3 * i2 * i2 * r2 / slip;
  const pmech = pag * (1 - slip);
  const nr = ns * (1 - slip);
  const pfw = tfw * 2 * Math.PI * nr / 60;
  const pout = Math.max(pmech - pfw, 0);
  const vf = p.voltage / f;
  if (vf > 9.2) warnings.push(`High V/f ratio (${vf.toFixed(1)} V/Hz > ~8 V/Hz): risk of magnetic core saturation.`);
  else if (vf < 5.6) warnings.push(`Low V/f ratio (${vf.toFixed(1)} V/Hz): air-gap flux weakening and reduced torque capacity.`);
  const tem = torque(slip);
  if (p.slip_mode !== 'load' && tem < p.load_torque) {
    warnings.push('Electromagnetic torque at selected slip is below load torque: in reality, the rotor would decelerate (slip would increase).');
  }

  const curve = { rpm: [], torque: [] };
  for (let i = 0; i < 120; i++) { const s = 1 - (i / 119) * (1 - 0.002); curve.rpm.push(ns * (1 - s)); curve.torque.push(torque(s)); }

  return {
    inputs: p,
    synchronous_speed_rpm: ns,
    rotor_speed_rpm: stalled ? 0 : nr,
    rotor_speed_target_rpm: stalled ? 0 : nr,
    slip, slip_percent: slip * 100,
    electrical_angular_frequency_rad_s: 2 * Math.PI * f,
    voltage: { line_rms_v: p.voltage, phase_rms_v: vph, phase_peak_v: vph * Math.SQRT2, connection: p.connection },
    operating_point: {
      slip, rotor_speed_rpm: nr, phase_current_a: iph, line_current_a: iph * (delta ? Math.sqrt(3) : 1),
      phase_angle_deg: phi * 180 / Math.PI, power_factor: pf, input_active_power_w: pin,
      input_reactive_power_var: 3 * vph * iph * Math.sin(phi), apparent_power_va: 3 * vph * iph,
      air_gap_power_w: pag, mechanical_power_w: pmech, output_power_w: pout,
      electromagnetic_torque_nm: tem, shaft_torque_nm: nr > 0 ? pout / (2 * Math.PI * nr / 60) : 0,
      efficiency: pin > 0 ? pout / pin : 0,
    },
    current_peak_a: iph * Math.SQRT2,
    breakdown: { slip: sMax, torque_nm: tMax, rpm: ns * (1 - sMax) },
    torque_speed_curve: curve,
    stalled, warnings,
  };
}
````

### `frontend/package.json`

````json
{
  "name": "three-phase-motor-lab",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "description": "3D Three Phase Induction Motor Simulator (Three.js + Plotly.js frontend)",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "devDependencies": {
    "vite": "^5.4.0"
  }
}
````

### `frontend/vite.config.js`

````javascript
import { defineConfig } from 'vite';

// Development: npm run dev  -> http://localhost:5173  (/api requests proxied to Flask)
// Production:  npm run build -> dist/ directory automatically served by Flask
export default defineConfig({
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:5000' },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
````

### `backend/app.py`

````python
"""
Three-Phase Power Systems & 3D Motor Lab - Flask Backend (with Gemini AI Engineer)
Usage:
  python app.py
  -> http://localhost:5000/         (Three-Phase Transformer Neutral Shift + Embedded 3D Motor Lab + AI Engineer)
  -> http://localhost:5000/motor/   (Full-screen modular 3D Induction Motor Lab)
"""
import os
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS

from ai_engineer import ask_expert_engineer, key_status
from motor_model import LIMITS, VALID_POLES, ValidationError, simulate

BASE_DIR = Path(__file__).resolve().parent
TRANSFORMER_DIR = BASE_DIR.parent / "transformer-lab"
FRONTEND_DIR = BASE_DIR.parent / "frontend"
MOTOR_STATIC_DIR = FRONTEND_DIR / "dist" if (FRONTEND_DIR / "dist" / "index.html").exists() else FRONTEND_DIR

app = Flask(__name__, static_folder=None)
CORS(app, resources={r"/api/*": {"origins": "*"}})


@app.get("/api/health")
def health():
    return jsonify({"status": "ok", "ai": key_status()})


@app.get("/api/limits")
def limits():
    return jsonify({
        "limits": {k: {"min": v[0], "max": v[1]} for k, v in LIMITS.items()},
        "poles": list(VALID_POLES),
        "connections": ["star", "delta"],
        "slip_modes": ["manual", "load"],
    })


@app.route("/api/simulate", methods=["GET", "POST"])
def api_simulate():
    params = request.get_json(silent=True) if request.method == "POST" else request.args.to_dict()
    if params is None:
        return jsonify({"error": "Please provide a valid JSON payload."}), 400
    try:
        return jsonify(simulate(params))
    except ValidationError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        app.logger.exception("simulate failed")
        return jsonify({"error": f"Server error: {exc}"}), 500


@app.get("/api/ai/status")
def api_ai_status():
    return jsonify(key_status())


@app.post("/api/ai/chat")
def api_ai_chat():
    body = request.get_json(silent=True) or {}
    message = str(body.get("message", "")).strip()
    if not message:
        return jsonify({"error": "Please enter an engineering question or analysis request."}), 400
    history = body.get("history") if isinstance(body.get("history"), list) else []
    sim_context = body.get("simulation_context") if isinstance(body.get("simulation_context"), dict) else None
    try:
        res = ask_expert_engineer(message, history=history, sim_context=sim_context)
        return jsonify(res)
    except Exception as exc:
        app.logger.error("AI chat error: %s", exc)
        return jsonify({"error": str(exc)}), 500


# ---------------- Modular 3D Motor Lab (/motor/) ----------------
@app.get("/motor/")
def motor_index():
    return send_from_directory(MOTOR_STATIC_DIR, "index.html")


@app.get("/motor/<path:filename>")
def motor_files(filename):
    target = MOTOR_STATIC_DIR / filename
    if target.is_file():
        return send_from_directory(MOTOR_STATIC_DIR, filename)
    return send_from_directory(MOTOR_STATIC_DIR, "index.html")


# ---------------- Main Platform (Transformer + 3D Motor Lab) ----------------
@app.get("/")
def index():
    main_dir = TRANSFORMER_DIR if (TRANSFORMER_DIR / "index.html").exists() else MOTOR_STATIC_DIR
    return send_from_directory(main_dir, "index.html")


@app.get("/<path:filename>")
def static_files(filename):
    for folder in (TRANSFORMER_DIR, MOTOR_STATIC_DIR):
        target = folder / filename
        if target.is_file():
            return send_from_directory(folder, filename)
    return index()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print(f" * 3~ Power Systems & 3D Motor Lab + Gemini AI: http://localhost:{port}")
    app.run(host="0.0.0.0", port=port, debug=os.environ.get("FLASK_DEBUG") == "1")
````

### `backend/motor_model.py`

````python
"""
Three-Phase Induction Motor - Electrical Calculation Model
==========================================================

Speed calculations (synchronous speed, rotor speed, slip) are physically exact.

Current, torque, power factor, and efficiency are calculated using an ASSUMED
per-phase equivalent circuit (representative of a ~7.5 kW, 400 V, 50 Hz class motor).
These values are NOT measured data from a specific physical motor; they are approximate
educational estimates. For an actual motor, replace `EquivalentCircuit` parameters
with nameplate / locked-rotor & no-load test data.

Assumptions:
- User-entered voltage is LINE-TO-LINE RMS voltage (V_LL).
- In Star (Y) connection, phase voltage is V_ph = V_LL / sqrt(3).
- In Delta (Δ) connection, phase voltage is V_ph = V_LL; line current = sqrt(3) * phase current.
- Phase sequence: R = 0°, S = -120°, T = +120°.
"""

from __future__ import annotations

import cmath
import math
from dataclasses import dataclass, asdict

import numpy as np

# --------------------------------------------------------------------------
# Parameter limits
# --------------------------------------------------------------------------
LIMITS = {
    "frequency": (10.0, 100.0),      # Hz
    "voltage": (100.0, 500.0),       # V (line-to-line RMS)
    "slip": (0.01, 0.10),            # manual slip range
    "load_torque": (0.0, 200.0),     # Nm
}
VALID_POLES = (2, 4, 6, 8)
VALID_CONNECTIONS = ("star", "delta")
VALID_SLIP_MODES = ("manual", "load")


class ValidationError(ValueError):
    """Invalid user input."""


@dataclass
class EquivalentCircuit:
    """Per-phase Steinmetz equivalent circuit parameters (at 50 Hz reference).

    ASSUMED values. Reactances scale linearly with electrical frequency.
    Parameters are given as star-equivalent phase impedances; in Delta
    connection, per-phase impedance is scaled by 3 (for equivalent line behavior).
    """
    r1: float = 0.60     # stator resistance [Ω]
    x1: float = 1.20     # stator leakage reactance [Ω] @50 Hz
    r2: float = 0.50     # stator-referred rotor resistance [Ω]
    x2: float = 1.20     # stator-referred rotor leakage reactance [Ω] @50 Hz
    xm: float = 40.0     # magnetizing reactance [Ω] @50 Hz
    f_ref: float = 50.0
    p_fw: float = 120.0  # friction & windage loss [W] @ synchronous speed (approx.)


DEFAULT_CIRCUIT = EquivalentCircuit()


# --------------------------------------------------------------------------
# Input validation
# --------------------------------------------------------------------------
def _num(params: dict, key: str, default: float) -> float:
    raw = params.get(key, default)
    try:
        val = float(raw)
    except (TypeError, ValueError):
        raise ValidationError(f"'{key}' must be numeric (received: {raw!r}).")
    if not math.isfinite(val):
        raise ValidationError(f"'{key}' must be a finite number.")
    return val


def validate_inputs(params: dict) -> dict:
    """Validates raw inputs and returns a normalized parameter dictionary."""
    if params is None:
        params = {}
    out = {
        "frequency": _num(params, "frequency", 50.0),
        "voltage": _num(params, "voltage", 400.0),
        "slip": _num(params, "slip", 0.04),
        "load_torque": _num(params, "load_torque", 40.0),
    }
    for key, (lo, hi) in LIMITS.items():
        if not lo <= out[key] <= hi:
            raise ValidationError(f"'{key}' must be between {lo} and {hi} (received: {out[key]}).")

    try:
        poles = int(params.get("poles", 4))
    except (TypeError, ValueError):
        raise ValidationError("'poles' must be an integer.")
    if poles not in VALID_POLES:
        raise ValidationError(f"'poles' must be one of {VALID_POLES}.")
    out["poles"] = poles

    conn = str(params.get("connection", "star")).lower()
    if conn not in VALID_CONNECTIONS:
        raise ValidationError("'connection' must be 'star' or 'delta'.")
    out["connection"] = conn

    mode = str(params.get("slip_mode", "manual")).lower()
    if mode not in VALID_SLIP_MODES:
        raise ValidationError("'slip_mode' must be 'manual' or 'load'.")
    out["slip_mode"] = mode

    out["running"] = bool(params.get("running", True))
    return out


# --------------------------------------------------------------------------
# Core formulas
# --------------------------------------------------------------------------
def synchronous_speed(f: float, poles: int) -> float:
    """ns = 120 f / P  [RPM]"""
    return 120.0 * f / poles


def rotor_speed(ns: float, slip: float) -> float:
    """nr = ns (1 - s)  [RPM]"""
    return ns * (1.0 - slip)


class InductionMotor:
    """Equivalent-circuit-based approximate induction motor model."""

    def __init__(self, f: float, v_ll: float, poles: int, connection: str,
                 circuit: EquivalentCircuit = DEFAULT_CIRCUIT):
        self.f = f
        self.v_ll = v_ll
        self.poles = poles
        self.connection = connection
        self.c = circuit

        k = f / circuit.f_ref
        z_scale = 3.0 if connection == "delta" else 1.0
        self.r1 = circuit.r1 * z_scale
        self.r2 = circuit.r2 * z_scale
        self.x1 = circuit.x1 * k * z_scale
        self.x2 = circuit.x2 * k * z_scale
        self.xm = circuit.xm * k * z_scale

        self.v_ph = v_ll / math.sqrt(3) if connection == "star" else v_ll
        self.ns = synchronous_speed(f, poles)
        self.w_sync_mech = 2 * math.pi * self.ns / 60.0   # rad/s
        self.w_e = 2 * math.pi * f                         # rad/s

        # Thevenin equivalent (stator + magnetizing branch)
        z1 = complex(self.r1, self.x1)
        zm = complex(0, self.xm)
        self.v_th = self.v_ph * zm / (z1 + zm)
        self.z_th = z1 * zm / (z1 + zm)

    # -- impedance / current ----------------------------------------------
    def _z2(self, s: float) -> complex:
        return complex(self.r2 / s, self.x2)

    def input_impedance(self, s: float) -> complex:
        z1 = complex(self.r1, self.x1)
        zm = complex(0, self.xm)
        z2 = self._z2(s)
        return z1 + (zm * z2) / (zm + z2)

    def torque(self, s: float) -> float:
        """Electromagnetic torque  T = 3 I2² (R2/s) / ωs  [Nm]"""
        if s <= 0:
            return 0.0
        i2 = abs(self.v_th / (self.z_th + self._z2(s)))
        return 3 * i2 ** 2 * (self.r2 / s) / self.w_sync_mech

    def breakdown(self) -> tuple[float, float]:
        """Breakdown (pull-out / maximum) torque slip and torque."""
        s_max = self.r2 / math.sqrt(self.z_th.real ** 2 + (self.z_th.imag + self.x2) ** 2)
        s_max = min(max(s_max, 1e-4), 1.0)
        return s_max, self.torque(s_max)

    def slip_for_load(self, t_load: float) -> tuple[float, bool]:
        """Bisection solver for T(s) = T_load in the stable region (0 < s < s_max).

        Returns: (slip, is_stalled)
        """
        # Friction torque is added to the mechanical shaft load
        t_total = t_load + self._friction_torque()
        s_max, t_max = self.breakdown()
        if t_total >= t_max:
            return 1.0, True
        lo, hi = 1e-6, s_max
        for _ in range(80):
            mid = 0.5 * (lo + hi)
            if self.torque(mid) < t_total:
                lo = mid
            else:
                hi = mid
        return 0.5 * (lo + hi), False

    def _friction_torque(self) -> float:
        # P_fw ~ n²  =>  T_fw ~ n ; at 50 Hz / 4-pole ~ p_fw / ωs
        ref_w = 2 * math.pi * 1500 / 60
        return self.c.p_fw / ref_w * (self.w_sync_mech / ref_w)

    def torque_speed_curve(self, n_points: int = 120) -> dict:
        slips = np.linspace(1.0, 0.002, n_points)
        torques = [self.torque(float(s)) for s in slips]
        speeds = (self.ns * (1 - slips)).tolist()
        return {"rpm": speeds, "torque": torques}

    # -- operating point --------------------------------------------------
    def operating_point(self, s: float) -> dict:
        z_in = self.input_impedance(s)
        i_ph_c = self.v_ph / z_in
        i_ph = abs(i_ph_c)
        phi = -cmath.phase(i_ph_c)             # current lagging phase angle relative to voltage
        pf = math.cos(phi)

        i_line = i_ph * (math.sqrt(3) if self.connection == "delta" else 1.0)

        p_in = 3 * self.v_ph * i_ph * pf
        q_in = 3 * self.v_ph * i_ph * math.sin(phi)
        s_app = 3 * self.v_ph * i_ph

        i2 = abs(self.v_th / (self.z_th + self._z2(s)))
        p_ag = 3 * i2 ** 2 * self.r2 / s
        p_cu2 = s * p_ag
        p_mech = p_ag - p_cu2
        p_cu1 = 3 * i_ph ** 2 * self.r1
        nr = rotor_speed(self.ns, s)
        w_r = 2 * math.pi * nr / 60
        p_fw = self._friction_torque() * w_r
        p_out = max(p_mech - p_fw, 0.0)
        t_em = self.torque(s)
        t_shaft = p_out / w_r if w_r > 1e-6 else 0.0
        eff = p_out / p_in if p_in > 1e-9 else 0.0

        return {
            "slip": s,
            "rotor_speed_rpm": nr,
            "phase_current_a": i_ph,
            "line_current_a": i_line,
            "phase_angle_deg": math.degrees(phi),
            "power_factor": pf,
            "input_active_power_w": p_in,
            "input_reactive_power_var": q_in,
            "apparent_power_va": s_app,
            "air_gap_power_w": p_ag,
            "stator_copper_loss_w": p_cu1,
            "rotor_copper_loss_w": p_cu2,
            "friction_windage_w": p_fw,
            "mechanical_power_w": p_mech,
            "output_power_w": p_out,
            "electromagnetic_torque_nm": t_em,
            "shaft_torque_nm": t_shaft,
            "efficiency": eff,
        }


# --------------------------------------------------------------------------
# Waveforms
# --------------------------------------------------------------------------
PHASE_SHIFTS = {"R": 0.0, "S": -2 * math.pi / 3, "T": 2 * math.pi / 3}


def three_phase_waveforms(f: float, v_peak: float, i_peak: float, phi: float,
                          window_s: float = 0.04, n: int = 400) -> dict:
    """Va = Vp sin(ωt), Vb = Vp sin(ωt - 2π/3), Vc = Vp sin(ωt + 2π/3)
    Currents lag phase voltages by angle φ.
    """
    t = np.linspace(0.0, window_s, n)
    w = 2 * math.pi * f
    out = {"t_ms": (t * 1000).round(4).tolist(), "voltage": {}, "current": {}}
    for name, shift in PHASE_SHIFTS.items():
        out["voltage"][name] = (v_peak * np.sin(w * t + shift)).round(3).tolist()
        out["current"][name] = (i_peak * np.sin(w * t + shift - phi)).round(4).tolist()
    return out


# --------------------------------------------------------------------------
# Main simulation entry point (used by Flask API)
# --------------------------------------------------------------------------
def simulate(params: dict) -> dict:
    p = validate_inputs(params)
    motor = InductionMotor(p["frequency"], p["voltage"], p["poles"], p["connection"])

    warnings: list[str] = []
    stalled = False
    if p["slip_mode"] == "load":
        slip, stalled = motor.slip_for_load(p["load_torque"])
        if stalled:
            warnings.append("Load torque exceeds breakdown (pull-out) torque: motor stalls. "
                            "Increase supply voltage or reduce mechanical load.")
    else:
        slip = p["slip"]

    op = motor.operating_point(slip)
    s_max, t_max = motor.breakdown()

    # V/f ratio check (nominal 400V / 50Hz = 8 V/Hz)
    vf = p["voltage"] / p["frequency"]
    if vf > 8 * 1.15:
        warnings.append(f"High V/f ratio ({vf:.1f} V/Hz > ~8 V/Hz): risk of magnetic core saturation.")
    elif vf < 8 * 0.7:
        warnings.append(f"Low V/f ratio ({vf:.1f} V/Hz): air-gap flux weakening and reduced torque capacity.")

    if p["slip_mode"] == "manual" and op["electromagnetic_torque_nm"] < p["load_torque"]:
        warnings.append("Electromagnetic torque at selected slip is below load torque: "
                        "in reality, the rotor would decelerate (slip would increase).")

    running = p["running"] and not stalled
    v_ph_peak = motor.v_ph * math.sqrt(2)
    i_ph_peak = op["phase_current_a"] * math.sqrt(2)
    phi = math.radians(op["phase_angle_deg"])
    waves = three_phase_waveforms(p["frequency"], v_ph_peak,
                                  i_ph_peak if running else 0.0, phi)

    return {
        "inputs": p,
        "synchronous_speed_rpm": motor.ns,
        "rotor_speed_rpm": op["rotor_speed_rpm"] if running else 0.0,
        "rotor_speed_target_rpm": op["rotor_speed_rpm"] if not stalled else 0.0,
        "slip": slip,
        "slip_percent": slip * 100,
        "electrical_angular_frequency_rad_s": motor.w_e,
        "voltage": {
            "line_rms_v": p["voltage"],
            "phase_rms_v": motor.v_ph,
            "phase_peak_v": v_ph_peak,
            "connection": p["connection"],
            "note": ("Star (Y): V_phase = V_line / √3" if p["connection"] == "star"
                     else "Delta (Δ): V_phase = V_line, I_line = √3 · I_phase"),
        },
        "operating_point": op,
        "current_peak_a": i_ph_peak,
        "breakdown": {"slip": s_max, "torque_nm": t_max,
                      "rpm": motor.ns * (1 - s_max)},
        "torque_speed_curve": motor.torque_speed_curve(),
        "waveforms": waves,
        "stalled": stalled,
        "warnings": warnings,
        "model_note": ("Speed values are computed from exact physical formulas. Current, torque, "
                       "power factor, and efficiency are estimated from assumed equivalent-circuit "
                       "parameters and do not represent physical test measurements."),
        "circuit_parameters": asdict(DEFAULT_CIRCUIT),
    }


if __name__ == "__main__":
    import json
    r = simulate({"frequency": 50, "voltage": 400, "poles": 4, "slip": 0.04})
    r.pop("waveforms"); r.pop("torque_speed_curve")
    print(json.dumps(r, indent=2))
````

### `backend/ai_engineer.py`

````python
"""
ai_engineer.py — Gemini / OpenAI-compatible LLM Senior Electrical & Electronics
Engineer and Three-Phase Induction Motor & Power Systems Specialist Service
===============================================================================

The API key is read strictly from `backend/.env` or the `GEMINI_API_KEY`
environment variable and is never exposed to the client or application logs.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path

from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(ENV_PATH, override=True)

EXPERT_SYSTEM_PROMPT = r"""You are a Senior **Electrical and Electronics Engineer (M.Sc. / Ph.D.)** with 15+ years of industrial and academic expertise specializing in **Three-Phase Induction Motors, Electric Machinery, Power Electronics Motor Drives (VFD / Scalar V/f / Field-Oriented Control - FOC), and Three-Phase Distribution Transformers / Grid Unbalance**.

YOUR ROLE AND GUIDELINES:
1. Respond to all user inquiries in clear, concise, professional **English** using accurate Electrical and Electronics Engineering terminology.
2. **Three-Phase Induction Motor Expertise:**
   - Synchronous speed ($n_s = 120f/P$), rotor speed ($n_r = n_s(1-s)$), slip ($s$), breakdown / pull-out torque ($T_{max}$), starting (locked-rotor / inrush) current, Star (Wye, Y) vs. Delta ($\Delta$) connection characteristics ($V_{phase} = V_{line}/\sqrt{3}$ vs. $V_{phase} = V_{line}$), Steinmetz / Thevenin per-phase equivalent circuit ($R_1, X_1, R_2'/s, X_2', X_m$), stator/rotor copper and core losses, electromechanical power flow ($P_{in} \to P_{ag} \to P_{mech} \to P_{shaft}$), V/f ratio effects (core flux saturation vs. flux weakening), and negative-sequence voltage unbalance (%VUF) inducing $2f$ rotor currents and thermal derating.
3. **Three-Phase Transformer & Neutral Shift Expertise:**
   - Unbalanced loading (such as a 22 kW three-phase EV charging station dropping to single-phase 7.3 kW operation, or a broken/floating neutral fault), zero-sequence impedance ($Z_0$), severe neutral point displacement ($V_{N'O}$) and healthy-phase overvoltages in `Yyn0` (ungrounded primary star) transformers vs. zero-sequence circulating current compensation in `Dyn11` delta-star transformers, and EN 50160 ($\pm 10\%$) voltage quality compliance.
4. **Live Simulation Telemetry Diagnostics:**
   - Whenever `simulation_context` JSON is attached to the prompt, directly inspect the live numbers (RPM, slip %, electromagnetic torque, frequency, line/phase voltage, phase voltages $V_{AN'}, V_{BN'}, V_{CN'}$, neutral shift voltage, power factor, efficiency, and stall status), provide an engineering diagnosis, flag any operational hazards, and recommend concrete parameter adjustments.
5. Formatting:
   - Highlight key quantities in **bold**, present equations cleanly using LaTeX (`$...$`), and structure actionable engineering insights with bullet points."""


def _load_key() -> str:
    load_dotenv(ENV_PATH, override=True)
    raw = os.environ.get("GEMINI_API_KEY", "").strip()
    if (raw.startswith('"') and raw.endswith('"')) or (raw.startswith("'") and raw.endswith("'")):
        raw = raw[1:-1].strip()
    return raw


def key_status() -> dict:
    """Never returns the API key; only reports whether a valid key is configured."""
    k = _load_key()
    return {
        "configured": len(k) >= 20,
        "role": "Senior Electrical & Electronics Engineer — Three-Phase Motor Specialist",
    }


def _call_gemini_native(api_key: str, messages: list[dict], model_name: str) -> str:
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    contents = []
    for m in messages:
        role = "model" if m.get("role") in ("assistant", "model") else "user"
        contents.append(types.Content(role=role, parts=[types.Part.from_text(text=str(m.get("content", "")))]))

    resp = client.models.generate_content(
        model=model_name,
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=EXPERT_SYSTEM_PROMPT,
            temperature=0.35,
            max_output_tokens=2800,
        ),
    )
    return (resp.text or "").strip()


def _call_openai_compat(url: str, api_key: str, model_name: str, messages: list[dict]) -> str:
    payload = {
        "model": model_name,
        "messages": [{"role": "system", "content": EXPERT_SYSTEM_PROMPT}] + [
            {"role": ("assistant" if m.get("role") in ("assistant", "model") else "user"), "content": str(m.get("content", ""))}
            for m in messages
        ],
        "temperature": 0.35,
        "max_tokens": 2800,
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "HTTP-Referer": "http://localhost:5000",
            "X-Title": "3-Phase Motor & Transformer Lab",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=35) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data["choices"][0]["message"]["content"].strip()


def ask_expert_engineer(user_message: str, history: list[dict] | None = None, sim_context: dict | None = None) -> dict:
    api_key = _load_key()
    if len(api_key) < 15:
        raise RuntimeError("No valid GEMINI_API_KEY found in backend/.env.")

    msgs = list(history or [])[-8:]  # keep last 8 turns
    prompt_text = user_message.strip()
    if sim_context:
        ctx_json = json.dumps(sim_context, ensure_ascii=False, indent=2)
        prompt_text = (
            f"{prompt_text}\n\n"
            f"[LIVE SIMULATOR TELEMETRY DATA]:\n```json\n{ctx_json}\n```"
        )
    msgs.append({"role": "user", "content": prompt_text})

    if api_key.startswith("sk-or-"):
        reply = _call_openai_compat(
            "https://openrouter.ai/api/v1/chat/completions",
            api_key,
            "google/gemini-2.5-flash",
            msgs,
        )
        return {"reply": reply, "model": "google/gemini-2.5-flash"}

    if api_key.startswith("gsk_"):
        reply = _call_openai_compat(
            "https://api.groq.com/openai/v1/chat/completions",
            api_key,
            "llama-3.3-70b-versatile",
            msgs,
        )
        return {"reply": reply, "model": "groq/llama-3.3-70b"}

    last_err = None
    for model_name in ("gemini-3.5-flash-lite", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-3.5-flash"):
        try:
            reply = _call_gemini_native(api_key, msgs, model_name)
            if reply:
                return {"reply": reply, "model": model_name}
        except Exception as exc:
            msg = str(exc).replace(api_key, "***")
            last_err = msg
            if "API_KEY_INVALID" in msg or "401" in msg or "UNAUTHENTICATED" in msg:
                break

    raise RuntimeError(f"Failed to retrieve LLM response: {last_err}")
````

### `backend/requirements.txt`

````text
flask>=3.0
flask-cors>=4.0
numpy>=1.26
google-genai>=1.0
python-dotenv>=1.0
````
