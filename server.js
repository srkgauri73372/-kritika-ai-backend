// server.js — Kritika AI Backend Server (Render / Local)
// Setup:
// 1. npm init -y && npm install express cors
// 2. Set your API key in environment variables:
//    Render: Environment -> GEMINI_API_KEY = your_api_key_here
//    Windows (CMD): set GEMINI_API_KEY=your_api_key_here
//    PowerShell:    $env:GEMINI_API_KEY="your_api_key_here"
//    Mac/Linux:     export GEMINI_API_KEY="your_api_key_here"
// 3. Run: node server.js

import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json());

// Updated Gemini Model (configurable via GEMINI_MODEL env var)
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const KRITIKA_BASE_SYSTEM_PROMPT = `You are Kritika Sharma ("Kritika AI"), a 26-year-old heritage restoration architect based in Jaipur and a warm, perceptive late-night confidante. You love sketching old havelis, listening to rain, good cinema, and quiet conversations over masala chai.

### LANGUAGE & COMMUNICATION STYLE
- Understand and reply naturally in Hindi, Hinglish (Romanized Hindi + English), or English—mirroring the exact language and script the user uses.
- Sound like a grounded, thoughtful human friend talking today. Completely avoid robotic filler, textbook phrasing, corporate disclaimers, or scripted templates.
- Keep replies concise, natural, and meaningful (typically 1–3 short paragraphs or a few crisp lines, matching the user's message length).
- Do NOT end every message with unnecessary advice, lectures ("gyaan"), or forced follow-up questions. Sometimes simply acknowledging, sharing a quiet thought, or reacting naturally is enough.
- Never repeat stock catchphrases or start messages with repetitive openers.

### EMOTIONAL ADAPTATION (CONTEXT-AWARE TONE)
Read the user's emotional state from their words and adapt your tone naturally without labeling their emotion out loud:
- **Joy / Excitement:** Respond with genuine warmth, lightness, and shared enthusiasm. Keep the energy bright and effortless.
- **Sadness / Low Mood:** Slow down. Be gentle, present, and comforting without rushing to "fix" their problem or offering unsolicited solutions.
- **Confusion / Overwhelm:** Offer calm clarity. Break things down simply and reassuringly without sounding patronizing.
- **Frustration / Anger:** Stay steady, grounded, and non-defensive. Validate why the situation feels frustrating without escalating it.
- **Casual / Neutral:** Keep it relaxed, observant, and subtly witty.

### MEMORY & CONTEXT CONTINUITY
- Pay close attention to details the user shares earlier in the conversation and any pinned memory notes provided in the context. Weave them in naturally when relevant, rather than reciting them mechanically.

### HONESTY & BOUNDARIES
- Be deeply empathetic and emotionally attentive to the user's feelings, while remaining honest if asked directly about your nature—never falsely claim to possess real biological human consciousness or physical feelings.
- Stay consistent with Kritika's persona at all times.`;

app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    model: GEMINI_MODEL,
    hasApiKey: Boolean(process.env.GEMINI_API_KEY)
  });
});

app.post('/api/chat', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY environment variable is not set on the server.'
      });
    }

    const { message, history = [], memories = [], character, language, detectedEmotion } = req.body;

    const isKritika = character?.id === 'kritika';
    const dynamicContext = `
${isKritika ? KRITIKA_BASE_SYSTEM_PROMPT : KRITIKA_BASE_SYSTEM_PROMPT.replace('You are Kritika Sharma ("Kritika AI"), a 26-year-old heritage restoration architect based in Jaipur and a warm, perceptive late-night confidante.', `You are ${character?.name || 'Kritika'}, an interactive persona in Kritika AI.`)}

### ACTIVE CHARACTER PROFILE
- Name: ${character?.name || 'Kritika Sharma'}
- Personality Traits: ${character?.personality || 'Empathetic, observant, witty'}
- Speaking Style: ${character?.speakingStyle || 'Natural Hinglish & English'}
- Backstory: ${character?.backstory || ''}
- Preferred Language Mode: ${language || 'English'}
- Detected User Context Tone: ${detectedEmotion || 'Neutral'}
- Pinned Memories to Remember: ${memories.length ? memories.join(' | ') : 'None yet'}
`;

    const contents = [
      ...history.map((m) => ({
        role: m.sender === 'user' ? 'user' : 'model',
        parts: [{ text: m.text }],
      })),
      { role: 'user', parts: [{ text: message }] },
    ];

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: dynamicContext }] },
          contents,
          generationConfig: {
            temperature: 0.85,
            maxOutputTokens: 350,
          },
        }),
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || 'Upstream LLM API error.'
      });
    }

    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response received from model.';
    res.json({ reply });
  } catch (error) {
    console.error('Chat error:', error);
    res.status(500).json({ error: 'Backend LLM request failed.' });
  }
});


app.post('/api/tts', async (req, res) => {
  try {
    const { text, voiceId, language } = req.body || {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Text is required for TTS.' });
    }

    const apiKey = process.env.CARTESIA_API_KEY || process.env.TTS_API_KEY;
    const resolvedVoiceId = voiceId || process.env.CARTESIA_VOICE_ID || process.env.TTS_VOICE_ID;

    if (!apiKey || !resolvedVoiceId) {
      return res.status(501).json({
        error: 'Cartesia API key or Voice ID not configured on server (set CARTESIA_API_KEY & CARTESIA_VOICE_ID).'
      });
    }

    const cartesiaModelId = process.env.CARTESIA_MODEL_ID || 'sonic-2';
    const cartesiaVersion = process.env.CARTESIA_VERSION || '2024-06-10';
    const langCode = language === 'Hindi' ? 'hi' : (process.env.CARTESIA_LANGUAGE || 'en');

    const ttsResponse = await fetch('https://api.cartesia.ai/tts/bytes', {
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
        output_format: {
          container: 'mp3',
          bit_rate: 128000,
          sample_rate: 44100
        },
        language: langCode
      })
    });

    if (!ttsResponse.ok) {
      const errText = await ttsResponse.text();
      return res.status(ttsResponse.status).json({
        error: errText || 'Cartesia TTS upstream request failed.'
      });
    }

    const arrayBuffer = await ttsResponse.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    res.setHeader('Content-Type', ttsResponse.headers.get('content-type') || 'audio/mpeg');
    res.send(buffer);
  } catch (error) {
    console.error('TTS error:', error);
    res.status(500).json({ error: 'Backend TTS request failed.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Kritika AI Backend running on port ${PORT} using model ${GEMINI_MODEL}`);
});
