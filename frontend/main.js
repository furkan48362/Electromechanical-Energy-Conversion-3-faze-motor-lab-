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
