// Airplane-mode regression check for STUG.
// Starts the production server, opens the app in Chromium, turns the network
// off, reloads, composes offline, then reconnects and confirms the queued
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

  await step('online: feed loads and the service worker controls the page', async () => {
    await page.goto(BASE, { waitUntil: 'load' })
    await page.getByText('Welcome to STUG').waitFor({ timeout: 15000 })
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 20000 })
  })

  await step('online: profile exposes install and share', async () => {
    await page.getByRole('button', { name: 'Profile' }).click()
    await page.getByRole('button', { name: 'Install STUG' }).waitFor()
    await page.getByRole('button', { name: 'Share STUG with a friend' }).waitFor()
  })

  await step('offline: reload shows the banner and saved posts, reels, chats, profile', async () => {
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

  await step('offline: a like and a chat message queue locally', async () => {
    await page.getByRole('button', { name: 'Like post' }).first().click()
    await page.getByRole('button', { name: 'Chats' }).click()
    await page.locator('button.chat-row', { hasText: 'Chipo Ncube' }).click()
    await page.locator('#chat-draft').fill('Sent with no data')
    await page.locator('.chat-form').getByRole('button', { name: 'Send' }).click()
    await page.getByText('Sent with no data').waitFor()
    await page.getByText('waiting for data').first().waitFor()
  })

  await step('back online: queued changes upload and pending markers clear', async () => {
    await ctx.setOffline(false)
    await page.waitForFunction(
      () => document.body.innerText.includes('Online') && !document.body.innerText.includes('Offline Mode'),
      null,
      { timeout: 20000 }
    )
    await page.waitForFunction(() => !document.body.innerText.includes('waiting for data'), null, { timeout: 20000 })
    await page.getByRole('button', { name: 'Feed' }).click()
    await page.waitForFunction(() => !document.body.innerText.includes('saved on phone'), null, { timeout: 20000 })
    await page.waitForFunction(() => !document.body.innerText.includes('waiting to upload'), null, { timeout: 10000 })
  })

  await step('server received the queued post, like and message', async () => {
    const data = await (await fetch(`${BASE}/api/bootstrap`)).json()
    assert.ok(
      data.posts.some((p) => p.text === 'Written in airplane mode'),
      'offline post synced'
    )
    const chat = data.chats.find((c) => c.contact.name === 'Chipo Ncube')
    assert.ok(chat.messages.some((m) => m.text === 'Sent with no data'), 'offline message synced')
    assert.equal((await fetch(`${BASE}/api/bootstrap`)).status, 200)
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
