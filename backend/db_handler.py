"""
database.py — lightweight SQLite store for file metadata
Schema: file_id (UUID), original_name, stored_name, key_hex, uploaded_at, size_bytes
"""

import sqlite3
import uuid
from datetime import datetime
from pathlib import Path

DB_PATH = Path(__file__).parent / "files.db"


def _connect():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with _connect() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS files (
                file_id      TEXT PRIMARY KEY,
                original_name TEXT NOT NULL,
                stored_name  TEXT NOT NULL,
                key_hex      TEXT NOT NULL,
                uploaded_at  TEXT NOT NULL,
                size_bytes   INTEGER NOT NULL
            )
        """)
        conn.commit()


def register_file(original_name: str, stored_name: str, key_hex: str, size_bytes: int) -> str:
    """Insert a file record and return its UUID."""
    file_id = str(uuid.uuid4())
    with _connect() as conn:
        conn.execute(
            "INSERT INTO files VALUES (?, ?, ?, ?, ?, ?)",
            (file_id, original_name, stored_name, key_hex, datetime.utcnow().isoformat(), size_bytes)
        )
        conn.commit()
    return file_id


def get_file(file_id: str) -> dict | None:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM files WHERE file_id = ?", (file_id,)).fetchone()
    return dict(row) if row else None


def list_files() -> list[dict]:
    with _connect() as conn:
        rows = conn.execute("SELECT file_id, original_name, uploaded_at, size_bytes FROM files ORDER BY uploaded_at DESC").fetchall()
    return [dict(r) for r in rows]


def delete_file(file_id: str) -> bool:
    with _connect() as conn:
        cur = conn.execute("DELETE FROM files WHERE file_id = ?", (file_id,))
        conn.commit()
    return cur.rowcount > 0