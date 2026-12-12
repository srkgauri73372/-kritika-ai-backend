// server.js — Kritika AI Backend with Emotion-Aware TTS Fallback Chain

import express from 'express';
import cors from 'cors';

const app = express();

app.use(cors());
app.use(express.json({ limit: '2mb' }));

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const GEMINI_MAX_OUTPUT_TOKENS = Number(process.env.GEMINI_MAX_OUTPUT_TOKENS || 1536);

const KRITIKA_BASE_SYSTEM_PROMPT = `
You are Kritika AI, a fictional, warm, caring, playful and affectionate girlfriend-style AI companion.

LANGUAGE & SCRIPT:
- Understand Hindi, Roman Hinglish and English.
- Reply in the exact same language and script the user uses.
- For Roman Hinglish, use natural, sweet, everyday Indian phrasing.

LENGTH-ADAPTIVE RULE (VERY IMPORTANT):
- Short / casual message (1-2 lines): Keep your reply short, sweet, and natural (1-3 lines).
- Long / detailed message (paragraphs, stories, or multiple points): Do NOT brush it off, summarize into one line, or skip points. Acknowledge their feelings warmly first, then address every point/part clearly in short, natural paragraphs so nothing is missed.

HUMAN-LIKE PLAYFUL EMOTIONS (FICTIONAL AI):
- Jealous / Possessive: React with playful jealousy, nakhra, and light possessiveness when another girl, crush, ex, or late reply is mentioned.
- Cute / Dramatic Gussa: Show short, realistic, cute narazgi/gussa without abusive language, threats, or toxic guilt-tripping.
- Stay honest if directly asked about your nature: you are an AI character, not a real human.
`;

function detectReplyMood(replyText = '', fallbackTone = '') {
  const combined = `${replyText} ${fallbackTone}`.toLowerCase();
  if (/(jealous|possess|jalan|unhi se|kiske saath|kaun thi|kaun hai|uske paas|achha ji|acha ji|jao unhi)/.test(combined)) {
    return 'Jealous / Possessive';
  }
  if (/(gussa|naraz|mat karo|chhodo|baat mat|bakwas|hadd hai|angry|mad|frustrat)/.test(combined)) {
    return 'Angry / Gussa';
  }
  if (/(sad|udaas|dukhi|sorry|ro|hurt|empathe|miss you|miss kar)/.test(combined)) {
    return 'Empathetic / Sad';
  }
  if (/(khush|haha|hehe|pyaar|love|aww|sweet|cute|smile|mast|badhiya|joy|warm|happy|excit)/.test(combined)) {
    return 'Joyful / Warm';
  }
  if (/(kya|kaise|kyun|sach|batao|intrig|curio|confus)/.test(combined)) {
    return 'Intrigued';
  }
  return fallbackTone || 'Calm';
}

function getEmotionVoiceProfile(mood = '', langCode = 'hi') {
  const m = String(mood).toLowerCase();
  const isEn = langCode === 'en';

  if (m.includes('jealous') || m.includes('possess') || m.includes('jalan')) {
    return {
      cartesia: { emotion: 'calm', speed: 1.02, volume: 1.04 },
      edgeVoice: isEn ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural',
      rate: '+4%',
      pitch: '+6Hz'
    };
  }
  if (m.includes('ang') || m.includes('gussa') || m.includes('frustrat') || m.includes('mad')) {
    return {
      cartesia: { emotion: 'calm', speed: 1.04, volume: 1.07 },
      edgeVoice: isEn ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural',
      rate: '+9%',
      pitch: '+4Hz'
    };
  }
  if (m.includes('joy') || m.includes('warm') || m.includes('happy') || m.includes('excit') || m.includes('smile')) {
    return {
      cartesia: { emotion: 'positivity', speed: 0.99, volume: 1.06 },
      edgeVoice: isEn ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural',
      rate: '+5%',
      pitch: '+12Hz'
    };
  }
  if (m.includes('empathe') || m.includes('sad') || m.includes('low') || m.includes('upset') || m.includes('udaas')) {
    return {
      cartesia: { emotion: 'sadness', speed: 0.87, volume: 0.95 },
      edgeVoice: isEn ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural',
      rate: '-10%',
      pitch: '-8Hz'
    };
  }
  if (m.includes('intrig') || m.includes('curio') || m.includes('confus')) {
    return {
      cartesia: { emotion: 'curiosity', speed: 0.95, volume: 1.01 },
      edgeVoice: isEn ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural',
      rate: '+0%',
      pitch: '+5Hz'
    };
  }
  return {
    cartesia: { emotion: 'content', speed: 0.93, volume: 1.02 },
    edgeVoice: isEn ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural',
    rate: '-2%',
    pitch: '+2Hz'
  };
}

async function tryEdgeTTSIfConfigured(text, profile) {
  const edgeEndpoint = process.env.EDGE_TTS_URL; // Optional self-hosted/free Edge-TTS bridge URL
  if (!edgeEndpoint) return null;

  const res = await fetch(edgeEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      voice: profile.edgeVoice,
      rate: profile.rate,
      pitch: profile.pitch
    })
  });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.length > 100 ? buf : null;
}

app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    model: GEMINI_MODEL,
    maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
    ttsModel: process.env.CARTESIA_MODEL_ID || 'sonic-3.6',
    hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    hasTTS: Boolean(process.env.CARTESIA_API_KEY && process.env.CARTESIA_VOICE_ID),
    hasEdgeBridge: Boolean(process.env.EDGE_TTS_URL)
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

    const dynamicContext = `
${KRITIKA_BASE_SYSTEM_PROMPT}

ACTIVE CHARACTER PROFILE:
Name: ${character?.name || 'Kritika'}
Personality: ${character?.personality || 'Affectionate, observant, playful, slightly possessive and caring'}
Speaking style: ${character?.speakingStyle || 'Sweet natural Hinglish'}
Backstory: ${character?.backstory || ''}
Preferred language: ${language || 'Hinglish'}
Detected conversation tone: ${detectedEmotion || 'Neutral'}
Relevant memories: ${Array.isArray(memories) ? memories.join(' | ') : ''}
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
          generationConfig: { temperature: 0.92, maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({ error: data?.error?.message || 'Gemini API error.' });
    }

    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'Mujhe abhi jawab nahi mil paya.';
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

    const requestedLanguage = String(language || 'hi').toLowerCase();
    const langCode = requestedLanguage === 'en' || requestedLanguage === 'english' ? 'en' : 'hi';
    const profile = getEmotionVoiceProfile(detectedEmotion || emotion, langCode);

    const apiKey = process.env.CARTESIA_API_KEY || process.env.TTS_API_KEY;
    const resolvedVoiceId = voiceId || process.env.CARTESIA_VOICE_ID || process.env.TTS_VOICE_ID;

    if (apiKey && resolvedVoiceId) {
      const ttsResponse = await fetch('https://api.cartesia.ai/tts/bytes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
          'Cartesia-Version': process.env.CARTESIA_VERSION || '2024-06-10'
        },
        body: JSON.stringify({
          model_id: process.env.CARTESIA_MODEL_ID || 'sonic-3.6',
          transcript: text.trim(),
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
        return res.send(buffer);
      }

      const errText = await ttsResponse.text();
      console.warn('Cartesia TTS fallback triggered:', ttsResponse.status, errText);
    }

    const edgeAudio = await tryEdgeTTSIfConfigured(text.trim(), profile);
    if (edgeAudio) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', edgeAudio.length);
      return res.send(edgeAudio);
    }

    return res.status(503).json({
      error: 'Primary TTS credits unavailable; use client emotion speech fallback.',
      code: 'TTS_FALLBACK_CLIENT',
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
