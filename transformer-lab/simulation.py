"""
Three-Phase Transformer: Phase Voltage Distortion and Neutral Point Shift
Under Unbalanced Loading (Scenario A)
=========================================================================

This script models a three-phase distribution transformer (e.g., 100 kVA, 400 V secondary, %uk = 5%)
under unbalanced loading conditions (such as an AC EV charging station dropping from three-phase
to single-phase operation, or heavy single-phase industrial/residential loading):

1. Yyn0 / Yy0 (Ungrounded Primary Star / High Zero-Sequence Impedance Z0 >> Z1):
   - Because primary zero-sequence current has no closed return path, Z0 is very large
     (magnetizing branch or oil/tank wall return flux level).
   - The load star point shifts toward the heavily loaded phase (V_N'O != 0).
   - Severe voltage sag occurs on the loaded phase, while lightly loaded phases experience
     hazardous OVERVOLTAGE (230 V -> 276–310+ V)!

2. Yyn0 vs. Dyn11 (Delta - Grounded Wye):
   - In a Dyn11 vector group, secondary zero-sequence ampere-turns are balanced by circulating
     currents inside the closed primary delta winding, keeping Z0 ≈ Z1.
   - Neutral shift is restricted solely to the neutral conductor drop (Z_N * I_N);
     all three phase voltages remain balanced near nominal 230 V.

Usage:
    python simulation.py
"""

from __future__ import annotations

import cmath
import json
import math
from dataclasses import dataclass

import numpy as np


@dataclass
class TransformerParams:
    """Three-Phase Distribution Transformer Parameters (Secondary-Referred)."""
    s_nom_kva: float = 100.0       # Rated apparent power [kVA]
    v_ll_v: float = 400.0          # Secondary rated line-to-line voltage [V]
    uk_percent: float = 5.0        # Short-circuit impedance voltage [%uk]
    xr_ratio: float = 4.0          # X_eq / R_eq ratio
    f_hz: float = 50.0             # Grid frequency [Hz]
    z0_yn_factor: float = 35.0     # Z0 / Z1 multiplier for Yyn0 ungrounded primary star (~15-50 for 3-limb core)

    @property
    def v_ph_v(self) -> float:
        return self.v_ll_v / math.sqrt(3.0)

    @property
    def z_base(self) -> float:
        return (self.v_ll_v ** 2) / (self.s_nom_kva * 1000.0)

    @property
    def z1(self) -> complex:
        """Positive/negative-sequence series leakage impedance Z1 = R_eq + j X_eq [Ω]."""
        z_mag = (self.uk_percent / 100.0) * self.z_base
        r = z_mag / math.sqrt(1.0 + self.xr_ratio ** 2)
        x = r * self.xr_ratio
        return complex(r, x)


def load_admittance(p_kw: float, pf: float, v_nom: float = 230.94, lagging: bool = True) -> complex:
    """Admittance Y = 1 / Z [S] of a constant-impedance load rated at nominal phase voltage."""
    if p_kw <= 1e-6:
        return 0.0j
    pf = min(max(pf, 0.1), 1.0)
    s_va = (p_kw * 1000.0) / pf
    phi = math.acos(pf) * (1.0 if lagging else -1.0)
    # S = V^2 / Z*  =>  Y = 1/Z = S* / V^2
    s_complex = cmath.rect(s_va, phi)
    return s_complex.conjugate() / (v_nom ** 2)


def solve_three_phase_transformer(
    trafo: TransformerParams,
    loads_kw: tuple[float, float, float],
    pfs: tuple[float, float, float] = (0.95, 0.95, 0.95),
    connection: str = "Yy_isolated",
    z_neutral_ohm: complex = complex(0.05, 0.02),
) -> dict:
    """
    Three-phase coupled symmetrical-component phasor nodal solver.

    Vector Groups:
    - 'Yy_isolated' : Yyn0 (Ungrounded primary star, load neutral connected to secondary star point,
                      no primary zero-sequence current path -> Z0 = z0_yn_factor * Z1).
    - 'Yy_floating' : Y-Y completely isolated/floating neutral (broken neutral conductor -> I_N = 0).
    - 'Dyn11'       : Delta - Grounded Wye (4-wire, Z0 = Z1, neutral conductor impedance z_neutral_ohm).
    """
    v_ph = trafo.v_ph_v
    a_rot = cmath.rect(1.0, 2.0 * math.pi / 3.0)  # 1∠120°
    # Ideal secondary-referred internal phase EMF phasors (E_A, E_B, E_C)
    E_abc = np.array([
        cmath.rect(v_ph, 0.0),
        cmath.rect(v_ph, -2.0 * math.pi / 3.0),
        cmath.rect(v_ph, +2.0 * math.pi / 3.0),
    ], dtype=complex)

    z1 = trafo.z1
    if connection == "Dyn11":
        z0 = z1  # Primary delta winding balances zero-sequence flux
        z_n = z_neutral_ohm
    elif connection == "Yy_isolated":
        z0 = z1 * trafo.z0_yn_factor
        z_n = z_neutral_ohm
    elif connection == "Yy_floating":
        z0 = z1
        z_n = complex(1e9, 0.0)
    else:
        raise ValueError(f"Unknown connection type: {connection}")

    # Phase-domain transformer impedance matrix Z_abc:
    # Z_s = (Z0 + 2*Z1)/3 ,  Z_m = (Z0 - Z1)/3
    z_s = (z0 + 2.0 * z1) / 3.0
    z_m = (z0 - z1) / 3.0
    Z_trafo = np.array([
        [z_s, z_m, z_m],
        [z_m, z_s, z_m],
        [z_m, z_m, z_s],
    ], dtype=complex)

    Y_loads = np.array([
        load_admittance(loads_kw[0], pfs[0], v_ph),
        load_admittance(loads_kw[1], pfs[1], v_ph),
        load_admittance(loads_kw[2], pfs[2], v_ph),
    ], dtype=complex)

    # Nodal system:
    # E_abc - (Z_trafo + Z_n * ones_3x3) @ diag(Y_loads) @ V_load = V_load
    ones_mat = np.ones((3, 3), dtype=complex)
    Z_total = Z_trafo + z_n * ones_mat
    A_mat = np.eye(3, dtype=complex) + Z_total @ np.diag(Y_loads)
    V_load = np.linalg.solve(A_mat, E_abc)
    I_abc = Y_loads * V_load
    I_neutral = np.sum(I_abc)

    V_neutral_load_to_trafo = z_n * I_neutral
    V_neutral_shift = np.mean(E_abc - V_load)

    # Symmetrical components (%VUF_2 = |V2|/|V1|*100, %VUF_0 = |V0|/|V1|*100)
    T_inv = (1.0 / 3.0) * np.array([
        [1.0, 1.0, 1.0],
        [1.0, a_rot, a_rot ** 2],
        [1.0, a_rot ** 2, a_rot],
    ], dtype=complex)
    V_012 = T_inv @ V_load
    vuf_neg_pct = (abs(V_012[2]) / abs(V_012[1])) * 100.0 if abs(V_012[1]) > 1e-6 else 0.0
    vuf_zero_pct = (abs(V_012[0]) / abs(V_012[1])) * 100.0 if abs(V_012[1]) > 1e-6 else 0.0

    def phasor_dict(c: complex) -> dict:
        return {
            "mag": round(abs(c), 2),
            "ang_deg": round(math.degrees(cmath.phase(c)), 2),
            "re": round(c.real, 3),
            "im": round(c.imag, 3),
        }

    s_phases = V_load * np.conj(I_abc)
    return {
        "connection": connection,
        "nominal_phase_v": round(v_ph, 2),
        "phase_voltages_load": {
            "A": phasor_dict(V_load[0]),
            "B": phasor_dict(V_load[1]),
            "C": phasor_dict(V_load[2]),
        },
        "phase_voltages_pu": [round(abs(v) / v_ph, 3) for v in V_load],
        "phase_currents_a": {
            "A": phasor_dict(I_abc[0]),
            "B": phasor_dict(I_abc[1]),
            "C": phasor_dict(I_abc[2]),
        },
        "neutral_current_a": phasor_dict(I_neutral),
        "neutral_shift_v": phasor_dict(V_neutral_shift),
        "trafo_terminal_to_load_neutral_v": phasor_dict(V_neutral_load_to_trafo),
        "vuf_negative_pct": round(vuf_neg_pct, 2),
        "vuf_zero_pct": round(vuf_zero_pct, 2),
        "active_power_kw": [round(s.real / 1000.0, 2) for s in s_phases],
        "total_active_power_kw": round(float(np.sum(s_phases.real)) / 1000.0, 2),
    }


def ev_charger_phase_drop_comparison(battery_kwh: float = 60.0, i_max_a: float = 32.0, pf: float = 0.99) -> dict:
    """Analysis of a 22 kW Three-Phase AC EV Charging Station Dropping to Single-Phase (7.3 kW)."""
    trafo = TransformerParams(s_nom_kva=100.0, v_ll_v=400.0, uk_percent=5.0)
    base_kw = 15.0
    p_ev_1ph_kw = (230.94 * i_max_a * pf) / 1000.0  # ~7.32 kW / phase
    p_ev_3ph_total_kw = 3.0 * p_ev_1ph_kw            # ~21.95 kW total

    # Case 1: Balanced 3-Phase EV Charging (15 + 7.32 = 22.32 kW per phase)
    loads_3ph = (base_kw + p_ev_1ph_kw, base_kw + p_ev_1ph_kw, base_kw + p_ev_1ph_kw)
    # Case 2: 3-Phase to 1-Phase Fallback / Phase Loss (EV + base load on Phase A, light load 5 kW on B & C)
    loads_1ph_drop = (base_kw + p_ev_1ph_kw, 5.0, 5.0)

    res_3ph_dyn = solve_three_phase_transformer(trafo, loads_3ph, connection="Dyn11")
    res_drop_yy = solve_three_phase_transformer(trafo, loads_1ph_drop, connection="Yy_isolated")
    res_drop_floating = solve_three_phase_transformer(trafo, loads_1ph_drop, connection="Yy_floating")
    res_drop_dyn = solve_three_phase_transformer(trafo, loads_1ph_drop, connection="Dyn11")

    return {
        "battery_kwh": battery_kwh,
        "charge_power_3ph_kw": round(p_ev_3ph_total_kw, 2),
        "charge_power_1ph_kw": round(p_ev_1ph_kw, 2),
        "charge_time_3ph_hours": round(battery_kwh / p_ev_3ph_total_kw, 2),
        "charge_time_1ph_hours": round(battery_kwh / p_ev_1ph_kw, 2),
        "balanced_3ph_Dyn11": res_3ph_dyn,
        "phase_drop_Yy_isolated": res_drop_yy,
        "phase_drop_Yy_floating": res_drop_floating,
        "phase_drop_Dyn11": res_drop_dyn,
    }


if __name__ == "__main__":
    report = ev_charger_phase_drop_comparison()
    print("=== THREE-PHASE TRANSFORMER & NEUTRAL SHIFT SIMULATION RESULTS ===")
    print(json.dumps(report, indent=2))
