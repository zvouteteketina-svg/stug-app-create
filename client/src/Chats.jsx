import { useState } from 'react'
import { sendMessage, addChat, lookupByPhone, addChatByPhone, sendPhoneInvite } from './store.js'
import { timeAgo, initials } from './util.js'

export default function Chats({ state }) {
  const [openId, setOpenId] = useState(null)
  const [draft, setDraft] = useState('')
  const [personName, setPersonName] = useState('')
  const [personHandle, setPersonHandle] = useState('')
  const [addError, setAddError] = useState('')
  const [addNotice, setAddNotice] = useState('')

  const [phoneNumber, setPhoneNumber] = useState('')
  const [phoneBusy, setPhoneBusy] = useState(false)
  const [phoneError, setPhoneError] = useState('')
  const [phoneNotice, setPhoneNotice] = useState('')
  const [matches, setMatches] = useState([])
  const [searchedNumber, setSearchedNumber] = useState('')
  const [inviteLink, setInviteLink] = useState('')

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
            <p className="muted small">
              @{chat.contact.handle}
              {chat.contact.phone ? ` · ${chat.contact.phone}` : ''}
            </p>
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

  const runLookup = async (raw) => {
    const value = String(raw || '').trim()
    setPhoneError('')
    setPhoneNotice('')
    setInviteLink('')
    setPhoneBusy(true)
    try {
      const result = await lookupByPhone(value)
      if (result.error) {
        setPhoneError(result.error)
        setMatches([])
        setSearchedNumber('')
        return
      }
      const found = Array.isArray(result.matches) ? result.matches : []
      setMatches(found)
      setSearchedNumber(result.number || value)
      if (found.length === 0) {
        setPhoneNotice(
          result.offline
            ? `Offline — no saved STUG matches for ${result.number || value}. Send an invite when you have data.`
            : `No STUG account found for ${result.number || value} yet. Send them an invite below.`
        )
      } else if (result.offline) {
        setPhoneNotice(`Offline — showing saved matches for ${result.number || value}.`)
      }
    } finally {
      setPhoneBusy(false)
    }
  }

  const searchByPhone = (event) => {
    event.preventDefault()
    runLookup(phoneNumber)
  }

  const pickContact = async () => {
    setPhoneError('')
    setPhoneNotice('')
    if (!navigator.contacts || typeof navigator.contacts.select !== 'function') {
      setPhoneError('This browser cannot open phone contacts. Type the phone number above instead.')
      return
    }
    try {
      const picked = await navigator.contacts.select(['name', 'tel'], { multiple: false })
      const contact = picked && picked[0]
      const rawTel = contact && contact.tel
      const number = Array.isArray(rawTel) ? rawTel[0] : rawTel
      if (!number) {
        setPhoneError('That contact has no phone number saved. Try another contact.')
        return
      }
      setPhoneNumber(String(number))
      await runLookup(number)
    } catch (error) {
      // The person closing the contact picker is not an error.
      if (error && error.name !== 'AbortError') {
        setPhoneError('Could not open phone contacts. Type the phone number above instead.')
      }
    }
  }

  const addMatch = (person) => {
    setPhoneError('')
    setPhoneNotice('')
    const number = person.phone || searchedNumber || phoneNumber
    const result = addChatByPhone({ phone: number, person })
    if (result.error) {
      setPhoneError(result.error)
      return
    }
    setPhoneNotice(
      result.existing
        ? `${person.name} is already in your chats`
        : state.online
          ? `Added ${person.name} to your chats`
          : `Added ${person.name} on this phone — syncs when data returns`
    )
  }

  const inviteByPhone = async () => {
    const number = searchedNumber || phoneNumber
    setPhoneBusy(true)
    setPhoneError('')
    setPhoneNotice('')
    try {
      const result = await sendPhoneInvite(number)
      if (result.inviteLink) setInviteLink(result.inviteLink)
      if (result.error) {
        setPhoneError(result.error)
        return
      }
      if (result.alreadyOnStug && result.person) {
        setMatches([result.person])
        setPhoneNotice(result.message || `${result.person.name} is already on STUG — add them above.`)
        return
      }
      if (result.sent) {
        setPhoneNotice(result.message || `Invite SMS sent to ${number}.`)
      } else {
        setPhoneNotice(result.message || 'Invite link ready. Copy it to send on WhatsApp, ShareIt or Xender.')
      }
    } finally {
      setPhoneBusy(false)
    }
  }

  const copyInviteLink = async () => {
    if (!inviteLink) return
    try {
      await navigator.clipboard.writeText(inviteLink)
      setPhoneNotice('Invite link copied — paste it in WhatsApp, ShareIt or Xender.')
    } catch {
      setPhoneNotice(`Invite link ready: ${inviteLink}`)
    }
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

      <form className="card stack phone-add" onSubmit={searchByPhone} aria-label="Add someone by phone number">
        <h2 className="h2">Add people from your phone</h2>
        <p className="muted small">
          Find people on STUG by phone number, or open your phone contacts. Their number is only shown when they allow it.
        </p>
        <div className="add-person__row">
          <div>
            <label className="sr-only" htmlFor="phone-number">
              Phone number
            </label>
            <input
              id="phone-number"
              type="tel"
              inputMode="tel"
              placeholder="e.g. +263 77 123 4501"
              value={phoneNumber}
              maxLength={40}
              onChange={(event) => setPhoneNumber(event.target.value)}
            />
          </div>
          <button type="submit" className="btn btn--primary" disabled={phoneBusy}>
            {phoneBusy ? 'Checking…' : 'Find by number'}
          </button>
          <button type="button" className="btn btn--ghost" onClick={pickContact} disabled={phoneBusy}>
            Choose from contacts
          </button>
        </div>
        {phoneError ? (
          <p className="banner banner--error" role="alert">
            {phoneError}
          </p>
        ) : null}
        {phoneNotice ? (
          <p className="muted small" role="status">
            {phoneNotice}
          </p>
        ) : null}
        {matches.length ? (
          <div className="phone-matches" aria-label="Phone number matches">
            {matches.map((person) => (
              <div className="phone-match card" key={`${person.handle}-${person.phone || ''}`}>
                <span className="avatar" style={{ background: person.color || '#7c5cff' }}>
                  {initials(person.name)}
                </span>
                <div className="phone-match__info">
                  <p className="post__name">{person.name}</p>
                  <p className="muted small">
                    @{person.handle}
                    {person.phone ? ` · ${person.phone}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn--primary btn--small"
                  aria-label={`Add ${person.name} to chats`}
                  onClick={() => addMatch(person)}
                >
                  Add
                </button>
              </div>
            ))}
          </div>
        ) : null}
        {searchedNumber && matches.length === 0 ? (
          <div className="stack stack--tight">
            <button type="button" className="btn btn--ghost" onClick={inviteByPhone} disabled={phoneBusy}>
              Invite by phone
            </button>
          </div>
        ) : null}
        {inviteLink ? (
          <div className="invite-box card stack stack--tight">
            <p className="small">Your STUG invite link:</p>
            <p className="invite-link" data-testid="invite-link">
              {inviteLink}
            </p>
            <button type="button" className="btn btn--primary btn--small" onClick={copyInviteLink}>
              Copy invite link
            </button>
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
