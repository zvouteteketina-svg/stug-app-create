import { useState } from 'react'
import { updateProfile, updatePrefs, clearBotHistory, sync, signOut } from './store.js'
import { timeAgo, initials } from './util.js'

const COLORS = ['#22d3a6', '#6c5ce7', '#e84393', '#0984e3', '#f0932b', '#d63031']

function Toggle({ label, checked, onChange, hint }) {
  return (
    <div className="setting-row">
      <div>
        <p className="setting-title">{label}</p>
        {hint ? <p className="muted small">{hint}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`switch ${checked ? 'is-on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="switch__knob" aria-hidden="true" />
        <span className="sr-only">{checked ? 'On' : 'Off'}</span>
      </button>
    </div>
  )
}

export default function Settings({ state, installPrompt }) {
  const [form, setForm] = useState(state.profile)
  const [notice, setNotice] = useState('')
  const [shareMsg, setShareMsg] = useState('')
  const prefs = state.prefs || {}

  const save = (event) => {
    event.preventDefault()
    const result = updateProfile(form)
    if (result.error) {
      setNotice(result.error)
      return
    }
    setNotice('Profile and phone saved on this phone — syncs when data returns')
    setTimeout(() => setNotice(''), 3000)
  }

  const privacyPhone = (value) => {
    const result = updateProfile({ ...state.profile, phone: state.profile.phone || '', phoneDiscoverable: value })
    if (result.error) setNotice(result.error)
    return result
  }

  const toggleNotifications = async (key, value) => {
    updatePrefs({ [key]: value })
    if (key === 'notifyMessages' && value && typeof Notification !== 'undefined') {
      try {
        if (Notification.permission === 'default') await Notification.requestPermission()
        if (Notification.permission === 'granted') {
          new Notification('STUG notifications on', { body: 'STUG will alert you about new messages while it is open.' })
          setShareMsg('Browser notifications are allowed for STUG.')
        } else {
          setShareMsg('Notifications are blocked in your browser settings, but your STUG preference is saved.')
        }
      } catch {
        setShareMsg('Browser notifications are not available here, but your preference is saved.')
      }
    }
  }

  const install = async () => {
    if (!installPrompt) {
      setShareMsg('Open this app in Chrome, then use the browser menu → "Add to Home screen" / Install app.')
      return
    }
    installPrompt.prompt()
    const result = await installPrompt.userChoice.catch(() => null)
    setShareMsg(result?.outcome === 'accepted' ? 'STUG installed on this phone' : 'Install dismissed')
  }

  const share = async () => {
    const url = `${window.location.origin}/`
    const shareData = {
      title: 'STUG',
      text: 'STUG opens with no data — download it once, then read your feed offline.',
      url
    }
    if (navigator.share) {
      try {
        await navigator.share(shareData)
        setShareMsg('STUG link shared')
        return
      } catch {
        return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setShareMsg(`Link copied: ${url}`)
    } catch {
      setShareMsg(url)
    }
  }

  return (
    <section className="stack settings" aria-label="Settings">
      <div className="card stack settings-hero">
        <div className="profile-head">
          <span className="avatar avatar--lg" style={{ background: state.profile.color }}>
            {initials(state.profile.name)}
          </span>
          <div>
            <p className="post__name">{state.profile.name}</p>
            <p className="muted small">@{state.profile.handle}</p>
            {state.profile.phone ? <p className="muted small">{state.profile.phone}</p> : null}
          </div>
        </div>
      </div>

      <form className="card stack" onSubmit={save} aria-label="Profile settings">
        <h2 className="h2">Profile</h2>
        <label htmlFor="settings-name">Name</label>
        <input
          id="settings-name"
          value={form.name || ''}
          maxLength={40}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
        />
        <label htmlFor="settings-handle">Username</label>
        <input
          id="settings-handle"
          value={form.handle || ''}
          maxLength={31}
          onChange={(event) => setForm({ ...form, handle: event.target.value })}
        />
        <label htmlFor="settings-phone">Phone number</label>
        <input
          id="settings-phone"
          type="tel"
          value={form.phone || ''}
          maxLength={40}
          placeholder="+263 77 123 4567"
          autoComplete="tel"
          onChange={(event) => setForm({ ...form, phone: event.target.value })}
        />
        <p className="muted small">Friends can add you on STUG by typing this number. It is never shown on public posts.</p>
        <label htmlFor="settings-bio">Bio / About</label>
        <textarea
          id="settings-bio"
          value={form.bio || ''}
          rows={2}
          maxLength={160}
          onChange={(event) => setForm({ ...form, bio: event.target.value })}
        />
        <div className="colors" role="group" aria-label="Profile color">
          {COLORS.map((color) => (
            <button
              type="button"
              key={color}
              aria-label={`Color ${color}`}
              aria-pressed={form.color === color}
              className={`swatch ${form.color === color ? 'is-active' : ''}`}
              style={{ background: color }}
              onClick={() => setForm({ ...form, color })}
            />
          ))}
        </div>
        <button type="submit" id="settings-save" className="btn btn--primary">
          Save profile
        </button>
        {notice ? (
          <p className="muted small" role="status">
            {notice}
          </p>
        ) : null}
      </form>

      <div className="card stack" aria-label="Theme settings">
        <h2 className="h2">Theme</h2>
        <p className="muted small">Choose how STUG looks on this phone.</p>
        <div className="segmented" role="group" aria-label="Theme">
          <button
            type="button"
            id="theme-dark"
            className={`btn btn--small ${prefs.theme !== 'light' ? 'btn--primary' : 'btn--ghost'}`}
            aria-pressed={prefs.theme !== 'light'}
            onClick={() => updatePrefs({ theme: 'dark' })}
          >
            Dark
          </button>
          <button
            type="button"
            id="theme-light"
            className={`btn btn--small ${prefs.theme === 'light' ? 'btn--primary' : 'btn--ghost'}`}
            aria-pressed={prefs.theme === 'light'}
            onClick={() => updatePrefs({ theme: 'light' })}
          >
            Light
          </button>
        </div>
      </div>

      <div className="card stack" aria-label="Privacy settings">
        <h2 className="h2">Privacy</h2>
        <Toggle
          label="Show online status"
          checked={prefs.showOnline !== false}
          hint="Turn off to stop showing your online status in the app header on this phone."
          onChange={(value) => updatePrefs({ showOnline: value })}
        />
        <Toggle
          label="Discoverable by phone number"
          checked={state.profile.phoneDiscoverable !== false}
          hint="Allow people who have your phone number to find and add you on STUG."
          onChange={(value) => privacyPhone(value)}
        />
      </div>

      <div className="card stack" aria-label="Notification settings">
        <h2 className="h2">Notifications</h2>
        <Toggle
          label="Notify me about new messages"
          checked={prefs.notifyMessages !== false}
          hint="Uses browser notifications when STUG is open."
          onChange={(value) => toggleNotifications('notifyMessages', value)}
        />
        <Toggle
          label="Mention and group alerts"
          checked={Boolean(prefs.notifyMentions)}
          hint="Highlight mentions and group activity on this phone."
          onChange={(value) => updatePrefs({ notifyMentions: value })}
        />
        {shareMsg ? (
          <p className="muted small" role="status">
            {shareMsg}
          </p>
        ) : null}
      </div>

      <div className="card stack" aria-label="Videos and data settings">
        <h2 className="h2">Videos &amp; data</h2>
        <Toggle
          label="Autoplay videos"
          checked={prefs.autoplay !== false}
          hint="Vertical reels start playing automatically when they scroll into view."
          onChange={(value) => updatePrefs({ autoplay: value })}
        />
        <Toggle
          label="Reduced data mode"
          checked={Boolean(prefs.reducedData)}
          hint="Stops videos auto-playing and loads less video data. Saved posts and chats still open offline."
          onChange={(value) => updatePrefs({ reducedData: value })}
        />
      </div>

      <div className="card stack" aria-label="Saved on this phone">
        <h2 className="h2">Saved on this phone</h2>
        <ul className="facts">
          <li>
            <strong>{state.posts.length}</strong> posts cached
          </li>
          <li>
            <strong>{state.reels.length}</strong> reels cached
          </li>
          <li>
            <strong>{state.chats.length}</strong> chats cached
          </li>
          <li>
            <strong>{state.outbox.length}</strong> changes waiting to upload
          </li>
          <li>
            <strong>{messagesCount(state)}</strong> AI messages saved
          </li>
          <li>{state.lastSync ? `Last synced ${timeAgo(state.lastSync)}` : 'Never synced on this phone yet'}</li>
        </ul>
        <div className="settings-actions">
          <button
            type="button"
            className="btn btn--primary btn--small"
            onClick={() => sync()}
            disabled={!state.online || state.syncing}
          >
            {state.syncing ? 'Syncing…' : 'Sync now'}
          </button>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => clearBotHistory()}>
            Clear AI chat
          </button>
        </div>
        {!state.online ? (
          <p className="muted small">You are offline. Queued changes upload as soon as data returns.</p>
        ) : null}
      </div>

      <div className="card stack" aria-label="Install and share STUG">
        <h2 className="h2">Install &amp; share STUG</h2>
        <p className="muted small">
          Install STUG once — after that it opens with no data at all. Share the link with a friend on WhatsApp, ShareIt,
          Xender or Bluetooth; a single download on their side is enough.
        </p>
        <button type="button" className="btn btn--primary" onClick={install}>
          Install STUG
        </button>
        <div className="settings-actions">
          <button type="button" className="btn btn--ghost btn--small" onClick={share}>
            Share STUG with a friend
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={() => {
              navigator.clipboard?.writeText(`${window.location.origin}/`).then(
                () => setShareMsg(`Invite link copied: ${window.location.origin}/`),
                () => setShareMsg(`${window.location.origin}/`)
              )
            }}
          >
            Copy invite link
          </button>
        </div>
        {shareMsg ? (
          <p className="muted small" role="status">
            {shareMsg}
          </p>
        ) : null}
        <p className="muted small">
          APK file: this app installs straight from the browser as a PWA. To turn it into an .apk for ShareIt, paste the
          STUG link into PWABuilder.com — the APK cannot be generated inside this environment.
        </p>
      </div>

      <div className="card stack" aria-label="Account">
        <h2 className="h2">Account</h2>
        <p className="muted small">
          Signed in as <strong>@{state.auth?.user?.handle || state.profile.handle}</strong>. STUG remembers this
          sign-in on this phone, so you can keep reading offline.
        </p>
        <button type="button" id="settings-signout" className="btn btn--ghost" onClick={() => signOut()}>
          Sign out
        </button>
      </div>
    </section>
  )
}

function messagesCount(state) {
  return Array.isArray(state.botMessages) ? state.botMessages.length : 0
}
