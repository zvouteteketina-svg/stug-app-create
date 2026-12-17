// Offline-first client store.
// - Everything the user sees is kept in memory and persisted to IndexedDB.
// - Writes are applied locally first, added to an outbox, then replayed when
//   the device has a connection again.

import * as db from './db.js'
import * as api from './api.js'

const CACHE_KEY = 'state_v1'
export const ME_ID = 'me'

let state = {
  profile: {
    id: ME_ID,
    name: 'Anotidaishe',
    handle: 'anotidaishe',
    bio: 'Building STUG - it opens with no data.',
    color: '#22d3a6'
  },
  posts: [],
  reels: [],
  chats: [],
  outbox: [],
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

let persistTimer = null
function schedulePersist() {
  if (persistTimer) return
  persistTimer = setTimeout(() => {
    persistTimer = null
    const { posts, reels, chats, profile, outbox, lastSync } = state
    db.kvSet(CACHE_KEY, { posts, reels, chats, profile, outbox, lastSync })
  }, 120)
}

const uid = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
const isLocalId = (id) => typeof id === 'string' && id.startsWith('local_')

function authorOf() {
  const { id, name, handle, color } = state.profile
  return { id, name, handle, color }
}

export async function hydrate() {
  const cached = await db.kvGet(CACHE_KEY)
  if (cached && typeof cached === 'object') {
    state = {
      ...state,
      posts: Array.isArray(cached.posts) ? cached.posts : [],
      reels: Array.isArray(cached.reels) ? cached.reels : [],
      chats: Array.isArray(cached.chats) ? cached.chats : [],
      outbox: Array.isArray(cached.outbox) ? cached.outbox : [],
      profile: { ...state.profile, ...(cached.profile || {}) },
      lastSync: cached.lastSync || 0,
      hydrated: true
    }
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
  if (navigator.onLine) sync()
}

let syncing = false

export async function sync() {
  if (syncing || !navigator.onLine) return
  syncing = true
  set({ syncing: true }, false)
  try {
    await flushOutbox()
    const data = await api.bootstrap()
    set({
      posts: mergePosts(data.posts || []),
      reels: data.reels || [],
      chats: mergeChats(data.chats || []),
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

function mergePosts(serverPosts) {
  const local = state.posts.filter((post) => post.pending)
  const localIds = new Set(local.map((post) => post.id))
  return [...local, ...serverPosts.filter((post) => !localIds.has(post.id))]
}

function mergeChats(serverChats) {
  // Keep optimistically added messages until their outbox item is replayed.
  return serverChats.map((chat) => {
    const localChat = state.chats.find((c) => c.id === chat.id)
    const pending = (localChat?.messages || []).filter((m) => m.pending)
    if (!pending.length) return chat
    const serverTexts = new Set(chat.messages.map((m) => `${m.sender}:${m.text}`))
    const extra = pending.filter((m) => !serverTexts.has(`${m.sender}:${m.text}`))
    return { ...chat, messages: [...chat.messages, ...extra] }
  })
}

async function flushOutbox() {
  for (const item of [...state.outbox]) {
    try {
      if (item.type === 'post') {
        const local = state.posts.find((p) => p.id === item.payload.localId)
        const { post } = await api.createPost({
          text: local?.text ?? item.payload.text ?? '',
          image: local?.image ?? item.payload.image ?? '',
          author: item.payload.author,
          likes: local?.likes || [],
          comments: (local?.comments || []).map((c) => ({ author: c.author, text: c.text, ts: c.ts }))
        })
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
      } else if (item.type === 'message') {
        const { chat } = await api.sendMessage(item.payload.chatId, item.payload.text)
        set({ chats: state.chats.map((c) => (c.id === chat.id ? chat : c)) })
      }
      set({ outbox: state.outbox.filter((o) => o.id !== item.id) })
    } catch (error) {
      if (error.status && error.status >= 400 && error.status < 500) {
        // Rejected by the server (e.g. deleted post) - drop it instead of looping.
        set({ outbox: state.outbox.filter((o) => o.id !== item.id) })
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

// --- actions -------------------------------------------------------------

export function addPost({ text, image }) {
  const body = (text || '').trim()
  const pic = (image || '').trim()
  if (!body && !pic) return
  const localId = uid('local_post')
  const post = {
    id: localId,
    author: authorOf(),
    text: body,
    image: pic,
    likes: [],
    comments: [],
    ts: Date.now(),
    pending: true
  }
  set({ posts: [post, ...state.posts] })
  enqueue('post', { localId, text: body, image: pic, author: authorOf() })
}

export function togglePostLike(id) {
  const post = state.posts.find((p) => p.id === id)
  if (!post) return
  const liked = post.likes.includes(ME_ID)
  const likes = liked ? post.likes.filter((u) => u !== ME_ID) : [...post.likes, ME_ID]
  set({ posts: state.posts.map((p) => (p.id === id ? { ...p, likes } : p)) })
  if (isLocalId(id)) return // rides along with the post when it is uploaded
  enqueue('like', { target: id, userId: ME_ID })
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
  const liked = reel.likes.includes(ME_ID)
  const likes = liked ? reel.likes.filter((u) => u !== ME_ID) : [...reel.likes, ME_ID]
  set({ reels: state.reels.map((r) => (r.id === id ? { ...r, likes } : r)) })
  enqueue('reelLike', { target: id, userId: ME_ID })
}

export function sendMessage(chatId, text) {
  const body = (text || '').trim()
  if (!body) return
  const chat = state.chats.find((c) => c.id === chatId)
  if (!chat) return
  const message = { id: uid('local_m'), sender: 'me', text: body, ts: Date.now(), pending: true }
  set({ chats: state.chats.map((c) => (c.id === chatId ? { ...c, messages: [...c.messages, message] } : c)) })
  enqueue('message', { chatId, text: body })
}

export function updateProfile(patch) {
  set({
    profile: {
      ...state.profile,
      name: (patch.name || '').trim().slice(0, 40) || state.profile.name,
      handle: (patch.handle || '').trim().replace(/^@/, '').slice(0, 30) || state.profile.handle,
      bio: (patch.bio || '').trim().slice(0, 160),
      color: patch.color || state.profile.color
    }
  })
}
