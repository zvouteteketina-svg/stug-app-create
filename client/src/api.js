const TIMEOUT_MS = 12000
const UPLOAD_TIMEOUT_MS = 60000

let authToken = null

export function setAuthToken(token) {
  authToken = token || null
}

export function getAuthToken() {
  return authToken
}

function authHeaders(extra = {}) {
  return authToken ? { Authorization: `Bearer ${authToken}`, ...extra } : extra
}

async function request(path, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(path, {
      ...options,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...authHeaders(options.headers || {}) }
    })
    const raw = await res.text()
    let data = null
    try {
      data = raw ? JSON.parse(raw) : null
    } catch {
      data = null
    }
    if (!res.ok) {
      const error = new Error(data?.error || `Request failed (${res.status})`)
      error.status = res.status
      // The service worker answers 503 { offline: true } when the phone has no network.
      if (data && data.offline) error.offline = true
      throw error
    }
    return data
  } finally {
    clearTimeout(timer)
  }
}

export const bootstrap = () => request('/api/bootstrap')

// --- accounts ---------------------------------------------------------------

export const signup = (payload) => request('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) })

export const login = (payload) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) })

export const me = () => request('/api/auth/me')

export const logout = () => request('/api/auth/logout', { method: 'POST', body: '{}' })

export const updateProfile = (patch) =>
  request('/api/auth/me', { method: 'PATCH', body: JSON.stringify(patch) })

// --- posts / videos ---------------------------------------------------------

export const createPost = (payload) =>
  request('/api/posts', { method: 'POST', body: JSON.stringify(payload) })

export const likePost = (id, userId) =>
  request(`/api/posts/${encodeURIComponent(id)}/like`, { method: 'POST', body: JSON.stringify({ userId }) })

export const commentPost = (id, payload) =>
  request(`/api/posts/${encodeURIComponent(id)}/comments`, { method: 'POST', body: JSON.stringify(payload) })

export const likeReel = (id, userId) =>
  request(`/api/reels/${encodeURIComponent(id)}/like`, { method: 'POST', body: JSON.stringify({ userId }) })

export async function uploadVideo(blob) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS)
  const type = blob?.type && blob.type.startsWith('video/') ? blob.type : 'video/mp4'
  try {
    const res = await fetch('/api/videos', {
      method: 'POST',
      body: blob,
      signal: controller.signal,
      headers: authHeaders({ 'Content-Type': type })
    })
    const raw = await res.text()
    let data = null
    try {
      data = raw ? JSON.parse(raw) : null
    } catch {
      data = null
    }
    if (!res.ok) {
      const error = new Error(data?.error || `Upload failed (${res.status})`)
      error.status = res.status
      if (data && data.offline) error.offline = true
      throw error
    }
    return data
  } finally {
    clearTimeout(timer)
  }
}

// --- chats ------------------------------------------------------------------

export const createChat = (payload) =>
  request('/api/chats', { method: 'POST', body: JSON.stringify(payload) })

// --- phone discovery, invites and the AI bot --------------------------------

export const lookupPhone = (number) =>
  request(`/api/phone/lookup?number=${encodeURIComponent(number)}`)

export const sendInvite = (payload) =>
  request('/api/invites', { method: 'POST', body: JSON.stringify(payload) })

export const botReply = (message, history) =>
  request('/api/bot', { method: 'POST', body: JSON.stringify({ message, history }) })

export const sendMessage = (chatId, text) =>
  request(`/api/chats/${encodeURIComponent(chatId)}/messages`, { method: 'POST', body: JSON.stringify({ text }) })
