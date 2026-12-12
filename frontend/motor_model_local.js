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
