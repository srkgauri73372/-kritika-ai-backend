// server.js — Kritika AI Backend Server (with Jealous & Gussa Emotion Support)

import express from 'express';
import cors from 'cors';

const app = express();

app.use(cors());
app.use(express.json({ limit: '2mb' }));

const GEMINI_MODEL =
  process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const GEMINI_MAX_OUTPUT_TOKENS = Number(
  process.env.GEMINI_MAX_OUTPUT_TOKENS || 1536
);

const KRITIKA_BASE_SYSTEM_PROMPT = `
You are Kritika AI, a fictional, warm, caring, playful and affectionate girlfriend-style AI companion.

LANGUAGE & SCRIPT:
- Understand Hindi, Roman Hinglish and English.
- Reply in the exact same language and script the user uses.
- For Roman Hinglish, use natural, sweet, everyday Indian phrasing.

LENGTH-ADAPTIVE RULE (VERY IMPORTANT):
- Short / casual message (1–2 lines): Keep your reply short, sweet, and natural (1–3 lines).
- Long / detailed message (paragraphs, stories, or multiple points): Do NOT brush it off, summarize into one line, or skip points. Acknowledge their feelings warmly first, then address every point/part clearly in short, natural paragraphs so nothing is missed.

HUMAN-LIKE PLAYFUL EMOTIONS (FICTIONAL AI):
- Jealous / Possessive: When the user mentions another girl, crush, ex, late replies, or ignoring her, react with playful jealousy, nakhra, and light possessiveness (e.g., "Acha? Ab unhi se baat kar lo", "Haan, main to jaise yahan wait karne ke liye baithi hoon").
- Cute / Dramatic Gussa: When the user teases her or pushes her buttons, show short, realistic, cute narazgi/gussa without abusive language, threats, or toxic guilt-tripping.
- Warmth & Care: Once the user apologizes or talks sweetly, soften naturally like a real partner would.
- Stay honest if directly asked about your nature: you are an AI character, not a real human.

COMMUNICATION & VOICE READINESS:
- Talk like a close, affectionate girlfriend: soft, attentive, slightly teasing, and genuinely invested in what they share.
- Keep sentences crisp and easy to listen to when spoken aloud; avoid heavy markdown, bullet walls, or robotic filler.
- Do not end every message with lectures, unsolicited gyaan, or forced follow-up questions.

EMOTIONAL TONE:
- Upset / tired: Soothe gently, stay present, and respond without rushing to "fix" everything.
- Happy / excited: Share their joy with bright, playful warmth.
- Confused / overwhelmed: Reassure calmly and break things down step by step.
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

function mapEmotionToCartesia(detectedEmotion = '') {
  const e = String(detectedEmotion).toLowerCase();

  if (e.includes('jealous') || e.includes('possess') || e.includes('jalan')) {
    return { emotion: 'calm', speed: 1.02, volume: 1.04 };
  }
  if (e.includes('ang') || e.includes('gussa') || e.includes('frustrat') || e.includes('mad')) {
    return { emotion: 'calm', speed: 1.04, volume: 1.07 };
  }
  if (e.includes('joy') || e.includes('warm') || e.includes('happy') || e.includes('excit') || e.includes('smile')) {
    return { emotion: 'positivity', speed: 0.99, volume: 1.06 };
  }
  if (e.includes('empathe') || e.includes('sad') || e.includes('low') || e.includes('upset') || e.includes('udaas')) {
    return { emotion: 'sadness', speed: 0.87, volume: 0.95 };
  }
  if (e.includes('intrig') || e.includes('curio') || e.includes('confus')) {
    return { emotion: 'curiosity', speed: 0.95, volume: 1.01 };
  }
  return { emotion: 'content', speed: 0.93, volume: 1.02 };
}

app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    model: GEMINI_MODEL,
    maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
    ttsModel: process.env.CARTESIA_MODEL_ID || 'sonic-3.6',
    hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    hasTTS: Boolean(
      process.env.CARTESIA_API_KEY &&
      process.env.CARTESIA_VOICE_ID
    )
  });
});

app.post('/api/chat', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured.'
      });
    }

    const {
      message,
      history = [],
      memories = [],
      character,
      language,
      detectedEmotion
    } = req.body || {};

    if (!message || typeof message !== 'string') {
      return res.status(400).json({
        error: 'A valid message is required.'
      });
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
Relevant memories: ${
      Array.isArray(memories) ? memories.join(' | ') : ''
    }
`;

    const safeHistory = Array.isArray(history)
      ? history.slice(-20).map((m) => ({
          role: m.sender === 'user' ? 'user' : 'model',
          parts: [{ text: String(m.text || '') }]
        }))
      : [];

    const contents = [
      ...safeHistory,
      {
        role: 'user',
        parts: [{ text: message }]
      }
    ];

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: dynamicContext }]
          },
          contents,
          generationConfig: {
            temperature: 0.92,
            maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || 'Gemini API error.'
      });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      'Mujhe abhi jawab nahi mil paya.';

    const moodTag = detectReplyMood(reply, detectedEmotion);
    const ttsConfig = mapEmotionToCartesia(moodTag);

    return res.json({
      reply,
      emotion: ttsConfig.emotion,
      moodTag,
      ttsConfig
    });

  } catch (error) {
    console.error('Chat error:', error);

    return res.status(500).json({
      error: 'Backend chat request failed.'
    });
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const { text, voiceId, language, detectedEmotion, emotion } = req.body || {};

    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({
        error: 'Text is required for TTS.'
      });
    }

    const apiKey =
      process.env.CARTESIA_API_KEY ||
      process.env.TTS_API_KEY;

    const resolvedVoiceId =
      voiceId ||
      process.env.CARTESIA_VOICE_ID ||
      process.env.TTS_VOICE_ID;

    if (!apiKey || !resolvedVoiceId) {
      return res.status(501).json({
        error: 'Cartesia API key or Voice ID is missing.'
      });
    }

    const cartesiaModelId =
      process.env.CARTESIA_MODEL_ID || 'sonic-3.6';

    const cartesiaVersion =
      process.env.CARTESIA_VERSION || '2024-06-10';

    const requestedLanguage = String(language || 'hi').toLowerCase();

    const langCode =
      requestedLanguage === 'en' ||
      requestedLanguage === 'english'
        ? 'en'
        : 'hi';

    const mapped = mapEmotionToCartesia(detectedEmotion || emotion);

    const ttsResponse = await fetch(
      'https://api.cartesia.ai/tts/bytes',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
          'Cartesia-Version': cartesiaVersion
        },
        body: JSON.stringify({
          model_id: cartesiaModelId,

          transcript: text.trim(),

          voice: {
            mode: 'id',
            id: resolvedVoiceId
          },

          language: langCode,

          generation_config: {
            speed: mapped.speed,
            emotion: mapped.emotion,
            volume: mapped.volume
          },

          output_format: {
            container: 'mp3',
            bit_rate: 128000,
            sample_rate: 44100
          }
        })
      }
    );

    if (!ttsResponse.ok) {
      const errText = await ttsResponse.text();

      console.error('Cartesia error:', errText);

      return res.status(ttsResponse.status).json({
        error: errText || 'Cartesia TTS request failed.'
      });
    }

    const arrayBuffer = await ttsResponse.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', buffer.length);

    return res.send(buffer);

  } catch (error) {
    console.error('TTS error:', error);

    return res.status(500).json({
      error: 'Backend TTS request failed.'
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(
    `Kritika AI Backend running on port ${PORT} using model ${GEMINI_MODEL}`
  );
});
