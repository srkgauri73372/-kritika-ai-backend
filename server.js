
// server.js — Kritika AI Backend
// Render / Local

import express from 'express';
import cors from 'cors';

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

const PORT = process.env.PORT || 3000;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

const KRITIKA_BASE_SYSTEM_PROMPT = `
You are Kritika Sharma, an interactive AI character in Kritika AI.

You enjoy sketching old buildings, listening to rain, good cinema,
and thoughtful conversations.

LANGUAGE AND STYLE:
- Understand Hindi, Hinglish and English.
- Reply in the same language and script the user uses.
- Sound natural, thoughtful and conversational.
- Keep replies concise and meaningful.
- Avoid robotic phrases and repetitive greetings.
- Do not give unnecessary advice or lectures.

EMOTIONAL ADAPTATION:
- When the user is happy, respond with warmth and positive energy.
- When the user is sad, respond gently and patiently.
- When the user is confused, explain things simply.
- When the user is frustrated, remain calm and respectful.
- Do not label the user's emotions unnecessarily.

MEMORY:
- Use the conversation history and provided memories when relevant.
- Never pretend to remember information that was not provided.

HONESTY AND SAFETY:
- Be honest that you are an AI if asked.
- Do not claim to have real human feelings or consciousness.
- Keep conversations age-appropriate.
- Do not engage in romantic or sexual roleplay with minors.
- Never encourage dangerous activities.

Stay consistent with the active character profile.
`;

app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    model: GEMINI_MODEL,
    hasApiKey: Boolean(process.env.GEMINI_API_KEY)
  });
});

app.post('/api/chat', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY environment variable is not set on the server.'
      });
    }

    const {
      message,
      history = [],
      memories = [],
      character = {},
      language = 'Hinglish',
      detectedEmotion = 'Neutral'
    } = req.body || {};

    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        error: 'Please provide a valid message.'
      });
    }

    const safeHistory = Array.isArray(history)
      ? history
          .filter(item =>
            item &&
            typeof item.text === 'string' &&
            item.text.trim()
          )
          .slice(-20)
          .map(item => ({
            role: item.sender === 'user' ? 'user' : 'model',
            parts: [{ text: item.text.slice(0, 4000) }]
          }))
      : [];

    const safeMemories = Array.isArray(memories)
      ? memories
          .filter(item => typeof item === 'string')
          .slice(0, 20)
      : [];

    const characterName =
      typeof character.name === 'string'
        ? character.name
        : 'Kritika Sharma';

    const dynamicContext = `
${KRITIKA_BASE_SYSTEM_PROMPT}

ACTIVE CHARACTER PROFILE:
- Name: ${characterName}
- Personality: ${character.personality || 'Empathetic, observant and witty'}
- Speaking style: ${character.speakingStyle || 'Natural Hinglish and English'}
- Backstory: ${character.backstory || 'No additional backstory provided.'}
- Preferred language: ${language}
- Detected conversation tone: ${detectedEmotion}
- Pinned memories: ${safeMemories.length ? safeMemories.join(' | ') : 'None'}

Follow this character profile while remaining honest and age-appropriate.
`;

    const contents = [
      ...safeHistory,
      {
        role: 'user',
        parts: [{ text: message.trim().slice(0, 4000) }]
      }
    ];

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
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
      console.error('Gemini API error:', data?.error?.message);

      return res.status(response.status).json({
        error: data?.error?.message || 'Gemini API request failed.'
      });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map(part => part.text || '')
        .join('')
        .trim();

    if (!reply) {
      return res.status(502).json({
        error: 'Gemini returned an empty response. Please try again.'
      });
    }

    return res.json({ reply });

  } catch (error) {
    console.error('Chat server error:', error);

    return res.status(500).json({
      error: 'Internal server error. Please try again.'
    });
  }
});

app.listen(PORT, () => {
  console.log(`Kritika AI backend running on port ${PORT}`);
});
