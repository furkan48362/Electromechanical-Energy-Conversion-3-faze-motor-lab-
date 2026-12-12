# Three-Phase Motor Lab & Transformer Neutral Shift Platform

Realistic 3D Three-Phase Squirrel-Cage Induction Motor Simulator + Three-Phase Distribution Transformer Unbalanced Load & Neutral Shift Platform + Python (Flask) Backend + Live Plotly Waveforms + Gemini AI Senior Electrical Engineer.

## Quick Start (No Node.js Required)

```powershell
cd motor-simulator\backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Open in your browser:
- **http://localhost:5000/** — Full Three-Phase Transformer Neutral Shift Presentation, Interactive Phasor Simulator, Embedded 3D Induction Motor Lab, and Gemini AI Electrical Engineer
- **http://localhost:5000/motor/** — Full-screen modular 3D Three-Phase Induction Motor Laboratory

## Vite Development Server (Optional, Requires Node.js)

```powershell
cd motor-simulator\frontend
npm install
npm run dev        # http://localhost:5173 , proxies /api -> Flask (port 5000)
npm run build      # outputs dist/, automatically served by Flask
```

## Static Deployment & Single-File Standalone Build

Run `python build_handoff.py` to generate `handoff/three-phase-motor-lab.html` (all HTML + CSS + JS merged into one file).
If the Flask API is unreachable, the simulator seamlessly falls back to the in-browser equivalent-circuit solver (`motor_model_local.js`).

To point the frontend to a remote API server, define before `main.js`:

```html
<script>window.MOTOR_LAB_API = 'https://your-server.com/api';</script>
```

## REST API

`POST /api/simulate`

```json
{ "frequency": 50, "voltage": 400, "poles": 4, "connection": "star",
  "slip_mode": "manual", "slip": 0.04, "load_torque": 40, "running": true }
```

- `slip_mode: "load"` solves rotor slip from mechanical load torque via the Thevenin equivalent circuit (including pull-out / stall detection).
- Voltage is **Line-to-Line RMS**. Star (Y): $V_{ph} = V_{LL}/\sqrt{3}$; Delta ($\Delta$): $V_{ph} = V_{LL}$.

`POST /api/ai/chat` — Sends live simulation telemetry and user questions to the Gemini AI Senior Electrical Engineer (`backend/.env` -> `GEMINI_API_KEY`).

## Governing Equations

- $n_s = 120 \cdot f / P$
- $n_r = n_s \cdot (1 - s)$
- $V_R = V_p \sin(\omega t)$, $V_S = V_p \sin(\omega t - 120^\circ)$, $V_T = V_p \sin(\omega t + 120^\circ)$
- $T = 3 \cdot I_2^2 \cdot (R_2 / s) / \omega_s$ (Thevenin equivalent circuit)

> Current, torque, power factor, and efficiency are estimated using **assumed** per-phase equivalent-circuit
> parameters (~7.5 kW, 400 V, 50 Hz class) and do not represent physical test bench measurements.
> To model a specific machine, update `EquivalentCircuit` in `backend/motor_model.py`.

## Project Structure

| File | Responsibility |
|---|---|
| `backend/app.py` | Flask REST API + static file server |
| `backend/motor_model.py` | Three-phase induction motor Steinmetz equivalent-circuit solver |
| `backend/ai_engineer.py` | Gemini AI Senior Electrical & 3-Phase Motor Engineer service |
| `frontend/motor3d.js` | Three.js 3D induction motor (cutaway, rotating field, phase colors, component inspector) |
| `frontend/charts.js` | Live Plotly electrical & mechanical charts |
| `frontend/main.js` | Motor Lab UI controls & API integration |
| `frontend/motor_model_local.js` | Client-side fallback equivalent-circuit solver |
| `transformer-lab/` | Three-Phase Transformer Neutral Shift presentation, live phasor simulator, Python/MATLAB scripts, and embedded 3D Motor Lab |
| `handoff/` | Single-file standalone HTML build & integration guide (`HANDOFF.md`) |
