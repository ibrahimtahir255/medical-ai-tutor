from pydantic import BaseModel, Field
from typing import Literal, Optional


class ChatRequest(BaseModel):
    session_id: str = Field(..., description="Client-generated session identifier")
    message: str


class ChatResponse(BaseModel):
    session_id: str
    reply: str
    citations: list[str] = Field(default_factory=list)
    used_sources: bool = False


class FeedbackRequest(BaseModel):
    session_id: str
    message_id: str
    rating: Optional[int] = Field(default=None, ge=1, le=5)
    notes: Optional[str] = None


class MessageItem(BaseModel):
    id: str
    session_id: str
    role: Literal["user", "assistant"]
    content: str
    created_at: str
