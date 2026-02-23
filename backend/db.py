import sqlite3
from pathlib import Path
from typing import Iterable, Optional

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "medairag.sqlite3"


def get_conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS feedback (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                message_id TEXT NOT NULL,
                rating INTEGER,
                notes TEXT,
                created_at TEXT NOT NULL
            );
            """
        )


def fetch_all(query: str, params: Optional[Iterable] = None) -> list[sqlite3.Row]:
    with get_conn() as conn:
        cur = conn.execute(query, params or [])
        return cur.fetchall()


def execute(query: str, params: Optional[Iterable] = None) -> None:
    with get_conn() as conn:
        conn.execute(query, params or [])
        conn.commit()
