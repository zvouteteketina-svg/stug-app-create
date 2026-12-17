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
  const liked = post.likes.includes(ME_ID)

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

  const publish = (event) => {
    event.preventDefault()
    if (!text.trim() && !image.trim()) return
    addPost({ text, image })
    setText('')
    setImage('')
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
        <div className="composer__foot">
          <span className="muted small">
            {state.online ? 'Posts are shared with everyone on STUG' : 'Saved on this phone, uploads when data returns'}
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
