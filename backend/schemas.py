from pydantic import BaseModel, Field
from typing import Literal


class ChatRequest(BaseModel):
    session_id: str = Field(..., description="Client-generated session identifier")
    message: str


class ChatResponse(BaseModel):
    session_id: str
    reply: str
    citations: list[str] = []
    used_sources: bool = False


class FeedbackRequest(BaseModel):
    session_id: str
    message_id: str
    rating: int | None = Field(default=None, ge=1, le=5)
    notes: str | None = None


class MessageItem(BaseModel):
    id: str
    session_id: str
    role: Literal["user", "assistant"]
    content: str
    created_at: str
