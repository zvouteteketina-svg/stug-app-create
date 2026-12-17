// Airplane-mode regression check for STUG.
// Starts the production server, creates an account, opens the app in Chromium,
// turns the network off, reloads, composes offline (text post, video post,
// like, new chat contact and message), then reconnects and confirms the queued
// changes reached the server. Exits non-zero on any failure.
//
// Run: npm run build && node tests/offline-browser.mjs
// Uses the harness-provided Playwright runtime if present.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'

const pw = await import(process.env.PLAYWRIGHT_MODULE || '/opt/appjet/browser/node_modules/playwright/index.js')
const { chromium } = pw.default || pw

const PORT = Number(process.env.STUG_CHECK_PORT || 3999)
const BASE = `http://127.0.0.1:${PORT}`
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'stug-offline-'))
const VIDEO_BYTES = 'offline-video-bytes'

const server = spawn(process.execPath, [path.resolve('server/index.js')], {
  env: { ...process.env, PORT: String(PORT), STUG_DATA_DIR: dataDir },
  stdio: 'ignore'
})

async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${BASE}/api/health`)
      if (res.ok) return
    } catch {
      /* keep waiting */
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('STUG server did not become ready')
}

async function waitFor(condition, timeoutMs = 20000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const value = await condition()
    if (value) return value
    await new Promise((r) => setTimeout(r, 200))
  }
  return null
}

let browser = null
let failed = false
const pageErrors = []

try {
  await waitForServer()
  browser = await chromium.launch()
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  page.on('pageerror', (e) => pageErrors.push(String(e)))

  const step = async (name, fn) => {
    try {
      await fn()
      console.log(`PASS ${name}`)
    } catch (error) {
      console.error(`FAIL ${name}: ${error.message.split('\n')[0]}`)
      throw error
    }
  }

  await step('online: create an account on the sign-in page and load the feed', async () => {
    await page.goto(BASE, { waitUntil: 'load' })
    await page.getByText('Welcome to STUG').waitFor({ timeout: 15000 })
    await page.getByRole('tab', { name: 'Create account' }).click()
    await page.locator('#auth-name').fill('Anotidaishe')
    await page.locator('#auth-handle').fill('anotidaishe')
    await page.locator('#auth-password').fill('stugpass')
    await page.getByRole('button', { name: 'Create account' }).click()
    await page.locator('#post-text').waitFor({ timeout: 15000 })
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 20000 })
  })

  await step('online: settings exposes install, share, phone and theme controls', async () => {
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('button', { name: 'Install STUG' }).waitFor()
    await page.getByRole('button', { name: 'Share STUG with a friend' }).waitFor()
    await page.locator('#settings-phone').waitFor()
    await page.locator('#theme-light').click()
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')
    await page.locator('#theme-dark').click()
  })

  await step('offline: reload keeps the signed-in app with banner and saved content', async () => {
    await ctx.setOffline(true)
    await page.reload({ waitUntil: 'load' })
    await page.getByText('Offline Mode - Showing saved posts').waitFor({ timeout: 15000 })
    await page.getByText('Welcome to STUG').waitFor()
    await page.getByRole('button', { name: 'Reels' }).click()
    await page.getByText('Sunset drive over Harare').waitFor()
    await page.getByRole('button', { name: 'Chats' }).click()
    await page.getByText('You: Download it once, then it works offline. I will send the link').waitFor()
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByText('posts cached').waitFor()
    await page.getByRole('button', { name: 'Feed' }).click()
  })

  await step('offline: a post composed with no data is saved on the phone', async () => {
    await page.locator('#post-text').fill('Written in airplane mode')
    await page.getByRole('button', { name: 'Post', exact: true }).click()
    const post = page.locator('.post', { hasText: 'Written in airplane mode' })
    await post.waitFor({ timeout: 10000 })
    await post.getByText('saved on phone').waitFor({ timeout: 10000 })
  })

  await step('offline: a video picked from the phone queues and previews', async () => {
    await page.locator('#post-text').fill('Offline video post')
    await page.locator('#post-video-file').setInputFiles({
      name: 'clip.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from(VIDEO_BYTES)
    })
    await page.getByText('clip.mp4').waitFor({ timeout: 10000 })
    await page.getByRole('button', { name: 'Post', exact: true }).click()
    const post = page.locator('.post', { hasText: 'Offline video post' })
    await post.waitFor({ timeout: 10000 })
    await post.locator('video').waitFor({ timeout: 10000 })
    await post.getByText('queued, uploads when data returns').waitFor({ timeout: 10000 })
  })

  await step('offline: like, chat message and a newly added person queue locally', async () => {
    await page.getByRole('button', { name: 'Like post' }).first().click()

    await page.getByRole('button', { name: 'Chats' }).click()
    await page.locator('#chat-person-name').fill('Rudo Chikafu')
    await page.locator('#chat-person-handle').fill('@rudo')
    await page.getByRole('button', { name: 'Add to chats' }).click()
    await page.getByText('Added Rudo Chikafu on this phone').waitFor({ timeout: 10000 })
    const rudoRow = page.locator('button.chat-row', { hasText: 'Rudo Chikafu' })
    await rudoRow.waitFor({ timeout: 10000 })
    await rudoRow.click()
    await page.locator('#chat-draft').fill('Hi Rudo from offline')
    await page.locator('.chat-form').getByRole('button', { name: 'Send' }).click()
    await page.getByText('Hi Rudo from offline').waitFor({ timeout: 10000 })
    await page.getByText('waiting for data').first().waitFor()

    await page.getByRole('button', { name: '← Chats' }).click()
    await page.locator('button.chat-row', { hasText: 'Chipo Ncube' }).click()
    await page.locator('#chat-draft').fill('Sent with no data')
    await page.locator('.chat-form').getByRole('button', { name: 'Send' }).click()
    await page.getByText('Sent with no data').waitFor({ timeout: 10000 })
  })

  await step('back online: queued video, post, like, new chat and messages upload', async () => {
    await ctx.setOffline(false)
    await page.waitForFunction(
      () => document.body.innerText.includes('Online') && !document.body.innerText.includes('Offline Mode'),
      null,
      { timeout: 20000 }
    )
    await page.waitForFunction(() => !document.body.innerText.includes('waiting for data'), null, { timeout: 25000 })
    await page.getByRole('button', { name: 'Feed' }).click()
    await page.waitForFunction(() => !document.body.innerText.includes('saved on phone'), null, { timeout: 25000 })
    await page.waitForFunction(() => !document.body.innerText.includes('waiting to upload'), null, { timeout: 25000 })
  })

  await step('server received the queued post, uploaded video, like, new person and messages', async () => {
    const data = await waitFor(async () => {
      const res = await fetch(`${BASE}/api/bootstrap`)
      if (!res.ok) return null
      const body = await res.json()
      const videoPost = body.posts.find((p) => p.text === 'Offline video post')
      const rudo = body.chats.find((c) => c.contact.handle === 'rudo')
      const ok =
        videoPost &&
        videoPost.video.startsWith('/uploads/') &&
        rudo &&
        rudo.messages.some((m) => m.text === 'Hi Rudo from offline') &&
        body.chats.some((c) => c.messages.some((m) => m.text === 'Sent with no data'))
      return ok ? body : null
    })
    assert.ok(data, 'all offline changes synced to the server')
    assert.ok(data.posts.some((p) => p.text === 'Written in airplane mode'), 'offline post synced')
    const videoPost = data.posts.find((p) => p.text === 'Offline video post')
    assert.equal(videoPost.likes.length, 1, 'offline like rode along with the post')
    const videoRes = await fetch(BASE + videoPost.video)
    assert.equal(videoRes.status, 200)
    assert.equal(await videoRes.text(), VIDEO_BYTES, 'uploaded video bytes served back')
    const rudo = data.chats.find((c) => c.contact.handle === 'rudo')
    assert.equal(rudo.contact.name, 'Rudo Chikafu')
  })

  await step('sign out and sign back in on the page', async () => {
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await page.getByRole('tab', { name: 'Sign in' }).waitFor({ timeout: 10000 })
    await page.locator('#auth-handle').fill('anotidaishe')
    await page.locator('#auth-password').fill('stugpass')
    await page.getByRole('button', { name: 'Sign in' }).click()
    // The open Profile tab stays selected after signing back in.
    await page.getByRole('button', { name: 'Sign out' }).waitFor({ timeout: 15000 })
    await page.getByText('@anotidaishe').first().waitFor()
    await page.getByRole('button', { name: 'Feed' }).click()
    await page.locator('#post-text').waitFor({ timeout: 15000 })
  })

  assert.deepEqual(pageErrors, [], 'no uncaught page errors')
  console.log('offline browser check passed')
} catch (error) {
  if (pageErrors.length) console.error('page errors:', JSON.stringify(pageErrors))
  failed = true
} finally {
  if (browser) await browser.close().catch(() => {})
  server.kill()
  rmSync(dataDir, { recursive: true, force: true })
  process.exit(failed ? 1 : 0)
}
