import { useState } from 'react'
import { sendMessage, addChat } from './store.js'
import { timeAgo, initials } from './util.js'

export default function Chats({ state }) {
  const [openId, setOpenId] = useState(null)
  const [draft, setDraft] = useState('')
  const [personName, setPersonName] = useState('')
  const [personHandle, setPersonHandle] = useState('')
  const [addError, setAddError] = useState('')
  const [addNotice, setAddNotice] = useState('')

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

  const addPerson = (event) => {
    event.preventDefault()
    setAddError('')
    setAddNotice('')
    const result = addChat({ name: personName, handle: personHandle })
    if (result.error) {
      setAddError(result.error)
      return
    }
    if (result.existing) {
      setAddNotice('Already in your chats — opening it')
    } else {
      setAddNotice(
        state.online
          ? `Added ${(personName || `@${personHandle}`).trim()} to your chats`
          : `Added ${(personName || `@${personHandle}`).trim()} on this phone — syncs when data returns`
      )
    }
    setPersonName('')
    setPersonHandle('')
  }

  const chatHandles = new Set(state.chats.map((c) => (c.contact?.handle || '').toLowerCase()))
  const myHandle = (state.profile.handle || '').toLowerCase()
  const suggestions = (state.people || []).filter(
    (person) => !chatHandles.has((person.handle || '').toLowerCase()) && (person.handle || '').toLowerCase() !== myHandle
  )

  return (
    <section className="stack" aria-label="Chats">
      <form className="card stack add-person" onSubmit={addPerson} aria-label="Add someone to chats">
        <h2 className="h2">Add someone to chat</h2>
        <p className="muted small">
          Type a name or username. Works offline too — new chats sync when data returns.
        </p>
        <div className="add-person__row">
          <div>
            <label className="sr-only" htmlFor="chat-person-name">
              Person name
            </label>
            <input
              id="chat-person-name"
              placeholder="Name"
              value={personName}
              maxLength={40}
              onChange={(event) => setPersonName(event.target.value)}
            />
          </div>
          <div>
            <label className="sr-only" htmlFor="chat-person-handle">
              Person username
            </label>
            <input
              id="chat-person-handle"
              placeholder="@username"
              value={personHandle}
              maxLength={31}
              onChange={(event) => setPersonHandle(event.target.value)}
            />
          </div>
          <button type="submit" className="btn btn--primary">
            Add to chats
          </button>
        </div>
        {addError ? (
          <p className="banner banner--error" role="alert">
            {addError}
          </p>
        ) : null}
        {addNotice ? (
          <p className="muted small" role="status">
            {addNotice}
          </p>
        ) : null}
        {suggestions.length ? (
          <div className="stack stack--tight">
            <span className="muted small">People on STUG you can add:</span>
            <div className="suggestion-list">
              {suggestions.map((person) => (
                <button
                  type="button"
                  key={person.handle}
                  className="btn btn--ghost btn--small"
                  aria-label={`Add ${person.name}`}
                  onClick={() => {
                    setPersonName(person.name)
                    setPersonHandle(person.handle)
                    setAddError('')
                    setAddNotice('')
                  }}
                >
                  + {person.name} <span className="muted">@{person.handle}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </form>

      {state.chats.length === 0 ? (
        <p className="card empty">No chats saved yet. Add someone above, or connect once to load your chats.</p>
      ) : null}

      {state.chats.map((item) => {
        const last = item.messages[item.messages.length - 1]
        const pending = item.pending || item.messages.some((m) => m.pending)
        return (
          <button type="button" className="card chat-row" key={item.id} onClick={() => setOpenId(item.id)}>
            <span className="avatar" style={{ background: item.contact.color }}>
              {initials(item.contact.name)}
            </span>
            <span className="chat-row__body">
              <span className="post__name">{item.contact.name}</span>
              <span className="muted small">
                {last ? `${last.sender === 'me' ? 'You: ' : ''}${last.text}` : 'No messages yet'}
              </span>
            </span>
            {pending ? <span className="pill pill--pending">queued</span> : null}
          </button>
        )
      })}
    </section>
  )
}
