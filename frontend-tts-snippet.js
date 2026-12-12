// Replace only the request body in your existing fetch(`${backendBaseUrl}/api/tts`, ...)
// Keep your existing backendBaseUrl and audio playback code.
body: JSON.stringify({
  text: data.reply,
  language: language || "hi",
  detectedEmotion: data.moodTag || "Calm"
})
