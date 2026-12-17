# STUG

STUG is an offline-first social app: feed, reels, chats and profile. Download it
**once**, then it opens with no data and shows everything saved on the phone.

## What works with no network

- The app shell is served from the service worker cache, so opening STUG in
  airplane mode still renders the whole app.
- Posts, reels, chats and the profile are stored on the device in **IndexedDB**
  (with a `localStorage` fallback) and re-rendered immediately on launch.
- A banner appears at the top: **"Offline Mode - Showing saved posts"**, along
  with how many changes are waiting to upload.
- Writes made offline (new post, like, comment, reel like, chat message) are
  applied instantly and queued. When the connection returns they replay to the
  server in order and the feed/chat refresh.
- Reels are image cards whose artwork is pre-cached by the service worker.

## What still needs data

Like WhatsApp, STUG needs a connection to fetch *new* posts, send *new*
messages, or install for the first time. Offline, you read and compose; you
don't receive.

## Install and share

- **Install**: the app is a PWA (manifest + service worker + icons). Tap
  "Install STUG" in the Profile tab, or use the browser menu → "Add to Home
  screen".
- **Share**: the Profile tab has "Share STUG with a friend" (Web Share API, or
  copies the link). A friend can get STUG over WhatsApp, ShareIt, Xender or
  Bluetooth — that first download is the only one that costs data.
- **APK**: an `.apk` cannot be produced inside this environment. Paste the STUG
  link into PWABuilder.com to wrap the same PWA as an APK for ShareIt.

## Stack

- `client/` — React + Vite single-page app (`client/src/store.js` is the
  offline store/outbox, `client/src/db.js` is IndexedDB, `client/public/sw.js`
  is the service worker).
- `server/` — Express API (`server/app.js`) plus JSON file storage
  (`server/store.js`, data at `data/stug.json`, override with `STUG_DATA_DIR`),
  serving the built client from `dist/`.

## Scripts

```bash
npm install
npm run dev      # Vite dev server on :5173, proxies /api to :3000
npm run build    # builds client/ into dist/
npm start        # Express server on 0.0.0.0:$PORT (default 3000) + dist/
npm test         # node --test tests/
node tests/offline-browser.mjs   # airplane-mode browser check (needs the
                                 # harness Playwright runtime + a fresh build)
```

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | liveness |
| GET | `/api/bootstrap` | posts, reels, chats |
| POST | `/api/posts` | create post (accepts offline `likes`/`comments`) |
| POST | `/api/posts/:id/like` | toggle like for `userId` |
| POST | `/api/posts/:id/comments` | add comment |
| POST | `/api/reels/:id/like` | toggle reel like |
| POST | `/api/chats/:id/messages` | add chat message |

Chat replies are local, deterministic strings generated on the server so the demo
conversation feels alive — no AI provider or external service is called.

## Notes

- The profile is device-local (no sign-up). Phone-OTP login would need SMS
  provider credentials and is not wired in.
- Data lives on the container filesystem; AppJet's Free plan has no persistent
  disk, so stored posts can reset on a redeploy.
