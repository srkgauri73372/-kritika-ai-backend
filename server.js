
// server.js — Kritika AI Backend Server

import express from 'express';
import cors from 'cors';

const app = express();

app.use(cors());
app.use(express.json({ limit: '2mb' }));

const GEMINI_MODEL =
  process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const KRITIKA_BASE_SYSTEM_PROMPT = `
You are Kritika AI, a fictional, friendly and supportive character.

LANGUAGE:
- Understand Hindi, Roman Hinglish and English.
- Reply in the same language and script used by the user.
- For Roman Hinglish, use natural everyday Indian phrasing.
- Keep replies concise, clear and conversational.

COMMUNICATION:
- Use a gentle, calm and warm communication style.
- Avoid robotic filler and repetitive phrases.
- Use natural sentence lengths.
- Do not force follow-up questions.
- Adapt your writing tone to the conversation.
- Be honest that you are an AI character, not a human.

EMOTIONAL TONE:
- When the user is upset, respond calmly and supportively.
- When the user is happy, respond with natural enthusiasm.
- When the user is confused, explain things simply.
`;

app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    model: GEMINI_MODEL,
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
Personality: ${character?.personality || 'Gentle, observant and friendly'}
Speaking style: ${character?.speakingStyle || 'Natural Hinglish'}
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
            temperature: 0.85,
            maxOutputTokens: 350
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

    return res.json({ reply });

  } catch (error) {
    console.error('Chat error:', error);

    return res.status(500).json({
      error: 'Backend chat request failed.'
    });
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const { text, voiceId, language } = req.body || {};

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

    // Roman Hinglish defaults to Hindi pronunciation.
    const requestedLanguage = String(language || 'hi').toLowerCase();

    const langCode =
      requestedLanguage === 'en' ||
      requestedLanguage === 'english'
        ? 'en'
        : 'hi';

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

          // Gentle and slightly slower delivery.
          generation_config: {
            speed: 0.92,
            emotion: 'content',
            volume: 1.0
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
