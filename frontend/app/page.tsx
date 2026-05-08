'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:8000';
const ANON_SESSIONS_KEY = 'medairag-sessions';
const ANON_SESSION_KEY = 'medairag-session';
const AUTH_TOKEN_KEY = 'medairag-token';

type AuthMode = 'prompt' | 'login' | 'register' | 'authenticated' | 'anonymous';

type AuthUser = {
  token: string;
  username: string;
  user_id: string;
};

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

function getOrCreateAnonSessionId(): string {
  if (typeof window === 'undefined') return '';
  const stored = window.localStorage.getItem(ANON_SESSION_KEY);
  if (stored) return stored;
  const fresh = crypto.randomUUID();
  window.localStorage.setItem(ANON_SESSION_KEY, fresh);
  return fresh;
}

function getStoredAnonSessions(): SessionSummary[] {
  if (typeof window === 'undefined') return [];
  try {
    return JSON.parse(window.localStorage.getItem(ANON_SESSIONS_KEY) ?? '[]');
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

// ── Welcome / Auth screens ──────────────────────────────────────────────────

function WelcomeScreen({
  onChooseTrack,
  onChooseAnon,
}: {
  onChooseTrack: () => void;
  onChooseAnon: () => void;
}) {
  return (
    <div className="auth-overlay">
      <div className="auth-card">
        <div className="auth-brand">Medical GML Tutor</div>
        <h1 className="auth-title">Welcome</h1>
        <p className="auth-subtitle">
          Would you like to save your conversation history across sessions?
        </p>
        <div className="auth-choices">
          <button className="choice-btn choice-btn-primary" onClick={onChooseTrack}>
            Yes, keep my history
          </button>
          <button className="choice-btn choice-btn-ghost" onClick={onChooseAnon}>
            No, start without login
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Validation ─────────────────────────────────────────────────────────────

const RESERVED_USERNAMES = new Set(['admin', 'root', 'system', 'moderator', 'support', 'help']);

function getUsernameChecks(u: string) {
  return [
    { text: '3–20 characters', passed: u.length >= 3 && u.length <= 20 },
    { text: 'Letters, numbers, _ and - only', passed: u.length > 0 && /^[a-zA-Z0-9_-]+$/.test(u) },
    { text: 'Must start with a letter or number', passed: /^[a-zA-Z0-9]/.test(u) },
    { text: 'Not a reserved word', passed: u.length > 0 && !RESERVED_USERNAMES.has(u.toLowerCase()) },
  ];
}

function getPasswordChecks(p: string, u: string) {
  return [
    { text: '8–72 characters', passed: p.length >= 8 && p.length <= 72 },
    { text: 'At least one uppercase letter (A–Z)', passed: /[A-Z]/.test(p) },
    { text: 'At least one lowercase letter (a–z)', passed: /[a-z]/.test(p) },
    { text: 'At least one number (0–9)', passed: /[0-9]/.test(p) },
    { text: 'At least one special character (!@#$ etc.)', passed: /[^a-zA-Z0-9\s]/.test(p) },
    { text: 'No spaces allowed', passed: p.length > 0 && !/\s/.test(p) },
    { text: 'Must not match your username', passed: p.length > 0 && p.toLowerCase() !== u.toLowerCase() },
  ];
}

// ── Small helpers ───────────────────────────────────────────────────────────

function HelpTooltip({ lines }: { lines: string[] }) {
  return (
    <span className="help-tooltip-wrap" aria-label="Show rules">
      <span className="help-btn" role="img" aria-label="help">?</span>
      <span className="help-tooltip" role="tooltip">
        <ul>
          {lines.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </span>
    </span>
  );
}

function ValidationChecklist({ checks }: { checks: { text: string; passed: boolean }[] }) {
  return (
    <ul className="validation-list">
      {checks.map((c) => (
        <li key={c.text} className={`validation-item ${c.passed ? 'v-pass' : 'v-fail'}`}>
          <span className="v-icon">{c.passed ? '✓' : '✗'}</span>
          {c.text}
        </li>
      ))}
    </ul>
  );
}

// ── Auth form ───────────────────────────────────────────────────────────────

function AuthForm({
  initialMode,
  onSuccess,
  onBack,
}: {
  initialMode: 'login' | 'register';
  onSuccess: (user: AuthUser) => void;
  onBack: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const usernameChecks = useMemo(() => getUsernameChecks(username), [username]);
  const passwordChecks = useMemo(() => getPasswordChecks(password, username), [password, username]);

  function switchMode(next: 'login' | 'register') {
    setMode(next);
    setError('');
    setUsernameTouched(false);
    setPasswordTouched(false);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');

    if (mode === 'register') {
      if (usernameChecks.some((c) => !c.passed)) {
        setUsernameTouched(true);
        setError('Please fix the username errors above.');
        return;
      }
      if (passwordChecks.some((c) => !c.passed)) {
        setPasswordTouched(true);
        setError('Please fix the password errors above.');
        return;
      }
    } else {
      if (!username.trim() || !password.trim()) {
        setError('Please fill in all fields.');
        return;
      }
    }

    setLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.detail ?? 'Something went wrong.');
        return;
      }
      onSuccess(data as AuthUser);
    } catch {
      setError('Could not reach the server.');
    } finally {
      setLoading(false);
    }
  }

  const usernameRuleLabels = usernameChecks.map((c) => c.text);
  const passwordRuleLabels = passwordChecks.map((c) => c.text);

  return (
    <div className="auth-overlay">
      <div className="auth-card">
        <div className="auth-brand">Medical GML Tutor</div>
        <div className="auth-tab-row">
          <button
            className={`auth-tab${mode === 'login' ? ' auth-tab-active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Sign in
          </button>
          <button
            className={`auth-tab${mode === 'register' ? ' auth-tab-active' : ''}`}
            onClick={() => switchMode('register')}
          >
            Create account
          </button>
        </div>
        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="auth-field">
            <label className="auth-label" htmlFor="auth-username">
              <span className="auth-label-row">
                Username
                {mode === 'register' && <HelpTooltip lines={usernameRuleLabels} />}
              </span>
            </label>
            <input
              id="auth-username"
              className="auth-input"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => { setUsername(e.target.value); setUsernameTouched(true); }}
              disabled={loading}
            />
            {mode === 'register' && usernameTouched && (
              <ValidationChecklist checks={usernameChecks} />
            )}
          </div>

          <div className="auth-field">
            <label className="auth-label" htmlFor="auth-password">
              <span className="auth-label-row">
                Password
                {mode === 'register' && <HelpTooltip lines={passwordRuleLabels} />}
              </span>
            </label>
            <div className="auth-password-wrapper">
              <input
                id="auth-password"
                className="auth-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => { setPassword(e.target.value); setPasswordTouched(true); }}
                disabled={loading}
              />
              <button
                type="button"
                className="auth-password-toggle"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                {showPassword ? '🙈' : '👁️'}
              </button>
            </div>
            {mode === 'register' && passwordTouched && (
              <ValidationChecklist checks={passwordChecks} />
            )}
          </div>

          {error && <p className="auth-error">{error}</p>}
          <button className="auth-submit" type="submit" disabled={loading}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>
        <button className="auth-back" onClick={onBack}>
          ← Back
        </button>
      </div>
    </div>
  );
}

// ── Main app ────────────────────────────────────────────────────────────────

export default function HomePage() {
  const [authMode, setAuthMode] = useState<AuthMode>('prompt');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);

  const [messages, setMessages] = useState<Message[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isNewSession = useRef(true);

  useEffect(() => {
    if (window.innerWidth < 768) setSidebarOpen(false);
  }, []);

  // On mount: restore theme and check for stored token
  useEffect(() => {
    const storedTheme = window.localStorage.getItem('medairag-theme');
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const dark = storedTheme ? storedTheme === 'dark' : Boolean(prefersDark);
    setIsDarkMode(dark);
    document.documentElement.classList.toggle('theme-dark', dark);

    const storedToken = window.localStorage.getItem(AUTH_TOKEN_KEY);
    if (storedToken) {
      fetch(`${BACKEND_URL}/me`, {
        headers: { Authorization: `Bearer ${storedToken}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.user_id) {
            const user: AuthUser = {
              token: storedToken,
              username: data.username,
              user_id: data.user_id,
            };
            setAuthUser(user);
            setAuthMode('authenticated');
          } else {
            window.localStorage.removeItem(AUTH_TOKEN_KEY);
          }
        })
        .catch(() => window.localStorage.removeItem(AUTH_TOKEN_KEY));
    }
  }, []);

  // When auth mode becomes authenticated or anonymous, initialise the session
  useEffect(() => {
    if (authMode === 'authenticated' && authUser) {
      initAuthSession(authUser);
    } else if (authMode === 'anonymous') {
      initAnonSession();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authMode]);

  useEffect(() => {
    document.documentElement.classList.toggle('theme-dark', isDarkMode);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('medairag-theme', isDarkMode ? 'dark' : 'light');
    }
  }, [isDarkMode]);

  useEffect(() => {
    const end = messagesEndRef.current;
    const container = end?.parentElement;
    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, loading]);

  async function initAuthSession(user: AuthUser) {
    const sid = crypto.randomUUID();
    window.localStorage.setItem(ANON_SESSION_KEY, sid);
    setSessionId(sid);
    setMessages([]);
    isNewSession.current = true;
    await refreshAuthSessions(user);
  }

  async function refreshAuthSessions(user: AuthUser) {
    try {
      const r = await fetch(`${BACKEND_URL}/sessions`, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      if (r.ok) {
        const data: SessionSummary[] = await r.json();
        setSessions(data);
      }
    } catch {}
  }

  function initAnonSession() {
    const sid = getOrCreateAnonSessionId();
    setSessionId(sid);
    const storedSessions = getStoredAnonSessions();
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
          if (!storedSessions.some((s) => s.id === sid)) {
            const first = mapped.find((m) => m.role === 'user');
            const preview = first
              ? first.content.length > 55
                ? `${first.content.slice(0, 55)}…`
                : first.content
              : 'Session';
            const updated = [{ id: sid, preview }, ...storedSessions];
            setSessions(updated);
            window.localStorage.setItem(ANON_SESSIONS_KEY, JSON.stringify(updated));
          }
        }
      })
      .catch(() => {});
  }

  function handleAuthSuccess(user: AuthUser) {
    window.localStorage.setItem(AUTH_TOKEN_KEY, user.token);
    setAuthUser(user);
    setAuthMode('authenticated');
  }

  async function handleLogout() {
    if (authUser) {
      await fetch(`${BACKEND_URL}/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authUser.token}` },
      }).catch(() => {});
    }
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
    setAuthUser(null);
    setSessions([]);
    setMessages([]);
    setSessionId('');
    setAuthMode('prompt');
  }

  function handleNewSession() {
    const fresh = crypto.randomUUID();
    window.localStorage.setItem(ANON_SESSION_KEY, fresh);
    setSessionId(fresh);
    setMessages([]);
    isNewSession.current = true;
  }

  async function loadSession(id: string) {
    if (id === sessionId) return;
    window.localStorage.setItem(ANON_SESSION_KEY, id);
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

    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }

    // Anonymous: track sessions in localStorage
    if (authMode === 'anonymous' && isNewSession.current) {
      isNewSession.current = false;
      const preview = text.length > 55 ? `${text.slice(0, 55)}…` : text;
      setSessions((prev) => {
        if (prev.some((s) => s.id === sessionId)) return prev;
        const updated = [{ id: sessionId, preview }, ...prev];
        window.localStorage.setItem(ANON_SESSIONS_KEY, JSON.stringify(updated));
        return updated;
      });
    }

    if (authMode === 'authenticated') {
      isNewSession.current = false;
    }

    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', content: text }]);
    setLoading(true);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authUser) headers['Authorization'] = `Bearer ${authUser.token}`;

      const res = await fetch(`${BACKEND_URL}/chat`, {
        method: 'POST',
        headers,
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

      // Refresh authenticated session list after first message
      if (authUser && isNewSession.current === false) {
        refreshAuthSessions(authUser);
      }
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

  // ── Auth screens (shown before main app) ─────────────────────────────────

  if (authMode === 'prompt') {
    return (
      <WelcomeScreen
        onChooseTrack={() => setAuthMode('login')}
        onChooseAnon={() => setAuthMode('anonymous')}
      />
    );
  }

  if (authMode === 'login' || authMode === 'register') {
    return (
      <AuthForm
        initialMode={authMode}
        onSuccess={handleAuthSuccess}
        onBack={() => setAuthMode('prompt')}
      />
    );
  }

  // ── Main app ──────────────────────────────────────────────────────────────

  const isAuthenticated = authMode === 'authenticated';

  return (
    <div className="app-layout">
      {sidebarOpen && (
        <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />
      )}
      <aside className={`sidebar${sidebarOpen ? '' : ' sidebar-closed'}`}>
        <div className="sidebar-header">
          <span className="sidebar-brand">MedEd Feedback Mentor</span>
          {isAuthenticated && (
            <button className="new-session-btn" onClick={handleNewSession}>
              + New session
            </button>
          )}
        </div>

        {isAuthenticated ? (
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
        ) : (
          <div className="sidebar-banner">
            <div className="sidebar-banner-icon" aria-hidden="true">🩺</div>
            <p className="sidebar-banner-title">Medical Growth Mindset Tutor</p>
            <p className="sidebar-banner-desc">
              Practice supportive, patient-centered language with AI-guided coaching.
            </p>
            <ul className="sidebar-banner-tips">
              <li>Ask for rewrite suggestions</li>
              <li>Try role-play scenarios</li>
              <li>Get tone feedback</li>
            </ul>
            <button className="sidebar-banner-login-btn" onClick={() => setAuthMode('login')}>
              Sign in to save history
            </button>
          </div>
        )}

        <div className="sidebar-footer">
          {isAuthenticated && authUser && (
            <div className="sidebar-user-row">
              <span className="sidebar-username">{authUser.username}</span>
              <button className="logout-btn" onClick={handleLogout}>
                Sign out
              </button>
            </div>
          )}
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
