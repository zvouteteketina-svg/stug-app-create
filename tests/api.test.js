import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stug-test-'))
process.env.STUG_DATA_DIR = dataDir

const { createApp } = await import('../server/app.js')

const app = createApp()
const server = await new Promise((resolve) => {
  const s = app.listen(0, '0.0.0.0', () => resolve(s))
})
const base = `http://127.0.0.1:${server.address().port}`

test.after(() => server.close())

async function api(pathname, options = {}) {
  const res = await fetch(base + pathname, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  })
  const body = await res.json().catch(() => null)
  return { status: res.status, body }
}

const author = { id: 'me', name: 'Anotidaishe', handle: 'anotidaishe', color: '#22d3a6' }

test('bootstrap returns the seeded feed, reels and chats', async () => {
  const { status, body } = await api('/api/bootstrap')
  assert.equal(status, 200)
  assert.ok(body.posts.length >= 6, 'seeded posts present')
  assert.ok(body.reels.length >= 4, 'seeded reels present')
  assert.ok(body.chats.length >= 2, 'seeded chats present')
  assert.ok(body.posts[0].author.name, 'posts carry an author')
})

test('publishing a post, liking it and commenting persists server-side', async () => {
  const created = await api('/api/posts', {
    method: 'POST',
    body: JSON.stringify({ text: 'First post from the test', author })
  })
  assert.equal(created.status, 201)
  const postId = created.body.post.id

  const liked = await api(`/api/posts/${postId}/like`, { method: 'POST', body: JSON.stringify({ userId: 'me' }) })
  assert.equal(liked.status, 200)
  assert.deepEqual(liked.body.post.likes, ['me'])

  const unliked = await api(`/api/posts/${postId}/like`, { method: 'POST', body: JSON.stringify({ userId: 'me' }) })
  assert.deepEqual(unliked.body.post.likes, [])

  const commented = await api(`/api/posts/${postId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ text: 'Comment from the test', author })
  })
  assert.equal(commented.status, 201)
  assert.equal(commented.body.post.comments.length, 1)

  const after = await api('/api/bootstrap')
  const stored = after.body.posts.find((p) => p.id === postId)
  assert.ok(stored, 'post is in the store')
  assert.equal(stored.comments[0].text, 'Comment from the test')
})

test('a post composed offline uploads together with its offline likes and comments', async () => {
  const { status, body } = await api('/api/posts', {
    method: 'POST',
    body: JSON.stringify({
      text: 'Written with no data',
      author,
      likes: ['me'],
      comments: [{ author, text: 'Added while offline', ts: 1700000000000 }]
    })
  })
  assert.equal(status, 201)
  assert.deepEqual(body.post.likes, ['me'])
  assert.equal(body.post.comments.length, 1)
  assert.equal(body.post.comments[0].text, 'Added while offline')
})

test('chat messages are stored and answered with a local reply', async () => {
  const before = await api('/api/bootstrap')
  const chatId = before.body.chats[0].id
  const countBefore = before.body.chats[0].messages.length

  const sent = await api(`/api/chats/${chatId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ text: 'Message queued offline' })
  })
  assert.equal(sent.status, 201)
  assert.ok(sent.body.chat.messages.length >= countBefore + 2)
  assert.equal(sent.body.chat.messages.at(-2).text, 'Message queued offline')

  const after = await api('/api/bootstrap')
  const chat = after.body.chats.find((c) => c.id === chatId)
  assert.ok(chat.messages.some((m) => m.text === 'Message queued offline'))
})

test('empty input and unknown targets are rejected', async () => {
  const empty = await api('/api/posts', { method: 'POST', body: JSON.stringify({ text: '   ', author }) })
  assert.equal(empty.status, 400)

  const missing = await api('/api/posts/does_not_exist/like', {
    method: 'POST',
    body: JSON.stringify({ userId: 'me' })
  })
  assert.equal(missing.status, 404)

  const badChat = await api('/api/chats/nope/messages', { method: 'POST', body: JSON.stringify({ text: 'hi' }) })
  assert.equal(badChat.status, 404)
})

test('accounts: signup, duplicate rejection, login, me and profile edit', async () => {
  const signup = await api('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ name: 'Test User', handle: '@Test_User', password: 'secret1' })
  })
  assert.equal(signup.status, 201)
  assert.ok(signup.body.token, 'signup returns a session token')
  assert.equal(signup.body.user.handle, 'test_user')
  assert.equal(signup.body.user.passwordHash, undefined, 'password hash never leaves the server')

  const dup = await api('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ name: 'Someone Else', handle: 'test_user', password: 'secret2' })
  })
  assert.equal(dup.status, 409)

  const weak = await api('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ name: 'Weak Pass', handle: 'weakpass', password: '123' })
  })
  assert.equal(weak.status, 400)

  const bad = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ handle: 'test_user', password: 'wrong-password' })
  })
  assert.equal(bad.status, 401)

  const login = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ handle: 'TEST_USER', password: 'secret1' })
  })
  assert.equal(login.status, 200)
  const token = login.body.token

  const me = await api('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })
  assert.equal(me.status, 200)
  assert.equal(me.body.user.name, 'Test User')

  const noAuth = await api('/api/auth/me')
  assert.equal(noAuth.status, 401)

  const patched = await api('/api/auth/me', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: 'Test User 2', bio: 'Offline builder' })
  })
  assert.equal(patched.status, 200)
  assert.equal(patched.body.user.name, 'Test User 2')
  assert.equal(patched.body.user.bio, 'Offline builder')

  const post = await api('/api/posts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ text: 'Signed in post' })
  })
  assert.equal(post.status, 201)
  assert.equal(post.body.post.author.handle, 'test_user', 'signed-in posts are authored by the account')

  const logout = await api('/api/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: '{}'
  })
  assert.equal(logout.status, 200)
  const afterLogout = await api('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })
  assert.equal(afterLogout.status, 401)
})

test('video upload, video posts and serving', async () => {
  const bytes = Buffer.from('fake-mp4-video-bytes')
  const up = await fetch(base + '/api/videos', {
    method: 'POST',
    headers: { 'Content-Type': 'video/mp4' },
    body: bytes
  })
  assert.equal(up.status, 201)
  const uploaded = await up.json()
  assert.match(uploaded.video, /^\/uploads\/video_.*\.mp4$/)
  assert.equal(uploaded.size, bytes.length)

  const served = await fetch(base + uploaded.video)
  assert.equal(served.status, 200)
  assert.equal(Buffer.from(await served.arrayBuffer()).toString(), bytes.toString())

  const posted = await api('/api/posts', {
    method: 'POST',
    body: JSON.stringify({ text: 'With video', video: uploaded.video, author })
  })
  assert.equal(posted.status, 201)
  assert.equal(posted.body.post.video, uploaded.video)

  const linkPost = await api('/api/posts', {
    method: 'POST',
    body: JSON.stringify({ video: 'https://example.com/clip.mp4', author })
  })
  assert.equal(linkPost.status, 201)
  assert.equal(linkPost.body.post.video, 'https://example.com/clip.mp4')

  const bad = await api('/api/posts', {
    method: 'POST',
    body: JSON.stringify({ video: 'javascript:alert(1)', author })
  })
  assert.equal(bad.status, 400)

  const notVideo = await fetch(base + '/api/videos', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: 'hello'
  })
  assert.equal(notVideo.status, 400)
})

test('adding people to chats and messaging them', async () => {
  const added = await api('/api/chats', {
    method: 'POST',
    body: JSON.stringify({ name: 'Rudo Chikafu', handle: '@Rudo' })
  })
  assert.equal(added.status, 201)
  assert.equal(added.body.chat.contact.name, 'Rudo Chikafu')
  assert.equal(added.body.chat.contact.handle, 'rudo')

  const dup = await api('/api/chats', {
    method: 'POST',
    body: JSON.stringify({ handle: 'rudo' })
  })
  assert.equal(dup.status, 200)
  assert.equal(dup.body.existing, true)
  assert.equal(dup.body.chat.id, added.body.chat.id)

  const nameOnly = await api('/api/chats', {
    method: 'POST',
    body: JSON.stringify({ name: 'Zanele Moyo' })
  })
  assert.equal(nameOnly.status, 201)
  assert.equal(nameOnly.body.chat.contact.handle, 'zanelemoyo')

  const msg = await api(`/api/chats/${added.body.chat.id}/messages`, {
    method: 'POST',
    body: JSON.stringify({ text: 'Hi Rudo' })
  })
  assert.equal(msg.status, 201)
  assert.ok(msg.body.chat.messages.some((m) => m.text === 'Hi Rudo' && m.sender === 'me'))
  assert.ok(msg.body.chat.messages.some((m) => m.sender === 'them'), 'contact replies locally')

  const empty = await api('/api/chats', { method: 'POST', body: JSON.stringify({}) })
  assert.equal(empty.status, 400)
})

test('health endpoint and SPA fallback answer', async () => {
  const health = await api('/api/health')
  assert.equal(health.status, 200)
  assert.equal(health.body.ok, true)

  const page = await fetch(base + '/some/deep/route')
  assert.equal(page.status, 200)
  const html = await page.text()
  assert.match(html, /<div id="root">/)
})
