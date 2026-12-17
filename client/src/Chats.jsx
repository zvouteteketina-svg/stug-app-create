import { useState } from 'react'
import { sendMessage } from './store.js'
import { timeAgo, initials } from './util.js'

export default function Chats({ state }) {
  const [openId, setOpenId] = useState(null)
  const [draft, setDraft] = useState('')

  const chat = state.chats.find((c) => c.id === openId)

  if (chat) {
    const submit = (event) => {
      event.preventDefault()
      if (!draft.trim()) return
      sendMessage(chat.id, draft)
      setDraft('')
    }

    return (
      <section className="stack" aria-label={`Chat with ${chat.contact.name}`}>
        <div className="chat-head">
          <button type="button" className="btn btn--ghost" onClick={() => setOpenId(null)}>
            ← Chats
          </button>
          <span className="avatar" style={{ background: chat.contact.color }}>
            {initials(chat.contact.name)}
          </span>
          <div>
            <p className="post__name">{chat.contact.name}</p>
            <p className="muted small">@{chat.contact.handle}</p>
          </div>
        </div>

        <div className="messages">
          {chat.messages.map((message) => (
            <div key={message.id} className={`bubble ${message.sender === 'me' ? 'bubble--me' : ''}`}>
              <p>{message.text}</p>
              <span className="muted small">
                {timeAgo(message.ts)}
                {message.pending ? ' · waiting for data' : ''}
              </span>
            </div>
          ))}
        </div>

        <form className="chat-form" onSubmit={submit}>
          <label className="sr-only" htmlFor="chat-draft">
            Message {chat.contact.name}
          </label>
          <input
            id="chat-draft"
            placeholder={state.online ? 'Write a message…' : 'No data — message will queue'}
            value={draft}
            maxLength={600}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" className="btn btn--primary">
            Send
          </button>
        </form>
      </section>
    )
  }

  return (
    <section className="stack" aria-label="Chats">
      {state.chats.length === 0 ? (
        <p className="card empty">No chats saved yet. Open STUG once with data to load your chats.</p>
      ) : null}

      {state.chats.map((item) => {
        const last = item.messages[item.messages.length - 1]
        const pending = item.messages.some((m) => m.pending)
        return (
          <button type="button" className="card chat-row" key={item.id} onClick={() => setOpenId(item.id)}>
            <span className="avatar" style={{ background: item.contact.color }}>
              {initials(item.contact.name)}
            </span>
            <span className="chat-row__body">
              <span className="post__name">{item.contact.name}</span>
              <span className="muted small">{last ? `${last.sender === 'me' ? 'You: ' : ''}${last.text}` : 'No messages yet'}</span>
            </span>
            {pending ? <span className="pill pill--pending">queued</span> : null}
          </button>
        )
      })}
    </section>
  )
}
