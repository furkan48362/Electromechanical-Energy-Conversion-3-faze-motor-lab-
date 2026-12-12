/**
 * app.js — Three-Phase Transformer Neutral Shift (Scenario A) Interactive Simulator
 * & Gemini AI Senior Electrical Engineer Client
 *
 * Executes the exact same 3x3 complex symmetrical-component phasor nodal solver as Python `simulation.py`:
 *   E_abc - (Z_trafo + Z_n * 1_3x3) * diag(Y_load) * V_load = V_load
 */
/* global Plotly */

// -------------------- Complex Number Helpers --------------------
const Cx = {
  create: (re = 0, im = 0) => ({ re, im }),
  polar: (r, rad) => ({ re: r * Math.cos(rad), im: r * Math.sin(rad) }),
  add: (a, b) => ({ re: a.re + b.re, im: a.im + b.im }),
  sub: (a, b) => ({ re: a.re - b.re, im: a.im - b.im }),
  mul: (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re }),
  scale: (a, k) => ({ re: a.re * k, im: a.im * k }),
  conj: (a) => ({ re: a.re, im: -a.im }),
  div: (a, b) => {
    const d = b.re * b.re + b.im * b.im || 1e-18;
    return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
  },
  abs: (a) => Math.hypot(a.re, a.im),
  deg: (a) => (Math.atan2(a.im, a.re) * 180) / Math.PI,
};

// 3x3 Complex Linear System Solver (Gaussian Elimination with partial pivoting): A * x = b
function solve3x3Complex(A, b) {
  const M = A.map((row, i) => [...row.map((c) => ({ ...c })), { ...b[i] }]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let r = col + 1; r < 3; r++) {
      if (Cx.abs(M[r][col]) > Cx.abs(M[pivot][col])) pivot = r;
    }
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const pv = M[col][col];
    for (let j = col; j < 4; j++) M[col][j] = Cx.div(M[col][j], pv);
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j < 4; j++) {
        M[r][j] = Cx.sub(M[r][j], Cx.mul(factor, M[col][j]));
      }
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

// -------------------- Three-Phase Transformer Solver --------------------
function simulateTransformer({ loadsKw, pf, ukPct, rnOhm, connection }) {
  const sNomVa = 100e3;
  const vLL = 400.0;
  const vPh = vLL / Math.sqrt(3); // 230.94 V
  const xr = 4.0;
  const zBase = (vLL * vLL) / sNomVa; // 1.60 Ohm
  const zMag = (ukPct / 100) * zBase;
  const r1 = zMag / Math.sqrt(1 + xr * xr);
  const x1 = r1 * xr;
  const z1 = Cx.create(r1, x1);

  let z0, zn;
  if (connection === 'Dyn11') {
    z0 = z1;
    zn = Cx.create(rnOhm, rnOhm * 0.4);
  } else if (connection === 'Yy_isolated') {
    z0 = Cx.scale(z1, 35.0); // Ungrounded primary star: high zero-sequence impedance
    zn = Cx.create(rnOhm, rnOhm * 0.4);
  } else {
    // Yy_floating: broken / floating neutral conductor
    z0 = z1;
    zn = Cx.create(1e8, 0);
  }

  const zs = Cx.scale(Cx.add(z0, Cx.scale(z1, 2)), 1 / 3);
  const zm = Cx.scale(Cx.sub(z0, z1), 1 / 3);
  const Ztrafo = [
    [zs, zm, zm],
    [zm, zs, zm],
    [zm, zm, zs],
  ];

  const E = [
    Cx.polar(vPh, 0),
    Cx.polar(vPh, (-2 * Math.PI) / 3),
    Cx.polar(vPh, (+2 * Math.PI) / 3),
  ];

  const phi = Math.acos(Math.min(Math.max(pf, 0.1), 1.0));
  const Yload = loadsKw.map((pKw) => {
    if (pKw <= 1e-5) return Cx.create(0, 0);
    const sVa = (pKw * 1000) / pf;
    const sC = Cx.polar(sVa, phi);
    return Cx.scale(Cx.conj(sC), 1 / (vPh * vPh));
  });

  // A_mat = I + (Z_trafo + zn * ones) * diag(Y_load)
  const Amat = [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) => {
      const zTot_ij = Cx.add(Ztrafo[i][j], zn);
      const prod = Cx.mul(zTot_ij, Yload[j]);
      return i === j ? Cx.add(Cx.create(1, 0), prod) : prod;
    })
  );

  const Vload = solve3x3Complex(Amat, E);
  const Iabc = Vload.map((v, i) => Cx.mul(Yload[i], v));
  const In = Cx.add(Cx.add(Iabc[0], Iabc[1]), Iabc[2]);

  // Effective neutral point shift phasor relative to ideal source star point O(0,0):
  const d0 = Cx.sub(E[0], Vload[0]);
  const d1 = Cx.sub(E[1], Vload[1]);
  const d2 = Cx.sub(E[2], Vload[2]);
  const Vshift = Cx.scale(Cx.add(Cx.add(d0, d1), d2), 1 / 3);

  const Vterm = [0, 1, 2].map((i) => Cx.add(Vload[i], Vshift));

  // Symmetrical components zero-sequence unbalance percentage
  const a1 = Cx.polar(1, (2 * Math.PI) / 3);
  const a2 = Cx.polar(1, (4 * Math.PI) / 3);
  const V0 = Cx.scale(Cx.add(Cx.add(Vload[0], Vload[1]), Vload[2]), 1 / 3);
  const V1 = Cx.scale(
    Cx.add(Cx.add(Vload[0], Cx.mul(a1, Vload[1])), Cx.mul(a2, Vload[2])),
    1 / 3
  );
  const v0Pct = (Cx.abs(V0) / (Cx.abs(V1) || 1)) * 100;

  return { vPh, E, Vload, Vterm, Iabc, In, Vshift, v0Pct };
}

// -------------------- State & Presets --------------------
const state = {
  connection: 'Yy_isolated',
  pa: 22.3,
  pb: 5.0,
  pc: 5.0,
  pf: 0.95,
  uk: 5.0,
  zn: 0.05,
};

const PRESETS = {
  balanced: { connection: 'Dyn11', pa: 22.3, pb: 22.3, pc: 22.3, pf: 0.98, uk: 5.0, zn: 0.05 },
  ev_yy:    { connection: 'Yy_isolated', pa: 22.3, pb: 5.0, pc: 5.0, pf: 0.95, uk: 5.0, zn: 0.05 },
  ev_dyn:   { connection: 'Dyn11', pa: 22.3, pb: 5.0, pc: 5.0, pf: 0.95, uk: 5.0, zn: 0.05 },
  broken_n: { connection: 'Yy_floating', pa: 22.3, pb: 5.0, pc: 5.0, pf: 0.95, uk: 5.0, zn: 0.05 },
};

const plotCfg = { displayModeBar: false, responsive: true };
const darkBase = (title, xTitle, yTitle) => ({
  title: { text: title, font: { size: 12.5, color: '#e2e8f0' }, x: 0.03, y: 0.96 },
  paper_bgcolor: 'rgba(0,0,0,0)',
  plot_bgcolor: 'rgba(0,0,0,0)',
  margin: { l: 48, r: 16, t: 54, b: 40 },
  font: { family: 'Inter, sans-serif', color: '#93a6c4', size: 10.5 },
  xaxis: { title: xTitle, gridcolor: 'rgba(255,255,255,0.07)', zerolinecolor: 'rgba(255,255,255,0.2)' },
  yaxis: { title: yTitle, gridcolor: 'rgba(255,255,255,0.07)', zerolinecolor: 'rgba(255,255,255,0.2)' },
  legend: { orientation: 'h', x: 0.02, xanchor: 'left', y: 1.13, font: { size: 9.8 } },
});

// -------------------- Plot Rendering & Telemetry Update --------------------
function updateSimulation() {
  const res = simulateTransformer({
    loadsKw: [state.pa, state.pb, state.pc],
    pf: state.pf,
    ukPct: state.uk,
    rnOhm: state.zn,
    connection: state.connection,
  });

  const mags = res.Vload.map((v) => Cx.abs(v));
  const pus = mags.map((m) => m / res.vPh);
  const shiftMag = Cx.abs(res.Vshift);
  const inMag = Cx.abs(res.In);

  // Metric cards
  document.getElementById('m-va').textContent = `${mags[0].toFixed(1)} V`;
  document.getElementById('m-vb').textContent = `${mags[1].toFixed(1)} V`;
  document.getElementById('m-vc').textContent = `${mags[2].toFixed(1)} V`;
  document.getElementById('m-va-pu').textContent = `${pus[0].toFixed(3)} p.u. (${((pus[0] - 1) * 100).toFixed(1)}%)`;
  document.getElementById('m-vb-pu').textContent = `${pus[1].toFixed(3)} p.u. (${((pus[1] - 1) * 100).toFixed(1)}%)`;
  document.getElementById('m-vc-pu').textContent = `${pus[2].toFixed(3)} p.u. (${((pus[2] - 1) * 100).toFixed(1)}%)`;
  document.getElementById('m-vn').textContent = `${shiftMag.toFixed(1)} V`;
  document.getElementById('m-in').textContent = `Neutral current: ${inMag.toFixed(1)} A · V₀=${res.v0Pct.toFixed(1)}%`;

  // Compliance alert banner (EN 50160 +-10% check)
  const maxDevPct = Math.max(...pus.map((p) => Math.abs(p - 1) * 100));
  const alertEl = document.getElementById('sim-alert');
  if (maxDevPct > 15) {
    alertEl.className = 'alert-banner alert-danger';
    alertEl.innerHTML = `🚨 <strong>CRITICAL NEUTRAL SHIFT (${shiftMag.toFixed(1)} V):</strong> Phase voltage deviates by ${maxDevPct.toFixed(1)}% (well outside EN 50160 ±10% limits). Severe overvoltage hazard on lightly loaded phases!`;
  } else if (maxDevPct > 10) {
    alertEl.className = 'alert-banner alert-warn';
    alertEl.innerHTML = `⚠️ <strong>WARNING:</strong> Maximum phase voltage deviation (${maxDevPct.toFixed(1)}%) exceeds EN 50160 (±10%) tolerance. Neutral shift: ${shiftMag.toFixed(1)} V.`;
  } else {
    alertEl.className = 'alert-banner alert-ok';
    alertEl.innerHTML = `✅ <strong>EN 50160 COMPLIANT:</strong> All phase voltages remain within ±10% tolerance (Max deviation: ${maxDevPct.toFixed(1)}%, Neutral shift: ${shiftMag.toFixed(1)} V).`;
  }

  // 1) Phasor Star & Neutral Point Shift Diagram
  const Nx = res.Vshift.re, Ny = res.Vshift.im;
  const E = res.E;
  const Vt = res.Vterm;
  const phasorTraces = [
    {
      x: [E[0].re, E[1].re, E[2].re, E[0].re],
      y: [E[0].im, E[1].im, E[2].im, E[0].im],
      mode: 'lines',
      name: 'Line Triangle',
      line: { color: 'rgba(148,163,184,0.35)', width: 1.5, dash: 'dot' },
    },
    {
      x: [Nx, Vt[0].re], y: [Ny, Vt[0].im],
      mode: 'lines+markers', name: `V_AN' (${mags[0].toFixed(0)}V)`,
      line: { color: '#ef4444', width: 3 }, marker: { size: 7 },
    },
    {
      x: [Nx, Vt[1].re], y: [Ny, Vt[1].im],
      mode: 'lines+markers', name: `V_BN' (${mags[1].toFixed(0)}V)`,
      line: { color: '#facc15', width: 3 }, marker: { size: 7 },
    },
    {
      x: [Nx, Vt[2].re], y: [Ny, Vt[2].im],
      mode: 'lines+markers', name: `V_CN' (${mags[2].toFixed(0)}V)`,
      line: { color: '#3b82f6', width: 3 }, marker: { size: 7 },
    },
    {
      x: [0, Nx], y: [0, Ny],
      mode: 'lines+markers', name: `Neutral Shift V_N'O (${shiftMag.toFixed(1)}V)`,
      line: { color: '#a78bfa', width: 3.5 },
      marker: { size: [6, 11], color: ['#94a3b8', '#a78bfa'], symbol: ['circle', 'diamond'] },
    },
  ];
  const phasorLayout = {
    ...darkBase('Phasor Diagram & Neutral Point Shift (O → N\')', 'Real [V]', 'Imaginary [V]'),
    xaxis: { range: [-290, 290], gridcolor: 'rgba(255,255,255,0.07)', zerolinecolor: 'rgba(255,255,255,0.2)' },
    yaxis: { range: [-290, 290], scaleanchor: 'x', scaleratio: 1, gridcolor: 'rgba(255,255,255,0.07)', zerolinecolor: 'rgba(255,255,255,0.2)' },
  };
  Plotly.react('plot-phasor', phasorTraces, phasorLayout, plotCfg);

  // 2) Time-Domain Instantaneous Load Phase Voltage Waveforms (0..40 ms, 50 Hz)
  const Npts = 200;
  const tMs = Array.from({ length: Npts }, (_, i) => (i / (Npts - 1)) * 40);
  const w = 2 * Math.PI * 50;
  const waveColors = ['#ef4444', '#facc15', '#3b82f6'];
  const waveNames = ['v_AN\'(t)', 'v_BN\'(t)', 'v_CN\'(t)'];
  const waveTraces = res.Vload.map((vPhasor, idx) => {
    const vPeak = Cx.abs(vPhasor) * Math.SQRT2;
    const ang = Math.atan2(vPhasor.im, vPhasor.re);
    return {
      x: tMs,
      y: tMs.map((ms) => vPeak * Math.sin(w * (ms / 1000) + ang)),
      mode: 'lines',
      name: waveNames[idx],
      line: { color: waveColors[idx], width: 2.3 },
    };
  });
  Plotly.react(
    'plot-waves',
    waveTraces,
    {
      ...darkBase('Instantaneous Load Phase Voltages (50 Hz)', 'Time [ms]', 'Voltage [V]'),
      yaxis: { range: [-480, 480], gridcolor: 'rgba(255,255,255,0.07)', zerolinecolor: 'rgba(255,255,255,0.2)' },
    },
    plotCfg
  );

  // 3) Side-by-Side Comparison of Vector Groups Under Identical Load
  const rDyn = simulateTransformer({ loadsKw: [state.pa, state.pb, state.pc], pf: state.pf, ukPct: state.uk, rnOhm: state.zn, connection: 'Dyn11' });
  const rYy  = simulateTransformer({ loadsKw: [state.pa, state.pb, state.pc], pf: state.pf, ukPct: state.uk, rnOhm: state.zn, connection: 'Yy_isolated' });
  const rFlt = simulateTransformer({ loadsKw: [state.pa, state.pb, state.pc], pf: state.pf, ukPct: state.uk, rnOhm: state.zn, connection: 'Yy_floating' });
  const groups = ['Dyn11 (Solution)', 'Yyn0 (Iso. Star)', 'Y-Y (Broken N)'];

  const barTraces = [
    { x: groups, y: [Cx.abs(rDyn.Vload[0]), Cx.abs(rYy.Vload[0]), Cx.abs(rFlt.Vload[0])], name: 'Phase A [V]', type: 'bar', marker: { color: '#ef4444' } },
    { x: groups, y: [Cx.abs(rDyn.Vload[1]), Cx.abs(rYy.Vload[1]), Cx.abs(rFlt.Vload[1])], name: 'Phase B [V]', type: 'bar', marker: { color: '#facc15' } },
    { x: groups, y: [Cx.abs(rDyn.Vload[2]), Cx.abs(rYy.Vload[2]), Cx.abs(rFlt.Vload[2])], name: 'Phase C [V]', type: 'bar', marker: { color: '#3b82f6' } },
  ];
  Plotly.react(
    'plot-bars',
    barTraces,
    {
      ...darkBase('Vector Group Comparison Under Current Load', '', 'Phase Voltage RMS [V]'),
      barmode: 'group',
      yaxis: { range: [0, 360], gridcolor: 'rgba(255,255,255,0.07)' },
      shapes: [
        { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 253, y1: 253, line: { color: '#22c55e', width: 1.4, dash: 'dash' } },
        { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 207, y1: 207, line: { color: '#22c55e', width: 1.4, dash: 'dash' } },
      ],
    },
    plotCfg
  );

  // 4) 60 kWh EV Battery Charging Curve (3-Phase 22 kW vs. Single-Phase Fallback 7.3 kW)
  const hrs = Array.from({ length: 91 }, (_, i) => i * 0.1);
  const p3ph = 21.95;
  const p1phActual = 7.32 * Math.min(1.1, mags[0] / 230.94);
  const cap = 60.0;
  Plotly.react(
    'plot-ev',
    [
      {
        x: hrs,
        y: hrs.map((h) => Math.min(100, (p3ph * h / cap) * 100)),
        mode: 'lines',
        name: `3~ Normal (${p3ph.toFixed(1)} kW · 2.7 h)`,
        line: { color: '#22c55e', width: 2.8 },
      },
      {
        x: hrs,
        y: hrs.map((h) => Math.min(100, (p1phActual * h / cap) * 100)),
        mode: 'lines',
        name: `1~ Fallback (${p1phActual.toFixed(1)} kW · ${(cap / Math.max(1, p1phActual)).toFixed(1)} h)`,
        line: { color: '#f59e0b', width: 2.8, dash: 'dashdot' },
      },
    ],
    {
      ...darkBase('60 kWh EV Battery SoC — 3-Phase vs. Single-Phase Fallback', 'Time [Hours]', 'Battery SoC [%]'),
      yaxis: { range: [0, 105], gridcolor: 'rgba(255,255,255,0.07)' },
    },
    plotCfg
  );
}

// -------------------- Bind Controls --------------------
function syncControlsFromState() {
  const sliders = [
    ['pa', (v) => `${v.toFixed(1)} kW`],
    ['pb', (v) => `${v.toFixed(1)} kW`],
    ['pc', (v) => `${v.toFixed(1)} kW`],
    ['pf', (v) => v.toFixed(2)],
    ['uk', (v) => `${v.toFixed(1)}%`],
    ['zn', (v) => `${v.toFixed(2)} Ω`],
  ];
  sliders.forEach(([id, fmt]) => {
    const el = document.getElementById(id);
    el.value = state[id];
    document.getElementById(`${id}-out`).textContent = fmt(state[id]);
  });
  document.querySelectorAll('#conn-select button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.conn === state.connection);
  });
}

['pa', 'pb', 'pc', 'pf', 'uk', 'zn'].forEach((id) => {
  document.getElementById(id).addEventListener('input', (e) => {
    state[id] = Number(e.target.value);
    document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
    syncControlsFromState();
    updateSimulation();
  });
});

document.getElementById('conn-select').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  state.connection = btn.dataset.conn;
  document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
  syncControlsFromState();
  updateSimulation();
});

document.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = PRESETS[btn.dataset.preset];
    if (!p) return;
    Object.assign(state, p);
    document.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b === btn));
    syncControlsFromState();
    updateSimulation();
  });
});

// -------------------- Python & MATLAB Code Tabs --------------------
const PYTHON_CODE = `import cmath, math
import numpy as np

def solve_three_phase_transformer(loads_kw=(22.3, 5.0, 5.0), pf=0.95,
                                  s_nom_kva=100.0, v_ll=400.0, uk_pct=5.0,
                                  connection="Yy_isolated", z_n=0.05+0.02j):
    """
    Three-Phase Distribution Transformer Unbalanced Load & Neutral Shift Solver
    connection: 'Dyn11' (Z0 = Z1), 'Yy_isolated' (Z0 = 35*Z1), 'Yy_floating' (Z_N -> inf)
    """
    v_ph = v_ll / math.sqrt(3.0)
    z_base = (v_ll ** 2) / (s_nom_kva * 1000.0)
    z_mag = (uk_pct / 100.0) * z_base
    r1 = z_mag / math.sqrt(1.0 + 4.0**2)
    z1 = complex(r1, 4.0 * r1)

    if connection == "Dyn11":
        z0, zn_eff = z1, z_n
    elif connection == "Yy_isolated":
        z0, zn_eff = 35.0 * z1, z_n
    else:  # Yy_floating (broken / floating neutral)
        z0, zn_eff = z1, complex(1e9, 0.0)

    # Phase impedance matrix Z_abc
    zs, zm = (z0 + 2*z1)/3.0, (z0 - z1)/3.0
    Z_trafo = np.array([[zs, zm, zm], [zm, zs, zm], [zm, zm, zs]], dtype=complex)

    # Ideal internal source EMF phasors
    E_abc = np.array([
        cmath.rect(v_ph, 0.0),
        cmath.rect(v_ph, -2*math.pi/3),
        cmath.rect(v_ph, +2*math.pi/3)
    ])

    # Constant-impedance per-phase load admittances Y_A, Y_B, Y_C
    phi = math.acos(pf)
    Y_load = np.array([
        cmath.rect((p*1000.0)/pf, phi).conjugate() / (v_ph**2) if p > 0 else 0j
        for p in loads_kw
    ])

    # Solve linear nodal matrix equation: (I + (Z_trafo + Z_n*1_3x3)*diag(Y_load)) * V_load = E_abc
    A_mat = np.eye(3, dtype=complex) + (Z_trafo + zn_eff * np.ones((3, 3))) @ np.diag(Y_load)
    V_load = np.linalg.solve(A_mat, E_abc)
    I_abc = Y_load * V_load
    V_neutral_shift = np.mean(E_abc - V_load)

    print(f"--- Vector Group: {connection} ---")
    for ph, v, i in zip(["A", "B", "C"], V_load, I_abc):
        print(f"Phase {ph}: |V| = {abs(v):6.2f} V ({math.degrees(cmath.phase(v)):6.1f} deg) | |I| = {abs(i):5.2f} A")
    print(f"Neutral Shift |V_N'O| = {abs(V_neutral_shift):.2f} V | Neutral Current |I_N| = {abs(np.sum(I_abc)):.2f} A\\n")

if __name__ == "__main__":
    # EV Charging Station Dropping from 3-Phase to Single-Phase (Phase A):
    for conn in ["Yy_floating", "Yy_isolated", "Dyn11"]:
        solve_three_phase_transformer(loads_kw=(22.3, 5.0, 5.0), connection=conn)`;

const MATLAB_CODE = `%% Three-Phase Transformer Unbalanced Load & Neutral Shift Analysis (Scenario A)
% EV Charging Station 3-Phase to Single-Phase Fallback Case Study (Yyn0 vs Dyn11)
clear; clc;

S_nom = 100e3;          % 100 kVA rated apparent power
V_LL  = 400;            % 400 V line-to-line secondary voltage
V_ph  = V_LL / sqrt(3); % 230.94 V nominal phase voltage
uk    = 0.05;           % 5% short-circuit impedance
XR    = 4.0;            % X/R ratio

Z_base = V_LL^2 / S_nom;
R1 = (uk * Z_base) / sqrt(1 + XR^2);
Z1 = R1 + 1i * XR * R1;

% Per-phase active loads [kW]: Phase A = 15 kW base + 7.3 kW 1-phase EV, B = 5 kW, C = 5 kW
P_kw = [22.3, 5.0, 5.0];
pf   = 0.95;
phi  = acos(pf);

E_abc = V_ph * [exp(1i*0); exp(-1i*2*pi/3); exp(1i*2*pi/3)];
Y_load = conj((P_kw * 1000 / pf) .* exp(1i*phi)) / (V_ph^2);

connections = {'Yy_floating', 'Yy_isolated', 'Dyn11'};
for k = 1:length(connections)
    conn = connections{k};
    if strcmp(conn, 'Dyn11')
        Z0 = Z1;        Zn = 0.05 + 1i*0.02;
    elseif strcmp(conn, 'Yy_isolated')
        Z0 = 35 * Z1;   Zn = 0.05 + 1i*0.02;
    else % Broken / floating neutral
        Z0 = Z1;        Zn = 1e9;
    end

    Zs = (Z0 + 2*Z1)/3;
    Zm = (Z0 - Z1)/3;
    Z_trafo = [Zs Zm Zm; Zm Zs Zm; Zm Zm Zs];

    A_mat = eye(3) + (Z_trafo + Zn * ones(3,3)) * diag(Y_load);
    V_load = A_mat \\ E_abc;
    I_abc  = Y_load(:) .* V_load;
    V_shift = mean(E_abc - V_load);

    fprintf('=== Vector Group: %s ===\\n', conn);
    fprintf('  |V_AN| = %6.2f V, |V_BN| = %6.2f V, |V_CN| = %6.2f V\\n', abs(V_load));
    fprintf('  Neutral Shift |V_NO| = %6.2f V | Neutral Current |I_N| = %5.2f A\\n\\n', ...
            abs(V_shift), abs(sum(I_abc)));
end`;

let activeCode = 'py';
const codeEl = document.getElementById('code-display');
codeEl.textContent = PYTHON_CODE;

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeCode = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    codeEl.textContent = activeCode === 'py' ? PYTHON_CODE : MATLAB_CODE;
  });
});

document.getElementById('copy-code-btn').addEventListener('click', async () => {
  const btn = document.getElementById('copy-code-btn');
  await navigator.clipboard.writeText(activeCode === 'py' ? PYTHON_CODE : MATLAB_CODE);
  btn.textContent = '✅ Copied!';
  setTimeout(() => { btn.textContent = '📋 Copy Code'; }, 1600);
});

// Initial simulation render
syncControlsFromState();
updateSimulation();

// ==================== GEMINI AI SENIOR ENGINEER CLIENT ====================
const AI_API_BASES = ['', 'http://localhost:5000'];
let resolvedAiBase = null;
const aiHistory = [];
let latestMotorTelemetry = null;

// Listen for live telemetry broadcast from the embedded 3D Motor Lab iframe
window.addEventListener('message', (ev) => {
  if (ev.data && ev.data.type === 'MOTOR_LAB_TELEMETRY') {
    latestMotorTelemetry = ev.data.payload;
  }
});

async function detectAiBackend() {
  for (const base of AI_API_BASES) {
    try {
      const r = await fetch(`${base}/api/ai/status`, { cache: 'no-store' });
      if (r.ok) {
        const data = await r.json();
        if (data && data.configured) {
          resolvedAiBase = base;
          const sub = document.getElementById('ai-status-sub');
          if (sub) sub.textContent = '🟢 Gemini Connected · 3~ Motor & Power Systems Specialist';
          return true;
        }
      }
    } catch {}
  }
  const sub = document.getElementById('ai-status-sub');
  if (sub) sub.textContent = '🟠 Waiting for Flask AI backend (port 5000)…';
  return false;
}

function getCurrentSimulationSnapshot() {
  const res = simulateTransformer({
    loadsKw: [state.pa, state.pb, state.pc],
    pf: state.pf,
    ukPct: state.uk,
    rnOhm: state.zn,
    connection: state.connection,
  });
  return {
    transformer_neutral_shift_lab: {
      connection_group: state.connection,
      loads_kw: { phase_A: state.pa, phase_B: state.pb, phase_C: state.pc },
      power_factor: state.pf,
      uk_percent: state.uk,
      neutral_resistance_ohm: state.zn,
      phase_voltages_rms_v: {
        V_AN: Number(Cx.abs(res.Vload[0]).toFixed(2)),
        V_BN: Number(Cx.abs(res.Vload[1]).toFixed(2)),
        V_CN: Number(Cx.abs(res.Vload[2]).toFixed(2)),
      },
      neutral_shift_voltage_v: Number(Cx.abs(res.Vshift).toFixed(2)),
      neutral_current_a: Number(Cx.abs(res.In).toFixed(2)),
      zero_sequence_unbalance_pct: Number(res.v0Pct.toFixed(2)),
    },
    three_phase_induction_motor_3d_lab: latestMotorTelemetry || {
      note: 'Default 400 V, 50 Hz, 4-pole, Star (Y), 4% slip (1,440 RPM)',
    },
  };
}

function formatMarkdownSimple(md) {
  const esc = md
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const html = esc
    .replace(/^####\s+(.+)$/gm, '<strong style="color:#7dd3fc;display:block;margin-top:8px">$1</strong>')
    .replace(/^###\s+(.+)$/gm, '<strong style="color:#38bdf8;font-size:.92rem;display:block;margin-top:10px">$1</strong>')
    .replace(/^##\s+(.+)$/gm, '<strong style="color:#38bdf8;font-size:.96rem;display:block;margin-top:10px">$1</strong>')
    .replace(/^---$/gm, '<hr style="border:0;border-top:1px solid rgba(255,255,255,.12);margin:8px 0"/>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\n{2,}/g, '</p><p>')
    .replace(/\n[\*-]\s+/g, '<br/>• ')
    .replace(/\n/g, '<br/>');
  return `<p>${html}</p>`;
}

function appendAiMessage(role, text, renderMath = true) {
  const box = document.getElementById('ai-messages');
  const div = document.createElement('div');
  div.className = `ai-msg ${role === 'user' ? 'user' : 'bot'}`;
  if (role === 'user') {
    div.textContent = text;
  } else {
    div.innerHTML = formatMarkdownSimple(text);
    if (renderMath && window.renderMathInElement) {
      window.renderMathInElement(div, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
        ],
      });
    }
  }
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
  return div;
}

async function sendAiQuestion(questionText) {
  const q = questionText.trim();
  if (!q) return;
  const input = document.getElementById('ai-input');
  const sendBtn = document.getElementById('ai-send');
  input.value = '';
  sendBtn.disabled = true;

  appendAiMessage('user', q, false);
  const waitEl = appendAiMessage('bot', '⏳ *Analyzing live telemetry and electrical machine equations…*');

  if (resolvedAiBase === null) {
    await detectAiBackend();
  }
  const base = resolvedAiBase !== null ? resolvedAiBase : 'http://localhost:5000';

  try {
    const resp = await fetch(`${base}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: q,
        history: aiHistory,
        simulation_context: getCurrentSimulationSnapshot(),
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);

    waitEl.remove();
    appendAiMessage('bot', data.reply);
    aiHistory.push({ role: 'user', content: q });
    aiHistory.push({ role: 'assistant', content: data.reply });
  } catch (err) {
    waitEl.remove();
    appendAiMessage(
      'bot',
      `**Connection Error:** ${err.message}. Please ensure the \`backend/app.py\` server is running on port 5000.`
    );
  } finally {
    sendBtn.disabled = false;
    input.focus();
  }
}

const aiDrawer = document.getElementById('ai-drawer');
const toggleDrawer = (forceOpen) => {
  const open = typeof forceOpen === 'boolean' ? forceOpen : aiDrawer.hidden;
  aiDrawer.hidden = !open;
  if (open) {
    detectAiBackend();
    document.getElementById('ai-input').focus();
  }
};

document.getElementById('ai-fab').addEventListener('click', () => toggleDrawer());
document.getElementById('ai-close').addEventListener('click', () => toggleDrawer(false));
const navAiBtn = document.getElementById('nav-ai-btn');
if (navAiBtn) {
  navAiBtn.addEventListener('click', (e) => {
    e.preventDefault();
    toggleDrawer(true);
  });
}

document.getElementById('ai-form').addEventListener('submit', (e) => {
  e.preventDefault();
  sendAiQuestion(document.getElementById('ai-input').value);
});

document.querySelectorAll('.ai-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    toggleDrawer(true);
    sendAiQuestion(chip.dataset.q);
  });
});

detectAiBackend();
