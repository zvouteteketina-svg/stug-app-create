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
  const s = app.listen(0, '127.0.0.1', () => resolve(s))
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

test('health endpoint and SPA fallback answer', async () => {
  const health = await api('/api/health')
  assert.equal(health.status, 200)
  assert.equal(health.body.ok, true)

  const page = await fetch(base + '/some/deep/route')
  assert.equal(page.status, 200)
  const html = await page.text()
  assert.match(html, /<div id="root">/)
})
