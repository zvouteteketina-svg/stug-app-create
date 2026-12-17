import express from 'express'
import crypto from 'node:crypto'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadStore, saveStore, nextId, UPLOADS_DIR } from './store.js'
import { ensureSeed } from './seed.js'
import { builtinReply, botSystemPrompt } from './bot.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST_DIR = path.join(__dirname, '..', 'dist')

const REPLIES = [
  'Sharp! Got it 👍',
  'Okay I see it. Works even with no data, nice',
  'Will reply properly when I get bundles 😅',
  'Sent it to the group already 🔥',
  'Nice one. Saving this for later'
]

const COLORS = ['#7c5cff', '#22d3a6', '#e84393', '#00b894', '#0984e3', '#fdcb6e', '#6c5ce7', '#ff7675']
const VIDEO_TYPES = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/ogg': '.ogv',
  'video/quicktime': '.mov',
  'video/x-matroska': '.mkv',
  'video/3gpp': '.3gp'
}

const clean = (value, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const normalizeHandle = (value) => clean(value, 30).toLowerCase().replace(/^@/, '')
const validHandle = (handle) => /^[a-z0-9_.]{2,30}$/.test(handle)

const cleanAuthor = (author) => {
  const a = author && typeof author === 'object' ? author : {}
  return {
    id: clean(a.id, 40) || 'guest',
    name: clean(a.name, 40) || 'Guest',
    handle: normalizeHandle(a.handle) || 'guest',
    color: clean(a.color, 24) || '#7c5cff'
  }
}

const cleanImage = (value) => {
  const image = clean(value, 1200)
  if (!image) return ''
  if (image.startsWith('/') || /^https?:\/\//i.test(image) || image.startsWith('data:image/')) return image
  return ''
}

const cleanVideo = (value) => {
  const video = clean(value, 1500)
  if (!video) return ''
  if (video.startsWith('/uploads/') || /^https?:\/\//i.test(video)) return video
  return ''
}

const phoneDigits = (value) => String(value || '').replace(/\D/g, '')

// Returns '' for an empty value, null for an invalid phone number, otherwise a
// normalized phone string (keeps a leading + when supplied).
const normalizePhone = (value) => {
  const raw = clean(value, 40)
  if (!raw) return ''
  const digits = raw.replace(/\D/g, '')
  if (digits.length < 7 || digits.length > 15) return null
  return raw.startsWith('+') ? `+${digits}` : digits
}

const phonesMatch = (a, b) => {
  const da = phoneDigits(a)
  const db = phoneDigits(b)
  if (!da || !db) return false
  return da === db || (da.length >= 9 && db.length >= 9 && da.slice(-9) === db.slice(-9))
}

const cleanHistory = (history) =>
  Array.isArray(history)
    ? history
        .slice(-10)
        .map((entry) => ({
          role: entry?.role === 'assistant' ? 'assistant' : 'user',
          content: clean(entry?.content, 800)
        }))
        .filter((entry) => entry.content)
    : []

const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  handle: user.handle,
  bio: user.bio || '',
  color: user.color || '#7c5cff'
})

// Own-account view: adds phone fields that are never exposed on public profiles.
const selfUser = (user) => ({
  ...publicUser(user),
  phone: user.phone || '',
  phoneDiscoverable: user.phoneDiscoverable !== false
})

const hashPassword = (password, salt) => crypto.scryptSync(password, salt, 32).toString('hex')

const verifyPassword = (password, user) => {
  try {
    const actual = Buffer.from(hashPassword(password, user.salt), 'hex')
    const expected = Buffer.from(user.passwordHash, 'hex')
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}

const tokenOf = (req) => {
  const header = req.headers.authorization || ''
  if (header.startsWith('Bearer ')) return header.slice(7).trim()
  return clean(req.headers['x-stug-token'], 120)
}

const currentUser = (req, store) => {
  const token = tokenOf(req)
  if (!token) return null
  const session = store.sessions.find((s) => s.token === token)
  if (!session) return null
  return store.users.find((u) => u.id === session.userId) || null
}

const createSession = (store, user) => {
  const session = { token: crypto.randomBytes(24).toString('hex'), userId: user.id, ts: Date.now() }
  store.sessions.push(session)
  // Keep the session list tidy.
  if (store.sessions.length > 500) store.sessions = store.sessions.slice(-500)
  return session
}

const knownPeople = (store) => {
  const seen = new Set()
  const people = []
  const add = (person) => {
    const handle = normalizeHandle(person?.handle)
    if (!handle || seen.has(handle)) return
    seen.add(handle)
    people.push({
      id: clean(person.id, 40) || `u_${handle}`,
      name: clean(person.name, 40) || `@${handle}`,
      handle,
      color: clean(person.color, 24) || '#7c5cff'
    })
  }
  store.chats.forEach((chat) => add(chat.contact))
  store.users.forEach((user) => add(publicUser(user)))
  store.posts.forEach((post) => add(post.author))
  store.reels.forEach((reel) => add(reel.author))
  return people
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
      people: knownPeople(store),
      serverTime: Date.now()
    })
  })

  app.get('/api/people', (req, res) => {
    const store = loadStore()
    res.json({ people: knownPeople(store) })
  })

  // --- phone number discovery & invites -------------------------------------

  const peopleByPhone = (store, rawNumber) => {
    const out = []
    store.users.forEach((user) => {
      if (!user.phone || user.phoneDiscoverable === false) return
      if (!phonesMatch(user.phone, rawNumber)) return
      out.push({ ...publicUser(user), phone: user.phone, source: 'registered' })
    })
    ;(store.phoneBook || []).forEach((entry) => {
      if (!entry?.phone || !phonesMatch(entry.phone, rawNumber)) return
      if (out.some((p) => p.handle && p.handle === entry.handle)) return
      out.push({
        id: entry.id,
        name: entry.name,
        handle: entry.handle,
        color: entry.color || '#7c5cff',
        phone: entry.phone,
        source: 'phone_book'
      })
    })
    return out
  }

  app.get('/api/phone/lookup', (req, res) => {
    const raw = clean(req.query.number, 40)
    const phone = normalizePhone(raw)
    if (phone === null) return res.status(400).json({ error: 'Enter a valid phone number (at least 7 digits)' })
    if (!phone) return res.status(400).json({ error: 'Phone number required' })
    const store = loadStore()
    res.json({ number: phone, people: peopleByPhone(store, phone) })
  })

  const sendInviteSms = async (to, text) => {
    const sid = process.env.TWILIO_ACCOUNT_SID
    const token = process.env.TWILIO_AUTH_TOKEN
    const from = process.env.TWILIO_FROM_NUMBER
    if (!sid || !token || !from) return { configured: false, sent: false }
    try {
      const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({ From: from, To: to, Body: text }).toString(),
        signal: AbortSignal.timeout(15000)
      })
      if (!response.ok) {
        return { configured: true, sent: false, providerStatus: response.status }
      }
      return { configured: true, sent: true }
    } catch {
      return { configured: true, sent: false }
    }
  }

  app.post('/api/invites', async (req, res) => {
    const store = loadStore()
    const user = currentUser(req, store)
    if (!user) return res.status(401).json({ error: 'Sign in required' })
    const phone = normalizePhone(req.body?.phone)
    if (phone === null || !phone) {
      return res.status(400).json({ error: 'Enter a valid phone number (at least 7 digits)' })
    }
    const publisher = store.users.find((u) => u.id === user.id)
    const name = clean(req.body?.name, 40) || publisher?.name || 'Your friend'
    const matches = peopleByPhone(store, phone)
    const already = matches.find((p) => p.source === 'registered')
    const origin = clean(req.headers.origin, 200) || clean(process.env.PUBLIC_APP_URL, 200) || 'the STUG link'
    const inviteLink = `${origin}/`
    if (already) {
      return res.json({
        found: true,
        sent: false,
        alreadyOnStug: true,
        person: already,
        inviteLink,
        message: `${already.name} is already on STUG. Found by phone number.`
      })
    }
    const text = `${name} invited you to STUG — the app that opens with no data. Open/download it once, then read posts, reels and chats offline: ${inviteLink}`
    const sms = await sendInviteSms(phone, text)
    res.json({
      found: false,
      alreadyOnStug: false,
      sent: sms.sent,
      configured: sms.configured,
      inviteLink,
      message: sms.sent
        ? `SMS invite sent to ${phone}`
        : sms.configured
          ? `Could not send the SMS right now. Copy the invite link and share it with ${phone} on WhatsApp, ShareIt or Xender.`
          : 'SMS sending is not set up yet. Copy the invite link and share it with them on WhatsApp, ShareIt or Xender.'
    })
  })

  // --- AI bot --------------------------------------------------------------

  app.post('/api/bot', async (req, res) => {
    const message = clean(req.body?.message, 800)
    if (!message) return res.status(400).json({ error: 'Write a message for the STUG bot' })
    const store = loadStore()
    const user = currentUser(req, store)
    const history = cleanHistory(req.body?.history)
    const key = process.env.OPENAI_API_KEY
    if (key) {
      const model = process.env.OPENAI_MODEL || 'gpt-4o-mini'
      try {
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: botSystemPrompt(user) },
              ...history.map((entry) => ({ role: entry.role, content: entry.content })),
              { role: 'user', content: message }
            ],
            max_tokens: 500
          }),
          signal: AbortSignal.timeout(20000)
        })
        const data = await response.json().catch(() => null)
        const reply = clean(data?.choices?.[0]?.message?.content, 4000)
        if (response.ok && reply) {
          return res.json({ reply, source: 'openai', provider: 'OpenAI', model })
        }
        return res.json({
          reply: builtinReply(message, user),
          source: 'builtin',
          provider: 'STUG built-in',
          fallback: true,
          fallbackReason: 'Live AI provider did not answer, so the built-in STUG bot replied.'
        })
      } catch {
        return res.json({
          reply: builtinReply(message, user),
          source: 'builtin',
          provider: 'STUG built-in',
          fallback: true,
          fallbackReason: 'Live AI provider unreachable, so the built-in STUG bot replied.'
        })
      }
    }
    res.json({ reply: builtinReply(message, user), source: 'builtin', provider: 'STUG built-in' })
  })

  // --- accounts -------------------------------------------------------------

  app.post('/api/auth/signup', (req, res) => {
    const name = clean(req.body?.name, 40)
    const handle = normalizeHandle(req.body?.handle)
    const password = typeof req.body?.password === 'string' ? req.body.password : ''
    if (!name) return res.status(400).json({ error: 'Please enter your name' })
    if (!validHandle(handle)) {
      return res.status(400).json({ error: 'Username must be 2-30 characters: letters, numbers, dots or underscores' })
    }
    if (password.length < 4) return res.status(400).json({ error: 'Password must be at least 4 characters' })
    if (password.length > 100) return res.status(400).json({ error: 'Password is too long' })
    const store = loadStore()
    if (store.users.some((u) => u.handle === handle)) {
      return res.status(409).json({ error: 'That username is already taken' })
    }
    const rawPhone = clean(req.body?.phone, 40)
    const phone = normalizePhone(rawPhone)
    if (phone === null) return res.status(400).json({ error: 'Enter a valid phone number (at least 7 digits)' })
    if (phone && store.users.some((u) => u.phone && phonesMatch(u.phone, phone))) {
      return res.status(409).json({ error: 'That phone number is already registered' })
    }
    const salt = crypto.randomBytes(16).toString('hex')
    const user = {
      id: nextId('user'),
      name,
      handle,
      bio: '',
      phone: phone || '',
      phoneDiscoverable: true,
      color: COLORS[store.users.length % COLORS.length],
      salt,
      passwordHash: hashPassword(password, salt),
      ts: Date.now()
    }
    store.users.push(user)
    const session = createSession(store, user)
    saveStore()
    res.status(201).json({ token: session.token, user: selfUser(user) })
  })

  app.post('/api/auth/login', (req, res) => {
    const handle = normalizeHandle(req.body?.handle)
    const password = typeof req.body?.password === 'string' ? req.body.password : ''
    const store = loadStore()
    const user = store.users.find((u) => u.handle === handle)
    if (!user || !verifyPassword(password, user)) {
      return res.status(401).json({ error: 'Wrong username or password' })
    }
    const session = createSession(store, user)
    saveStore()
    res.json({ token: session.token, user: selfUser(user) })
  })

  app.get('/api/auth/me', (req, res) => {
    const store = loadStore()
    const user = currentUser(req, store)
    if (!user) return res.status(401).json({ error: 'Sign in required' })
    res.json({ user: selfUser(user) })
  })

  app.patch('/api/auth/me', (req, res) => {
    const store = loadStore()
    const user = currentUser(req, store)
    if (!user) return res.status(401).json({ error: 'Sign in required' })
    const patch = req.body && typeof req.body === 'object' ? req.body : {}
    const next = {
      name: user.name,
      handle: user.handle,
      bio: user.bio || '',
      color: user.color || '#7c5cff',
      phone: user.phone || '',
      phoneDiscoverable: user.phoneDiscoverable !== false
    }
    if (typeof patch.name === 'string') {
      const name = clean(patch.name, 40)
      if (!name) return res.status(400).json({ error: 'Name cannot be empty' })
      next.name = name
    }
    if (typeof patch.handle === 'string') {
      const handle = normalizeHandle(patch.handle)
      if (!validHandle(handle)) {
        return res.status(400).json({ error: 'Username must be 2-30 characters: letters, numbers, dots or underscores' })
      }
      if (store.users.some((u) => u.handle === handle && u.id !== user.id)) {
        return res.status(409).json({ error: 'That username is already taken' })
      }
      next.handle = handle
    }
    if (typeof patch.bio === 'string') next.bio = clean(patch.bio, 160)
    if (typeof patch.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(patch.color)) next.color = patch.color
    if (typeof patch.phone === 'string') {
      const rawPhone = clean(patch.phone, 40)
      const phone = normalizePhone(rawPhone)
      if (phone === null) return res.status(400).json({ error: 'Enter a valid phone number (at least 7 digits)' })
      if (phone && store.users.some((u) => u.id !== user.id && u.phone && phonesMatch(u.phone, phone))) {
        return res.status(409).json({ error: 'That phone number is already registered' })
      }
      next.phone = phone || ''
    }
    if (typeof patch.phoneDiscoverable === 'boolean') next.phoneDiscoverable = patch.phoneDiscoverable
    Object.assign(user, next)
    saveStore()
    res.json({ user: selfUser(user) })
  })

  app.post('/api/auth/logout', (req, res) => {
    const token = tokenOf(req)
    if (token) {
      const store = loadStore()
      store.sessions = store.sessions.filter((s) => s.token !== token)
      saveStore()
    }
    res.json({ ok: true })
  })

  // --- videos ---------------------------------------------------------------

  app.post(
    '/api/videos',
    express.raw({ type: 'video/*', limit: '25mb' }),
    (req, res) => {
      const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
      if (!type.startsWith('video/')) {
        return res.status(400).json({ error: 'Only video files can be uploaded' })
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ error: 'Video file is empty' })
      }
      const ext = VIDEO_TYPES[type] || '.mp4'
      try {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true })
        const filename = `video_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${ext}`
        fs.writeFileSync(path.join(UPLOADS_DIR, filename), req.body)
        res.status(201).json({ video: `/uploads/${filename}`, size: req.body.length })
      } catch (err) {
        console.error('[stug] video save failed:', err.message)
        res.status(500).json({ error: 'Could not save the video' })
      }
    }
  )

  // --- posts ----------------------------------------------------------------

  app.post('/api/posts', (req, res) => {
    const store = loadStore()
    const text = clean(req.body?.text, 500)
    const image = cleanImage(req.body?.image)
    const video = cleanVideo(req.body?.video)
    if (!text && !image && !video) {
      return res.status(400).json({ error: 'Post needs text, an image or a video' })
    }
    const user = currentUser(req, store)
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
      author: user ? publicUser(user) : cleanAuthor(req.body?.author),
      text,
      image,
      video,
      likes,
      comments,
      ts: Date.now()
    }
    store.posts.unshift(post)
    saveStore()
    res.status(201).json({ post })
  })

  app.post('/api/posts/:id/like', (req, res) => {
    const store = loadStore()
    const user = currentUser(req, store)
    const userId = user ? user.id : clean(req.body?.userId, 40) || 'guest'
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
    const user = currentUser(req, store)
    const post = store.posts.find((p) => p.id === req.params.id)
    if (!post) return res.status(404).json({ error: 'Post not found' })
    const comment = {
      id: nextId('comment'),
      author: user ? publicUser(user) : cleanAuthor(req.body?.author),
      text,
      ts: Date.now()
    }
    post.comments = Array.isArray(post.comments) ? post.comments : []
    post.comments.push(comment)
    saveStore()
    res.status(201).json({ post, comment })
  })

  app.post('/api/reels/:id/like', (req, res) => {
    const store = loadStore()
    const user = currentUser(req, store)
    const userId = user ? user.id : clean(req.body?.userId, 40) || 'guest'
    const reel = store.reels.find((r) => r.id === req.params.id)
    if (!reel) return res.status(404).json({ error: 'Reel not found' })
    reel.likes = Array.isArray(reel.likes) ? reel.likes : []
    const index = reel.likes.indexOf(userId)
    if (index >= 0) reel.likes.splice(index, 1)
    else reel.likes.push(userId)
    saveStore()
    res.json({ reel })
  })

  // --- chats ----------------------------------------------------------------

  app.post('/api/chats', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const name = clean(body.name, 40)
    let handle = normalizeHandle(body.handle)
    if (!handle && name) {
      handle = name.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 30)
    }
    if (!handle && !name) return res.status(400).json({ error: 'Enter a name or username to add' })
    if (handle && !/^[a-z0-9_.]{1,30}$/.test(handle)) {
      return res.status(400).json({ error: 'Username can only use letters, numbers, dots or underscores' })
    }
    const store = loadStore()
    const requestedPhone = normalizePhone(body.phone)
    if (requestedPhone === null) return res.status(400).json({ error: 'Enter a valid phone number (at least 7 digits)' })
    const phoneMatch = requestedPhone
      ? peopleByPhone(store, requestedPhone).find((p) => p.source === 'registered') ||
        peopleByPhone(store, requestedPhone)[0]
      : null
    if (requestedPhone && !name && !handle && !phoneMatch) {
      return res.status(404).json({
        error: 'No STUG account found for that number yet. Send them an invite instead.',
        notFound: true
      })
    }
    if (phoneMatch && !handle && !name) {
      handle = normalizeHandle(phoneMatch.handle)
      if (!handle) handle = `friend${store.seq}`
    }
    if (!handle && !name && phoneMatch) handle = normalizeHandle(phoneMatch.handle)
    if (!handle && !name && !phoneMatch) return res.status(400).json({ error: 'Enter a name or username to add' })
    const existing = store.chats.find(
      (c) =>
        (handle && normalizeHandle(c.contact?.handle) === handle) ||
        (requestedPhone && c.contact?.phone && phonesMatch(c.contact.phone, requestedPhone)) ||
        (phoneMatch && c.contact?.handle && phoneMatch.handle && c.contact.handle === phoneMatch.handle)
    )
    if (existing) return res.status(200).json({ chat: existing, existing: true })

    const registered = store.users.find((u) => u.handle === handle)
    let contact
    if (phoneMatch) {
      contact = { ...phoneMatch }
      delete contact.source
    } else if (registered) {
      contact = publicUser(registered)
    } else {
      const known = knownPeople(store).find((p) => p.handle === handle)
      contact = known
        ? { id: known.id, name: known.name, handle: known.handle, color: known.color }
        : {
            id: nextId('contact'),
            name: name || `@${handle}`,
            handle: handle || `friend${store.seq}`,
            color: COLORS[(store.chats.length + 2) % COLORS.length]
          }
    }
    if (name && contact.handle && contact.name !== name && !registered && !phoneMatch) {
      // Let the person adding choose their own nickname for a new contact.
      contact = { ...contact, name }
    }
    const chat = { id: nextId('chat'), contact, messages: [] }
    store.chats.unshift(chat)
    saveStore()
    res.status(201).json({ chat })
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
    res.json({ posts: store.posts, reels: store.reels, chats: store.chats, people: knownPeople(store), serverTime: Date.now() })
  })

  // Uploaded videos live on disk under the data directory.
  app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '1d', fallthrough: true }))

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
    const status = Number(err.status || err.statusCode) || 500
    if (status === 413 || err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'File is too large (videos max 25 MB)' })
    }
    if (status >= 500) console.error('[stug] request error:', err.message)
    res.status(status).json({ error: status >= 500 ? 'Server error' : err.message || 'Bad request' })
  })

  return app
}
