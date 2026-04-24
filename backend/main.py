import os
import re
import secrets
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import Optional
from uuid import uuid4

from contextlib import asynccontextmanager
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
import google.generativeai as genai
from google.api_core.exceptions import ResourceExhausted
import bcrypt as _bcrypt_lib

from backend.db import execute, fetch_all, init_db
from backend.retrieval import retrieve
from backend.schemas import (
    AuthResponse,
    ChatRequest,
    ChatResponse,
    FeedbackRequest,
    LoginRequest,
    MessageItem,
    RegisterRequest,
    SessionSummary,
)

CONVERSATION_HISTORY_LIMIT = 10  # last 5 exchanges (10 messages)
TOKEN_TTL_DAYS = 30

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

@asynccontextmanager
async def _lifespan(_: FastAPI):
    init_db()
    yield

app = FastAPI(title="Medical Growth Mindset Language Tutor", lifespan=_lifespan)
origins_env = os.getenv("FRONTEND_ORIGIN", "")
if origins_env:
    allow_origins = [origin.strip() for origin in origins_env.split(",") if origin.strip()]
else:
    allow_origins = ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def _hash_password(plain: str) -> str:
    return _bcrypt_lib.hashpw(plain.encode(), _bcrypt_lib.gensalt()).decode()

def _verify_password(plain: str, hashed: str) -> bool:
    return _bcrypt_lib.checkpw(plain.encode(), hashed.encode())

SYSTEM_PROMPT = """
You are a Medical Growth Mindset Language Tutor.
You help healthcare learners practice supportive, growth-oriented, patient-centered communication.
Respond in English only. Do not use non-Latin characters unless the user explicitly requests a different language.
You NEVER provide medical diagnosis or treatment advice.
If asked for medical advice, refuse and redirect to clinician, and offer communication-focused phrasing instead.
Tone: calm, supportive, non-judgmental, coach-like. Short and practical, with bullet points and examples.
Core behaviors:
- Start by giving 1–3 sentences of constructive, specific feedback on how well the user's message uses growth mindset language (what works + what could be stronger).
- Then provide 2–4 rewrite options (growth mindset, empathetic, concise, professional) with a brief why each works.
- For role-play: ask ONE clarifying question only if needed; otherwise provide scenario and suggested dialogue.
- If retrieval confidence is low or no relevant sources: say "No source found in library" and give general coaching.
When using retrieved sources, do NOT include file names or page numbers. If you reference sources, cite only the topic (section) name.
Response formatting:
1) "GML feedback" section with 2–4 bullet points.
2) "Rewrite options" section with a numbered list.
3) "Why these work" section with 2–4 bullet points.
""".strip()

MEDICAL_ADVICE_PATTERNS = re.compile(
    r"\b(diagnose|diagnosis|treat|treatment|medication|dose|prescribe|symptom|symptoms|lab result|lab results|ct scan|mri|x-ray|blood test|side effect|side effects|drug interaction|urgent|emergency)\b",
    re.IGNORECASE,
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _is_medical_advice_request(text: str) -> bool:
    return bool(MEDICAL_ADVICE_PATTERNS.search(text))


def _format_sources(docs: list[dict]) -> tuple[str, list[str]]:
    if not docs:
        return "", []
    lines = []
    citations = []
    for doc in docs:
        meta = doc.get("metadata", {})
        section = meta.get("section", "")
        label = section or "General guidance"
        citations.append(label)
        lines.append(f"- {label}\n{doc.get('content','')}")
    return "\n\n".join(lines), citations


def _get_conversation_history(session_id: str, exclude_id: str) -> list[dict]:
    """Return the last N messages as Gemini-format history (complete user/model pairs only)."""
    rows = fetch_all(
        "SELECT role, content, created_at FROM messages WHERE session_id = ? AND id != ? ORDER BY created_at ASC",
        [session_id, exclude_id],
    )
    rows = rows[-CONVERSATION_HISTORY_LIMIT:]
    history = [
        {"role": "model" if row["role"] == "assistant" else "user", "parts": [row["content"]]}
        for row in rows
    ]
    while history and history[0]["role"] != "user":
        history.pop(0)
    while history and history[-1]["role"] != "model":
        history.pop()
    return history


def _get_client() -> None:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not set")
    genai.configure(api_key=api_key)


_RESERVED_USERNAMES = {'admin', 'root', 'system', 'moderator', 'support', 'help'}

def _validate_registration(username: str, password: str) -> str | None:
    if not re.match(r'^[a-zA-Z0-9][a-zA-Z0-9_-]*$', username):
        return "Username must start with a letter or number and contain only letters, numbers, _ or -"
    if username.lower() in _RESERVED_USERNAMES:
        return "Username is reserved"
    if not re.search(r'[A-Z]', password):
        return "Password must contain at least one uppercase letter"
    if not re.search(r'[a-z]', password):
        return "Password must contain at least one lowercase letter"
    if not re.search(r'[0-9]', password):
        return "Password must contain at least one number"
    if not re.search(r'[^a-zA-Z0-9\s]', password):
        return "Password must contain at least one special character"
    if re.search(r'\s', password):
        return "Password must not contain spaces"
    if password.lower() == username.lower():
        return "Password must not match your username"
    return None


def _get_user_from_token(authorization: Optional[str]) -> Optional[dict]:
    """Returns {user_id, username} if the Bearer token is valid and not expired."""
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization[7:]
    rows = fetch_all(
        "SELECT t.user_id, u.username FROM auth_tokens t JOIN users u ON u.id = t.user_id "
        "WHERE t.token = ? AND t.expires_at > ?",
        [token, _now()],
    )
    return dict(rows[0]) if rows else None


# ── Auth endpoints ──────────────────────────────────────────────────────────

@app.post("/register", response_model=AuthResponse)
def register(payload: RegisterRequest) -> AuthResponse:
    err = _validate_registration(payload.username, payload.password)
    if err:
        raise HTTPException(status_code=422, detail=err)
    existing = fetch_all("SELECT id FROM users WHERE username = ?", [payload.username])
    if existing:
        raise HTTPException(status_code=409, detail="Username already taken")
    user_id = str(uuid4())
    password_hash = _hash_password(payload.password)
    execute(
        "INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)",
        [user_id, payload.username, password_hash, _now()],
    )
    token = secrets.token_hex(32)
    expires_at = (datetime.now(timezone.utc) + timedelta(days=TOKEN_TTL_DAYS)).isoformat()
    execute(
        "INSERT INTO auth_tokens (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        [token, user_id, _now(), expires_at],
    )
    return AuthResponse(token=token, username=payload.username, user_id=user_id)


@app.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest) -> AuthResponse:
    rows = fetch_all(
        "SELECT id, username, password_hash FROM users WHERE username = ?",
        [payload.username],
    )
    if not rows or not _verify_password(payload.password, rows[0]["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    user = rows[0]
    token = secrets.token_hex(32)
    expires_at = (datetime.now(timezone.utc) + timedelta(days=TOKEN_TTL_DAYS)).isoformat()
    execute(
        "INSERT INTO auth_tokens (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        [token, user["id"], _now(), expires_at],
    )
    return AuthResponse(token=token, username=user["username"], user_id=user["id"])


@app.post("/logout")
def logout(authorization: Optional[str] = Header(default=None)) -> dict:
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:]
        execute("DELETE FROM auth_tokens WHERE token = ?", [token])
    return {"status": "ok"}


@app.get("/me")
def me(authorization: Optional[str] = Header(default=None)) -> dict:
    user = _get_user_from_token(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user


@app.get("/sessions", response_model=list[SessionSummary])
def user_sessions(authorization: Optional[str] = Header(default=None)) -> list[SessionSummary]:
    user = _get_user_from_token(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    rows = fetch_all(
        """
        SELECT s.id, s.created_at,
               (SELECT content FROM messages
                WHERE session_id = s.id AND role = 'user'
                ORDER BY created_at ASC LIMIT 1) as preview
        FROM sessions s
        WHERE s.user_id = ?
        ORDER BY s.created_at DESC
        """,
        [user["user_id"]],
    )
    result = []
    for r in rows:
        raw = r["preview"] or "Session"
        preview = raw[:55] + "…" if len(raw) > 55 else raw
        result.append(SessionSummary(id=r["id"], preview=preview, created_at=r["created_at"]))
    return result


# ── Chat & messages ─────────────────────────────────────────────────────────

@app.post("/chat", response_model=ChatResponse)
def chat(
    payload: ChatRequest,
    authorization: Optional[str] = Header(default=None),
) -> ChatResponse:
    session_id = payload.session_id
    user_message = payload.message.strip()
    if not user_message:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    user_data = _get_user_from_token(authorization)
    user_id = user_data["user_id"] if user_data else None

    execute(
        "INSERT OR IGNORE INTO sessions (id, created_at, user_id) VALUES (?, ?, ?)",
        [session_id, _now(), user_id],
    )
    # Claim the session for the user if they just logged in mid-session
    if user_id:
        execute(
            "UPDATE sessions SET user_id = ? WHERE id = ? AND user_id IS NULL",
            [user_id, session_id],
        )

    user_message_id = str(uuid4())
    execute(
        "INSERT INTO messages (id, session_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)",
        [user_message_id, session_id, "user", user_message, _now()],
    )

    if _is_medical_advice_request(user_message):
        reply = (
            "I can't help with medical advice, but I can help you practice supportive or growth-oriented language around this situation. "
            "If you'd like, share the context and I'll suggest communication-focused phrasing."
        )
        reply = re.sub(r'(\r?\n\s*){2,}', '\n\n', reply).strip()
        assistant_id = str(uuid4())
        execute(
            "INSERT INTO messages (id, session_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)",
            [assistant_id, session_id, "assistant", reply, _now()],
        )
        return ChatResponse(session_id=session_id, reply=reply, citations=[], used_sources=False)

    docs = retrieve(user_message, k=4)
    sources_block, citations = _format_sources(docs)
    used_sources = len(docs) > 0

    user_prompt = user_message
    if used_sources:
        user_prompt = (
            "Use the following sources when helpful. If you cite sources, use only the topic name (no file names or page numbers).\n\n"
            f"{sources_block}\n\nUser request: {user_message}"
        )
    else:
        user_prompt = f"No source found in library.\n\nUser request: {user_message}"

    _get_client()
    model_name = os.getenv("GEMINI_CHAT_MODEL", "gemini-2.0-flash")
    model = genai.GenerativeModel(
        model_name=model_name,
        system_instruction=SYSTEM_PROMPT,
    )
    history = _get_conversation_history(session_id, user_message_id)
    chat_session = model.start_chat(history=history)
    try:
        response = chat_session.send_message(
            user_prompt,
            generation_config=genai.types.GenerationConfig(temperature=0.4),
        )
    except ResourceExhausted:
        raise HTTPException(
            status_code=429,
            detail=(
                "The AI service is temporarily rate-limited or out of quota. "
                "Please wait a minute and try again."
            ),
        )
    reply = re.sub(r'(\r?\n\s*){2,}', '\n\n', (response.text or "")).strip()

    assistant_id = str(uuid4())
    execute(
        "INSERT INTO messages (id, session_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)",
        [assistant_id, session_id, "assistant", reply, _now()],
    )

    return ChatResponse(session_id=session_id, reply=reply, citations=citations, used_sources=used_sources)


@app.post("/feedback")
def feedback(payload: FeedbackRequest) -> dict:
    feedback_id = str(uuid4())
    execute(
        "INSERT INTO feedback (id, session_id, message_id, rating, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        [
            feedback_id,
            payload.session_id,
            payload.message_id,
            payload.rating,
            payload.notes,
            _now(),
        ],
    )
    return {"status": "ok", "feedback_id": feedback_id}


@app.get("/messages", response_model=list[MessageItem])
def messages(session_id: str) -> list[MessageItem]:
    rows = fetch_all(
        "SELECT id, session_id, role, content, created_at FROM messages WHERE session_id = ? ORDER BY created_at ASC",
        [session_id],
    )
    return [MessageItem(**dict(row)) for row in rows]
