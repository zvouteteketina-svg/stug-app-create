// Injects the hashed build bundle (dist/assets/*) into dist/sw.js so the service
// worker precaches the JavaScript and CSS the app needs to open offline.
import fs from 'node:fs'
import path from 'node:path'

const dist = path.resolve('dist')
const assetsDir = path.join(dist, 'assets')
const swPath = path.join(dist, 'sw.js')

const assets = fs.existsSync(assetsDir)
  ? fs
      .readdirSync(assetsDir)
      .filter((name) => /\.(js|css|svg|woff2?)$/.test(name))
      .map((name) => `/assets/${name}`)
  : []

if (!fs.existsSync(swPath)) {
  console.error('[stug] dist/sw.js missing - run vite build first')
  process.exit(1)
}

let sw = fs.readFileSync(swPath, 'utf8')
const marker = 'const BUILD_ASSETS = []'
if (!sw.includes(marker)) {
  console.error('[stug] precache marker not found in dist/sw.js')
  process.exit(1)
}
sw = sw.replace(marker, `const BUILD_ASSETS = ${JSON.stringify(assets)}`)
fs.writeFileSync(swPath, sw)

console.log(`[stug] precaching ${assets.length} build asset(s): ${assets.join(', ')}`)
