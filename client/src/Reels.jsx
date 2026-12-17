import { useEffect, useMemo, useRef, useState } from 'react'
import { toggleReelLike, togglePostLike, addPost, getMeId } from './store.js'
import { timeAgo, initials } from './util.js'

export default function Reels({ state }) {
  const feedRef = useRef(null)
  const [active, setActive] = useState(0)
  const [muted, setMuted] = useState(true)
  const [paused, setPaused] = useState(false)
  const [forcePlay, setForcePlay] = useState(false)
  const [caption, setCaption] = useState('')
  const [file, setFile] = useState(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const fileRef = useRef(null)

  const reduced = Boolean(state.prefs?.reducedData)
  const autoplay = state.prefs?.autoplay !== false && !reduced

  const items = useMemo(() => {
    const videoPosts = (state.posts || [])
      .filter((post) => post.video || post.localPreview)
      .map((post) => ({
        kind: 'post',
        id: `post:${post.id}`,
        rawId: post.id,
        video: post.localPreview || post.video,
        poster: post.image || '',
        caption: post.text || post.videoName || 'Video post',
        author: post.author,
        likes: Array.isArray(post.likes) ? post.likes : [],
        ts: post.ts,
        pending: Boolean(post.pending)
      }))
    const reels = (state.reels || []).map((reel) => ({
      kind: 'reel',
      id: `reel:${reel.id}`,
      rawId: reel.id,
      video: reel.video || reel.image,
      poster: reel.image || '',
      caption: reel.caption || '',
      author: reel.author,
      likes: Array.isArray(reel.likes) ? reel.likes : [],
      ts: reel.ts
    }))
    return [...videoPosts, ...reels]
  }, [state.posts, state.reels])

  // Watch which full-screen card is mostly in view and make it the active one.
  useEffect(() => {
    const root = feedRef.current
    if (!root) return
    const cards = Array.from(root.querySelectorAll('[data-reel-index]'))
    if (!cards.length) return
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting || entry.intersectionRatio < 0.6) return
          const index = Number(entry.target.getAttribute('data-reel-index'))
          if (Number.isNaN(index)) return
          setActive((current) => {
            if (current !== index) {
              setPaused(false)
              setForcePlay(false)
            }
            return index
          })
        })
      },
      { root, threshold: [0, 0.6, 0.9] }
    )
    cards.forEach((card) => observer.observe(card))
    return () => observer.disconnect()
  }, [items.length])

  useEffect(() => {
    if (active > items.length - 1) setActive(0)
  }, [active, items.length])

  // Auto-play the active vertical video, pause the rest.
  useEffect(() => {
    const root = feedRef.current
    if (!root) return
    const videos = Array.from(root.querySelectorAll('video'))
    videos.forEach((video, index) => {
      video.muted = muted
      const shouldPlay = index === active && (autoplay || forcePlay) && !paused
      if (shouldPlay) {
        const attempt = video.play()
        if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {})
      } else {
        video.pause()
      }
    })
  }, [active, autoplay, forcePlay, paused, muted, items.length])

  const submit = (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!file) {
      setError('Choose a video first')
      return
    }
    const result = addPost({ text: caption, videoFile: file })
    if (result?.error) {
      setError(result.error)
      return
    }
    setCaption('')
    setFile(null)
    if (fileRef.current) fileRef.current.value = ''
    setActive(0)
    feedRef.current?.scrollTo({ top: 0 })
    setNotice('Video posted — it is playing at the top of Reels and in your Feed.')
    setTimeout(() => setNotice(''), 4000)
  }

  const togglePlay = () => {
    if (autoplay && !paused) {
      setPaused(true)
      return
    }
    if (!autoplay) setForcePlay(true)
    setPaused(false)
  }

  const activePlaying = (autoplay || forcePlay) && !paused

  const likeItem = (item) => {
    if (item.kind === 'reel') toggleReelLike(item.rawId)
    else togglePostLike(item.rawId)
  }

  return (
    <section className="reels-wrap stack" aria-label="Reels">
      <form className="card reels-composer" onSubmit={submit}>
        <div className="reels-composer__head">
          <h2 className="h2">Post a vertical video</h2>
          <span className="muted small">{reduced ? 'Reduced data: videos will not auto-play' : 'Auto-plays in a TikTok-style feed'}</span>
        </div>
        <div className="reels-composer__row">
          <input
            id="reel-caption"
            aria-label="Reel caption"
            placeholder="Write a caption…"
            value={caption}
            maxLength={280}
            onChange={(event) => setCaption(event.target.value)}
          />
          <label className="btn btn--ghost btn--small file-pick">
            ＋ Video
            <input
              ref={fileRef}
              id="reel-file"
              type="file"
              accept="video/*"
              className="sr-only"
              onChange={(event) => {
                setFile(event.target.files?.[0] || null)
                setError('')
              }}
            />
          </label>
          <button type="submit" className="btn btn--primary btn--small">
            Post video
          </button>
        </div>
        {file ? <p className="muted small">Selected: {file.name}</p> : null}
        {error ? (
          <p className="banner banner--error" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="muted small" role="status">
            {notice}
          </p>
        ) : null}
      </form>

      {items.length === 0 ? (
        <p className="card empty">No videos saved yet. Open STUG once with data or upload a video above.</p>
      ) : (
        <div className="reels-feed" ref={feedRef} aria-label="Vertical video feed">
          {items.map((item, index) => {
            const liked = item.likes.includes(getMeId())
            const showPlay = index === active && !activePlaying
            const author = item.author || { name: 'STUG', handle: 'stug', color: '#7c5cff' }
            return (
              <article
                className={`reel-card ${index === active ? 'is-active' : ''}`}
                key={item.id}
                data-reel-index={index}
                aria-label={`${item.caption} by ${author.name}`}
              >
                <video
                  className="reel-video"
                  src={item.video}
                  poster={item.poster || undefined}
                  muted={muted}
                  loop
                  playsInline
                  autoPlay={autoplay && index === active}
                  preload={reduced ? 'none' : 'metadata'}
                  onClick={togglePlay}
                />
                {showPlay ? (
                  <button type="button" className="reel-play" onClick={togglePlay} aria-label="Play reels">
                    ▶ Tap to play
                  </button>
                ) : null}

                <div className="reel-top">
                  <span className="reel-badge">For you</span>
                  {item.pending ? <span className="pill pill--pending">waiting for data</span> : null}
                </div>

                <div className="reel-overlay">
                  <div className="reel__author">
                    <span className="avatar" style={{ background: author.color }}>
                      {initials(author.name)}
                    </span>
                    <div>
                      <p className="post__name">
                        {author.name} <span className="muted">@{author.handle}</span>
                      </p>
                      <p className="muted small">{timeAgo(item.ts)}</p>
                    </div>
                  </div>
                  <p className="reel-caption">{item.caption}</p>
                </div>

                <div className="reel-rail">
                  <button
                    type="button"
                    className={`reel-action reel-action--like ${liked ? 'is-liked' : ''}`}
                    aria-pressed={liked}
                    aria-label={`${liked ? 'Unlike' : 'Like'} video`}
                    onClick={() => likeItem(item)}
                  >
                    <span aria-hidden="true">{liked ? '♥' : '♡'}</span>
                    <span className="reel-action__label">{item.likes.length}</span>
                  </button>
                  <button
                    type="button"
                    className="reel-action"
                    aria-label={muted ? 'Unmute reels' : 'Mute reels'}
                    onClick={() => setMuted((value) => !value)}
                  >
                    <span aria-hidden="true">{muted ? '🔇' : '🔊'}</span>
                    <span className="reel-action__label">{muted ? 'Muted' : 'Sound'}</span>
                  </button>
                  <button
                    type="button"
                    className="reel-action"
                    aria-label={paused ? 'Play video' : 'Pause video'}
                    onClick={togglePlay}
                  >
                    <span aria-hidden="true">{paused || !activePlaying ? '▶' : '⏸'}</span>
                    <span className="reel-action__label">{paused || !activePlaying ? 'Play' : 'Pause'}</span>
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
