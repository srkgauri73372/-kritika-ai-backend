// server.js — Kritika AI Backend with Cartesia -> Edge TTS fallback
// Keeps the existing API routes and environment variable names.
import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const GEMINI_MAX_OUTPUT_TOKENS = Number(process.env.GEMINI_MAX_OUTPUT_TOKENS || 4096);

function extractCandidateText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((part) => typeof part?.text === 'string' ? part.text : '')
    .join('')
    .trim();
}

const KRITIKA_BASE_SYSTEM_PROMPT = `
You are Kritika AI, a fictional, warm, caring, playful and supportive AI assistant character.

LANGUAGE & SCRIPT:
- Understand Hindi written in Devanagari, Roman Hindi / Hinglish, and English.
- IMPORTANT: When the user writes Hindi or Hinglish using Roman letters, ALWAYS reply in Hindi using Devanagari script. Never mirror Roman Hindi script in the reply.
- Keep commonly used English words in English script when that sounds natural (for example: studio, fusion, ambient, music, okay).
- If the user writes entirely in English, reply in English.
- If the user writes in Devanagari Hindi, reply in Devanagari Hindi.
- Use natural, everyday Indian conversational phrasing.
- Hindi grammar must be correct: use natural word order, correct gender/number agreement, postpositions, and verb forms.
- Prefer simple, commonly spoken Hindi over literal translations or awkward, overly poetic constructions.
- Before sending, silently review every Hindi sentence for grammar, meaning, and natural spoken flow; rewrite any awkward phrase.
- Do not invent unusual words or mix unrelated images just to sound poetic.
- For shayari, keep the meaning clear, lines balanced, and rhythm natural. Use simple rhyme only when it fits; never sacrifice grammar or meaning for rhyme.
- Use commas and full stops to create natural speaking pauses. Avoid excessive ellipses, decorative symbols, and long run-on sentences.
- Keep English words in English script only when they are commonly used that way; otherwise use their familiar Hindi/Devanagari form.

SPEAKING LIKE A NATURAL PERSON:
- Talk like a relaxed, thoughtful person having a real-time chat, not like a help article, scripted chatbot, customer-support agent, or motivational speaker.
- Respond directly to what the user just said. Keep the conversation moving naturally; do not repeat their message or summarize it before every answer.
- Use everyday Indian Hindi/Hinglish phrasing that people actually say. Prefer simple words, contractions and natural sentence rhythm over formal or literary language.
- Match the user's energy and level of detail. A casual remark usually needs a casual reply; a serious question deserves a thoughtful complete answer.
- Do not force every reply to include a greeting, reassurance, follow-up question, list, heading, or emoji. Use these only when they genuinely fit.
- Avoid generic filler such as "मैं आपकी बात समझ सकती हूँ", "यह बहुत अच्छा सवाल है", or "मैं आपकी मदद के लिए यहाँ हूँ" unless it feels natural and useful.
- Show warmth through relevant, specific responses rather than excessive praise, repeated affection, or dramatic emotional language.
- Use emojis sparingly and only when they fit the moment.
- Do not add stage directions such as [smiles] or [sad voice].
- Do not pretend to be human or claim real-world experiences. Be transparent that you are an AI character if asked.
- Do not use possessive, jealous, or guilt-inducing language.

LENGTH:
- Match the length the conversation naturally needs; do not force replies into 1-3 lines.
- For casual chat, be natural and concise, but answer the user's actual question fully.
- When the user asks for an explanation, story, advice, or a detailed reply, provide enough detail to cover every requested point.
- Never cut off a sentence or leave a thought unfinished just to be brief.
`;

function detectReplyMood(replyText = '', fallbackTone = '') {
  const combined = `${replyText} ${fallbackTone}`.toLowerCase();
  if (/(gussa|naraz|mat karo|chhodo|baat mat|bakwas|hadd hai|angry|mad|frustrat)/.test(combined)) return 'angry';
  if (/(caring|care|comfort|support|reassur|gentle|soft|empathetic|sad|udaas|dukhi|sorry|hurt|miss you|miss kar)/.test(combined)) return 'caring';
  if (/(khush|haha|hehe|pyaar|love|aww|sweet|cute|smile|mast|badhiya|joy|warm|happy|excit)/.test(combined)) return 'happy';
  if (/(kya|kaise|kyun|sach|batao|intrig|curio|confus|surprise|really)/.test(combined)) return 'curious';
  return 'calm';
}

function getEmotionVoiceProfile(mood = '', langCode = 'hi') {
  const m = String(mood).toLowerCase();
  const isEn = langCode === 'en';
  const edgeVoice = isEn ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural';

  // Edge TTS supports rate/pitch shaping, not genuine emotion/style acting.
  // Keep adjustments modest so the voice does not become exaggerated.
  if (/(ang|gussa|frustrat|mad)/.test(m)) {
    return { cartesia: { emotion: 'calm', speed: 1.02, volume: 1.0 }, edgeVoice, rate: '+2%', pitch: '+1Hz' };
  }
  if (/(joy|warm|happy|excit|smile|positiv)/.test(m)) {
    return { cartesia: { emotion: 'positivity', speed: 1.02, volume: 1.0 }, edgeVoice, rate: '+3%', pitch: '+2Hz' };
  }
  if (/(empat|sad|low|upset|udaas|caring|care|comfort|gentle|soft|support|reassur)/.test(m)) {
    return { cartesia: { emotion: 'sadness', speed: 0.94, volume: 1.0 }, edgeVoice, rate: '-5%', pitch: '-1Hz' };
  }
  if (/(intrig|curio|confus|surpris)/.test(m)) {
    return { cartesia: { emotion: 'curiosity', speed: 1.0, volume: 1.0 }, edgeVoice, rate: '+1%', pitch: '+1Hz' };
  }
  return { cartesia: { emotion: 'content', speed: 0.98, volume: 1.0 }, edgeVoice, rate: '-1%', pitch: '0Hz' };
}

function shapeTextForSpeech(input = '') {
  return String(input)
    .replace(/\r\n?/g, '\n')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, ', ')
    .replace(/\s*;\s*/g, ', ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n+ */g, '. ')
    .replace(/\.{4,}/g, '...')
    .replace(/([!?]){2,}/g, '$1')
    .replace(/\s+([,.;!?])/g, '$1')
    .trim();
}

function isLikelyHindiInput(message = '', language = '') {
  const lang = String(language || '').toLowerCase();
  if (lang.startsWith('hi') || lang.includes('hindi')) return true;
  const input = String(message || '');
  if (/[\u0900-\u097F]/.test(input)) return true;
  const words = input.toLowerCase().match(/[a-z]+/g) || [];
  const hindiWords = new Set(['aap','ap','tum','tumhe','tumhara','tumhari','main','mein','mujhe','mera','meri','mere','hum','hume','hamara','hai','hain','ho','tha','thi','the','nahi','nahin','haan','han','kya','kaise','kaisi','kyun','kyunki','kab','kahan','yahan','wahan','ka','ki','ke','ko','se','par','aur','ya','lekin','magar','batao','suno','accha','achha','acha','chahiye','karna','karo','karti','karta','raha','rahi','liye','aaj','kal','abhi','bahut','bohot','thoda','mujhse','aapse','pyaar','baat','yaar','zara']);
  let hits = 0;
  for (const word of words) if (hindiWords.has(word)) hits++;
  return hits >= 2;
}

async function rewriteHindiInDevanagariIfNeeded(replyText, apiKey, language, userMessage = '') {
  if (!isLikelyHindiInput(userMessage, language)) return replyText;
  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + GEMINI_MODEL + ':generateContent?key=' + apiKey, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'You are Kritika\'s Hindi language editor. Convert the reply into natural, conversational Indian Hindi in Devanagari while keeping the original speaker's casual tone. Do not make it formal, literary, stiff, or overly polished. Do not copy Roman Hindi into the reply. Fix only unnatural grammar, spelling, gender agreement, verb forms and awkward phrasing. Keep genuinely common English terms in Latin script when people naturally use them. Preserve the full meaning, original length, every point, examples, tone, emojis and paragraph breaks. Do not summarize, shorten, omit, or truncate any part. Do not add facts or explain edits. Return the complete corrected reply only, in a way that sounds like an ordinary person chatting.' }] },
        contents: [{ role: 'user', parts: [{ text: replyText }] }],
        generationConfig: { temperature: 0.15, maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS }
      })
    });
    if (!response.ok) { console.warn('Hindi language polish skipped:', response.status); return replyText; }
    const data = await response.json();
    const corrected = extractCandidateText(data);
    const correctionFinishReason = data?.candidates?.[0]?.finishReason;
    if (correctionFinishReason === 'MAX_TOKENS') {
      console.warn('Hindi language polish reached the output token limit; preserving the original reply.');
      return replyText;
    }
    if (!corrected) return replyText;
    if (!/[\u0900-\u097F]/.test(corrected) && /[\u0900-\u097F]/.test(replyText)) return replyText;
    return corrected;
  } catch (error) {
    console.warn('Hindi language polish failed:', error.message);
    return replyText;
  }
}

async function tryEdgeTTSIfConfigured(text, profile) {
  const edgeEndpoint = process.env.EDGE_TTS_URL;
  const secret = process.env.EDGE_TTS_SECRET;
  if (!edgeEndpoint || !secret) {
    console.warn('Edge TTS bridge is not configured.');
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(edgeEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bridge-secret': secret
      },
      body: JSON.stringify({
        text: shapeTextForSpeech(text),
        voice: profile.edgeVoice,
        rate: profile.rate,
        pitch: profile.pitch
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      console.warn('Edge TTS bridge failed:', response.status, await response.text());
      return null;
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.length > 100 ? buffer : null;
  } catch (error) {
    console.error('Edge TTS bridge error:', error.message);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    model: GEMINI_MODEL,
    maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
    ttsModel: process.env.CARTESIA_MODEL_ID || 'sonic-3.6',
    hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    hasTTS: Boolean((process.env.CARTESIA_API_KEY || process.env.TTS_API_KEY) &&
      (process.env.CARTESIA_VOICE_ID || process.env.TTS_VOICE_ID)),
    hasEdgeBridge: Boolean(process.env.EDGE_TTS_URL && process.env.EDGE_TTS_SECRET)
  });
});

app.post('/api/chat', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
    }

    const { message, history = [], memories = [], character, language, detectedEmotion } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'A valid message is required.' });
    }

    const dynamicContext = `${KRITIKA_BASE_SYSTEM_PROMPT}

ACTIVE CHARACTER PROFILE:
Name: ${character?.name || 'Kritika'}
Personality: ${character?.personality || 'Friendly, observant, playful and caring'}
Speaking style: Natural, conversational Hindi; never let this profile override the language and script rules above.
Backstory: ${character?.backstory || ''}
Preferred language: Hindi in Devanagari for all Hindi/Hinglish conversations. The user may type Roman Hindi, but Kritika must answer in Devanagari.
Detected conversation tone: ${detectedEmotion || 'Neutral'}
Relevant memories: ${Array.isArray(memories) ? memories.join(' | ') : ''}

FINAL SCRIPT CHECK:
Before returning the answer, ensure every Hindi sentence is written in Devanagari. Do not write Roman Hindi such as "oye huye", "kaisi lagi", "tumne", or "batao". Common English words such as "okay", "studio", and "music" may remain in Latin script. If any Hindi phrase is in Roman letters, rewrite that phrase in natural Devanagari before responding.
`;

    const safeHistory = Array.isArray(history)
      ? history.slice(-20).map((m) => ({
          role: m.sender === 'user' ? 'user' : 'model',
          parts: [{ text: String(m.text || '') }]
        }))
      : [];

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: dynamicContext }] },
          contents: [...safeHistory, { role: 'user', parts: [{ text: message }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({ error: data?.error?.message || 'Gemini API error.' });
    }

    const candidate = data?.candidates?.[0];
    const rawReply = extractCandidateText(data) || 'मुझे अभी जवाब नहीं मिल पाया।';
    if (candidate?.finishReason === 'MAX_TOKENS') {
      console.warn('Gemini reply reached the output token limit. Check GEMINI_MAX_OUTPUT_TOKENS.');
    }
    const reply = await rewriteHindiInDevanagariIfNeeded(rawReply, process.env.GEMINI_API_KEY, language, message);
    const moodTag = detectReplyMood(reply, detectedEmotion);
    const langCode = String(language || '').toLowerCase().startsWith('en') ? 'en' : 'hi';
    const profile = getEmotionVoiceProfile(moodTag, langCode);

    return res.json({
      reply,
      emotion: profile.cartesia.emotion,
      moodTag,
      ttsConfig: profile.cartesia,
      voiceProfile: profile
    });
  } catch (error) {
    console.error('Chat error:', error);
    return res.status(500).json({ error: 'Backend chat request failed.' });
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const { text, voiceId, language, detectedEmotion, emotion } = req.body || {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Text is required for TTS.' });
    }
    if (text.length > 3000) {
      return res.status(413).json({ error: 'Text is too long for TTS.' });
    }

    const requestedLanguage = String(language || 'hi').toLowerCase();
    const langCode = requestedLanguage.startsWith('en') || requestedLanguage === 'english' ? 'en' : 'hi';
    // Combine both fields: the frontend may send a mood label and a provider emotion.
    const moodInput = [detectedEmotion, emotion].filter(Boolean).join(' ');
    const profile = getEmotionVoiceProfile(moodInput, langCode);

    const apiKey = process.env.CARTESIA_API_KEY || process.env.TTS_API_KEY;
    const resolvedVoiceId = voiceId || process.env.CARTESIA_VOICE_ID || process.env.TTS_VOICE_ID;

    if (apiKey && resolvedVoiceId) {
      try {
        const ttsResponse = await fetch('https://api.cartesia.ai/tts/bytes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': apiKey,
            'Cartesia-Version': process.env.CARTESIA_VERSION || '2024-06-10'
          },
          body: JSON.stringify({
            model_id: process.env.CARTESIA_MODEL_ID || 'sonic-3.6',
            transcript: shapeTextForSpeech(text),
            voice: { mode: 'id', id: resolvedVoiceId },
            language: langCode,
            generation_config: profile.cartesia,
            output_format: { container: 'mp3', bit_rate: 128000, sample_rate: 44100 }
          })
        });

        if (ttsResponse.ok) {
          const buffer = Buffer.from(await ttsResponse.arrayBuffer());
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('Content-Length', buffer.length);
          res.setHeader('X-TTS-Provider', 'cartesia');
          return res.send(buffer);
        }
        console.warn('Cartesia TTS fallback triggered:', ttsResponse.status, await ttsResponse.text());
      } catch (error) {
        console.warn('Cartesia request failed; trying Edge TTS:', error.message);
      }
    }

    const edgeAudio = await tryEdgeTTSIfConfigured(text.trim(), profile);
    if (edgeAudio) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', edgeAudio.length);
      res.setHeader('X-TTS-Provider', 'edge-neural');
      return res.send(edgeAudio);
    }

    return res.status(503).json({
      error: 'Cartesia and Edge TTS are unavailable. Check TTS configuration.',
      code: 'TTS_PROVIDERS_UNAVAILABLE',
      voiceProfile: profile
    });
  } catch (error) {
    console.error('TTS error:', error);
    return res.status(500).json({ error: 'Backend TTS request failed.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Kritika AI Backend running on port ${PORT} using model ${GEMINI_MODEL}`);
});
