import { toggleReelLike, getMeId } from './store.js'
import { timeAgo, initials } from './util.js'

export default function Reels({ state }) {
  return (
    <section className="reels" aria-label="Reels">
      {state.reels.length === 0 ? (
        <p className="card empty">No reels saved yet. Open STUG once with data to download them.</p>
      ) : null}

      {state.reels.map((reel) => {
        const liked = reel.likes.includes(getMeId())
        return (
          <article className="reel" key={reel.id}>
            <img src={reel.image} alt={reel.caption} loading="lazy" />
            <div className="reel__overlay">
              <div className="reel__author">
                <span className="avatar" style={{ background: reel.author.color }}>
                  {initials(reel.author.name)}
                </span>
                <div>
                  <p className="post__name">
                    {reel.author.name} <span className="muted">@{reel.author.handle}</span>
                  </p>
                  <p className="muted small">{timeAgo(reel.ts)}</p>
                </div>
              </div>
              <p className="reel__caption">{reel.caption}</p>
              <button
                type="button"
                className={`btn ${liked ? 'btn--primary' : 'btn--ghost'}`}
                aria-pressed={liked}
                onClick={() => toggleReelLike(reel.id)}
              >
                {liked ? '♥' : '♡'} {reel.likes.length} likes
              </button>
            </div>
          </article>
        )
      })}
    </section>
  )
}
