import { useRef, useState } from 'react'
import { sendBotMessage, clearBotHistory } from './store.js'

const SUGGESTIONS = [
  'Write a caption for my video',
  'Give me a reply to send in chats',
  'How do I save data on STUG?',
  'What can STUG do?'
]

export default function AiBot({ state }) {
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef(null)
  const messages = state.botMessages || []

  const send = async (value) => {
    const text = (value ?? draft).trim()
    if (!text || busy) return
    setDraft('')
    setBusy(true)
    try {
      await sendBotMessage(text)
    } finally {
      setBusy(false)
      setTimeout(() => endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 30)
    }
  }

  const submit = (event) => {
    event.preventDefault()
    send()
  }

  return (
    <section className="stack ai-wrap" aria-label="STUG AI">
      <div className="card ai-head">
        <div className="profile-head">
          <span className="avatar avatar--lg ai-avatar" aria-hidden="true">
            ✦
          </span>
          <div>
            <h2 className="h2">STUG AI</h2>
            <p className="muted small">
              {state.online
                ? 'Built-in AI works offline · live AI provider when one is configured'
                : 'Offline mode · built-in AI replies with no data'}
            </p>
          </div>
        </div>
        {messages.length ? (
          <button type="button" className="btn btn--ghost btn--small" onClick={() => clearBotHistory()}>
            Clear chat
          </button>
        ) : null}
      </div>

      {messages.length === 0 ? (
        <div className="card stack ai-empty">
          <p className="muted">
            Ask for caption ideas, chat replies or ways to save bundles. Your chats with the bot are saved on this phone,
            so they even open with no data.
          </p>
          <div className="suggestion-list">
            {SUGGESTIONS.map((suggestion) => (
              <button
                type="button"
                key={suggestion}
                className="btn btn--ghost btn--small"
                onClick={() => send(suggestion)}
                disabled={busy}
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="ai-messages" aria-live="polite">
        {messages.map((message) => (
          <div key={message.id} className={`ai-msg ${message.role === 'user' ? 'ai-msg--user' : ''}`}>
            <p>{message.text}</p>
            {message.role === 'assistant' ? (
              <span className="ai-source">
                {message.offline ? 'Offline · ' : ''}
                {message.provider || 'STUG built-in'}
                {message.model ? ` · ${message.model}` : ''}
                {message.fallback ? ' · fallback' : ''}
              </span>
            ) : null}
            {message.fallbackReason ? <span className="ai-fallback-note">{message.fallbackReason}</span> : null}
          </div>
        ))}
        {busy ? <div className="ai-msg ai-msg--thinking">Thinking…</div> : null}
        <div ref={endRef} />
      </div>

      <form className="chat-form ai-form" onSubmit={submit}>
        <label className="sr-only" htmlFor="ai-input">
          Message STUG AI
        </label>
        <input
          id="ai-input"
          placeholder={state.online ? 'Ask STUG AI…' : 'No data — built-in AI still replies'}
          value={draft}
          maxLength={800}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="btn btn--primary" disabled={busy || !draft.trim()}>
          {busy ? '…' : 'Send'}
        </button>
      </form>
      <p className="muted small ai-disclaimer">STUG AI can make mistakes. Built-in replies are simple but work offline.</p>
    </section>
  )
}
