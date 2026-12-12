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
