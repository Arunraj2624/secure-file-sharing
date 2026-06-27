"""
app.py — Flask REST API for Secure File Sharing
Endpoints:
  POST /api/upload         — encrypt + store a file
  GET  /api/files          — list all files (metadata only)
  POST /api/download       — decrypt + return a file
  DELETE /api/files/<id>   — delete a file record + encrypted blob
"""

import os
from pathlib import Path
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
from werkzeug.utils import secure_filename
import io

from encryption import encrypt_file, decrypt_file, generate_key, key_to_hex, hex_to_key
from database import init_db, register_file, get_file, list_files, delete_file

# ── paths ──────────────────────────────────────────────────────────────────
BASE_DIR        = Path(__file__).parent.parent
UPLOAD_DIR      = BASE_DIR / "uploads"
ENCRYPTED_DIR   = BASE_DIR / "encrypted_files"

UPLOAD_DIR.mkdir(exist_ok=True)
ENCRYPTED_DIR.mkdir(exist_ok=True)

MAX_CONTENT_LENGTH = 50 * 1024 * 1024  # 50 MB

# ── app setup ──────────────────────────────────────────────────────────────
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_CONTENT_LENGTH
CORS(app)

init_db()


# ── helpers ────────────────────────────────────────────────────────────────
def human_size(n: int) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024:
            return f"{n:.1f} {unit}"
        n /= 1024
    return f"{n:.1f} TB"


# ── routes ─────────────────────────────────────────────────────────────────

@app.route("/api/upload", methods=["POST"])
def upload():
    if "file" not in request.files:
        return jsonify({"error": "No file part in request"}), 400

    f = request.files["file"]
    if f.filename == "":
        return jsonify({"error": "No file selected"}), 400

    original_name = secure_filename(f.filename)
    raw_bytes     = f.read()
    size          = len(raw_bytes)

    # Encrypt
    key         = generate_key()
    key_hex     = key_to_hex(key)
    encrypted   = encrypt_file(raw_bytes, key)

    # Persist encrypted blob
    stored_name = f"{os.urandom(16).hex()}.enc"
    enc_path    = ENCRYPTED_DIR / stored_name
    enc_path.write_bytes(encrypted)

    # Register in DB
    file_id = register_file(original_name, stored_name, key_hex, size)

    return jsonify({
        "message":       "File uploaded and encrypted successfully",
        "file_id":       file_id,
        "original_name": original_name,
        "size":          human_size(size),
        "key_hex":       key_hex,          # in a real system: deliver OOB
    }), 201


@app.route("/api/files", methods=["GET"])
def list_all():
    files = list_files()
    for f in files:
        f["size_human"] = human_size(f["size_bytes"])
    return jsonify(files)


@app.route("/api/download", methods=["POST"])
def download():
    body    = request.get_json(silent=True) or {}
    file_id = body.get("file_id", "").strip()
    key_hex = body.get("key_hex", "").strip()

    if not file_id or not key_hex:
        return jsonify({"error": "file_id and key_hex are required"}), 400

    record = get_file(file_id)
    if not record:
        return jsonify({"error": "File not found"}), 404

    # Key check (constant-time compare via Python secrets would be ideal; fine for a mini-project)
    if key_hex != record["key_hex"]:
        return jsonify({"error": "Invalid decryption key"}), 403

    enc_path = ENCRYPTED_DIR / record["stored_name"]
    if not enc_path.exists():
        return jsonify({"error": "Encrypted file missing from disk"}), 500

    try:
        plaintext = decrypt_file(enc_path.read_bytes(), hex_to_key(key_hex))
    except Exception:
        return jsonify({"error": "Decryption failed — file may be corrupted"}), 500

    return send_file(
        io.BytesIO(plaintext),
        download_name=record["original_name"],
        as_attachment=True,
    )


@app.route("/api/files/<file_id>", methods=["DELETE"])
def remove(file_id):
    record = get_file(file_id)
    if not record:
        return jsonify({"error": "File not found"}), 404

    enc_path = ENCRYPTED_DIR / record["stored_name"]
    if enc_path.exists():
        enc_path.unlink()

    delete_file(file_id)
    return jsonify({"message": f"File '{record['original_name']}' deleted"})


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "service": "Secure File Sharing API"})


# ── entry point ────────────────────────────────────────────────────────────
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)