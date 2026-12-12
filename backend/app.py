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
