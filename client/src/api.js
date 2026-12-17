const TIMEOUT_MS = 8000

async function request(path, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(path, {
      ...options,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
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

export const createPost = (payload) =>
  request('/api/posts', { method: 'POST', body: JSON.stringify(payload) })

export const likePost = (id, userId) =>
  request(`/api/posts/${encodeURIComponent(id)}/like`, { method: 'POST', body: JSON.stringify({ userId }) })

export const commentPost = (id, payload) =>
  request(`/api/posts/${encodeURIComponent(id)}/comments`, { method: 'POST', body: JSON.stringify(payload) })

export const likeReel = (id, userId) =>
  request(`/api/reels/${encodeURIComponent(id)}/like`, { method: 'POST', body: JSON.stringify({ userId }) })

export const sendMessage = (chatId, text) =>
  request(`/api/chats/${encodeURIComponent(chatId)}/messages`, { method: 'POST', body: JSON.stringify({ text }) })
