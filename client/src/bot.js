// Client-side built-in STUG bot used when the phone is offline (or the server
// cannot be reached). It never pretends to be a live AI provider.

const firstName = (name) => (name || 'friend').split(' ')[0] || 'friend'

export function builtinLocalReply(message, name = 'friend') {
  const text = String(message || '').trim()
  const q = text.toLowerCase()
  const person = firstName(name)

  if (!text) return 'Write a message and I will help.'
  if (/^(hi|hello|hey|hie|howzit|mhoroi|sawubona)\b/.test(q)) {
    return `Hey ${person}! I am the built-in STUG bot. I work even with no data — ask me for caption ideas, chat replies, or tips to save bundles.`
  }
  if (/(caption|video|reel|tiktok)/.test(q)) {
    return `Caption ideas for your video:\n• "No data, no problem — STUG still plays."\n• "One download, endless scrolls."\n• "Offline mode, online vibes."\n• "Shot on my phone, saved for my people."`
  }
  if (/(data|bundle|offline|airtime|mb)/.test(q)) {
    return `Tips to save data on STUG:\n1. Open STUG once with data so everything is saved on your phone.\n2. Turn on "Reduced data mode" in Settings to stop videos autoplaying.\n3. Keep the app installed — it opens offline from your home screen.`
  }
  if (/(reply|message|chat|text)/.test(q)) {
    return `A friendly reply you can send:\n"Sharp! I saw your message. I'm low on bundles right now — I'll reply properly when I get data, but STUG still shows me everything offline."`
  }
  if (/(what can|help|feature|stug do)/.test(q)) {
    return 'STUG lets you post, watch vertical reels, chat and use this AI bot even with no data. Save posts and chats on your phone, add people by phone number, and change themes or privacy in Settings.'
  }
  if (/(invite|friend|phone|number|add people)/.test(q)) {
    return 'Go to Chats → Add by phone number. If your friend is on STUG they appear instantly; if not, send them an invite link over WhatsApp or ShareIt.'
  }
  if (/(thank|thanks|nzw|tenda)/.test(q)) {
    return `You are welcome, ${person}! Anything else I can help with?`
  }
  return `Got it, ${person}. I'm the built-in offline STUG bot, so my answers are simple. Ask me for video caption ideas, reply suggestions or tips to save data. When you are online with an AI key configured, my live answers are even smarter.`
}
