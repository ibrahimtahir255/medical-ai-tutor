'use client';

import { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:8000';

function getSessionId() {
  if (typeof window === 'undefined') return 'local-session';
  const existing = window.localStorage.getItem('medairag-session');
  if (existing) return existing;
  const fresh = crypto.randomUUID();
  window.localStorage.setItem('medairag-session', fresh);
  return fresh;
}

// Adding Condense Response Mode
function splitWhySection(markdown: string): { main: string; why: string } {
  const text = markdown ?? '';
  // Match common ways the model may format the heading.
  const re = /(^|\n)\s*(#{1,6}\s*)?\**\s*why\s+these\s+work\s*\**\s*(\n|$)/i;
  const match = re.exec(text);

  if (!match || match.index == null) {
    return { main: text.trim(), why: '' };
  }

  const start = match.index + (match[1] ? match[1].length : 0); // keep split clean
  const main = text.slice(0, start).trim();
  const why = text.slice(start).trim();
  return { main, why };
}

export default function HomePage() {
  const [message, setMessage] = useState('');
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(false);
  const [usedSources, setUsedSources] = useState(false);
  const [showWhy, setShowWhy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const sessionId = useMemo(() => getSessionId(), []);
  const normalizedReply = useMemo(
    // Collapse multiple blank lines (including lines with only spaces) into a single blank line
    () => reply.replace(/(\r?\n\s*){2,}/g, '\n\n').trim(),
    [reply],
  );
  const { main: condensedReply, why: whySection } = useMemo(
    () => splitWhySection(normalizedReply),
    [normalizedReply],
  );

  useEffect(() => {
    setReply('');
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const storedTheme = window.localStorage.getItem('medairag-theme');
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const shouldUseDark = storedTheme ? storedTheme === 'dark' : Boolean(prefersDark);
    setIsDarkMode(shouldUseDark);
    document.documentElement.classList.toggle('theme-dark', shouldUseDark);
  }, []);

  useEffect(() => {
    // Collapse the "Why these work" section whenever a new reply arrives.
    setShowWhy(false);
  }, [normalizedReply]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    document.documentElement.classList.toggle('theme-dark', isDarkMode);
    window.localStorage.setItem('medairag-theme', isDarkMode ? 'dark' : 'light');
  }, [isDarkMode]);

  async function handleSubmit() {
    if (!message.trim()) return;
    setLoading(true);
    setReply('');
    try {
      const res = await fetch(`${BACKEND_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, message }),
      });
      if (!res.ok) {
        let errorDetail = 'Something went wrong. Please check the backend server.';
        try {
          const errorBody = await res.json();
          if (errorBody?.detail) {
            errorDetail = String(errorBody.detail);
          }
        } catch {
          // Ignore JSON parse failures and keep default error message.
        }
        setReply(errorDetail);
        setUsedSources(false);
        return;
      }
      const data = await res.json();
      setReply(data.reply ?? 'No response');
      setUsedSources(Boolean(data.used_sources));
    } catch (err) {
      setReply('Something went wrong. Please check the backend server.');
      setUsedSources(false);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <div className="container">
        <div className="top-bar">
          <div className="tag">Medical Growth Mindset Language Tutor</div>
          <div className="settings">
            <button
              className="settings-button"
              type="button"
              aria-haspopup="true"
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen((open) => !open)}
            >
              Settings
            </button>
            {settingsOpen && (
              <div className="settings-panel" role="dialog" aria-label="Settings">
                <div className="settings-item">
                  <span>Dark mode</span>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={isDarkMode}
                      onChange={(event) => setIsDarkMode(event.target.checked)}
                    />
                    <span className="slider" />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
        <h1>Practice supportive, patient-centered GML communication.</h1>
        <p className="lead">
          Ask for rewrites, role-play practice, or tone feedback. This tutor does not give medical advice.
        </p>
        <div className="grid">
          <section className="card">
            <label htmlFor="message">Your prompt</label>
            <textarea
              id="message"
              placeholder="Example: Rewrite this feedback to a resident in a more growth-oriented way..."
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <button onClick={handleSubmit} disabled={loading}>
              {loading ? 'Thinking...' : 'Get coaching'}
            </button>
          </section>
          <section className="card">
            <label>Coach response</label>
            <div className="response">
              {condensedReply ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{condensedReply}</ReactMarkdown>
              ) : (
                'Responses will appear here.'
              )}
            </div>
            {whySection && (
              <div className="why-toggle">
                <button
                  type="button"
                  className="secondary-button"
                  aria-expanded={showWhy}
                  onClick={() => setShowWhy((open) => !open)}
                >
                  {showWhy ? 'Hide why these work ▲' : 'Why these work ▼'}
                </button>
                {showWhy && (
                  <div className="why-body">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{whySection}</ReactMarkdown>
                  </div>
                )}
              </div>
            )}
            {!usedSources && reply && (
              <p className="lead">No source found in library. Please contact support for help. </p>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
