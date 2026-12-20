import { useEffect, useRef, useState } from 'react';
import { api, type ChatMessage } from './api';

export function ChatPanel() {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    api
      .history()
      .then((r) => {
        // Merge, never replace: a send made while history was loading must survive.
        if (live) setMessages((m) => [...r.messages, ...(m ?? [])]);
      })
      .catch((e: Error) => live && setLoadError(e.message));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, sending]);

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setSendError(null);
    setDraft('');
    setMessages((m) => [...(m ?? []), { role: 'user', text, at: Date.now() }]);
    try {
      const r = await api.chat(text);
      const reply = r.reply;
      if (reply !== undefined) {
        setMessages((m) => [...(m ?? []), { role: 'agent', text: reply, at: Date.now() }]);
      } else {
        setSendError(r.error ?? 'The agent did not answer. Try again.');
        setMessages((m) => (m ?? []).slice(0, -1)); // drop only the failed bubble (always last)
        setDraft(text);
      }
    } catch (e) {
      setSendError((e as Error).message);
      setMessages((m) => (m ?? []).slice(0, -1));
      setDraft(text);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card" aria-label="Chat">
      <h2>Chat</h2>
      {loadError && (
        <div className="note err" role="alert">
          Could not load history: {loadError}
        </div>
      )}
      <div className="messages" ref={listRef} aria-live="polite">
        {messages === null && !loadError && <p className="note load">Loading history…</p>}
        {messages !== null && messages.length === 0 && !sending && (
          <p className="empty">No messages yet. Say hello to your agent below.</p>
        )}
        {(messages ?? []).map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.text}
          </div>
        ))}
        {sending && <p className="note load">Waiting for the agent…</p>}
      </div>
      {sendError && (
        <div className="note err" role="alert">
          {sendError}
        </div>
      )}
      <div className="composer">
        <label htmlFor="draft" className="sr-only" style={{ position: 'absolute', left: -9999 }}>
          Your message
        </label>
        <textarea
          id="draft"
          rows={1}
          placeholder="Type a message…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button className="primary" onClick={() => void send()} disabled={sending || !draft.trim()}>
          {sending ? 'Sending…' : 'Send'}
        </button>
      </div>
    </section>
  );
}
