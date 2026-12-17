import { useState } from 'react'
import { signIn, signUp } from './store.js'

export default function Auth({ state }) {
  const [mode, setMode] = useState('signin')
  const [name, setName] = useState('')
  const [handle, setHandle] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const isSignUp = mode === 'signup'

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!state.online) {
      setError('You need data to sign in the first time. After that, STUG remembers you offline.')
      return
    }
    if (!handle.trim() || !password) {
      setError(isSignUp ? 'Fill in your name, username and password' : 'Enter your username and password')
      return
    }
    if (isSignUp && !name.trim()) {
      setError('Please enter your name')
      return
    }
    setBusy(true)
    try {
      if (isSignUp) {
        await signUp({ name, handle, password, phone })
      } else {
        await signIn({ handle, password })
      }
    } catch (err) {
      if (err.status === 401) setError('Wrong username or password')
      else if (err.status === 409) setError(err.message || 'That username or phone number is already taken')
      else if (!err.status || err.offline) setError('No connection — connect once to sign in or create an account.')
      else setError(err.message || 'Could not sign in')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stack" aria-label="Sign in to STUG">
      <div className="card stack auth-card">
        <div className="profile-head">
          <span className="avatar avatar--lg auth-mark" aria-hidden="true">
            S
          </span>
          <div>
            <h2 className="h2">Welcome to STUG</h2>
            <p className="muted small">Sign in once, then STUG opens even with no data.</p>
          </div>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Account">
          <button
            type="button"
            role="tab"
            aria-selected={!isSignUp}
            className={`btn ${!isSignUp ? 'btn--primary' : 'btn--ghost'}`}
            onClick={() => {
              setMode('signin')
              setError('')
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isSignUp}
            className={`btn ${isSignUp ? 'btn--primary' : 'btn--ghost'}`}
            onClick={() => {
              setMode('signup')
              setError('')
            }}
          >
            Create account
          </button>
        </div>

        {state.authNotice ? <p className="banner banner--error">{state.authNotice}</p> : null}

        {!state.online ? (
          <p className="banner banner--offline">
            No data right now — connect once to sign in or create an account. STUG stays signed in offline after that.
          </p>
        ) : null}

        <form className="stack auth-form" onSubmit={submit}>
          {isSignUp ? (
            <>
              <label htmlFor="auth-name">Name</label>
              <input
                id="auth-name"
                value={name}
                maxLength={40}
                autoComplete="name"
                placeholder="Your name"
                onChange={(event) => setName(event.target.value)}
              />
              <label htmlFor="auth-phone">Phone number (optional)</label>
              <input
                id="auth-phone"
                type="tel"
                value={phone}
                maxLength={40}
                autoComplete="tel"
                placeholder="+263 77 123 4567"
                onChange={(event) => setPhone(event.target.value)}
              />
              <p className="muted small">Add a phone number so friends can find you on STUG and add you to chats.</p>
            </>
          ) : null}
          <label htmlFor="auth-handle">Username</label>
          <input
            id="auth-handle"
            value={handle}
            maxLength={30}
            autoComplete="username"
            placeholder="@username"
            onChange={(event) => setHandle(event.target.value)}
          />
          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            value={password}
            maxLength={100}
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            placeholder={isSignUp ? 'At least 4 characters' : 'Your password'}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error ? (
            <p className="banner banner--error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="btn btn--primary" disabled={busy || !state.online}>
            {busy ? 'Please wait…' : isSignUp ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <p className="muted small">
          {isSignUp
            ? 'Your account is saved on the server. STUG remembers this sign-in on your phone so it opens offline too.'
            : 'New to STUG? Tap Create account above. Your sign-in is remembered on this phone.'}
        </p>
      </div>
    </section>
  )
}
