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
