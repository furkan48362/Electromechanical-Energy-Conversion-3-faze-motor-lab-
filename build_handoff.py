"""
build_handoff.py — Bundles the 3D Three-Phase Motor Lab into a single-file standalone package.

Outputs (in handoff/ directory):
  three-phase-motor-lab.html : All HTML + CSS + JS merged into a single self-contained file (no Python required)
  HANDOFF.md                 : Integration guide + complete source code listing of all project files

Usage:  python build_handoff.py
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FE = ROOT / "frontend"
BE = ROOT / "backend"
OUT = ROOT / "handoff"
OUT.mkdir(exist_ok=True)

JS_ORDER = ["motor_model_local.js", "charts.js", "motor3d.js", "main.js"]


def strip_module(src: str, name: str) -> tuple[str, list[str]]:
    """Strips relative ES imports, collects external Three.js imports, and removes export keywords."""
    three_imports = []
    lines = []
    for line in src.splitlines():
        s = line.strip()
        if s.startswith("import "):
            if "'./" in s or '"./' in s:
                continue  # local module -> already merged
            three_imports.append(s)
            continue
        lines.append(re.sub(r"^export\s+(?=(const|class|function|let)\b)", "", line))
    body = f"// ===================== {name} =====================\n" + "\n".join(lines)
    return body, three_imports


def build_standalone() -> Path:
    html = (FE / "index.html").read_text(encoding="utf-8")
    css = (FE / "style.css").read_text(encoding="utf-8")

    imports, bodies = [], []
    for name in JS_ORDER:
        body, imps = strip_module((FE / name).read_text(encoding="utf-8"), name)
        bodies.append(body)
        for i in imps:
            if i not in imports:
                imports.append(i)

    js = "\n".join(imports) + "\n\n" + "\n\n".join(bodies)

    html = html.replace('<link rel="stylesheet" href="style.css" />', f"<style>\n{css}\n</style>")
    standalone_js = (
        "<script>\n"
        "  // Single-file standalone mode: uses in-browser equivalent-circuit solver by default.\n"
        "  // To connect to the Flask API instead, set: window.MOTOR_LAB_API = '/api';\n"
        "  if (window.MOTOR_LAB_API === undefined) window.MOTOR_LAB_API = null;\n"
        "</script>\n"
        f'  <script type="module">\n{js}\n  </script>'
    )
    html = html.replace('<script type="module" src="main.js"></script>', standalone_js)
    assert "<style>" in html and "Motor3D" in html, "bundle assembly failed"
    path = OUT / "three-phase-motor-lab.html"
    path.write_text(html, encoding="utf-8")
    return path


GUIDE = r"""# HANDOFF — Three-Phase Motor Lab (3D Three-Phase Induction Motor Simulator)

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
"""

SOURCE_FILES = [
    (FE / "index.html", "html"),
    (FE / "style.css", "css"),
    (FE / "main.js", "javascript"),
    (FE / "motor3d.js", "javascript"),
    (FE / "charts.js", "javascript"),
    (FE / "motor_model_local.js", "javascript"),
    (FE / "package.json", "json"),
    (FE / "vite.config.js", "javascript"),
    (BE / "app.py", "python"),
    (BE / "motor_model.py", "python"),
    (BE / "ai_engineer.py", "python"),
    (BE / "requirements.txt", "text"),
]


def build_md() -> Path:
    parts = [GUIDE]
    for path, lang in SOURCE_FILES:
        rel = path.relative_to(ROOT).as_posix()
        code = path.read_text(encoding="utf-8").rstrip()
        parts.append(f"\n### `{rel}`\n\n````{lang}\n{code}\n````\n")
    out = OUT / "HANDOFF.md"
    out.write_text("".join(parts), encoding="utf-8")
    return out


if __name__ == "__main__":
    a = build_standalone()
    b = build_md()
    for p in (a, b):
        print(f"{p}  ({p.stat().st_size / 1024:.1f} KB)")
