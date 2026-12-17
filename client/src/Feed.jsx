import { useState } from 'react'
import { addPost, addComment, togglePostLike, ME_ID } from './store.js'
import { timeAgo, initials } from './util.js'

function Avatar({ person, size = 40 }) {
  return (
    <span className="avatar" style={{ background: person.color || '#7c5cff', width: size, height: size }}>
      {initials(person.name)}
    </span>
  )
}

function Post({ post, profile }) {
  const [showComments, setShowComments] = useState(false)
  const [comment, setComment] = useState('')
  const liked = post.likes.includes(profile.id || ME_ID)
  const videoSrc = post.localPreview || post.video

  const submitComment = (event) => {
    event.preventDefault()
    if (!comment.trim()) return
    addComment(post.id, comment)
    setComment('')
    setShowComments(true)
  }

  return (
    <article className="card post">
      <header className="post__head">
        <Avatar person={post.author} />
        <div>
          <p className="post__name">
            {post.author.name} <span className="muted">@{post.author.handle}</span>
          </p>
          <p className="muted small">
            {timeAgo(post.ts)}
            {post.pending ? <span className="pill pill--pending">saved on phone</span> : null}
          </p>
        </div>
      </header>

      {post.text ? <p className="post__text">{post.text}</p> : null}
      {post.image ? <img className="post__image" src={post.image} alt="" loading="lazy" /> : null}
      {videoSrc ? (
        <video
          className="post__video"
          src={videoSrc}
          controls
          playsInline
          preload="metadata"
          aria-label={post.videoName ? `Video: ${post.videoName}` : 'Video post'}
        />
      ) : null}
      {post.videoName ? (
        <p className="muted small">
          🎥 {post.videoName}
          {post.pending ? ' — queued, uploads when data returns' : ''}
        </p>
      ) : null}

      <div className="post__actions">
        <button
          type="button"
          className={`btn btn--ghost ${liked ? 'is-active' : ''}`}
          aria-pressed={liked}
          aria-label={liked ? 'Unlike post' : 'Like post'}
          onClick={() => togglePostLike(post.id)}
        >
          {liked ? '♥' : '♡'} {post.likes.length}
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          aria-expanded={showComments}
          onClick={() => setShowComments((open) => !open)}
        >
          💬 {(post.comments || []).length} {showComments ? 'Hide' : 'Comment'}
        </button>
      </div>

      {showComments ? (
        <div className="comments">
          {(post.comments || []).map((c) => (
            <div className="comment" key={c.id}>
              <Avatar person={c.author} size={28} />
              <p>
                <strong>{c.author.name}</strong> {c.text}
                <span className="muted small">
                  {' '}
                  {timeAgo(c.ts)}
                  {c.pending ? ' · saved on phone' : ''}
                </span>
              </p>
            </div>
          ))}
          <form className="comment-form" onSubmit={submitComment}>
            <input
              aria-label="Write a comment"
              placeholder="Write a comment…"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              maxLength={300}
            />
            <button type="submit" className="btn btn--primary btn--small">
              Send
            </button>
          </form>
        </div>
      ) : null}
      <p className="sr-only">{profile.name} viewing feed</p>
    </article>
  )
}

export default function Feed({ state }) {
  const [text, setText] = useState('')
  const [image, setImage] = useState('')
  const [videoLink, setVideoLink] = useState('')
  const [videoFile, setVideoFile] = useState(null)
  const [error, setError] = useState('')

  const publish = (event) => {
    event.preventDefault()
    setError('')
    const result = addPost({ text, image, video: videoLink, videoFile })
    if (result.error) {
      setError(result.error)
      return
    }
    setText('')
    setImage('')
    setVideoLink('')
    setVideoFile(null)
    event.target.reset()
  }

  return (
    <section className="stack" aria-label="Feed">
      <form className="card composer" onSubmit={publish}>
        <label className="sr-only" htmlFor="post-text">
          New post
        </label>
        <textarea
          id="post-text"
          placeholder={`What's new, ${state.profile.name.split(' ')[0]}?`}
          value={text}
          maxLength={500}
          onChange={(event) => setText(event.target.value)}
          rows={2}
        />
        <label className="sr-only" htmlFor="post-image">
          Image link
        </label>
        <input
          id="post-image"
          placeholder="Image link (optional, e.g. /reels/r1.jpg)"
          value={image}
          onChange={(event) => setImage(event.target.value)}
        />
        <label className="sr-only" htmlFor="post-video">
          Video link
        </label>
        <input
          id="post-video"
          placeholder="Video link (optional, e.g. https://…/clip.mp4)"
          value={videoLink}
          onChange={(event) => setVideoLink(event.target.value)}
        />
        <div className="composer__video">
          <label htmlFor="post-video-file" className="btn btn--ghost btn--small file-pick">
            🎥 {videoFile ? 'Change video' : 'Add video from phone'}
          </label>
          <input
            id="post-video-file"
            className="sr-only"
            type="file"
            accept="video/*"
            onChange={(event) => {
              const file = event.target.files?.[0] || null
              setVideoFile(file)
              if (file) setVideoLink('')
            }}
          />
          {videoFile ? (
            <>
              <span className="muted small file-name">{videoFile.name}</span>
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={() => {
                  setVideoFile(null)
                  event.currentTarget.form?.reset()
                }}
              >
                Remove video
              </button>
            </>
          ) : null}
        </div>
        {error ? (
          <p className="banner banner--error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="composer__foot">
          <span className="muted small">
            {state.online
              ? 'Posts are shared with everyone on STUG'
              : 'Saved on this phone, uploads when data returns'}
          </span>
          <button type="submit" className="btn btn--primary">
            Post
          </button>
        </div>
      </form>

      {state.posts.length === 0 ? (
        <p className="card empty">
          No saved posts yet. Connect once so STUG can download your feed to this phone.
        </p>
      ) : null}

      {state.posts.map((post) => (
        <Post key={post.id} post={post} profile={state.profile} />
      ))}
    </section>
  )
}
