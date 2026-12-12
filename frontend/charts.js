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
