import fs from 'node:fs'
import path from 'node:path'

export const DATA_DIR = process.env.STUG_DATA_DIR || path.join(process.cwd(), 'data')
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads')
const DATA_FILE = path.join(DATA_DIR, 'stug.json')

let cache = null

function emptyStore() {
  return { posts: [], reels: [], chats: [], users: [], sessions: [], phoneBook: [], seq: 0, updatedAt: 0 }
}

export function loadStore() {
  if (cache) return cache
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8')
    cache = { ...emptyStore(), ...JSON.parse(raw) }
    if (!Array.isArray(cache.posts)) cache.posts = []
    if (!Array.isArray(cache.reels)) cache.reels = []
    if (!Array.isArray(cache.chats)) cache.chats = []
    if (!Array.isArray(cache.users)) cache.users = []
    if (!Array.isArray(cache.sessions)) cache.sessions = []
    if (!Array.isArray(cache.phoneBook)) cache.phoneBook = []
  } catch {
    cache = emptyStore()
  }
  return cache
}

export function saveStore() {
  const data = loadStore()
  data.updatedAt = Date.now()
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    const tmp = `${DATA_FILE}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2))
    fs.renameSync(tmp, DATA_FILE)
  } catch (err) {
    console.error('[stug] could not persist store:', err.message)
  }
}

export function nextId(prefix) {
  const data = loadStore()
  data.seq += 1
  return `${prefix}_${data.seq}`
}

export function resetStoreCache() {
  cache = null
}
