import { useEffect, useState, useSyncExternalStore } from 'react'
import { hydrate, subscribe, getState } from './store.js'
import Feed from './Feed.jsx'
import Reels from './Reels.jsx'
import Chats from './Chats.jsx'
import Profile from './Profile.jsx'
import Auth from './Auth.jsx'

const TABS = [
  { id: 'feed', label: 'Feed' },
  { id: 'reels', label: 'Reels' },
  { id: 'chats', label: 'Chats' },
  { id: 'profile', label: 'Profile' }
]

export default function App() {
  const state = useSyncExternalStore(subscribe, getState, getState)
  const [tab, setTab] = useState('feed')
  const [installPrompt, setInstallPrompt] = useState(null)
  const signedIn = Boolean(state.auth && state.auth.token)

  useEffect(() => {
    hydrate()
  }, [])

  useEffect(() => {
    const handler = (event) => {
      event.preventDefault()
      setInstallPrompt(event)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand__mark">S</span>
          <span className="brand__name">STUG</span>
        </div>
        <span className={`status ${state.online ? 'status--online' : 'status--offline'}`}>
          {state.online ? 'Online' : 'Offline'}
        </span>
      </header>

      {!state.online ? (
        <div className="banner banner--offline" role="status" aria-live="polite">
          <strong>Offline Mode - Showing saved posts</strong>
          <span>
            {state.outbox.length
              ? `${state.outbox.length} change${state.outbox.length > 1 ? 's' : ''} saved on this phone — uploads when data returns.`
              : 'Everything here is saved on your phone.'}
          </span>
        </div>
      ) : null}

      {state.online && state.syncing && signedIn ? (
        <div className="banner banner--sync" role="status" aria-live="polite">
          Syncing with STUG…
        </div>
      ) : null}

      {state.online && state.outbox.length > 0 && !state.syncing && signedIn ? (
        <div className="banner banner--sync" role="status">
          {state.outbox.length} change{state.outbox.length > 1 ? 's' : ''} waiting to upload
        </div>
      ) : null}

      {state.error && signedIn ? <div className="banner banner--error">Sync problem: {state.error}</div> : null}

      <main className="content">
        {!state.hydrated ? (
          <p className="card empty">Opening STUG…</p>
        ) : !signedIn ? (
          <Auth state={state} />
        ) : tab === 'feed' ? (
          <Feed state={state} />
        ) : tab === 'reels' ? (
          <Reels state={state} />
        ) : tab === 'chats' ? (
          <Chats state={state} />
        ) : (
          <Profile state={state} installPrompt={installPrompt} />
        )}
      </main>

      {signedIn ? (
        <nav className="tabbar" aria-label="Sections">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`tab ${tab === item.id ? 'is-active' : ''}`}
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      ) : null}
    </div>
  )
}
