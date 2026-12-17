import { useState } from 'react'
import { updateProfile, sync, signOut } from './store.js'
import { timeAgo, initials } from './util.js'

const COLORS = ['#22d3a6', '#6c5ce7', '#e84393', '#0984e3', '#f0932b', '#d63031']

export default function Profile({ state, installPrompt }) {
  const [form, setForm] = useState(state.profile)
  const [notice, setNotice] = useState('')
  const [shareMsg, setShareMsg] = useState('')

  const save = (event) => {
    event.preventDefault()
    const result = updateProfile(form)
    setNotice(result.error || 'Profile saved on this phone — syncs when data returns')
    setTimeout(() => setNotice(''), 2500)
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
    <section className="stack" aria-label="Profile">
      <form className="card stack" onSubmit={save}>
        <div className="profile-head">
          <span className="avatar avatar--lg" style={{ background: state.profile.color }}>
            {initials(state.profile.name)}
          </span>
          <div>
            <p className="post__name">{state.profile.name}</p>
            <p className="muted small">@{state.profile.handle}</p>
          </div>
        </div>

        <label htmlFor="profile-name">Name</label>
        <input
          id="profile-name"
          value={form.name}
          maxLength={40}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
        />
        <label htmlFor="profile-handle">Username</label>
        <input
          id="profile-handle"
          value={form.handle}
          maxLength={31}
          onChange={(event) => setForm({ ...form, handle: event.target.value })}
        />
        <label htmlFor="profile-bio">Bio</label>
        <textarea
          id="profile-bio"
          value={form.bio}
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
        <button type="submit" className="btn btn--primary">
          Save profile
        </button>
        {notice ? <p className="muted small">{notice}</p> : null}
      </form>

      <div className="card stack">
        <h2 className="h2">Account</h2>
        <p className="muted small">
          Signed in as <strong>@{state.auth?.user?.handle || state.profile.handle}</strong>. STUG remembers this
          sign-in on this phone, so you can keep reading offline.
        </p>
        <button type="button" className="btn btn--ghost" onClick={() => signOut()}>
          Sign out
        </button>
      </div>

      <div className="card stack">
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
          <li>{state.lastSync ? `Last synced ${timeAgo(state.lastSync)}` : 'Never synced on this phone yet'}</li>
        </ul>
        <button type="button" className="btn btn--primary" onClick={() => sync()} disabled={!state.online || state.syncing}>
          {state.syncing ? 'Syncing…' : 'Sync now'}
        </button>
        {!state.online ? <p className="muted small">You are offline. Queued changes upload as soon as data returns.</p> : null}
      </div>

      <div className="card stack">
        <h2 className="h2">Install &amp; share STUG</h2>
        <p className="muted small">
          Install STUG once — after that it opens with no data at all. Share the link with a friend on WhatsApp, ShareIt,
          Xender or Bluetooth; a single download on their side is enough.
        </p>
        <button type="button" className="btn btn--primary" onClick={install}>
          Install STUG
        </button>
        <button type="button" className="btn btn--ghost" onClick={share}>
          Share STUG with a friend
        </button>
        {shareMsg ? <p className="muted small">{shareMsg}</p> : null}
        <p className="muted small">
          APK file: this app installs straight from the browser as a PWA. To turn it into an .apk for ShareIt, paste the
          STUG link into PWABuilder.com — the APK cannot be generated inside this environment.
        </p>
      </div>
    </section>
  )
}
