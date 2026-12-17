import { loadStore, saveStore } from './store.js'

const people = {
  tendai: { id: 'u_tendai', name: 'Tendai Moyo', handle: 'tendai', color: '#6c5ce7' },
  chipo: { id: 'u_chipo', name: 'Chipo Ncube', handle: 'chipo', color: '#e84393' },
  farai: { id: 'u_farai', name: 'Farai Banda', handle: 'farai', color: '#00b894' },
  nyasha: { id: 'u_nyasha', name: 'Nyasha Dube', handle: 'nyasha', color: '#0984e3' },
  tafara: { id: 'u_tafara', name: 'Tafara Sibanda', handle: 'tafara', color: '#fdcb6e' }
}

const SEED_VIDEOS = {
  reel_seed_1: '/reels/r1.webm',
  reel_seed_2: '/reels/r2.webm',
  reel_seed_3: '/reels/r3.webm',
  reel_seed_4: '/reels/r4.webm'
}

const phoneBook = [
  { ...people.tendai, phone: '+263771234501' },
  { ...people.chipo, phone: '+263771234502' },
  { ...people.farai, phone: '+263771234503' },
  { ...people.nyasha, phone: '+263771234504' },
  { ...people.tafara, phone: '+263771234505' }
]

const hoursAgo = (h) => Date.now() - h * 3600 * 1000

export function ensureSeed() {
  const store = loadStore()
  let changed = false

  // Directory entries only exist so seeded people can be found by phone number.
  // Real accounts added later are matched from store.users first.
  if (!Array.isArray(store.phoneBook) || store.phoneBook.length === 0) {
    store.phoneBook = phoneBook.map((entry) => ({ ...entry }))
    changed = true
  }

  if (store.posts.length || store.reels.length || store.chats.length) {
    // Existing stores created before vertical videos were added still need the
    // seeded reel videos attached.
    for (const reel of store.reels) {
      const video = SEED_VIDEOS[reel.id]
      if (video && !reel.video) {
        reel.video = video
        changed = true
      }
    }
    if (changed) saveStore()
    return
  }

  store.posts = [
    {
      id: 'post_seed_1',
      author: people.tendai,
      text: 'Welcome to STUG 🌍 Download it once, then it opens even with no data — your feed, reels and chats stay on the phone.',
      image: '',
      likes: ['u_chipo', 'u_farai'],
      comments: [{ id: 'c_seed_1', author: people.chipo, text: 'Tested with airplane mode on — it still opened!', ts: hoursAgo(4) }],
      ts: hoursAgo(6)
    },
    {
      id: 'post_seed_2',
      author: people.chipo,
      text: 'Sent the STUG link to my sister on ShareIt. She installed it with zero bundles and her feed still loads 🎉',
      image: '',
      likes: ['u_tendai', 'u_nyasha', 'u_tafara'],
      comments: [],
      ts: hoursAgo(9)
    },
    {
      id: 'post_seed_3',
      author: people.farai,
      text: 'Load shedding again 😩 Good thing STUG keeps my saved posts right here on the phone.',
      image: '',
      likes: ['u_tendai'],
      comments: [{ id: 'c_seed_2', author: people.tendai, text: 'Offline-first is the way.', ts: hoursAgo(10) }],
      ts: hoursAgo(11)
    },
    {
      id: 'post_seed_4',
      author: people.chipo,
      text: 'Mbare market walk from this morning 📸',
      image: '/reels/r3.jpg',
      likes: ['u_farai', 'u_tafara'],
      comments: [],
      ts: hoursAgo(14)
    },
    {
      id: 'post_seed_5',
      author: people.nyasha,
      text: 'New reels are up. Open the app, they are already cached — no data needed to watch them again.',
      image: '',
      likes: ['u_chipo'],
      comments: [],
      ts: hoursAgo(18)
    },
    {
      id: 'post_seed_6',
      author: people.tafara,
      text: 'Tip: tap "Install STUG" to add it to your home screen, switch mobile data off, then reopen. Still works.',
      image: '',
      likes: ['u_tendai', 'u_chipo', 'u_farai', 'u_nyasha'],
      comments: [],
      ts: hoursAgo(22)
    }
  ]

  store.reels = [
    { id: 'reel_seed_1', author: people.chipo, caption: 'Sunset drive over Harare 🌇', image: '/reels/r1.jpg', video: '/reels/r1.webm', likes: ['u_tendai', 'u_nyasha'], ts: hoursAgo(3) },
    { id: 'reel_seed_2', author: people.tendai, caption: 'Airplane mode on, STUG still opens ✈️', image: '/reels/r2.jpg', video: '/reels/r2.webm', likes: ['u_chipo', 'u_farai', 'u_tafara'], ts: hoursAgo(8) },
    { id: 'reel_seed_3', author: people.farai, caption: 'Sunday sadza and relish 🍲', image: '/reels/r3.jpg', video: '/reels/r3.webm', likes: ['u_chipo'], ts: hoursAgo(20) },
    { id: 'reel_seed_4', author: people.nyasha, caption: 'Dance practice for the weekend show 💃', image: '/reels/r4.jpg', video: '/reels/r4.webm', likes: ['u_tendai', 'u_tafara'], ts: hoursAgo(26) }
  ]

  store.chats = [
    {
      id: 'chat_seed_1',
      contact: people.chipo,
      messages: [
        { id: 'm_seed_1', sender: 'them', text: 'Taura, do you have bundles? Mine are finished', ts: hoursAgo(5) },
        { id: 'm_seed_2', sender: 'them', text: 'Send me that STUG app you were talking about', ts: hoursAgo(4.9) },
        { id: 'm_seed_3', sender: 'me', text: 'Download it once, then it works offline. I will send the link', ts: hoursAgo(4.8) }
      ]
    },
    {
      id: 'chat_seed_2',
      contact: people.tendai,
      messages: [
        { id: 'm_seed_4', sender: 'them', text: 'Did you see the new posts? STUG opened even when my data ran out 😳', ts: hoursAgo(2) },
        { id: 'm_seed_5', sender: 'me', text: 'Yep, cached on the phone. Syncs when I get data back', ts: hoursAgo(1.9) }
      ]
    }
  ]

  store.seq = 0
  saveStore()
}
