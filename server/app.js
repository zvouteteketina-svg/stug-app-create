import express from 'express'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadStore, saveStore, nextId } from './store.js'
import { ensureSeed } from './seed.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST_DIR = path.join(__dirname, '..', 'dist')

const REPLIES = [
  'Sharp! Got it 👍',
  'Okay I see it. Works even with no data, nice',
  'Will reply properly when I get bundles 😅',
  'Sent it to the group already 🔥',
  'Nice one. Saving this for later'
]

const clean = (value, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

const cleanAuthor = (author) => {
  const a = author && typeof author === 'object' ? author : {}
  return {
    id: clean(a.id, 40) || 'guest',
    name: clean(a.name, 40) || 'Guest',
    handle: clean(a.handle, 30) || 'guest',
    color: clean(a.color, 24) || '#7c5cff'
  }
}

const cleanImage = (value) => {
  const image = clean(value, 1200)
  if (!image) return ''
  if (image.startsWith('/') || /^https?:\/\//i.test(image) || image.startsWith('data:image/')) return image
  return ''
}

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '512kb' }))

  ensureSeed()

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, service: 'stug', ts: Date.now() })
  })

  app.get('/api/bootstrap', (req, res) => {
    const store = loadStore()
    res.json({
      posts: store.posts,
      reels: store.reels,
      chats: store.chats,
      serverTime: Date.now()
    })
  })

  app.post('/api/posts', (req, res) => {
    const text = clean(req.body?.text, 500)
    const image = cleanImage(req.body?.image)
    if (!text && !image) return res.status(400).json({ error: 'Post needs text or an image' })
    const store = loadStore()
    // Posts composed offline arrive with the likes/comments made on the device.
    const likes = Array.isArray(req.body?.likes)
      ? req.body.likes.map((u) => clean(u, 40)).filter(Boolean).slice(0, 100)
      : []
    const comments = Array.isArray(req.body?.comments)
      ? req.body.comments
          .slice(0, 50)
          .map((c) => ({
            id: nextId('comment'),
            author: cleanAuthor(c?.author),
            text: clean(c?.text, 300),
            ts: Number(c?.ts) || Date.now()
          }))
          .filter((c) => c.text)
      : []
    const post = {
      id: nextId('post'),
      author: cleanAuthor(req.body?.author),
      text,
      image,
      likes,
      comments,
      ts: Date.now()
    }
    store.posts.unshift(post)
    saveStore()
    res.status(201).json({ post })
  })

  app.post('/api/posts/:id/like', (req, res) => {
    const userId = clean(req.body?.userId, 40) || 'guest'
    const store = loadStore()
    const post = store.posts.find((p) => p.id === req.params.id)
    if (!post) return res.status(404).json({ error: 'Post not found' })
    post.likes = Array.isArray(post.likes) ? post.likes : []
    const index = post.likes.indexOf(userId)
    if (index >= 0) post.likes.splice(index, 1)
    else post.likes.push(userId)
    saveStore()
    res.json({ post })
  })

  app.post('/api/posts/:id/comments', (req, res) => {
    const text = clean(req.body?.text, 300)
    if (!text) return res.status(400).json({ error: 'Comment text required' })
    const store = loadStore()
    const post = store.posts.find((p) => p.id === req.params.id)
    if (!post) return res.status(404).json({ error: 'Post not found' })
    const comment = { id: nextId('comment'), author: cleanAuthor(req.body?.author), text, ts: Date.now() }
    post.comments = Array.isArray(post.comments) ? post.comments : []
    post.comments.push(comment)
    saveStore()
    res.status(201).json({ post, comment })
  })

  app.post('/api/reels/:id/like', (req, res) => {
    const userId = clean(req.body?.userId, 40) || 'guest'
    const store = loadStore()
    const reel = store.reels.find((r) => r.id === req.params.id)
    if (!reel) return res.status(404).json({ error: 'Reel not found' })
    reel.likes = Array.isArray(reel.likes) ? reel.likes : []
    const index = reel.likes.indexOf(userId)
    if (index >= 0) reel.likes.splice(index, 1)
    else reel.likes.push(userId)
    saveStore()
    res.json({ reel })
  })

  app.post('/api/chats/:id/messages', (req, res) => {
    const text = clean(req.body?.text, 600)
    if (!text) return res.status(400).json({ error: 'Message text required' })
    const store = loadStore()
    const chat = store.chats.find((c) => c.id === req.params.id)
    if (!chat) return res.status(404).json({ error: 'Chat not found' })
    chat.messages = Array.isArray(chat.messages) ? chat.messages : []
    const mine = { id: nextId('message'), sender: 'me', text, ts: Date.now() }
    chat.messages.push(mine)
    // Local, deterministic auto-reply so the demo conversation feels alive.
    // No external service or AI provider is involved.
    const reply = {
      id: nextId('message'),
      sender: 'them',
      text: REPLIES[chat.messages.length % REPLIES.length],
      ts: Date.now() + 400
    }
    chat.messages.push(reply)
    saveStore()
    res.status(201).json({ chat, message: mine })
  })

  app.get('/api/sync', (req, res) => {
    const store = loadStore()
    res.json({ posts: store.posts, reels: store.reels, chats: store.chats, serverTime: Date.now() })
  })

  if (fs.existsSync(DIST_DIR)) {
    app.use(
      express.static(DIST_DIR, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache')
          if (filePath.endsWith('manifest.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json')
        }
      })
    )
  }

  app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown endpoint' }))

  // Single-page-app fallback (middleware form works on Express 4 and 5).
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next()
    const indexFile = path.join(DIST_DIR, 'index.html')
    if (!fs.existsSync(indexFile)) {
      return res.status(503).type('text/plain').send('Client build missing. Run "npm run build" first.')
    }
    res.sendFile(indexFile)
  })

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('[stug] request error:', err.message)
    res.status(500).json({ error: 'Server error' })
  })

  return app
}
