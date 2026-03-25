import os
import re
from pathlib import Path
from datetime import datetime, timezone
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import google.generativeai as genai
from google.api_core.exceptions import ResourceExhausted

from backend.db import execute, fetch_all, init_db
from backend.retrieval import retrieve
from backend.schemas import ChatRequest, ChatResponse, FeedbackRequest, MessageItem

CONVERSATION_HISTORY_LIMIT = 10  # last 5 exchanges (10 messages)

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

app = FastAPI(title="Medical Growth Mindset Language Tutor")
origins_env = os.getenv("FRONTEND_ORIGIN", "")
if origins_env:
    allow_origins = [origin.strip() for origin in origins_env.split(",") if origin.strip()]
else:
    allow_origins = ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=True,
    allow_methods=["*"] ,
    allow_headers=["*"],
)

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
    # Keep only the last CONVERSATION_HISTORY_LIMIT messages
    rows = rows[-CONVERSATION_HISTORY_LIMIT:]
    history = [
        {"role": "model" if row["role"] == "assistant" else "user", "parts": [row["content"]]}
        for row in rows
    ]
    # Must start with user and end with model (complete exchanges only)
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


@app.on_event("startup")
def _startup() -> None:
    init_db()


@app.post("/chat", response_model=ChatResponse)
def chat(payload: ChatRequest) -> ChatResponse:
    session_id = payload.session_id
    user_message = payload.message.strip()
    if not user_message:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    # Store session and user message
    execute(
        "INSERT OR IGNORE INTO sessions (id, created_at) VALUES (?, ?)",
        [session_id, _now()],
    )
    user_message_id = str(uuid4())
    execute(
        "INSERT INTO messages (id, session_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)",
        [user_message_id, session_id, "user", user_message, _now()],
    )

    if _is_medical_advice_request(user_message):
        reply = (
            "I can’t help with medical advice, but I can help you practice supportive or growth-oriented language around this situation. "
            "If you'd like, share the context and I’ll suggest communication-focused phrasing."
        )
        # Normalize blank lines (collapse multiple blank/whitespace-only lines into a single blank line)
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
    # Normalize blank lines (collapse multiple blank/whitespace-only lines into a single blank line)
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
