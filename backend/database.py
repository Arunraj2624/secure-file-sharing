"""
database.py — compatibility shim for db_handler.py
This module re-exports the same SQLite helpers used by the app.
"""

from db_handler import init_db, register_file, get_file, list_files, delete_file

__all__ = [
    "init_db",
    "register_file",
    "get_file",
    "list_files",
    "delete_file",
]
