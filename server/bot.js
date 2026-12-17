// Built-in STUG bot. Used when no AI provider key is configured and as a
// fallback when a live provider call fails. It never invents live-AI claims.

const firstName = (user) => (user?.name || 'friend').split(' ')[0] || 'friend'

export function botSystemPrompt(user) {
  return [
    'You are STUG AI, the assistant inside STUG, an offline-first social app for people who run out of mobile data.',
    'Keep answers short, friendly and practical (max 4 sentences or a small list).',
    'STUG can: show a feed of posts and vertical auto-playing videos, let people post text/photo/video, chat with people, add people by username or phone number, use an offline built-in STUG bot, and change settings like theme and data saver.',
    'Posts, chats and settings are saved on the phone; changes made offline upload when data returns.',
    `The signed-in user is ${user?.name || 'a STUG user'} (@${user?.handle || 'guest'}).`
  ].join(' ')
}

export function builtinReply(message, user) {
  const name = firstName(user)
  const text = String(message || '').trim()
  const t = text.toLowerCase()

  if (!text) return 'Type a question and I will help you out.'

  if (/^(hi|hello|hey+|howzit|mhoro|hola|yo)\b/.test(t)) {
    return `Hi ${name}! I'm STUG's built-in bot. I can help with posting videos, offline mode, phone-number invites and settings. What do you want to do?`
  }

  if (/\b(offline|no data|bundles|airplane|sync|save|saved)\b/.test(t)) {
    return 'STUG keeps posts, reels, chats and your sign-in on the phone. With no data you can still read and write — anything new waits in the outbox and uploads by itself when data comes back.'
  }

  if (/\b(caption|idea|caption for|write.*video|video idea)\b/.test(t)) {
    return 'Try a short caption like "Sunset drive over Harare 🌇" or "Sunday sadza and relish 🍲". Keep it under 8 words and add one emoji so it reads well in the vertical feed.'
  }

  if (/\b(video|reel|reels|tiktok|vertical|autoplay|auto-play|watch)\b/.test(t)) {
    return 'Open the Reels tab: vertical videos play automatically as you swipe up, and you can tap to pause or mute. Open a video in Feed and tap it to watch full size too.'
  }

  if (/\b(phone|number|contact|contacts|invite|sms|add)\b/.test(t)) {
    return 'Go to Chats → Add by phone number. Pick a contact from your phone or import a .vcf file, look up the number, then tap Add to chats. If they are not on STUG yet, you can share an invite link.'
  }

  if (/\b(setting|settings|theme|dark|light|privacy|notification|data saver)\b/.test(t)) {
    return 'Open the Settings tab. There you can edit your profile, switch dark or light theme, turn video auto-play or data saver on and off, and control whether people can find you by phone number.'
  }

  if (/\b(post|feed|comment|like|photo|image)\b/.test(t)) {
    return 'In Feed, type your message and optionally add a photo link or a video from your phone, then tap Post. If you post offline it saves on the phone and uploads when data returns.'
  }

  if (/\b(who are you|what can you do|help|how do|how can)\b/.test(t)) {
    return `I'm STUG's built-in bot, ${name}. Ask me about offline mode, posting videos, adding people by phone number, or settings. I always answer even with no data.`
  }

  const topic = text.length > 80 ? `${text.slice(0, 80)}…` : text
  return `Good question: "${topic}". I'm answering from STUG's built-in bot right now. For live back-and-forth AI replies, add an AI provider key in Settings → Environment variables; meanwhile ask me about offline mode, videos, chats or settings.`
}
