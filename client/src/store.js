// Offline-first client store.
// - Everything the user sees is kept in memory and persisted to IndexedDB.
// - Writes are applied locally first, added to an outbox, then replayed when
//   the device has a connection again.

import * as db from './db.js'
import * as api from './api.js'
import { builtinLocalReply } from './bot.js'

const CACHE_KEY = 'state_v1'
export const ME_ID = 'me'
const MAX_VIDEO_BYTES = 25 * 1024 * 1024
const COLORS = ['#22d3a6', '#6c5ce7', '#e84393', '#0984e3', '#f0932b', '#d63031', '#7c5cff', '#00b894']

const DEFAULT_PROFILE = {
  id: ME_ID,
  name: 'Guest',
  handle: 'guest',
  bio: '',
  color: '#22d3a6',
  phone: '',
  phoneDiscoverable: true
}

export const DEFAULT_PREFS = {
  theme: 'dark',
  showOnline: true,
  notifyMessages: true,
  notifyMentions: false,
  autoplay: true,
  reducedData: false
}

let state = {
  profile: DEFAULT_PROFILE,
  auth: null,
  authNotice: '',
  people: [],
  posts: [],
  reels: [],
  chats: [],
  outbox: [],
  prefs: { ...DEFAULT_PREFS },
  botMessages: [],
  phonePeople: [],
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  hydrated: false,
  syncing: false,
  lastSync: 0,
  error: null
}

const listeners = new Set()
export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function getState() {
  return state
}

function emit() {
  listeners.forEach((listener) => listener(state))
}

function set(patch, persist = true) {
  state = { ...state, ...patch }
  emit()
  if (persist) schedulePersist()
}

function snapshotForPersist() {
  // Object URLs only live for the current page load, never persist them.
  const posts = state.posts.map(({ localPreview, ...post }) => post)
  return {
    auth: state.auth,
    people: state.people,
    posts,
    reels: state.reels,
    chats: state.chats,
    profile: state.profile,
    outbox: state.outbox,
    prefs: state.prefs,
    botMessages: state.botMessages,
    phonePeople: state.phonePeople,
    lastSync: state.lastSync
  }
}

function persistNow() {
  return db.kvSet(CACHE_KEY, snapshotForPersist())
}

let persistTimer = null
function schedulePersist() {
  if (persistTimer) return
  persistTimer = setTimeout(() => {
    persistTimer = null
    persistNow()
  }, 120)
}

const uid = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
const isLocalId = (id) => typeof id === 'string' && id.startsWith('local_')

function profileFromUser(user) {
  return {
    id: user.id || ME_ID,
    name: user.name || 'Guest',
    handle: user.handle || 'guest',
    bio: user.bio || '',
    color: user.color || '#22d3a6',
    phone: user.phone || '',
    phoneDiscoverable: user.phoneDiscoverable !== false
  }
}

export function getMeId() {
  return state.profile?.id || ME_ID
}

function authorOf() {
  const { id, name, handle, color } = state.profile
  return { id: id || ME_ID, name, handle, color }
}

export async function hydrate() {
  const cached = await db.kvGet(CACHE_KEY)
  if (cached && typeof cached === 'object') {
    const cachedAuth =
      cached.auth && typeof cached.auth.token === 'string' && cached.auth.user && cached.auth.user.id
        ? cached.auth
        : null
    state = {
      ...state,
      auth: cachedAuth,
      people: Array.isArray(cached.people) ? cached.people : [],
      posts: Array.isArray(cached.posts) ? cached.posts : [],
      reels: Array.isArray(cached.reels) ? cached.reels : [],
      chats: Array.isArray(cached.chats) ? cached.chats : [],
      outbox: Array.isArray(cached.outbox) ? cached.outbox : [],
      prefs: { ...DEFAULT_PREFS, ...(cached.prefs || {}) },
      botMessages: Array.isArray(cached.botMessages) ? cached.botMessages : [],
      phonePeople: Array.isArray(cached.phonePeople) ? cached.phonePeople : [],
      profile: cachedAuth ? profileFromUser(cachedAuth.user) : { ...DEFAULT_PROFILE, ...(cached.profile || {}) },
      lastSync: cached.lastSync || 0,
      hydrated: true
    }
    if (cachedAuth) api.setAuthToken(cachedAuth.token)
    emit()
  } else {
    set({ hydrated: true }, false)
  }

  window.addEventListener('online', () => {
    set({ online: true }, false)
    sync()
  })
  window.addEventListener('offline', () => set({ online: false }, false))
  // Phones sometimes miss the 'online' event (or data returns while the app
  // sits in the background), so retry on focus, tab visibility and a light timer.
  const retryIfReconnected = () => {
    if (!state.online && navigator.onLine) sync()
  }
  window.addEventListener('focus', retryIfReconnected)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) retryIfReconnected()
  })
  setInterval(retryIfReconnected, 4000)
  set({ online: navigator.onLine }, false)
  if (navigator.onLine && state.auth) sync()
}

let syncing = false

export async function sync() {
  if (syncing || !navigator.onLine) return
  const token = state.auth?.token
  if (!token) return // sign-in page: nothing to sync until the user signs in
  syncing = true
  set({ syncing: true }, false)
  try {
    let user = null
    try {
      const res = await api.me()
      user = res.user
    } catch (error) {
      if (error.status === 401) {
        expireSession('Your session ended — please sign in again.')
        return
      }
      throw error
    }
    await flushOutbox()
    const data = await api.bootstrap()
    set({
      profile: canonicalProfile(user),
      auth: state.auth ? { ...state.auth, user } : state.auth,
      posts: mergePosts(data.posts || []),
      reels: data.reels || state.reels,
      chats: mergeChats(data.chats || []),
      people: Array.isArray(data.people) ? data.people : state.people,
      online: true,
      lastSync: Date.now(),
      error: null
    })
  } catch (error) {
    if (error.offline || !error.status || !navigator.onLine) {
      // No real connection (transport error or the service worker's offline
      // answer): keep the saved content and show the offline banner.
      set({ online: false, error: null }, false)
    } else {
      set({ error: error.message }, false)
    }
  } finally {
    syncing = false
    set({ syncing: false }, false)
  }
}

function canonicalProfile(user) {
  // Preserve a profile edit that is still queued offline.
  const profileQueued = state.outbox.some((item) => item.type === 'profile')
  if (profileQueued) return state.profile
  return profileFromUser(user)
}

function expireSession(message) {
  api.setAuthToken(null)
  set(
    {
      auth: null,
      profile: DEFAULT_PROFILE,
      authNotice: message || 'Please sign in again.',
      error: null,
      syncing: false
    },
    false
  )
  persistNow()
}

function mergePosts(serverPosts) {
  const local = state.posts.filter((post) => post.pending)
  const localIds = new Set(local.map((post) => post.id))
  return [...local, ...serverPosts.filter((post) => !localIds.has(post.id))]
}

function mergeServerChat(serverChat, localChat) {
  // Keep optimistically added messages until their outbox item is replayed.
  if (!localChat) return serverChat
  const pending = (localChat.messages || []).filter((m) => m.pending)
  if (!pending.length) return serverChat
  const serverTexts = new Set((serverChat.messages || []).map((m) => `${m.sender}:${m.text}`))
  const extra = pending.filter((m) => !serverTexts.has(`${m.sender}:${m.text}`))
  return { ...serverChat, messages: [...(serverChat.messages || []), ...extra] }
}

function mergeChats(serverChats) {
  const merged = serverChats.map((chat) => mergeServerChat(chat, state.chats.find((c) => c.id === chat.id)))
  const serverIds = new Set(serverChats.map((chat) => chat.id))
  const locals = state.chats.filter((chat) => !serverIds.has(chat.id))
  return [...locals, ...merged]
}

async function flushOutbox() {
  const chatIdMap = new Map()
  for (const item of [...state.outbox]) {
    try {
      if (item.type === 'post') {
        const local = state.posts.find((p) => p.id === item.payload.localId)
        let video = local?.video || item.payload.video || ''
        if (local?.videoBlobKey) {
          const blob = await db.kvGet(local.videoBlobKey)
          if (blob && blob.size > 0) {
            const uploaded = await api.uploadVideo(blob)
            video = uploaded.video
          }
          await db.kvDelete(local.videoBlobKey)
        }
        const { post } = await api.createPost({
          text: local?.text ?? item.payload.text ?? '',
          image: local?.image ?? item.payload.image ?? '',
          video,
          author: item.payload.author,
          likes: local?.likes || [],
          comments: (local?.comments || []).map((c) => ({ author: c.author, text: c.text, ts: c.ts }))
        })
        if (local?.localPreview) {
          try {
            URL.revokeObjectURL(local.localPreview)
          } catch {
            // ignore
          }
        }
        set({ posts: state.posts.map((p) => (p.id === item.payload.localId ? post : p)) })
      } else if (item.type === 'like') {
        const { post } = await api.likePost(item.payload.target, item.payload.userId)
        set({ posts: state.posts.map((p) => (p.id === post.id ? post : p)) })
      } else if (item.type === 'comment') {
        const { post } = await api.commentPost(item.payload.target, {
          text: item.payload.text,
          author: item.payload.author
        })
        set({ posts: state.posts.map((p) => (p.id === post.id ? post : p)) })
      } else if (item.type === 'reelLike') {
        const { reel } = await api.likeReel(item.payload.target, item.payload.userId)
        set({ reels: state.reels.map((r) => (r.id === reel.id ? { ...r, likes: reel.likes } : r)) })
      } else if (item.type === 'chat') {
        const localId = item.payload.localId
        const { chat } = await api.createChat({
          name: item.payload.name,
          handle: item.payload.handle,
          phone: item.payload.phone
        })
        const localChat = state.chats.find((c) => c.id === localId)
        const mergedChat = mergeServerChat(chat, localChat)
        const withoutLocal = state.chats.filter((c) => c.id !== localId && c.id !== chat.id)
        const remappedOutbox = state.outbox
          .filter((o) => o.id !== item.id)
          .map((o) =>
            o.payload && o.payload.chatId === localId
              ? { ...o, payload: { ...o.payload, chatId: chat.id } }
              : o
          )
        chatIdMap.set(localId, chat.id)
        set({ chats: [mergedChat, ...withoutLocal], outbox: remappedOutbox })
        continue
      } else if (item.type === 'message') {
        const chatId = chatIdMap.get(item.payload.chatId) || item.payload.chatId
        const { chat } = await api.sendMessage(chatId, item.payload.text)
        const localChat = state.chats.find((c) => c.id === chat.id)
        set({
          chats: state.chats.map((c) => (c.id === chat.id ? mergeServerChat(chat, localChat) : c))
        })
      } else if (item.type === 'profile') {
        const { user } = await api.updateProfile(item.payload)
        set({
          auth: state.auth ? { ...state.auth, user } : state.auth,
          profile: profileFromUser(user)
        })
      }
      set({ outbox: state.outbox.filter((o) => o.id !== item.id) })
    } catch (error) {
      if (error.status && error.status >= 400 && error.status < 500) {
        // Rejected by the server (e.g. deleted post or duplicate username):
        // drop it instead of looping forever.
        const patch = { outbox: state.outbox.filter((o) => o.id !== item.id) }
        if (item.type === 'post') {
          patch.posts = state.posts.filter((p) => p.id !== item.payload.localId)
        }
        set(patch)
        continue
      }
      throw error // network problem: keep the item queued for the next sync
    }
  }
}

function enqueue(type, payload) {
  set({ outbox: [...state.outbox, { id: uid('q'), type, payload, ts: Date.now() }] })
  if (navigator.onLine) sync()
}

// --- accounts -------------------------------------------------------------

async function enterSession(token, user) {
  api.setAuthToken(token)
  set({
    auth: { token, user },
    profile: profileFromUser(user),
    authNotice: '',
    error: null
  })
  await persistNow()
  await sync()
}

export async function signUp({ name, handle, password, phone }) {
  const res = await api.signup({ name, handle, password, phone })
  await enterSession(res.token, res.user)
  return res.user
}

export async function signIn({ handle, password }) {
  const res = await api.login({ handle, password })
  await enterSession(res.token, res.user)
  return res.user
}

export async function signOut() {
  const token = state.auth?.token
  if (token && navigator.onLine) {
    try {
      await api.logout()
    } catch {
      // Signing out locally still works if the server cannot be reached.
    }
  }
  api.setAuthToken(null)
  set(
    {
      auth: null,
      profile: DEFAULT_PROFILE,
      authNotice: '',
      syncing: false,
      error: null,
      botMessages: [],
      phonePeople: []
    },
    false
  )
  await persistNow()
}

// --- actions -------------------------------------------------------------

export function addPost({ text, image, video, videoFile }) {
  const body = (text || '').trim()
  const pic = (image || '').trim()
  const link = (video || '').trim()
  if (videoFile && videoFile.size === 0) return { error: 'That video file is empty' }
  if (videoFile && videoFile.size > MAX_VIDEO_BYTES) return { error: 'Video is too large — keep it under 25 MB' }
  if (link && !(link.startsWith('/') || /^https?:\/\//i.test(link))) {
    return { error: 'Video link must start with http:// or https://' }
  }
  const file = videoFile || null
  if (!body && !pic && !link && !file) return { error: 'Write something or add a photo or video first' }

  const localId = uid('local_post')
  let videoUrl = file ? '' : link
  let videoBlobKey = ''
  let localPreview = ''
  let videoName = ''
  if (file) {
    videoBlobKey = `blob_${localId}`
    videoName = (file.name || 'video').slice(0, 80)
    db.kvSet(videoBlobKey, file).catch(() => {})
    try {
      localPreview = URL.createObjectURL(file)
    } catch {
      localPreview = ''
    }
  }
  const post = {
    id: localId,
    author: authorOf(),
    text: body,
    image: pic,
    video: videoUrl,
    videoBlobKey,
    videoName,
    localPreview,
    likes: [],
    comments: [],
    ts: Date.now(),
    pending: true
  }
  set({ posts: [post, ...state.posts] })
  enqueue('post', { localId, text: body, image: pic, video: videoUrl, author: authorOf() })
  return { ok: true }
}

export function togglePostLike(id) {
  const post = state.posts.find((p) => p.id === id)
  if (!post) return
  const meId = getMeId()
  const liked = post.likes.includes(meId)
  const likes = liked ? post.likes.filter((u) => u !== meId) : [...post.likes, meId]
  set({ posts: state.posts.map((p) => (p.id === id ? { ...p, likes } : p)) })
  if (isLocalId(id)) return // rides along with the post when it is uploaded
  enqueue('like', { target: id, userId: meId })
}

export function addComment(id, text) {
  const body = (text || '').trim()
  if (!body) return
  const post = state.posts.find((p) => p.id === id)
  if (!post) return
  const comment = { id: uid('local_c'), author: authorOf(), text: body, ts: Date.now(), pending: true }
  set({ posts: state.posts.map((p) => (p.id === id ? { ...p, comments: [...(p.comments || []), comment] } : p)) })
  if (isLocalId(id)) return
  enqueue('comment', { target: id, text: body, author: authorOf() })
}

export function toggleReelLike(id) {
  const reel = state.reels.find((r) => r.id === id)
  if (!reel) return
  const meId = getMeId()
  const liked = reel.likes.includes(meId)
  const likes = liked ? reel.likes.filter((u) => u !== meId) : [...reel.likes, meId]
  set({ reels: state.reels.map((r) => (r.id === id ? { ...r, likes } : r)) })
  enqueue('reelLike', { target: id, userId: meId })
}

export function sendMessage(chatId, text) {
  const body = (text || '').trim()
  if (!body) return
  const chat = state.chats.find((c) => c.id === chatId)
  if (!chat) return
  const message = { id: uid('local_m'), sender: 'me', text: body, ts: Date.now(), pending: true }
  set({
    chats: state.chats.map((c) => (c.id === chatId ? { ...c, messages: [...(c.messages || []), message] } : c))
  })
  enqueue('message', { chatId, text: body })
}

export function addChat({ name, handle }) {
  const cleanName = (name || '').trim().slice(0, 40)
  let cleanHandle = (handle || '').trim().toLowerCase().replace(/^@/, '').slice(0, 30)
  if (!cleanName && !cleanHandle) return { error: 'Enter a name or username to add' }
  if (cleanHandle && !/^[a-z0-9_.]{1,30}$/.test(cleanHandle)) {
    return { error: 'Username can only use letters, numbers, dots or underscores' }
  }
  if (!cleanHandle) cleanHandle = cleanName.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 30)
  if (!cleanHandle) return { error: 'Enter a username using letters or numbers' }
  const existing = state.chats.find(
    (c) => (c.contact?.handle || '').toLowerCase() === cleanHandle
  )
  if (existing) return { ok: true, id: existing.id, existing: true }

  const known = state.people.find((p) => p.handle === cleanHandle)
  const localId = uid('local_chat')
  const contact = known
    ? { id: known.id, name: known.name, handle: known.handle, color: known.color }
    : {
        id: uid('local_contact'),
        name: cleanName || `@${cleanHandle}`,
        handle: cleanHandle,
        color: COLORS[state.chats.length % COLORS.length]
      }
  const chat = { id: localId, contact, messages: [], pending: true }
  set({ chats: [chat, ...state.chats] })
  enqueue('chat', { localId, name: contact.name, handle: contact.handle })
  return { ok: true, id: localId }
}

export function updateProfile(patch) {
  const name = (patch.name || '').trim().slice(0, 40) || state.profile.name
  const handle = (patch.handle || '').trim().replace(/^@/, '').toLowerCase().slice(0, 30)
  if (!/^[a-z0-9_.]{2,30}$/.test(handle)) {
    return { error: 'Username must be 2-30 characters: letters, numbers, dots or underscores' }
  }
  const phone =
    patch.phone === undefined ? state.profile.phone || '' : String(patch.phone || '').trim().slice(0, 40)
  if (phone) {
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 7 || digits.length > 15) {
      return { error: 'Enter a valid phone number with at least 7 digits' }
    }
  }
  const phoneDiscoverable =
    patch.phoneDiscoverable === undefined ? state.profile.phoneDiscoverable !== false : Boolean(patch.phoneDiscoverable)
  const nextProfile = {
    ...state.profile,
    name,
    handle,
    bio: (patch.bio || '').trim().slice(0, 160),
    color: patch.color || state.profile.color,
    phone,
    phoneDiscoverable
  }
  set({
    profile: nextProfile,
    auth: state.auth ? { ...state.auth, user: { ...state.auth.user, ...nextProfile } } : state.auth
  })
  enqueue('profile', {
    name,
    handle,
    bio: nextProfile.bio,
    color: nextProfile.color,
    phone,
    phoneDiscoverable
  })
  return { ok: true }
}

// --- settings ----------------------------------------------------------------

export function updatePrefs(patch) {
  set({ prefs: { ...DEFAULT_PREFS, ...(state.prefs || {}), ...patch } })
}

export function clearBotHistory() {
  set({ botMessages: [] })
}

// --- phone number people -----------------------------------------------------

const digitsOf = (value) => String(value || '').replace(/\D/g, '')

function phoneMatches(a, b) {
  const da = digitsOf(a)
  const db = digitsOf(b)
  if (!da || !db) return false
  return da === db || (da.length >= 9 && db.length >= 9 && da.slice(-9) === db.slice(-9))
}

export async function lookupByPhone(number) {
  const raw = String(number || '').trim().slice(0, 40)
  const digits = digitsOf(raw)
  if (digits.length < 7 || digits.length > 15) {
    return { error: 'Enter a valid phone number (at least 7 digits)' }
  }
  const localMatches = () =>
    (state.phonePeople || []).filter((person) => person.phone && phoneMatches(person.phone, raw))
  if (!navigator.onLine) {
    return { matches: localMatches(), number: raw, offline: true }
  }
  try {
    const data = await api.lookupPhone(raw)
    const matches = Array.isArray(data?.people) ? data.people : []
    const existing = state.phonePeople || []
    const merged = [...existing]
    matches.forEach((person) => {
      if (!merged.some((p) => p.handle === person.handle && phoneMatches(p.phone, person.phone))) {
        merged.push(person)
      }
    })
    set({ phonePeople: merged.slice(-100) })
    return { matches, number: data?.number || raw }
  } catch (error) {
    if (error.offline || !error.status) {
      return { matches: localMatches(), number: raw, offline: true }
    }
    return { error: error.message || 'Could not look up that number' }
  }
}

export function addChatByPhone({ phone, person }) {
  const cleanPhone = String(phone || '').trim().slice(0, 40)
  const digits = digitsOf(cleanPhone)
  if (digits.length < 7 || digits.length > 15) {
    return { error: 'Enter a valid phone number (at least 7 digits)' }
  }
  const cleanHandle = (person?.handle || '').trim().toLowerCase().replace(/^@/, '').slice(0, 30)
  const cleanName = (person?.name || '').trim().slice(0, 40)
  if (!cleanHandle || !cleanName) {
    return { error: 'That number is not on STUG yet. Send an invite instead.' }
  }
  if (!/^[a-z0-9_.]{1,30}$/.test(cleanHandle)) {
    return { error: 'That person has an invalid username' }
  }
  const existing = state.chats.find(
    (c) =>
      (c.contact?.handle || '').toLowerCase() === cleanHandle ||
      (c.contact?.phone && phoneMatches(c.contact.phone, cleanPhone))
  )
  if (existing) return { ok: true, id: existing.id, existing: true }

  const localId = uid('local_chat')
  const contact = {
    id: person.id || uid('local_contact'),
    name: cleanName,
    handle: cleanHandle,
    color: person.color || COLORS[state.chats.length % COLORS.length],
    phone: person.phone || cleanPhone
  }
  const chat = { id: localId, contact, messages: [], pending: true }
  set({ chats: [chat, ...state.chats] })
  enqueue('chat', { localId, name: contact.name, handle: contact.handle, phone: contact.phone })
  return { ok: true, id: localId }
}

export async function sendPhoneInvite(phone) {
  const raw = String(phone || '').trim().slice(0, 40)
  const digits = digitsOf(raw)
  if (digits.length < 7 || digits.length > 15) {
    return { error: 'Enter a valid phone number (at least 7 digits)' }
  }
  if (!navigator.onLine) {
    return {
      error: 'Sending an SMS invite needs data. Copy your STUG link and share it on WhatsApp, ShareIt or Xender.',
      inviteLink: `${window.location.origin}/`
    }
  }
  try {
    return await api.sendInvite({ phone: raw })
  } catch (error) {
    if (error.offline || !error.status) {
      return {
        error: 'Could not reach STUG to send the invite. Copy your STUG link and share it manually.',
        inviteLink: `${window.location.origin}/`
      }
    }
    return { error: error.message || 'Could not send the invite' }
  }
}

// --- AI bot ------------------------------------------------------------------

function localBotReply(message) {
  return {
    id: uid('bot_ai'),
    role: 'assistant',
    text: builtinLocalReply(message, state.profile.name),
    ts: Date.now(),
    source: 'builtin',
    provider: 'STUG built-in',
    offline: true
  }
}

export async function sendBotMessage(text) {
  const body = String(text || '').trim().slice(0, 800)
  if (!body) return
  const userMessage = { id: uid('bot_user'), role: 'user', text: body, ts: Date.now() }
  const history = (state.botMessages || [])
    .filter((m) => m && m.text && (m.role === 'user' || m.role === 'assistant'))
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.text }))

  let reply
  if (navigator.onLine) {
    try {
      const data = await api.botReply(body, history)
      reply = {
        id: uid('bot_ai'),
        role: 'assistant',
        text: String(data?.reply || '').trim() || builtinLocalReply(body, state.profile.name),
        ts: Date.now(),
        source: data?.source || 'builtin',
        provider: data?.provider || 'STUG built-in',
        model: data?.model || '',
        fallback: Boolean(data?.fallback),
        fallbackReason: data?.fallbackReason || ''
      }
    } catch (error) {
      reply = localBotReply(body)
      if (navigator.onLine && !error.offline && error.status) {
        reply.fallbackReason = error.message || 'Online AI failed, so the built-in STUG bot replied.'
      }
    }
  } else {
    reply = localBotReply(body)
  }
  set({ botMessages: [...(state.botMessages || []), userMessage, reply] })
}
