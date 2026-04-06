'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'https://medaitutor-frontend.onrender.com';
const SESSIONS_KEY = 'medairag-sessions';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  usedSources?: boolean;
};

type SessionSummary = {
  id: string;
  preview: string;
};

function getStoredCurrentSessionId(): string {
  if (typeof window === 'undefined') return '';
  const stored = window.localStorage.getItem('medairag-session');
  if (stored) return stored;
  const fresh = crypto.randomUUID();
  window.localStorage.setItem('medairag-session', fresh);
  return fresh;
}

function getStoredSessions(): SessionSummary[] {
  if (typeof window === 'undefined') return [];
  try {
    return JSON.parse(window.localStorage.getItem(SESSIONS_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function splitWhySection(markdown: string): { main: string; why: string } {
  const text = markdown ?? '';
  const re = /(^|\n)\s*(#{1,6}\s*)?\**\s*why\s+these\s+work\s*\**\s*(\n|$)/i;
  const match = re.exec(text);
  if (!match || match.index == null) return { main: text.trim(), why: '' };
  const start = match.index + (match[1] ? match[1].length : 0);
  return { main: text.slice(0, start).trim(), why: text.slice(start).trim() };
}

function MessageBubble({ message }: { message: Message }) {
  const [showWhy, setShowWhy] = useState(false);
  const normalized = message.content.replace(/(\r?\n\s*){2,}/g, '\n\n').trim();
  const { main, why } = useMemo(
    () =>
      message.role === 'assistant'
        ? splitWhySection(normalized)
        : { main: normalized, why: '' },
    [normalized, message.role],
  );

  return (
    <div className={`message-row ${message.role}-row`}>
      <div className={`bubble ${message.role}-bubble`}>
        {message.role === 'user' ? (
          <p className="user-text">{message.content}</p>
        ) : (
          <>
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{main}</ReactMarkdown>
            {why && (
              <div className="why-toggle">
                <button
                  type="button"
                  className="secondary-button"
                  aria-expanded={showWhy}
                  onClick={() => setShowWhy((o) => !o)}
                >
                  {showWhy ? 'Hide why these work ▲' : 'Why these work ▼'}
                </button>
                {showWhy && (
                  <div className="why-body">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{why}</ReactMarkdown>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function HomePage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  // Tracks whether the current session has been saved to the sessions list yet
  const isNewSession = useRef(true);

  useEffect(() => {
    const sid = getStoredCurrentSessionId();
    setSessionId(sid);
    const storedSessions = getStoredSessions();
    setSessions(storedSessions);

    fetch(`${BACKEND_URL}/messages?session_id=${sid}`)
      .then((r) => r.json())
      .then((rows: { id: string; role: string; content: string }[]) => {
        const mapped = rows.map((r) => ({
          id: r.id,
          role: r.role as 'user' | 'assistant',
          content: r.content,
        }));
        setMessages(mapped);

        const hasMessages = mapped.some((m) => m.role === 'user');
        if (hasMessages) {
          isNewSession.current = false;
          // Migrate: if this session has messages but isn't in the list yet, add it
          if (!storedSessions.some((s) => s.id === sid)) {
            const first = mapped.find((m) => m.role === 'user');
            const preview = first
              ? first.content.length > 55
                ? `${first.content.slice(0, 55)}…`
                : first.content
              : 'Session';
            const updated = [{ id: sid, preview }, ...storedSessions];
            setSessions(updated);
            window.localStorage.setItem(SESSIONS_KEY, JSON.stringify(updated));
          }
        }
      })
      .catch(() => {});

    const storedTheme = window.localStorage.getItem('medairag-theme');
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const dark = storedTheme ? storedTheme === 'dark' : Boolean(prefersDark);
    setIsDarkMode(dark);
    document.documentElement.classList.toggle('theme-dark', dark);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('theme-dark', isDarkMode);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('medairag-theme', isDarkMode ? 'dark' : 'light');
    }
  }, [isDarkMode]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  function handleNewSession() {
    const fresh = crypto.randomUUID();
    window.localStorage.setItem('medairag-session', fresh);
    setSessionId(fresh);
    setMessages([]);
    isNewSession.current = true;
  }

  async function loadSession(id: string) {
    if (id === sessionId) return;
    window.localStorage.setItem('medairag-session', id);
    setSessionId(id);
    setMessages([]);
    isNewSession.current = false;
    try {
      const r = await fetch(`${BACKEND_URL}/messages?session_id=${id}`);
      const rows: { id: string; role: string; content: string }[] = await r.json();
      setMessages(
        rows.map((r) => ({ id: r.id, role: r.role as 'user' | 'assistant', content: r.content })),
      );
    } catch {}
  }

  async function handleSubmit() {
    if (!input.trim() || loading || !sessionId) return;
    const text = input.trim();
    setInput('');

    // On the first message of a new session, save it to the sessions list
    if (isNewSession.current) {
      isNewSession.current = false;
      const preview = text.length > 55 ? `${text.slice(0, 55)}…` : text;
      setSessions((prev) => {
        if (prev.some((s) => s.id === sessionId)) return prev;
        const updated = [{ id: sessionId, preview }, ...prev];
        window.localStorage.setItem(SESSIONS_KEY, JSON.stringify(updated));
        return updated;
      });
    }

    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', content: text }]);
    setLoading(true);

    try {
      const res = await fetch(`${BACKEND_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, message: text }),
      });

      let reply = 'Something went wrong. Please check the backend server.';
      let usedSources = false;

      if (res.ok) {
        const data = await res.json();
        reply = data.reply ?? 'No response';
        usedSources = Boolean(data.used_sources);
      } else {
        try {
          const err = await res.json();
          if (err?.detail) reply = String(err.detail);
        } catch {}
      }

      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: 'assistant', content: reply, usedSources },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: 'Something went wrong. Please check the backend server.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  }

  return (
    <div className="app-layout">
      <aside className={`sidebar${sidebarOpen ? '' : ' sidebar-closed'}`}>
        <div className="sidebar-header">
          <span className="sidebar-brand">Medical GML Tutor</span>
          <button className="new-session-btn" onClick={handleNewSession}>
            + New session
          </button>
        </div>
        <nav className="sidebar-history" aria-label="Conversation history">
          {sessions.length === 0 ? (
            <p className="sidebar-empty">No past sessions.</p>
          ) : (
            sessions.map((session) => (
              <button
                key={session.id}
                className={`history-item${session.id === sessionId ? ' history-item-active' : ''}`}
                onClick={() => loadSession(session.id)}
              >
                {session.preview}
              </button>
            ))
          )}
        </nav>
        <div className="sidebar-footer">
          <div className="theme-toggle-row">
            <span>Dark mode</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={isDarkMode}
                onChange={(e) => setIsDarkMode(e.target.checked)}
              />
              <span className="slider" />
            </label>
          </div>
        </div>
      </aside>

      <div className="chat-main">
        <header className="chat-header">
          <button
            className="toggle-sidebar-btn"
            aria-label="Toggle sidebar"
            onClick={() => setSidebarOpen((o) => !o)}
          >
            ☰
          </button>
          <span className="chat-header-subtitle">
            Practice supportive, patient-centered GML communication.
          </span>
          <Link href="/resources" className='resources-nav-link'>
            Resources
          </Link>
        </header>

        <div className="messages-thread">
          {messages.length === 0 && !loading && (
            <div className="empty-state">
              <h2>How can I help you practice today?</h2>
              <p>
                Ask for rewrites, role-play practice, or tone feedback.
                <br />
                This tutor does not give medical advice.
              </p>
            </div>
          )}
          {messages.map((msg) => (
            <MessageBubble key={msg.id} message={msg} />
          ))}
          {loading && (
            <div className="message-row assistant-row">
              <div className="bubble assistant-bubble">
                <div className="typing-indicator">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="input-area">
          <textarea
            placeholder="Ask for a rewrite, role-play scenario, or tone feedback… (Enter to send, Shift+Enter for new line)"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={3}
            disabled={loading}
          />
          <button onClick={handleSubmit} disabled={loading || !input.trim()}>
            {loading ? 'Thinking…' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
}
